import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as H from '../js/house-links.js';
import { addQuarters } from '../js/link.js';
import { mergeQuery, HOUSING_KEYS, LINK_KEYS, HOUSING_PAGE_KEYS, ALL_KEYS } from '../js/url.js';
import { parseHousingState, serializeHousingState } from '../js/housing.js';
import {
  breakDates, regimes, dailyToQuarterly, monthlyToQuarterly, parseRbaA2, euroSplice, toSeries, rateErrors,
} from '../scripts/lib/house-links-build.mjs';

const load = (n) => JSON.parse(fs.readFileSync(`data/${n}.json`, 'utf8'));
const real = { housing: load('housing'), links: load('house-links'), money: load('money-prices') };
const html = fs.readFileSync('housing.html', 'utf8');

// ---------- made-up data with a known link ----------
/** An index whose 12-month growth is exactly growth(i) for quarter i >= 4. */
function indexFromGrowth(n, growth) {
  const v = [100, 100, 100, 100];
  for (let i = 4; i < n; i++) v.push(v[i - 4] * (1 + growth(i) / 100));
  return v;
}
const START = '1990-Q1';
const N = 160;
const signal = (i) => Math.sin(i / 3) * 3 + (i % 7);
function fake({ lagQ = 4, sign = 1, measure = 'inflation', flat = false } = {}) {
  // House growth in quarter i equals 2 * signal(i - lag) + 1 (or minus that): a perfect link at that delay.
  const house = indexFromGrowth(N, (i) => (i - lagQ >= 0 ? sign * 2 * signal(i - lagQ) + 1 : 1));
  const x = Array.from({ length: N }, (_, i) => (flat ? 2 : signal(i)));
  const housing = { countries: { ZZ: { name: 'Testland', nominal: { first: START, values: house }, real: { first: START, values: house } } }, groups: {} };
  const links = { australia: {}, rates: {}, inflation: {}, missing: { rates: {} }, euroJoin: {} };
  if (measure === 'inflation') links.inflation.ZZ = { first: START, values: x };
  // For rates the 12-month change of the level must equal the signal: level(i) = level(i-4) + signal(i).
  if (measure === 'rates') {
    const lvl = [5, 5, 5, 5];
    for (let i = 4; i < N; i++) lvl.push(lvl[i - 4] + (flat ? 0 : signal(i)));
    links.rates.ZZ = { first: START, values: lvl, breaks: [] };
  }
  return { housing, links, money: { countries: {}, unavailable: {} } };
}

test('a made-up perfect link scores exactly 1.0 at the right delay, with the right words', () => {
  const d = fake({ lagQ: 4 });
  const res = H.analyse(d, 'ZZ', { measure: 'inflation', delay: 12, period: 'all' });
  assert.equal(res.r, 1);
  assert.equal(res.strength, 'strong');
  assert.equal(res.direction, 'same');
  assert.match(H.finding(d, res, {}).text, /^Since 1990, house price growth in Testland has usually been faster in the year after inflation was higher\.$/);
  // Other delays are weaker.
  for (const delay of [0, 6, 18, 24]) assert.ok(H.analyse(d, 'ZZ', { measure: 'inflation', delay, period: 'all' }).r < 1, `delay ${delay}`);
});

test('a made-up opposite link scores exactly -1.0, and the words say slower', () => {
  const d = fake({ lagQ: 2, sign: -1, measure: 'rates' });
  const res = H.analyse(d, 'ZZ', { measure: 'rates', delay: 6, period: 'all' });
  assert.equal(res.r, -1);
  assert.equal(res.direction, 'opposite');
  assert.equal(H.directionShort(res, 'rates', { code: 'ZZ' }), 'Slower after rates rose');
  assert.match(H.finding(d, res, {}).text, /has usually been slower 6 months after the central bank rate rose\.$/);
});

test('a flat measure has no pattern to measure', () => {
  const d = fake({ measure: 'rates', flat: true });
  const res = H.analyse(d, 'ZZ', { measure: 'rates', delay: 12, period: 'all' });
  assert.equal(res.r, null);
  assert.equal(res.flat, true);
  assert.match(H.finding(d, res, {}).text, /barely changed/);
});

