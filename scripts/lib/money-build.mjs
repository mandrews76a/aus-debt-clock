// Pure functions that turn official money supply downloads into data/money.json,
// and validate the result. No network or file access here, so it is testable.
//
// Every amount is stored in MILLIONS of the country's own currency. Each source's
// own unit is recorded beside it (sources mix billions, millions and 100 millions).
import { inflateRawSync } from 'node:zlib';

export const FIRST_MONTH = '2000-01';
export const COMPARE_MONTHS = 25; // months kept per country for "latest common month"

// ---------- small helpers ----------
const num = (s) => {
  if (s == null) return null;
  const t = String(s).replace(/[",\s]/g, '');
  if (t === '' || t === '-' || t === 'NA' || t === 'n.a.') return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const round = (x, dp) => (x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp);
export const monthKey = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return monthKey(Math.floor(t / 12), (t % 12) + 1);
}
export function monthRange(from, to) {
  const out = [];
  for (let k = from; k <= to; k = addMonths(k, 1)) out.push(k);
  return out;
}

/** Minimal CSV parser that handles quoted fields. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

/** 12-month growth (%) from a { month: level } map, for the given months. */
export function growthFromLevels(levels, months) {
  return months.map((k) => {
    const a = levels[addMonths(k, -12)];
    const b = levels[k];
    return a != null && b != null && a !== 0 ? round((b / a - 1) * 100, 1) : null;
  });
}

// ---------- parsers (one per source format) ----------

/** RBA statistical table CSV -> { meta: {id: {title, units, type, published}}, data: {id: {month: value}} } */
export function parseRba(text) {
  const rows = parseCsv(text);
  const head = {};
  for (const r of rows.slice(0, 15)) if (r[0]) head[r[0].trim()] = r;
  const ids = head['Series ID'];
  if (!ids) throw new Error('RBA table: no "Series ID" row');
  const meta = {};
  const data = {};
  ids.forEach((id, i) => {
    if (!i || !id) return;
    meta[id] = {
      title: head.Title?.[i], units: head.Units?.[i], type: head.Type?.[i], published: head['Publication date']?.[i],
    };
    data[id] = {};
  });
  for (const r of rows) {
    const d = /^(\d{1,2})[/-](\d{1,2}|[A-Za-z]{3})[/-](\d{4})$/.exec((r[0] || '').trim());
    if (!d) continue;
    const mon = /^\d+$/.test(d[2]) ? Number(d[2]) : 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(d[2]) / 3 + 1;
    const key = monthKey(Number(d[3]), mon);
    ids.forEach((id, i) => {
      if (!i || !id) return;
      const v = num(r[i]);
      if (v != null) data[id][key] = v; // for daily tables the last day of the month wins
    });
  }
  return { meta, data };
}

/** Federal Reserve Data Download Program CSV (series in columns). */
export function parseFedDdp(text, uniqueId) {
  const rows = parseCsv(text);
  const idRow = rows.find((r) => /^Unique Identifier/.test(r[0] || ''));
  const multRow = rows.find((r) => /^Multiplier/.test(r[0] || ''));
  const descRow = rows.find((r) => /^Series Description/.test(r[0] || ''));
  if (!idRow) throw new Error('Fed DDP: no identifier row');
  const i = idRow.findIndex((c) => c.trim() === uniqueId);
  if (i < 0) throw new Error(`Fed DDP: series ${uniqueId} not found`);
  const multiplier = Number(multRow?.[i]);
  const out = {};
  for (const r of rows) {
    const d = /^(\d{4})-(\d{2})$/.exec((r[0] || '').trim());
    if (!d) continue;
    const v = num(r[i]);
    if (v != null) out[`${d[1]}-${d[2]}`] = v;
  }
  return { data: out, multiplier, description: descRow?.[i] };
}

/** ECB Data Portal csvdata -> { data: {month or quarter: value}, unitMult, title } */
export function parseEcb(text) {
  const rows = parseCsv(text);
  const h = rows[0];
  const iT = h.indexOf('TIME_PERIOD');
  const iV = h.indexOf('OBS_VALUE');
  const iM = h.indexOf('UNIT_MULT');
  const iTitle = h.indexOf('TITLE_COMPL');
  if (iT < 0 || iV < 0) throw new Error('ECB csv: missing columns');
  const data = {};
  let unitMult = null;
  let title = null;
  for (const r of rows.slice(1)) {
    if (!r[iT]) continue;
    const v = num(r[iV]);
    if (v != null) data[r[iT]] = v;
    if (iM >= 0 && r[iM] !== '') unitMult = Number(r[iM]);
    if (iTitle >= 0 && r[iTitle]) title = r[iTitle];
  }
  return { data, unitMult, title };
}

/** Bank of England database CSV (CSVF=TN, codes as headers). */
export function parseBoe(text) {
  const rows = parseCsv(text).filter((r) => r.length > 1);
  const h = rows[0].map((c) => c.trim());
  if (h[0] !== 'DATE') throw new Error('BoE csv: unexpected header');
  const data = Object.fromEntries(h.slice(1).map((c) => [c, {}]));
  const MON = 'JanFebMarAprMayJunJulAugSepOctNovDec';
  for (const r of rows.slice(1)) {
    const d = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(r[0].trim());
    if (!d) continue;
    const key = monthKey(Number(d[3]), MON.indexOf(d[2]) / 3 + 1);
    h.slice(1).forEach((c, j) => {
      const v = num(r[j + 1]);
      if (v != null) data[c][key] = v;
    });
  }
  return data;
}

/** Bank of Japan API getDataCode JSON -> { code: { unit, name, data: {month: value} } } */
export function parseBoj(json) {
  if (json?.STATUS !== 200) throw new Error(`BoJ API: ${json?.MESSAGE || 'bad response'}`);
  const out = {};
  for (const r of json.RESULTSET || []) {
    const data = {};
    r.VALUES.SURVEY_DATES.forEach((d, i) => {
      const v = num(r.VALUES.VALUES[i]);
      const s = String(d);
      if (v != null) data[`${s.slice(0, 4)}-${s.slice(4, 6)}`] = v;
    });
    out[r.SERIES_CODE] = { unit: r.UNIT, name: r.NAME_OF_TIME_SERIES, data };
  }
  return out;
}

/** Bank of Canada Valet observations JSON. */
export function parseValet(json, id) {
  const data = {};
  for (const o of json?.observations || []) {
    const v = num(o[id]?.v);
    if (v != null) data[o.d.slice(0, 7)] = v;
  }
  return { data, label: json?.seriesDetail?.[id]?.label };
}

/** BEA NIPA flat file (NipaDataQ.txt): rows "SeriesCode,Period,Value". */
export function parseBea(text, code) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith(code + ',')) continue;
    const m = /^[^,]+,(\d{4})Q(\d),"?([\d,.-]+)"?/.exec(line);
    if (m) out[`${m[1]}-Q${m[2]}`] = num(m[3]);
  }
  return out;
}

