// Federal receipts, payments and tax: generated findings. Pure functions, no DOM.
// Data: data/budget.json (scripts/update-budget.mjs) and data/spending.json.
import { pct, audWords } from './format.js';

const share = (v, total) => (v / total) * 100;
export const endYear = (fy) => Number(fy.slice(0, 4)) + 1; // 2008-09 -> 2009
/** The last year that is an actual result, and the first estimate. */
export const latestActual = (years) => years.findLast((r) => !r.estimate);
export const firstEstimate = (years) => years.find((r) => r.estimate) ?? null;

export function balanceFinding(years) {
  const now = latestActual(years);
  const next = firstEstimate(years);
  const gap = (r) => audWords(Math.abs(r.balance) * 1e6);
  const way = (r, verb) => (r.balance < 0 ? `${verb} more than it received` : r.balance > 0 ? `${verb} less than it received` : null);
  return {
    headline: now.balance === 0 ? `The federal government spent as much as it received in ${now.year}` : `The federal government spent ${gap(now)} ${now.balance < 0 ? 'more' : 'less'} than it received in ${now.year}`,
    detail: `That gap was ${pct(Math.abs(now.balancePct))} of the economy.${next && way(next, '') ? ` The government expects a ${next.balance < 0 ? 'deficit' : 'surplus'} of ${gap(next)} in ${next.year}.` : ''}`,
    year: now.year,
  };
}

/** The next year's expected balance, measured both ways. */
export function twoBalancesFinding(years) {
  const r = firstEstimate(years) ?? latestActual(years);
  const words = (v) => (v === 0 ? 'balance of zero' : `${v < 0 ? 'deficit' : 'surplus'} of ${audWords(Math.abs(v) * 1e6)}`);
  const extra = r.investments;
  return {
    headline: `The federal government ${r.estimate ? 'expects' : 'had'} a headline ${words(r.headline)} in ${r.year}, and an underlying ${words(r.balance)}`,
    detail: `The headline figure also counts ${audWords(Math.abs(extra) * 1e6)} ${extra < 0 ? 'more going out than coming in' : 'more coming in than going out'} for government loans and investments, such as student loans.`,
    year: r.year,
  };
}

export function taxFinding(years) {
  const now = latestActual(years);
  const real = years.filter((r) => !r.estimate);
  const top = real.reduce((a, b) => (b.taxPct > a.taxPct ? b : a));
  const low = real.reduce((a, b) => (b.taxPct < a.taxPct ? b : a));
  return {
    headline: `Federal tax was equal to ${pct(now.taxPct)} of the economy in ${now.year}`,
    detail: `Since ${real[0].year} it has ranged from ${pct(low.taxPct)} in ${low.year} to ${pct(top.taxPct)} in ${top.year}.`,
    year: now.year,
  };
}

/** Receipts for the estimate year as bars, largest first: { label, value ($), share (%) }. */
export function receiptRows({ items, total }) {
  return items.map((x) => ({ key: x.key, label: x.label, value: x.estimate * 1e6, share: share(x.estimate, total.estimate), actual: x.actual * 1e6 })).sort((a, b) => b.value - a.value);
}
export function receiptFinding(r) {
  const [a, b] = receiptRows(r).filter((x) => !['otherTax', 'nonTax'].includes(x.key));
  const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  return {
    headline: `$${Math.round(a.share)} of every $100 the federal government expects to receive in ${r.estimateYear} is ${low(a.label)}`,
    detail: `${b.label} is next, with $${Math.round(b.share)} of every $100.`,
  };
}

/** Spending areas for the year, largest first, with everything not listed as one last row. */
export function spendingRows({ items, totalExpenses }) {
  const rows = items.map((x) => ({ label: x.label, value: x.value, share: share(x.value, totalExpenses), isInterest: Boolean(x.isInterest) })).sort((a, b) => b.value - a.value);
  const rest = totalExpenses - items.reduce((s, x) => s + x.value, 0);
  return [...rows, { label: 'Everything else', value: rest, share: share(rest, totalExpenses) }];
}
export function areasFinding(spending) {
  const [a, b] = spendingRows(spending);
  const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  return {
    headline: `$${Math.round(a.share)} of every $100 the federal government expects to spend in ${spending.year} goes on ${low(a.label)}`,
    detail: `${b.label} is next, with $${Math.round(b.share)} of every $100.`,
  };
}
