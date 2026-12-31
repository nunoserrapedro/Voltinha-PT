/**
 * 3-Tier Novelty-First Autopilot Engine for Voltinha.
 *
 * Priority Cascade for every unfilled category slot on `dateStr`:
 *   Tier 1  — Approved community suggestions (status === 'approved', >= 5 calibrated answers)
 *   Tier 2a — Curated Novelty Reserve Bank (never-played questions, zero repeats)
 *   Tier 2b — Grounded Vertex AI Novel Question Generator (invents brand-new PT question)
 *   Tier 3  — Strictly gated last-resort fallback from non-special daily SEED_JOURNEYS
 *             (never pulls `isSpecial` packs like praias-01 / vinhos-01 / natal-01;
 *              enforces seasonality, 180d exact prompt ban, 120d fuzzy similarity guard,
 *              60d topicTag cooldown, and 30d topic super-family cooldown).
 */
import {
  DEFAULT_COOLDOWN_DAYS,
  FUZZY_SIMILARITY_COOLDOWN_DAYS,
  PROMPT_REUSE_COOLDOWN_DAYS,
  SUPER_FAMILY_COOLDOWN_DAYS,
  arePromptsTooSimilar,
  computePromptHash,
  daysApartAbs,
  getTopicCooldownMap,
  getTopicFamily,
  getTopicFamilyCooldownMap,
  inferTopicTag,
  isPromptAllowedInMonth,
} from './scheduler.js';

export const AUTOPILOT_CORE_CATEGORIES = [
  'Vida Portuguesa',
  'Geografia',
  'Música & Entretenimento',
  'História',
  'Desporto',
  'Cultura & Língua',
  'Cultura Geral',
];

export function deterministicHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeAutopilotCategory(category = '') {
  if (AUTOPILOT_CORE_CATEGORIES.includes(category)) return category;
  if (category === 'Geografia & Território') return 'Geografia';
  if (category === 'Gastronomia') return 'Vida Portuguesa';
  return 'Cultura Geral';
}

function buildHistoryContext(dateStr, allJourneys, cooldownDays, familyCooldownDays) {
  const dailyJourneys = (allJourneys || [])
    .filter((j) => !j.isSpecial && !j.isSub15 && j.dateStr)
    .sort((a, b) => (a.dateStr || '').localeCompare(b.dateStr || ''));

  const closestUseByHash = new Map(); // promptHash -> { dateStr, gap }
  const allHistoricalPrompts = [];
  const recentFuzzyPrompts = [];

  for (const j of dailyJourneys) {
    const gap = daysApartAbs(j.dateStr, dateStr);
    for (const q of j.questions || []) {
      const prompt = String(q?.prompt || '').trim();
      const ph = q?.promptHash || computePromptHash(prompt);
      if (!ph) continue;
      allHistoricalPrompts.push(prompt);
      const prev = closestUseByHash.get(ph);
      if (!prev || gap < prev.gap) {
        closestUseByHash.set(ph, { dateStr: j.dateStr, gap });
      }
      if (gap <= FUZZY_SIMILARITY_COOLDOWN_DAYS) {
        recentFuzzyPrompts.push(prompt);
      }
    }
  }

  const tagCooldownMap = getTopicCooldownMap(dateStr, dailyJourneys, cooldownDays);
  const familyCooldownMap = getTopicFamilyCooldownMap(dateStr, dailyJourneys, familyCooldownDays);
  const weekFamilyCooldownMap = getTopicFamilyCooldownMap(dateStr, dailyJourneys, 7);

  return {
    dailyJourneys,
    closestUseByHash,
    allHistoricalPrompts,
    recentFuzzyPrompts,
    tagCooldownMap,
    familyCooldownMap,
    weekFamilyCooldownMap,
  };
}

function matchesAnyFuzzy(prompt, list) {
  for (const other of list) {
    if (arePromptsTooSimilar(prompt, other)) return true;
  }
  return false;
}

/**
 * Assembles novel, non-repeating questions for unfilled category slots on `dateStr`.
 */