/** ONS time series CSV: quarterly rows like "2026 Q3","797194". */
export function parseOns(text) {
  const out = {};
  for (const r of parseCsv(text)) {
    const m = /^(\d{4}) Q(\d)$/.exec((r[0] || '').trim());
    if (m) out[`${m[1]}-Q${m[2]}`] = num(r[1]);
  }
  return out;
}

/** Eurostat JSON-stat (one series) -> { quarter: value } */
export function parseEurostat(json) {
  const idx = json?.dimension?.time?.category?.index;
  if (!idx) throw new Error('Eurostat: no time dimension');
  const out = {};
  for (const [t, i] of Object.entries(idx)) {
    const v = json.value?.[String(i)];
    if (v != null) out[t] = v;
  }
  return out;
}

/** Japan Cabinet Office (ESRI) quarterly GDP CSV, already decoded to text. First numeric column = GDP. */
export function parseEsri(text) {
  const out = {};
  let year = null;
  for (const r of parseCsv(text)) {
    const c0 = (r[0] || '').trim();
    const y = /^(\d{4})\/\s*(\d{1,2})-\s*(\d{1,2})\.?$/.exec(c0);
    const q = /^(\d{1,2})-\s*(\d{1,2})\.?$/.exec(c0);
    let startMonth = null;
    if (y) { year = Number(y[1]); startMonth = Number(y[2]); }
    else if (q && year) startMonth = Number(q[1]);
    if (!startMonth) continue;
    const v = num(r[1]);
    if (v != null) out[`${year}-Q${(startMonth + 2) / 3}`] = v;
  }
  return out;
}

