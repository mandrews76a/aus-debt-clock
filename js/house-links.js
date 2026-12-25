// "What moves with house prices?": pure calculations and wording, no page code.
//
// House prices are always compared as 12-month growth. Each measure is compared as a change too:
//   interest rates  - change over 12 months, in percentage points (quarterly averages)
//   inflation       - the 12-month rate of consumer price growth
//   money supply    - 12-month growth of the main broad measure
// Never raw levels: levels that drift one way for decades would look linked almost regardless.
// A delay of d months compares the measure in quarter t with house price growth in quarter t + d/3.
import { MIN_QUARTERS, STRENGTHS, addQuarters, inPandemic, score, lagPairs, fmtR, pandemicResult } from './link.js';
import { sentenceName, nameOf, expandSelection, quarterLabel } from './housing.js';

export { MIN_QUARTERS, fmtR };

export const MEASURES = {
  rates: { label: 'Interest rates', noun: 'interest rate', freq: 'q' },
  inflation: { label: 'Inflation', noun: 'inflation', freq: 'q' },
  money: { label: 'Money supply', noun: 'money supply', freq: 'q' },
};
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
export const DEFAULT_DELAY = 12;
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

export function houseGrowth(data, code, basis) {
  return growth12(toMap(data.housing?.countries?.[code]?.[basis]));
}

const euroFrom = (data, code) => (data.links?.euroJoin?.[code] ? `${data.links.euroJoin[code]}-Q1` : null);
export const isEuro = (data, code) => code === 'XM' || Boolean(data.links?.euroJoin?.[code]);

/**
 * The measure for one country: x (what is compared), level (shown alongside, for rates),
 * and wording. available: false comes with a reason.
 */