export async function buildNovelAutopilotSlotsForDate(
  dateStr,
  allJourneys,
  {
    cooldownDays = DEFAULT_COOLDOWN_DAYS,
    familyCooldownDays = SUPER_FAMILY_COOLDOWN_DAYS,
    skipSlots = new Set(),
    existingPrompts = new Set(),
    existingPromptTexts = [],
    usedTags = new Set(),
    usedFamilies = new Set(),
    approvedSuggestions = [],
    noveltyBank = [],
    seedJourneys = [],
    calibrateKmFn = (_q, a) => a.km,
    generateNovelFn = null,
    allowAiGeneration = true,
  } = {}
) {
  const ctx = buildHistoryContext(dateStr, allJourneys, cooldownDays, familyCooldownDays);

  const usedHashes = new Set(existingPrompts);
  const chosenPrompts = [...existingPromptTexts];
  const localTags = new Set(usedTags);
  const localFamilies = new Set(usedFamilies);
  for (const t of usedTags) localFamilies.add(getTopicFamily(t));

  const pickedSlots = [];

  // Index approved community suggestions by category (Tier 1)
  const suggestionsByCat = new Map(AUTOPILOT_CORE_CATEGORIES.map((c) => [c, []]));
  for (const sg of approvedSuggestions || []) {
    const prompt = String(sg?.calibratedPrompt || sg?.prompt || '').trim();
    const answers = Array.isArray(sg?.calibratedAnswers)
      ? sg.calibratedAnswers
      : Array.isArray(sg?.answers)
        ? sg.answers
        : [];
    if (prompt.length < 8 || answers.length < 5) continue;
    const cat = normalizeAutopilotCategory(sg.category);
    const tag = String(sg.topicTag || '').trim() || inferTopicTag({ prompt, category: cat });
    suggestionsByCat.get(cat).push({
      ...sg,
      category: cat,
      topicTag: tag,
      prompt,
      promptHash: computePromptHash(prompt),
      answers,
    });
  }

  // Index curated Novelty Reserve Bank by category (Tier 2a)
  const noveltyByCat = new Map(AUTOPILOT_CORE_CATEGORIES.map((c) => [c, []]));
  for (const nq of noveltyBank || []) {
    const prompt = String(nq?.prompt || '').trim();
    const ph = computePromptHash(prompt);
    if (!ph || !Array.isArray(nq?.answers) || nq.answers.length < 5) continue;
    const cat = normalizeAutopilotCategory(nq.category);
    const tag = nq.topicTag || inferTopicTag({ prompt, category: cat });
    noveltyByCat.get(cat).push({
      ...nq,
      category: cat,
      topicTag: tag,
      prompt,
      promptHash: ph,
    });
  }

  // Index strictly non-special, non-sub15 SEED_JOURNEYS as Tier 3 last-resort fallback ONLY
  const fallbackByCat = new Map(AUTOPILOT_CORE_CATEGORIES.map((c) => [c, []]));
  const seenFallback = new Set();
  for (const sj of seedJourneys || []) {
    if (sj.isSpecial || sj.isSub15) continue;
    for (const q of sj.questions || []) {
      const prompt = String(q?.prompt || '').trim();
      const ph = computePromptHash(prompt);
      if (!ph || seenFallback.has(ph)) continue;
      const cat = normalizeAutopilotCategory(q.category);
      const tag = q.topicTag || inferTopicTag({ prompt, category: cat });
      seenFallback.add(ph);
      fallbackByCat.get(cat).push({
        ...q,
        category: cat,
        topicTag: tag,
        prompt,
        promptHash: ph,
      });
    }
  }

  const formatSlot = (ci, cat, item, sourceTier) => {
    const calibratedAnswers = (item.answers || []).map((a) => ({
      name: a.name,
      km: calibrateKmFn(item, a),
      aliases: Array.isArray(a.aliases) ? a.aliases : [],
    }));
    return {
      index: ci,
      category: cat,
      topicTag: item.topicTag,
      prompt: item.prompt,
      promptHash: item.promptHash || computePromptHash(item.prompt),
      ruleNote: item.ruleNote || item.calibratedRuleNote || '',
      suggestedBy: item.suggestedBy || '',
      sourceSuggestionId: sourceTier === 'community_approved' ? String(item.id || '') : '',
      curatorReplaced: sourceTier === 'community_approved',
      isPerson: Boolean(item.isPerson),
      nearMisses: Array.isArray(item.nearMisses) ? item.nearMisses : [],
      fromCuratedBank: sourceTier === 'recycled_fallback',
      noveltyTier: sourceTier,
      answers: calibratedAnswers,
    };
  };

  for (let ci = 0; ci < AUTOPILOT_CORE_CATEGORIES.length; ci++) {
    if (skipSlots.has(ci)) continue;
    const cat = AUTOPILOT_CORE_CATEGORIES[ci];
    const fuzzyPool = [...ctx.recentFuzzyPrompts, ...chosenPrompts];

    const isFreshCandidate = (cand, { requireNeverUsed = true } = {}) => {
      const ph = cand.promptHash;
      if (!ph || usedHashes.has(ph)) return false;
      if (!isPromptAllowedInMonth(cand.prompt, cand.topicTag, dateStr)) return false;
      const hist = ctx.closestUseByHash.get(ph);
      if (requireNeverUsed && hist) return false;
      if (hist && hist.gap < PROMPT_REUSE_COOLDOWN_DAYS) return false;
      if (matchesAnyFuzzy(cand.prompt, fuzzyPool)) return false;
      const fam = getTopicFamily(cand.topicTag);
      if (localTags.has(cand.topicTag) || localFamilies.has(fam)) return false;
      if (ctx.weekFamilyCooldownMap[fam]) return false;
      return true;
    };

    const scoreCandidate = (cand) => {
      const tag = cand.topicTag;
      const fam = getTopicFamily(tag);
      const tagCooling = ctx.tagCooldownMap[tag] ? 1 : 0;
      const famCooling = ctx.familyCooldownMap[fam] ? 1 : 0;
      const hist = ctx.closestUseByHash.get(cand.promptHash);
      const everUsed = hist ? 1 : 0;
      const recencyPenalty = hist ? Math.max(0, 10000 - hist.gap) : 0;
      const tieHash = deterministicHash(`${dateStr}:${cat}:${cand.promptHash}`);
      return [everUsed, tagCooling, famCooling, recencyPenalty, tieHash];
    };

    const compareScored = (a, b) => {
      const sa = scoreCandidate(a);
      const sb = scoreCandidate(b);
      for (let i = 0; i < sa.length; i++) {
        if (sa[i] !== sb[i]) return sa[i] - sb[i];
      }
      return 0;
    };

    let chosen = null;
    let chosenTier = '';

    // TIER 1: Approved Community Suggestions
    const tier1 = (suggestionsByCat.get(cat) || [])
      .filter((c) => isFreshCandidate(c, { requireNeverUsed: true }))
      .sort(compareScored);
    if (tier1.length > 0) {
      chosen = tier1[0];
      chosenTier = 'community_approved';
    }

    // TIER 2a: Curated Novelty Reserve Bank (never played in daily history)
    if (!chosen) {
      const tier2aStrict = (noveltyByCat.get(cat) || [])
        .filter((c) => {
          if (!isFreshCandidate(c, { requireNeverUsed: true })) return false;
          const fam = getTopicFamily(c.topicTag);
          return !ctx.tagCooldownMap[c.topicTag] && !ctx.familyCooldownMap[fam];
        })
        .sort(compareScored);

      const tier2aRelaxedFamily =
        tier2aStrict.length > 0
          ? tier2aStrict
          : (noveltyByCat.get(cat) || [])
              .filter((c) => isFreshCandidate(c, { requireNeverUsed: true }))
              .sort(compareScored);

      if (tier2aRelaxedFamily.length > 0) {
        chosen = tier2aRelaxedFamily[0];
        chosenTier = 'novelty_bank';
      }
    }

    // TIER 2b: Grounded Vertex AI Novel Question Generator
    if (!chosen && allowAiGeneration && typeof generateNovelFn === 'function') {
      try {
        const blockedFamilies = [
          ...Object.keys(ctx.familyCooldownMap),
          ...Array.from(localFamilies),
        ];
        const aiRes = await generateNovelFn({
          category: cat,
          dateStr,
          avoidPrompts: [...ctx.allHistoricalPrompts, ...chosenPrompts],
          avoidFamilies: blockedFamilies,
          isTooSimilarFn: (p) =>
            usedHashes.has(computePromptHash(p)) ||
            ctx.closestUseByHash.has(computePromptHash(p)) ||
            matchesAnyFuzzy(p, fuzzyPool),
        });
        if (aiRes?.ok && aiRes.question) {
          const aq = aiRes.question;
          const ph = computePromptHash(aq.prompt);
          if (
            ph &&
            !usedHashes.has(ph) &&
            isPromptAllowedInMonth(aq.prompt, aq.topicTag, dateStr) &&
            !matchesAnyFuzzy(aq.prompt, fuzzyPool)
          ) {
            chosen = { ...aq, promptHash: ph };
            chosenTier = 'vertex_ai_novel';
          }
        }
      } catch {
        // Fall through safely to Tier 3
      }
    }

    // TIER 3: Last-resort fallback from non-special daily bank (strictly gated)
    if (!chosen) {
      const allFallbackPool = [
        ...(noveltyByCat.get(cat) || []),
        ...(fallbackByCat.get(cat) || []),
      ].filter((c) => {
        if (!c.promptHash || usedHashes.has(c.promptHash)) return false;
        return isPromptAllowedInMonth(c.prompt, c.topicTag, dateStr);
      });

      // Prefer questions beyond 180d exact + 120d fuzzy + 60d tag + 30d family
      const tier3Strict = allFallbackPool
        .filter((c) => isFreshCandidate(c, { requireNeverUsed: false }))
        .sort(compareScored);

      // Emergency safety net if bank is completely exhausted (still avoids exact same-day / 7-day family dup)
      const tier3Emergency =
        tier3Strict.length > 0
          ? tier3Strict
          : allFallbackPool
              .filter((c) => {
                const fam = getTopicFamily(c.topicTag);
                return !localFamilies.has(fam) && !ctx.weekFamilyCooldownMap[fam];
              })
              .sort(compareScored);

      const finalPool = tier3Emergency.length > 0 ? tier3Emergency : allFallbackPool.sort(compareScored);
      if (finalPool.length > 0) {
        chosen = finalPool[0];
        chosenTier = 'recycled_fallback';
      }
    }

    if (!chosen) continue;

    const slot = formatSlot(ci, cat, chosen, chosenTier);
    usedHashes.add(slot.promptHash);
    chosenPrompts.push(slot.prompt);
    localTags.add(slot.topicTag);
    localFamilies.add(getTopicFamily(slot.topicTag));
    pickedSlots.push(slot);
  }

  return pickedSlots;
}
