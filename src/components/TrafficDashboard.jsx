import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Check,
  ExternalLink,
  RefreshCw,
  Send,
  Smartphone,
  Monitor,
  Users,
} from 'lucide-react';
import { apiFetch } from '../firebase.js';
import {
  getAnonSessionId,
  initGA4,
  isTelemetryIgnoredLocally,
  setTelemetryIgnoredLocally,
} from '../utils/analytics.js';
import LiveWorldMap from './LiveWorldMap.jsx';

const MODE_LABELS = {
  today: '🧭 Clássico',
  sub15: '🎒 Voltinha Júnior',
  family: '👥 Grupo (Mesmo Tel.)',
  group_room: '📱 Sala de Grupo 24h',
  natal: '✨ Especial Natal',
  praias: '🏖️ Especial Praias',
  vinhos: '🍷 Especial Vinhos',
  leagues: '🏆 Ranking & Ligas',
  archive: '📚 Arquivo',
  live: '📡 Ao Vivo',
  more: '⚙️ Mais',
};

const SOURCE_LABELS = {
  whatsapp: '💬 WhatsApp (?src=wa)',
  copy: '📋 Link Copiado (?src=copy)',
  grupo: '👥 Sala de Grupo (?grupo=)',
  desafio: '⚔️ Duelo 1v1 (?desafio=)',
  liga: '🏆 Liga Privada (?liga=)',
  reddit: '👽 Reddit',
  instagram: '📸 Instagram',
  twitter: '🐦 X / Twitter',
  facebook: '📘 Facebook',
  tiktok: '🎵 TikTok',
  linkedin: '💼 LinkedIn',
  google: '🔍 Pesquisa Google / Web',
  direct: '🔗 Acesso Direto',
  legacy: '⏳ Anterior ao rastreio',
  other: '🌐 Outro site',
};

