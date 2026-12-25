// Shared calculations for every "does A move with B?" tool on the site: correlation, the strength
// labels, pairing with a delay, and the 2020 to 2023 check. Pure functions, no page code.
// Used by js/money-prices.js (money and prices) and js/house-links.js (what moves with house prices).
//
// Only changes or growth rates are ever compared, never raw levels: levels that drift in one
// direction for decades would look linked almost regardless.

export const MIN_QUARTERS = 40;
export const MIN_YEARS = 25;
export const PANDEMIC = { from: '2020-Q1', to: '2023-Q4' };

// Cut-offs for the strength labels (by the size of the correlation, ignoring its sign).
// A convention, not a law.
export const STRENGTHS = [
  { key: 'strong', min: 0.7, label: 'Strong', phrase: 'strong link' },
  { key: 'moderate', min: 0.4, label: 'Moderate', phrase: 'moderate link' },
  { key: 'weak', min: 0.2, label: 'Weak', phrase: 'weak link' },
  { key: 'none', min: 0, label: 'No clear link', phrase: 'no clear link' },
];

// ---------- quarters ----------
export function addQuarters(q, n) {
  const [y, s] = q.split('-Q').map(Number);
  const t = y * 4 + (s - 1) + n;
  return `${Math.floor(t / 4)}-Q${(t % 4) + 1}`;
}
export const quarterX = (q) => {
  const [y, s] = q.split('-Q').map(Number);
  return y + (s - 0.5) / 4;
};
export const inPandemic = (q) => q >= PANDEMIC.from && q <= PANDEMIC.to;
/**
 * A year counts as a pandemic year if any of its quarters fall in 2020 to 2023.
 * Financial years ("2019-20" runs July 2019 to June 2020) and calendar years ("2021").
 */
export function yearInPandemic(y) {
  const s = String(y);
  const fy = /^\d{4}-\d{2}$/.test(s);
  const first = fy ? `${s.slice(0, 4)}-Q3` : `${s}-Q1`;
  const last = fy ? `${Number(s.slice(0, 4)) + 1}-Q2` : `${s}-Q4`;
  return last >= PANDEMIC.from && first <= PANDEMIC.to;
}

// ---------- statistics ----------
/** Pearson correlation. Returns { r, n, flat }. r is null when n < 2 or a series does not vary. */
export function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return { r: null, n, flat: false };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx < 1e-12 || syy < 1e-12) return { r: null, n, flat: true };
  const r = sxy / Math.sqrt(sxx * syy);
  return { r: Math.max(-1, Math.min(1, r)), n, flat: false };
}

export function strengthOf(r) {
  if (r == null) return STRENGTHS.at(-1);
  const a = Math.abs(r);
  return STRENGTHS.find((s) => a >= s.min);
}

/**
 * Score a set of pairs: the correlation (rounded to two places, so the label always matches the
 * number shown), whether there are enough pairs for a label, the label and the direction.
 */
export function score(pairs, xKey, yKey, min) {
  const { r, n, flat } = pearson(pairs.map((p) => p[xKey]), pairs.map((p) => p[yKey]));
  const enough = n >= min;
  const shown = r == null ? null : Math.round(r * 100) / 100;
  const s = strengthOf(shown);
  return {
    n,
    r: shown,
    flat,
    enough,
    strength: enough ? s.key : null,
    label: enough ? s.label : 'Too little data',
    direction: !enough || r == null || s.key === 'none' ? null : r > 0 ? 'same' : 'opposite',
  };
}

/**
 * Pairs over one shared axis of periods: x in period i, y in period i + lag. A pair is used only
 * when both values exist (gaps stay gaps). keep(xPeriod, yPeriod) can drop pairs (time period,
 * pandemic years). Returns [{ xp, yp, x, y }].
 */
export function lagPairs(periods, xs, ys, lag, keep = () => true) {
  const out = [];
  for (let i = 0; i + lag < periods.length; i++) {
    const xp = periods[i];
    const yp = periods[i + lag];
    if (!keep(xp, yp)) continue;
    const x = xs[i];
    const y = ys[i + lag];
    if (x == null || y == null) continue;
    out.push({ xp, yp, x, y });
  }
  return out;
}

// ---------- wording ----------
export const fmtR = (r) => (r == null ? '–' : `${r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}`);

/**
 * Compare the correlation numbers, not the labels (0.23 to 0.18 can cross a label boundary
 * while hardly changing). Less than 0.1 apart: little difference. "Most of this link" only
 * when the link keeps its direction and at least halves. Otherwise: no clear link (under 0.2),
 * reversed, weaker or stronger.
 */
export function pandemicSentence(withR, withoutR) {
  const a = fmtR(withR);
  const b = fmtR(withoutR);
  const diff = Math.abs(Math.round((withR - withoutR) * 100)) / 100;
  if (diff < 0.1) return `Leaving out 2020 to 2023 makes little difference: the correlation is ${b} without those years, against ${a} with them.`;
  const sameSign = withR * withoutR > 0;
  if (sameSign && Math.abs(withoutR) <= Math.abs(withR) / 2) return `Most of this link comes from the pandemic years. Without 2020 to 2023, the correlation falls from ${a} to ${b}.`;
  // A flip of sign only counts as a reversal if the new link is big enough to have a label (0.2).
  if (Math.abs(withoutR) < STRENGTHS.find((x) => x.key === 'weak').min) return `Without 2020 to 2023 there is no clear link: the correlation is ${b} instead of ${a}.`;
  if (!sameSign && withR !== 0) return `Without 2020 to 2023 the link reverses: the correlation is ${b} instead of ${a}.`;
  if (Math.abs(withoutR) < Math.abs(withR)) return `Without 2020 to 2023 the link is weaker: the correlation falls from ${a} to ${b}.`;
  return `Without 2020 to 2023 the link is stronger: the correlation rises from ${a} to ${b}.`;
}

/**
 * The 2020 to 2023 check for any tool: full and without results, and the sentence.
 * unit: 'quarters' or 'years'.
 */
export function pandemicResult(full, without, unit = 'quarters') {
  if (!without.enough) return `Without 2020 to 2023, only ${without.n} ${unit} are left, which is too little data to say.`;
  if (!full.enough) return `Without 2020 to 2023 there are ${without.n} ${unit}, and the result is: ${without.strength === 'none' ? 'no clear link' : `${without.label.toLowerCase()} link`} (correlation ${fmtR(without.r)}).`;
  if (full.r == null || without.r == null) return 'One of the two lines barely changed, so the effect of 2020 to 2023 cannot be measured.';
  return pandemicSentence(full.r, without.r);
}
