/**
 * Real-Time AI Judge for Voltinha ("Devia contar!").
 * Grounds candidate answers with pt.wikipedia.org / en.wikipedia.org search snippets
 * and evaluates factual validity via Vertex AI Gemini Flash (europe-west1).
 */

import { GoogleAuth } from 'google-auth-library';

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


