// Jobs, productivity and interest rates: calculations and generated findings. Pure functions, no DOM.
// Data: data/economy.json (scripts/fetch-economy.mjs) and data/house-links.json (rates and inflation).
import { addQuarters, quarterX } from './link.js';
import { expandSelection, quarterLabel, nameOf, sentenceName, MAX_SELECTED } from './housing.js';
import { pct, dateLabel } from './format.js';

export { quarterLabel, quarterX, addQuarters };
const r1 = (v) => Math.round(v * 10) / 10;
const idx = (q) => Number(q.slice(0, 4)) * 4 + Number(q.slice(6)) - 1;

// ---------- series { first, values } ----------
export const at = (s, q) => (s?.first ? s.values[idx(q) - idx(s.first)] ?? null : null);
/** Last quarter with a figure. */
export function last(s) {
  const i = s?.values?.findLastIndex((v) => v != null) ?? -1;
  return i < 0 ? null : addQuarters(s.first, i);
}
/** [{ quarter, value }] from quarter `from`, gaps kept as null. */
export const points = (s, from = '') => (s?.values ?? []).map((value, i) => ({ quarter: addQuarters(s.first, i), value })).filter((p) => p.quarter >= from);
/** A new series: fn(value, quarter) for each quarter; null stays null. */
export const mapSeries = (s, fn) => ({ first: s.first, values: s.values.map((v, i) => (v == null ? null : fn(v, addQuarters(s.first, i)))) });
/** % change over the year of an index. */
export const yearGrowth = (s) => mapSeries(s, (v, q) => { const b = at(s, addQuarters(q, -4)); return b == null ? null : (v / b - 1) * 100; });
/** Rebased so the first figure at or after `from` equals 100. */
export function rebased(s, from) {
  const base = points(s, from).find((p) => p.value != null);
  return base ? mapSeries(s, (v) => (v / base.value) * 100) : s;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const addMonths = (k, n) => { const t = Number(k.slice(0, 4)) * 12 + Number(k.slice(5)) - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
export const monthName = (k) => `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
export const monthX = (k) => Number(k.slice(0, 4)) + (Number(k.slice(5)) - 0.5) / 12;
export const monthPoints = (s, from = '') => s.values.map((value, i) => ({ month: addMonths(s.first, i), value })).filter((p) => p.month >= from);

export const STARTS = [{ key: 'all', label: 'All years' }, { key: '2000', label: 'Since 2000' }, { key: '10y', label: 'Last 10 years' }];
/** The first quarter shown for a start choice, given the last quarter. */
export const startOf = (key, lastQ) => (key === '2000' ? '2000-Q1' : key === '10y' ? addQuarters(lastQ, -40) : '');

/** "up from 4.2%", "down from 5.0%", "the same as": compares the figures as shown. */
export function versus(now, before, fmt = pct) {
  const [a, b] = [r1(now), r1(before)];
  if (a === b) return { kind: 'same', text: 'the same as' };
  return a > b ? { kind: 'up', text: `up from ${fmt(b)}` } : { kind: 'down', text: `down from ${fmt(b)}` };
}

// ---------- jobs ----------
export function unemploymentFinding(monthly) {
  const p = monthPoints(monthly);
  const now = p.findLast((x) => x.value != null);
  const before = p.find((x) => x.month === addMonths(now.month, -12))?.value;
  const v = before == null ? null : versus(now.value, before);
  return {
    headline: `${pct(now.value)} of Australia's workforce was unemployed in ${monthName(now.month)}`,
    detail: v ? `That is ${v.kind === 'same' ? 'the same as' : v.text} a year earlier.` : '',
    month: now.month,
    value: now.value,
  };
}

/** Youth unemployment beside the rate for everyone in the same month. */
export function youthFinding(youth, all) {
  const now = monthPoints(youth).findLast((x) => x.value != null);
  if (!now) return null;
  const everyone = monthPoints(all).find((x) => x.month === now.month)?.value;
  return {
    headline: `${pct(now.value)} of the workforce aged 15 to 24 was unemployed in ${monthName(now.month)}`,
    detail: everyone == null ? '' : `The rate for the whole workforce was ${pct(everyone)}.`,
  };
}

/** Unemployed people for every vacancy, from the two counts (thousands). */
export const perVacancy = (unemployed, vacancies) => mapSeries(vacancies, (v, q) => { const u = at(unemployed, q); return u == null || v === 0 ? null : u / v; });
export function vacancyFinding(ratio) {
  const q = last(ratio);
  const now = r1(at(ratio, q));
  const all = points(ratio).filter((p) => p.value != null);
  const peak = all.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    headline: `There were about ${now.toFixed(1)} unemployed people for every job vacancy in the ${quarterLabel(q)}`,
    detail: `The most in this series was about ${Math.round(peak.value)}, in the ${quarterLabel(peak.quarter)}.`,
    quarter: q,
  };
}

