/**
 * Real-Time AI Judge for Voltinha ("Devia contar!").
 * Grounds candidate answers with pt.wikipedia.org / en.wikipedia.org search snippets
 * and evaluates factual validity via Vertex AI Gemini Flash (europe-west1).
 */

import { GoogleAuth } from 'google-auth-library';
import { normalizePt } from './matcher.js';

const GCP_PROJECT = process.env.GOOGLE_CLOUD_PROJECT || 'terriola-pt-game';
const VERTEX_LOCATION = 'global';
const VERTEX_MODEL = 'gemini-3-flash-preview';

function getVertexEndpoint() {
  const host =
    VERTEX_LOCATION === 'global'
      ? 'aiplatform.googleapis.com'
      : `${VERTEX_LOCATION}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${GCP_PROJECT}/locations/${VERTEX_LOCATION}/publishers/google/models/${VERTEX_MODEL}:generateContent`;
}

let cachedAuth = null;

async function getVertexAccessToken() {
  if (!cachedAuth) {
    cachedAuth = new GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    });
  }
  const client = await cachedAuth.getClient();
  const tokenRes = await client.getAccessToken();
  return typeof tokenRes === 'string' ? tokenRes : tokenRes?.token || '';
}

async function fetchWikiContext(query, lang = 'pt') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=3&utf8=1&format=json`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'VoltinhaPT/1.0 (https://voltinha.pt)' },
    });
    if (!res.ok) return '';
    const data = await res.json();
    const hits = data?.query?.search || [];
    if (!hits.length) return '';
    return hits
      .map((h) => `- ${h.title}: ${String(h.snippet || '').replace(/<[^>]+>/g, '')}`)
      .join('\n');
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function judgeAnswerWithAI({
  prompt,
  ruleNote = '',
  category = '',
  existingSample = [],
  submittedText,
  isSub15 = false,
}) {
  const cleanText = String(submittedText || '').trim();
  if (cleanText.length < 2 || cleanText.length > 60) {
    return { evaluated: false, valid: false, reason: 'Texto inválido.' };
  }

  // 1. Gather fast factual grounding from Wikipedia (PT first, EN fallback)
  let wikiNotes = await fetchWikiContext(cleanText, 'pt');
  if (!wikiNotes) {
    wikiNotes = await fetchWikiContext(cleanText, 'en');
  }

  // 2. Call Vertex AI Gemini Flash
  let token = '';
  try {
    token = await getVertexAccessToken();
  } catch (err) {
    return { evaluated: false, valid: false, reason: `Auth unavailable: ${err.message}` };
  }
  if (!token) {
    return { evaluated: false, valid: false, reason: 'No Vertex token' };
  }

  const endpoint = getVertexEndpoint();

  const systemPrompt = [
    'És o Juiz Oficial do jogo português de cultura geral Voltinha (semelhante ao Pointless / Boreen).',
    'A tua tarefa é decidir com RIGOR FACTUAL se a resposta submetida por um jogador é 100% válida para a pergunta e regra indicadas.',
    'REGRAS ESTRITAS:',
    '1. Só aproves (valid: true) se tiveres certeza factual absoluta de que a resposta cumpre a pergunta E a nota de regra.',
    '2. Rejeita (valid: false) respostas vagas/genéricas demais (ex.: "Bacalhau" quando se pede um prato específico, "João" sem número de rei), categorias erradas, nomes inventados, insultos ou frases irrelevantes.',
    '3. Se for válida, devolve o nome canónico bem escrito em Português Europeu (pt-PT) em canonicalName.',
    '4. Atribui km de raridade com rigor extremo: 55 (conhecida/comum), 75 (rara / ótima resposta de especialista — PADRÃO para respostas difíceis como Esmoriz ou Beşiktaş), ou 100 EXCLUSIVAMENTE para respostas lendárias de "1 em 200 pessoas em Portugal em 30 segundos" (ex.: Tractor SC no Irão treinado pelo Toni, uma aldeia <1500 hab. ou facto histórico muito obscuro). Na dúvida, devolve SEMPRE 75.',
    '5. Responde APENAS em JSON válido com os campos: {"valid": boolean, "canonicalName": string, "km": 55|75|100, "reason": string (curto, pt-PT)}.',
  ].join('\n');

  const userPrompt = [
    `Modo: ${isSub15 ? 'Voltinha Júnior (Sub-15)' : 'Voltinha Clássico (Portugal)'}`,
    `Categoria: ${category}`,
    `Pergunta: ${prompt}`,
    ruleNote ? `Regra: ${ruleNote}` : '',
    existingSample.length > 0 ? `Exemplos já aceites: ${existingSample.slice(0, 12).join(', ')}` : '',
    `Resposta do jogador: "${cleanText}"`,
    wikiNotes ? `Contexto Wikipédia:\n${wikiNotes}` : 'Contexto Wikipédia: (nenhum resultado direto)',
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 220,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[aiJudge] Vertex HTTP ${res.status}: ${errTxt.slice(0, 180)}`);
      return { evaluated: false, valid: false, reason: `Vertex HTTP ${res.status}: ${errTxt.slice(0, 120)}` };
    }

    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson);
    const valid = Boolean(parsed?.valid);
    const km = [55, 75, 100].includes(Number(parsed?.km)) ? Number(parsed.km) : 75;
    const canonicalName = String(parsed?.canonicalName || cleanText).trim().slice(0, 64);
    const reason = String(parsed?.reason || '').trim().slice(0, 160);

    return {
      evaluated: true,
      valid,
      canonicalName: canonicalName || cleanText,
      km,
      reason,
    };
  } catch (err) {
    return { evaluated: false, valid: false, reason: err.message || 'AI judge timeout' };
  } finally {
    clearTimeout(timer);
  }
}

