// Business investment and insolvencies: generated findings. Pure functions, no DOM. Data: data/business.json (scripts/fetch-business.mjs).
import { at, last, addQuarters, quarterLabel, versus, points } from './economy.js';
import { fourQuarters } from './building.js';
import { totalChange } from './trade.js';
import { pct, int } from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
export function investmentFinding(share, growth) {
  const q = last(share);
  const all = points(share).filter((p) => p.value != null);
  const top = all.reduce((a, b) => (r1(b.value) > r1(a.value) ? b : a));
  const g = growth && at(growth, q) != null ? r1(at(growth, q)) : null;
  return {
    headline: `Business investment was equal to ${pct(at(share, q))} of the economy in the ${quarterLabel(q)}`,
    detail: `That is ${versus(at(share, q), at(share, addQuarters(q, -4))).text} a year earlier. ${g == null ? '' : g === 0 ? 'After inflation, it was unchanged over the year. ' : `After inflation, it ${g > 0 ? 'grew' : 'fell'} ${pct(Math.abs(g))} over the year. `}The highest share was ${pct(top.value)}, in the ${quarterLabel(top.quarter)}.`,
    quarter: q,
  };
}

/** Companies entering insolvency over the last four quarters. */
export const insolvencyYear = (s) => fourQuarters(s, 'sum');
export function insolvencyFinding(s) {
  const y = insolvencyYear(s);
  const q = last(y);
  const [now, before] = [at(y, q), at(y, addQuarters(q, -4))];
  const c = before == null ? null : r1((now / before - 1) * 100);
  const past = points(y).filter((p) => p.value != null);
  const top = past.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    headline: `${int(now)} companies became insolvent in the year to the ${quarterLabel(q)}`,
    detail: `${c == null ? '' : c === 0 ? 'That is the same as the year before. ' : `That is ${pct(Math.abs(c))} ${c > 0 ? 'more' : 'fewer'} than the year before. `}${top.quarter === q ? `It is the most in any four quarters since these figures begin in ${s.first.slice(0, 4)}.` : `The most in any four quarters was ${int(top.value)}, in the year to the ${quarterLabel(top.quarter)}.`}`,
    quarter: q,
  };
}
export const insolvencyChange = (s) => totalChange(insolvencyYear(s), 1);
