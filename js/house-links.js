// "What moves with house prices?": pure calculations and wording, no page code.
//
// House prices are always compared as 12-month growth. Each measure is compared as a change too:
//   interest rates  - change over 12 months, in percentage points (quarterly averages)
//   inflation       - the 12-month rate of consumer price growth
//   money supply    - 12-month growth of the main broad measure
// Never raw levels: levels that drift one way for decades would look linked almost regardless.
//   government debt - change over the year in debt as % of GDP, in percentage points (yearly)
//   government spending - change over the year in spending as % of GDP, in percentage points (yearly)
// Never raw levels: levels that drift one way for decades would look linked almost regardless.
// A delay of d months compares the measure in quarter t with house price growth in quarter t + d/3.
//
// Yearly figures are kept on the same quarter keys as everything else, at the quarter each year ends:
// an Australian financial year ending 30 June is the June quarter ("2001-02" -> "2002-Q2"), a calendar
// year the December quarter ("2002" -> "2002-Q4"). 12-month house price growth in that quarter is then
// exactly the growth over that year, so the two are matched year for year. A few countries' IMF years
// are not calendar years (data/imf-coverage.json): India's 2020 is April 2020 to March 2021 -> "2021-Q1".
import { MIN_QUARTERS, MIN_YEARS, PANDEMIC, STRENGTHS, addQuarters, inPandemic, score, lagPairs, fmtR, pandemicResult } from './link.js';
import { sentenceName, nameOf, expandSelection, quarterLabel } from './housing.js';

export { MIN_QUARTERS, MIN_YEARS, fmtR };

export const MEASURES = {
  rates: { label: 'Interest rates', noun: 'interest rate', freq: 'q' },
  inflation: { label: 'Inflation', noun: 'inflation', freq: 'q' },
  money: { label: 'Money supply', noun: 'money supply', freq: 'q' },
  debt: { label: 'Government debt', noun: 'government debt', freq: 'y' },
  spending: { label: 'Government spending', noun: 'government spending', freq: 'y' },
};
export const isYearly = (measure) => MEASURES[measure]?.freq === 'y';
export const MEASURE_ORDER = Object.keys(MEASURES);
export const DEFAULT_MEASURE = 'rates';
export const PERIODS = {
  since2000: { label: 'Since 2000', from: '2000-Q1' },
  since2010: { label: 'Since 2010', from: '2010-Q1' },
  pre2020: { label: 'Before 2020', to: '2019-Q4' },
  all: { label: 'All available' },
};
export const PERIOD_ORDER = Object.keys(PERIODS);
export const DEFAULT_PERIOD = 'since2000';
export const DELAYS = [0, 6, 12, 18, 24];
export const DELAYS_YEARLY = [0, 12, 24];
export const DEFAULT_DELAY = 12;
export const delaysFor = (measure) => (isYearly(measure) ? DELAYS_YEARLY : DELAYS);
/** The delay to use after switching measure, and a note if it had to change. */
export function delayFor(measure, delay) {
  if (delaysFor(measure).includes(delay)) return { delay, notice: null };
  return { delay: DEFAULT_DELAY, notice: `The delay is now 1 year: yearly figures can only be compared in the same year, 1 year later or 2 years later.` };
}
export const BASES = { nominal: 'Before inflation', real: 'After inflation' };
export const DEFAULT_BASIS = 'nominal';
export const RATE_KINDS = { cash: 'Cash rate', homeLoan: 'Advertised home loan rate' };
export const DEFAULT_RATE = 'cash';
export const QUICK = ['G7', 'G20', 'EU', 'US', 'GB', 'NZ'];
export const DEFAULT_SELECTED = ['G7'];
export const MAX_SELECTED = 5;
// Euro area money supply is in data/money-prices.json under EA; the BIS calls the euro area XM.
const MONEY_CODE = { AU: 'AU', US: 'US', GB: 'GB', JP: 'JP', CA: 'CA', XM: 'EA' };

/** House prices after inflation are calculated using inflation, so the two would be linked by arithmetic alone. */
export const effectiveBasis = (measure, basis) => (measure === 'inflation' ? 'nominal' : basis);
export const INFLATION_BASIS_REASON = 'House prices after inflation are calculated using inflation, so comparing the two would show a link made by arithmetic alone.';

// ---------- series ----------
/** { first, values } -> { quarter: value } (gaps left out). */
export function toMap(s) {
  const out = {};
  if (!s?.first) return out;
  s.values.forEach((v, i) => { if (v != null) out[addQuarters(s.first, i)] = v; });
  return out;
}

/** 12-month growth (%) of a quarterly index: quarter t against t - 4. */
export function growth12(index) {
  const out = {};
  for (const [q, v] of Object.entries(index)) {
    const p = index[addQuarters(q, -4)];
    if (p != null && p > 0 && v != null) out[q] = (v / p - 1) * 100;
  }
  return out;
}

/**
 * Change over 12 months in percentage points: quarter t minus t - 4. No change is calculated
 * across a break (a switch to a different rate): a break in quarter b removes the changes for
 * quarters b to b + 3, which would compare the old rate with the new one.
 */
export function change12(levels, breaks = []) {
  const out = {};
  for (const [q, v] of Object.entries(levels)) {
    const pq = addQuarters(q, -4);
    const p = levels[pq];
    if (p == null || v == null) continue;
    if (breaks.some((b) => b > pq && b <= q)) continue;
    out[q] = Math.round((v - p) * 1e6) / 1e6;
  }
  return out;
}