// ---------- productivity ----------
/** Average growth per year (compounded) between two quarters, in %. */
export function averageGrowth(s, a, b) {
  const [x, y] = [at(s, a), at(s, b)];
  return x == null || y == null || idx(b) <= idx(a) ? null : ((y / x) ** (4 / (idx(b) - idx(a))) - 1) * 100;
}
/** Average yearly growth by decade: [{ label, from, to, value }]. Whole decades, and the latest so far. */
export function byDecade(s) {
  const end = last(s);
  const out = [];
  for (let y = 1990; `${y}-Q1` < end; y += 10) {
    const from = `${y}-Q1`;
    const whole = `${y + 10}-Q1` <= end;
    const to = whole ? `${y + 10}-Q1` : end;
    const value = averageGrowth(s, from, to);
    if (value != null) out.push({ label: whole ? `${y}s` : `Since ${y}`, from, to, value, whole });
  }
  return out;
}
export function productivityFinding(s) {
  const d = byDecade(s);
  const [now, before] = [d.at(-1), d.at(-2)];
  const [a, b] = [r1(now.value), r1(before.value)];
  const verb = (v) => (v > 0 ? `grown ${pct(v)} a year` : v < 0 ? `fallen ${pct(-v)} a year` : 'not changed');
  const when = now.whole ? `in the ${now.label}` : `since ${now.from.slice(0, 4)}`;
  const then = b > 0 ? `grew ${pct(b)} a year` : b < 0 ? `fell ${pct(-b)} a year` : 'did not change';
  return {
    headline: `Output per hour worked has ${verb(a)} on average ${when}`,
    detail: `In the ${before.label} it ${then}. Outside farming, with inflation removed.`,
  };
}
const moved = (v) => { const x = r1(v); return x > 0 ? `rose ${pct(x)}` : x < 0 ? `fell ${pct(-x)}` : 'did not change'; };
export function payFinding({ earnings, output, labourCosts }) {
  const q = [earnings, output, labourCosts].map(last).sort()[0];
  const [e, o, c] = [earnings, output, labourCosts].map((s) => at(s, q));
  if (e == null || o == null || c == null) return null;
  return {
    headline: `Average pay per hour ${moved(e)} over the year, while output per hour ${moved(o)}`,
    detail: `The labour cost of each unit of output ${moved(c)}. All three are changes over the year to the ${quarterLabel(q)}, outside farming. Inflation is removed from output, but not from pay or labour costs.`,
    quarter: q,
  };
}

// ---------- interest rates ----------
export function cashRateFinding(today, decisions) {
  if (today?.rate == null) return null;
  const d = decisions.findLast((x) => x.change);
  const pts = d ? Math.abs(d.change) : null;
  return {
    headline: `The cash rate is ${pct(today.rate, 2)}${d ? `, after ${d.change > 0 ? 'rising' : 'falling'} by ${pts} percentage points on ${dateLabel(d.date)}` : ''}`,
    detail: d ? `It was ${pct(d.rate - d.change, 2)} before that. The Reserve Bank sets this rate, and it influences what banks charge and pay.` : '',
  };
}
/** Cash rate minus inflation over the past year, in percentage points. */
export const realRate = (cash, cpi) => mapSeries(cash, (v, q) => { const i = at(cpi, q); return i == null ? null : v - i; });
export function realRateFinding(real, cash, cpi) {
  const q = last(real);
  const v = r1(at(real, q));
  const points1 = `${Math.abs(v).toFixed(1)} percentage points`;
  const how = v > 0 ? `${points1} above` : v < 0 ? `${points1} below` : 'the same as';
  return {
    headline: `The cash rate was ${how} inflation in the ${quarterLabel(q)}`,
    detail: `It averaged ${pct(at(cash, q), 2)} in that quarter, and consumer prices had risen ${pct(at(cpi, q))} over the year.`,
    quarter: q,
    value: v,
  };
}

// ---------- comparing countries ----------
/**
 * One figure per country, all for the same period: the latest that every country with a current
 * series has. seriesOf(code) -> { first, values, ended?, freq: 'q' | 'y' } or null.
 */
