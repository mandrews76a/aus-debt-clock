// House prices: rebasing, growth and the country comparison. Pure functions, no DOM.
// Data comes from data/housing.json (built by scripts/fetch-housing.mjs).
import { addQuarters, quarterX } from './money-prices.js';

export { quarterX };
const QN = ['', 'March', 'June', 'September', 'December'];
/** "2000-Q1" -> "March quarter 2000" */
export const quarterLabel = (q) => `${QN[Number(q.slice(6))]} quarter ${q.slice(0, 4)}`;

export const LINES = ['house', 'cpi', 'wages', 'money'];
// How each line reads in a sentence. Plural nouns take "have", singular "has".
export const LINE_WORDS = {
  house: { name: 'house prices', plural: true },
  cpi: { name: 'consumer prices', plural: true },
  wages: { name: 'wages', plural: true },
  money: { name: 'the money supply', plural: false },
};
export const STARTS = [
  { key: '2000', label: '2000', quarter: '2000-Q1' },
  { key: '2010', label: '2010', quarter: '2010-Q1' },
  { key: '2020', label: '2020', quarter: '2020-Q1' },
  { key: 'earliest', label: 'Earliest shared', quarter: null },
];
export const DEFAULT_START = '2000';
export const PERIODS = [1, 5, 10, 20];
export const DEFAULT_PERIOD = 10;
export const MEASURES = { real: 'After inflation', nominal: 'Before inflation' };
export const DEFAULT_MEASURE = 'real';
export const QUICK = ['G7', 'G20', 'EU', 'US', 'GB', 'NZ'];
export const QUICK_LABELS = { G7: 'G7', G20: 'G20', EU: 'EU', US: 'USA', GB: 'UK', NZ: 'New Zealand' };
export const DEFAULT_SELECTED = ['G7'];
export const MAX_SELECTED = 5;

// ---------- Australia: the main chart ----------
/** First quarter in which every line in `keys` has a value. */
export function earliestShared(au, keys = LINES) {
  const firsts = keys.map((k) => au.quarters[au.lines[k].values.findIndex((v) => v != null)]).filter(Boolean);
  return firsts.length === keys.length ? firsts.sort().at(-1) : null;
}

/** The start quarter for a start choice. "Earliest shared" uses all four lines, whichever are shown. */
export function startQuarter(au, key) {
  const s = STARTS.find((x) => x.key === key) || STARTS[0];
  return s.quarter || earliestShared(au);
}

/** Rebase: value / value in the start quarter x 100. Quarters before the start are left out. */
export function rebase(quarters, values, startQ) {
  const i = quarters.indexOf(startQ);
  if (i < 0 || values[i] == null || values[i] === 0) return null;
  const base = values[i];
  const out = [];
  for (let j = i; j < quarters.length; j++) out.push({ quarter: quarters[j], value: values[j] == null ? null : (values[j] / base) * 100 });
  // Leave gaps as gaps, and do not extend past the last official figure.
  while (out.length && out.at(-1).value == null) out.pop();
  return out;
}

/** Growth from the start quarter to the line's last figure, as a fraction (0.25 = 25%). */
export function lineGrowth(au, key, startQ) {
  const pts = rebase(au.quarters, au.lines[key].values, startQ);
  if (!pts || pts.length < 2) return null;
  return { growth: pts.at(-1).value / 100 - 1, end: pts.at(-1).quarter };
}

// ---------- growth over N years ----------
/** Total growth: later / earlier - 1. */
export const growth = (a, b) => (a > 0 && b != null ? b / a - 1 : null);
/** Average growth per year, compounded: (later / earlier)^(1 / years) - 1. */
export const compound = (a, b, years) => (a > 0 && b > 0 && years > 0 ? (b / a) ** (1 / years) - 1 : null);

/** Index value of a trimmed series ({ first, values }) in quarter q. */
export function valueIn(series, q) {
  if (!series) return null;
  const n = quarterIndex(q) - quarterIndex(series.first);
  return n >= 0 && n < series.values.length ? series.values[n] : null;
}
const quarterIndex = (q) => {
  const [y, s] = q.split('-Q').map(Number);
  return y * 4 + s - 1;
};
export const lastQuarter = (series) => {
  if (!series) return null;
  const j = series.values.findLastIndex((v) => v != null);
  return j < 0 ? null : addQuarters(series.first, j);
};

