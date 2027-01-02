// Pure helpers for scripts/fetch-economy.mjs: jobs, productivity, growth and bond yields.
import { addQuarters, parseCsv } from './money-build.mjs';
import { quarterOf, toSeries } from './house-links-build.mjs';
import { revisionErrors } from './housing-build.mjs';

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

// OECD area codes that are not countries. EA20 and EA are both the euro area.
export const OECD_AREAS = { EA: 'XM', EA20: 'XM' };
export const OECD_GROUPS = { G7: 'G7', EU: 'EU', EU27_2020: 'EU', OECD: 'OECD' };

/**
 * An OECD SDMX "csvfile" download -> rows as objects, after checking that every row has the
 * dimensions asked for: a changed key order, unit or dataset stops the update instead of mixing
 * series.
 */
export function parseOecd(text, { flow, expect }) {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.length > 1);
  for (const c of ['REF_AREA', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS', ...Object.keys(expect)]) {
    if (!head?.includes(c)) throw new Error(`OECD ${flow}: no column ${c}`);
  }
  if (!rows.length) throw new Error(`OECD ${flow}: no rows`);
  const at = Object.fromEntries(head.map((h, i) => [h, i]));
  return rows.map((r) => {
    if (!r[0].includes(`:${flow}(`)) throw new Error(`OECD: expected ${flow}, got ${r[0]}`);
    for (const [c, ok] of Object.entries(expect)) {
      if (![].concat(ok).includes(r[at[c]])) throw new Error(`OECD ${flow}: ${c} is "${r[at[c]]}", expected ${ok}`);
    }
    const raw = r[at.OBS_VALUE];
    const v = raw === '' || raw === 'NaN' ? null : Number(raw);
    if (v != null && !Number.isFinite(v)) throw new Error(`OECD ${flow}: bad value "${raw}"`);
    return { area: r[at.REF_AREA], freq: r[at.FREQ], period: r[at.TIME_PERIOD], value: v, status: r[at.OBS_STATUS], price: r[at.PRICE_BASE] };
  });
}

/** Rows -> { code: { obs: {period: value}, breaks: [quarter] } }, keyed by ISO2, XM or a group. */
export function byArea(rows, iso3to2, { dp = 2 } = {}) {
  const out = {};
  const seenAs = {};
  for (const r of rows) {
    const code = OECD_AREAS[r.area] ?? OECD_GROUPS[r.area] ?? iso3to2[r.area];
    if (!code) continue;
    if ((seenAs[code] ??= r.area) !== r.area) throw new Error(`OECD: ${code} appears as both ${seenAs[code]} and ${r.area}`);
    const a = (out[code] ||= { obs: {}, breaks: [] });
    if (r.value == null) continue;
    if (a.obs[r.period] != null) throw new Error(`OECD: ${r.area} ${r.period} appears twice`);
    a.obs[r.period] = round(r.value, dp);
    if (r.status === 'B') a.breaks.push(r.period.includes('Q') ? r.period : /^\d{4}-\d{2}$/.test(r.period) ? quarterOf(`${r.period}-01`) : r.period);
  }
  return out;
}

/** A stored quarterly series. A break counts only after the first quarter kept. */
export function quarterlySeries({ obs, breaks = [] }, from = '1955-Q1') {
  const s = toSeries(Object.fromEntries(Object.entries(obs).filter(([q]) => q >= from)));
  const b = [...new Set(breaks)].filter((q) => s.first && q > s.first).sort();
  return b.length ? { ...s, breaks: b } : s;
}

/** {year: value} -> { first: year, values }, gaps as null. */
export function yearlySeries(obs) {
  const ys = Object.keys(obs).map(Number).sort((a, b) => a - b);
  if (!ys.length) return { first: null, values: [] };
  const values = [];
  for (let y = ys[0]; y <= ys.at(-1); y++) values.push(obs[y] ?? null);
  return { first: ys[0], values };
}