test('fewer than 40 quarters: too little data, chart still allowed', () => {
  const d = fake();
  const res = H.analyse(d, 'ZZ', { measure: 'inflation', delay: 12, period: { from: '2020-Q1' } });
  assert.ok(res.n < 40 && res.n > 0);
  assert.equal(res.enough, false);
  assert.equal(res.label, 'Too little data');
  assert.match(H.finding(d, res, {}).text, /^Too little data for a reliable answer: only \d+ quarters/);
  assert.match(H.resultLine(res), /Too little data for a reliable answer/);
});

// ---------- hand-worked examples ----------
test('12-month growth and percentage-point changes match hand-worked figures', () => {
  const g = H.growth12({ '2000-Q1': 100, '2001-Q1': 105, '2001-Q2': 50 });
  assert.equal(Math.round(g['2001-Q1'] * 1e9) / 1e9, 5);
  assert.equal(g['2001-Q2'], undefined); // no figure a year earlier: a gap
  // 4% to 5% is up 1 percentage point; negative rates work the same way.
  const c = H.change12({ '2000-Q1': 4, '2001-Q1': 5, '2015-Q1': 0.25, '2016-Q1': -0.5 });
  assert.equal(c['2001-Q1'], 1);
  assert.equal(c['2016-Q1'], -0.75);
  assert.equal(H.pointsText(1), 'up 1 percentage point');
  assert.equal(H.pointsText(-13.25), 'down 13.25 percentage points');
  assert.equal(H.comparedText('rates', 1), '+1.00 percentage point');
  assert.equal(H.comparedText('rates', -0.75), '−0.75 percentage points');
});

test('no change is calculated across a break in a rate series', () => {
  const lv = {};
  for (let q = '2000-Q1'; q <= '2002-Q4'; q = addQuarters(q, 1)) lv[q] = 3;
  const c = H.change12(lv, ['2001-Q2']);
  assert.deepEqual(Object.keys(c).sort(), ['2001-Q1', '2002-Q2', '2002-Q3', '2002-Q4']);
});

test('a delay of 12 months pairs the measure in quarter t with house prices in t + 4; gaps stay gaps', () => {
  const d = fake();
  d.links.inflation.ZZ.values[50] = null;
  const { pairs } = H.makePairs(d, 'ZZ', { measure: 'inflation', delay: 12, period: 'all' });
  for (const p of pairs) assert.equal(p.yp, addQuarters(p.xp, 4));
  assert.ok(!pairs.some((p) => p.xp === addQuarters(START, 50)));
});

// ---------- inflation never uses house prices after inflation ----------
test('"after inflation" cannot be used with the inflation measure, even from a shared link', () => {
  const s = H.parseLinkState('?lm=inflation&lb=real', real);
  assert.equal(s.basis, 'nominal');
  assert.equal(H.effectiveBasis('inflation', 'real'), 'nominal');
  assert.equal(H.analyse(real, 'AU', { measure: 'inflation', basis: 'real' }).basis, 'nominal');
  assert.ok(!H.serializeLinkState({ ...s, basis: 'real' }).includes('lb='));
  assert.equal(H.parseLinkState('?lm=rates&lb=real', real).basis, 'real');
});

// ---------- the real data ----------
test('real data: Australia, interest rates, defaults', () => {
  const res = H.analyse(real, 'AU', {});
  assert.equal(res.measure, 'rates');
  assert.equal(res.delay, 12);
  assert.equal(res.first, '2000-Q1');
  assert.ok(res.n >= 100);
  assert.equal(res.pairs[0].yp, '2001-Q1');
});

