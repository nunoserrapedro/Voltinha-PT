/**
 * Curated Novelty Reserve Bank for Voltinha's Novelty-First Autopilot.
 * 42 brand-new, never-played, fully calibrated Portugal-authentic questions (6 per core category)
 * prioritized BEFORE any recycled fallback or AI generation.
 */
import { NOVELTY_BANK_PART_1 } from './noveltyBankPart1.js';
import { NOVELTY_BANK_PART_2 } from './noveltyBankPart2.js';

export const NOVELTY_BANK = [...NOVELTY_BANK_PART_1, ...NOVELTY_BANK_PART_2];