/** Financial year "2001-02" -> "2002-Q2" (the June quarter it ends in). */
export const fyKey = (fy) => `${Number(fy.slice(0, 4)) + 1}-Q2`;
/** Calendar year 2002 -> "2002-Q4". */
export const calKey = (y) => `${y}-Q4`;
/** Change over the year in percentage points: a year is four quarter keys, so the rule (and breaks) are the same. */
export const change1y = change12;
/** The quarter an IMF reporting year ends in, and whether that is in the next calendar year. */
const CALENDAR_YEAR = { endQ: 4, shift: 0 };
export const reportingYear = (data, code) => data.coverage?.reportingYears?.[code] ?? CALENDAR_YEAR;
export const imfKey = (y, { endQ, shift } = CALENDAR_YEAR) => `${y + shift}-Q${endQ}`;
export const QUARTER_MONTH = { 1: 'March', 2: 'June', 3: 'September', 4: 'December' };
/** Whether any quarter of the year ending in quarter k falls in 2020 to 2023. */
export const yearKeyInPandemic = (k) => k >= PANDEMIC.from && addQuarters(k, -3) <= PANDEMIC.to;
/** "June quarter 2026", "2025-26" or "2024", for chart tooltips and tables. */
export function pointLabel(k, m) {
  if (!m?.yearly) return quarterLabel(k);
  const y = Number(k.slice(0, 4));
  return m.yearKind === 'fy' ? `${y - 1}-${String(y).slice(2)}` : String(y);
}
/** Whether the figure for year k covers central government only. */
export const isCentral = (m, k) => Boolean(m?.centralTo && k <= m.centralTo);
/** Which levels of government the figures from year `from` onwards cover: 'federal', 'central', 'mixed' or 'all'. */
export function coverageFrom(m, from = null) {
  if (m?.coverage === 'mixed' && from && m.centralTo < from) return 'all';
  return m?.coverage ?? null;
}
export function coverageLabel(m, from = null) {
  switch (coverageFrom(m, from)) {
    case 'federal': return 'Federal only';
    case 'central': return 'Central government only';
    case 'mixed': return `Central government only to ${pointLabel(m.centralTo, m)}, then all levels of government`;
    case 'all': return 'All levels of government';
    default: return '';
  }
}
/** The same in brackets after a measure's name. */
export function coverageShort(m, from = null) {
  switch (coverageFrom(m, from)) {
    case 'federal': return 'federal only';
    case 'central': return 'central government only';
    case 'mixed': return `central government only to ${pointLabel(m.centralTo, m)}`;
    default: return 'all levels';
  }
}

export function houseGrowth(data, code, basis) {
  return growth12(toMap(data.housing?.countries?.[code]?.[basis]));
}

const euroFrom = (data, code) => (data.links?.euroJoin?.[code] ? `${data.links.euroJoin[code]}-Q1` : null);
export const isEuro = (data, code) => code === 'XM' || Boolean(data.links?.euroJoin?.[code]);

/**
 * The measure for one country: x (what is compared), level (shown alongside, for rates),
 * and wording. available: false comes with a reason.
 */
export function measureSeries(data, code, measure, { rate = DEFAULT_RATE, source = null } = {}) {
  const L = data.links;
  const name = nameOf(data.housing, code);
  if (!data.housing?.countries?.[code]) return { available: false, reason: `The BIS publishes no house price series for ${name}.` };
  if (measure === 'rates') {
    if (code === 'AU') {
      const s = L?.australia?.[rate === 'homeLoan' ? 'homeLoan' : 'cash'];
      if (!s?.values) return { available: false, reason: s?.reason ?? '' };
      const level = toMap(s);
      return { available: true, x: change12(level), level, kind: rate === 'homeLoan' ? 'homeLoan' : 'cash', series: s.series, stale: s.stale };
    }
    const s = L?.rates?.[code];
    if (!s) return { available: false, reason: L?.missing?.rates?.[code] ? L.missing.rates[code].replace(/^It /, `${name} `).replace(/for it\b/, `for ${name}`) : `There are no central bank rate figures for ${name} on this site.` };
    const level = toMap(s);
    return { available: true, x: change12(level, s.breaks), level, kind: 'policy', breaks: s.breaks, euroFrom: s.euroFrom, series: s.series, note: s.note, ended: s.ended, stale: s.stale };
  }
  if (measure === 'inflation') {
    const s = code === 'AU' ? L?.australia?.cpi : L?.inflation?.[code];
    if (!s) return { available: false, reason: `There are no consumer price figures for ${name} on this site.` };
    const x = toMap(s);
    return { available: true, x, level: null, series: s.series, stale: s.stale };
  }
  if (measure === 'money') {
    const mc = MONEY_CODE[code] || (L?.euroJoin?.[code] ? 'EA' : null);
    const why = data.money?.unavailable?.[code];
    if (why) {
      // The money page's reason starts "Inflation data is available, but ..."; only the part about money applies here.
      const text = (typeof why === 'string' ? why : why.reason || 'Data unavailable.').replace(/^Inflation data is available, but (the )?/i, (m, the) => (the ? 'The ' : ''));
      return { available: false, reason: text.charAt(0).toUpperCase() + text.slice(1) };
    }
    const c = mc && data.money?.countries?.[mc];
    if (!c || c.status !== 'ok') return { available: false, reason: `There are no money supply figures for ${name} on this site.` };
    const from = code === 'XM' || code === mc ? null : euroFrom(data, code);
    const x = {};
    c.quarters.forEach((q, i) => { if (c.money[i] != null && (!from || q >= from)) x[q] = c.money[i]; });
    if (!Object.keys(x).length) return { available: false, reason: `There are no money supply figures for ${name} on this site.` };
    return { available: true, x, level: null, series: c.moneyName, shared: mc === 'EA' && code !== 'XM', euroFrom: from };
  }
  if (measure === 'debt' || measure === 'spending') {
    // Australia's own view: federal figures, financial years. The country comparison passes
    // source: 'imf' so that every country, Australia included, uses the same IMF database.
    if (code === 'AU' && source !== 'imf') {
      const rows = measure === 'debt' ? data.history?.rows : data.payments?.rows;
      const field = measure === 'debt' ? 'grossPctGdp' : 'paymentsPctGdp';
      if (!rows?.length) return { available: false, reason: 'Data unavailable: the federal figures could not be loaded.' };
      const level = {};
      const projected = {};
      for (const r of rows) {
        if (r[field] == null) continue;
        (r.estimate ? projected : level)[fyKey(r.year)] = r[field];
      }
      return {
        available: true, x: change1y(level), level, projected, yearly: true, yearKind: 'fy', endQ: 2, coverage: 'federal',
        series: measure === 'debt' ? 'Federal gross debt, % of GDP (data/history.json)' : `Federal payments, % of GDP (${data.payments.source})`,
        source: measure === 'debt' ? data.history.source : data.payments.source,
      };
    }
    const s = L?.[measure]?.[code];
    if (!s) {
      const why = L?.missing?.[measure]?.[code];
      return { available: false, reason: why ? why.replace(/for it\b/, `for ${name}`) : `There are no ${MEASURES[measure].noun} figures for ${name} on this site.` };
    }
    // Never guess which levels of government a figure covers.
    if (!data.coverage?.[measure]) return { available: false, reason: 'Data unavailable: the notes on which levels of government each figure covers could not be loaded.' };
    const ry = reportingYear(data, code);
    const level = {};
    s.values.forEach((v, i) => { if (v != null) level[imfKey(s.first + i, ry)] = v; });
    const c = data.coverage[measure][code];
    // A switch from central government to all levels is a jump in what is counted, not a real change.
    const breaks = c?.switchYear ? [imfKey(c.switchYear, ry)] : [];
    const centralTo = !c ? null : c.centralTo === 'latest' ? lastKey(level) : imfKey(c.centralTo, ry);
    return {
      available: true, x: change1y(level, breaks), level, projected: {}, yearly: true,
      yearKind: ry.endQ === 4 ? 'cal' : 'fy', endQ: ry.endQ, months: ry.months ?? null, yearNote: ry.note ?? null,
      coverage: !c ? 'all' : c.centralTo === 'latest' ? 'central' : 'mixed', centralTo, breaks,
      series: `IMF Public Finances in Modern History, ${measure === 'debt' ? 'd (gross public debt)' : 'exp (government expenditure)'}, % of GDP`, stale: s.stale,
    };
  }
  return { available: false, reason: 'Data unavailable.' };
}

