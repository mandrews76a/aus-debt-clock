// "Does more money mean higher prices?": pure calculations and wording, no page code.
//
// Everything is quarterly. Money: the 12-month growth rate in the last month of each
// quarter. Inflation: the change in the quarterly average price index from a year earlier.
// A delay of d months compares money growth in quarter t with inflation in quarter t + d.
// Correlations use growth rates only, never raw levels (both levels rise over time, so
// they would look linked even if they were not).

import {
  MIN_QUARTERS, PANDEMIC, STRENGTHS, addQuarters, quarterX, inPandemic, pearson, strengthOf, score, fmtR,
  pandemicSentence, pandemicResult,
} from './link.js';

export { MIN_QUARTERS, PANDEMIC, STRENGTHS, addQuarters, quarterX, pearson, strengthOf, fmtR, pandemicSentence };

export const DELAYS = [0, 6, 12, 18, 24];
export const DEFAULT_DELAY = 12;
export const PERIODS = {
  all: { label: 'All available' },
  since2000: { label: 'Since 2000', from: '2000-Q1' },
  pre2020: { label: 'Before 2020', to: '2019-Q4' },
  from2020: { label: '2020 onwards', from: '2020-Q1' },
};
export const DEFAULT_PERIOD = 'since2000';
export const DEFAULT_COUNTRY = 'AU';
export const ORDER = ['AU', 'US', 'EA', 'GB', 'JP', 'CA'];

// ---------- quarters ----------
const QNAME = { 1: 'Mar', 2: 'Jun', 3: 'Sep', 4: 'Dec' };
/** "2026-Q3" -> "Sep quarter 2026" */
export const quarterLabel = (q) => {
  const [y, s] = q.split('-Q');
  return `${QNAME[Number(s)]} quarter ${y}`;
};
const year = (q) => Number(q.slice(0, 4));

// ---------- pairing ----------
/** Money value for quarter index i: growth, or growth minus real GDP growth when adjusting. */
function moneyAt(c, i, adjust) {
  const m = c.money[i];
  if (m == null) return null;
  if (!adjust) return m;
  const g = c.realGdp?.[i];
  return g == null ? null : m - g;
}

/**
 * Pairs of (money in quarter t, inflation in quarter t + delay), both inside the period.
 * Gaps stay gaps: a pair is used only when both values exist.
 * opts: { delay (months), period (key or {from,to}), adjust, excludePandemic, range: {from,to} on money quarters }
 */
export function makePairs(c, { delay = DEFAULT_DELAY, period = DEFAULT_PERIOD, adjust = false, excludePandemic = false, range = null } = {}) {
  const p = typeof period === 'string' ? PERIODS[period] : period;
  const lag = delay / 3;
  const out = [];
  if (!c?.quarters) return out;
  for (let i = 0; i + lag < c.quarters.length; i++) {
    const mq = c.quarters[i];
    const iq = c.quarters[i + lag];
    if (p.from && mq < p.from) continue;
    if (p.to && iq > p.to) continue;
    if (range && (mq < range.from || mq > range.to)) continue;
    if (excludePandemic && (inPandemic(mq) || inPandemic(iq))) continue;
    const m = moneyAt(c, i, adjust);
    const inf = c.inflation[i + lag];
    if (m == null || inf == null) continue;
    out.push({ mq, iq, money: m, inflation: inf });
  }
  return out;
}

/** The full result for one country and one set of choices. */
export function analyse(c, opts = {}) {
  const pairs = makePairs(c, opts);
  return {
    pairs,
    ...score(pairs, 'money', 'inflation', MIN_QUARTERS),
    first: pairs[0]?.mq ?? null,
    last: pairs.at(-1)?.iq ?? null,
    delay: opts.delay ?? DEFAULT_DELAY,
  };
}

/** Results for all five delays together, so no single delay is singled out. */
export function delayTable(c, opts = {}) {
  return DELAYS.map((d) => ({ delay: d, ...analyse(c, { ...opts, delay: d }) }));
}

// ---------- wording ----------
export const delayPhrase = (d) => (d === 0 ? 'at the same time' : `${d} months later`);
export const delayShort = (d) => (d === 0 ? 'Same time' : `${d} months`);
const nameFor = (adjust) => (adjust
  ? { noun: 'money growth above economic growth', faster: 'money grew faster than the economy' }
  : { noun: 'money growth', faster: 'money grew faster' });

export function yearsText(res) {
  if (!res.first) return '';
  const a = year(res.first);
  const b = year(res.last);
  return a === b ? `${a}` : `${a} to ${b}`;
}

/** The sentence after the headline. Generated text never says "cause". */
export function verdictSentence(res, { adjust = false } = {}) {
  const D = delayPhrase(res.delay);
  const { noun, faster } = nameFor(adjust);
  if (!res.enough) return `Only ${res.n} quarters can be compared, and at least ${MIN_QUARTERS} are needed.`;
  if (res.flat) return `One of the two lines barely changed, so there is no pattern to measure.`;
  const opp = res.direction === 'opposite';
  switch (res.strength) {
    case 'strong':
      return opp
        ? `Inflation ${D} moved closely in the opposite direction to ${noun}: when ${faster}, inflation was usually lower.`
        : `Inflation ${D} closely followed ${noun}: when ${faster}, inflation was usually higher.`;
    case 'moderate':
      return opp
        ? `Inflation ${D} tended to be lower when ${faster}, but often it was not.`
        : `Inflation ${D} tended to be higher when ${faster}, but often it was not.`;
    case 'weak':
      return opp
        ? `Inflation ${D} was only loosely related to ${noun}, and tended to move slightly the opposite way.`
        : `Inflation ${D} was only loosely related to ${noun}.`;
    default:
      return `Inflation ${D} did not move in step with ${noun}.`;
  }
}

