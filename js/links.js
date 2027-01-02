// "What moves together?": pure calculations and wording for any two measures on the site. No page code.
//
// Every measure is compared as a change over 12 months, never as a level:
//   unemployment, interest rates          change in percentage points
//   debt, spending (yearly)               change over the year in % of GDP, in percentage points
//   output per hour, pay, house prices,
//   money, the economy                    12-month growth, %
//   inflation                             the 12-month rise in consumer prices, %
// The first measure is taken in quarter t and the second in quarter t + delay. The maths, labels and
// limits are js/link.js; the house price, rate, money, debt and spending series are the Housing page's
// own (js/house-links.js), so both tools give the same result for the same pair.
import { MIN_QUARTERS, MIN_YEARS, STRENGTHS, addQuarters, inPandemic, score, lagPairs, fmtR, pandemicResult } from './link.js';
import { toMap, growth12, change12, measureSeries, houseGrowth, yearKeyInPandemic, reportingYear, imfKey, pointLabel, DELAYS, DELAYS_YEARLY, PERIODS } from './house-links.js';
import { expandSelection, quarterLabel, nameOf, sentenceName, MAX_SELECTED } from './housing.js';

export { DELAYS, DELAYS_YEARLY, PERIODS, MIN_QUARTERS, MIN_YEARS, fmtR, pointLabel };

// up / same / opposite: how the measure reads at the start and at the end of a finding.
const rise = (x) => ({ up: `bigger rises in ${x}`, down: `smaller rises, or falls, in ${x}`, noun: `changes in ${x}` });
const grow = (x) => ({ up: `faster ${x}`, down: `slower ${x}`, noun: x });
export const MEASURES = {
  unemployment: { label: 'Unemployment', points: 1, ...rise('unemployment') },
  productivity: { label: 'Productivity', gdp: true, ...grow('growth in output per hour') },
  cash: { label: 'Cash rate', points: 2, ...rise('the cash rate') },
  homeLoan: { label: 'Home loan rate', points: 2, auOnly: true, ...rise('advertised home loan rates') },
  inflation: { label: 'Inflation', up: 'higher inflation', down: 'lower inflation', noun: 'inflation' },
  wages: { label: 'Wages', auOnly: true, ...grow('wage growth') },
  house: { label: 'House prices', ...grow('house price growth') },
  money: { label: 'Money supply', ...grow('money supply growth') },
  gdp: { label: 'Economic growth', gdp: true, ...grow('economic growth') },
  debt: { label: 'Government debt', points: 1, yearly: true, gdp: true, ...rise('government debt as a share of the economy') },
  spending: { label: 'Government spending', points: 1, yearly: true, gdp: true, ...rise('government spending as a share of the economy') },
};
export const ORDER = Object.keys(MEASURES);
export const DEFAULTS = { a: 'cash', b: 'unemployment', country: 'AU', period: 'since2000', delay: 12, control: null, selected: ['G7'] };
/** Pairs people often ask about, shown as buttons. */
export const POPULAR = [['cash', 'unemployment'], ['unemployment', 'wages'], ['productivity', 'wages'], ['cash', 'inflation'], ['wages', 'inflation'], ['cash', 'house']];

/** The words for a measure in one country: the cash rate is Australian, and productivity is counted differently. */
export function wordsFor(key, code = 'AU', source = null) {
  const m = MEASURES[key];
  const swap = (from, to) => ({ ...m, ...Object.fromEntries(['up', 'down', 'noun'].map((k) => [k, m[k].replace(from, to)])) });
  if (key === 'cash' && code !== 'AU') return { ...swap('the cash rate', 'the central bank rate'), label: 'Central bank rate' };
  if (key === 'productivity' && (code !== 'AU' || source === 'shared')) return swap('output per hour', 'output per worker');
  if ((key === 'debt' || key === 'spending') && code === 'AU' && source !== 'shared') return { ...swap('government', 'federal'), label: key === 'debt' ? 'Federal debt' : 'Federal spending' };
  return m;
}

