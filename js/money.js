// Money supply logic (pure; no DOM). Data comes from data/money.json.
// All money amounts in the data are in millions of each country's own currency.
import { pct, aud, int } from './format.js';

export const AU_MEASURES = ['currency', 'base', 'm1', 'm3', 'broad'];
export const DEFAULT_AU_MEASURE = 'broad';
export const COMPARE_MEASURES = {
  growth: { label: 'Growth over 12 months (in its own currency)', short: '12-month growth' },
  pctGdp: { label: 'As a % of the economy (GDP)', short: '% of GDP' },
  perPerson: { label: 'Per person, in AUD', short: 'Per person (AUD)' },
};
export const DEFAULT_COMPARE = ['US', 'EA', 'GB'];
export const COMPARE_ORDER = ['US', 'EA', 'GB', 'JP', 'CA', 'NZ', 'CN'];
export const GROUP_KEYS = ['G7', 'G20', 'EU'];
const EURO_IMF = 'AUT BEL BGR HRV CYP EST FIN FRA DEU GRC IRL ITA LVA LTU LUX MLT NLD PRT SVK SVN ESP'.split(' ');
const EURO_ISO2 = 'AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ');
const IMF_CODE = { AU: 'AUS', US: 'USA', GB: 'GBR', JP: 'JPN', CA: 'CAN', CN: 'CHN', NZ: 'NZL' };
export const ISO2_NAMES = {
  AR: 'Argentina', AU: 'Australia', BR: 'Brazil', CA: 'Canada', CN: 'China', FR: 'France', DE: 'Germany', IN: 'India',
  ID: 'Indonesia', IT: 'Italy', JP: 'Japan', KR: 'South Korea', MX: 'Mexico', RU: 'Russia', SA: 'Saudi Arabia',
  ZA: 'South Africa', TR: 'Türkiye', GB: 'United Kingdom', US: 'United States', EU: 'European Union', AT: 'Austria',
  BE: 'Belgium', BG: 'Bulgaria', HR: 'Croatia', CY: 'Cyprus', EE: 'Estonia', FI: 'Finland', GR: 'Greece', IE: 'Ireland',
  LV: 'Latvia', LT: 'Lithuania', LU: 'Luxembourg', MT: 'Malta', NL: 'Netherlands', PT: 'Portugal', SK: 'Slovakia',
  SI: 'Slovenia', ES: 'Spain', CZ: 'Czech Republic', DK: 'Denmark', HU: 'Hungary', PL: 'Poland', RO: 'Romania', SE: 'Sweden',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (k) => (k ? `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}` : '');
export const monthShort = (k) => (k ? `${MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3)} ${k.slice(0, 4)}` : '');
/** '2026-11' -> 2026.833 (fractional year, for charts) */
export const monthX = (k) => Number(k.slice(0, 4)) + (Number(k.slice(5, 7)) - 1) / 12;

/** Population (persons) at the end of a month. Australia: ABS figure projected at its annual growth. Others: IMF, that calendar year. */
export function populationAt(code, month, { pop, imf }) {
  if (code === 'AU') {
    const P = pop?.population;
    if (!P) return null;
    const end = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0); // last day of month
    const base = Date.parse(`${P.asAt}T00:00:00Z`);
    return P.value + (P.annualGrowth * (end - base)) / (365.25 * 86400000);
  }
  const yi = imf?.years?.indexOf(Number(month.slice(0, 4)));
  if (yi == null || yi < 0) return null;
  const P = imf.series?.population;
  if (!P) return null;
  if (code === 'EA') {
    let total = 0;
    for (const c of EURO_IMF) {
      const v = P[c]?.[yi];
      if (v == null) return null; // never publish a total with a member missing
      total += v;
    }
    return total * 1e6;
  }
  const v = P[IMF_CODE[code]]?.[yi];
  return v == null ? null : v * 1e6;
}

/** Value for one country, measure and month. Returns { value, note } or null. */
export function countryValue(money, code, measure, month, ctx) {
  const c = money?.countries?.[code];
  if (!c || c.status !== 'ok') return null;
  const i = c.months.indexOf(month);
  if (i < 0) return null;
  const level = c.level[i];
  if (measure === 'growth') return c.growth[i] == null ? null : { value: c.growth[i] };
  if (level == null) return null;
  if (measure === 'pctGdp') return c.gdp ? { value: (level / c.gdp.value) * 100 } : null;
  if (measure === 'perPerson') {
    const people = populationAt(code, month, ctx);
    if (!people) return null;
    const perPersonLocal = (level * 1e6) / people;
    if (c.currency === 'AUD') return { value: perPersonLocal };
    const rate = money.fx?.rates?.[month]?.[c.currency]; // units of local currency per A$1
    return rate ? { value: perPersonLocal / rate, rate } : null;
  }
  return null;
}