/** Whether a measure has figures for a country. */
export const hasMeasure = (data, code, measure, opts) => measureSeries(data, code, measure, opts).available;

// ---------- pairing and results ----------
const firstKey = (m) => Object.keys(m).sort()[0];
const lastKey = (m) => Object.keys(m).sort().at(-1);

/**
 * Pairs of (measure in quarter t, house price growth in quarter t + delay) inside the period.
 * opts: { measure, delay, period, basis, rate, excludePandemic, end (latest house quarter used) }
 */
export function makePairs(data, code, opts = {}) {
  const { measure = DEFAULT_MEASURE, delay = DEFAULT_DELAY, period = DEFAULT_PERIOD, excludePandemic = false, end = null } = opts;
  const m = measureSeries(data, code, measure, opts);
  if (!m.available) return { m, pairs: [] };
  const y = houseGrowth(data, code, effectiveBasis(measure, opts.basis ?? DEFAULT_BASIS));
  const keys = [firstKey(m.x), firstKey(y)].filter(Boolean).sort();
  if (keys.length < 2) return { m, y, pairs: [] };
  // Yearly figures step a year (four quarters) at a time from the measure's first year-end quarter.
  const step = m.yearly ? 4 : 1;
  const from = m.yearly ? firstKey(m.x) : keys[0];
  const to = [lastKey(m.x), lastKey(y)].sort().at(-1);
  const axis = [];
  for (let q = from; q <= to; q = addQuarters(q, step)) axis.push(q);
  const p = typeof period === 'string' ? PERIODS[period] : period;
  const pand = m.yearly ? yearKeyInPandemic : inPandemic;
  const keep = (xp, yp) => (!p.from || xp >= p.from)
    && (!p.to || yp <= p.to)
    && (!end || yp <= end)
    && (!excludePandemic || (!pand(xp) && !pand(yp)));
  const d = delaysFor(measure).includes(delay) ? delay : DEFAULT_DELAY;
  const pairs = lagPairs(axis, axis.map((q) => m.x[q]), axis.map((q) => y[q]), m.yearly ? d / 12 : d / 3, keep);
  return { m, y, pairs };
}

/** The full result for one country and one set of choices. */
export function analyse(data, code, opts = {}) {
  const { m, pairs } = makePairs(data, code, opts);
  const measure = opts.measure ?? DEFAULT_MEASURE;
  const yearly = isYearly(measure);
  return {
    code,
    measure,
    available: m.available,
    reason: m.reason ?? null,
    pairs,
    ...score(pairs, 'x', 'y', yearly ? MIN_YEARS : MIN_QUARTERS),
    yearly,
    yearKind: m.yearKind ?? null,
    coverage: m.coverage ?? null,
    centralTo: m.centralTo ?? null,
    unit: yearly ? 'years' : 'quarters',
    min: yearly ? MIN_YEARS : MIN_QUARTERS,
    first: pairs[0]?.xp ?? null,
    last: pairs.at(-1)?.yp ?? null,
    delay: opts.delay ?? DEFAULT_DELAY,
    basis: effectiveBasis(measure, opts.basis ?? DEFAULT_BASIS),
    rate: m.kind ?? null,
    period: opts.period ?? DEFAULT_PERIOD,
  };
}