/** Why two measures cannot be compared, or null. Both would share a figure, so they would move together by arithmetic. */
export function blocked(a, b) {
  if (a === b) return 'Choose two different measures.';
  if (!MEASURES[a]?.gdp || !MEASURES[b]?.gdp) return null;
  const pair = [a, b];
  if (pair.includes('productivity') && pair.includes('gdp')) return 'Productivity is the size of the economy divided by the hours worked, so the two would move together by arithmetic alone.';
  if (pair.includes('debt') && pair.includes('spending')) return 'Both are measured as a share of the economy, so a change in the size of the economy moves both by arithmetic alone.';
  const share = pair.includes('debt') ? 'Government debt' : 'Government spending';
  return `${share} is measured as a share of the economy, and ${pair.includes('gdp') ? 'economic growth is the change in that same economy' : 'productivity is calculated from the size of that same economy'}, so the two would be linked by arithmetic alone.`;
}
export const isYearlyPair = (a, b) => Boolean(MEASURES[a].yearly || MEASURES[b].yearly);
export const delaysFor = (a, b) => (isYearlyPair(a, b) ? DELAYS_YEARLY : DELAYS);
export const fitDelay = (a, b, d) => (delaysFor(a, b).includes(d) ? d : 12);

/** Drops the changes that would compare across a break in the series. */
const cutBreaks = (x, breaks = []) => Object.fromEntries(Object.entries(x).filter(([q]) => !breaks.some((b) => b <= q && b > addQuarters(q, -4))));

/**
 * One measure for one country: { available, x: { quarter: change }, yearly?, series, ... } or a reason.
 * source 'shared': the same international source for every country, Australia included.
 */
export function series(data, code, key, { source = null } = {}) {
  const E = data.economy;
  const own = code === 'AU' && source !== 'shared';
  const name = nameOf(data.housing, code);
  const none = (what) => ({ available: false, reason: `There are no ${what} figures for ${name} on this site.` });
  if (!data.housing?.countries?.[code]) return { available: false, reason: `This tool does not cover ${name}.` };
  if (MEASURES[key].auOnly && code !== 'AU') return { available: false, reason: `This site has ${MEASURES[key].label.toLowerCase()} figures for Australia only.` };
  switch (key) {
    case 'unemployment': {
      const s = own ? E?.australia?.unemployment : E?.measures?.unemployment?.countries?.[code];
      if (!s) return none('unemployment');
      return { available: true, x: change12(toMap(s), s.breaks), ended: s.ended, stale: s.stale, series: own ? s.series : 'OECD, Monthly unemployment rates' };
    }
    case 'productivity': {
      const s = own ? E?.australia?.productivity : E?.measures?.productivity?.countries?.[code];
      if (!s) return none('productivity');
      return { available: true, x: cutBreaks(growth12(toMap(s)), s.breaks), ended: s.ended, stale: s.stale, series: own ? `${s.series}: output per hour, outside farming` : 'OECD Productivity Database: GDP per person employed' };
    }
    case 'gdp': {
      const s = own ? E?.australia?.realGdp : E?.measures?.gdpGrowth?.countries?.[code];
      if (!s) return none('economic growth');
      return { available: true, x: own ? growth12(toMap(s)) : cutBreaks(toMap(s), s.breaks), ended: s.ended, stale: s.stale, series: own ? s.series : 'OECD, Quarterly real GDP growth' };
    }
    case 'wages': {
      const s = E?.australia?.wages;
      return s ? { available: true, x: toMap(s), stale: s.stale, series: s.series } : none('wages');
    }
    case 'house': {
      const x = houseGrowth(data, code, 'nominal');
      return Object.keys(x).length ? { available: true, x, series: 'BIS, Selected residential property prices, before inflation' } : none('house price');
    }
    case 'cash': return measureSeries(data, code, 'rates', { rate: 'cash' });
    case 'homeLoan': return measureSeries(data, code, 'rates', { rate: 'homeLoan' });
    default: return measureSeries(data, code, key, { source: source === 'shared' ? 'imf' : null });
  }
}

