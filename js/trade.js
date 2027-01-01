// Trade and the dollar: generated findings. Pure functions, no DOM. Data: data/trade.json (scripts/fetch-trade.mjs).
import { at, last, points, addQuarters, quarterLabel, versus, monthPoints, monthName, addMonths } from './economy.js';
import { pct } from './format.js';

const r1 = (v) => Math.round(v * 10) / 10;
const top = (list) => list.filter((p) => p.value != null).reduce((a, b) => (r1(b.value) > r1(a.value) ? b : a));
/** Change between two quarters, in %. */
export const changeOver = (s, q, back) => { const [a, b] = [at(s, q), at(s, addQuarters(q, -back))]; return a == null || b == null ? null : (a / b - 1) * 100; };

export function tradeFinding({ exports: x, imports: m, tradeBalance: b }) {
  const q = [x, m, b].map(last).sort()[0];
  const v = r1(at(b, q));
  const how = v < 0 ? 'bought more from other countries than it sold to them' : v > 0 ? 'sold more to other countries than it bought from them' : 'sold as much to other countries as it bought from them';
  return {
    headline: `Australia ${how} in the ${quarterLabel(q)}`,
    detail: `Exports were equal to ${pct(at(x, q))} of the economy and imports to ${pct(at(m, q))}.${v ? ` The trade ${v < 0 ? 'deficit' : 'surplus'} was ${pct(Math.abs(v))}.` : ''}`,
    quarter: q,
  };
}

export function termsFinding(s) {
  const q = last(s);
  const v = r1(changeOver(s, q, 4));
  const peak = top(points(s));
  return {
    headline: v === 0 ? `Export prices moved in line with import prices over the year to the ${quarterLabel(q)}` : `Export prices ${v > 0 ? 'rose' : 'fell'} ${pct(Math.abs(v))} compared with import prices over the year to the ${quarterLabel(q)}`,
    detail: peak.quarter === q ? 'That is the highest level in this series.' : `They were highest in the ${quarterLabel(peak.quarter)}, and are now ${pct((1 - at(s, q) / peak.value) * 100)} below that.`,
    quarter: q,
  };
}

const cents = (v) => `${v.toFixed(1)} US cents`;
/** basket: Australia's exchange rate against many currencies, allowing for prices. */
export function dollarFinding(monthly, basket) {
  const p = monthPoints(monthly).filter((x) => x.value != null);
  const now = p.at(-1);
  const before = p.find((x) => x.month === addMonths(now.month, -12));
  const peak = top(p);
  const q = basket && last(basket);
  const b = q && r1(changeOver(basket, q, 4));
  return {
    headline: `The Australian dollar averaged ${cents(now.value)} in ${monthName(now.month)}`,
    detail: `${before ? `That is ${versus(now.value, before.value, cents).text} a year earlier. ` : ''}The highest month since ${monthName(monthly.first).slice(-4)} was ${monthName(peak.month)}, at ${cents(peak.value)}.${b == null || !q ? '' : ` Against the currencies of 64 economies, allowing for price differences, it ${b > 0 ? `rose ${pct(b)}` : b < 0 ? `fell ${pct(-b)}` : 'did not change'} over the year to the ${quarterLabel(q)}.`}`,
    month: now.month,
  };
}

export function currentAccountFinding(s) {
  const q = last(s);
  const v = r1(at(s, q));
  const same = v < 0 ? (x) => x >= 0.05 : (x) => x <= -0.05;
  const other = points(s).findLast((p) => p.value != null && same(p.value));
  return {
    headline: v === 0 ? `Australia's current account was in balance in the ${quarterLabel(q)}` : `Australia had a current account ${v < 0 ? 'deficit' : 'surplus'} equal to ${pct(Math.abs(v))} of the economy`,
    detail: `${v === 0 ? '' : `This is for the ${quarterLabel(q)}. `}${v && other ? `The last ${v < 0 ? 'surplus' : 'deficit'} was in the ${quarterLabel(other.quarter)}.` : ''}`.trim(),
    quarter: q,
  };
}

/** Total change over the `years` before each quarter, in %. */
export function totalChange(s, years) {
  if (!s) return null;
  const values = s.values.map((v, i) => { const b = s.values[i - years * 4]; return v == null || b == null ? null : (v / b - 1) * 100; });
  return values.some((v) => v != null) ? { ...s, values } : null;
}