/** Latest four quarters -> annual GDP. annualised=true averages (rates already at annual rate), else sums. */
export function annualGdp(quarters, { annualised }) {
  const keys = Object.keys(quarters).filter((k) => quarters[k] != null).sort();
  const last4 = keys.slice(-4);
  if (last4.length < 4) return null;
  const [y0, q0] = last4[0].split('-Q').map(Number);
  const [y3, q3] = last4[3].split('-Q').map(Number);
  if ((y3 * 4 + q3) - (y0 * 4 + q0) !== 3) return null; // must be consecutive
  const total = last4.reduce((a, k) => a + quarters[k], 0);
  return { value: annualised ? total / 4 : total, quarters: last4, method: annualised ? 'average of four quarters at annual rate' : 'sum of four quarters' };
}

// ---------- validation ----------

// Plausible magnitudes, in millions of local currency, for the latest money stock.
export const LEVEL_RANGE = {
  AU: [1e6, 2e7], US: [5e6, 1e8], EA: [5e6, 1e8], GB: [1e6, 2e7], JP: [5e8, 1e10], CA: [1e6, 3e7],
};
export const GROWTH_RANGE = [-30, 60];
export const PCT_GDP_RANGE = [20, 400];
export const MAX_REVISION = 5; // % a stored level may be revised between updates
export const MAX_STALE_MONTHS = 6;

/** Returns a list of error strings for one country entry. */
export function validateCountry(code, c, prev, { today }) {
  const errors = [];
  if (c.status !== 'ok') return errors;
  const n = c.months.length;
  if (n < 13) errors.push(`${code}: only ${n} months`);
  const latest = c.months.at(-1);
  const lv = c.level.at(-1);
  const g = c.growth.at(-1);
  if (lv == null) errors.push(`${code}: latest level missing`);
  if (g == null) errors.push(`${code}: latest growth missing`);
  const [lo, hi] = LEVEL_RANGE[code] || [0, Infinity];
  if (lv != null && (lv < lo || lv > hi)) errors.push(`${code}: level ${lv} million is outside ${lo}..${hi} (unit error?)`);
  for (const v of c.growth) if (v != null && (v < GROWTH_RANGE[0] || v > GROWTH_RANGE[1])) errors.push(`${code}: growth ${v}% is implausible`);
  if (c.gdp) {
    const r = (lv / c.gdp.value) * 100;
    if (!(r >= PCT_GDP_RANGE[0] && r <= PCT_GDP_RANGE[1])) errors.push(`${code}: money is ${r.toFixed(1)}% of GDP (unit error?)`);
  }
  if (today) {
    const age = monthsBetween(latest, today.slice(0, 7));
    if (age > MAX_STALE_MONTHS) errors.push(`${code}: latest month ${latest} is ${age} months old`);
  }
  if (prev?.status === 'ok') {
    if (latest < prev.months.at(-1)) errors.push(`${code}: latest month went backwards (${prev.months.at(-1)} -> ${latest})`);
    prev.months.forEach((k, i) => {
      const j = c.months.indexOf(k);
      if (j < 0 || prev.level[i] == null) return;
      if (c.level[j] == null) errors.push(`${code}: ${k} level disappeared`);
      else if (Math.abs(c.level[j] / prev.level[i] - 1) * 100 > MAX_REVISION) errors.push(`${code}: ${k} level revised from ${prev.level[i]} to ${c.level[j]}`);
    });
  }
  return errors;
}

export function monthsBetween(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}

