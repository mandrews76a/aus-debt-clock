// Federal debt in more detail: past forecasts, what changed it, bonds maturing, unfunded super, and
// federal and state debt together. Pure functions, no DOM.
// Data: data/debt-detail.json, data/borrowing.json, data/budget.json, data/federal.json, data/states.json.
import { int, audWords, dateLabel } from './format.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (k) => `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
/** "2026-27" -> "30 June 2027". */
export const yearEnd = (fy) => `30 June ${Number(fy.slice(0, 4)) + 1}`;
/** Billions, whole: 1224 -> "$1,224b". */
export const bn = (v) => `$${int(v)}b`;
const words = (b) => audWords(b * 1e9).replace(/\.0(?= billion)/, '');

// ---------- forecasts ----------
/** Years that at least two documents forecast, oldest first. */
export function forecastYears({ updates }) {
  const n = {};
  for (const u of updates) for (const y of Object.keys(u.values)) n[y] = (n[y] ?? 0) + 1;
  return Object.keys(n).filter((y) => n[y] > 1).sort();
}
/** Every forecast for one year, in the order they were made, and the actual figure once there is one ($ billion). */
export function forecastsFor(detail, year) {
  const list = detail.forecasts.updates.filter((u) => u.values[year] != null).sort((a, b) => (a.month < b.month ? -1 : 1))
    .map((u) => ({ name: u.name, month: u.month, when: monthName(u.month), value: u.values[year], note: u.note, sourceUrl: u.sourceUrl }));
  const row = detail.years.rows.find((r) => r.year === year);
  return { year, list, actual: row && !row.estimate && row.gross != null ? row.gross / 1000 : null };
}
export function forecastFinding(detail, year) {
  const { list, actual } = forecastsFor(detail, year);
  if (!list.length) return null;
  const end = actual == null ? list.at(-1).value : Math.round(actual);
  const first = list[0];
  const gap = first.value - end;
  const vs = gap === 0 ? 'the same amount' : `${words(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'}`;
  return {
    headline: actual == null ? `Gross debt at ${yearEnd(year)} is now forecast to be ${words(end)}` : `Gross debt was ${words(end)} at ${yearEnd(year)}`,
    detail: actual == null && list.length === 1 ? '' : `The first forecast shown here, from ${first.when}, was ${words(first.value)}: ${vs}.`,
  };
}

// ---------- what changed debt in a year ----------
/** $ million: start + deficit + investments + other = end. The balances are shown as what they add to debt. */
export function debtChange(detail, budget, year) {
  const i = detail.years.rows.findIndex((r) => r.year === year);
  const [before, now] = [detail.years.rows[i - 1], detail.years.rows[i]];
  const b = budget.years.find((r) => r.year === year);
  if (before?.gross == null || now?.gross == null || !b) return null;
  const change = now.gross - before.gross;
  const [deficit, investments] = [-b.balance, -b.investments];
  return { year, estimate: now.estimate, start: before.gross, end: now.gross, change, deficit, investments, other: change - deficit - investments };
}
export function changeFinding(c) {
  // Estimates of debt are published to the nearest $1 billion, so the headline is too.
  const amount = c.estimate ? words(Math.round(Math.abs(c.change) / 1000)) : audWords(Math.abs(c.change) * 1e6);
  const way = c.change >= 0;
  const gap = (v, more, less) => `${v >= 0 ? more : less} of ${audWords(Math.abs(v) * 1e6)}`;
  return {
    headline: c.estimate ? `Federal gross debt is expected to ${way ? 'rise' : 'fall'} by about ${amount} in ${c.year}` : `Federal gross debt ${way ? 'rose' : 'fell'} by ${amount} in ${c.year}`,
    detail: `That compares with ${gap(c.deficit, 'a budget deficit', 'a budget surplus')} and ${gap(c.investments, 'loans and investments', 'money back from loans and investments')}.`,
  };
}

// ---------- bonds maturing ----------
/** Rows for the chart: each of the next `near` years, then the rest in one row ($ million). */
export function maturityRows(bonds, near = 12) {
  const all = bonds.years.map((y) => ({ label: y.year, value: y.bonds + y.indexed }));
  const rest = all.slice(near).filter((r) => r.value > 0);
  return rest.length ? [...all.slice(0, near), { label: `After ${yearEnd(all[near - 1].label)}`, value: rest.reduce((a, r) => a + r.value, 0), isRest: true }] : all.slice(0, near);
}
export function maturityFinding(bonds) {
  const total = bonds.totalBonds + bonds.totalIndexed;
  const whole = bonds.years.map((y) => ({ year: y.year, value: y.bonds + y.indexed })).filter((y) => y.year > bonds.years[0].year || bonds.asAt.slice(5, 7) === '06');
  const top = whole.reduce((a, b) => (b.value > a.value ? b : a));
  const five = bonds.years.slice(1, 6).reduce((a, y) => a + y.bonds + y.indexed, 0);
  return {
    headline: `The most bonds due in one year is ${audWords(top.value * 1e6)}, in ${top.year}`,
    detail: `The government had ${audWords(total * 1e6)} of bonds on issue at ${dateLabel(bonds.asAt)}. About ${Math.round((five / total) * 100)}% of that is due in the five years from July ${bonds.years[1].year.slice(0, 4)}.`,
  };
}

// ---------- unfunded super ----------
export function superFinding(s) {
  if (s?.liability?.value == null || s.futureFund?.value == null) return null;
  return {
    headline: `The federal government owed ${audWords(s.liability.value)} in public service and military super at ${yearEndOf(s.liability.asAt)}`,
    detail: s.futureFund.asAt === s.liability.asAt ? `The Future Fund, set up to help pay for it, held ${audWords(s.futureFund.value)} on the same date.` : `The Future Fund, set up to help pay for it, held ${audWords(s.futureFund.value)} at ${yearEndOf(s.futureFund.asAt)}.`,
  };
}
const yearEndOf = (iso) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

// ---------- federal and state debt together ----------
/** Net debt on one date, in dollars, or null if any government's figure is missing or for another date. */
export function combinedDebt(federal, states) {
  const f = federal?.figures?.netDebtForecast;
  if (f?.value == null || !states?.states?.length || states.states.some((s) => s.netDebt == null || s.asAt !== f.asAt)) return null;
  const state = states.states.reduce((a, s) => a + s.netDebt, 0);
  return { asAt: f.asAt, federal: f.value, states: state, total: f.value + state };
}
export function combinedFinding(c) {
  return c && {
    headline: `Federal, state and territory net debt together is about ${audWords(Math.round(c.total / 1e10) * 1e10, 0)}`,
    detail: `That is the estimate for ${yearEndOf(c.asAt)}. Of every $100, about $${Math.round((c.federal / c.total) * 100)} is federal.`,
  };
}