const firstKey = (m) => Object.keys(m).sort()[0];
const lastKey = (m) => Object.keys(m).sort().at(-1);

/** Pairs of (a in quarter t, b in quarter t + delay) inside the period. */
export function makePairs(data, code, a, b, { delay = 12, period = 'since2000', excludePandemic = false, end = null, source = null } = {}) {
  const [A, B] = [a, b].map((k) => series(data, code, k, { source }));
  const bad = blocked(a, b);
  if (bad) return { A, B, pairs: [], blocked: bad };
  if (!A.available || !B.available) return { A, B, pairs: [] };
  const Y = A.yearly ? A : B.yearly ? B : null;
  if (!firstKey(A.x) || !firstKey(B.x)) return { A, B, Y, pairs: [] };
  // Yearly pairs step a year at a time, on the quarter those years end in, from the earliest figure of either measure.
  let from = [firstKey(A.x), firstKey(B.x)].sort()[0];
  while (Y && from.slice(-1) !== firstKey(Y.x).slice(-1)) from = addQuarters(from, 1);
  const to = [lastKey(A.x), lastKey(B.x)].sort().at(-1);
  const axis = [];
  for (let q = from; q <= to; q = addQuarters(q, Y ? 4 : 1)) axis.push(q);
  const p = PERIODS[period];
  const pand = Y ? yearKeyInPandemic : inPandemic;
  const keep = (xp, yp) => (!p.from || xp >= p.from) && (!p.to || yp <= p.to) && (!end || yp <= end) && (!excludePandemic || (!pand(xp) && !pand(yp)));
  const d = fitDelay(a, b, delay);
  return { A, B, Y, pairs: lagPairs(axis, axis.map((q) => A.x[q]), axis.map((q) => B.x[q]), Y ? d / 12 : d / 3, keep) };
}

/** The full result for one country and one ordered pair. */
export function analyse(data, code, a, b, opts = {}) {
  const { A, B, Y, pairs, blocked: why } = makePairs(data, code, a, b, opts);
  const yearly = isYearlyPair(a, b);
  const min = yearly ? MIN_YEARS : MIN_QUARTERS;
  return {
    code, a, b, pairs, yearly, min,
    blocked: why ?? null,
    available: A.available && B.available && !why,
    reason: why ?? (A.available ? B.reason : A.reason) ?? null,
    ...score(pairs, 'x', 'y', min),
    yearKind: Y?.yearKind ?? null,
    unit: yearly ? 'years' : 'quarters',
    delay: fitDelay(a, b, opts.delay ?? 12),
    period: opts.period ?? 'since2000',
    source: opts.source ?? null,
    first: pairs[0]?.xp ?? null,
    last: pairs.at(-1)?.yp ?? null,
  };
}

// ---------- wording ----------
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const delayShort = (d, yearly) => (d === 0 ? (yearly ? 'Same year' : 'Same time') : yearly ? (d === 12 ? '1 year' : '2 years') : `${d} months`);
export function span(res) {
  if (!res.first) return '';
  const y = (q) => (res.yearly ? pointLabel(q, { yearly: true, yearKind: res.yearKind }) : q.slice(0, 4));
  return `${y(res.first)} to ${y(res.last)}`;
}