const bombAiCache = new Map();

/**
 * Turbo live AI judge for Bomba Voltinha (~400-700ms, 2.5s hard timeout).
 * Skips Wikipedia lookup for speed and caches results in memory so repeated
 * answers resolve in 0ms.
 */
export async function judgeBombAnswerFast({
  prompt,
  ruleNote = '',
  category = '',
  existingSample = [],
  submittedText,
  isSub15 = false,
}) {
  const cleanText = String(submittedText || '').trim();
  if (cleanText.length < 2 || cleanText.length > 50) {
    return { evaluated: false, valid: false };
  }

  const cacheKey = `${String(prompt || '').toLowerCase().trim()}::${cleanText.toLowerCase()}`;
  if (bombAiCache.has(cacheKey)) {
    return bombAiCache.get(cacheKey);
  }

  let token = '';
  try {
    token = await getVertexAccessToken();
  } catch {
    return { evaluated: false, valid: false };
  }
  if (!token) return { evaluated: false, valid: false };

  const endpoint = getVertexEndpoint();

  const systemPrompt = [
    'És o juiz ultrarrápido do jogo português Bomba Voltinha.',
    'Decide se a resposta do jogador é factualmente válida para a pergunta e regra.',
    'Sê justo com pequenos erros ortográficos ou nomes populares (ex: "nike", "cr7", "stranger things", "crumbl"), mas rejeita respostas inventadas, vagas demais, erradas ou insultos.',
    'Responde APENAS JSON: {"valid": boolean, "canonicalName": string, "km": 55|75|100}.',
  ].join('\n');

  const userPrompt = [
    `Modo: ${isSub15 ? 'Júnior' : 'Clássico'}`,
    `Categoria: ${category}`,
    `Pergunta: ${prompt}`,
    ruleNote ? `Regra: ${ruleNote}` : '',
    existingSample.length > 0 ? `Exemplos válidos: ${existingSample.slice(0, 8).join(', ')}` : '',
    `Resposta: "${cleanText}"`,
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.05,
          maxOutputTokens: 110,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[aiJudge/bomb] Vertex HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
      return { evaluated: false, valid: false };
    }
    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson);
    const result = {
      evaluated: true,
      valid: Boolean(parsed?.valid),
      canonicalName: String(parsed?.canonicalName || cleanText).trim().slice(0, 56) || cleanText,
      km: [55, 75, 100].includes(Number(parsed?.km)) ? Number(parsed.km) : 75,
    };

    if (bombAiCache.size > 1000) {
      const firstKey = bombAiCache.keys().next().value;
      if (firstKey) bombAiCache.delete(firstKey);
    }
    bombAiCache.set(cacheKey, result);
    return result;
  } catch {
    return { evaluated: false, valid: false };
  } finally {
    clearTimeout(timer);
  }
}