test('every finding matches the measure, country, period and delay shown', () => {
  for (const code of ['AU', 'US', 'GB', 'DE', 'NZ']) for (const measure of H.MEASURE_ORDER) for (const period of H.PERIOD_ORDER) for (const delay of H.DELAYS) {
    const o = { measure, period, delay };
    const res = H.analyse(real, code, o);
    const f = H.finding(real, res, o).text;
    if (!res.available) { assert.match(f, /Data unavailable/); continue; }
    if (!res.enough || res.flat) continue;
    const name = code === 'AU' ? 'Australia' : code === 'US' ? 'the United States' : code === 'GB' ? 'the United Kingdom' : code === 'DE' ? 'Germany' : 'New Zealand';
    assert.ok(f.includes(`in ${name} `), f);
    assert.ok(f.startsWith(H.PERIODS[period].to ? `From ${res.first.slice(0, 4)} to ${res.last.slice(0, 4)}` : `Since ${res.first.slice(0, 4)}`), f);
    const w = H.words(measure, { code });
    assert.ok(f.includes(res.strength === 'none' ? w.noun : w.event), f);
    assert.ok(f.includes(res.strength === 'none' ? H.delayAfterNoun(delay).trim() : H.delayBefore(delay)), f);
    assert.ok(!/cause/i.test(f), f);
  }
});

test('money supply: missing countries say why; euro members use the euro area figure from joining', () => {
  assert.match(H.measureSeries(real, 'NZ', 'money').reason, /New Zealand/);
  assert.match(H.measureSeries(real, 'CN', 'money').reason, /China/);
  const de = H.measureSeries(real, 'DE', 'money');
  assert.equal(de.shared, true);
  assert.ok(Object.keys(de.x).sort()[0] >= '1999-Q1');
  assert.equal(H.resolveCountry(real, 'money', 'NZ').country, 'AU');
  assert.match(H.resolveCountry(real, 'money', 'NZ').notice, /New Zealand has no money supply figures/);
});

test('no projection or estimate enters a calculation: every series ends at or before the data date', () => {
  const gen = real.links.generatedAt;
  const genQ = `${gen.slice(0, 4)}-Q${Math.ceil(Number(gen.slice(5, 7)) / 3)}`;
  const lastQ = (s) => addQuarters(s.first, s.values.length - 1);
  for (const s of [real.links.australia.cash, real.links.australia.homeLoan, real.links.australia.cpi, ...Object.values(real.links.rates), ...Object.values(real.links.inflation)]) {
    assert.ok(lastQ(s) < genQ, `${s.series} ends ${lastQ(s)}`);
  }
  assert.ok(!JSON.stringify(real.links).includes('"projected"'));
});

test('compare: same end quarter for everyone, groups never averaged, Australia first', () => {
  const r = H.compareRows(real, ['G7'], { measure: 'rates' });
  assert.equal(r.rows[0].code, 'AU');
  assert.equal(r.rows.length, 8);
  for (const row of r.rows.filter((x) => x.available)) assert.ok(row.res.last <= r.end);
  assert.ok(r.rows.filter((x) => ['FR', 'DE', 'IT'].includes(x.code)).every((x) => x.euro));
  const g20 = H.compareRows(real, ['G20'], { measure: 'money' });
  assert.ok(g20.rows.find((x) => x.code === 'CN' && !x.available));
  assert.match(H.compareFinding(r.rows, 'rates', 12), /^Of the 8 countries shown with figures/);
  assert.ok(!/highest|best|winner|explain/i.test(H.compareFinding(r.rows, 'rates', 12)));
});

// ---------- rate periods ----------
test('rate periods follow the written rule; an unfinished period is under way with no following 12 months', () => {
  const dec = [
    { date: '2020-01-10', rate: 1.75, change: 0.25 }, { date: '2020-03-10', rate: 2, change: 0.25 },
    { date: '2021-06-10', rate: 2.25, change: 0.25 }, // 15 months later: a new period
    { date: '2021-08-10', rate: 2, change: -0.25 }, // the other way: a new period
  ];
  const p = H.ratePeriods(dec, '2021-12-01');
  assert.deepEqual(p.map((x) => [x.dir, x.start, x.end, x.change, x.underWay]), [
    ['up', '2020-01-10', '2020-03-10', 0.5, false],
    ['up', '2021-06-10', '2021-06-10', 0.25, false],
    ['down', '2021-08-10', '2021-08-10', -0.25, true],
  ]);
  const idx = {};
  let v = 100;
  for (let q = '2019-Q1'; q <= '2021-Q4'; q = addQuarters(q, 1)) { idx[q] = v; v *= 1.01; }
  const rows = H.ratePeriodRows(dec, idx, '2021-12-01');
  assert.equal(Math.round(rows[0].during * 1000) / 1000, Math.round((1.01 ** 1 - 1) * 100000) / 1000); // 2019-Q4 to 2020-Q1
  assert.equal(rows[2].following, null);
  assert.equal(rows[2].followingNote, 'still under way');
  assert.equal(rows[1].following, null);
  assert.match(rows[1].followingNote, /not yet available/);
});