/** One sentence, only as strong as the numbers. Never says that one thing causes another. */
export function finding(data, res) {
  const [a, b] = [wordsFor(res.a, res.code, res.source), wordsFor(res.b, res.code, res.source)];
  if (res.blocked) return { kind: 'blocked', text: `${a.label} and ${b.label.toLowerCase()} can't be compared here. ${res.blocked}` };
  if (!res.available || !res.n) return { kind: 'nodata', text: `Data unavailable. ${res.reason || `There are no ${res.unit} with both figures for these choices.`}` };
  const where = sentenceName(data.housing, res.code);
  if (!res.enough) return { kind: 'little', text: `Too little data for a reliable answer: only ${res.n} ${res.unit} can be compared for ${where}, and at least ${res.min} are needed.` };
  if (res.flat) return { kind: 'flat', text: `One of these measures barely changed in ${where} in this period, so there is no pattern to measure.` };
  const when = `In ${where}, `; // the years and the delay are on the line below the headline
  if (res.strength === 'none') return { kind: 'none', text: `${when}${a.noun} and ${b.noun} showed no clear link` };
  const end = res.direction === 'same' ? b.up : b.down;
  const link = `${res.delay ? 'followed' : 'matched'} by ${end}`;
  const were = a.up.startsWith('bigger rises') ? 'were' : 'was';
  const tail = { strong: ` ${were} usually ${link}`, moderate: ` tended to be ${link}, though often ${were === 'were' ? 'they were' : 'it was'} not`, weak: ` ${were} only slightly more likely to be ${link}` }[res.strength];
  return { kind: res.strength, text: `${when}${a.up}${tail}` };
}

export function resultLine(res) {
  if (!res.available || !res.n) return '';
  const tail = res.yearly ? ' With yearly figures, one unusual year can change this result.' : '';
  if (!res.enough) return `${res.n} ${res.unit}, ${span(res)} (at least ${res.min} needed).${tail}`;
  if (res.flat) return 'No clear link: one of the two lines barely changed.';
  return `${linkLabel(res)} (correlation ${fmtR(res.r)}), from ${res.n} ${res.unit}, ${span(res)}.${tail}`;
}
export const linkLabel = (res) => (!res.available ? 'Data unavailable' : !res.enough ? 'Too little data' : res.flat || res.strength === 'none' ? 'No clear link' : `${res.label} link`);

// ---------- clues about cause ----------
const abs = (r) => Math.abs(r ?? 0);
const usable = (r) => r.enough && !r.flat && r.r != null;

/**
 * Which moved first? Every delay with each measure leading. The sentence compares the largest
 * correlation on each side; a gap under 0.1 is called too small to say.
 */
export function whichFirst(data, code, a, b, opts = {}) {
  const ds = delaysFor(a, b);
  const rows = [
    ...ds.filter((d) => d).reverse().map((d) => ({ lead: 'b', delay: d, res: analyse(data, code, b, a, { ...opts, delay: d }) })),
    { lead: null, delay: 0, res: analyse(data, code, a, b, { ...opts, delay: 0 }) },
    ...ds.filter((d) => d).map((d) => ({ lead: 'a', delay: d, res: analyse(data, code, a, b, { ...opts, delay: d }) })),
  ];
  const best = (lead) => rows.filter((r) => r.lead === lead && usable(r.res)).reduce((m, r) => Math.max(m, abs(r.res.r)), -1);
  const [A, B, same] = [best('a'), best('b'), best(null)];
  const names = [a, b].map((k) => midName(k, code));
  let kind;
  let text;
  if (A < 0 || B < 0) { kind = 'little'; text = 'There is too little data to compare the two orders.'; }
  else if (Math.max(A, B, same) < 0.2) { kind = 'none'; text = 'Neither order shows a clear link.'; }
  else if (Math.round((Math.max(A, B) - same) * 100) < 0) { kind = 'same'; text = 'The link is closest when both are measured at the same time, so the figures don\'t show which moved first.'; }
  else if (Math.round(Math.abs(A - B) * 100) < 10) { kind = 'close'; text = 'The link is about as close whichever one moves first, so the figures don\'t show an order.'; }
  else { kind = A > B ? 'a' : 'b'; text = `The link is closer when ${A > B ? names[0] : names[1]} moved first (up to ${Math.max(A, B).toFixed(2)} in size, against ${Math.min(A, B).toFixed(2)} the other way round).`; }
  return { rows, kind, text };
}
/** The measure's name inside a sentence. */
export const midName = (key, code = 'AU', source = null) => { const l = wordsFor(key, code, source).label.toLowerCase(); return ['cash', 'homeLoan'].includes(key) ? `the ${l}` : l; };