export function measureSeries(data, code, measure, { rate = DEFAULT_RATE } = {}) {
  const L = data.links;
  const name = nameOf(data.housing, code);
  if (!data.housing?.countries?.[code]) return { available: false, reason: `The BIS publishes no house price series for ${name}.` };
  if (measure === 'rates') {
    if (code === 'AU') {
      const s = L?.australia?.[rate === 'homeLoan' ? 'homeLoan' : 'cash'];
      if (!s) return { available: false, reason: 'Data unavailable.' };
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
  const from = keys[0];
  const to = [lastKey(m.x), lastKey(y)].sort().at(-1);
  const axis = [];
  for (let q = from; q <= to; q = addQuarters(q, 1)) axis.push(q);
  const p = typeof period === 'string' ? PERIODS[period] : period;
  const keep = (xp, yp) => (!p.from || xp >= p.from)
    && (!p.to || yp <= p.to)
    && (!end || yp <= end)
    && (!excludePandemic || (!inPandemic(xp) && !inPandemic(yp)));
  const pairs = lagPairs(axis, axis.map((q) => m.x[q]), axis.map((q) => y[q]), delay / 3, keep);
  return { m, y, pairs };
}

/** The full result for one country and one set of choices. */
export function analyse(data, code, opts = {}) {
  const { m, pairs } = makePairs(data, code, opts);
  const measure = opts.measure ?? DEFAULT_MEASURE;
  return {
    code,
    measure,
    available: m.available,
    reason: m.reason ?? null,
    pairs,
    ...score(pairs, 'x', 'y', MIN_QUARTERS),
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
  return DELAYS.map((d) => analyse(data, code, { ...opts, delay: d }));
}

/** How the result changes without 2020 to 2023. Null when the period has no such quarters. */
export function pandemicCheck(data, code, opts = {}) {
  const full = analyse(data, code, opts);
  if (!full.pairs.some((p) => inPandemic(p.xp) || inPandemic(p.yp))) return null;
  const without = analyse(data, code, { ...opts, excludePandemic: true });
  return { full, without, sentence: pandemicResult(full, without, 'quarters') };
}

/** If the measure has no figures for the country, switch to Australia and say why. */
export function resolveCountry(data, measure, country, opts = {}) {
  if (hasMeasure(data, country, measure, opts)) return { country, notice: null };
  const m = measureSeries(data, country, measure, opts);
  return {
    country: 'AU',
    notice: `${nameOf(data.housing, country)} has no ${MEASURES[measure].noun} figures on this site, so Australia is shown instead. ${m.reason && !m.reason.startsWith('There are no') ? m.reason : ''}`.trim(),
  };
}

// ---------- wording ----------
const yr = (q) => Number(q.slice(0, 4));

/** What the measure is called in sentences, for this country and choice. */
export function words(measure, { code = 'AU', rate = DEFAULT_RATE } = {}) {
  if (measure === 'rates') {
    if (code === 'AU' && rate === 'homeLoan') return { event: 'advertised home loan rates rose', noun: 'changes in advertised home loan rates', short: 'rates rose', title: 'Advertised home loan rate', compared: 'Change over 12 months (percentage points)' };
    if (code === 'AU') return { event: 'the cash rate rose', noun: 'changes in the cash rate', short: 'rates rose', title: 'Cash rate', compared: 'Change over 12 months (percentage points)' };
    return { event: 'the central bank rate rose', noun: 'changes in the central bank rate', short: 'rates rose', title: 'Central bank rate', compared: 'Change over 12 months (percentage points)' };
  }
  if (measure === 'inflation') return { event: 'inflation was higher', noun: 'inflation', short: 'inflation was higher', title: 'Inflation', compared: 'Consumer prices, 12-month change (%)' };
  return { event: 'the money supply grew faster', noun: 'money supply growth', short: 'money grew faster', title: 'Money supply', compared: 'Money supply, 12-month growth (%)' };
}

/** "in the year after", placed before the measure's event. */
export function delayBefore(d) {
  if (d === 0) return 'at the same time as';
  if (d === 12) return 'in the year after';
  if (d === 24) return 'two years after';
  return `${d} months after`;
}
/** "a year earlier", placed after the measure's noun. */
export function delayAfterNoun(d) {
  if (d === 0) return ' at the same time';
  if (d === 12) return ' a year earlier';
  if (d === 24) return ' two years earlier';
  return ` ${d} months earlier`;
}
export const delayShort = (d) => (d === 0 ? 'Same time' : `${d} months`);
/** Always shown beside the result. */
export const delayStatement = (d) => (d === 0
  ? 'Delay: none. House price growth is compared with the measure in the same quarter.'
  : `Delay: ${d} months. House price growth is compared with the measure ${d} months earlier.`);

/** "Since 2000" / "From 1991 to 2019", from the years actually used. */
export function periodPhrase(res) {
  const p = PERIODS[res.period] || {};
  if (!res.first) return p.label || '';
  const a = yr(res.first);
  const b = yr(res.last);
  if (p.to) return `From ${a} to ${b}`;
  return `Since ${a}`;
}

/** Plain-words direction for tables: "Slower after rates rose". */
export function directionShort(res, measure, opts = {}) {
  if (!res.enough || res.r == null) return '';
  if (!res.direction) return 'No clear pattern';
  const w = words(measure, opts);
  return `${res.direction === 'same' ? 'Faster' : 'Slower'} ${res.delay === 0 ? 'when' : 'after'} ${w.short}`;
}

/**
 * The finding: one sentence, generated from the result and only as strong as the numbers.
 * Never says "cause". Present perfect for periods that run to the latest figures.
 */
export function finding(data, res, opts = {}) {
  const name = sentenceName(data.housing, res.code);
  const w = words(res.measure, { code: res.code, rate: opts.rate });
  if (!res.available) return { kind: 'nodata', text: `${MEASURES[res.measure].label}, ${nameOf(data.housing, res.code)}: Data unavailable. ${res.reason || ''}`.trim() };
  if (!res.n) return { kind: 'nodata', text: `${MEASURES[res.measure].label}, ${nameOf(data.housing, res.code)}: Data unavailable. There are no quarters with both figures for these choices.` };
  if (!res.enough) return { kind: 'little', text: `Too little data for a reliable answer: only ${res.n} quarters can be compared for ${name} with these choices, and at least ${MIN_QUARTERS} are needed.` };
  if (res.flat) return { kind: 'flat', text: `${w.title} for ${name} barely changed in this period, so there is no pattern to measure.` };
  const past = Boolean(PERIODS[res.period]?.to);
  const P = periodPhrase(res);
  const D = delayBefore(res.delay);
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
      verb = `${past ? 'did not move' : 'has not moved'} in step with ${w.noun}${delayAfterNoun(res.delay)}`;
  }
  return { kind: res.strength, text: `${P}, house price growth in ${name} ${verb.replace(/\s+/g, ' ')}.` };
}

/** "Moderate link (correlation −0.45), from 98 quarters, 2000 to 2026." */
export function resultLine(res) {
  if (!res.available || !res.n) return 'Data unavailable.';
  if (!res.enough) return `Too little data for a reliable answer: ${res.n} quarters (at least ${MIN_QUARTERS} needed).`;
  if (res.flat) return 'No clear link: one of the two lines barely changed.';
  const s = STRENGTHS.find((x) => x.key === res.strength);
  return `${s.key === 'none' ? 'No clear link' : `${s.label} link`} (correlation ${fmtR(res.r)}), from ${res.n} quarters, ${yr(res.first)} to ${yr(res.last)}.`;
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
 */
export function compareRows(data, selected, opts = {}) {
  const codes = expandSelection(data.housing, selected);
  const ends = [];
  const pre = codes.map((code) => {
    const { m, y, pairs } = makePairs(data, code, opts);
    if (m.available && pairs.length) ends.push(pairs.at(-1).yp);
    return { code, m, y };
  });
  const end = ends.length ? ends.sort()[0] : null;
  const rows = pre.map(({ code, m, y }) => {
    const name = code === 'XM' ? 'Euro area' : nameOf(data.housing, code);
    if (!m.available) return { code, name, isAustralia: code === 'AU', available: false, reason: m.reason };
    const res = analyse(data, code, { ...opts, end });
    const lastX = lastKey(m.x);
    return {
      code,
      name,
      isAustralia: code === 'AU',
      available: true,
      res,
      euro: isEuro(data, code) && opts.measure !== 'inflation',
      latest: {
        house: y && end ? { q: end, v: y[end] ?? null } : null,
        x: { q: lastX, v: m.x[lastX] },
        level: m.level ? { q: lastKey(m.level), v: m.level[lastKey(m.level)] } : null,
      },
    };
  });
  return { end, rows };
}

// ---------- address settings ----------
export { LINK_KEYS } from './url.js';

export function parseLinkState(search, data) {
  const q = new URLSearchParams(search);
  const measure = Object.hasOwn(MEASURES, q.get('lm')) ? q.get('lm') : DEFAULT_MEASURE;
  const period = Object.hasOwn(PERIODS, q.get('lp')) ? q.get('lp') : DEFAULT_PERIOD;
  const d = Number(q.get('ld'));
  const delay = q.has('ld') && DELAYS.includes(d) ? d : DEFAULT_DELAY;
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
  return MONEY_EXPLAINER[code] || (isEuro(data, code) ? 'ea-m3' : 'au-broad');
}
export const QUESTION_KEYS = (measure) => [`hl-${measure}-why`, `hl-${measure}-whynot`, `hl-${measure}-reverse`];

const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
/** What is compared, as text: "+0.75 percentage points" for rates, "+3.2%" otherwise. */
export function comparedText(measure, v) {
  if (v == null) return '–';
  if (measure === 'rates') {
    const a = Math.abs(v).toFixed(2);
    return a === '0.00' ? 'no change' : `${sign(v)}${a} percentage point${a === '1.00' ? '' : 's'}`;
  }
  const a = Math.abs(v).toFixed(1);
  return `${a === '0.0' ? '' : sign(v)}${a}%`;
}
/** Short form for chart axes and tables: "+0.75" or "+3.2%". */
export function comparedShort(measure, v) {
  if (v == null) return '–';
  if (measure === 'rates') return `${sign(v)}${Math.abs(v).toFixed(2)}`;
  return `${sign(v)}${Math.abs(v).toFixed(1)}%`;
}
/** A note under the measure chart. */
export function measureNote(measure, m) {
  if (measure === 'rates') {
    return 'The chart shows how much the rate changed over 12 months, in percentage points, not the rate itself. A move from 4% to 5% is up 1 percentage point.'
      + (m?.breaks?.length ? ' No change is calculated across a switch to a different rate, so those quarters are left blank.' : '');
  }
  if (measure === 'inflation') return `House prices are shown before inflation here. ${INFLATION_BASIS_REASON}`;
  return 'Banks create money when they make home loans, so the influence can run both ways: more money can push house prices up, and higher house prices mean bigger loans and so more money.';
}

/** The comparison finding: counts only, no ranking and no "winner". */
export function compareFinding(rows, measure, delay) {
  const ok = rows.filter((r) => r.available);
  if (!ok.length) return `${MEASURES[measure].label}: Data unavailable for the countries chosen.`;
  const labelled = ok.filter((r) => r.res.enough && !r.res.flat);
  const n = (f) => labelled.filter(f).length;
  const slower = n((r) => r.res.direction === 'opposite');
  const faster = n((r) => r.res.direction === 'same');
  const none = n((r) => !r.res.direction);
  const little = ok.length - labelled.length;
  const w = words(measure, { code: 'XX' });
  const when = delay === 0 ? 'when' : 'after';
  const of = `Of the ${ok.length} ${ok.length === 1 ? 'country' : 'countries'} shown with figures`;
  const bits = [];
  if (slower) bits.push(`slower ${when} ${w.short} in ${slower}`);
  if (faster) bits.push(`faster ${when} ${w.short} in ${faster}`);
  const sentences = [];
  if (bits.length) sentences.push(`${of}, house price growth tended to be ${bits.join(' and ')}${none ? `, with no clear pattern in ${none}` : ''}.`);
  else if (none) sentences.push(`${of}, house price growth showed no clear pattern ${when} ${w.short} in ${none}.`);
  else sentences.push(`${of}, none had enough data for a reliable answer.`);
  if (little && labelled.length) sentences.push(`${little} had too little data for a reliable answer.`);
  return sentences.join(' ');
}