/** Results for every delay together, so no single delay is singled out. */
export function delayTable(data, code, opts = {}) {
  return delaysFor(opts.measure ?? DEFAULT_MEASURE).map((d) => analyse(data, code, { ...opts, delay: d }));
}

/** How the result changes without 2020 to 2023. Null when the period has no such quarters. */
export function pandemicCheck(data, code, opts = {}) {
  const full = analyse(data, code, opts);
  const pand = full.yearly ? yearKeyInPandemic : inPandemic;
  if (!full.pairs.some((p) => pand(p.xp) || pand(p.yp))) return null;
  const without = analyse(data, code, { ...opts, excludePandemic: true });
  return { full, without, sentence: pandemicResult(full, without, full.unit) };
}

/** If the measure has no figures for the country, switch to Australia and say why. */
export function resolveCountry(data, measure, country, opts = {}) {
  // Nothing to fall back to from Australia itself: the page then says why its figures are missing.
  if (country === 'AU' || hasMeasure(data, country, measure, opts)) return { country, notice: null };
  const m = measureSeries(data, country, measure, opts);
  return {
    country: 'AU',
    notice: `${nameOf(data.housing, country)} has no ${MEASURES[measure].noun} figures on this site, so Australia is shown instead. ${m.reason && !m.reason.startsWith('There are no') ? m.reason : ''}`.trim(),
  };
}

// ---------- wording ----------
const yr = (q) => Number(q.slice(0, 4));

/** What the measure is called in sentences, for this country and choice. */
export function words(measure, { code = 'AU', rate = DEFAULT_RATE, coverage = code === 'AU' ? 'federal' : 'all' } = {}) {
  if (measure === 'rates') {
    if (code === 'AU' && rate === 'homeLoan') return { event: 'advertised home loan rates rose', noun: 'changes in advertised home loan rates', short: 'rates rose', title: 'Advertised home loan rate', compared: 'Change over 12 months (percentage points)' };
    if (code === 'AU') return { event: 'the cash rate rose', noun: 'changes in the cash rate', short: 'rates rose', title: 'Cash rate', compared: 'Change over 12 months (percentage points)' };
    return { event: 'the central bank rate rose', noun: 'changes in the central bank rate', short: 'rates rose', title: 'Central bank rate', compared: 'Change over 12 months (percentage points)' };
  }
  if (measure === 'debt') {
    if (coverage === 'federal') return { event: 'federal debt rose as a share of the economy', noun: 'changes in federal debt as a share of the economy', short: 'debt rose', title: 'Federal debt', compared: 'Change over the financial year in gross debt as % of GDP (percentage points)' };
    return { event: 'government debt rose as a share of the economy', noun: 'changes in government debt as a share of the economy', short: 'debt rose', title: 'Government debt', compared: 'Change over the year in debt as % of GDP (percentage points)' };
  }
  if (measure === 'spending') {
    if (coverage === 'federal') return { event: 'federal spending rose as a share of the economy', noun: 'changes in federal spending as a share of the economy', short: 'spending rose', title: 'Federal spending', compared: 'Change over the financial year in payments as % of GDP (percentage points)' };
    return { event: 'government spending rose as a share of the economy', noun: 'changes in government spending as a share of the economy', short: 'spending rose', title: 'Government spending', compared: 'Change over the year in spending as % of GDP (percentage points)' };
  }
  if (measure === 'inflation') return { event: 'inflation was higher', noun: 'inflation', short: 'inflation was higher', title: 'Inflation', compared: 'Consumer prices, 12-month change (%)' };
  return { event: 'the money supply grew faster', noun: 'money supply growth', short: 'money grew faster', title: 'Money supply', compared: 'Money supply, 12-month growth (%)' };
}

/** "in the year after", placed before the measure's event. */
export function delayBefore(d, yearly = false) {
  if (d === 0) return yearly ? 'in the same year as' : 'at the same time as';
  if (d === 12) return 'in the year after';
  if (d === 24) return 'two years after';
  return `${d} months after`;
}
/** "a year earlier", placed after the measure's noun. */
export function delayAfterNoun(d, yearly = false) {
  if (d === 0) return yearly ? ' in the same year' : ' at the same time';
  if (d === 12) return ' a year earlier';
  if (d === 24) return ' two years earlier';
  return ` ${d} months earlier`;
}
export const delayShort = (d, yearly = false) => {
  if (!yearly) return d === 0 ? 'Same time' : `${d} months`;
  return d === 0 ? 'Same year' : d === 12 ? '1 year' : `${d / 12} years`;
};
/** Always shown beside the result. */
export const delayStatement = (d, yearly = false) => {
  if (yearly) {
    return d === 0
      ? 'Delay: none. House price growth is compared with the measure in the same year.'
      : `Delay: ${delayShort(d, true)}. House price growth is compared with the measure ${d === 12 ? 'a year' : delayShort(d, true)} earlier.`;
  }
  return d === 0
    ? 'Delay: none. House price growth is compared with the measure in the same quarter.'
    : `Delay: ${d} months. House price growth is compared with the measure ${d} months earlier.`;
};
/** The span of a result, in the measure's own years: "1999-00 to 2025-26", "2000 to 2024" or "2000 to 2026". */
export function spanText(res) {
  if (!res.first) return '';
  if (!res.yearly) return `${yr(res.first)} to ${yr(res.last)}`;
  const m = { yearly: true, yearKind: res.yearKind };
  return `${pointLabel(res.first, m)} to ${pointLabel(res.last, m)}`;
}