/** RBA {"2026-09": v} -> { first: "1978-02", values }, monthly, gaps as null. */
export function monthlySeries(m, dp = 2) {
  const ks = Object.keys(m).filter((k) => m[k] != null).sort();
  if (!ks.length) return { first: null, values: [] };
  const values = [];
  let [y, mo] = ks[0].split('-').map(Number);
  for (;;) {
    const k = `${y}-${String(mo).padStart(2, '0')}`;
    values.push(m[k] == null ? null : round(m[k], dp));
    if (k === ks.at(-1)) break;
    if (++mo > 12) { mo = 1; y++; }
  }
  return { first: ks[0], values };
}

/** A figure collected once a quarter (whatever the month) -> {quarter: value}. */
export function onceAQuarter(m, dp = 2) {
  const out = {};
  for (const [k, v] of Object.entries(m)) {
    if (v == null) continue;
    const q = quarterOf(`${k}-01`);
    if (out[q] != null) throw new Error(`two figures in ${q}; expected one a quarter`);
    out[q] = round(v, dp);
  }
  return out;
}

export const lastQuarter = (s) => (s?.first ? addQuarters(s.first, s.values.length - 1) : null);
const quarterAt = (s, i) => addQuarters(s.first, i);

// ---------- checks ----------
// kind 'level': points, compared with the last good file in points. kind 'index': shape only,
// because indexes are rebased. Revisions to the last two years are normal and are not checked.
// Limits are from 2000 on, where high-inflation economies have settled.
export const CHECKS = {
  unemployment: { kind: 'level', min: 0, max: 45, maxMove: 12, maxRevision: 1.5 },
  employment: { kind: 'level', min: 30, max: 97, maxMove: 15, maxRevision: 2 },
  participation: { kind: 'level', min: 40, max: 90, maxMove: 5, maxRevision: 1 },
  vacancies: { kind: 'level', min: 0, max: 10, maxMove: 1.5, maxRevision: 0.5 },
  gdpGrowth: { kind: 'level', min: -40, max: 60, maxMove: 45, maxRevision: 6 },
  growth: { kind: 'level', min: -15, max: 25, maxMove: 18, maxRevision: 3 }, // labour costs jumped 13.6 points in 2021-Q2, a year after JobKeeper began
  bond10: { kind: 'level', min: -2, max: 40, maxMove: 15, maxRevision: 0.5, from: '2001-Q1' }, // Russia's yields were 50 to 85% until early 2000
  saving: { kind: 'level', min: -40, max: 60, maxMove: 30, maxRevision: 5 }, // lockdowns moved some rates by more than 15 points in one quarter
  debtToIncome: { kind: 'level', min: 5, max: 400, maxMove: 30, maxRevision: 20 },
  approvals: { kind: 'index', min: 3, max: 40, maxMovePct: 45 },
  homes: { kind: 'index', min: 5000, max: 25000, maxMovePct: 3 },
  people: { kind: 'index', min: 16000, max: 60000, maxMovePct: 2 },
  permits: { kind: 'index', min: 0.1, max: 20000, maxMovePct: 900 }, // 2015 = 100, so Greece's boom of 2005 reads almost 6,000; small countries swing widely
  insolvencies: { kind: 'index', min: 0, max: 200000, maxMovePct: 900 },
  prices: { kind: 'index', min: 0.01, max: 5000, maxMovePct: 90 },
  shareOfGdp: { kind: 'level', min: 0, max: 60, maxMove: 6, maxRevision: 1.5 },
  balance: { kind: 'level', min: -80, max: 80, maxMove: 80, maxRevision: 12 }, // Ireland's moved by 74 points in one quarter of 2020, when multinationals shifted assets
  dollar: { kind: 'level', min: 20, max: 160, maxMove: 30, maxRevision: 0.2 },
  currency: { kind: 'index', min: 5, max: 1000, maxMovePct: 60, from: '2001-Q2' }, // Serbia's fell by two thirds in early 2001, when its official rate was reset
  tradePrices: { kind: 'index', min: 10, max: 300, maxMovePct: 25 },
  payments: { kind: 'level', min: 0, max: 30, maxMove: 2, maxRevision: 1 },
  incomeIndex: { kind: 'index', min: 10, max: 600, maxMovePct: 60 }, // Chile's income per person rose 46% in 2020-Q3, when people could withdraw pension savings early
  productivity: { kind: 'index', min: 10, max: 400, maxMovePct: 30 },
  count: { kind: 'index', min: 1, max: 10000, maxMovePct: 60 },
  realGdp: { kind: 'index', min: 1, max: 1e8, maxMovePct: 15 },
};

