// International comparison logic (pure; no DOM). Data comes from data/imf.json.
import { pct, aud, ordinal } from './format.js';

export const MAX_SELECTED = 5;
export const DEFAULT_MEASURE = 'debt';
// First projected year. Comes from the data (set from the IMF release name); 2026 is only a fallback.
export const PROJECTION_FROM = 2026;
export const projFrom = (imf) => imf?.projectionFrom ?? PROJECTION_FROM;
export const PRESETS = ['MAE', 'G20', 'EU', 'EURO', 'ADVEC', 'WEOWORLD', 'USA', 'GBR', 'NZL', 'CAN', 'JPN'];
export const PRESET_LABELS = {
  MAE: 'G7', G20: 'G20', EU: 'EU', EURO: 'Euro area', ADVEC: 'Advanced economies', WEOWORLD: 'World',
  USA: 'USA', GBR: 'UK', NZL: 'New Zealand', CAN: 'Canada', JPN: 'Japan',
};

// Names as they read inside a sentence ("compared with 123.9% for the G7").
const IN_SENTENCE = {
  MAE: 'the G7', G20: 'the G20', EU: 'the EU', EURO: 'the euro area', ADVEC: 'advanced economies',
  WEOWORLD: 'the world as a whole', USA: 'the United States', GBR: 'the United Kingdom', NLD: 'the Netherlands',
  PHL: 'the Philippines', ARE: 'the United Arab Emirates', CZE: 'the Czech Republic', DOM: 'the Dominican Republic',
};
/** A name as it reads inside a sentence: "the G7", "the United States", "Japan". */
export const sentenceName = (imf, code) => IN_SENTENCE[code] || displayName(imf, code);

const SERIES_KEY = { debt: 'debt', net: 'net', perPerson: 'perPersonUsd', interest: 'interest', balance: 'balance' };

/** Value for an entity/measure/year, in display units (AUD for per-person). */
export function valueAt(imf, fx, measure, code, year) {
  const s = imf.series[SERIES_KEY[measure]]?.[code];
  const i = imf.years.indexOf(year);
  if (!s || i < 0 || s[i] == null) return null;
  return measure === 'perPerson' ? s[i] / fx.usdPerAud : s[i];
}

export function formatValue(measure, v) {
  if (v == null) return 'No data';
  if (measure === 'perPerson') return aud(Math.round(v / 10) * 10);
  return pct(v);
}

/** Latest year (<= the current projection year) for which Australia has data. */
export function defaultYear(imf, measure) {
  const s = imf.series[SERIES_KEY[measure]].AUS;
  for (let i = imf.years.length - 1; i >= 0; i--) {
    if (imf.years[i] <= projFrom(imf) && s[i] != null) return imf.years[i];
  }
  return null;
}

export function yearStatus(year, imf) {
  const p = projFrom(imf);
  if (year >= p) return 'IMF projection';
  if (year === p - 1) return 'IMF figures (may include estimates)';
  return 'IMF figures';
}

export function displayName(imf, code) {
  const e = imf.entities[code];
  if (!e) return code;
  return PRESET_LABELS[code] && e.type === 'group' ? PRESET_LABELS[code] : e.name;
}

