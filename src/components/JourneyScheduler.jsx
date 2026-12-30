import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Lightbulb,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories.js';
import { ROUTE_LIST } from '../data/routes.js';
import { TOPIC_TAGS, TOPIC_TAG_MAP, addDaysToDateStr, getSuggestedRouteForDate, inferTopicTag } from '../engine/scheduler.js';
import { apiFetch } from '../firebase.js';

function createEmptyQuestions() {
  return CATEGORIES.map((category) => {
    const firstTag = TOPIC_TAGS.find((t) => t.category === category)?.id || 'vida:cotidiano';
    return {
      category,
      topicTag: firstTag,
      prompt: '',
      ruleNote: '',
      suggestedBy: '',
      sourceSuggestionId: '',
      fromCuratedBank: false,
      isPerson: false,
      answersRaw: '',
    };
  });
}

function formatAnswersToRaw(answers = []) {
  return (Array.isArray(answers) ? answers : [])
    .filter((a) => a && a.name)
    .map((a) => {
      const km = Number(a.km) || 40;
      const aliases = Array.isArray(a.aliases) ? a.aliases.filter(Boolean) : [];
      return aliases.length > 0 ? `${a.name} | ${km} | ${aliases.join(', ')}` : `${a.name} | ${km}`;
    })
    .join('\n');
}

function fallbackFormatExamples(exampleAnswers = '') {
  const lines = String(exampleAnswers || '').split(/\n+/);
  const items = [];
  let hint = null;
  for (const line of lines) {
    let w = line.trim();
    if (!w) continue;
    if (/^comuns?\s*:/i.test(w)) {
      hint = 'common';
      w = w.replace(/^comuns?\s*:\s*/i, '');
    } else if (/^(?:raras?|dif[íi]ceis?)\s*:/i.test(w)) {
      hint = 'rare';
      w = w.replace(/^(?:raras?|dif[íi]ceis?)\s*:\s*/i, '');
    }
    for (const part of w.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) {
      const clean = part.replace(/\.$/, '').trim();
      const m = clean.match(/^([^(]+?)\s*\(\s*(?:ou|aka)?\s*([^)]+)\)\s*$/i);
      if (m) {
        items.push({ name: m[1].trim(), aliases: [m[2].trim()], hint });
      } else {
        items.push({ name: clean, aliases: [], hint });
      }
    }
  }
  const total = items.length;
  return formatAnswersToRaw(
    items.map((it, i) => {
      let km = 40;
      if (it.hint === 'common') km = i < 3 ? 10 : 25;
      else if (it.hint === 'rare') km = i >= total - 2 && total >= 12 ? 100 : i % 2 === 0 ? 55 : 75;
      else {
        const ratio = total > 1 ? i / (total - 1) : 0;
        km = ratio < 0.2 ? 10 : ratio < 0.42 ? 25 : ratio < 0.65 ? 40 : ratio < 0.84 ? 55 : total >= 12 && i >= total - 2 ? 100 : 75;
      }
      return { name: it.name, km, aliases: it.aliases };
    })
  );
}

function parseAnswersRaw(raw) {
  return String(raw || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('|').map((p) => p.trim());
      const name = parts[0] || '';
      const km = Number(parts[1]) || 40;
      const aliases = parts[2]
        ? parts[2]
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean)
        : [];
      return { name, km, aliases };
    })
    .filter((a) => a.name.length > 0);
}