export function seriesErrors(key, kind, s, prev, { minQuarters = 20 } = {}) {
  const c = CHECKS[kind];
  const errs = [];
  if (!s?.first || s.values.filter((v) => v != null).length < minQuarters) return [`${key}: fewer than ${minQuarters} quarters`];
  s.values.forEach((v, i) => {
    const q = quarterAt(s, i);
    if (v == null || q < (c.from ?? '2000-Q1')) return;
    if (v < c.min || v > c.max) errs.push(`${key} ${q} = ${v} is outside ${c.min}..${c.max}`);
    const before = i ? s.values[i - 1] : null;
    if (before == null || s.breaks?.includes(q)) return;
    const move = c.kind === 'index' ? Math.abs(v / before - 1) * 100 : Math.abs(v - before);
    if (move > (c.maxMovePct ?? c.maxMove)) errs.push(`${key} ${q}: moved from ${before} to ${v} in one quarter`);
  });
  if (prev?.first) {
    const pq = prev.values.map((_, i) => quarterAt(prev, i));
    if (lastQuarter(s) < lastQuarter(prev)) errs.push(`${key}: ends in ${lastQuarter(s)}, earlier than the last good file (${lastQuarter(prev)})`);
    if (c.kind === 'index') errs.push(...revisionErrors(key, s.values.map((_, i) => quarterAt(s, i)), s.values, pq, prev.values));
    else {
      const now = new Map(s.values.map((v, i) => [quarterAt(s, i), v]));
      pq.slice(0, -8).forEach((q, i) => {
        const [a, b] = [prev.values[i], now.get(q)];
        if (a != null && b != null && Math.abs(a - b) > c.maxRevision) errs.push(`${key} ${q} revised from ${a} to ${b}`);
      });
    }
  }
  return errs;
}