/** Does it hold up over time? All the figures available, cut into two halves of equal length. */
export function halves(data, code, a, b, opts = {}) {
  const full = analyse(data, code, a, b, { ...opts, period: 'all' });
  const mid = Math.floor(full.pairs.length / 2);
  const parts = [full.pairs.slice(0, mid), full.pairs.slice(mid)].map((p) => ({ ...full, pairs: p, ...score(p, 'x', 'y', full.min), first: p[0]?.xp ?? null, last: p.at(-1)?.yp ?? null }));
  const [e, l] = parts;
  let kind;
  let text;
  if (!usable(e) || !usable(l)) return { parts, kind: 'little', text: `There are too few ${full.unit} to compare earlier and later years: each half needs at least ${full.min}.` };
  const nums = `The correlation was ${fmtR(e.r)} from ${span(e)} and ${fmtR(l.r)} from ${span(l)}.`;
  if (e.strength === 'none' && l.strength === 'none') { kind = 'none'; text = `Neither half shows a clear link. ${nums}`; }
  else if (e.direction && l.direction && e.direction === l.direction) { kind = 'held'; text = `The link runs the same way in both halves. ${nums}`; }
  else if (e.direction && l.direction) { kind = 'flipped'; text = `The link reversed between the two halves, so it is not a steady pattern. ${nums}`; }
  else { kind = 'half'; text = `The link shows in only one of the two halves, so it is not a steady pattern. ${nums}`; }
  return { parts, kind, text };
}

export function pandemic(data, code, a, b, opts = {}) {
  const full = analyse(data, code, a, b, opts);
  const pand = full.yearly ? yearKeyInPandemic : inPandemic;
  if (!full.pairs.some((p) => pand(p.xp) || pand(p.yp))) return null;
  const without = analyse(data, code, a, b, { ...opts, excludePandemic: true });
  // The shared sentence talks about "this link"; with no clear link either way, say that instead.
  if (usable(full) && usable(without) && full.strength === 'none' && without.strength === 'none') return { full, without, text: `There is no clear link with or without 2020 to 2023 (correlation ${fmtR(full.r)} with those years, ${fmtR(without.r)} without).` };
  return { full, without, text: pandemicResult(full, without, full.unit) };
}

/** Measures that can be allowed for: not linked by arithmetic with either one, and not yearly for a quarterly pair. */
export function controlsFor(data, code, a, b, opts = {}) {
  const rates = ['cash', 'homeLoan'];
  return ORDER.filter((z) => z !== a && z !== b && !blocked(a, z) && !blocked(b, z)
    && (isYearlyPair(a, b) || !MEASURES[z].yearly)
    && !(rates.includes(z) && (rates.includes(a) || rates.includes(b)))
    && series(data, code, z, opts).available);
}
export const defaultControl = (list) => ['inflation', 'gdp', 'cash', 'unemployment'].find((z) => list.includes(z)) ?? list[0] ?? null;