export default function JourneyScheduler({ importedSuggestion, onClearImport, onJourneyScheduled }) {
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cooldownDays, setCooldownDays] = useState(14);
  const [dateStr, setDateStr] = useState('');
  const [routeId, setRouteId] = useState('en2');
  const [theme, setTheme] = useState('');
  const [allowOverride, setAllowOverride] = useState(false);
  const [questions, setQuestions] = useState(createEmptyQuestions);

  const [validation, setValidation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fillingAutopilot, setFillingAutopilot] = useState(false);
  const [replacingIdx, setReplacingIdx] = useState(-1);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  async function loadSchedule(targetDate = '', cd = cooldownDays) {
    setLoading(true);
    setErrorMsg('');
    try {
      const qs = new URLSearchParams();
      if (targetDate) qs.set('date', targetDate);
      qs.set('cooldown', String(cd));
      const data = await apiFetch(`/api/curator/schedule?${qs.toString()}`);
      setSchedule(data);
      if (!targetDate) {
        setDateStr(data.nextAvailableDate);
        setRouteId(data.suggestedRouteId);
      } else {
        setRouteId(data.suggestedRouteId);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSchedule('', cooldownDays);
  }, []);

  // Import a community UGC suggestion directly into the matching category slot with calibrated answers & author credit
  useEffect(() => {
    if (!importedSuggestion) return;
    const catIdx = CATEGORIES.indexOf(importedSuggestion.category);
    const targetIdx = catIdx >= 0 ? catIdx : 0;
    const hasCalibrated =
      Array.isArray(importedSuggestion.calibratedAnswers) && importedSuggestion.calibratedAnswers.length > 0;
    const rawLines = hasCalibrated
      ? formatAnswersToRaw(importedSuggestion.calibratedAnswers)
      : fallbackFormatExamples(importedSuggestion.exampleAnswers || '');
    const nextPrompt = importedSuggestion.calibratedPrompt || importedSuggestion.prompt || '';
    const nextRule = importedSuggestion.calibratedRuleNote || importedSuggestion.ruleNote || '';
    const inferredTag = inferTopicTag({
      prompt: nextPrompt,
      category: CATEGORIES[targetIdx],
    });

    const creditParts = [importedSuggestion.authorName, importedSuggestion.district]
      .map((v) => String(v || '').trim())
      .filter(Boolean);
    const creditLabel = creditParts.join(' · ');

    setQuestions((prev) =>
      prev.map((q, idx) =>
        idx === targetIdx
          ? {
              ...q,
              topicTag: inferredTag || q.topicTag,
              prompt: nextPrompt || q.prompt,
              ruleNote: nextRule || q.ruleNote,
              suggestedBy: creditLabel || q.suggestedBy,
              sourceSuggestionId: importedSuggestion.id || '',
              fromCuratedBank: false,
              answersRaw: rawLines || q.answersRaw,
            }
          : q
      )
    );
    setStatusMsg(
      hasCalibrated
        ? `Sugestão promovida para a Pergunta ${targetIdx + 1} (${CATEGORIES[targetIdx]}) com ${importedSuggestion.calibratedAnswers.length} respostas calibradas${creditLabel ? ` e crédito "${creditLabel}"` : ''}! Usa "Preencher vazias (Autopiloto)" para completar as restantes 6 perguntas.`
        : `Sugestão promovida para a Pergunta ${targetIdx + 1} (${CATEGORIES[targetIdx]})${creditLabel ? ` com crédito "${creditLabel}"` : ''}!`
    );
    onClearImport?.();
  }, [importedSuggestion]);

  function handleDateChange(nextDate) {
    setDateStr(nextDate);
    setValidation(null);
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      setRouteId(getSuggestedRouteForDate(nextDate));
      loadSchedule(nextDate, cooldownDays);
    }
  }

  function handleCooldownChange(nextCd) {
    setCooldownDays(nextCd);
    setValidation(null);
    loadSchedule(dateStr, nextCd);
  }

  function updateQuestion(idx, partial) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const editedPrompt = partial.prompt !== undefined && partial.prompt !== q.prompt;
        return {
          ...q,
          ...partial,
          ...(editedPrompt ? { fromCuratedBank: false } : {}),
        };
      })
    );
    setValidation(null);
  }

  async function handleAutopilotFill() {
    setFillingAutopilot(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const filledSlots = [];
      const existingPrompts = [];
      questions.forEach((q, idx) => {
        if (q.prompt.trim().length > 0 && parseAnswersRaw(q.answersRaw).length > 0) {
          filledSlots.push(idx);
          existingPrompts.push(q.prompt.trim());
        }
      });
      if (filledSlots.length >= questions.length) {
        setStatusMsg('Todas as 7 perguntas já estão preenchidas.');
        return;
      }
      const res = await apiFetch('/api/curator/schedule/autopilot-fill', {
        method: 'POST',
        body: JSON.stringify({
          dateStr,
          cooldownDays,
          filledSlots,
          existingPrompts,
        }),
      });
      const slots = Array.isArray(res?.slots) ? res.slots : [];
      if (slots.length === 0) {
        setErrorMsg('Não foram encontradas perguntas elegíveis no banco para preencher.');
        return;
      }
      const byIdx = new Map(slots.map((s) => [s.index, s]));
      setQuestions((prev) =>
        prev.map((q, idx) => {
          const fill = byIdx.get(idx);
          if (!fill) return q;
          return {
            ...q,
            topicTag: fill.topicTag || q.topicTag,
            prompt: fill.prompt || '',
            ruleNote: fill.ruleNote || '',
            suggestedBy: '',
            sourceSuggestionId: '',
            fromCuratedBank: true,
            isPerson: Boolean(fill.isPerson),
            answersRaw: formatAnswersToRaw(fill.answers || []),
          };
        })
      );
      setValidation(null);
      setStatusMsg(
        `Autopiloto preencheu ${slots.length} ${slots.length === 1 ? 'pergunta vazia' : 'perguntas vazias'} com listas auditadas. Revê tudo e clica em "Agendar" para publicar.`
      );
    } catch (err) {
      setErrorMsg(err.message || 'Erro ao preencher com o Autopiloto.');
    } finally {
      setFillingAutopilot(false);
    }
  }

  function buildPayload() {
    return {
      dateStr,
      routeId,
      theme: theme.trim(),
      isAbroad: routeId === 'lusofonia',
      cooldownDays,
      allowCooldownOverride: allowOverride,
      questions: questions.map((q) => ({
        category: q.category,
        topicTag: q.topicTag,
        prompt: q.prompt.trim(),
        ruleNote: q.ruleNote.trim(),
        suggestedBy: (q.suggestedBy || '').trim(),
        sourceSuggestionId: q.sourceSuggestionId || '',
        fromCuratedBank: Boolean(q.fromCuratedBank),
        isPerson: q.isPerson,
        answers: parseAnswersRaw(q.answersRaw),
      })),
    };
  }

  async function handleValidate() {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/curator/journeys/validate', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setValidation(res);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSchedule(e) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/curator/journeys', {
        method: 'POST',
        body: JSON.stringify(buildPayload()),
      });
      setStatusMsg(
        `Jornada #${String(res.journey.number).padStart(3, '0')} agendada para ${res.journey.dateStr} (abre à meia-noite de Lisboa)!`
      );
      setQuestions(createEmptyQuestions());
      setTheme('');
      setValidation(null);
      await loadSchedule('', cooldownDays);
      onJourneyScheduled?.();
    } catch (err) {
      setErrorMsg(err.message);
      await handleValidate();
    } finally {
      setBusy(false);
    }
  }

  async function handleReplaceSingleQuestion(idx) {
    const q = questions[idx];
    if (!q) return;
    const answers = parseAnswersRaw(q.answersRaw);
    if (q.prompt.trim().length < 6) {
      setErrorMsg(`Pergunta ${idx + 1}: escreve um enunciado com pelo menos 6 caracteres.`);
      return;
    }
    if (answers.length < 5) {
      setErrorMsg(`Pergunta ${idx + 1}: precisa de pelo menos 5 respostas calibradas (tem ${answers.length}).`);
      return;
    }
    setReplacingIdx(idx);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/curator/journeys/replace-question', {
        method: 'POST',
        body: JSON.stringify({
          dateStr,
          slotIndex: idx,
          category: q.category,
          topicTag: q.topicTag,
          prompt: q.prompt.trim(),
          ruleNote: q.ruleNote.trim(),
          suggestedBy: (q.suggestedBy || '').trim(),
          sourceSuggestionId: q.sourceSuggestionId || '',
          isPerson: q.isPerson,
          answers,
          cooldownDays,
        }),
      });
      const numLabel = `#${String(res.journey?.number || 0).padStart(3, '0')}`;
      const creditNote = res.suggestedBy ? ` com crédito "${res.suggestedBy}"` : '';
      if (res.action === 'replaced') {
        setStatusMsg(
          `Pergunta P${res.slotIndex + 1} (${res.category}) atualizada na Jornada ${numLabel} (${res.journey.dateStr})${creditNote}! Substituiu: "${res.replacedPrompt}".`
        );
      } else {
        setStatusMsg(
          `Pergunta P${res.slotIndex + 1} (${res.category}) publicada na nova Jornada ${numLabel} (${res.journey.dateStr})${creditNote}! O Autopiloto preencheu as outras 6 perguntas.`
        );
      }
      await loadSchedule(dateStr, cooldownDays);
      onJourneyScheduled?.();
    } catch (err) {
      setErrorMsg(err.message || 'Erro ao substituir pergunta na data futura.');
    } finally {
      setReplacingIdx(-1);
    }
  }

  async function handleDeleteUpcoming(id) {
    if (!window.confirm(`Remover a jornada futura #${id}?`)) return;
    try {
      await apiFetch(`/api/curator/journeys/${id}`, { method: 'DELETE' });
      await loadSchedule(dateStr, cooldownDays);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  const cooldownMap = schedule?.cooldownMap || {};
  const cooldownEntries = Object.values(cooldownMap).sort((a, b) => a.daysApart - b.daysApart);
  const tomorrowLisbonStr = schedule?.todayLisbonStr ? addDaysToDateStr(schedule.todayLisbonStr, 1) : '';
  const existingUpcomingForDate = (schedule?.upcomingJourneys || []).find((j) => j.dateStr === dateStr) || null;

  return (
    <div className="stack-md">
      {/* Rollover status & upcoming queue */}
      <div className="card stack-md">
        <div className="row-between">
          <div>
            <span className="category-tag">
              <Clock size={14} /> Meia-noite de Lisboa · Hoje: {schedule?.todayLisbonStr || '…'}
            </span>
            <h2 style={{ fontSize: '1.3rem', marginTop: '0.2rem' }}>Fila de Jornadas Agendadas</h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              Jornadas futuras ficam ocultas para os jogadores até às <strong>00:00 (hora de Lisboa)</strong> da data agendada.
            </p>
          </div>
          <span className="km-badge" style={{ background: 'var(--azulejo-soft)', color: 'var(--azulejo)' }}>
            {schedule?.upcomingJourneys?.length || 0} agendada(s)
          </span>
        </div>

        {loading && !schedule ? (
          <p style={{ color: 'var(--ink-muted)' }}>A carregar agenda…</p>
        ) : (
          <div className="stack-sm">
            {schedule?.todayJourney && (
              <div className="card-subtle row-between">
                <div>
                  <span className="km-badge" style={{ background: 'var(--olive-soft)', color: 'var(--olive)', marginRight: '0.5rem' }}>
                    Em direto hoje
                  </span>
                  <strong>
                    #{String(schedule.todayJourney.number).padStart(3, '0')} · {schedule.todayJourney.dateStr}
                  </strong>{' '}
                  — {schedule.todayJourney.theme} ({schedule.todayJourney.routeName})
                </div>
                <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  {schedule.todayJourney.totalPlayers} viajantes
                </span>
              </div>
            )}

            {(schedule?.upcomingJourneys || []).length === 0 ? (
              <div className="card-subtle" style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                Ainda não há jornadas futuras agendadas. Usa o agendador abaixo para preparar amanhã ({schedule?.nextAvailableDate})!
              </div>
            ) : (
              schedule.upcomingJourneys.map((j) => {
                const communityCount = (j.questions || []).filter((jq) => jq.suggestedBy).length;
                return (
                  <div key={j.id} className="card-subtle stack-sm">
                    <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                      <div>
                        <span className="km-badge" style={{ background: 'var(--ochre-soft)', color: '#7c550b', marginRight: '0.5rem' }}>
                          Agendada
                        </span>
                        {communityCount > 0 && (
                          <span className="km-badge" style={{ background: 'var(--olive-soft)', color: 'var(--olive)', marginRight: '0.5rem' }}>
                            {communityCount} da comunidade
                          </span>
                        )}
                        <strong>
                          #{String(j.number).padStart(3, '0')} · {j.dateStr}
                        </strong>{' '}
                        — {j.theme} ({j.routeName})
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-soft)', marginTop: '0.2rem' }}>
                          Temas: {j.questions.map((q) => TOPIC_TAG_MAP[q.topicTag]?.label || q.topicTag).join(' · ')}
                        </div>
                      </div>
                      <div className="row" style={{ gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleDateChange(j.dateStr)}
                          title="Selecionar esta data para substituir uma pergunta"
                        >
                          <Calendar size={14} /> Usar data
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleDeleteUpcoming(j.id)}
                          title="Remover rascunho futuro"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <details style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                        Ver as {j.questions.length} perguntas agendadas
                      </summary>
                      <div className="stack-sm" style={{ marginTop: '0.45rem' }}>
                        {j.questions.map((jq) => (
                          <div key={jq.index} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', paddingLeft: '0.4rem', borderLeft: '2px solid var(--border)' }}>
                            <div>
                              <strong>P{jq.index + 1} · {jq.category}:</strong> {jq.prompt}{' '}
                              <span style={{ color: 'var(--ink-soft)' }}>({jq.answerCount} resp.)</span>
                            </div>
                            {jq.suggestedBy && (
                              <span className="author-credit-chip" style={{ fontSize: '0.74rem', padding: '0.15rem 0.55rem' }}>
                                <Lightbulb size={12} />
                                Pergunta sugerida por {jq.suggestedBy}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Topic Cooldown Radar */}
      <div className="card stack-sm">
        <div className="row-between">
          <div>
            <h3 style={{ fontSize: '1.15rem' }}>Radar de Cooldown para {dateStr || 'próxima data'}</h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
              Temas usados nos últimos {cooldownDays} dias (evita repetir sub-temas demasiado próximos):
            </p>
          </div>
          <select
            className="select"
            style={{ width: 'auto', padding: '0.35rem 0.7rem' }}
            value={cooldownDays}
            onChange={(e) => handleCooldownChange(Number(e.target.value))}
          >
            <option value={7}>Cooldown: 7 dias</option>
            <option value={14}>Cooldown: 14 dias</option>
            <option value={30}>Cooldown: 30 dias</option>
          </select>
        </div>

        {cooldownEntries.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: 'var(--olive)', fontWeight: 600 }}>
            Todos os temas estão livres para {dateStr}!
          </p>
        ) : (
          <div className="answer-tier-grid">
            {cooldownEntries.map((c) => (
              <span
                key={c.tag}
                className="answer-chip"
                style={{ background: 'var(--ochre-soft)', borderColor: 'rgba(184,130,27,0.35)' }}
                title={`Usado em #${String(c.journeyNumber).padStart(3, '0')} (${c.dateStr}): ${c.prompt}`}
              >
                ⏳ {TOPIC_TAG_MAP[c.tag]?.label || c.tag} · há {c.daysApart}d (#{String(c.journeyNumber).padStart(3, '0')})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* New Journey Builder */}
      <form className="card stack-md" onSubmit={handleSchedule}>
        <div className="row-between" style={{ gap: '0.6rem', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: '1.3rem' }}>Agendar Nova Jornada (7 Perguntas)</h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              Valida automaticamente duplicados em todo o histórico e o cooldown de {cooldownDays} dias por tema.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleAutopilotFill}
            disabled={fillingAutopilot || busy}
            title="Preenche apenas as categorias ainda vazias usando perguntas auditadas fora de cooldown"
          >
            <Sparkles size={15} />
            {fillingAutopilot ? 'A preencher…' : 'Preencher vazias (Autopiloto)'}
          </button>
        </div>

        <div className="grid-3">
          <label className="stack-sm">
            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
              <Calendar size={14} style={{ verticalAlign: '-2px', marginRight: '0.25rem' }} />
              Data (hora de Lisboa)
            </span>
            <input
              type="date"
              className="input"
              min={tomorrowLisbonStr || undefined}
              value={dateStr}
              onChange={(e) => handleDateChange(e.target.value)}
              required
            />
          </label>
          <label className="stack-sm">
            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>Estrada da semana</span>
            <select className="select" value={routeId} onChange={(e) => setRouteId(e.target.value)}>
              {ROUTE_LIST.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.dayLabel}: {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="stack-sm">
            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>Título / Tema do dia</span>
            <input
              className="input"
              placeholder="Ex: Natal no Alentejo"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              maxLength={120}
            />
          </label>
        </div>

        {existingUpcomingForDate && (
          <div className="banner banner-blue" style={{ padding: '0.6rem 0.9rem', fontSize: '0.84rem' }}>
            <span>
              Já existe a <strong>Jornada #{String(existingUpcomingForDate.number).padStart(3, '0')}</strong> agendada para{' '}
              <strong>{existingUpcomingForDate.dateStr}</strong>. Usa o botão{' '}
              <strong>"Substituir só P…"</strong> em qualquer pergunta preenchida abaixo para atualizar apenas essa categoria sem recriar as 7!
            </span>
          </div>
        )}

        <div className="stack-sm">
          {questions.map((q, idx) => {
            const catTags = TOPIC_TAGS.filter((t) => t.category === q.category);
            const conflict = cooldownMap[q.topicTag];
            const parsedList = parseAnswersRaw(q.answersRaw);
            const parsedCount = parsedList.length;
            const lynxCount = parsedList.filter((a) => a.km >= 100).length;
            const existingSlotQ = existingUpcomingForDate?.questions?.[idx] || null;
            const canQuickReplace =
              q.prompt.trim().length >= 6 &&
              parsedCount >= 5 &&
              Boolean(dateStr) &&
              (!tomorrowLisbonStr || dateStr >= tomorrowLisbonStr);

            return (
              <div key={q.category} className="card-subtle stack-sm">
                <div className="row-between" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span className="category-tag">
                    {idx + 1}. {q.category}
                    {q.fromCuratedBank ? ' · Autopiloto' : ''}
                  </span>
                  <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                    {conflict ? (
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--terracotta)' }}>
                        Tema em cooldown (há {conflict.daysApart}d · #{String(conflict.journeyNumber).padStart(3, '0')})
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--olive)' }}>
                        Tema livre
                      </span>
                    )}
                    <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                      {parsedCount} respostas
                    </span>
                    {parsedCount > 0 && (
                      <span
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: lynxCount > 2 ? 'var(--terracotta)' : 'var(--ink-muted)',
                        }}
                        title="Opção A: no máximo 2 respostas de 100 km (Lince) por pergunta"
                      >
                        {lynxCount} {lynxCount === 1 ? 'Lince' : 'Linces'}{lynxCount > 2 ? ' (máx. 2)' : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid-2">
                  <input
                    className="input"
                    placeholder={`Enunciado da pergunta ${idx + 1}…`}
                    value={q.prompt}
                    onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                    required
                  />
                  <select
                    className="select"
                    value={q.topicTag}
                    onChange={(e) => updateQuestion(idx, { topicTag: e.target.value })}
                  >
                    {catTags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {cooldownMap[t.id] ? `⏳ ${t.label} (há ${cooldownMap[t.id].daysApart}d)` : `✓ ${t.label}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid-2">
                  <input
                    className="input"
                    placeholder="Regra curta (ex: Qualquer concelho do distrito de Braga)"
                    value={q.ruleNote}
                    onChange={(e) => updateQuestion(idx, { ruleNote: e.target.value })}
                  />
                  <input
                    className="input"
                    placeholder="Crédito do jogador (ex: João · Coimbra — opcional)"
                    value={q.suggestedBy || ''}
                    onChange={(e) => updateQuestion(idx, { suggestedBy: e.target.value })}
                    maxLength={80}
                  />
                </div>

                <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', whiteSpace: 'nowrap' }}>
                    <input
                      type="checkbox"
                      checked={q.isPerson}
                      onChange={(e) => updateQuestion(idx, { isPerson: e.target.checked })}
                    />
                    Nomes de pessoas (apelido único conta)
                  </label>
                  {canQuickReplace && (
                    <button
                      type="button"
                      className="btn btn-terracotta btn-sm"
                      disabled={busy || replacingIdx >= 0}
                      onClick={() => handleReplaceSingleQuestion(idx)}
                      title={
                        existingSlotQ
                          ? `Substituir "${existingSlotQ.prompt}" em ${dateStr}`
                          : `Publicar esta pergunta em ${dateStr} e deixar o Autopiloto preencher as outras 6`
                      }
                    >
                      <RefreshCw size={14} />
                      {replacingIdx === idx
                        ? 'A atualizar…'
                        : existingUpcomingForDate
                          ? `Substituir só P${idx + 1} em ${dateStr}`
                          : `Publicar só P${idx + 1} em ${dateStr} (Autopiloto)`}
                    </button>
                  )}
                </div>

                <textarea
                  className="textarea"
                  style={{ minHeight: '76px', fontFamily: 'monospace', fontSize: '0.84rem' }}
                  placeholder={'Uma resposta por linha: Nome | km (10,25,40,55,75,100) | alcunha1, alcunha2\nEx: Pastel de Nata | 10 | pastel de belém, nata'}
                  value={q.answersRaw}
                  onChange={(e) => updateQuestion(idx, { answersRaw: e.target.value })}
                />
              </div>
            );
          })}
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
          <input
            type="checkbox"
            checked={allowOverride}
            onChange={(e) => setAllowOverride(e.target.checked)}
          />
          Permitir exceção de cooldown (ex: edição especial temática — duplicados exatos continuam sempre bloqueados)
        </label>

        {validation && (
          <div className={`feedback-box ${validation.valid ? 'info' : 'error'}`}>
            <div style={{ fontWeight: 700, marginBottom: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {validation.valid ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              {validation.valid ? 'Pronta a agendar — zero conflitos!' : 'Corrige estes pontos antes de agendar:'}
            </div>
            {validation.errors?.length > 0 && (
              <ul style={{ margin: '0.25rem 0 0 1.2rem', padding: 0 }}>
                {validation.errors.map((er, i) => <li key={i}>{er}</li>)}
              </ul>
            )}
            {validation.warnings?.length > 0 && (
              <ul style={{ margin: '0.35rem 0 0 1.2rem', padding: 0, color: '#7c550b' }}>
                {validation.warnings.map((w, i) => <li key={i}>Aviso: {w}</li>)}
              </ul>
            )}
          </div>
        )}

        {errorMsg && <div className="feedback-box error">{errorMsg}</div>}
        {statusMsg && <div className="feedback-box info" style={{ color: 'var(--olive)', fontWeight: 600 }}>{statusMsg}</div>}

        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={handleValidate} disabled={busy}>
            <ShieldCheck size={16} />
            Verificar duplicados & cooldown
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Plus size={16} />
            {busy ? 'A agendar…' : `Agendar para ${dateStr || 'data escolhida'}`}
          </button>
        </div>
      </form>
    </div>
  );
}