export function flag(iso2) {
  if (!iso2 || !/^[A-Z]{2}$/.test(iso2)) return '';
  return String.fromCodePoint(...[...iso2].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

// ---------- URL state ----------
export function parseState(search, imf) {
  const p = new URLSearchParams(search);
  const measure = Object.hasOwn(SERIES_KEY, p.get('m')) ? p.get('m') : DEFAULT_MEASURE;
  const selected = (p.get('cmp') || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((c, i, a) => c && c !== 'AUS' && imf.entities[c] && a.indexOf(c) === i)
    .slice(0, MAX_SELECTED);
  const y = Number(p.get('y'));
  const year = imf.years.includes(y) ? y : null;
  return { measure, selected: selected.length || p.has('cmp') ? selected : ['MAE'], year };
}

export function serializeState(state, base = '') {
  const p = new URLSearchParams(base);
  p.set('m', state.measure);
  p.set('cmp', state.selected.join(','));
  if (state.year != null) p.set('y', String(state.year));
  else p.delete('y');
  return p.toString();
}

export function toggleSelection(selected, code) {
  if (code === 'AUS') return { selected, error: null };
  if (selected.includes(code)) return { selected: selected.filter((c) => c !== code), error: null };
  if (selected.length >= MAX_SELECTED) return { selected, error: `You can compare up to ${MAX_SELECTED} at once. Remove one first.` };
  return { selected: [...selected, code], error: null };
}

// ---------- chart data ----------
/** Bar rows: Australia plus selections, sorted highest first; no-data rows last. */
export function barRows(imf, fx, measure, year, selected) {
  const rows = ['AUS', ...selected].map((code) => ({
    code,
    name: displayName(imf, code),
    value: valueAt(imf, fx, measure, code, year),
    isAustralia: code === 'AUS',
  }));
  return [...rows.filter((r) => r.value != null).sort((a, b) => b.value - a.value), ...rows.filter((r) => r.value == null)];
}

/** Line series from 2000 to the last year with data for any entity. */
export function lineSeries(imf, fx, measure, selected) {
  return ['AUS', ...selected].map((code) => ({
    code,
    name: displayName(imf, code),
    points: imf.years
      .map((year) => ({ year, value: valueAt(imf, fx, measure, code, year), projected: year >= projFrom(imf) }))
      .filter((p) => p.value != null),
  }));
}

const MEASURE_PHRASE = {
  debt: (who) => `${who} government debt`,
  net: (who) => `${who} net government debt`,
  perPerson: (who) => `${who} government debt per person`,
  interest: (who) => `${who} government interest cost`,
  balance: (who) => `${who} government budget balance`,
};

function describe(measure, v) {
  if (measure === 'perPerson') return formatValue(measure, v);
  if (measure === 'balance') return v < 0 ? `a deficit of ${pct(-v)} of its economy` : v > 0 ? `a surplus of ${pct(v)} of its economy` : 'balanced';
  return `${pct(v)} of its economy`;
}
function describeOther(measure, v) {
  if (measure === 'perPerson') return formatValue(measure, v);
  if (measure === 'balance') return v < 0 ? `a deficit of ${pct(-v)}` : v > 0 ? `a surplus of ${pct(v)}` : 'balanced';
  return pct(v);
}

/** One neutral sentence generated from the data. */
export function summarySentence(imf, fx, measure, year, selected) {
  const au = valueAt(imf, fx, measure, 'AUS', year);
  if (au == null) return `No IMF figure for Australia is available for ${year} on this measure.`;
  const lead = MEASURE_PHRASE[measure]("Australia's");
  const verb = measure === 'balance' ? 'shows' : 'is';
  const first = `In ${year}, ${lead} ${verb} ${describe(measure, au)}`;
  const others = selected
    .map((c) => ({ c, v: valueAt(imf, fx, measure, c, year) }))
    .filter((o) => o.v != null)
    .map((o) => `${describeOther(measure, o.v)} for ${IN_SENTENCE[o.c] || displayName(imf, o.c)}`);
  if (!others.length) return `${first}.`;
  const list = others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others.at(-1)}`;
  return `${first}, compared with ${list}.`;
}

/** Members of a group with values, sorted highest first, plus Australia's rank among them. */
export function groupMembers(imf, fx, measure, year, groupCode) {
  const g = imf.entities[groupCode];
  if (!g || g.type !== 'group') return null;
  const members = g.members.map((code) => ({ code, name: displayName(imf, code), iso2: imf.entities[code]?.iso2, value: valueAt(imf, fx, measure, code, year) }));
  const auIsMember = g.members.includes('AUS');
  const pool = auIsMember ? members : [...members, { code: 'AUS', name: 'Australia', iso2: 'AU', value: valueAt(imf, fx, measure, 'AUS', year), outsider: true }];
  const ranked = pool.filter((m) => m.value != null).sort((a, b) => b.value - a.value);
  const noData = pool.filter((m) => m.value == null);
  const idx = ranked.findIndex((m) => m.code === 'AUS');
  let rankText = 'Australia has no figure for this year, so it is not ranked.';
  if (idx >= 0) {
    const pos = `${ordinal(idx + 1)} highest of ${ranked.length}`;
    rankText = auIsMember
      ? `Australia ranks ${pos} members with data.`
      : `Australia is not a member; placed among these ${ranked.length - 1} members it would rank ${pos}.`;
  }
  return { ranked, noData, rankText, auIsMember };
}

/** Plain-English notes for a group (our calculation, missing members). */
export function groupNote(imf, measure, year, code) {
  const e = imf.entities[code];
  if (!e || e.type !== 'group') return null;
  const key = measure === 'perPerson' ? 'perPerson' : measure;
  const n = imf.groupNotes[code]?.[key];
  const parts = [];
  if (e.note) parts.push(e.note);
  if (n?.method === 'calc') {
    const weight = n.weight === 'population' ? 'population' : 'the size of each economy (GDP in US dollars)';
    parts.push(`${displayName(imf, code)} figure: our calculation, an average weighted by ${weight}.`);
    const miss = n.missingByYear?.[year];
    if (miss?.length) parts.push(`No IMF data for: ${miss.map((c) => imf.entities[c]?.name || c).join(', ')}.`);
  }
  return parts.join(' ') || null;
}
