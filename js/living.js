// Income and wealth gaps, and energy prices: generated findings. Pure functions, no DOM. Data: data/living.json (scripts/fetch-living.mjs).
import { at, last, addQuarters, quarterLabel } from './economy.js';
import { pct } from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
export const yearPoints = (s) => s.values.map((value, i) => ({ year: s.first + i, value })).filter((p) => p.value != null);
const ends = (s) => { const p = yearPoints(s); return [p[0], p.at(-1)]; };
const change = (a, b, fmt) => (r1(a.value) === r1(b.value) ? `the same as in ${a.year}` : `${r1(b.value) > r1(a.value) ? 'up' : 'down'} from ${fmt(r1(a.value))} in ${a.year}`);

export function gapFinding(gap, low) {
  const [a, b] = ends(gap);
  const [c, d] = ends(low);
  return {
    headline: `Someone near the top had ${r1(b.value).toFixed(1)} times the income of someone near the bottom in ${b.year}`,
    detail: `That is ${change(a, b, (v) => `${v.toFixed(1)} times`)}. ${pct(d.value)} of people had less than half the middle income in ${d.year}, ${change(c, d, pct)}.`,
    year: b.year,
  };
}
export function wealthFinding(top, bottom) {
  const [a, b] = ends(top);
  const [, d] = ends(bottom);
  return {
    headline: `The wealthiest 10% of households held ${pct(b.value)} of all household wealth in ${b.year}`,
    detail: `That is ${change(a, b, pct)}. The 40% with the least wealth held ${pct(d.value)}.`,
    year: b.year,
  };
}
export function energyFinding(energy, all) {
  const q = [last(energy), last(all)].sort()[0];
  const over = (s, n) => r1((at(s, q) / at(s, addQuarters(q, -n)) - 1) * 100);
  const did = (v) => (v === 0 ? 'did not change' : `${v > 0 ? 'rose' : 'fell'} ${pct(Math.abs(v))}`);
  return {
    headline: `Energy prices ${did(over(energy, 4))} over the year to the ${quarterLabel(q)}`,
    detail: `Prices overall ${did(over(all, 4))}. Over 10 years, energy prices ${did(over(energy, 40))} and prices overall ${did(over(all, 40))}.`,
    quarter: q,
  };
}

/** A yearly series cut off after `year`, so that every country is compared in the same year. */
export function upTo(s, year) {
  if (!s || s.first > year) return null;
  const values = s.values.slice(0, year - s.first + 1);
  return values.some((v) => v != null) ? { ...s, values } : null;
}
/** One figure for `year`: the closest one within `within` years (an earlier year wins a tie). */
export function nearest(s, year, within) {
  const p = s && yearPoints(s).filter((x) => Math.abs(x.year - year) <= within).sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year) || a.year - b.year)[0];
  return p ? { first: year, values: [p.value], from: p.year } : null;
}
