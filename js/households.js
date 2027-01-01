// Household income, saving and debt: generated findings. Pure functions, no DOM.
// Data: data/households.json (scripts/fetch-households.mjs).
import { at, last, points, addQuarters, quarterLabel, versus } from './economy.js';
import { pct } from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
const change = (s, q, back) => { const [a, b] = [at(s, q), at(s, addQuarters(q, -back))]; return a == null || b == null ? null : (a / b - 1) * 100; };
const moved = (v) => { const x = r1(v); return x > 0 ? `risen ${pct(x)}` : x < 0 ? `fallen ${pct(-x)}` : 'not changed'; };
/** The highest figure, and the quarter it was first reached. */
export const highest = (s) => points(s).filter((p) => p.value != null).reduce((a, b) => (r1(b.value) > r1(a.value) ? b : a));

/** income, gdp: Australian indexes from the same source. */
export function incomeFinding(income, gdp) {
  const q = last(income);
  const v = r1(change(income, q, 4));
  const how = v > 0 ? `${pct(v)} higher than` : v < 0 ? `${pct(-v)} lower than` : 'the same as';
  const start = [income.first, gdp.first].sort().at(-1);
  const total = (s) => (at(s, start) == null || at(s, q) == null ? null : (at(s, q) / at(s, start) - 1) * 100);
  const [i, g] = [total(income), total(gdp)];
  return {
    headline: `Household income per person was ${how} a year earlier, after inflation`,
    detail: `This is for the ${quarterLabel(q)}.${i == null || g == null ? '' : ` Since the ${quarterLabel(start)}, when these figures begin, it has ${moved(i)}. Output per person has ${moved(g)}.`}`,
    quarter: q,
  };
}

export function growthFinding(growth, perPerson) {
  const q = [last(growth), last(perPerson)].sort()[0];
  const [a, b] = [r1(at(growth, q)), r1(at(perPerson, q))];
  const verb = (v) => (v > 0 ? `grew ${pct(v)}` : v < 0 ? `shrank ${pct(-v)}` : 'did not grow');
  const each = b > 0 ? `up ${pct(b)}` : b < 0 ? `down ${pct(-b)}` : 'unchanged';
  return {
    headline: `Australia's economy ${verb(a)} over the year. For each person, output was ${each}`,
    detail: `Both are for the year to the ${quarterLabel(q)}, with inflation removed. The gap between them is population growth.`,
    quarter: q,
  };
}

export function savingFinding(s) {
  const q = last(s);
  const now = at(s, q);
  const before = at(s, addQuarters(q, -4));
  const top = highest(s);
  return {
    headline: r1(now) >= 0 ? `Households saved ${pct(now)} of their income in the ${quarterLabel(q)}` : `Households spent more than their income in the ${quarterLabel(q)}: the saving rate was ${pct(now)}`,
    detail: `${before == null ? '' : `That is ${versus(now, before).text} a year earlier. `}The highest in this series was ${pct(top.value)}, in the ${quarterLabel(top.quarter)}.`,
    quarter: q,
  };
}

export function debtFinding(debt, housing, assets) {
  const q = [debt, housing, assets].map(last).sort()[0];
  const [d, h, a] = [debt, housing, assets].map((s) => at(s, q));
  const before = at(debt, addQuarters(q, -40));
  return {
    headline: `Households owed $${Math.round(d)} for every $100 of a year's income in the ${quarterLabel(q)}`,
    detail: `${before == null ? '' : `Ten years earlier it was $${Math.round(before)}. `}Housing loans made up $${Math.round(h)} of it. All debt was equal to ${pct(a)} of what households own.`,
    quarter: q,
  };
}

export function repaymentFinding(repayments, interest) {
  const q = [last(repayments), last(interest)].sort()[0];
  const top = highest(repayments);
  return {
    headline: `Scheduled home loan repayments took ${pct(at(repayments, q))} of household income in the ${quarterLabel(q)}`,
    detail: `${r1(top.value) === r1(at(repayments, q)) && top.quarter === q ? `That is the highest since these figures began in ${repayments.first.slice(0, 4)}.` : `The highest since these figures began in ${repayments.first.slice(0, 4)} was ${pct(top.value)}, in the ${quarterLabel(top.quarter)}.`} Interest charged on home loans was ${pct(at(interest, q))} of income.`,
    quarter: q,
  };
}

/** Average yearly growth over the `years` before each quarter, compounded, in %. */
export function growthOver(s, years) {
  if (!s) return null;
  const values = s.values.map((v, i) => { const b = s.values[i - years * 4]; return v == null || b == null ? null : ((v / b) ** (1 / years) - 1) * 100; });
  return values.some((v) => v != null) ? { ...s, values } : null;
}