/** The correlation of x and y after allowing for z (partial correlation). Null if it cannot be calculated. */
export function partial(rxy, rxz, ryz) {
  const d = (1 - rxz ** 2) * (1 - ryz ** 2);
  return d < 1e-9 ? null : Math.max(-1, Math.min(1, (rxy - rxz * ryz) / Math.sqrt(d)));
}
/** Could a third measure explain the link? z is taken at the same time as the first measure; both results use the same periods. */
export function allowing(data, code, a, b, z, opts = {}) {
  const res = analyse(data, code, a, b, opts);
  if (!z) return { kind: 'little', text: 'There is no other measure on this site that can be allowed for here.' };
  const Z = series(data, code, z, opts).x ?? {};
  const pairs = res.pairs.filter((p) => Z[p.xp] != null).map((p) => ({ ...p, z: Z[p.xp] }));
  const before = score(pairs, 'x', 'y', res.min);
  const [xz, yz] = [score(pairs, 'x', 'z', res.min), score(pairs, 'y', 'z', res.min)];
  if (!usable(before) || !usable(xz) || !usable(yz)) return { n: pairs.length, kind: 'little', text: `Only ${pairs.length} ${res.unit} have all three figures, and at least ${res.min} are needed.` };
  const raw = (u, v) => score(pairs, u, v, res.min) && pearsonOf(pairs, u, v);
  const p = partial(raw('x', 'y'), raw('x', 'z'), raw('y', 'z'));
  if (p == null) return { n: pairs.length, kind: 'little', text: 'These measures move too closely together to separate.' };
  const after = Math.round(p * 100) / 100;
  const Zn = midName(z, code, opts.source);
  const nums = `The correlation is ${fmtR(after)} after allowing for ${Zn}, against ${fmtR(before.r)} before, for the same ${pairs.length} ${res.unit}.`;
  const diff = Math.round((abs(before.r) - abs(after)) * 100) / 100;
  let kind;
  let text;
  if (abs(before.r) < 0.2 && abs(after) < 0.2) { kind = 'none'; text = `There is no clear link either way. ${nums}`; }
  else if (abs(before.r) >= 0.2 && before.r * after < 0 && abs(after) >= 0.2) { kind = 'flipped'; text = `The link reverses. ${nums}`; }
  else if (Math.abs(diff) < 0.1) { kind = 'little-change'; text = `Allowing for ${Zn} makes little difference. ${nums}`; }
  else if (diff > 0 && abs(after) <= abs(before.r) / 2) { kind = 'explained'; text = `Most of the link goes away, so ${Zn} may explain much of it. ${nums}`; }
  else if (diff > 0) { kind = 'weaker'; text = `The link is weaker, so ${Zn} may explain part of it. ${nums}`; }
  else { kind = 'stronger'; text = `The link is stronger. ${nums}`; }
  return { n: pairs.length, before: before.r, after, kind, text };
}
function pearsonOf(pairs, u, v) {
  const mean = (k) => pairs.reduce((t, p) => t + p[k], 0) / pairs.length;
  const [mu, mv] = [mean(u), mean(v)];
  let [uv, uu, vv] = [0, 0, 0];
  for (const p of pairs) { const [i, j] = [p[u] - mu, p[v] - mv]; uv += i * j; uu += i * i; vv += j * j; }
  return uv / Math.sqrt(uu * vv);
}

/**
 * What official sources say: may a affect b, may b affect a, and may something else affect both?
 * reasons: data/link-reasons.json. Cash and home loan rates share the entries written for interest rates.
 */
export function reasonsFor(reasons, a, b) {
  const node = (k) => (k === 'homeLoan' ? 'cash' : k);
  const [A, B] = a === 'homeLoan' && b === 'cash' ? ['homeLoan', 'cash'] : b === 'homeLoan' && a === 'cash' ? ['cash', 'homeLoan'] : [node(a), node(b)];
  const edges = reasons?.edges ?? [];
  const find = (x, y) => edges.find((e) => e.from === x && e.to === y) ?? null;
  const both = ORDER.filter((z) => z !== 'homeLoan' && z !== A && z !== B && find(z, A) && find(z, B)).map((z) => ({ key: z, toA: find(z, A), toB: find(z, B) }));
  return { forward: find(A, B), reverse: find(B, A), both };
}

