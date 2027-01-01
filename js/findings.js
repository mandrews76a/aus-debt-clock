// The one-sentence finding at the top of each section. Pure functions: the wording follows the
// data, so it stays right after each update and changes when a visitor changes a control.
// Every version is tested in tests/findings.test.mjs. None of them says "cause".
import { pct, audWords, int, ordinal } from './format.js';
import { valueAt, sentenceName } from './compare.js';
import { monthLabel } from './money.js';
import { STRENGTHS } from './money-prices.js';
import { LINE_WORDS, lineGrowth, quarterLabel, ranked, sentenceName as houseName } from './housing.js';

const r1 = (v) => Math.round(v * 10) / 10;
const lcFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const capFirst = (s) => s[0].toUpperCase() + s.slice(1);
// "the G7's", "Japan's", but "the United States'" and "advanced economies'".
const poss = (name) => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** Debt now: where federal gross debt is heading by the next official forecast. */
export function debtNowFinding(federal) {
  const F = federal?.figures;
  const a = F?.grossDebtActual?.value;
  const b = F?.grossDebtForecast?.value;
  if (!(a > 0) || !(b > 0)) return null;
  const when = new Date(`${F.grossDebtForecast.asAt}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  const change = (b - a) / a;
  if (Math.abs(change) < 0.005) return { kind: 'steady', text: `Federal gross debt is forecast to stay at about ${audWords(b)} until ${when}` };
  return change > 0
    ? { kind: 'rise', text: `Federal gross debt is forecast to rise to ${audWords(b)} by ${when}` }
    : { kind: 'fall', text: `Federal gross debt is forecast to fall to ${audWords(b)} by ${when}` };
}

/** Per person and per taxpayer (federal gross debt), rounded to the nearest $100. */
export function perPersonFinding(perPerson, perTaxpayer) {
  const r = (v) => `$${int(Math.round(v / 100) * 100)}`;
  if (perPerson == null) return null;
  if (perTaxpayer == null) return { text: `Federal gross debt is about ${r(perPerson)} for every person in Australia` };
  return { text: `Federal gross debt is about ${r(perPerson)} for every person, or ${r(perTaxpayer)} for every taxpayer` };
}

/** Interest compared with the spending areas listed, by where it falls in the order. */
export function spendingFinding(spending) {
  const items = [...(spending?.items || [])].sort((a, b) => b.value - a.value);
  const i = items.findIndex((x) => x.isInterest);
  if (i < 0 || items.length < 2) return null;
  const start = `In ${spending.year}, interest on federal debt is estimated to cost`;
  if (i === 0) return { kind: 'most', text: `${start} more than any of these spending areas` };
  if (i === items.length - 1) return { kind: 'least', text: `${start} less than any of these spending areas` };
  return { kind: 'between', text: `${start} less than ${lcFirst(items[i - 1].label)} but more than ${lcFirst(items[i + 1].label)}` };
}

const STATE_WORDS = {
  total: (n) => `${n} owes the most of any state or territory`,
  perPerson: (n) => `${n} owes the most per person of any state or territory`,
  perTaxpayer: (n) => `${n} owes the most per taxpayer of any state or territory`,
  pctEconomy: (n) => `${n} owes the most relative to the size of its economy`,
};
/** States: who owes the most on the measure chosen. `rows` come sorted, largest first. */
export function stateFinding(measure, rows) {
  const top = rows?.find((r) => r.value != null);
  if (!top || !STATE_WORDS[measure]) return null;
  return { text: STATE_WORDS[measure](top.name.endsWith('Territory') ? `The ${top.name}` : top.name) };
}

// ---------- World ----------
const NOUN = { debt: 'government debt', net: 'net debt', interest: 'interest bill', perPerson: 'government debt per person', balance: 'budget balance' };
const RELATIVE = new Set(['debt', 'net', 'interest', 'balance']);

function ratioPhrase(a, b) {
  const ratio = a / b;
  if (ratio < 0.5) return 'less than half';
  if (ratio < 0.9) return 'lower than';
  if (ratio <= 1.1) return 'about the same as';
  if (ratio < 2) return 'higher than';
  return 'more than double';
}

/** Australia against one place: "Australia's government debt is less than half the G7's, relative to the size of its economy". */
export function pairFinding(measure, au, other, otherName) {
  const a = measure === 'perPerson' ? Math.round(au / 10) * 10 : r1(au);
  const b = measure === 'perPerson' ? Math.round(other / 10) * 10 : r1(other);
  const tail = RELATIVE.has(measure) ? ', relative to the size of its economy' : '';
  if (measure === 'balance') {
    if (a < 0 && b >= 0) return `Australia has a budget deficit, while ${otherName} has a ${b === 0 ? 'balanced budget' : 'surplus'}`;
    if (a >= 0 && b < 0) return `Australia has a ${a === 0 ? 'balanced budget' : 'budget surplus'}, while ${otherName} has a deficit`;
    const kind = a < 0 ? 'deficit' : 'surplus';
    if (a === 0 && b === 0) return `Australia and ${otherName} both have balanced budgets`;
    const ratio = Math.abs(a) / Math.abs(b || 1e-9);
    const size = ratio < 0.9 ? 'smaller than' : ratio <= 1.1 ? 'about the same size as' : 'larger than';
    return `Australia's budget ${kind} is ${size} ${poss(otherName)}${tail}`;
  }
  if (!(b > 0)) return null;
  return `Australia's ${NOUN[measure]} is ${ratioPhrase(a, b)} ${poss(otherName)}${tail}`;
}