/** "Since 2000" / "From 1991 to 2019", from the years actually used. */
export function periodPhrase(res) {
  const p = PERIODS[res.period] || {};
  if (!res.first) return p.label || '';
  const fy = res.yearly && res.yearKind === 'fy';
  const a = fy ? pointLabel(res.first, res) : yr(res.first);
  const b = fy ? pointLabel(res.last, res) : yr(res.last);
  if (p.to) return `From ${a} to ${b}`;
  return `Since ${a}`;
}

/** Plain-words direction for tables: "Slower after rates rose". */
export function directionShort(res, measure, opts = {}) {
  if (!res.enough || res.r == null) return '';
  if (!res.direction) return 'No clear pattern';
  const w = words(measure, opts);
  return `${res.direction === 'same' ? 'Faster' : 'Slower'} ${res.delay === 0 ? (res.yearly ? 'in the same year as' : 'when') : 'after'} ${w.short}`;
}

/**
 * The finding: one sentence, generated from the result and only as strong as the numbers.
 * Never says "cause". Present perfect for periods that run to the latest figures.
 */
export function finding(data, res, opts = {}) {
  const name = sentenceName(data.housing, res.code);
  const w = words(res.measure, { code: res.code, rate: opts.rate, coverage: res.coverage ?? undefined });
  const unit = res.unit || 'quarters';
  const min = res.min || MIN_QUARTERS;
  if (!res.available) return { kind: 'nodata', text: `${MEASURES[res.measure].label}, ${nameOf(data.housing, res.code)}: Data unavailable. ${res.reason || ''}`.trim() };
  if (!res.n) return { kind: 'nodata', text: `${MEASURES[res.measure].label}, ${nameOf(data.housing, res.code)}: Data unavailable. There are no ${unit} with both figures for these choices.` };
  if (!res.enough) return { kind: 'little', text: `Too little data for a reliable answer: only ${res.n} ${unit} can be compared for ${name} with these choices, and at least ${min} are needed.` };
  if (res.flat) return { kind: 'flat', text: `${w.title} for ${name} barely changed in this period, so there is no pattern to measure.` };
  const past = Boolean(PERIODS[res.period]?.to);
  const P = periodPhrase(res);
  const D = delayBefore(res.delay, res.yearly);
  const fs = res.direction === 'opposite' ? 'slower' : 'faster';
  let verb;
  switch (res.strength) {
    case 'strong':
      verb = `${past ? 'was' : 'has'} usually ${past ? '' : 'been '}${fs} ${D} ${w.event}`;
      break;
    case 'moderate':
      verb = `${past ? 'tended' : 'has tended'} to be ${fs} ${D} ${w.event}, though often it ${past ? 'was' : 'has'} not`;
      break;
    case 'weak':
      verb = `${past ? 'was' : 'has been'} only slightly ${fs}, on average, ${D} ${w.event}`;
      break;
    default:
      verb = `${past ? 'did not move' : 'has not moved'} in step with ${w.noun}${delayAfterNoun(res.delay, res.yearly)}`;
  }
  return { kind: res.strength, text: `${P}, house price growth in ${name} ${verb.replace(/\s+/g, ' ')}.` };
}

/** "Moderate link (correlation −0.45), from 98 quarters, 2000 to 2026." */
export const YEARLY_CAUTION = 'With yearly figures, one unusual year can change this result.';
export function resultLine(res) {
  if (!res.available || !res.n) return 'Data unavailable.';
  const unit = res.unit || 'quarters';
  const tail = res.yearly ? ` ${YEARLY_CAUTION}` : '';
  if (!res.enough) return `Too little data for a reliable answer: ${res.n} ${unit} (at least ${res.min || MIN_QUARTERS} needed).${tail}`;
  if (res.flat) return 'No clear link: one of the two lines barely changed.';
  const s = STRENGTHS.find((x) => x.key === res.strength);
  return `${s.key === 'none' ? 'No clear link' : `${s.label} link`} (correlation ${fmtR(res.r)}), from ${res.n} ${unit}, ${spanText(res)}.${tail}`;
}

// ---------- rate periods (Australia) ----------
export const RATE_PERIOD_RULE = 'A period is a run of cash rate moves in the same direction. A move the other way, or 12 months or more without a move, starts a new period. The latest period counts as still under way until 12 months pass without a move or the rate moves the other way. House prices during a period: from the quarter before its first move to the quarter of its last move. Following 12 months: from the quarter of its last move to four quarters later.';

const monthsApart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) - (b.slice(8) < a.slice(8) ? 1 : 0);
const qOf = (date) => `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`;

/** Group cash rate decisions into periods by the written rule. today: 'YYYY-MM-DD'. */
export function ratePeriods(decisions, today) {
  const moves = decisions.filter((d) => d.change);
  const out = [];
  for (const d of moves) {
    const dir = d.change > 0 ? 'up' : 'down';
    const cur = out.at(-1);
    if (cur && cur.dir === dir && monthsApart(cur.last.date, d.date) < 12) {
      cur.last = d;
      cur.moves++;
    } else out.push({ dir, first: d, last: d, moves: 1, before: Math.round((d.rate - d.change) * 1000) / 1000 });
  }
  return out.map((p, i) => ({
    dir: p.dir,
    start: p.first.date,
    end: p.last.date,
    moves: p.moves,
    from: p.before,
    to: p.last.rate,
    change: Math.round((p.last.rate - p.before) * 1000) / 1000,
    underWay: i === out.length - 1 && monthsApart(p.last.date, today) < 12,
  }));
}

