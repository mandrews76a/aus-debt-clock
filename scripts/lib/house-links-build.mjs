// Pure helpers for scripts/fetch-house-links.mjs: interest rates for "What moves with house prices?".
import { addQuarters, quarterRange, parseCsv } from './money-build.mjs';

const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
export const quarterOf = (date) => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;
const quarterStart = (q) => `${q.slice(0, 4)}-${String((Number(q.slice(6)) - 1) * 3 + 1).padStart(2, '0')}-01`;
const quarterEnd = (q) => {
  const y = Number(q.slice(0, 4));
  const m = Number(q.slice(6)) * 3;
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

// Euro area membership (ECB, "Joining the euro area"; all joined on 1 January).
export const EURO_JOIN = {
  AT: 1999, BE: 1999, DE: 1999, ES: 1999, FI: 1999, FR: 1999, IE: 1999, IT: 1999, LU: 1999, NL: 1999, PT: 1999,
  GR: 2001, SI: 2007, CY: 2008, MT: 2008, SK: 2009, EE: 2011, LV: 2014, LT: 2015, HR: 2023, BG: 2026,
};
export const euroFrom = (code) => (EURO_JOIN[code] ? `${EURO_JOIN[code]}-Q1` : null);

/**
 * BIS central bank policy rates, flat CSV (WS_CBPOL), as a Buffer: it is too large to turn into
 * one string. Reads the daily rows line by line. The first seven columns hold no commas, so they
 * are split directly; the header is checked so a change of layout is caught.
 * Returns { AREA: { obs: [[date, value]...] sorted, compilation } } for the areas asked for.
 */
export function parseBisCbpolDaily(buf, areas) {
  const want = new Set(areas);
  const out = {};
  const lastLine = {};
  let start = 0;
  let header = null;
  while (start < buf.length) {
    let end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    if (!header) {
      header = buf.toString('utf8', start, end).replace(/^\uFEFF/, '').split(',').map((h) => h.split(':')[0].trim());
      const expect = ['STRUCTURE', 'STRUCTURE_ID', 'ACTION', 'FREQ', 'REF_AREA', 'TIME_PERIOD', 'OBS_VALUE'];
      if (expect.some((h, i) => header[i] !== h)) throw new Error(`BIS policy rates: unexpected columns ${header.slice(0, 7).join(',')}`);
      if (!header.includes('UNIT_MEASURE') || !header.includes('COMPILATION')) throw new Error('BIS policy rates: unit or compilation column missing');
      start = end + 1;
      continue;
    }
    const head = buf.toString('utf8', start, Math.min(end, start + 160));
    const f = head.split(',', 8);
    if (f[3] === 'D: Daily') {
      const area = f[4].split(':')[0];
      if (want.has(area) && f[6] !== '' && f[6] !== 'NaN') { // the BIS writes NaN for a missing day
        const v = Number(f[6]);
        if (!Number.isFinite(v)) throw new Error(`BIS policy rates: bad value ${f[6]} for ${area} ${f[5]}`);
        if (!f[1].includes('WS_CBPOL')) throw new Error('BIS policy rates: not the WS_CBPOL dataset');
        (out[area] ||= { obs: [] }).obs.push([f[5], v]);
        lastLine[area] = [start, end];
      }
    }
    start = end + 1;
  }
  const U = header.indexOf('UNIT_MEASURE');
  const C = header.indexOf('COMPILATION');
  for (const [area, [s, e]] of Object.entries(lastLine)) {
    const row = parseCsv(`${buf.toString('utf8', s, e)}\n`)[0];
    if (!String(row[U]).startsWith('368:')) throw new Error(`BIS policy rates: ${area} unit is "${row[U]}", expected per cent per year`);
    out[area].compilation = row[C] || '';
    out[area].obs.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  return out;
}

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const isoDate = (d, mon, y) => `${y}-${String(MONTHS[mon.slice(0, 3)]).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * The regimes in a BIS compilation note, oldest first: [{ start, text }]. The note reads, e.g.,
 * "From 19 Dec 1985 onwards: mid-point of the Federal Reserve target rate; from 1 Jul 1954 to
 * 18 Dec 1985: US Fed Funds effective rate." A start with no day ("from Sep 2009") is the 1st.
 */
export function regimes(compilation) {
  const out = [];
  for (const seg of String(compilation || '').split(/;\s*/)) {
    const m = /^\s*from\s+(?:(\d{1,2})\s+)?([A-Za-z]+)\.?\s+(\d{4})(.*)$/i.exec(seg);
    if (!m || !MONTHS[m[2].slice(0, 3)]) continue;
    const text = m[4]
      .replace(/^\s*(onwards|to\s+(?:\d{1,2}\s+)?[A-Za-z]+\.?(?:\s+\d{4})?)\s*/i, '')
      .replace(/^[:\s]+/, '')
      .trim();
    out.push({ start: isoDate(m[1] || 1, m[2], m[3]), text });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}

/**
 * What kind of rate a regime describes, without its level: Japan's note starts a new regime at
 * every rate change ("...call rate to remain at around 0.50 percent"), which is not a switch to
 * a different rate.
 */
export function rateKind(text) {
  return text
    .toLowerCase()
    .replace(/\buocr\b/g, 'uncollateralized overnight call rate')
    .replace(/[-+]?\d+(\.\d*)?\s*(%|percent)?/g, ' ')
    .replace(/\b(around|at|to|remain|encourage[sd]?|the|boj|minus|percent|of)\b/g, ' ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
}

// Regime starts that the BIS lists but that are not a switch to a different main rate.
// Euro area 2000 and 2008: the ECB changed how it ran its main refinancing operations (fixed rate
// to minimum bid rate, and back); the main refinancing rate stayed the main rate.
export const NOT_BREAKS = { XM: ['2000-06-28', '2008-10-15'] };

/** Dates when the series switches to a different kind of rate. The earliest regime is not a break. */
export function breakDates(compilation, area = '') {
  const rs = regimes(compilation);
  const out = [];
  for (let i = 1; i < rs.length; i++) {
    if (rateKind(rs[i].text) === rateKind(rs[i - 1].text)) continue;
    if (NOT_BREAKS[area]?.includes(rs[i].start)) continue;
    out.push(rs[i].start);
  }
  return out;
}

/**
 * Quarterly averages over calendar days. A policy rate holds its value until it changes, so each
 * day takes the latest observation on or before it, but no older than maxGap days (weekends and
 * holidays). A quarter counts only if every one of its days is covered.
 */
export function dailyToQuarterly(obs, { maxGap = 7 } = {}) {
  if (!obs.length) return {};
  const out = {};
  const first = obs[0][0];
  const last = obs.at(-1)[0];
  let q = quarterOf(first);
  if (quarterStart(q) < first) q = addQuarters(q, 1);
  let i = 0;
  while (quarterEnd(q) <= last) {
    let sum = 0;
    let days = 0;
    let ok = true;
    for (let d = quarterStart(q); d <= quarterEnd(q); d = nextDay(d)) {
      while (i + 1 < obs.length && obs[i + 1][0] <= d) i++;
      if (obs[i][0] > d || daysBetween(obs[i][0], d) > maxGap) { ok = false; break; }
      sum += obs[i][1];
      days++;
    }
    if (ok) out[q] = round(sum / days);
    q = addQuarters(q, 1);
  }
  return out;
}

/** Average of the monthly figures in each quarter; quarters missing a month are left out. */
export function monthlyToQuarterly(monthly) {
  const by = {};
  for (const [k, v] of Object.entries(monthly)) {
    if (v == null) continue;
    const q = quarterOf(`${k}-01`);
    (by[q] ||= []).push(v);
  }
  const out = {};
  for (const [q, vs] of Object.entries(by)) if (vs.length === 3) out[q] = round(vs.reduce((a, b) => a + b, 0) / 3);
  return out;
}

/** {quarter: value} -> { first, values } over a continuous range (gaps as null). */
export function toSeries(map) {
  const ks = Object.keys(map).sort();
  if (!ks.length) return { first: null, values: [] };
  return { first: ks[0], values: quarterRange(ks[0], ks.at(-1)).map((q) => (map[q] == null ? null : map[q])) };
}

/**
 * A euro member's policy rate: its own central bank's rate (BIS, if any) before joining, the
 * ECB's from the quarter it joined. The join is a break: no change is calculated across it.
 */
export function euroSplice(code, national, euroArea) {
  const join = euroFrom(code);
  const out = {};
  for (const [q, v] of Object.entries(national || {})) if (q < join) out[q] = v;
  for (const [q, v] of Object.entries(euroArea)) if (q >= join) out[q] = v;
  return out;
}

/**
 * RBA Table A2: cash rate decisions. Rows look like "04-Nov-2026,+0.25,4.85,..." or, before
 * August 1990, "23-Jan-1990,-0.50 to -1.00,17.00 to 17.50" (a target range: the middle is used).
 * Returns [{ date, rate, change }] in date order.
 */
export function parseRbaA2(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const ids = rows.find((r) => r[0] === 'Series ID');
  if (!ids || ids[2] !== 'ARBAMPCNCRT') throw new Error('RBA A2: cash rate target column (ARBAMPCNCRT) not found');
  const mid = (s) => {
    const parts = String(s).split(' to ').map((x) => Number(x.replace('+', '')));
    return parts.length === 2 ? (parts[0] + parts[1]) / 2 : parts[0];
  };
  const out = [];
  for (const r of rows) {
    const m = /^(\d{2})-([A-Z][a-z]{2})-(\d{4})$/.exec(r[0] || '');
    if (!m || r[2] === '' || r[2] == null) continue;
    const rate = mid(r[2]);
    if (!Number.isFinite(rate)) throw new Error(`RBA A2: bad rate "${r[2]}" on ${r[0]}`);
    out.push({ date: isoDate(m[1], m[2], m[3]), rate: round(rate, 3), stated: mid(r[1]) });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : 1));
  // Each change is the difference from the previous decision; the first uses the change A2 states
  // (the middle of a range such as "-0.50 to -1.00"), as there is no earlier row to compare with.
  out.forEach((d, i) => {
    d.change = i ? round(d.rate - out[i - 1].rate, 3) : Number.isFinite(d.stated) ? round(d.stated, 3) : null;
    delete d.stated;
  });
  return out;
}

// ---------- checks ----------
export const RATE_LIMITS = { min: -2, max: 150 };

/** Range checks and a comparison with the last good file (revisions bigger than 0.25 points). */
export function rateErrors(key, series, prev) {
  const errs = [];
  if (!series.first || series.values.filter((v) => v != null).length < 8) errs.push(`${key}: fewer than 8 quarters`);
  // Range check from 2000 only: Brazil, Croatia and Russia had official rates far above 150% in
  // the hyperinflation years. Older figures are still compared with the last good file below.
  series.values.forEach((v, i) => {
    if (addQuarters(series.first, i) < '2000-Q1') return;
    if (v != null && (v < RATE_LIMITS.min || v > RATE_LIMITS.max)) errs.push(`${key} ${addQuarters(series.first, i)} = ${v} is outside ${RATE_LIMITS.min}..${RATE_LIMITS.max}`);
  });
  if (prev?.first && series.first) {
    const at = (s, q) => {
      const [ya, qa] = s.first.split('-Q').map(Number);
      const [yb, qb] = q.split('-Q').map(Number);
      return s.values[(yb - ya) * 4 + (qb - qa)];
    };
    prev.values.forEach((pv, i) => {
      const q = addQuarters(prev.first, i);
      const v = q >= series.first ? at(series, q) : undefined;
      if (pv != null && v != null && Math.abs(v - pv) > 0.25) errs.push(`${key} ${q} revised from ${pv} to ${v}`);
    });
  }
  return errs;
}

// ---------- yearly series (government debt and spending) ----------
export const YEARLY_FROM = 1960;

/**
 * IMF DataMapper values for one indicator ({ ISO3: { "2024": 38.9, ... } }) -> { ISO2: { first, values } }
 * for the economies wanted, from YEARLY_FROM. Every year between the first and last figure is kept
 * (null = gap). The Public Finances in Modern History database holds actual figures only.
 */
export function imfYearly(values, iso3to2, codes, { from = YEARLY_FROM, lastYear = Infinity } = {}) {
  const want = new Set(codes);
  const out = {};
  for (const [iso3, byYear] of Object.entries(values || {})) {
    const code = iso3to2[iso3];
    if (!code || !want.has(code)) continue;
    const years = Object.keys(byYear).map(Number).filter((y) => y >= from && y <= lastYear && Number.isFinite(byYear[y])).sort((a, b) => a - b);
    if (!years.length) continue;
    const first = years[0];
    const last = years.at(-1);
    const vals = [];
    for (let y = first; y <= last; y++) vals.push(Number.isFinite(byYear[y]) ? Math.round(byYear[y] * 100) / 100 : null);
    out[code] = { first, values: vals };
  }
  return out;
}

/** Checks for a yearly % of GDP series: plausible range, enough years, no large revisions. */
export function yearlyErrors(key, s, prev) {
  const errs = [];
  const n = s.values.filter((v) => v != null).length;
  if (n < 10) errs.push(`${key}: fewer than 10 years`);
  s.values.forEach((v, i) => { if (v != null && (v < 0 || v > 400)) errs.push(`${key}: ${s.first + i} value ${v} is outside 0..400`); });
  if (prev?.first != null) {
    prev.values.forEach((pv, i) => {
      const v = s.values[prev.first + i - s.first];
      if (pv != null && v != null && Math.abs(v - pv) > 5) errs.push(`${key} ${prev.first + i} revised from ${pv} to ${v}`);
    });
  }
  return errs;
}

/**
 * MYEFO / Budget Appendix E, Table E.1, as text (any PDF-to-text tool, one year per line):
 * "2024-25  716,951  25.7  726,941  5.5  26.1  7,321  -9,990  -0.4". Payments as % of GDP is the
 * fifth number. Lines marked "(e)" are estimates.
 */
export function parseTableE1(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d{4})[–-](\d{2})\s*(\(e\))?\s+(.*)$/);
    if (!m) continue;
    const nums = m[4].trim().split(/\s+/);
    if (nums.length < 8) continue;
    const pct = Number(nums[4]);
    if (!Number.isFinite(pct)) continue;
    const y = Number(m[1]);
    if ((y + 1) % 100 !== Number(m[2])) throw new Error(`Table E.1: odd year ${m[1]}-${m[2]}`);
    rows.push({ year: `${m[1]}-${m[2]}`, estimate: Boolean(m[3]), paymentsPctGdp: pct });
  }
  for (let i = 1; i < rows.length; i++) {
    if (Number(rows[i].year.slice(0, 4)) !== Number(rows[i - 1].year.slice(0, 4)) + 1) throw new Error(`Table E.1: years not consecutive at ${rows[i].year}`);
  }
  return rows;
}

// ---------- which levels of government each IMF figure covers ----------
/**
 * The full Public Finances in Modern History file saved as CSV -> for debt and spending, the
 * economies with any central-government-only years: { debt: { ISO2: { centralTo, switchYear } } }.
 * GG_debt and GG_budg are 1 for general government (all levels) and 0 for central government only.
 * centralTo is the last central-only year with a figure, or 'latest' if there is no later figure for
 * all levels; switchYear is the first year with a figure for all levels (null if none).
 */
export function parseImfCoverage(text, iso3to2, codes, { from = YEARLY_FROM } = {}) {
  const [head, ...rows] = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.length > 1);
  const col = (n) => { const i = head.indexOf(n); if (i < 0) throw new Error(`IMF file: no column "${n}"`); return i; };
  const want = new Set(codes);
  const [iso, year] = [col('isocode'), col('year')];
  const out = {};
  for (const [key, value, flag] of [['debt', col('d'), col('GG_debt')], ['spending', col('exp'), col('GG_budg')]]) {
    const by = {};
    for (const r of rows) {
      const code = iso3to2[r[iso]];
      const y = Number(r[year]);
      if (!want.has(code) || y < from || r[value] === '' || !Number.isFinite(Number(r[value]))) continue;
      if (!['0', '1'].includes(r[flag])) throw new Error(`IMF file: ${key} ${code} ${y} has flag "${r[flag]}"`);
      (by[code] ||= []).push([y, r[flag] === '0']);
    }
    out[key] = {};
    for (const code of Object.keys(by).sort()) {
      const ys = by[code].sort((a, b) => a[0] - b[0]);
      const central = ys.filter((v) => v[1]).map((v) => v[0]);
      if (!central.length) continue;
      const all = ys.filter((v) => !v[1]).map((v) => v[0]);
      if (all.length && all[0] < central.at(-1)) throw new Error(`IMF file: ${key} ${code} switches more than once; the format needs extending`);
      out[key][code] = { centralTo: all.length ? central.at(-1) : 'latest', switchYear: all[0] ?? null };
    }
  }
  return out;
}
