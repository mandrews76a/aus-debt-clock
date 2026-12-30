// Home building and population: generated findings. Pure functions, no DOM. Data: data/building.json (scripts/fetch-building.mjs).
import { at, last, addQuarters, quarterLabel, monthName, addMonths, mapSeries, versus, points } from './economy.js';
import { pct, int } from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
const homes = (thousands) => int(Math.round(thousands * 10) * 100); // nearest hundred
/** Total over the 12 months to each month; empty until there are 12 months in a row. */
export function yearTotal(monthly) {
  const v = monthly.values;
  return { first: monthly.first, values: v.map((_, i) => { const w = v.slice(Math.max(0, i - 11), i + 1); return w.length === 12 && w.every((x) => x != null) ? w.reduce((a, b) => a + b, 0) : null; }) };
}

export function approvalsFinding(monthly) {
  const t = yearTotal(monthly);
  const i = t.values.findLastIndex((v) => v != null);
  const month = (k) => monthName(addMonths(t.first, k));
  const [now, before] = [t.values[i], t.values[i - 12]];
  const peak = t.values.reduce((a, v, k) => (v != null && (a < 0 || v > t.values[a]) ? k : a), -1);
  const c = before == null ? null : r1((now / before - 1) * 100);
  return {
    headline: `About ${homes(now)} private homes were approved in the year to ${month(i)}`,
    detail: `${c == null ? '' : c === 0 ? 'That is the same as the year before. ' : `That is ${pct(Math.abs(c))} ${c > 0 ? 'more' : 'fewer'} than the year before. `}${peak === i ? 'It is the most in any 12 months since these figures began.' : `The most in any 12 months was about ${homes(t.values[peak])}, in the year to ${month(peak)}.`}`,
  };
}

/** People for each home. */
export const peoplePerHome = (people, stock) => mapSeries(people, (v, q) => { const h = at(stock, q); return h == null ? null : v / h; });
export const yearChange = (s) => mapSeries(s, (v, q) => { const b = at(s, addQuarters(q, -4)); return b == null ? null : (v / b - 1) * 100; });

export function homesFinding(people, stock) {
  const q = [last(people), last(stock)].sort()[0];
  const [p, h] = [yearChange(people), yearChange(stock)].map((s) => r1(at(s, q)));
  const each = peoplePerHome(people, stock);
  const start = points(each).find((x) => x.value != null);
  return {
    headline: p === h ? `The number of homes and the number of people both grew ${pct(p)} over the year to the ${quarterLabel(q)}` : `The number of homes grew ${p > h ? 'more slowly' : 'faster'} than the number of people over the year to the ${quarterLabel(q)}`,
    detail: `${p === h ? '' : `Homes grew ${pct(h)} and people ${pct(p)}. `}There were ${at(each, q).toFixed(2)} people for each home, compared with ${start.value.toFixed(2)} in the ${quarterLabel(start.quarter)}.`,
    quarter: q,
  };
}

export function spendingFinding(s) {
  const q = last(s);
  const before = at(s, addQuarters(q, -4));
  const all = points(s).filter((p) => p.value != null).map((p) => p.value);
  const v = versus(at(s, q), before);
  return {
    headline: `Spending on building and improving homes was equal to ${pct(at(s, q))} of the economy in the ${quarterLabel(q)}`,
    detail: `That is ${v.text}${v.kind === 'same' ? '' : ''} a year earlier. The average since ${s.first.slice(0, 4)} is ${pct(all.reduce((a, b) => a + b, 0) / all.length)}.`,
    quarter: q,
  };
}

/** Average growth a year over the `years` before each year, in %, for a yearly series. */
export function yearlyAverageGrowth(s, years) {
  if (!s) return null;
  const values = s.values.map((v, i) => { const b = s.values[i - years]; return v == null || b == null ? null : ((v / b) ** (1 / years) - 1) * 100; });
  return values.some((v) => v != null) ? { ...s, values } : null;
}
/** The average of the last four quarters, to smooth out one unusual quarter. */
export function fourQuarters(s, how = 'mean') {
  if (!s) return null;
  const values = s.values.map((_, i) => { const w = s.values.slice(Math.max(0, i - 3), i + 1); return w.length === 4 && w.every((x) => x != null) ? w.reduce((a, b) => a + b, 0) / (how === 'sum' ? 1 : 4) : null; });
  return values.some((v) => v != null) ? { ...s, values } : null;
}