/** House price changes for each period. index: { quarter: value }. */
export function ratePeriodRows(decisions, index, today) {
  const latest = Object.keys(index).sort().at(-1);
  return ratePeriods(decisions, today).map((p) => {
    const q0 = addQuarters(qOf(p.start), -1);
    const q1raw = qOf(p.end);
    const q1 = p.underWay && q1raw < latest ? latest : q1raw <= latest ? q1raw : latest;
    const g = (a, b) => (index[a] != null && index[b] != null && b > a ? (index[b] / index[a] - 1) * 100 : null);
    const q2 = addQuarters(q1raw, 4);
    return {
      ...p,
      during: g(q0, q1),
      duringTo: q1,
      soFar: p.underWay,
      following: p.underWay || q2 > latest ? null : g(q1raw, q2),
      followingNote: p.underWay ? 'still under way' : q2 > latest ? `not yet available (needs the ${quarterLabel(q2)})` : null,
    };
  });
}

/** "down 13.25 percentage points" — a move from 4% to 5% is up 1 percentage point, never 1%. */
export function pointsText(change) {
  const a = Math.round(Math.abs(change) * 100) / 100;
  if (a === 0) return 'unchanged';
  const n = String(a);
  return `${change > 0 ? 'up' : 'down'} ${n} percentage point${a === 1 ? '' : 's'}`;
}

// ---------- compare countries ----------
/**
 * One row per country for the chosen measure, all with the same period, delay and end quarter:
 * the earliest latest quarter among the countries with figures. Australia always first.
 * Never a group average: groups expand to their members.
 * Yearly measures end in the same IMF year: end is that year's December quarter, and each row's own
 * end is the quarter its reporting year ends in (the March quarter after it for India, for example).
 */
export function compareRows(data, selected, optsIn = {}) {
  // Debt and spending: the same IMF database for every country, Australia included.
  const yearly = isYearly(optsIn.measure);
  const opts = yearly ? { ...optsIn, source: 'imf' } : optsIn;
  const common = (k, code) => (yearly ? calKey(yr(k) - reportingYear(data, code).shift) : k);
  const own = (k, code) => (yearly ? imfKey(yr(k), reportingYear(data, code)) : k);
  const codes = expandSelection(data.housing, selected);
  const ends = [];
  const pre = codes.map((code) => {
    const { m, y, pairs } = makePairs(data, code, opts);
    if (m.available && pairs.length) ends.push(common(pairs.at(-1).yp, code));
    return { code, m, y };
  });
  const end = ends.length ? ends.sort()[0] : null;
  const rows = pre.map(({ code, m, y }) => {
    const name = code === 'XM' ? 'Euro area' : nameOf(data.housing, code);
    if (!m.available) return { code, name, isAustralia: code === 'AU', available: false, reason: m.reason };
    const rowEnd = end && own(end, code);
    const res = analyse(data, code, { ...opts, end: rowEnd });
    const lastX = lastKey(m.x);
    return {
      code,
      name,
      isAustralia: code === 'AU',
      available: true,
      res,
      m,
      y,
      end: rowEnd,
      euro: isEuro(data, code) && ['rates', 'money'].includes(opts.measure ?? DEFAULT_MEASURE),
      latest: {
        house: y && rowEnd ? { q: rowEnd, v: y[rowEnd] ?? null } : null,
        x: { q: lastX, v: m.x[lastX] },
        level: m.level ? { q: lastKey(m.level), v: m.level[lastKey(m.level)] } : null,
      },
    };
  });
  return { end, rows, yearly };
}

// ---------- address settings ----------
export { LINK_KEYS } from './url.js';

export function parseLinkState(search, data) {
  const q = new URLSearchParams(search);
  const measure = Object.hasOwn(MEASURES, q.get('lm')) ? q.get('lm') : DEFAULT_MEASURE;
  const period = Object.hasOwn(PERIODS, q.get('lp')) ? q.get('lp') : DEFAULT_PERIOD;
  const d = Number(q.get('ld'));
  const delay = q.has('ld') && delaysFor(measure).includes(d) ? d : DEFAULT_DELAY;
  const rate = Object.hasOwn(RATE_KINDS, q.get('lr')) ? q.get('lr') : DEFAULT_RATE;
  // Inflation always uses house prices before inflation, whatever the address says.
  const basis = effectiveBasis(measure, Object.hasOwn(BASES, q.get('lb')) ? q.get('lb') : DEFAULT_BASIS);
  const wanted = (q.get('lc') || 'AU').toUpperCase();
  const { country, notice } = data.housing?.countries?.[wanted]
    ? resolveCountry(data, measure, wanted, { rate })
    : { country: 'AU', notice: null };
  const valid = (c) => c !== 'AU' && (data.housing.groups?.[c] || data.housing.countries?.[c]);
  let selected = DEFAULT_SELECTED;
  if (q.has('lx')) selected = q.get('lx').split(',').map((s) => s.trim().toUpperCase()).filter((c, i, a) => c && valid(c) && a.indexOf(c) === i).slice(0, MAX_SELECTED);
  return { measure, country, period, delay, basis, rate, selected, notice };
}

/** Only settings that differ from the defaults. */
export function serializeLinkState(s) {
  const q = new URLSearchParams();
  if (s.measure !== DEFAULT_MEASURE) q.set('lm', s.measure);
  if (s.country !== 'AU') q.set('lc', s.country);
  if (s.period !== DEFAULT_PERIOD) q.set('lp', s.period);
  if (effectiveBasis(s.measure, s.basis) !== DEFAULT_BASIS) q.set('lb', s.basis);
  if (s.delay !== DEFAULT_DELAY) q.set('ld', String(s.delay));
  if (s.rate !== DEFAULT_RATE) q.set('lr', s.rate);
  if (s.selected.join(',') !== DEFAULT_SELECTED.join(',')) q.set('lx', s.selected.join(','));
  return q.toString();
}