test('real rate periods: the latest is still under way and the first starts in 1990', () => {
  const p = H.ratePeriods(real.links.australia.decisions, '2026-12-25');
  assert.equal(p[0].start, '1990-01-23');
  assert.equal(p.at(-1).underWay, true);
  assert.ok(p.slice(0, -1).every((x) => !x.underWay));
  assert.equal(real.links.australia.today.rate, 4.85);
});

// ---------- address settings ----------
test('shared links keep the new settings and do not disturb the house price settings', () => {
  const s = { measure: 'money', country: 'US', period: 'all', basis: 'real', delay: 24, rate: 'cash', selected: ['EU', 'NZ'] };
  const back = H.parseLinkState(`?${H.serializeLinkState(s)}`, real);
  assert.deepEqual({ ...back, notice: undefined }, { ...s, notice: undefined });
  const q = mergeQuery('?hs=2010&hc=US&lm=money', HOUSING_PAGE_KEYS, LINK_KEYS, H.serializeLinkState({ ...s, measure: 'inflation', basis: 'nominal' }));
  const hs = parseHousingState(`?${q}`, real.housing);
  assert.equal(hs.start, '2010');
  assert.deepEqual(hs.selected, ['US']);
  assert.equal(H.parseLinkState(`?${q}`, real).measure, 'inflation');
  const q2 = mergeQuery(`?${q}`, HOUSING_PAGE_KEYS, HOUSING_KEYS, serializeHousingState({ ...hs, start: '2020' }));
  assert.equal(H.parseLinkState(`?${q2}`, real).measure, 'inflation');
  for (const k of LINK_KEYS) assert.ok(!ALL_KEYS.includes(k) && !HOUSING_KEYS.includes(k), k);
  assert.deepEqual(H.parseLinkState('?lm=nope&ld=7&lc=QQ', real), { ...H.parseLinkState('', real) });
});

