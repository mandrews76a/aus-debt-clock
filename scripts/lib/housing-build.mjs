// Pure functions that turn official downloads into data/housing.json, and validate it.
// No network or file access here, so every step is testable.
import { parseCsv, addMonths, quarterOfMonth, addQuarters, quarterRange } from './money-build.mjs';

const num = (s) => {
  const t = String(s ?? '').trim();
  if (t === '' || t === 'NaN' || t === 'NA') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const round = (x, dp) => (x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp);

// BIS aggregates that are not countries. The euro area (XM) is kept: it is a published figure.
export const BIS_AGGREGATES = ['4T', '5R', 'XW'];

/**
 * BIS selected residential property prices flat CSV (WS_SPP) ->
 * { AREA: { name, N: {quarter: index}, R: {quarter: index} } } for the quarterly index series
 * (unit 628, "Index, 2010 = 100"). N = before inflation (nominal), R = after inflation (real).
 * Checks the dataset and unit so a change at the source is caught.
 */
export function parseBisSpp(text) {
  const rows = parseCsv(text);
  const head = rows[0].map((h) => h.split(':')[0]);
  const col = (n) => {
    const i = head.indexOf(n);
    if (i < 0) throw new Error(`BIS SPP: column ${n} missing`);
    return i;
  };
  const S = col('STRUCTURE_ID'); const F = col('FREQ'); const A = col('REF_AREA'); const V = col('VALUE');
  const U = col('UNIT_MEASURE'); const T = col('TIME_PERIOD'); const O = col('OBS_VALUE');
  const out = {};
  let seen628 = false;
  for (const r of rows.slice(1)) {
    if (r.length < head.length) continue;
    if (!/WS_SPP/.test(r[S])) throw new Error(`BIS SPP: unexpected dataset ${r[S]}`);
    if (!r[F]?.startsWith('Q:')) continue;
    if (!r[U]?.startsWith('628:')) continue;
    if (!seen628) {
      if (!/Index, 2010 = 100/.test(r[U])) throw new Error(`BIS SPP: unit 628 is now "${r[U]}"`);
      seen628 = true;
    }
    const [code, ...nameParts] = r[A].split(':');
    if (BIS_AGGREGATES.includes(code)) continue;
    const kind = r[V].split(':')[0];
    if (kind !== 'N' && kind !== 'R') continue;
    const v = num(r[O]);
    if (v == null || !/^\d{4}-Q[1-4]$/.test(r[T])) continue;
    const a = (out[code] ||= { name: nameParts.join(':').trim(), N: {}, R: {} });
    a[kind][r[T]] = v;
  }
  if (!seen628) throw new Error('BIS SPP: no index series (unit 628) found');
  return out;
}

/**
 * Link official growth rates (in per cent) into an index: each period's value is the previous one
 * times (1 + growth / 100). anchor is the period before the first growth rate, set to 100.
 * Used where the raw totals have breaks that the official growth rates already adjust for.
 */
export function chainIndex(growth, anchor, next) {
  const keys = Object.keys(growth).sort();
  const out = { [anchor]: 100 };
  let k = anchor;
  let v = 100;
  for (;;) {
    k = next(k);
    if (k > keys.at(-1)) break;
    const g = growth[k];
    if (g == null) throw new Error(`chainIndex: missing growth rate for ${k}`);
    v *= 1 + g / 100;
    out[k] = v;
  }
  return out;
}
export const nextMonth = (k) => addMonths(k, 1);
export const nextQuarter = (q) => addQuarters(q, 1);

/** RBA monthly-keyed quarterly data ({"2026-09": v}) -> {"2026-Q3": v}. */
export const rbaQuarters = (m) => Object.fromEntries(Object.entries(m || {}).filter(([k]) => Number(k.slice(5)) % 3 === 0).map(([k, v]) => [quarterOfMonth(k), v]));

/** A {quarter: value} map as an array over `quarters`, rounded. */
export const toArray = (map, quarters, dp = 2) => quarters.map((q) => (map[q] == null ? null : round(map[q], dp)));

/** First and last quarter with a value. */
export function span(quarters, values) {
  const i = values.findIndex((v) => v != null);
  const j = values.findLastIndex((v) => v != null);
  return i < 0 ? null : { first: quarters[i], last: quarters[j] };
}

/** A country's index series trimmed to its own span: { first, values }. */
export function trimmed(map) {
  const ks = Object.keys(map).sort();
  if (!ks.length) return null;
  const qs = quarterRange(ks[0], ks.at(-1));
  return { first: ks[0], values: toArray(map, qs) };
}

// ---------- validation ----------
export const LIMITS = {
  minQuarters: 100,        // Australian lines: at least 25 years
  maxQuarterMove: 15,      // Australian lines: % change in one quarter
  maxCountryQuarterMove: 40, // other countries, before or after inflation (high-inflation economies move fast)
  maxRevision: 10,         // % difference from the last good file for the same quarter
  maxAgeQuarters: 4,       // latest quarter no more than a year old
};

/** Problems with one Australian line ({ values } over the shared quarters). Empty = fine. */
export function validateLine(key, line, quarters, prevLine, prevQuarters, { today }) {
  const errs = [];
  const vals = line.values;
  const n = vals.filter((v) => v != null).length;
  if (n < LIMITS.minQuarters) errs.push(`${key}: only ${n} quarters`);
  for (let i = 1; i < vals.length; i++) {
    if (vals[i] == null || vals[i - 1] == null) continue;
    if (vals[i] <= 0) errs.push(`${key} ${quarters[i]}: not positive`);
    const mv = (vals[i] / vals[i - 1] - 1) * 100;
    if (Math.abs(mv) > LIMITS.maxQuarterMove) errs.push(`${key} ${quarters[i]}: moved ${mv.toFixed(1)}% in one quarter`);
  }
  errs.push(...revisionErrors(key, quarters, vals, prevQuarters, prevLine?.values));
  errs.push(...ageErrors(key, span(quarters, vals)?.last, today));
  return errs;
}

/** Problems with one country's before- and after-inflation series. */
export function validateCountrySeries(code, c, prev, { today }) {
  const errs = [];
  for (const k of ['nominal', 'real']) {
    const s = c[k];
    if (!s || !s.values.some((v) => v != null)) {
      errs.push(`${code} ${k}: no data`);
      continue;
    }
    const qs = quarterRange(s.first, addQuarters(s.first, s.values.length - 1));
    for (let i = 1; i < s.values.length; i++) {
      const a = s.values[i - 1];
      const b = s.values[i];
      if (a == null || b == null) continue;
      if (b <= 0) errs.push(`${code} ${k} ${qs[i]}: not positive`);
      const mv = (b / a - 1) * 100;
      if (Math.abs(mv) > LIMITS.maxCountryQuarterMove) errs.push(`${code} ${k} ${qs[i]}: moved ${mv.toFixed(1)}% in one quarter`);
    }
    const p = prev?.[k];
    if (p) {
      const pqs = quarterRange(p.first, addQuarters(p.first, p.values.length - 1));
      errs.push(...revisionErrors(`${code} ${k}`, qs, s.values, pqs, p.values));
    }
  }
  return errs;
}

/**
 * Index series are rebased from time to time (BIS uses 2010 = 100). A revision check compares the
 * shape, not the level: both series are rescaled to their latest common quarter first.
 */
export function revisionErrors(key, qs, vals, pqs, pvals) {
  if (!pvals) return [];
  const prev = new Map(pqs.map((q, i) => [q, pvals[i]]));
  const common = qs.map((q, i) => [q, vals[i], prev.get(q)]).filter(([, a, b]) => a != null && b != null);
  if (common.length < 8) return [];
  // Rescale at a quarter two years before the end of the overlap, so a normal revision to the
  // latest quarters does not move the whole comparison.
  const [, a0, b0] = common[Math.max(0, common.length - 9)];
  const errs = [];
  for (const [q, a, b] of common) {
    const d = Math.abs((a / a0) / (b / b0) - 1) * 100;
    if (d > LIMITS.maxRevision) {
      errs.push(`${key} ${q}: revised by ${d.toFixed(1)}% since the last good file`);
      break;
    }
  }
  return errs;
}

export function ageErrors(key, lastQ, today) {
  const nowQ = quarterOfMonth(today.slice(0, 7));
  if (!lastQ) return [`${key}: no data`];
  if (lastQ < addQuarters(nowQ, -LIMITS.maxAgeQuarters)) return [`${key}: latest quarter ${lastQ} is more than a year old`];
  return [];
}