// ---------- every pair ----------
export const gridDelay = (d) => (DELAYS_YEARLY.includes(d) ? d : 12);
/** Row measure first, column measure `delay` later, for every pair. */
export function grid(data, code, { period = 'since2000', delay = 12 } = {}) {
  const d = gridDelay(delay);
  const keys = ORDER.filter((k) => series(data, code, k).available);
  const cells = keys.map((a) => keys.map((b) => (a === b ? null : analyse(data, code, a, b, { period, delay: d }))));
  const ok = cells.flat().filter((c) => c && usable(c));
  // At the same time, each pair appears twice in the grid; count it once.
  const n = (f) => ok.filter(f).length / (d === 0 ? 2 : 1);
  const counts = Object.fromEntries(STRENGTHS.map((s) => [s.key, n((c) => c.strength === s.key)]));
  return { keys, missing: ORDER.filter((k) => !keys.includes(k)), cells, delay: d, total: n(() => true), counts };
}
export function gridText(g) {
  const { strong, moderate, weak, none } = g.counts;
  if (!g.total) return { text: 'No pair has enough data for a reliable answer', detail: '' };
  const show = (n) => `${n || 'None'} of ${g.total} comparisons ${n === 1 ? 'shows' : 'show'}`;
  return {
    text: strong || !moderate ? `${show(strong)} a strong link` : `${show(moderate)} a moderate link, and none a strong one`,
    detail: `Of the ${g.total} with enough data, ${strong || 'none'} ${strong === 1 ? 'shows' : 'show'} a strong link, ${moderate || 'none'} a moderate one, ${weak || 'none'} a weak one and ${none || 'none'} no clear link.`,
  };
}

// ---------- other countries ----------
/** The same pair, period and delay in each country, all from the same sources and ending together. */
export function compareRows(data, selected, a, b, opts = {}) {
  const o = { ...opts, source: 'shared' };
  const yearly = isYearlyPair(a, b);
  const calendar = (q, c) => (yearly ? Number(q.slice(0, 4)) - reportingYear(data, c).shift : q);
  const own = (t, c) => (yearly ? imfKey(t, reportingYear(data, c)) : t);
  const pre = expandSelection(data.housing, selected).map((code) => ({ code, res: analyse(data, code, a, b, o) }));
  const ends = pre.filter((r) => r.res.last).map((r) => calendar(r.res.last, r.code));
  const newest = ends.reduce((m, t) => (m == null || t > m ? t : m), null);
  // Figures that stopped more than two years before the rest would cut everyone short, so that country is left out.
  const floor = newest == null ? null : yearly ? newest - 2 : addQuarters(newest, -8);
  const late = ends.filter((t) => t >= floor);
  const end = PERIODS[o.period ?? 'since2000'].to ? null : late.reduce((m, t) => (m == null || t < m ? t : m), null);
  const rows = pre.map(({ code, res }) => {
    const base = { code, name: code === 'XM' ? 'Euro area' : nameOf(data.housing, code), isAustralia: code === 'AU' };
    if (!res.available || !res.n) return { ...base, res: null, reason: res.reason || 'No figures for these choices.' };
    if (calendar(res.last, code) < floor) return { ...base, res: null, reason: `One of the two series stops in ${res.last.slice(0, 4)}.` };
    return { ...base, res: end == null ? res : analyse(data, code, a, b, { ...o, end: own(end, code) }) };
  });
  return { rows, end, yearly };
}
/** The most common result leads; the others are on the line below. */
export function compareText(rows, a, b) {
  const ok = rows.filter((r) => r.res && usable(r.res));
  if (!ok.length) return { text: 'None of the countries shown has enough data for a reliable answer', detail: '' };
  const n = (f) => ok.filter((r) => f(r.res)).length;
  const [lead, ...rest] = [
    { n: n((r) => r.direction === 'same'), say: 'moved the same way in' },
    { n: n((r) => r.direction === 'opposite'), say: 'moved in opposite ways in' },
    { n: n((r) => !r.direction), say: 'showed no clear link in' },
  ].filter((x) => x.n).sort((x, y) => y.n - x.n);
  return {
    text: `${cap(midName(a, 'XX'))} and ${midName(b, 'XX')} ${lead.say} ${lead.n} of ${ok.length} ${ok.length === 1 ? 'country' : 'countries'}`,
    detail: `${rest.length ? `They ${rest.map((x) => `${x.say} ${x.n}`).join(' and ')}. ` : ''}Only countries with enough data are counted.`,
  };
}