/** A monthly series { first: "1978-02", values }: range, jumps in one month, revisions and end month. */
export function monthlyErrors(key, s, prev, { min, max, maxMove, maxRevision, minMonths = 120 }) {
  const errs = [];
  const month = (x, i) => { const t = Number(x.first.slice(0, 4)) * 12 + Number(x.first.slice(5)) - 1 + i; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
  if ((s?.values ?? []).filter((v) => v != null).length < minMonths) return [`${key}: fewer than ${minMonths} months`];
  s.values.forEach((v, i, a) => {
    if (v == null) return;
    if (v < min || v > max) errs.push(`${key} ${month(s, i)} = ${v} is outside ${min}..${max}`);
    if (i && a[i - 1] != null && Math.abs(v - a[i - 1]) > maxMove) errs.push(`${key} ${month(s, i)}: moved from ${a[i - 1]} to ${v} in one month`);
  });
  if (prev?.first) {
    if (month(s, s.values.length - 1) < month(prev, prev.values.length - 1)) errs.push(`${key}: ends earlier than the last good file`);
    const now = new Map(s.values.map((v, i) => [month(s, i), v]));
    prev.values.forEach((v, i) => { const n = now.get(month(prev, i)); if (v != null && n != null && Math.abs(v - n) > maxRevision) errs.push(`${key} ${month(prev, i)} revised from ${v} to ${n}`); });
  }
  return errs;
}

// Current prices move with export prices: Norway's rose 37% in 2022 with the price of oil and gas.
const MAX_YEAR_MOVE = { current: 0.45, constant: 0.3 };
/** Output per hour in US dollars, yearly: { current, constant }. */
export function levelErrors(key, s, prev) {
  const errs = [];
  for (const k of ['current', 'constant']) {
    const v = s[k]?.values.filter((x) => x != null) ?? [];
    if (v.length < 5) errs.push(`${key} ${k}: fewer than 5 years`);
    if (v.some((x) => x <= 0 || x > 400)) errs.push(`${key} ${k}: a figure is outside 0..400`);
    s[k]?.values.forEach((x, i, a) => {
      if (i && x != null && a[i - 1] != null && Math.abs(x / a[i - 1] - 1) > MAX_YEAR_MOVE[k]) errs.push(`${key} ${k} ${s[k].first + i}: moved from ${a[i - 1]} to ${x} in one year`);
    });
  }
  const last = (x) => (x?.first ? x.first + x.values.length - 1 : 0);
  if (prev && last(s.current) < last(prev.current)) errs.push(`${key}: ends earlier than the last good file`);
  return errs;
}

/** A yearly series { first, values }: range, jumps in one year, and end year. */
export function yearlyErrors(key, s, prev, { min, max, maxMovePct = Infinity, maxMove = Infinity, minYears = 5 }) {
  const errs = [];
  if ((s?.values ?? []).filter((v) => v != null).length < minYears) return [`${key}: fewer than ${minYears} years`];
  s.values.forEach((v, i, a) => {
    if (v == null) return;
    if (v < min || v > max) errs.push(`${key} ${s.first + i} = ${v} is outside ${min}..${max}`);
    if (i && a[i - 1] != null && (Math.abs(v / a[i - 1] - 1) * 100 > maxMovePct || Math.abs(v - a[i - 1]) > maxMove)) errs.push(`${key} ${s.first + i}: moved from ${a[i - 1]} to ${v} in one year`);
  });
  if (prev?.values && s.first + s.values.length < prev.first + prev.values.length) errs.push(`${key}: ends earlier than the last good file`);
  return errs;
}

/**
 * A BIS bulk "csv_flat" file, unzipped -> { area: { period: value } } for the rows matching `want`
 * (column: code). Reads line by line because the files are large.
 */
export function parseBisFlat(buf, dataset, want) {
  const out = {};
  let header = null;
  let at;
  for (let start = 0, end; start < buf.length; start = end + 1) {
    end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    const line = buf.toString('utf8', start, Math.min(end, start + 400));
    if (!header) {
      header = line.replace(/^\uFEFF/, '').split(',').map((h) => h.split(':')[0].trim());
      for (const c of ['STRUCTURE_ID', 'REF_AREA', 'TIME_PERIOD', 'OBS_VALUE', ...Object.keys(want)]) if (!header.includes(c)) throw new Error(`BIS ${dataset}: no column ${c}`);
      at = Object.fromEntries(header.map((h, i) => [h, i]));
      continue;
    }
    const f = line.split(',', at.OBS_VALUE + 1);
    const code = (c) => f[at[c]]?.split(':')[0];
    if (!Object.entries(want).every(([c, v]) => (Array.isArray(v) ? v.includes(code(c)) : code(c) === v))) continue;
    if (!f[at.STRUCTURE_ID].includes(dataset) || f.some((x) => x.includes('"'))) throw new Error(`BIS ${dataset}: unexpected row "${line.slice(0, 80)}"`);
    const raw = f[at.OBS_VALUE];
    if (!f[at.TIME_PERIOD] || raw === '' || raw === 'NaN') continue;
    const v = Number(raw);
    if (!Number.isFinite(v)) throw new Error(`BIS ${dataset}: bad value "${raw}"`);
    const a = (out[code('REF_AREA')] ||= {});
    if (a[f[at.TIME_PERIOD]] != null) throw new Error(`BIS ${dataset}: ${code('REF_AREA')} ${f[at.TIME_PERIOD]} appears twice`);
    a[f[at.TIME_PERIOD]] = v;
  }
  if (!Object.keys(out).length) throw new Error(`BIS ${dataset}: no matching rows`);
  return out;
}

/** Two sources for the same figure must agree: returns the periods where they differ by more than tol. */
export function disagreements(a, b, tol) {
  const common = Object.keys(a).filter((k) => a[k] != null && b[k] != null);
  if (common.length < 20) throw new Error(`only ${common.length} periods in common`);
  return common.filter((k) => Math.abs(a[k] - b[k]) > tol + 1e-9).sort();
}