// ---------- page text ----------
const MONEY_EXPLAINER = { AU: 'au-broad', US: 'us-m2', XM: 'ea-m3', GB: 'gb-m4ex', JP: 'jp-m3', CA: 'ca-m2pp' };
/** The explainer always shown beside the measure. */
export function explainerKey(data, measure, code, rate = DEFAULT_RATE) {
  if (measure === 'rates') return code === 'AU' ? (rate === 'homeLoan' ? 'hl-homeloan' : 'hl-cash') : 'hl-policy';
  if (measure === 'inflation') return 'mp-inflation';
  if (measure === 'debt') return code === 'AU' ? 'gross-debt' : 'hl-govdebt';
  if (measure === 'spending') return 'hl-spending';
  return MONEY_EXPLAINER[code] || (isEuro(data, code) ? 'ea-m3' : 'au-broad');
}
export const QUESTION_KEYS = (measure) => [`hl-${measure}-why`, `hl-${measure}-whynot`, `hl-${measure}-reverse`];

const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
/** What is compared, as text: "+0.75 percentage points" for rates, "+3.2%" otherwise. */
const PP_DECIMALS = { rates: 2, debt: 1, spending: 1 };
export const inPoints = (measure) => Object.hasOwn(PP_DECIMALS, measure);
export function comparedText(measure, v) {
  if (v == null) return '–';
  if (inPoints(measure)) {
    const dp = PP_DECIMALS[measure];
    const a = Math.abs(v).toFixed(dp);
    return Number(a) === 0 ? 'no change' : `${sign(v)}${a} percentage point${Number(a) === 1 ? '' : 's'}`;
  }
  const a = Math.abs(v).toFixed(1);
  return `${a === '0.0' ? '' : sign(v)}${a}%`;
}
/** Short form for chart axes and tables: "+0.75" or "+3.2%". */
export function comparedShort(measure, v) {
  if (v == null) return '–';
  if (inPoints(measure)) return `${sign(v)}${Math.abs(v).toFixed(PP_DECIMALS[measure])}`;
  return `${sign(v)}${Math.abs(v).toFixed(1)}%`;
}
/** Shown beside every debt and spending chart. */
export const SHARE_OF_GDP = 'A share of the economy can rise simply because the economy shrinks, even when debt or spending does not grow.';
/** Beside the comparison: which countries' figures are not for all levels, or not for calendar years, in the period shown. */
export function coverageNote(data, rows, { period = DEFAULT_PERIOD, end = null } = {}) {
  const from = PERIODS[period]?.from ?? null;
  const ok = rows.filter((r) => r.available && r.m?.yearly);
  const list = (rs, f = () => '') => rs.map((r) => `${r.name}${f(r)}`).join(', ');
  const always = ok.filter((r) => coverageFrom(r.m, from) === 'central');
  const early = ok.filter((r) => coverageFrom(r.m, from) === 'mixed');
  const switched = ok.filter((r) => r.m.breaks.some((b) => (!from || b >= from) && (!r.end || b <= r.end)) && !early.includes(r));
  const years = ok.filter((r) => r.m.endQ !== 4);
  const out = [always.length || early.length
    ? 'These IMF figures cover all levels of government (national, state and local) except where listed here.'
    : 'These IMF figures cover all levels of government (national, state and local) for every country shown, including Australia.'];
  if (always.length) out.push(`Central government only: ${list(always)}.`);
  if (early.length) out.push(`Central government only in earlier years: ${list(early, (r) => ` to ${pointLabel(r.m.centralTo, r.m)}`)}. No change is calculated for the year their figures switch to all levels, because the jump is in what is counted.`);
  if (switched.length) out.push(`One year is left out where the IMF's file marks a change in what is counted: ${list(switched, (r) => ` (${pointLabel(r.m.breaks[0], r.m)})`)}.`);
  if (years.length) out.push(`Years that are not calendar years: ${list(years, (r) => ` (${r.m.months})`)}. House prices are matched to the quarter each of those years ends in.`);
  out.push('The Australian chart above is federal only, so it shows lower figures: states, territories and councils also borrow and spend.');
  return out.join(' ');
}
/** A note under the measure chart. from: the first quarter of the period shown. */
export function measureNote(measure, m, from = null) {
  if (measure === 'rates') {
    return 'The chart shows how much the rate changed over 12 months, in percentage points, not the rate itself. A move from 4% to 5% is up 1 percentage point.'
      + (m?.breaks?.length ? ' No change is calculated across a switch to a different rate, so those quarters are left blank.' : '');
  }
  if (measure === 'inflation') return `House prices are shown before inflation here. ${INFLATION_BASIS_REASON}`;
  if (measure === 'debt' || measure === 'spending') {
    const federal = m?.coverage === 'federal';
    const what = measure === 'debt' ? (federal ? 'federal gross debt' : 'government debt') : (federal ? 'federal payments' : 'government spending');
    const inView = (m?.breaks ?? []).filter((b) => !from || b >= from);
    return `${coverageLabel(m, from)}. The chart shows how much ${what} changed over each ${federal ? 'financial year' : 'year'} as a share of the economy (GDP), in percentage points, not the total. ${SHARE_OF_GDP}`
      + (inView.length ? ` The IMF's file marks a change in which levels of government are counted in ${pointLabel(inView[0], m)}, so no change is calculated for that year.` : '')
      + (m?.months ? ` Each year here runs from ${m.months.replace(' to ', ' to the following ')}.` : '')
      + (federal ? ' Budget estimates are shown dashed and are never used in the result.' : '');
  }
  return 'Banks create money when they make home loans, so the influence can run both ways: more money can push house prices up, and higher house prices mean bigger loans and so more money.';
}