/** Latest month for which every listed country has data. */
export function latestCommonMonth(money, codes) {
  const ok = codes.map((c) => money.countries[c]).filter((c) => c?.status === 'ok');
  if (!ok.length) return null;
  return ok.map((c) => c.months.at(-1)).sort()[0];
}

export function formatCompare(measure, v) {
  if (v == null) return 'Data unavailable';
  if (measure === 'perPerson') return aud(Math.round(v / 10) * 10);
  return pct(v);
}

/** Australian headline figures for one measure. */
export function auHeadline(money, key, ctx) {
  const au = money?.australia;
  const s = au?.series?.[key];
  if (!s) return null;
  const i = au.months.length - 1;
  const month = au.months[i];
  const level = s.level[i];
  const people = populationAt('AU', month, ctx);
  return {
    month,
    name: s.name,
    growth: s.growth[i],
    growthMethod: s.growthMethod,
    seasonal: s.seasonal,
    total: level == null ? null : level * 1e6,
    pctGdp: level != null && au.gdp ? (level / au.gdp.value) * 100 : null,
    perPerson: level != null && people ? (level * 1e6) / people : null,
    stale: !!au.stale,
  };
}

/** 12-month growth since 2000 for one Australian measure, as chart points. */
export function auGrowthPoints(money, key) {
  const au = money?.australia;
  const s = au?.series?.[key];
  if (!s) return [];
  return au.months
    .map((k, i) => ({ x: monthX(k), label: monthShort(k), value: s.growth[i] }))
    .filter((p) => p.value != null);
}

/** Break markers for an Australian measure, numbered for the chart key. */
export function auBreaks(money, key) {
  return (money?.breaks || [])
    .filter((b) => b.country === 'AU' && b.measures.includes(key))
    .map((b, i) => ({ x: monthX(b.month), n: i + 1, label: `${monthShort(b.month)}: ${b.label}`, detail: b.detail }));
}

/** Rows for a set of selected countries (Australia first). */
export function compareRows(money, selected, measure, ctx) {
  const codes = ['AU', ...selected.filter((c) => c !== 'AU')];
  const month = latestCommonMonth(money, codes);
  const rows = codes.map((code) => {
    const c = money.countries[code] || {};
    const v = month ? countryValue(money, code, measure, month, ctx) : null;
    let why = null;
    if (c.status !== 'ok') why = c.reason || 'No reliable official source.';
    else if (v == null && measure === 'pctGdp') why = c.gdpUnavailable || 'GDP figure unavailable.';
    else if (v == null) why = 'Not available for this month.';
    return {
      code, name: c.name || code, localName: c.localName || '', value: v?.value ?? null, label: formatCompare(measure, v?.value ?? null),
      method: measure === 'growth' && c.status === 'ok' ? (c.growthMethod === 'official' ? 'official rate' : 'calculated from totals') : null,
      why, stale: !!c.stale, isAustralia: code === 'AU',
    };
  });
  const max = Math.max(0, ...rows.map((r) => Math.abs(r.value ?? 0)));
  for (const r of rows) r.widthPct = r.value == null || !max ? 0 : (Math.abs(r.value) / max) * 100;
  return { month, rows };
}

/** Members of a group, side by side. Euro members map to the euro area, shown once. No combined total. */
export function groupRows(money, groupKey, measure, ctx) {
  const g = money?.groups?.[groupKey];
  if (!g) return null;
  const seen = new Set();
  const entries = [];
  const euroMembers = [];
  for (const m of g.members) {
    const isEuro = EURO_ISO2.includes(m) || m === 'EU';
    if (isEuro) {
      if (m !== 'EU') euroMembers.push(ISO2_NAMES[m] || m);
      if (!seen.has('EA')) entries.push('EA');
      seen.add('EA');
    } else if (!seen.has(m)) {
      seen.add(m);
      entries.push(m);
    }
  }
  const tracked = entries.filter((c) => money.countries[c]?.status === 'ok');
  const month = latestCommonMonth(money, tracked);
  const rows = entries.map((code) => {
    const c = money.countries[code];
    const v = c?.status === 'ok' && month ? countryValue(money, code, measure, month, ctx) : null;
    return {
      code,
      name: code === 'EA' ? `Euro area, covering ${euroMembers.join(', ')}` : c?.name || ISO2_NAMES[code] || code,
      localName: c?.localName || '',
      value: v?.value ?? null,
      label: formatCompare(measure, v?.value ?? null),
      why: !c ? 'Not tracked here: no official source has been checked.' : c.status !== 'ok' ? c.reason : v == null ? (measure === 'pctGdp' ? c.gdpUnavailable || 'GDP unavailable.' : 'Not available.') : null,
    };
  });
  return { name: g.name, month, rows, euroMembers };
}