/** World: Australia against the places selected, for the measure and year chosen. */
export function compareFinding(imf, fx, measure, year, selected) {
  const au = valueAt(imf, fx, measure, 'AUS', year);
  if (au == null) return null;
  const others = selected.map((c) => ({ c, v: valueAt(imf, fx, measure, c, year) })).filter((o) => o.v != null);
  if (!others.length) {
    const shown = measure === 'perPerson' ? `$${int(Math.round(au / 10) * 10)}` : pct(au);
    const base = `Australia's ${NOUN[measure]} is ${shown}${RELATIVE.has(measure) ? ' of GDP' : ''} in ${year}`;
    if (!selected.length) return { kind: 'alone', text: base };
    const names = selected.map((c) => sentenceName(imf, c));
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
    return { kind: 'nodata', text: `${base}; there is no figure for ${list} for that year` };
  }
  if (others.length === 1) {
    const text = pairFinding(measure, au, others[0].v, sentenceName(imf, others[0].c));
    return text ? { kind: 'pair', text } : null;
  }
  // Several: where Australia ranks among everything shown (highest first).
  const n = others.length + 1;
  const higher = others.filter((o) => r1(o.v) > r1(au)).length;
  const rank = higher + 1;
  let place;
  if (rank === 1) place = 'the highest';
  else if (rank === n) place = 'the lowest';
  else if (rank <= n / 2) place = `the ${ordinal(rank)} highest`;
  else place = `the ${ordinal(n - rank + 1)} lowest`;
  const tail = RELATIVE.has(measure) ? ', relative to the size of each economy' : '';
  return { kind: 'rank', text: `Australia's ${NOUN[measure]} is ${place} of the ${n} shown${tail}` };
}

// ---------- Money & prices ----------
/** Money supply headline for the measure chosen. */
export function moneyFinding(h) {
  if (h?.growth == null) return null;
  const g = r1(h.growth);
  const when = `in the 12 months to ${monthLabel(h.month)}`;
  if (g === 0) return { kind: 'flat', text: `${h.name} did not change ${when}` };
  return g > 0 ? { kind: 'grew', text: `${h.name} grew ${pct(g)} ${when}` } : { kind: 'fell', text: `${h.name} fell ${pct(-g)} ${when}` };
}