// ---------- the country comparison ----------
/** The countries a selection stands for: groups expand to their members. Australia always first. */
export function expandSelection(data, selected) {
  const out = ['AU'];
  for (const s of selected) {
    const members = data.groups[s]?.members || [s];
    for (const m of members) if (!out.includes(m)) out.push(m);
  }
  return out;
}

/** Same end quarter for everyone shown: the earliest latest quarter among countries with data. */
export function commonEnd(data, codes, measure) {
  const ends = codes.map((c) => lastQuarter(data.countries[c]?.[measure])).filter(Boolean);
  return ends.length ? ends.sort()[0] : null;
}

/**
 * Rows for the comparison: total growth and average per year over `years` to the common end.
 * Countries with no BIS series, or none for the start quarter, come back with total = null.
 */
export function compareRows(data, selected, measure, years) {
  const codes = expandSelection(data, selected);
  const end = commonEnd(data, codes, measure);
  if (!end) return { end: null, start: null, rows: [] };
  const start = addQuarters(end, -4 * years);
  const rows = codes.map((code) => {
    const c = data.countries[code];
    const s = c?.[measure];
    const a = valueIn(s, start);
    const b = valueIn(s, end);
    return {
      code,
      name: c?.name || nameOf(data, code),
      isAustralia: code === 'AU',
      total: growth(a, b),
      perYear: compound(a, b, years),
      reason: !c ? 'no BIS series' : a == null ? `no figure for the ${quarterLabel(start)}` : b == null ? 'no figure for the end quarter' : null,
    };
  });
  return { end, start, rows };
}

/** Rows with a figure, highest growth first, and Australia's rank among them. */
export function ranked(rows) {
  const withData = rows.filter((r) => r.total != null).sort((a, b) => b.total - a.total);
  const i = withData.findIndex((r) => r.isAustralia);
  return { order: withData, rank: i < 0 ? null : i + 1, of: withData.length };
}

const NAMES = { AR: 'Argentina', SA: 'Saudi Arabia' };
export const nameOf = (data, code) => data.countries[code]?.name || NAMES[code] || code;
// Names as they read in a sentence.
const IN_SENTENCE = { US: 'the United States', GB: 'the United Kingdom', NL: 'the Netherlands', PH: 'the Philippines', XM: 'the euro area', CZ: 'Czechia' };
export const sentenceName = (data, code) => IN_SENTENCE[code] || nameOf(data, code);

// ---------- address settings ----------
export function parseHousingState(search, data) {
  const p = new URLSearchParams(search);
  const start = STARTS.some((s) => s.key === p.get('hs')) ? p.get('hs') : DEFAULT_START;
  const off = (p.get('hl') || '').split(',').filter((k) => LINES.includes(k));
  const years = PERIODS.includes(Number(p.get('hy'))) ? Number(p.get('hy')) : DEFAULT_PERIOD;
  const measure = Object.hasOwn(MEASURES, p.get('hm')) ? p.get('hm') : DEFAULT_MEASURE;
  const valid = (c) => c !== 'AU' && (data.groups[c] || data.countries[c]);
  let selected = DEFAULT_SELECTED;
  if (p.has('hc')) {
    selected = p.get('hc').split(',').map((s) => s.trim().toUpperCase()).filter((c, i, a) => c && valid(c) && a.indexOf(c) === i).slice(0, MAX_SELECTED);
  }
  return { start, off, years, measure, selected };
}

/** Only the settings that differ from the defaults, so a plain page keeps a plain address. */
export function serializeHousingState(s) {
  const q = new URLSearchParams();
  if (s.start !== DEFAULT_START) q.set('hs', s.start);
  if (s.off.length) q.set('hl', s.off.join(','));
  if (s.years !== DEFAULT_PERIOD) q.set('hy', String(s.years));
  if (s.measure !== DEFAULT_MEASURE) q.set('hm', s.measure);
  if (s.selected.join(',') !== DEFAULT_SELECTED.join(',')) q.set('hc', s.selected.join(','));
  return q.toString();
}

/** Toggle a selection; returns { selected, error }. */
export function toggle(selected, code) {
  if (selected.includes(code)) return { selected: selected.filter((c) => c !== code), error: null };
  if (selected.length >= MAX_SELECTED) return { selected, error: `You can compare up to ${MAX_SELECTED} selections at once. Remove one first.` };
  return { selected: [...selected, code], error: null };
}