/** Validates the Australian detail block. */
export function validateAustralia(au, prev) {
  const errors = [];
  for (const [k, s] of Object.entries(au.series)) {
    if (s.level.at(-1) == null) errors.push(`AU ${k}: latest level missing`);
    if (s.growth.at(-1) == null) errors.push(`AU ${k}: latest growth missing`);
    // The money base grew by more than 100% a year in 2020-21, when the RBA's bond purchases expanded bank reserves.
    const [lo, hi] = k === 'base' ? [-60, 400] : [-50, 100];
    for (const v of s.growth) if (v != null && (v < lo || v > hi)) errors.push(`AU ${k}: growth ${v}% is implausible`);
  }
  const s = au.series;
  const i = au.months.length - 1;
  // Nesting must hold: currency <= M1 <= M3 <= broad money.
  if (!(s.currency.level[i] <= s.m1.level[i] && s.m1.level[i] <= s.m3.level[i] && s.m3.level[i] <= s.broad.level[i])) {
    errors.push('AU: measures do not nest (currency <= M1 <= M3 <= broad money)');
  }
  if (au.gdp) {
    const r = (s.broad.level[i] / au.gdp.value) * 100;
    if (!(r >= 50 && r <= 300)) errors.push(`AU: broad money is ${r.toFixed(1)}% of GDP (unit error?)`);
  }
  if (prev && au.months.at(-1) < prev.months.at(-1)) errors.push('AU: latest month went backwards');
  return errors;
}

// ---------- money and prices (quarterly series for data/money-prices.json) ----------
/** Extract the first file from a ZIP archive (the BIS bulk download holds one CSV). */
export function unzipFirst(buf) {
  // Find the end-of-central-directory record, then the first central directory entry.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP: end of central directory not found');
  const cd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error('ZIP: bad central directory');
  const method = buf.readUInt16LE(cd + 10);
  const size = buf.readUInt32LE(cd + 20);
  const local = buf.readUInt32LE(cd + 42);
  if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('ZIP: bad local header');
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const data = buf.subarray(start, start + size);
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error(`ZIP: unsupported compression method ${method}`);
}

/**
 * BIS consumer prices flat CSV (WS_LONG_CPI) -> { AREA: { month: index } } for monthly
 * index series (unit 628, "Index, 2010 = 100"). Checks the unit so a change is caught.
 */
export function parseBisCpi(text, areas) {
  const rows = parseCsv(text);
  const head = rows[0].map((h) => h.split(':')[0]);
  const col = (n) => {
    const i = head.indexOf(n);
    if (i < 0) throw new Error(`BIS CPI: column ${n} missing`);
    return i;
  };
  const F = col('FREQ'); const A = col('REF_AREA'); const U = col('UNIT_MEASURE'); const T = col('TIME_PERIOD'); const V = col('OBS_VALUE');
  const out = Object.fromEntries(areas.map((a) => [a, {}]));
  for (const r of rows.slice(1)) {
    if (!r[F]?.startsWith('M:')) continue;
    const area = r[A]?.split(':')[0];
    if (!(area in out)) continue;
    if (!r[U]?.startsWith('628:')) continue;
    const v = num(r[V]);
    if (v != null && /^\d{4}-\d{2}$/.test(r[T])) out[area][r[T]] = v;
  }
  return out;
}

export const quarterOfMonth = (k) => {
  const [y, m] = k.split('-').map(Number);
  return `${y}-Q${Math.ceil(m / 3)}`;
};
export function addQuarters(q, n) {
  const [y, s] = q.split('-Q').map(Number);
  const t = y * 4 + (s - 1) + n;
  return `${Math.floor(t / 4)}-Q${(t % 4) + 1}`;
}
export function quarterRange(from, to) {
  const out = [];
  for (let q = from; q <= to; q = addQuarters(q, 1)) out.push(q);
  return out;
}
/** Quarter as a fractional year for charts: 2026-Q1 -> 2026.125 (middle of the quarter). */
export const quarterX = (q) => {
  const [y, s] = q.split('-Q').map(Number);
  return y + (s - 0.5) / 4;
};

