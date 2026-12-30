import { Ingredient, UnitMode } from '../types/recipe';
import { formatIngredientMeasurement } from './units';

export interface StepSegment {
  text: string;
  qty?: string;
}

const STRIP_ADJECTIVES =
  /^(?:fresh|dried|ground|chopped|minced|grated|shredded|melted|softened|cold|warm|hot|large|medium|small|whole|packed|extra-virgin|extra virgin|unsalted|salted|kosher|flaky|sea|all-purpose|dark|light|granulated|finely|thinly|greek|flat-leaf)\s+/i;

function getSearchTerms(rawItem: string): string[] {
  const cleaned = rawItem
    .replace(/^\([^)]*\)\s*/, '')
    .replace(/\([^)]*\)/g, '')
    .trim();

  const terms = new Set<string>();
  if (cleaned.length >= 3) terms.add(cleaned);

  // Strip leading culinary adjectives iteratively to also match short names in steps
  let short = cleaned;
  for (let i = 0; i < 3; i++) {
    const next = short.replace(STRIP_ADJECTIVES, '').trim();
    if (next === short) break;
    short = next;
    if (short.length >= 3) terms.add(short);
  }

  return Array.from(terms);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function annotateStepWithIngredients(
  stepText: string,
  ingredients: Ingredient[],
  scale: number,
  unitMode: UnitMode
): StepSegment[] {
  // Build candidate (term -> formatted qty) sorted longest-first
  const candidates: Array<{ term: string; qty: string; ingId: string }> = [];

  for (const ing of ingredients) {
    const display = formatIngredientMeasurement(ing, scale, unitMode);
    if (!display.quantityText) continue;

    const qtyStr = `${display.isEstimated ? '~' : ''}${display.quantityText}${
      display.unitText ? ` ${display.unitText}` : ''
    }`;

    for (const term of getSearchTerms(ing.item)) {
      candidates.push({ term, qty: qtyStr, ingId: ing.id });
    }
  }

  // Sort longest term first so "lemon juice" matches before "lemon"
  candidates.sort((a, b) => b.term.length - a.term.length);

  if (candidates.length === 0) return [{ text: stepText }];

  // Find non-overlapping matches, at most once per ingredient per step
  const usedIngIds = new Set<string>();
  const matches: Array<{ start: number; end: number; qty: string }> = [];

  for (const cand of candidates) {
    if (usedIngIds.has(cand.ingId)) continue;
    const regex = new RegExp(`\\b${escapeRegExp(cand.term)}\\b`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(stepText)) !== null) {
      const start = m.index;
      const end = start + m[0].length;

      // Skip if overlapping an already-matched span
      if (matches.some((x) => start < x.end && end > x.start)) continue;

      // Skip if already preceded by a number/fraction (e.g. "1/2 cup pasta water")
      const before = stepText.slice(Math.max(0, start - 18), start);
      if (/\d\s*(?:[a-zA-Z]+\s+)?$/.test(before)) continue;

      // Skip if immediately followed by a parenthetical quantity
      const after = stepText.slice(end, end + 6);
      if (/^\s*\(\d/.test(after)) continue;

      matches.push({ start, end, qty: cand.qty });
      usedIngIds.add(cand.ingId);
      break;
    }
  }

  if (matches.length === 0) return [{ text: stepText }];

  matches.sort((a, b) => a.start - b.start);

  const segments: StepSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: stepText.slice(cursor, m.start) });
    }
    segments.push({ text: stepText.slice(m.start, m.end), qty: m.qty });
    cursor = m.end;
  }
  if (cursor < stepText.length) {
    segments.push({ text: stepText.slice(cursor) });
  }

  return segments;
}