// ---------- figures ----------
export function show(key, v) {
  if (v == null) return '–';
  const dp = MEASURES[key].points;
  const a = Math.abs(v).toFixed(dp ?? 1);
  const sign = Number(a) === 0 ? '' : v > 0 ? '+' : '−';
  return dp ? `${sign}${a} percentage points` : `${sign}${a}%`;
}
export function unitText(key, code = 'AU', yearly = false) {
  const over = yearly ? 'the year' : '12 months';
  if (key === 'inflation') return `consumer prices, change over ${over} (%)`;
  if (key === 'debt' || key === 'spending') return 'change over the year in % of GDP (percentage points)';
  return MEASURES[key].points ? `change over ${over} (percentage points)` : `growth over ${over} (%)`;
}
export { quarterLabel };

// ---------- address settings ----------
export const KEYS = ['xa', 'xb', 'xc', 'xp', 'xd', 'xz', 'xs'];
/** Puts a state in order: a country without the measures falls back to Australia, a delay that does not fit becomes a year. */
export function settle(data, s) {
  let notice = null;
  const out = { ...s };
  if (out.a === out.b) out.b = out.a === DEFAULTS.b ? DEFAULTS.a : DEFAULTS.b;
  const missing = [out.a, out.b].map((k) => series(data, out.country, k)).find((x) => !x.available);
  // If a measure has no Australian figures either, stay on the country chosen and say so.
  if (missing && out.country !== 'AU' && [out.a, out.b].every((k) => series(data, 'AU', k).available)) {
    notice = `${missing.reason} Australia is shown instead.`;
    out.country = 'AU';
  }
  const d = fitDelay(out.a, out.b, out.delay);
  if (d !== out.delay) notice = [notice, 'The delay is now 1 year, because government figures are yearly.'].filter(Boolean).join(' ');
  out.delay = d;
  const list = blocked(out.a, out.b) ? [] : controlsFor(data, out.country, out.a, out.b);
  if (!list.includes(out.control)) out.control = defaultControl(list);
  return { state: out, controls: list, notice };
}
export function parse(search, data) {
  const p = new URLSearchParams(search);
  const pick = (k, ok, d) => (ok(p.get(k)) ? p.get(k) : d);
  const has = (o) => (v) => v != null && Object.hasOwn(o, v);
  const valid = (c) => c !== 'AU' && (data.housing.groups[c] || data.housing.countries[c]);
  return {
    a: pick('xa', has(MEASURES), DEFAULTS.a),
    b: pick('xb', has(MEASURES), DEFAULTS.b),
    country: pick('xc', has(data.housing.countries), 'AU'),
    period: pick('xp', has(PERIODS), DEFAULTS.period),
    delay: p.has('xd') && DELAYS.includes(Number(p.get('xd'))) ? Number(p.get('xd')) : DEFAULTS.delay,
    control: pick('xz', has(MEASURES), null),
    selected: p.has('xs') ? [...new Set(p.get('xs').toUpperCase().split(','))].filter(valid).slice(0, MAX_SELECTED) : DEFAULTS.selected,
  };
}
export function serialize(s, controls = []) {
  const q = new URLSearchParams();
  const put = (k, v, d) => { if (v !== d) q.set(k, v); };
  put('xa', s.a, DEFAULTS.a);
  put('xb', s.b, DEFAULTS.b);
  put('xc', s.country, 'AU');
  put('xp', s.period, DEFAULTS.period);
  put('xd', s.delay, DEFAULTS.delay);
  if (s.control && s.control !== defaultControl(controls)) q.set('xz', s.control);
  put('xs', s.selected.join(','), DEFAULTS.selected.join(','));
  return q.toString();
}