const MONEY_NAMES = { US: 'the United States', GB: 'the United Kingdom', EA: 'the euro area' };
const MONEY_WORDS = {
  growth: { more: 'Money grew faster in Australia than in', less: 'Money grew more slowly in Australia than in', same: 'Money grew about as fast in Australia as in' },
  pctGdp: { more: 'Australia has more money, relative to the size of its economy, than', less: 'Australia has less money, relative to the size of its economy, than', same: 'Australia has about as much money, relative to the size of its economy, as' },
  perPerson: { more: 'Australia has more money per person than', less: 'Australia has less money per person than', same: 'Australia has about as much money per person as' },
};
/** Money comparison: Australia against the other countries shown that have a figure. */
export function moneyCompareFinding(measure, rows) {
  const W = MONEY_WORDS[measure];
  const au = rows?.find((r) => r.isAustralia)?.value;
  const others = (rows || []).filter((r) => !r.isAustralia && r.value != null);
  if (!W || au == null) return null;
  if (!others.length) {
    const missing = (rows || []).filter((r) => !r.isAustralia).map((r) => MONEY_NAMES[r.code] || r.name);
    if (!missing.length) return null;
    const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} or ${missing.at(-1)}`;
    return { kind: 'nodata', text: `There is no figure for ${list} to compare with Australia on this measure` };
  }
  const v = (x) => (measure === 'perPerson' ? Math.round(x / 100) : r1(x));
  const more = others.filter((o) => v(au) > v(o.value)).length;
  const less = others.filter((o) => v(au) < v(o.value)).length;
  const n = others.length;
  if (n === 1) {
    const name = MONEY_NAMES[others[0].code] || others[0].name;
    return { kind: more ? 'more' : less ? 'less' : 'same', text: `${more ? W.more : less ? W.less : W.same} ${name}` };
  }
  if (more === n) return { kind: 'more', text: `${W.more} all ${n} other countries shown` };
  if (less === n) return { kind: 'less', text: `${W.less} all ${n} other countries shown` };
  return { kind: 'mixed', text: `${W.more} ${more} of the ${n} other countries shown` };
}

/** Compare all countries: the strongest link found, and how many countries showed it. */
export function compareAllFinding(res) {
  const ranked = res?.ranked || [];
  const N = ranked.length;
  if (!N) return null;
  const order = STRENGTHS.map((s) => s.key); // strongest first
  const top = order.find((k) => ranked.some((r) => r.result.strength === k));
  const k = ranked.filter((r) => r.result.strength === top).length;
  const label = STRENGTHS.find((s) => s.key === top).label.toLowerCase();
  if (top === 'none') return { kind: 'none', text: `None of the ${N} countries showed a clear link between money growth and inflation` };
  const who = k === N ? `All ${N} countries` : `${k === 1 ? 'One' : k} of the ${N} countries`;
  const rest = top === 'strong' || k === N ? '' : '; none showed a stronger one';
  return { kind: top, text: `${who} showed a ${label} link between money growth and inflation${rest}` };
}

// ---------- Housing ----------
/** A growth fraction as words: whole per cent from 10% up, one decimal place below. */
export function growthWords(g) {
  const p = r1(g * 100); // round first, so 9.99999 counts as 10
  const whole = Math.abs(p) >= 10;
  const v = whole ? Math.round(p) : p;
  if (v === 0) return { kind: 'none', n: 0, text: '' };
  const n = Math.abs(v);
  const num = whole ? `${int(n)}%` : pct(n);
  return v > 0 ? { kind: 'up', n, num } : { kind: 'down', n, num };
}
const listJoin = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/**
 * Main chart: how far each line shown has moved since the start quarter.
 * "Since the March quarter 2000, house prices have grown 415%, consumer prices 114% and wages 128%"
 * If the lines move in different directions, each gets its own verb.
 */
export function housingFinding(au, startQ, shown) {
  if (!shown.length) return { kind: 'empty', text: 'Turn on at least one line to see how it has changed' };
  const parts = shown.map((k) => ({ k, g: lineGrowth(au, k, startQ) })).filter((x) => x.g);
  if (!parts.length) return null;
  const items = parts.map(({ k, g }) => ({ ...LINE_WORDS[k], w: growthWords(g.growth) }));
  const since = `Since the ${quarterLabel(startQ)}`;
  const allUp = items.every((x) => x.w.kind === 'up');
  if (allUp) {
    const xs = items.map((x, i) => (i === 0 ? `${x.name} ${x.plural ? 'have' : 'has'} grown ${x.w.num}` : `${x.name} ${x.w.num}`));
    return { kind: 'up', text: `${since}, ${listJoin(xs)}` };
  }
  const verb = (x) => {
    const h = x.plural ? 'have' : 'has';
    if (x.w.kind === 'none') return `${x.name} ${h} not changed`;
    return `${x.name} ${h} ${x.w.kind === 'up' ? 'grown' : 'fallen'} ${x.w.num}`;
  };
  const kind = items.every((x) => x.w.kind === 'down') ? 'down' : items.every((x) => x.w.kind === 'none') ? 'none' : 'mixed';
  return { kind, text: `${since}, ${listJoin(items.map(verb))}` };
}

/**
 * Country comparison: Australia's growth over the period, and how it compares.
 * res = compareRows(...). One other country: named. More: Australia's rank among those shown.
 */
export function housingCompareFinding(data, res, measure, years) {
  const au = res?.rows?.find((r) => r.isAustralia);
  if (!au || au.total == null) return null;
  const how = measure === 'real' ? 'after inflation' : 'before inflation';
  const period = years === 1 ? 'year' : `${years} years`;
  const w = growthWords(au.total);
  const did = (x) => (x.kind === 'none' ? 'did not change' : `${x.kind === 'up' ? 'grew' : 'fell'} ${x.num}`);
  const head = `Over the ${period} to the ${quarterLabel(res.end)}, house prices in Australia ${did(w)} ${how}`;
  const others = res.rows.filter((r) => !r.isAustralia);
  const withData = others.filter((r) => r.total != null);
  if (!others.length) return { kind: 'alone', text: head };
  if (!withData.length) {
    const names = listJoin(others.map((r) => houseName(data, r.code))).replace(/ and ([^,]+)$/, ' or $1');
    return { kind: 'nodata', text: `${head}; there is no figure for ${names} for that period` };
  }
  if (others.length === 1) {
    const o = withData[0];
    const ow = growthWords(o.total);
    const in_ = houseName(data, o.code);
    const tail = ow.kind === 'none' ? `compared with no change in ${in_}` : `compared with ${ow.kind === 'down' ? 'a fall' : 'a rise'} of ${ow.num} in ${in_}`;
    return { kind: 'pair', text: `${head}, ${tail}` };
  }
  const r = ranked(res.rows);
  const pos = r.rank === 1 ? 'the highest' : r.rank === r.of ? 'the lowest' : `the ${ordinal(r.rank)} highest`;
  return { kind: 'rank', text: `${head}: ${pos} of the ${r.of} countries shown` };
}

export { capFirst };