/** Headline + sentence, e.g. "Australia, 2000 to 2026: weak link. Inflation 12 months later was only loosely related to money growth." */
export function verdict(name, res, opts = {}) {
  if (!res.n) return { headline: `${name}: Data unavailable.`, sentence: 'There are no quarters with both money growth and inflation figures for these choices.' };
  const head = res.enough ? (res.flat ? 'no clear link' : STRENGTHS.find((s) => s.key === res.strength).phrase) : 'too little data for a reliable answer';
  return { headline: `${name}, ${yearsText(res)}: ${head}.`, sentence: verdictSentence(res, opts) };
}

export function directionText(res) {
  if (!res.enough) return '';
  if (res.direction === 'same') return 'They moved in the same direction.';
  if (res.direction === 'opposite') return 'They moved in opposite directions.';
  return 'No consistent direction.';
}

/** How the result changes when 2020 to 2023 is left out. Null when the period has no such years. */
export function pandemicCheck(c, opts = {}) {
  const full = analyse(c, opts);
  if (!full.pairs.some((p) => inPandemic(p.mq) || inPandemic(p.iq))) return null;
  const without = analyse(c, { ...opts, excludePandemic: true });
  const sentence = pandemicResult(full, without, 'quarters');
  return { full, without, sentence };
}

// ---------- compare all countries ----------
/**
 * Same period, delay and switch for every country, over the years they all have in common.
 * Countries with too little data in the period are left out of the shared range and the ranking.
 */
export function compareAll(data, opts = {}) {
  const rows = [];
  const own = {};
  for (const code of ORDER) {
    const c = data.countries?.[code];
    if (!c || c.status !== 'ok') {
      rows.push({ code, name: c?.name || code, why: c?.reason || 'Data unavailable.' });
      continue;
    }
    if (opts.adjust && !c.realGdp) {
      rows.push({ code, name: c.name, why: `Data unavailable: ${c.realGdpUnavailable || 'no real GDP figures.'}` });
      continue;
    }
    own[code] = analyse(c, opts);
  }
  const eligible = Object.keys(own).filter((k) => own[k].enough);
  let common = null;
  if (eligible.length) {
    const from = eligible.map((k) => own[k].first).sort().at(-1);
    const to = eligible.map((k) => own[k].pairs.at(-1).mq).sort()[0];
    if (from <= to) common = { from, to };
  }
  const ranked = [];
  for (const code of Object.keys(own)) {
    const c = data.countries[code];
    if (!eligible.includes(code) || !common) {
      rows.push({ code, name: c.name, why: `Too little data for a reliable answer: ${own[code].n} quarters in this period, and at least ${MIN_QUARTERS} are needed.`, result: own[code] });
      continue;
    }
    const res = analyse(c, { ...opts, range: common });
    if (!res.enough) {
      rows.push({ code, name: c.name, why: `Too little data for a reliable answer over the shared years: ${res.n} quarters.`, result: res });
      continue;
    }
    ranked.push({ code, name: c.name, moneyName: c.moneyName, result: res });
  }
  ranked.sort((a, b) => b.result.r - a.result.r);
  const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const dots = ranked.map((r) => ({
    code: r.code,
    name: r.name,
    money: Math.round(mean(r.result.pairs.map((p) => p.money)) * 10) / 10,
    inflation: Math.round(mean(r.result.pairs.map((p) => p.inflation)) * 10) / 10,
  }));
  const span = common && ranked.length ? { first: ranked.map((r) => r.result.first).sort()[0], last: ranked.map((r) => r.result.last).sort().at(-1) } : null;
  return { common, span, ranked, excluded: rows, dots };
}

// ---------- URL state ----------
export function parsePricesState(search, data) {
  const q = new URLSearchParams(search);
  const country = q.get('pc');
  const period = q.get('pp');
  const delay = Number(q.get('pd'));
  return {
    country: data?.countries?.[country]?.status === 'ok' ? country : DEFAULT_COUNTRY,
    period: PERIODS[period] ? period : DEFAULT_PERIOD,
    delay: q.has('pd') && DELAYS.includes(delay) ? delay : DEFAULT_DELAY,
    adjust: q.get('pg') === '1',
  };
}
export function serializePricesState(state, search) {
  const q = new URLSearchParams(search);
  q.set('pc', state.country);
  q.set('pp', state.period);
  q.set('pd', String(state.delay));
  if (state.adjust) q.set('pg', '1');
  else q.delete('pg');
  return q.toString();
}

// ---------- tables and CSV ----------
export function toCsv(rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}

/** Every possible verdict sentence, for review. */
export function allVerdictTexts() {
  const out = [];
  for (const adjust of [false, true]) {
    for (const d of DELAYS) {
      for (const s of STRENGTHS) {
        for (const direction of s.key === 'none' ? [null] : ['same', 'opposite']) {
          const res = { enough: true, flat: false, strength: s.key, direction, delay: d, n: 80 };
          out.push({ adjust, delay: d, strength: s.label, direction, text: `${s.phrase}. ${verdictSentence(res, { adjust })}` });
        }
      }
    }
  }
  out.push({ text: `too little data for a reliable answer. ${verdictSentence({ enough: false, n: 27 })}` });
  out.push({ text: `no clear link. ${verdictSentence({ enough: true, flat: true, n: 80 })}` });
  return out;
}