/** Money: the 12-month growth rate in the last month of each quarter. */
export function quarterEndValues(monthly) {
  const out = {};
  for (const [k, v] of Object.entries(monthly)) {
    if (v == null) continue;
    const m = Number(k.slice(5, 7));
    if (m % 3 === 0) out[quarterOfMonth(k)] = v;
  }
  return out;
}

/** Average of the three monthly values in each quarter; quarters with a missing month are left out. */
export function quarterlyAverage(monthly) {
  const sums = {};
  for (const [k, v] of Object.entries(monthly)) {
    if (v == null) continue;
    const q = quarterOfMonth(k);
    (sums[q] ||= []).push(v);
  }
  const out = {};
  for (const [q, vs] of Object.entries(sums)) if (vs.length === 3) out[q] = vs.reduce((a, b) => a + b, 0) / 3;
  return out;
}

/** Year-on-year % change of a quarterly series (quarter t vs t-4), 2 decimal places. */
export function yoyQuarterly(q) {
  const out = {};
  for (const [k, v] of Object.entries(q)) {
    const prev = q[addQuarters(k, -4)];
    if (v != null && prev != null && prev !== 0) out[k] = round((v / prev - 1) * 100, 2);
  }
  return out;
}

/** Annual average inflation (%) from a monthly or quarterly index: average of the year vs the year before. */
export function annualAverageInflation(index) {
  const byYear = {};
  for (const [k, v] of Object.entries(index)) if (v != null) (byYear[k.slice(0, 4)] ||= []).push(v);
  const full = (vs) => vs.length === 12 || vs.length === 4;
  const avg = (vs) => vs.reduce((a, b) => a + b, 0) / vs.length;
  const out = {};
  for (const y of Object.keys(byYear)) {
    const a = byYear[String(Number(y) - 1)];
    if (a && full(a) && full(byYear[y])) out[y] = round((avg(byYear[y]) / avg(a) - 1) * 100, 1);
  }
  return out;
}

/** Turn {quarter: value} maps into arrays over one shared quarter axis. */
export function alignQuarters(maps, from, to) {
  const quarters = quarterRange(from, to);
  const out = { quarters };
  for (const [k, m] of Object.entries(maps)) out[k] = m ? quarters.map((q) => (m[q] == null ? null : round(m[q], 2))) : null;
  return out;
}

/**
 * Remove money growth rates distorted by a definition change: the 12 months after a break,
 * when the growth rate is calculated from totals that were not adjusted for it.
 */
export function dropBreakDistortions(monthlyGrowth, breaks) {
  const out = { ...monthlyGrowth };
  for (const b of breaks) {
    if (b.adjusted) continue;
    for (let i = 0; i < 12; i++) delete out[addMonths(b.month, i)];
  }
  return out;
}

export const PRICES_RANGE = { money: [-30, 80], inflation: [-15, 40], realGdp: [-30, 30] };
export const MIN_HISTORY_QUARTERS = 40;

/** Validate one country's quarterly series. Returns a list of problems. */
export function validatePrices(code, c, { today }) {
  const errs = [];
  for (const [k, [lo, hi]] of Object.entries(PRICES_RANGE)) {
    (c[k] || []).forEach((v, i) => {
      if (v != null && (v < lo || v > hi)) errs.push(`${code} ${k} ${c.quarters[i]} = ${v} is outside ${lo}..${hi}`);
    });
  }
  for (const k of ['money', 'inflation']) {
    const n = (c[k] || []).filter((v) => v != null).length;
    if (n < MIN_HISTORY_QUARTERS) errs.push(`${code} ${k}: only ${n} quarters`);
  }
  const lastQ = (arr) => c.quarters[arr.findLastIndex((v) => v != null)];
  const nowQ = quarterOfMonth(today.slice(0, 7));
  for (const k of ['money', 'inflation']) {
    const lq = lastQ(c[k] || []);
    if (!lq || lq < addQuarters(nowQ, -4)) errs.push(`${code} ${k}: latest quarter ${lq} is more than a year old`);
  }
  return errs;
}