function formatShortAt(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export default function TrafficDashboard({ appConfig = {}, onConfigSaved }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Rejected Answers Radar (1-click approve/dismiss) — defaults to >= 2x to keep signal high
  const [missedList, setMissedList] = useState([]);
  const [missedBusyId, setMissedBusyId] = useState('');
  const [missedNotice, setMissedNotice] = useState('');
  const [showSingletons, setShowSingletons] = useState(false);
  const [singletonCount, setSingletonCount] = useState(0);

  // Interactive chart, traffic sources & recent players filter state
  const [chartPeriod, setChartPeriod] = useState('hourly'); // 'hourly' | 'daily' | 'weekly'
  const [chartMetric, setChartMetric] = useState('visitors'); // 'visitors' | 'completed' | 'whatsappShares'
  const [selectedSlotHour, setSelectedSlotHour] = useState(null); // 0,3,6,9,12,15,18,21 for 3-day slot compare
  const [sourceWindow, setSourceWindow] = useState('d7'); // 'h24' | 'd7' | 'd28'
  const [sourceAudience, setSourceAudience] = useState('all'); // 'all' | 'new'
  const [recentFilter, setRecentFilter] = useState('all'); // 'all' | 'classic' | 'sub15' | 'special'

  const [ga4Input, setGa4Input] = useState(appConfig.ga4MeasurementId || '');
  const [ga4Saving, setGa4Saving] = useState(false);
  const [ga4Status, setGa4Status] = useState('');

  // Reminders admin state (FCM VAPID key + WhatsApp Channel + Push broadcast)
  const [vapidInput, setVapidInput] = useState(appConfig.fcmVapidKey || '');
  const [waChannelInput, setWaChannelInput] = useState(appConfig.whatsappChannelUrl || '');
  const [remSaving, setRemSaving] = useState(false);
  const [remStatus, setRemStatus] = useState('');
  const [pushCount, setPushCount] = useState(0);
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [pushSending, setPushSending] = useState(false);
  const [pushSendResult, setPushSendResult] = useState('');
  const [deviceIgnored, setDeviceIgnored] = useState(() => isTelemetryIgnoredLocally());
  const [excludeBusy, setExcludeBusy] = useState(false);
  const [excludeNotice, setExcludeNotice] = useState('');

  async function handleExcludeThisDevice() {
    setExcludeBusy(true);
    setExcludeNotice('');
    try {
      const sid = getAnonSessionId();
      const res = await apiFetch('/api/curator/traffic/exclude-device', {
        method: 'POST',
        body: JSON.stringify({ sessionId: sid }),
      });
      setTelemetryIgnoredLocally(true);
      setDeviceIgnored(true);
      const purged = (res?.purgedSessions || 0) + (res?.purgedEvents || 0);
      setExcludeNotice(
        purged > 0
          ? `Este dispositivo está ignorado (${purged} registos antigos removidos).`
          : 'Este dispositivo está ignorado no tráfego e GA4.'
      );
      await loadTraffic(false);
    } catch (err) {
      setExcludeNotice(err.message || 'Erro ao ignorar dispositivo.');
    } finally {
      setExcludeBusy(false);
    }
  }

  useEffect(() => {
    setGa4Input(appConfig.ga4MeasurementId || '');
    setVapidInput(appConfig.fcmVapidKey || '');
    setWaChannelInput(appConfig.whatsappChannelUrl || '');
  }, [appConfig.ga4MeasurementId, appConfig.fcmVapidKey, appConfig.whatsappChannelUrl]);

  async function loadMissed(includeSingletons = showSingletons) {
    const min = includeSingletons ? 1 : 2;
    const missedRes = await apiFetch(`/api/curator/missed-answers?minCount=${min}`).catch(() => ({
      items: [],
      singletonCount: 0,
    }));
    setMissedList(missedRes.items || []);
    setSingletonCount(missedRes.singletonCount || 0);
  }

  async function loadTraffic(silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const min = showSingletons ? 1 : 2;
      const [res, remStats, missedRes] = await Promise.all([
        apiFetch('/api/curator/traffic'),
        apiFetch('/api/curator/reminders/stats').catch(() => ({ activeSubscribers: 0 })),
        apiFetch(`/api/curator/missed-answers?minCount=${min}`).catch(() => ({ items: [], singletonCount: 0 })),
      ]);
      setData(res);
      setPushCount(remStats.activeSubscribers || 0);
      setMissedList(missedRes.items || []);
      setSingletonCount(missedRes.singletonCount || 0);
    } catch (err) {
      setError(err.message || 'Erro ao carregar tráfego.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function handleResolveMissed(item, action, km = 75) {
    setMissedBusyId(item.id);
    setMissedNotice('');
    try {
      const res = await apiFetch('/api/curator/missed-answers/resolve', {
        method: 'POST',
        body: JSON.stringify({
          journeyId: item.journeyId,
          qIdx: item.qIdx,
          text: item.text,
          rawKeys: item.rawKeys,
          action,
          km,
        }),
      });
      setMissedList((prev) => prev.filter((x) => x.id !== item.id));
      const propSuffix =
        res?.propagatedCount > 0
          ? ` (+${res.propagatedCount} outra${res.propagatedCount > 1 ? 's' : ''} Voltinha${res.propagatedCount > 1 ? 's' : ''})`
          : '';
      setMissedNotice(
        action === 'approve'
          ? res?.mergedAsAliasOf
            ? `✅ "${item.text}" ligada como variante de "${res.mergedAsAliasOf}"${propSuffix}!`
            : `✅ "${item.text}" aprovada (+${km} km) em tempo real${propSuffix}!`
          : `Ignorada: "${item.text}".`
      );
    } catch (err) {
      setMissedNotice(err.message || 'Erro ao processar resposta.');
    } finally {
      setMissedBusyId('');
    }
  }

  useEffect(() => {
    loadTraffic(false);
    const iv = setInterval(() => loadTraffic(true), 30000);
    return () => clearInterval(iv);
  }, []);

  async function handleSaveGa4(e) {
    e.preventDefault();
    setGa4Saving(true);
    setGa4Status('');
    const trimmed = ga4Input.trim().toUpperCase();
    if (trimmed && !/^(G|GTM)-[A-Z0-9]{4,20}$/.test(trimmed)) {
      setGa4Status('Formato inválido. Usa um ID do tipo G-XXXXXXXXXX ou GTM-XXXXXXXX (ou deixa vazio para desligar).');
      setGa4Saving(false);
      return;
    }
    try {
      const res = await apiFetch('/api/curator/config', {
        method: 'POST',
        body: JSON.stringify({ ga4MeasurementId: trimmed, ga4Only: true }),
      });
      if (res?.config) {
        onConfigSaved?.(res.config);
        if (res.config.ga4MeasurementId) {
          initGA4(res.config.ga4MeasurementId);
          setGa4Status(`✅ Google Analytics 4 ligado (${res.config.ga4MeasurementId})! Já está a recolher eventos em tempo real.`);
        } else {
          setGa4Status('GA4 desativado.');
        }
      }
    } catch (err) {
      setGa4Status(err.message || 'Erro ao guardar GA4.');
    } finally {
      setGa4Saving(false);
    }
  }

  const hourly3h = (() => {
    if (Array.isArray(data?.buckets3h72h) && data.buckets3h72h.length > 0) {
      return data.buckets3h72h;
    }
    const raw = data?.hourly48h || data?.hourly24h || [];
    const grouped = [];
    for (let i = 0; i < raw.length; i += 3) {
      const slice = raw.slice(i, i + 3);
      if (slice.length === 0) continue;
      const firstLabel = slice[0]?.label || '';
      const dayPrefix = slice[0]?.dayLabel ? `${slice[0].dayLabel} ` : '';
      const lastHourNum = parseInt(slice[slice.length - 1]?.label, 10);
      const endLabel = Number.isFinite(lastHourNum)
        ? `${String((lastHourNum + 1) % 24).padStart(2, '0')}h`
        : slice[slice.length - 1]?.label || '';
      grouped.push({
        label: firstLabel,
        rangeLabel: `${dayPrefix}${firstLabel}–${endLabel}`,
        visitors: slice.reduce((s, x) => s + Number(x?.visitors || 0), 0),
        completed: slice.reduce((s, x) => s + Number(x?.completed || 0), 0),
        classicCompleted: slice.reduce((s, x) => s + Number(x?.classicCompleted || 0), 0),
        sub15Completed: slice.reduce((s, x) => s + Number(x?.sub15Completed || 0), 0),
        whatsappShares: slice.reduce((s, x) => s + Number(x?.whatsappShares || 0), 0),
      });
    }
    return grouped;
  })();

  const activeSeries =
    chartPeriod === 'daily'
      ? data?.daily14d || []
      : chartPeriod === 'weekly'
        ? data?.weekly4w || []
        : hourly3h;
  const getMetricVal = (b) => Number(b?.[chartMetric] || 0);
  const maxChartVal = Math.max(1, ...activeSeries.map(getMetricVal));
  const chartColor =
    chartMetric === 'whatsappShares'
      ? '#16a34a'
      : chartMetric === 'completed'
        ? 'var(--terracotta)'
        : 'var(--azulejo)';

  const totalDevices = (data?.deviceBreakdown24h?.mobile || 0) + (data?.deviceBreakdown24h?.desktop || 0);
  const mobilePct = totalDevices > 0 ? Math.round(((data?.deviceBreakdown24h?.mobile || 0) / totalDevices) * 100) : 0;

  const divSum = data?.divisionSummary || {};
  const funnel = data?.viralFunnel || {};
  const recentPlayers = (data?.recentPlayers || []).filter((p) =>
    recentFilter === 'all' ? true : p.division === recentFilter
  );

  return (
    <div className="stack-md">
      {/* Online Now Hero Card */}
      <div className="card stack-md">
        <div className="row-between">
          <div>
            <span className="traffic-live-pill">
              <span className="traffic-live-dot" />
              AO VIVO · ATUALIZA A CADA 30s
            </span>
            <h2 style={{ fontSize: '1.35rem', marginTop: '0.35rem' }}>
              Tráfego, Crescimento & Jogadores
            </h2>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => loadTraffic(false)}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? 'A atualizar…' : 'Atualizar'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExcludeThisDevice}
              disabled={excludeBusy}
              title="Exclui este telemóvel/browser dos dados de tráfego e apaga o histórico antigo deste dispositivo"
            >
              {excludeBusy
                ? 'A limpar…'
                : deviceIgnored
                  ? 'Dispositivo ignorado ✓'
                  : 'Ignorar este dispositivo'}
            </button>
          </div>
        </div>

        {excludeNotice && (
          <div style={{ fontSize: '0.82rem', color: 'var(--olive)', fontWeight: 600 }}>
            {excludeNotice}
          </div>
        )}

        {error && <div className="feedback-box error">{error}</div>}

        {data && (
          <>
            <div className="traffic-online-banner">
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span className="traffic-online-number">{data.onlineNow.visitors}</span>
                <span style={{ fontWeight: 700, fontSize: '1.02rem' }}>
                  {data.onlineNow.visitors === 1 ? 'utilizador online agora' : 'utilizadores online agora'}
                </span>
                <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                  (últimos 5 min · {data.onlineNow.signedIn} com conta Google)
                </span>
              </div>
              {Object.keys(data.onlineNow.byMode || {}).length > 0 && (
                <div className="party-mini-scores" style={{ marginTop: '0.45rem' }}>
                  {Object.entries(data.onlineNow.byMode).map(([m, count]) => (
                    <span key={m} className="party-mini-chip">
                      <span>{MODE_LABELS[m] || m}</span>
                      <strong>{count}</strong>
                    </span>
                  ))}
                </div>
              )}
              {Array.isArray(data.onlineNow.users) && data.onlineNow.users.length > 0 && (
                <div
                  style={{
                    marginTop: '0.6rem',
                    paddingTop: '0.55rem',
                    borderTop: '1px dashed var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.32rem',
                    maxHeight: '210px',
                    overflowY: 'auto',
                  }}
                >
                  {data.onlineNow.users.map((u) => {
                    const agoLabel =
                      u.agoSec < 45 ? 'agora' : `há ${Math.max(1, Math.round(u.agoSec / 60))}m`;
                    const srcShort =
                      u.source && u.source !== 'direct'
                        ? (SOURCE_LABELS[u.source] || u.source).split(' (')[0]
                        : '';
                    return (
                      <div
                        key={u.sessionId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.45rem',
                          flexWrap: 'wrap',
                          fontSize: '0.78rem',
                          lineHeight: 1.3,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
                          <span
                            style={{
                              width: '7px',
                              height: '7px',
                              borderRadius: '50%',
                              background: u.isSignedIn ? '#16a34a' : '#94a3b8',
                              flexShrink: 0,
                            }}
                          />
                          <strong style={{ color: 'var(--ink)' }}>{u.name}</strong>
                          {u.isNewVisitor && (
                            <span
                              style={{
                                fontSize: '0.64rem',
                                fontWeight: 700,
                                padding: '0.06rem 0.34rem',
                                borderRadius: '999px',
                                background: 'rgba(28, 92, 169, 0.12)',
                                color: 'var(--azulejo)',
                              }}
                            >
                              Novo
                            </span>
                          )}
                        </span>
                        <span style={{ color: 'var(--ink-muted)', fontSize: '0.73rem' }}>
                          {MODE_LABELS[u.mode] || u.mode}
                          {u.location ? ` · ${u.location}` : ''}
                          {srcShort ? ` · ${srcShort}` : ''}
                          {u.device === 'mobile' ? ' · 📱' : ' · 💻'}
                          {' · '}
                          {agoLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4 Industry-Standard KPI Cards: Active (1h), DAU (24h), WAU (7d), MAU (28d) */}
            {(() => {
              const dau = Number(data.windows?.h24?.visitors || 0);
              const mau = Number(data.windows?.d28?.visitors || 0);
              const stickiness = mau > 0 ? Math.round((dau / mau) * 1000) / 10 : 0;
              return (
                <div className="traffic-windows-grid">
                  {[
                    ['h1', 'Active (1h)', 'únicos'],
                    ['h24', 'DAU (24h)', 'ativos'],
                    ['d7', 'WAU (7d)', 'ativos'],
                    ['d28', 'MAU (28d)', 'ativos'],
                  ].map(([key, label, unit]) => {
                    const w = data.windows?.[key] || {};
                    const completed = Number(w.journeysCompleted ?? 0);
                    const totalShares = Number(w.whatsappShares ?? 0) + Number(w.copyShares ?? 0);
                    const shareRate = completed > 0 ? Math.round((totalShares / completed) * 100) : 0;
                    return (
                      <div key={key} className="traffic-window-card">
                        <div className="traffic-window-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                          <span>{label}</span>
                          {key === 'd28' && mau > 0 && (
                            <span
                              title="Stickiness = DAU ÷ MAU (percentagem de utilizadores mensais ativos hoje)"
                              style={{
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                padding: '0.1rem 0.42rem',
                                borderRadius: '999px',
                                background: 'rgba(28, 92, 169, 0.14)',
                                color: 'var(--azulejo)',
                                textTransform: 'none',
                                letterSpacing: 0,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              DAU/MAU {stickiness}%
                            </span>
                          )}
                        </div>
                        <div className="traffic-window-main">
                          <Users size={18} color="var(--azulejo)" />
                          <strong>{Number(w.visitors ?? 0).toLocaleString('pt-PT')}</strong>
                          <span>{unit}</span>
                        </div>
                        <div className="traffic-window-stats" style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                            <span>Concluídos</span>
                            <strong>{completed} <span style={{ fontWeight: 500, color: 'var(--ink-muted)' }}>({w.completionRate ?? 0}%)</span></strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                            <span>Partilhas</span>
                            <strong>{totalShares} <span style={{ fontWeight: 500, color: 'var(--ink-muted)' }}>({shareRate}%)</span></strong>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                            <span>Clássico · Júnior</span>
                            <strong>{w.classicCompleted ?? 0} · {w.sub15Completed ?? 0}</strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* Interactive Chart: 3h (72h) | Diário (14d) | Semanal (4s) + Metric Toggle */}
            <div className="stack-sm">
              <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.94rem' }}>
                  <BarChart3 size={15} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
                  Evolução de Atividade (hora de Lisboa)
                </strong>
                <div className="subtabs" style={{ margin: 0 }}>
                  {[
                    ['hourly', '3h (72h)'],
                    ['daily', 'Diário (14d)'],
                    ['weekly', 'Semanal (4s)'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`subtab ${chartPeriod === k ? 'active' : ''}`}
                      onClick={() => setChartPeriod(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="row-between" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                <div className="subtabs" style={{ margin: 0 }}>
                  {[
                    ['visitors', 'DAU'],
                    ['completed', 'Concluídos'],
                    ['whatsappShares', 'Partilhas'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`subtab ${chartMetric === k ? 'active' : ''}`}
                      onClick={() => setChartMetric(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <span style={{ fontSize: '0.76rem', color: 'var(--ink-soft)' }}>
                  Atualizado: {new Date(data.generatedAt).toLocaleTimeString('pt-PT')}
                </span>
              </div>

              {chartPeriod === 'hourly' && activeSeries.length === 24 && (
                <div className="traffic-day-headers" aria-hidden="true">
                  {[0, 8, 16].map((idx) => {
                    const b = activeSeries[idx];
                    const lbl =
                      b?.dayTag && b.dayTag !== b.dayLabel
                        ? `${b.dayTag} (${b.dayLabel})`
                        : b?.dayLabel || '';
                    return (
                      <span
                        key={idx}
                        className={`traffic-day-header ${b?.isToday ? 'is-today' : ''}`}
                      >
                        {lbl}
                      </span>
                    );
                  })}
                </div>
              )}

              <div
                className="traffic-chart-wrap"
                aria-label="Gráfico de atividade"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, activeSeries.length)}, minmax(0, 1fr))`,
                }}
              >
                {(() => {
                  const DEDUP_START_DATE = '2026-12-30';
                  const PRE_DEDUP_RATIO = 1.51;
                  const isDailyDau = chartPeriod === 'daily' && chartMetric === 'visitors';
                  const getDisplayVal = (b) => {
                    const raw = getMetricVal(b);
                    if (isDailyDau && b?.dateStr && b.dateStr < DEDUP_START_DATE && raw > 0) {
                      return Math.round(raw / PRE_DEDUP_RATIO);
                    }
                    return raw;
                  };
                  const effMax = Math.max(1, ...activeSeries.map(getDisplayVal));
                  return activeSeries.map((b, i) => {
                    const rawVal = getMetricVal(b);
                    const val = getDisplayVal(b);
                    const isEstimated = isDailyDau && Boolean(b?.dateStr && b.dateStr < DEDUP_START_DATE && rawVal > 0);
                    const isDedupBoundary = isDailyDau && b?.dateStr === DEDUP_START_DATE && i > 0;
                    const isFuture = Boolean(b?.isFuture);
                    const isCurrent = Boolean(b?.isCurrent);
                    const pct = isFuture
                      ? 3
                      : Math.max(val > 0 ? 10 : 3, Math.round((val / effMax) * 76));
                    const showLabel =
                      chartPeriod === 'weekly' ||
                      (chartPeriod === 'hourly' &&
                        (typeof b?.startHour === 'number'
                          ? b.startHour % 6 === 0
                          : i % 2 === 0 || i === activeSeries.length - 1)) ||
                      (chartPeriod === 'daily' && (i % 2 === 0 || i === activeSeries.length - 1));
                    const isDayDivider = (chartPeriod === 'hourly' && b?.isDayStart && i > 0) || isDedupBoundary;
                    const canCompareSlot = chartPeriod === 'hourly' && typeof b?.startHour === 'number';
                    const isSelectedSlot = canCompareSlot && selectedSlotHour === b.startHour;
                    const isDimmed = canCompareSlot && selectedSlotHour !== null && selectedSlotHour !== b.startHour;
                    return (
                      <div
                        key={b?.key || i}
                        className={`traffic-bar-col ${isDayDivider ? 'is-day-divider' : ''} ${isFuture ? 'is-future' : ''} ${isEstimated ? 'is-estimated' : ''} ${isCurrent ? 'is-current' : ''} ${canCompareSlot ? 'is-clickable' : ''} ${isSelectedSlot ? 'is-selected-slot' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
                        onClick={
                          canCompareSlot
                            ? () => setSelectedSlotHour((prev) => (prev === b.startHour ? null : b.startHour))
                            : undefined
                        }
                        title={
                          isFuture
                            ? `${b.rangeLabel || b.label} (ainda por decorrer)`
                            : isEstimated
                              ? `${b.label}: ~${val} DAU est. (${rawVal} sessões ÷ ${PRE_DEDUP_RATIO}) · ${b.completed} concluídos · ${b.whatsappShares} partilhas`
                              : `${b.rangeLabel || b.label}${isCurrent ? ' · em curso' : ''}: ${b.visitors} DAU · ${b.completed} concluídos (Clássico ${b.classicCompleted} / Júnior ${b.sub15Completed}) · ${b.whatsappShares} partilhas`
                        }
                      >
                        <span className="traffic-bar-val">
                          {!isFuture && val > 0 ? (isEstimated ? `~${val}` : val) : ''}
                        </span>
                        <div
                          className="traffic-bar-fill"
                          style={{
                            height: `${pct}%`,
                            background: chartColor,
                            maxWidth: chartPeriod === 'weekly' ? '44px' : chartPeriod === 'hourly' ? '14px' : '20px',
                          }}
                        />
                        <span className="traffic-bar-label">{showLabel ? b.label : ''}</span>
                      </div>
                    );
                  });
                })()}
              </div>

              {chartPeriod === 'daily' && chartMetric === 'visitors' && (
                <div style={{ fontSize: '0.72rem', color: 'var(--ink-soft)', textAlign: 'center' }}>
                  Barras até 29/12 normalizadas (<code>÷1,51</code>) para comparação direta · <strong>30/12+</strong> = DAU único real
                </div>
              )}

              {chartPeriod === 'hourly' && activeSeries.length === 24 && (() => {
                const currentBucket = activeSeries.find((x) => x?.isCurrent);
                const focusHour =
                  selectedSlotHour !== null
                    ? selectedSlotHour
                    : typeof currentBucket?.startHour === 'number'
                      ? currentBucket.startHour
                      : 18;
                const matching = activeSeries.filter((x) => x?.startHour === focusHour);
                if (matching.length === 0) return null;
                const slotTitle = `${String(focusHour).padStart(2, '0')}h–${String(focusHour + 3).padStart(2, '0')}h`;
                return (
                  <div className="traffic-slot-compare">
                    <strong>
                      {selectedSlotHour !== null ? `Faixa ${slotTitle}` : `Agora (${slotTitle})`}
                    </strong>
                    <div className="traffic-slot-compare-items">
                      {matching.map((m) => (
                        <span
                          key={m.key}
                          className={m.isToday ? 'traffic-slot-compare-today' : ''}
                        >
                          {m.dayTag}: <strong>{m.isFuture ? '—' : getMetricVal(m)}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Division Breakdown: Signed-in Google Accounts & Game Modes */}
            <div className="stack-sm">
              <strong style={{ fontSize: '0.94rem' }}>Contas Google & Modos de Jogo (Firestore)</strong>
              <div className="traffic-windows-grid">
                <div className="traffic-window-card">
                  <div className="traffic-window-label">Voltinha Clássico</div>
                  <div className="traffic-window-main">
                    <strong>{divSum.classic?.uniquePlayers ?? 0}</strong>
                    <span>contas</span>
                  </div>
                  <div className="traffic-window-stats">
                    <div>Jogos guardados: <strong>{divSum.classic?.totalRuns ?? 0}</strong></div>
                    <div>Hoje: <strong>{divSum.classic?.todayRuns ?? 0}</strong></div>
                    <div>Média: <strong>{divSum.classic?.avgKm ?? 0} km</strong></div>
                  </div>
                </div>

                <div className="traffic-window-card">
                  <div className="traffic-window-label">Voltinha Júnior (Sub-15)</div>
                  <div className="traffic-window-main">
                    <strong style={{ color: '#15803d' }}>{divSum.sub15?.uniquePlayers ?? 0}</strong>
                    <span>contas</span>
                  </div>
                  <div className="traffic-window-stats">
                    <div>Jogos guardados: <strong>{divSum.sub15?.totalRuns ?? 0}</strong></div>
                    <div>Hoje: <strong>{divSum.sub15?.todayRuns ?? 0}</strong></div>
                    <div>Média: <strong>{divSum.sub15?.avgKm ?? 0} km</strong></div>
                  </div>
                </div>

                <div className="traffic-window-card">
                  <div className="traffic-window-label">Salas em Grupo & Duelos</div>
                  <div className="traffic-window-main">
                    <strong>{divSum.groupRooms?.totalRooms ?? 0}</strong>
                    <span>salas</span>
                  </div>
                  <div className="traffic-window-stats">
                    <div>Ativas agora: <strong>{divSum.groupRooms?.activeRooms24h ?? 0}</strong></div>
                    <div>Participantes: <strong>{divSum.groupRooms?.totalParticipants ?? 0}</strong></div>
                    <div>Duelos 1v1: <strong>{divSum.duels?.totalChallenges ?? 0}</strong></div>
                  </div>
                </div>

                <div className="traffic-window-card">
                  <div className="traffic-window-label">✨ Packs Especiais</div>
                  <div className="traffic-window-main">
                    <strong>{divSum.specials?.totalRuns ?? 0}</strong>
                    <span>jogos</span>
                  </div>
                  <div className="traffic-window-stats">
                    <div>🎄 Natal: <strong>{divSum.specials?.natal ?? 0}</strong></div>
                    <div>🍷 Vinhos: <strong>{divSum.specials?.vinhos ?? 0}</strong></div>
                    <div>🏖️ Praias: <strong>{divSum.specials?.praias ?? 0}</strong></div>
                  </div>
                </div>
              </div>
            </div>

            {/* Viral Funnel & Retention Metrics */}
            <div className="grid-2">
              <div className="card-subtle stack-sm">
                <strong style={{ fontSize: '0.9rem' }}>🚀 Funil de Viralidade (últimos 7 dias)</strong>
                <div className="traffic-window-stats" style={{ fontSize: '0.86rem' }}>
                  <div>💬 Partilhas WhatsApp: <strong>{funnel.whatsappShares7d ?? 0}</strong> (24h: <strong>{funnel.whatsappShares24h ?? 0}</strong>)</div>
                  <div>📋 Cópias de resultado/link: <strong>{funnel.copyShares7d ?? 0}</strong></div>
                  <div>📣 Taxa de partilha: <strong>{funnel.shareRate7d ?? 0}%</strong> dos jogos concluídos</div>
                  <div>✅ Taxa de conclusão: <strong>{funnel.completionRate7d ?? 0}%</strong> dos jogos iniciados</div>
                </div>
              </div>

              <div className="card-subtle stack-sm">
                <strong style={{ fontSize: '0.9rem' }}>🔁 Retenção & Contas (Ranking)</strong>
                <div className="traffic-window-stats" style={{ fontSize: '0.86rem' }}>
                  <div>🔥 Jogadores recorrentes (≥2 dias): <strong>{funnel.returningPlayers ?? 0}</strong> / {funnel.totalLeaderboardPlayers ?? 0} (<strong>{funnel.returningRatePct ?? 0}%</strong>)</div>
                  <div>📆 Média de dias jogados: <strong>{funnel.avgDaysPlayed ?? 0}</strong> dias</div>
                  <div>🔑 Com Google: <strong>{funnel.signedInPlayers ?? 0}</strong> · 🙋 Convidados: <strong>{funnel.guestPlayers ?? 0}</strong></div>
                </div>
              </div>
            </div>

            {/* Device & Mode breakdown (24h) */}
            <div className="grid-2">
              <div className="card-subtle stack-sm">
                <strong style={{ fontSize: '0.9rem' }}>Dispositivos (últimas 24h)</strong>
                <div className="row-between" style={{ fontSize: '0.86rem' }}>
                  <span>
                    <Smartphone size={14} style={{ verticalAlign: '-2px', marginRight: '0.25rem' }} />
                    Telemóvel: <strong>{data.deviceBreakdown24h?.mobile || 0}</strong> ({mobilePct}%)
                  </span>
                  <span>
                    <Monitor size={14} style={{ verticalAlign: '-2px', marginRight: '0.25rem' }} />
                    Desktop: <strong>{data.deviceBreakdown24h?.desktop || 0}</strong> ({totalDevices ? 100 - mobilePct : 0}%)
                  </span>
                </div>
                <div className="timer-bar-outer">
                  <div className="timer-bar-inner" style={{ width: `${mobilePct}%`, background: 'var(--azulejo)' }} />
                </div>
              </div>

              <div className="card-subtle stack-sm">
                <strong style={{ fontSize: '0.9rem' }}>Modos mais visitados (últimas 24h)</strong>
                <div className="party-mini-scores">
                  {Object.keys(data.modeBreakdown24h || {}).length === 0 ? (
                    <span style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>Sem dados ainda nas últimas 24h.</span>
                  ) : (
                    Object.entries(data.modeBreakdown24h)
                      .sort((a, b) => b[1] - a[1])
                      .map(([m, count]) => (
                        <span key={m} className="party-mini-chip">
                          <span>{MODE_LABELS[m] || m}</span>
                          <strong>{count}</strong>
                        </span>
                      ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Automated Industry Benchmarks & Top 3 "So What?" Card (Daily for Days 1-7, Weekly thereafter) */}
      {data?.benchmarkReport && (
        <div className="card stack-md">
          <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <span className="category-tag">
                {data.benchmarkReport.cadence === 'daily' ? '📅 ' : '📆 '}
                {data.benchmarkReport.cadenceLabel}
              </span>
              <h2 style={{ fontSize: '1.25rem', marginTop: '0.35rem' }}>
                📊 Benchmarks da Indústria & Top 3 "So What?"
              </h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', margin: 0 }}>
                {data.benchmarkReport.cadenceHint}
              </p>
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-soft)', fontWeight: 700 }}>
              Período: {data.benchmarkReport.periodKey}
            </span>
          </div>

          <div className="traffic-windows-grid">
            {(data.benchmarkReport.benchmarks || []).map((b) => {
              const pillBg =
                b.status === 'above'
                  ? '#dcfce7'
                  : b.status === 'on_track'
                    ? '#fef9c3'
                    : '#fee2e2';
              const pillColor =
                b.status === 'above'
                  ? '#166534'
                  : b.status === 'on_track'
                    ? '#854d0e'
                    : '#991b1b';
              const statusTxt =
                b.status === 'above'
                  ? '🟢 Acima'
                  : b.status === 'on_track'
                    ? '🟡 Na média'
                    : '🔴 Abaixo';
              return (
                <div key={b.id} className="traffic-window-card">
                  <div className="row-between" style={{ gap: '0.3rem' }}>
                    <span className="traffic-window-label">{b.label}</span>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        padding: '0.12rem 0.42rem',
                        borderRadius: '999px',
                        background: pillBg,
                        color: pillColor,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {statusTxt}
                    </span>
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, marginTop: '0.2rem' }}>
                    {b.actualLabel}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', marginTop: '0.15rem' }}>
                    {b.benchmarkLabel}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="stack-sm">
            <strong style={{ fontSize: '0.94rem' }}>🎯 Top 3 Conclusões & Ações ("So What?")</strong>
            {(data.benchmarkReport.topInsights || []).map((ins) => (
              <div
                key={ins.rank}
                className="card-subtle stack-sm"
                style={{
                  gap: '0.28rem',
                  borderLeft: `4px solid ${
                    ins.tone === 'good'
                      ? '#16a34a'
                      : ins.tone === 'action'
                        ? '#dc2626'
                        : '#d97706'
                  }`,
                }}
              >
                <div className="row-between" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.92rem' }}>
                    {ins.rank}. {ins.title}
                  </strong>
                  <span style={{ fontSize: '0.74rem', fontWeight: 800 }}>{ins.badge}</span>
                </div>
                <p style={{ fontSize: '0.83rem', color: 'var(--ink-muted)', margin: 0 }}>
                  <strong>Dados:</strong> {ins.evidence}
                </p>
                <p style={{ fontSize: '0.84rem', margin: 0 }}>
                  <strong>So what?</strong> {ins.soWhat}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rejected Answers Radar (1-click Approve / Dismiss) */}
      <div className="card stack-md">
        <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem' }}>📡 Radar de Respostas Rejeitadas (1-Clique)</h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', margin: 0 }}>
              {showSingletons
                ? 'A mostrar todas as respostas rejeitadas (incluindo 1×).'
                : 'Apenas respostas repetidas (≥ 2×) para cortar o ruído. Aprova com 1 clique para ficarem ativas na hora!'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <span className="km-badge" style={{ background: 'var(--azulejo-soft)', color: 'var(--azulejo-dark)' }}>
              {missedList.length} por rever
            </span>
            {(singletonCount > 0 || showSingletons) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const next = !showSingletons;
                  setShowSingletons(next);
                  loadMissed(next);
                }}
              >
                {showSingletons ? 'Só ≥ 2×' : `Ver 1× (${singletonCount})`}
              </button>
            )}
          </div>
        </div>

        {missedNotice && (
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: missedNotice.startsWith('✅') ? 'var(--olive)' : 'var(--ink-muted)' }}>
            {missedNotice}
          </div>
        )}

        {missedList.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: 0 }}>
            {showSingletons
              ? 'Tudo limpo! Não há respostas rejeitadas pendentes neste momento.'
              : 'Tudo limpo nas respostas ≥ 2×! Não há respostas repetidas pendentes.'}
          </p>
        ) : (
          <div className="stack-sm">
            {missedList.slice(0, 15).map((item) => {
              const busy = missedBusyId === item.id;
              return (
                <div
                  key={item.id}
                  className="card-subtle stack-sm"
                  style={{ gap: '0.4rem' }}
                >
                  <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ fontSize: '0.96rem' }}>"{item.text}"</strong>{' '}
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          color: 'var(--terracotta)',
                        }}
                      >
                        ({item.count}×)
                      </span>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        {item.journeyTheme} · P{item.qIdx + 1}: {item.prompt}
                      </div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: '0.35rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => handleResolveMissed(item, 'approve', 55)}
                    >
                      +55 km
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => handleResolveMissed(item, 'approve', 75)}
                    >
                      +75 km
                    </button>
                    <button
                      type="button"
                      className="btn btn-terracotta btn-sm"
                      disabled={busy}
                      onClick={() => handleResolveMissed(item, 'approve', 100)}
                    >
                      +100 km (Lince)
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => handleResolveMissed(item, 'dismiss')}
                    >
                      ✕ Ignorar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Traffic Sources / Referrers / UTM Card */}
      {data && (() => {
        const rows =
          sourceAudience === 'new'
            ? data.trafficSourcesNew?.[sourceWindow] || []
            : data.trafficSources?.[sourceWindow] || [];
        const totalVis = Math.max(1, rows.reduce((s, r) => s + (r.visitors || 0), 0));
        return (
          <div className="card stack-md">
            <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: '1.2rem' }}>🧭 Origem do Tráfego (Referrers & Links Virais)</h2>
                <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', margin: 0 }}>
                  {sourceAudience === 'new'
                    ? 'Apenas 1.ª visita (novos utilizadores sem histórico prévio neste browser).'
                    : <>De onde vêm as sessões: WhatsApp (<code>?src=wa</code>), LinkedIn, Salas, Duelos, Ligas, Google ou acesso direto.</>}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                <div className="subtabs" style={{ margin: 0 }}>
                  {[
                    ['all', 'Todas'],
                    ['new', 'Apenas Novos'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`subtab ${sourceAudience === k ? 'active' : ''}`}
                      onClick={() => setSourceAudience(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="subtabs" style={{ margin: 0 }}>
                  {[
                    ['h24', '24h'],
                    ['d7', '7 dias'],
                    ['d28', '28 dias'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`subtab ${sourceWindow === k ? 'active' : ''}`}
                      onClick={() => setSourceWindow(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {rows.length === 0 ? (
              <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: 0 }}>
                {sourceAudience === 'new'
                  ? 'Sem novos utilizadores registados neste período ainda (rastreio de novos utilizadores ativo a partir de agora).'
                  : 'Sem dados de origem neste período ainda.'}
              </p>
            ) : (
              <div className="stack-sm">
                {rows.map((r) => {
                  const pct = Math.round(((r.visitors || 0) / totalVis) * 100);
                  const barColor =
                    r.source === 'whatsapp'
                      ? '#16a34a'
                      : r.source === 'linkedin'
                        ? '#0A66C2'
                        : r.source === 'grupo' || r.source === 'desafio' || r.source === 'liga'
                          ? 'var(--terracotta)'
                          : r.source === 'reddit'
                            ? '#ea580c'
                            : 'var(--azulejo)';
                  return (
                    <div key={r.source} className="stack-sm" style={{ gap: '0.24rem' }}>
                      <div className="row-between" style={{ fontSize: '0.86rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span>
                          <strong>{SOURCE_LABELS[r.source] || `🏷️ ${r.source}`}</strong>
                        </span>
                        <span style={{ color: 'var(--ink-muted)', fontSize: '0.82rem' }}>
                          <strong>{r.visitors}</strong> {sourceAudience === 'new' ? 'novos' : 'únicos'} ({pct}%) · 🏁 <strong>{r.completed || 0}</strong> concluídos · 💬 <strong>{r.whatsappShares || 0}</strong> partilhas
                        </span>
                      </div>
                      <div className="timer-bar-outer" style={{ height: '7px' }}>
                        <div
                          className="timer-bar-inner"
                          style={{ width: `${Math.max(3, pct)}%`, background: barColor }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Recent Players Table */}
      {data && (
        <div className="card stack-md">
          <div className="row-between" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ fontSize: '1.2rem' }}>👥 Quem Jogou Recentemente</h2>
              <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', margin: 0 }}>
                Últimas 30 jogadas registadas (contas Google e convidados no ranking).
              </p>
            </div>
            <div className="subtabs" style={{ margin: 0 }}>
              {[
                ['all', 'Todos'],
                ['classic', '🧭 Clássico'],
                ['sub15', '🎒 Júnior'],
                ['special', '✨ Especiais'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`subtab ${recentFilter === k ? 'active' : ''}`}
                  onClick={() => setRecentFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {recentPlayers.length === 0 ? (
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: 0 }}>
              Sem jogadas registadas neste filtro ainda.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Jogador</th>
                    <th>Modo</th>
                    <th>Km</th>
                    <th>Acertos</th>
                    <th>Data/Hora</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPlayers.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.nickname}</strong>{' '}
                        <span style={{ fontSize: '0.72rem', color: 'var(--ink-soft)' }}>
                          {p.isGuest ? '(Convidado)' : ''}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.84rem' }}>
                        {p.division === 'sub15'
                          ? `🎒 ${p.journeyId}`
                          : p.division === 'special'
                            ? `✨ ${p.journeyId}`
                            : `🧭 ${p.journeyId}`}
                      </td>
                      <td>
                        <strong>{p.totalKm} km</strong>
                      </td>
                      <td style={{ fontSize: '0.84rem', color: 'var(--ink-muted)' }}>
                        {p.hits !== null && p.hits !== undefined ? `${p.hits}/7` : '—'}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--ink-soft)', whiteSpace: 'nowrap' }}>
                        {formatShortAt(p.atIso)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Global Live Players Map */}
      {data && <LiveWorldMap geoMap={data.geoMap} />}

      {/* Google Analytics 4 (GA4) Configuration Card */}
      <form className="card stack-md" onSubmit={handleSaveGa4}>
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: '1.22rem' }}>
              <Activity size={18} style={{ verticalAlign: '-3px', marginRight: '0.4rem' }} />
              Ligação Google Analytics 4 (GA4)
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              Cola aqui o teu ID do Google Analytics 4 (G-XXXXXXXXXX) ou Google Tag Manager (GTM-XXXXXXXX) para ativar relatórios completos em tempo real sem precisar de novo deploy.
            </p>
          </div>
          <span
            className="km-badge"
            style={{
              background: appConfig.ga4MeasurementId ? '#dcfce7' : 'var(--bg-subtle)',
              color: appConfig.ga4MeasurementId ? '#166534' : 'var(--ink-muted)',
            }}
          >
            {appConfig.ga4MeasurementId ? `✓ Ativo (${appConfig.ga4MeasurementId})` : 'Por configurar'}
          </span>
        </div>

        <div className="duel-creator-form">
          <input
            id="ga4-measurement-input"
            className="input"
            placeholder="G-XXXXXXXXXX ou GTM-XXXXXXXX"
            value={ga4Input}
            onChange={(e) => setGa4Input(e.target.value)}
            maxLength={32}
            style={{ flex: '1 1 220px' }}
          />
          <button type="submit" className="btn btn-primary" disabled={ga4Saving}>
            <Check size={16} />
            {ga4Saving ? 'A guardar…' : 'Guardar GA4'}
          </button>
          <a
            className="btn btn-secondary"
            href="https://analytics.google.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={15} />
            Abrir GA4
          </a>
        </div>

        {ga4Status && (
          <div style={{ fontSize: '0.86rem', fontWeight: 700, color: ga4Status.startsWith('✅') ? 'var(--olive)' : 'var(--terracotta)' }}>
            {ga4Status}
          </div>
        )}
      </form>

      {/* Daily Reminders Config (WhatsApp Channel + FCM Push Broadcast) */}
      <div className="card stack-md">
        <div className="row-between">
          <div>
            <h2 style={{ fontSize: '1.22rem' }}>
              <Bell size={18} style={{ verticalAlign: '-3px', marginRight: '0.4rem' }} />
              Lembretes Diários (Push FCM & Canal de WhatsApp)
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
              Cola o link do teu Canal de WhatsApp e a Web Push VAPID key do Firebase para ativar lembretes diários sem precisar de novo deploy.
            </p>
          </div>
          <span className="km-badge" style={{ background: 'var(--azulejo-soft)', color: 'var(--azulejo-dark)' }}>
            {pushCount} {pushCount === 1 ? 'subscritor Push' : 'subscritores Push'}
          </span>
        </div>

        <form
          className="stack-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            setRemSaving(true);
            setRemStatus('');
            try {
              const res = await apiFetch('/api/curator/config', {
                method: 'POST',
                body: JSON.stringify({
                  remindersOnly: true,
                  fcmVapidKey: vapidInput.trim(),
                  whatsappChannelUrl: waChannelInput.trim(),
                }),
              });
              if (res?.config) {
                onConfigSaved?.(res.config);
                setRemStatus('✅ Definições de lembretes guardadas e ativas!');
              }
            } catch (err) {
              setRemStatus(err.message || 'Erro ao guardar lembretes.');
            } finally {
              setRemSaving(false);
            }
          }}
        >
          <div className="grid-2">
            <label className="stack-sm">
              <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>Link do Canal de WhatsApp</span>
              <input
                className="input"
                placeholder="https://whatsapp.com/channel/..."
                value={waChannelInput}
                onChange={(e) => setWaChannelInput(e.target.value)}
              />
            </label>
            <label className="stack-sm">
              <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>Firebase Web Push VAPID Key</span>
              <input
                className="input"
                placeholder="BEl62iUYgUivxIkv69yViEuiBIa..."
                value={vapidInput}
                onChange={(e) => setVapidInput(e.target.value)}
              />
            </label>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={remSaving}>
              <Check size={15} />
              {remSaving ? 'A guardar…' : 'Guardar Lembretes'}
            </button>
            <a
              className="btn btn-secondary btn-sm"
              href="https://console.firebase.google.com/project/terriola-pt-game/settings/cloudmessaging"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} />
              Obter VAPID Key no Firebase
            </a>
          </div>
          {remStatus && (
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: remStatus.startsWith('✅') ? 'var(--olive)' : 'var(--terracotta)' }}>
              {remStatus}
            </div>
          )}
        </form>

        <form
          className="card-subtle stack-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            setPushSending(true);
            setPushSendResult('');
            try {
              const res = await apiFetch('/api/curator/reminders/send', {
                method: 'POST',
                body: JSON.stringify({ title: pushTitle, body: pushBody }),
              });
              setPushSendResult(
                `✅ Enviado a ${res.sent} subscritores (ignorados ${res.skippedAlreadyPlayed} que já jogaram hoje${res.failed ? `, ${res.failed} falharam` : ''}).`
              );
              loadTraffic(true);
            } catch (err) {
              setPushSendResult(err.message || 'Erro ao enviar notificações.');
            } finally {
              setPushSending(false);
            }
          }}
        >
          <strong style={{ fontSize: '0.92rem' }}>Enviar Push de Lembrete Agora (só para quem ainda não jogou hoje)</strong>
          <div className="grid-2">
            <input
              className="input"
              placeholder="Título (opcional — usa o tema de hoje por defeito)"
              value={pushTitle}
              onChange={(e) => setPushTitle(e.target.value)}
              maxLength={80}
            />
            <input
              className="input"
              placeholder="Mensagem (opcional)"
              value={pushBody}
              onChange={(e) => setPushBody(e.target.value)}
              maxLength={180}
            />
          </div>
          <div className="row">
            <button type="submit" className="btn btn-terracotta btn-sm" disabled={pushSending || pushCount === 0}>
              <Send size={14} />
              {pushSending ? 'A enviar…' : `Enviar Push (${pushCount})`}
            </button>
          </div>
          {pushSendResult && (
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: pushSendResult.startsWith('✅') ? 'var(--olive)' : 'var(--terracotta)' }}>
              {pushSendResult}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