export function worldRows(areas, selected, seriesOf, { yearly = false, maxLag = yearly ? 1 : 4 } = {}) {
  const codes = expandSelection(areas, selected);
  const lastYear = (s) => { const i = s?.values?.findLastIndex((v) => v != null) ?? -1; return i < 0 ? null : s.first + i; };
  const lastOf = yearly ? lastYear : last;
  const valueAt = (s, t) => (yearly ? s?.values[t - s.first] ?? null : at(s, t));
  const live = codes.map((c) => seriesOf(c)).filter((s) => s && !s.ended).map(lastOf).filter((t) => t != null);
  if (!live.length) return { period: null, rows: [], groups: [] };
  const newest = live.reduce((a, b) => (a > b ? a : b));
  // A country more than maxLag (a year, unless a measure says otherwise) behind the rest would drag everyone back, so it is left out instead.
  const floor = yearly ? newest - maxLag : addQuarters(newest, -maxLag);
  const period = live.filter((t) => t >= floor).reduce((a, b) => (a < b ? a : b));
  const row = (code, name) => {
    const s = seriesOf(code);
    const value = s ? valueAt(s, period) : null;
    return { code, name, isAustralia: code === 'AU', value, reason: value != null ? null : !s ? 'not in this dataset' : s.ended ? `figures stop in the ${quarterLabel(s.ended)}` : 'no figure for this period' };
  };
  return {
    period,
    rows: codes.map((c) => ({ ...row(c, nameOf(areas, c)), inSentence: sentenceName(areas, c) })),
    groups: selected.filter((c) => areas.groups[c]).map((c) => ({ ...row(c, areas.groups[c].label), isGroup: true })).filter((g) => g.value != null),
  };
}

const possessive = (n) => `${n}'${n.endsWith('s') ? '' : 's'}`;
/** Rows with a figure, highest first. */
export const rankedRows = (rows) => rows.filter((r) => r.value != null).sort((a, b) => b.value - a.value);

const words = (t) => t.trim().split(/\s+/).length;
/**
 * Headline: "Australia's unemployment rate was 4.6% in the September quarter 2026". Detail: "That is lower than in 3
 * and higher than in 3 of the 7 other countries shown." A long headline leaves out the period: the page's next line (w-showing) always gives it. Uses the figures as shown.
 */
export function worldFinding(res, { subject, when, dp = 1, fmt }) {
  const au = res.rows.find((r) => r.isAustralia);
  const others = res.rows.filter((r) => !r.isAustralia && r.value != null);
  if (au?.value == null) return { headline: `Data unavailable for Australia ${when}`, detail: '' };
  const rd = (v) => Math.round(v * 10 ** dp) / 10 ** dp;
  const short = `${subject} was ${fmt(rd(au.value))}`;
  const full = `${short} ${when}`;
  const fits = !others.length || words(full) <= 15;
  const say = (how) => ({ headline: fits ? full : short, detail: `That is ${how}.` });
  if (!others.length) return { headline: full, detail: '' };
  const lower = others.filter((o) => rd(o.value) > rd(au.value)).length;
  const higher = others.filter((o) => rd(o.value) < rd(au.value)).length;
  if (others.length === 1) {
    const o = others[0];
    return say(`${lower ? 'lower than' : higher ? 'higher than' : 'the same as'} ${possessive(o.inSentence ?? o.name)} ${fmt(rd(o.value))}`);
  }
  const n = others.length;
  const all = `all ${n} other countries shown`;
  if (lower === n) return say(`lower than in ${all}`);
  if (higher === n) return say(`higher than in ${all}`);
  if (!lower && !higher) return say(`the same as in ${all}`);
  if (!lower || !higher) return say(`${lower ? 'lower' : 'higher'} than in ${lower || higher} of the ${n} other countries shown and the same as in the rest`);
  return say(`lower than in ${lower} and higher than in ${higher} of the ${n} other countries shown`);
}

// ---------- address settings (each page keeps only its own) ----------
export const ECON_KEYS = ['es', 'em', 'ec'];
export function parseEconState(search, areas, { measures, starts = STARTS.map((s) => s.key), start = 'all' }) {
  const p = new URLSearchParams(search);
  const pick = (v, list, dflt) => (list.includes(v) ? v : dflt);
  const valid = (c) => c !== 'AU' && (areas.groups[c] || areas.countries[c]);
  const selected = p.has('ec') ? [...new Set(p.get('ec').split(',').map((s) => s.trim().toUpperCase()))].filter(valid).slice(0, MAX_SELECTED) : ['G7'];
  return { start: pick(p.get('es'), starts, start), measure: pick(p.get('em'), measures, measures[0]), selected };
}
export function serializeEconState(s, { measures, start = 'all' }) {
  const q = new URLSearchParams();
  if (s.start !== start) q.set('es', s.start);
  if (s.measure !== measures[0]) q.set('em', s.measure);
  if (s.selected.join() !== 'G7') q.set('ec', s.selected.join(','));
  return q.toString();
}