// ---------- page ----------
test('the page has the cautions, the explainers and no duplicate ids', () => {
  assert.ok(html.includes("Moving together doesn't prove that one causes the other."));
  assert.ok(html.includes('Home loans work differently in each country, so the same rate change can have a different effect.'));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  const ex = load('explainers').items;
  for (const m of H.MEASURE_ORDER) for (const k of H.QUESTION_KEYS(m)) assert.ok(ex[k]?.body?.length, k);
  for (const k of ['hl-growth', 'hl-cash', 'hl-policy', 'hl-homeloan', 'hl-delay', 'hl-changes', 'hl-research']) assert.ok(ex[k], k);
  assert.equal(ex['hl-cash'].short, 'The interest rate the Reserve Bank sets, which influences what banks charge.');
  assert.equal(ex['hl-policy'].short, "The main interest rate each country's central bank sets.");
  assert.equal(ex['hl-homeloan'].short, 'The standard variable rate big banks advertise. Many borrowers pay less.');
  assert.equal(ex['hl-growth'].short, 'How much house prices have changed compared with a year earlier.');
  assert.match(ex['hl-research'].body.join(' '), /not necessarily the Reserve Bank's/);
});

// ---------- build library ----------
test('BIS notes: a break is a switch to a different kind of rate, not a new level', () => {
  const us = 'From 19 Dec 1985 onwards: mid-point of the Federal Reserve target rate; from 1 Jul 1954 to 18 Dec 1985: US Fed Funds effective rate.';
  assert.deepEqual(breakDates(us, 'US'), ['1985-12-19']);
  const jp = 'From 21 Dec 2026: the BOJ encourages the uncollateralized overnight call rate to remain at around 1.50 percent; From 24 Sep 2026 to 20 Dec 2026: the BOJ encourages the uncollateralized overnight call rate to remain at around 1.25 percent; From 1 Aug 2024 to 26 Jan 2025: the BOJ encouraged the UOCR to remain at around 0.25% ; from 21 Sep 2016 to 20 Mar 2024: the BOJ set the guideline for market operations which specifies a short-term policy interest rate at minus 0.1%';
  assert.deepEqual(breakDates(jp, 'JP'), ['2024-08-01']);
  const xm = 'From 18 Sep 2024 onwards: official central bank steering rate is the deposit facility rate, fixed rate; from 15 Oct 2008 to 17 Sep 2024: official central bank liquidity providing, main refinancing operations, fixed rate; from 28 Jun 2000 to 14 Oct 2008: official central bank liquidity providing, main refinancing operations, minimum bid rate; from 5 Jan 1999 to 27 Jun 2000: official central bank liquidity providing, main refinancing operations, fixed rate.';
  assert.deepEqual(breakDates(xm, 'XM'), ['2024-09-18']);
  assert.equal(regimes('from Sep 2009 to 20 May 2014: average rate')[0].start, '2009-09-01');
});

test('daily rates become calendar-day quarterly averages; a long gap drops the quarter', () => {
  const q = dailyToQuarterly([['2020-01-01', 1], ['2020-02-15', 1], ['2020-03-01', 2], ['2020-03-31', 2]], { maxGap: 60 });
  // 60 days at 1 (1 Jan to 29 Feb), 31 days at 2 (March): (60 + 62) / 91
  assert.equal(q['2020-Q1'], Math.round((122 / 91) * 1000) / 1000);
  assert.deepEqual(dailyToQuarterly([['2020-01-01', 1], ['2020-03-31', 1]], { maxGap: 7 }), {});
  assert.deepEqual(monthlyToQuarterly({ '2020-01': 1, '2020-02': 2, '2020-03': 3, '2020-04': 1 }), { '2020-Q1': 2 });
});

test('RBA A2: target ranges use the middle; the first change is the one stated', () => {
  const csv = 'Title,Change,New\nSeries ID,ARBAMPCCCR,ARBAMPCNCRT\n23-Jan-1990,-0.50 to -1.00,17.00 to 17.50\n15-Feb-1990,-0.50,16.50 to 17.00\n04-Nov-2026,+0.25,4.85\n';
  assert.deepEqual(parseRbaA2(csv), [
    { date: '1990-01-23', rate: 17.25, change: -0.75 },
    { date: '1990-02-15', rate: 16.75, change: -0.5 },
    { date: '2026-11-04', rate: 4.85, change: -11.9 },
  ]);
});

test('euro members: own rate before joining, the ECB rate after', () => {
  const s = euroSplice('GR', { '2000-Q4': 6, '2001-Q1': 5 }, { '2000-Q4': 4.75, '2001-Q1': 4.5 });
  assert.deepEqual(s, { '2000-Q4': 6, '2001-Q1': 4.5 });
  assert.deepEqual(toSeries({ '2000-Q1': 1, '2000-Q3': 2 }), { first: '2000-Q1', values: [1, null, 2] });
});

test('rate checks: range from 2000, and revisions against the last good file', () => {
  assert.equal(rateErrors('X', { first: '1990-Q1', values: [500, ...Array(40).fill(3)] }).length, 0);
  assert.equal(rateErrors('X', { first: '2000-Q1', values: [500, ...Array(40).fill(3)] }).length, 1);
  const prev = { first: '2000-Q1', values: Array(10).fill(3) };
  assert.equal(rateErrors('X', { first: '2000-Q1', values: [4, ...Array(9).fill(3)] }, prev).length, 1);
});