const dailyAiCache = new Map();

/**
 * Live AI Judge fallback for the Daily Game (POST /api/journeys/:id/check).
 * Runs automatically on local `no_match` (~450-800ms, 3.8s hard timeout, cached in memory)
 * so genuinely valid rare Portuguese answers (or minor preposition/spelling variants)
 * are accepted immediately without forcing a manual appeal under a 30s clock.
 */
export async function judgeDailyAnswerLive({
  prompt,
  ruleNote = '',
  category = '',
  existingSample = [],
  submittedText,
  isSub15 = false,
}) {
  const cleanText = String(submittedText || '').trim();
  if (cleanText.length < 2 || cleanText.length > 56) {
    return { evaluated: false, valid: false };
  }

  const cacheKey = `${isSub15 ? 'sub15' : 'classic'}::${String(prompt || '').toLowerCase().trim()}::${cleanText.toLowerCase()}`;
  if (dailyAiCache.has(cacheKey)) {
    return dailyAiCache.get(cacheKey);
  }

  let token = '';
  try {
    token = await getVertexAccessToken();
  } catch {
    return { evaluated: false, valid: false };
  }
  if (!token) return { evaluated: false, valid: false };

  const endpoint = getVertexEndpoint();

  const systemPrompt = [
    'És o Juiz Oficial em tempo real do jogo diário português Voltinha (cultura geral e Portugal, estilo Pointless).',
    'Decide com RIGOR FACTUAL se a resposta do jogador é 100% válida para a pergunta e regra indicadas.',
    'REGRAS:',
    '1. Aprova (valid: true) se for factualmente correta e cumprir a pergunta E a regra, mesmo sendo rara/obscura (ex: fármaco da Bial "Zebinix", cientista "Abade Correia da Serra", clube histórico "Hóquei Clube de Sintra", gíria portuguesa "Rasco").',
    '2. Aceita pequenos deslizes de preposição, acento ou ortografia (ex: "Póvoa do Lanhoso" -> canonicalName "Póvoa de Lanhoso").',
    '3. Rejeita (valid: false) respostas vagas/genéricas demais, categorias erradas, nomes inventados, insultos ou frases irrelevantes.',
    '4. Devolve canonicalName bem escrito em Português Europeu (pt-PT) e km de raridade com rigor extremo: 55 (conhecida/comum), 75 (rara / ótima resposta de especialista — PADRÃO para respostas difíceis como Esmoriz ou Beşiktaş), ou 100 EXCLUSIVAMENTE para respostas lendárias de "1 em 200 pessoas em Portugal em 30 segundos" (ex.: Tractor SC no Irão treinado pelo Toni, uma aldeia <1500 hab. ou facto histórico muito obscuro). Na dúvida, devolve SEMPRE 75.',
    '5. Responde APENAS JSON válido: {"valid": boolean, "canonicalName": string, "km": 55|75|100, "reason": string}.',
  ].join('\n');

  const userPrompt = [
    `Modo: ${isSub15 ? 'Voltinha Júnior (Sub-15)' : 'Voltinha Clássico (Portugal)'}`,
    `Categoria: ${category}`,
    `Pergunta: ${prompt}`,
    ruleNote ? `Regra: ${ruleNote}` : '',
    existingSample.length > 0 ? `Exemplos já aceites: ${existingSample.slice(0, 10).join(', ')}` : '',
    `Resposta do jogador: "${cleanText}"`,
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3800);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.05,
          maxOutputTokens: 150,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[aiJudge/daily] Vertex HTTP ${res.status}: ${errTxt.slice(0, 140)}`);
      return { evaluated: false, valid: false };
    }

    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson);
    const result = {
      evaluated: true,
      valid: Boolean(parsed?.valid),
      canonicalName: String(parsed?.canonicalName || cleanText).trim().slice(0, 64) || cleanText,
      km: [55, 75, 100].includes(Number(parsed?.km)) ? Number(parsed.km) : 75,
      reason: String(parsed?.reason || '').trim().slice(0, 140),
    };

    if (dailyAiCache.size > 1500) {
      const firstKey = dailyAiCache.keys().next().value;
      if (firstKey) dailyAiCache.delete(firstKey);
    }
    dailyAiCache.set(cacheKey, result);
    return result;
  } catch (err) {
    console.warn('[aiJudge/daily] error:', err?.message || err);
    return { evaluated: false, valid: false };
  } finally {
    clearTimeout(timer);
  }
}

const VALID_CALIBRATED_KM = [10, 25, 40, 55, 75, 100];
const MAX_SUGGESTION_SEEDED_LYNX = 2;

function cleanAnswerLabel(raw) {
  return String(raw || '')
    .replace(/^(?:comuns?|médias?|medias?|raras?|difíceis?|dificeis?|exemplos?|ex\.?|respostas?)\s*:\s*/i, '')
    .replace(/^\s*[-*•\d.)]+\s+/, '')
    .replace(/\.$/, '')
    .trim();
}

function splitParentheticalAlias(rawName) {
  const m = String(rawName || '').match(/^([^(]+?)\s*\(\s*(?:ou|tamb[ée]m|aka|ex\.?:?)?\s*([^)]+)\)\s*$/i);
  if (!m) return { name: rawName, extraAliases: [] };
  const name = m[1].trim();
  const extraAliases = m[2]
    .split(/[,;/|]|\bou\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 64);
  return { name: name || rawName, extraAliases };
}

/**
 * Deterministic Option-A sanitizer for any answer list (AI-generated or fallback):
 * - Strips heading prefixes (e.g. "Comuns:", "Raras:") and parenthetical "(ou ...)" variants
 * - Deduplicates by normalizePt(name)
 * - Enforces valid km tiers (10, 25, 40, 55, 75, 100)
 * - Caps seeded 100 km (Lince) answers to at most MAX_SUGGESTION_SEEDED_LYNX (2),
 *   demoting any overflow 100 km answers to 75 km (Lontra).
 */
export function sanitizeCalibratedAnswers(rawAnswers = [], maxLynx = MAX_SUGGESTION_SEEDED_LYNX) {
  const byNorm = new Map();
  const ordered = [];

  for (const item of Array.isArray(rawAnswers) ? rawAnswers : []) {
    const rawName = typeof item === 'string' ? item : item?.name;
    const stripped = cleanAnswerLabel(rawName);
    if (!stripped) continue;
    const { name, extraAliases } = splitParentheticalAlias(stripped);
    const cleanName = name.trim().slice(0, 64);
    const norm = normalizePt(cleanName);
    if (!norm || cleanName.length < 2) continue;

    const rawKm = Number(typeof item === 'object' ? item?.km : 40);
    const km = VALID_CALIBRATED_KM.includes(rawKm) ? rawKm : 40;
    const inputAliases = Array.isArray(item?.aliases) ? item.aliases : [];
    const mergedAliases = [];
    const seenAlias = new Set([norm]);
    for (const al of [...inputAliases, ...extraAliases]) {
      const cleanAl = cleanAnswerLabel(al).slice(0, 64);
      const normAl = normalizePt(cleanAl);
      if (cleanAl.length >= 2 && normAl && !seenAlias.has(normAl)) {
        seenAlias.add(normAl);
        mergedAliases.push(cleanAl);
      }
    }

    if (byNorm.has(norm)) {
      const existing = byNorm.get(norm);
      const exSeen = new Set([norm, ...(existing.aliases || []).map((a) => normalizePt(a))]);
      for (const al of mergedAliases) {
        const na = normalizePt(al);
        if (na && !exSeen.has(na)) {
          exSeen.add(na);
          existing.aliases.push(al);
        }
      }
      continue;
    }

    const entry = {
      name: cleanName,
      km,
      aliases: mergedAliases.slice(0, 6),
    };
    byNorm.set(norm, entry);
    ordered.push(entry);
  }

  // Sort ascending by km (10 -> 100) while preserving relative order within each tier
  ordered.sort((a, b) => a.km - b.km);

  // Enforce Option A: at most `maxLynx` (2) seeded 100 km Lince answers
  const lynxItems = ordered.filter((a) => a.km === 100);
  if (lynxItems.length > maxLynx) {
    const keepNames = new Set(lynxItems.slice(-maxLynx).map((a) => normalizePt(a.name)));
    for (const item of ordered) {
      if (item.km === 100 && !keepNames.has(normalizePt(item.name))) {
        item.km = 75;
      }
    }
    ordered.sort((a, b) => a.km - b.km);
  }

  return ordered.slice(0, 60);
}

/**
 * Clean non-AI fallback parser for community suggestion exampleAnswers.
 * Handles section prefixes ("Comuns:", "Raras:") and distributes km tiers across 10-75
 * (reserving at most 2 Lince 100 km slots only when >= 12 examples were provided).
 */
export function parseExampleAnswersFallback(exampleAnswers = '') {
  const text = String(exampleAnswers || '');
  const lines = text.split(/\n+/);
  const rawItems = [];
  let sectionHint = null; // 'common' | 'mid' | 'rare' | null

  for (const line of lines) {
    let working = line.trim();
    if (!working) continue;
    if (/^comuns?\s*:/i.test(working)) {
      sectionHint = 'common';
      working = working.replace(/^comuns?\s*:\s*/i, '');
    } else if (/^(?:m[ée]dias?|interm[ée]dias?)\s*:/i.test(working)) {
      sectionHint = 'mid';
      working = working.replace(/^(?:m[ée]dias?|interm[ée]dias?)\s*:\s*/i, '');
    } else if (/^(?:raras?|dif[íi]ceis?)\s*:/i.test(working)) {
      sectionHint = 'rare';
      working = working.replace(/^(?:raras?|dif[íi]ceis?)\s*:\s*/i, '');
    }

    const parts = working
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      rawItems.push({ name: part, sectionHint });
    }
  }

  const total = rawItems.length;
  const withKm = rawItems.map((item, idx) => {
    let km = 40;
    if (item.sectionHint === 'common') {
      km = idx < 3 ? 10 : 25;
    } else if (item.sectionHint === 'mid') {
      km = 40;
    } else if (item.sectionHint === 'rare') {
      km = idx >= total - 2 && total >= 12 ? 100 : idx % 2 === 0 ? 55 : 75;
    } else {
      const ratio = total > 1 ? idx / (total - 1) : 0;
      if (ratio < 0.2) km = 10;
      else if (ratio < 0.42) km = 25;
      else if (ratio < 0.65) km = 40;
      else if (ratio < 0.84) km = 55;
      else if (total >= 12 && idx >= total - 2) km = 100;
      else km = 75;
    }
    return { name: item.name, km, aliases: [] };
  });

  return sanitizeCalibratedAnswers(withKm, MAX_SUGGESTION_SEEDED_LYNX);
}

/**
 * Generates a full, factually verified, Option-A-calibrated pt-PT answer list
 * when a Curator approves a community question suggestion.
 */
export async function generateCalibratedAnswersForSuggestion({
  prompt,
  category = 'Vida Portuguesa',
  ruleNote = '',
  exampleAnswers = '',
}) {
  const cleanPrompt = String(prompt || '').trim();
  const cleanRule = String(ruleNote || '').trim();
  const cleanExamples = String(exampleAnswers || '').trim();
  if (cleanPrompt.length < 6) {
    return { ok: false, reason: 'Enunciado demasiado curto.', answers: [] };
  }

  let token = '';
  try {
    token = await getVertexAccessToken();
  } catch (err) {
    return {
      ok: false,
      reason: `Vertex auth indisponível: ${err.message}`,
      answers: parseExampleAnswersFallback(cleanExamples),
    };
  }
  if (!token) {
    return {
      ok: false,
      reason: 'Sem token Vertex AI.',
      answers: parseExampleAnswersFallback(cleanExamples),
    };
  }

  const endpoint = getVertexEndpoint();

  const systemPrompt = [
    'És o Curador Chefe da Voltinha (voltinha.pt), o jogo diário português de trivia ao estilo Pointless/Boreen.',
    'Quando um administrador aprova uma sugestão de pergunta da comunidade, preparas a lista calibrada de respostas em Português Europeu (pt-PT).',
    'REGRAS OBRIGATÓRIAS:',
    '1. RIGOR FACTUAL ABSOLUTO: inclui APENAS respostas 100% reais, verificáveis e que cumpram rigorosamente a pergunta e a regra. Nunca inventes nomes.',
    '2. PRESERVA OS EXEMPLOS VÁLIDOS do utilizador (limpando prefixos como "Comuns:", "Raras:" e movendo variantes entre parênteses como "(ou SIS Sachs)" para aliases) e expande para um total de 24 a 38 respostas reais bem escolhidas.',
    '3. ESCALA DE RARIDADE (Opção A — calibração rigorosa para jogadores em Portugal com 30s):',
    '   - 10 km (Pardal): 4 a 6 respostas mais óbvias que toda a gente diz primeiro.',
    '   - 25 km (Ouriço): 5 a 7 respostas muito conhecidas.',
    '   - 40 km (Raposa): 5 a 7 respostas intermédias sólidas.',
    '   - 55 km (Lebre): 4 a 6 respostas exigentes/nicho.',
    '   - 75 km (Lontra): 4 a 8 respostas raras de especialista.',
    '   - 100 km (Lince-ibérico): EXATAMENTE 2 respostas raríssimas ("1 em 200 pessoas em Portugal em 30s"). NUNCA mais do que 2 respostas de 100 km!',
    '4. ALIASES: inclui alcunhas, formas curtas ou grafias alternativas naturais em pt-PT (ex.: "Lux Frágil" -> aliases ["Lux", "Frágil"]).',
    '5. ENUNCIADO E REGRA: devolve `calibratedPrompt` limpo em pt-PT (mantendo a ideia original) e `calibratedRuleNote` curto e claro em pt-PT (essencial para orientar os jogadores e o Juiz IA).',
    '6. Responde APENAS em JSON válido com o formato exato:',
    '{"calibratedPrompt": string, "calibratedRuleNote": string, "answers": [{"name": string, "km": 10|25|40|55|75|100, "aliases": string[]}]}',
  ].join('\n');

  const userPrompt = [
    `Categoria: ${category}`,
    `Pergunta sugerida: ${cleanPrompt}`,
    cleanRule ? `Regra sugerida: ${cleanRule}` : 'Regra sugerida: (nenhuma — cria uma regra curta e clara em pt-PT)',
    cleanExamples ? `Exemplos do jogador:\n${cleanExamples}` : 'Exemplos do jogador: (nenhum)',
  ].join('\n\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 3200,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
    });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      console.warn(`[aiJudge/calibrate] Vertex HTTP ${res.status}: ${errTxt.slice(0, 180)}`);
      return {
        ok: false,
        reason: `Vertex HTTP ${res.status}`,
        answers: parseExampleAnswersFallback(cleanExamples),
      };
    }

    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson);
    const calibratedAnswers = sanitizeCalibratedAnswers(parsed?.answers || [], MAX_SUGGESTION_SEEDED_LYNX);

    if (calibratedAnswers.length < 5) {
      return {
        ok: false,
        reason: 'Lista gerada com menos de 5 respostas válidas.',
        answers: parseExampleAnswersFallback(cleanExamples),
      };
    }

    return {
      ok: true,
      source: 'vertex_ai',
      calibratedPrompt: String(parsed?.calibratedPrompt || cleanPrompt).trim().slice(0, 200) || cleanPrompt,
      calibratedRuleNote: String(parsed?.calibratedRuleNote || cleanRule).trim().slice(0, 220) || cleanRule,
      answers: calibratedAnswers,
    };
  } catch (err) {
    console.warn('[aiJudge/calibrate] error:', err?.message || err);
    return {
      ok: false,
      reason: err?.message || 'Erro ao calibrar com IA',
      answers: parseExampleAnswersFallback(cleanExamples),
    };
  } finally {
    clearTimeout(timer);
  }
}