/** The comparison finding: counts only, no ranking and no "winner". Countries are those shown with figures. */
export function compareFinding(rows, measure, delay) {
  const ok = rows.filter((r) => r.available);
  if (!ok.length) return { text: `${MEASURES[measure].label}: Data unavailable for the countries chosen.`, detail: '' };
  const labelled = ok.filter((r) => r.res.enough && !r.res.flat);
  const n = (f) => labelled.filter(f).length;
  const slower = n((r) => r.res.direction === 'opposite');
  const faster = n((r) => r.res.direction === 'same');
  const none = n((r) => !r.res.direction);
  const little = ok.length - labelled.length;
  const w = words(measure, { code: 'XX' });
  const when = delay === 0 ? (isYearly(measure) ? 'in the same year as' : 'when') : 'after';
  const all = ok.length;
  const of = `of ${all} ${all === 1 ? 'country' : 'countries'}`;
  const detail = [];
  let text;
  if (slower || faster) {
    const bits = [slower && `slower ${when} ${w.short} in ${slower}`, faster && (slower ? `faster in ${faster}` : `faster ${when} ${w.short} in ${faster}`)].filter(Boolean);
    text = `House price growth tended to be ${bits.join(' and ')} ${of}`;
    if (none) detail.push(`${none} showed no clear pattern.`);
  } else if (none) text = `House price growth showed no clear pattern ${when} ${w.short} in ${none} ${of}`;
  else text = all === 1 ? 'The country shown does not have enough data for a reliable answer' : `None of the ${all} countries has enough data for a reliable answer`;
  if (little && labelled.length) detail.push(`${little} had too little data for a reliable answer.`);
  return { text, detail: detail.join(' ') };
}

// ---------- all five at a glance ----------
export const GLANCE_CHANCE = 'With this many comparisons, some will look linked by chance.';
const glanceKeys = (m, endQ) => Object.keys(m).filter((k) => k.endsWith(`-Q${endQ}`));

/**
 * Every measure calculated the same way: yearly figures, the same years, house prices a year
 * later, before inflation. Australia uses financial years to June (federal debt and spending are
 * financial-year figures), other countries the IMF's years: calendar years, with a few exceptions. Quarterly measures are taken at the
 * quarter each year ends, so each is the change over that year. Fixed order; never sorted.
 */
export function glance(data, code, { period = DEFAULT_PERIOD } = {}) {
  const endQ = code === 'AU' ? 2 : reportingYear(data, code).endQ;
  const fy = endQ !== 4;
  const y = houseGrowth(data, code, 'nominal');
  const p = PERIODS[period] || {};
  const inPeriod = (xp, yp) => (!p.from || xp >= p.from) && (!p.to || yp <= p.to);
  const rows = MEASURE_ORDER.map((measure) => {
    const m = measureSeries(data, code, measure, { rate: DEFAULT_RATE });
    if (!m.available) return { measure, available: false, reason: m.reason };
    const x = {};
    for (const k of glanceKeys(m.x, endQ)) x[k] = m.x[k];
    return { measure, available: true, x, coverage: m.coverage ?? null, m };
  });
  const ok = rows.filter((r) => r.available);
  // Years every available measure shares (measure in year t, house prices in t + 1).
  let years = ok.length ? glanceKeys(ok[0].x, endQ) : [];
  years = years.filter((k) => inPeriod(k, addQuarters(k, 4)) && y[addQuarters(k, 4)] != null && ok.every((r) => r.x[k] != null)).sort();
  for (const r of ok) {
    r.pairs = years.map((k) => ({ xp: k, yp: addQuarters(k, 4), x: r.x[k], y: y[addQuarters(k, 4)] }));
    Object.assign(r, score(r.pairs, 'x', 'y', MIN_YEARS), { yearly: true, delay: 12, yearKind: fy ? 'fy' : 'cal' });
  }
  const m = { yearly: true, yearKind: fy ? 'fy' : 'cal' };
  return {
    code,
    rows,
    years,
    n: years.length,
    enough: years.length >= MIN_YEARS,
    span: years.length ? `${pointLabel(years[0], m)} to ${pointLabel(years.at(-1), m)}` : '',
    houseSpan: years.length ? `${pointLabel(addQuarters(years[0], 4), m)} to ${pointLabel(addQuarters(years.at(-1), 4), m)}` : '',
    yearKind: m.yearKind,
    endQ,
  };
}

/** The sentence above the overview. */
export function glanceIntro(data, g) {
  const name = sentenceName(data.housing, g.code);
  if (!g.n) return `All five at a glance, ${nameOf(data.housing, g.code)}: Data unavailable. There are no years with figures for every measure in this period.`;
  const years = g.yearKind === 'fy' ? `financial years to ${QUARTER_MONTH[g.endQ]}` : 'calendar years';
  const base = `Every row uses the same ${g.n} ${years} (measure ${g.span}, house prices a year later, ${g.houseSpan}), house prices before inflation. These results can differ from the quarterly results above.`;
  if (!g.enough) return `Too little data for a reliable answer: the measures share only ${g.n} years for ${name} in this period, and at least ${MIN_YEARS} are needed. The small charts show the figures without a label. ${base}`;
  return base;
}

/** One row's words: "Weak link (−0.31): slower after rates rose." */
export function glanceText(r, g, code) {
  if (!r.available) return `Data unavailable. ${r.reason || ''}`.trim();
  if (!g.enough) return 'No label: too few shared years.';
  if (r.flat) return 'No clear link: one of the two lines barely changed.';
  const dir = directionShort({ ...r, enough: true }, r.measure, { code, coverage: r.coverage ?? undefined });
  return `${r.strength === 'none' ? 'No clear link' : `${r.label} link`} (${fmtR(r.r)})${dir && r.strength !== 'none' ? `: ${dir.toLowerCase()}` : ''}.`;
}
