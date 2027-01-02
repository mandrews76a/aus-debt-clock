// What interest costs the budget, the average rate paid, and an ageing population: calculations and
// generated findings. Pure functions, no DOM.
// Data: data/debt-detail.json, data/budget.json, data/borrowing.json, data/ageing.json.
import { pct } from './format.js';
import { endYear } from './budget.js';

const money = (v) => `$${v.toFixed(2)}`;
const fy = (y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

/** Cash interest paid for every $100 of cash received: [{ year, estimate, value }]. */
export function interestPer100(detail, budget) {
  const paid = Object.fromEntries(detail.years.rows.map((r) => [r.year, r.interestPaid]));
  return budget.years.map((r) => ({ year: r.year, estimate: r.estimate, value: paid[r.year] == null || !r.receipts ? null : (paid[r.year] / r.receipts) * 100 }));
}
export function interestPer100Finding(rows) {
  const real = rows.filter((r) => !r.estimate && r.value != null);
  const now = real.at(-1);
  if (!now) return null;
  const next = rows.find((r) => r.estimate && r.value != null);
  const top = real.reduce((a, b) => (b.value > a.value ? b : a));
  const low = real.reduce((a, b) => (b.value < a.value ? b : a));
  return {
    headline: `The federal government paid ${money(now.value)} in interest for every $100 it received in ${now.year}`,
    detail: `${next ? `It expects to pay ${money(next.value)} in ${next.year}. ` : ''}Since ${real[0].year} the most was ${money(top.value)} in ${top.year}, and the least was ${money(low.value)} in ${low.year}.`,
  };
}

/** Years with the average rate paid on debt, and growth in the economy: [{ year, rate, growth }]. */
export function rateAndGrowth({ cost, gdp }) {
  const g = Object.fromEntries(gdp.years.map((y) => [y.year, y.growth]));
  return cost.years.map((y) => ({ year: y.year, rate: y.rate, growth: g[y.year] ?? null }));
}
export function rateFinding(rows, assumed) {
  const now = rows.at(-1);
  if (!now) return null;
  return {
    headline: `The average interest rate on long-term federal debt was ${pct(now.rate)} in ${now.year}`,
    detail: `${now.growth == null ? '' : `The economy ${now.growth >= 0 ? 'grew' : 'shrank'} ${pct(Math.abs(now.growth))} that year, before taking out inflation. `}${assumed ? `The government assumes new bonds will cost about ${pct(assumed.value)} a year.` : ''}`.trim(),
  };
}

/** A yearly series { first: "1985-86", values } as [{ year, value, estimate }]. */
export function yearPoints(s, estimatesFrom) {
  const y0 = Number(s.first.slice(0, 4));
  return s.values.map((value, i) => ({ year: fy(y0 + i), value, estimate: fy(y0 + i) >= estimatesFrom }));
}
/** People aged 15 to 64 for each person aged 65 or over. */
export const workersPerOlder = (ageing) => yearPoints(ageing.series.dependency, ageing.estimatesFrom).map((p) => ({ ...p, value: 100 / p.value }));
const one = (v) => v.toFixed(1);
export function ageingFinding(rows, estimatesFrom) {
  const now = rows.find((r) => r.year === estimatesFrom);
  const [first, last] = [rows[0], rows.at(-1)];
  return {
    headline: `There are about ${one(now.value)} people of working age for every person aged 65 or over`,
    detail: `In ${first.year} there were ${one(first.value)}. Treasury projects ${one(last.value)} by ${last.year}.`,
  };
}
export function careFinding(ageing) {
  const at = (k) => { const p = yearPoints(ageing.series[k], ageing.estimatesFrom); return { now: p.find((x) => x.year === ageing.estimatesFrom), end: p.at(-1) }; };
  const [h, a, n] = ['health', 'agedCare', 'ndis'].map(at);
  const move = (x) => `from ${pct(x.now.value)} to ${pct(x.end.value)}`;
  return {
    headline: `Federal health spending is projected to ${h.end.value >= h.now.value ? 'grow' : 'fall'} ${move(h)} of the economy by ${h.end.year}`,
    detail: `Aged care is projected to go ${move(a)}, and the NDIS ${move(n)}. All are measured from ${h.now.year}.`,
  };
}
export { endYear };