export function totalWords(n) {
  if (n == null) return 'Data unavailable';
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)} trillion`;
  return `$${int(Math.round(n / 1e9))} billion`;
}

/** Parse/serialise the money comparison state in the URL (keys mm, mc). */
export function parseMoneyState(search, money) {
  const p = new URLSearchParams(search);
  const measure = Object.hasOwn(COMPARE_MEASURES, p.get('mm')) ? p.get('mm') : 'growth';
  const raw = p.get('mc');
  const selected = raw == null ? DEFAULT_COMPARE.slice() : raw.split(',').map((s) => s.trim().toUpperCase()).filter((c, i, a) => c && c !== 'AU' && money.countries[c] && a.indexOf(c) === i);
  const au = p.get('mau');
  return { measure, selected, auMeasure: AU_MEASURES.includes(au) ? au : DEFAULT_AU_MEASURE };
}
export function serializeMoneyState(state, base = '') {
  const p = new URLSearchParams(base);
  p.set('mm', state.measure);
  p.set('mc', state.selected.join(','));
  p.set('mau', state.auMeasure);
  return p.toString();
}

/** Every money supply figure with its source, series code, month, adjustment, units and retrieval date. */
export function moneyFigureRows(money) {
  const rows = [];
  const au = money?.australia;
  if (au) {
    const i = au.months.length - 1;
    for (const s of Object.values(au.series)) {
      rows.push({
        label: `Australia: ${s.name} (total)`, value: s.level[i] == null ? null : `A$${int(s.level[i])} million`, month: au.months[i],
        seasonal: s.seasonal, units: '$ billion at source', series: s.levelSeries, source: 'RBA Table D3', url: au.sourceUrl, retrieved: au.retrieved,
      });
      rows.push({
        label: `Australia: ${s.name} (12-month growth)`, value: s.growth[i] == null ? null : pct(s.growth[i]), month: au.months[i],
        seasonal: s.seasonal, units: 'per cent', series: s.growthSeries || `calculated from ${s.levelSeries}`,
        source: s.growthSeries ? 'RBA Table D1 (official, break-adjusted)' : 'Calculated from RBA Table D3 (not break-adjusted)', url: au.sourceUrl, retrieved: au.retrieved,
      });
    }
    if (au.gdp) rows.push({ label: 'Australia: nominal GDP, latest four quarters', value: `A$${int(au.gdp.value)} million`, month: au.gdp.quarters.join(', '), seasonal: 'Seasonally adjusted', units: '$ million per quarter at source', series: au.gdp.series, source: au.gdp.source, url: au.gdp.sourceUrl, retrieved: au.retrieved });
  }
  for (const [code, c] of Object.entries(money?.countries || {})) {
    if (code === 'AU') continue;
    if (c.status !== 'ok') {
      rows.push({ label: `${c.name}: ${c.localName}`, value: null, month: '', seasonal: '', units: '', series: '', source: c.reason, url: c.sourceUrl, retrieved: '' });
      continue;
    }
    const i = c.months.length - 1;
    rows.push({ label: `${c.name}: ${c.localName} (total)`, value: `${c.currency} ${int(c.level[i])} million`, month: c.months[i], seasonal: c.seasonal, units: c.unitNote, series: c.series.level, source: c.source, url: c.sourceUrl, retrieved: c.retrieved, stale: c.stale });
    rows.push({ label: `${c.name}: ${c.localName} (12-month growth)`, value: c.growth[i] == null ? null : pct(c.growth[i]), month: c.months[i], seasonal: c.seasonal, units: 'per cent', series: c.series.growth || `calculated from ${c.series.level}`, source: c.growthMethod === 'official' ? `${c.source} (official rate)` : `Calculated from ${c.source}`, url: c.sourceUrl, retrieved: c.retrieved, stale: c.stale });
    if (c.gdp) rows.push({ label: `${c.name}: nominal GDP, latest four quarters`, value: `${c.currency} ${int(c.gdp.value)} million`, month: c.gdp.quarters.join(', '), seasonal: 'Seasonally adjusted', units: c.gdp.method, series: c.gdp.series, source: c.gdp.source, url: c.gdp.sourceUrl, retrieved: c.retrieved });
    else if (c.gdpUnavailable) rows.push({ label: `${c.name}: nominal GDP`, value: null, month: '', seasonal: '', units: '', series: '', source: c.gdpUnavailable, url: '', retrieved: '' });
  }
  const fx = money?.fx;
  if (fx) {
    const last = Object.keys(fx.rates).sort().at(-1);
    for (const [cur, id] of Object.entries(fx.series)) rows.push({ label: `Exchange rate: A$1 in ${cur}`, value: fx.rates[last]?.[cur] ?? null, month: last, seasonal: 'Not adjusted', units: fx.note, series: id, source: 'BIS US dollar exchange rates', url: fx.sourceUrl, retrieved: fx.retrieved });
  }
  return rows;
}
