import test from 'node:test';
import assert from 'node:assert/strict';
import { rbaYear } from '../js/format.js';
import fs from 'node:fs';
import * as H from '../js/house-links.js';
import { addQuarters } from '../js/link.js';
import { mergeQuery, HOUSING_KEYS, LINK_KEYS, HOUSING_PAGE_KEYS, ALL_KEYS } from '../js/url.js';
import { parseHousingState, serializeHousingState } from '../js/housing.js';
import {
  breakDates, regimes, dailyToQuarterly, monthlyToQuarterly, parseRbaA2, euroSplice, toSeries, rateErrors, parseTableE1, imfYearly, yearlyErrors, parseImfCoverage,
} from '../scripts/lib/house-links-build.mjs';

const load = (n) => JSON.parse(fs.readFileSync(`data/${n}.json`, 'utf8'));
const real = { housing: load('housing'), links: load('house-links'), money: load('money-prices'), history: load('history'), payments: load('federal-payments'), coverage: load('imf-coverage') };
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
  for (const code of ['AU', 'US', 'GB', 'DE', 'NZ']) for (const measure of H.MEASURE_ORDER) for (const period of H.PERIOD_ORDER) for (const delay of H.delaysFor(measure)) {
    const o = { measure, period, delay };
    const res = H.analyse(real, code, o);
    const f = H.finding(real, res, o).text;
    if (!res.available) { assert.match(f, /Data unavailable/); continue; }
    if (!res.enough || res.flat) continue;
    const name = code === 'AU' ? 'Australia' : code === 'US' ? 'the United States' : code === 'GB' ? 'the United Kingdom' : code === 'DE' ? 'Germany' : 'New Zealand';
    assert.ok(f.includes(`in ${name} `), f);
    const fy = res.yearKind === 'fy';
    const a = fy ? `${Number(res.first.slice(0, 4)) - 1}-${res.first.slice(2, 4)}` : res.first.slice(0, 4);
    const b = fy ? `${Number(res.last.slice(0, 4)) - 1}-${res.last.slice(2, 4)}` : res.last.slice(0, 4);
    assert.ok(f.startsWith(H.PERIODS[period].to ? `From ${a} to ${b}` : `Since ${a}`), f);
    const w = H.words(measure, { code });
    assert.ok(f.includes(res.strength === 'none' ? w.noun : w.event), f);
    assert.ok(f.includes(res.strength === 'none' ? H.delayAfterNoun(delay, res.yearly).trim() : H.delayBefore(delay, res.yearly)), f);
    if (H.isYearly(measure)) assert.match(H.resultLine(res), new RegExp(`from ${res.n} years.*one unusual year can change`), f);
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
  for (const s of [real.links.australia.cash, real.links.australia.cpi, ...Object.values(real.links.rates), ...Object.values(real.links.inflation)]) {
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
  const f = H.compareFinding(r.rows, 'rates', 12);
  assert.match(f.text, /^House price growth .* of 8 countries$/);
  assert.ok(!/highest|best|winner|explain/i.test(f.text + f.detail));
  // Every country is counted once, in the headline or on the line below.
  const fake = (...dirs) => H.compareFinding(dirs.map((d) => ({ available: true, res: d === 'few' ? { enough: false } : { enough: true, flat: false, direction: d } })), 'rates', 12);
  assert.deepEqual(fake('opposite', 'opposite', 'same', null, 'few'), { text: 'House price growth tended to be slower after rates rose in 2 and faster in 1 of 5 countries', detail: '1 showed no clear pattern. 1 had too little data for a reliable answer.' });
  assert.equal(fake(null, null).text, 'House price growth showed no clear pattern after rates rose in 2 of 2 countries');
  assert.equal(fake('few', 'few').text, 'None of the 2 countries has enough data for a reliable answer');
  assert.match(H.compareFinding([], 'rates', 12).text, /Data unavailable/);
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
  assert.equal(ex['hl-spending'].short, 'What governments spend in a year, compared with the size of the whole economy.');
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

// ---------- stage 2: yearly measures ----------
const yearlyData = (debtRows, extra = {}) => ({
  housing: {
    countries: { AU: { name: 'Australia', nominal: extra.house } },
    groups: {},
  },
  links: { australia: {}, euroJoin: {}, missing: {} },
  money: {},
  history: { rows: debtRows, source: 'test' },
  payments: { rows: [], source: 'test' },
});

test('yearly: made-up series with a known link score exactly 1.0 and -1.0 at a 1-year delay, with the right words', () => {
  // Debt changes over the financial year: alternating, so a 1-year delay is the only exact match.
  const n = 40;
  const change = Array.from({ length: n }, (_, i) => ((i * 7) % 5) - 2 + (i % 3) * 0.5);
  let lvl = 30;
  const rows = [{ year: '1970-71', estimate: false, grossPctGdp: lvl }];
  for (let i = 0; i < n; i++) { lvl += change[i]; rows.push({ year: `${1971 + i}-${String(72 + i).slice(-2)}`, estimate: false, grossPctGdp: Math.round(lvl * 1000) / 1000 }); }
  // An estimate row must never be used: make it wildly different.
  rows.push({ year: `${1971 + n}-${String(72 + n).slice(-2)}`, estimate: true, grossPctGdp: 500 });
  for (const sgn of [1, -1]) {
    // House price index whose growth to the June quarter of year t+1 = 2 + sgn × debt change in year t.
    const first = '1971-Q2';
    const values = [];
    let v = 100;
    for (let q = 0; q < (n + 3) * 4; q++) {
      const yearIdx = Math.floor(q / 4);
      if (q > 0 && q % 4 === 0) {
        const c = change[yearIdx - 2];
        const g = c == null ? 3 : 2 + sgn * c;
        v *= 1 + g / 100;
      }
      values.push(Math.round(v * 1e6) / 1e6);
    }
    const d = yearlyData(rows, { house: { first, values } });
    const o = { measure: 'debt', period: 'all', delay: 12 };
    const r = H.analyse(d, 'AU', o);
    assert.equal(r.r, sgn, `r at 1 year = ${r.r}`);
    assert.equal(r.unit, 'years');
    assert.ok(r.n >= 25);
    assert.equal(r.strength, 'strong');
    assert.equal(r.direction, sgn > 0 ? 'same' : 'opposite');
    const f = H.finding(d, r, o).text;
    assert.match(f, new RegExp(`usually been ${sgn > 0 ? 'faster' : 'slower'} in the year after federal debt rose as a share of the economy`));
    assert.match(H.resultLine(r), /one unusual year can change this result/);
    for (const other of [0, 24]) assert.ok(Math.abs(H.analyse(d, 'AU', { ...o, delay: other }).r ?? 0) < 0.99, `delay ${other}`);
    // The estimate (500% of GDP) never enters the result.
    assert.ok(!r.pairs.some((p) => Math.abs(p.x) > 100));
  }
});

test('yearly: financial years match house price growth to the June quarter; calendar years to December', () => {
  assert.equal(H.fyKey('2001-02'), '2002-Q2');
  assert.equal(H.calKey(2002), '2002-Q4');
  assert.equal(H.pointLabel('2002-Q2', { yearly: true, yearKind: 'fy' }), '2001-02');
  assert.equal(H.pointLabel('2002-Q4', { yearly: true, yearKind: 'cal' }), '2002');
  // Hand-worked: debt 20 -> 22.5 -> 21 (% of GDP): changes +2.5 then -1.5 percentage points.
  assert.deepEqual(H.change1y({ '2001-Q2': 20, '2002-Q2': 22.5, '2003-Q2': 21 }), { '2002-Q2': 2.5, '2003-Q2': -1.5 });
  // A gap stays a gap: no change across a missing year.
  assert.deepEqual(H.change1y({ '2001-Q4': 20, '2003-Q4': 25 }), {});
  assert.equal(H.comparedText('debt', 2.5), '+2.5 percentage points');
  assert.equal(H.comparedText('spending', -1), '−1.0 percentage point');
  // Real data: Australia's federal debt in 2020-21 compared with house price growth to the June quarter 2022 (1-year delay).
  const r = H.analyse(real, 'AU', { measure: 'debt', period: 'all', delay: 12 });
  const p = r.pairs.find((x) => x.xp === '2021-Q2');
  const hist = Object.fromEntries(real.history.rows.map((x) => [x.year, x.grossPctGdp]));
  assert.equal(Math.round(p.x * 10) / 10, Math.round((hist['2020-21'] - hist['2019-20']) * 10) / 10);
  assert.equal(p.yp, '2022-Q2');
  const idx = H.toMap(real.housing.countries.AU.nominal);
  assert.ok(Math.abs(p.y - (idx['2022-Q2'] / idx['2021-Q2'] - 1) * 100) < 1e-9);
});

test('yearly: no estimate or projection enters a result; 25 years needed; pandemic years by whole year', () => {
  const est = new Set(real.payments.rows.filter((x) => x.estimate).map((x) => H.fyKey(x.year)));
  const estD = new Set(real.history.rows.filter((x) => x.estimate).map((x) => H.fyKey(x.year)));
  for (const [m, e] of [['spending', est], ['debt', estD]]) for (const delay of H.DELAYS_YEARLY) {
    const r = H.analyse(real, 'AU', { measure: m, period: 'all', delay });
    assert.ok(r.pairs.every((p) => !e.has(p.xp)), `${m} ${delay}`);
  }
  const t = H.analyse(real, 'AU', { measure: 'debt', period: 'since2010' });
  assert.equal(t.enough, false);
  assert.match(H.finding(real, t, { measure: 'debt' }).text, /Too little data for a reliable answer: only \d+ years .* at least 25/);
  assert.equal(H.yearKeyInPandemic('2020-Q2'), true); // 2019-20 includes March and June 2020
  assert.equal(H.yearKeyInPandemic('2024-Q2'), true); // 2023-24 includes the second half of 2023
  assert.equal(H.yearKeyInPandemic('2024-Q4'), false);
  assert.equal(H.yearKeyInPandemic('2019-Q4'), false);
});

test('yearly: delays are same year, 1 year and 2 years; switching measure says when the delay changed', () => {
  assert.deepEqual(H.delaysFor('debt'), [0, 12, 24]);
  assert.equal(H.delayShort(12, true), '1 year');
  assert.equal(H.delayStatement(0, true), 'Delay: none. House price growth is compared with the measure in the same year.');
  assert.deepEqual(H.delayFor('spending', 18).delay, 12);
  assert.match(H.delayFor('spending', 18).notice, /1 year/);
  assert.equal(H.delayFor('spending', 24).notice, null);
  assert.equal(H.parseLinkState('?lm=debt&ld=6', real).delay, 12);
  assert.equal(H.parseLinkState('?lm=debt&ld=24', real).delay, 24);
});

test('debt and spending: federal for Australia, all levels for the G7 comparison, never mixed', () => {
  assert.equal(H.measureSeries(real, 'AU', 'debt').coverage, 'federal');
  assert.equal(H.measureSeries(real, 'AU', 'debt', { source: 'imf' }).coverage, 'mixed');
  const c = H.compareRows(real, ['G7'], { measure: 'spending' });
  for (const r of c.rows.filter((x) => x.available)) assert.equal(H.coverageFrom(r.m, '2000-Q1'), 'all', r.code);
  assert.ok(c.rows.every((r) => !r.euro));
  assert.match(H.measureNote('debt', H.measureSeries(real, 'AU', 'debt')), /^Federal only\..*economy shrinks/);
  assert.match(H.measureNote('spending', H.measureSeries(real, 'US', 'spending')), /^All levels of government\..*economy shrinks/);
  assert.match(H.measureSeries(real, 'SG', 'debt').reason, /Singapore/);
});

test('all five at a glance: fixed order, same years, 1-year delay, no ranking', () => {
  const g = H.glance(real, 'AU', { period: 'since2000' });
  assert.deepEqual(g.rows.map((r) => r.measure), H.MEASURE_ORDER);
  const ok = g.rows.filter((r) => r.available);
  for (const r of ok) assert.deepEqual(r.pairs.map((p) => p.xp), g.years);
  for (const r of ok) for (const p of r.pairs) assert.equal(p.yp, addQuarters(p.xp, 4));
  assert.ok(g.years.every((k) => k.endsWith('-Q2')));
  assert.match(H.glanceIntro(real, g), /can differ from the quarterly results/);
  const few = H.glance(real, 'AU', { period: 'since2010' });
  assert.equal(few.enough, false);
  assert.match(H.glanceIntro(real, few), /Too little data .* small charts show the figures without a label/);
  for (const r of few.rows) assert.doesNotMatch(H.glanceText(r, few, 'AU'), /link/);
  const nz = H.glance(real, 'NZ', {});
  assert.equal(nz.rows.find((r) => r.measure === 'money').available, false);
  assert.ok(nz.years.every((k) => k.endsWith('-Q4')));
  const text = JSON.stringify(g) + H.glanceIntro(real, g);
  assert.doesNotMatch(text, /explain|winner|best|strongest/i);
});

test('MYEFO Table E.1 text: payments as % of GDP, estimates marked', () => {
  const t = `2024-25          716,951        25.7          726,941               5.5       26.1             7,321            -9,990        -0.4
2025-26          764,358        26.0          786,612               4.3       26.8             7,408           -22,254        -0.8
2026-27 (e)      806,889        26.1          831,951               1.8       26.9             8,184           -25,062        -0.8`;
  assert.deepEqual(parseTableE1(t), [
    { year: '2024-25', estimate: false, paymentsPctGdp: 26.1 },
    { year: '2025-26', estimate: false, paymentsPctGdp: 26.8 },
    { year: '2026-27', estimate: true, paymentsPctGdp: 26.9 },
  ]);
  const rows = real.payments.rows;
  assert.equal(rows[0].year, '1970-71');
  assert.equal(rows.find((r) => r.year === '2020-21').paymentsPctGdp, 31.2);
  assert.equal(rows.find((r) => r.year === '1991-92').paymentsPctGdp, 25.5);
  assert.equal(real.payments.estimatesFrom, '2026-27');
});

test('IMF yearly series: every year kept, gaps as null, only wanted economies', () => {
  const out = imfYearly({ AUS: { 1999: 10, 2000: 11, 2002: 12.345 }, ZZZ: { 2000: 1 } }, { AUS: 'AU' }, ['AU'], { from: 1960 });
  assert.deepEqual(out, { AU: { first: 1999, values: [10, 11, null, 12.35] } });
  assert.deepEqual(yearlyErrors('x', { first: 2000, values: [500] }, null).length, 2);
});

test('"Compare with house prices" links open the tool with the right measure and say what differs', () => {
  const page = (f) => fs.readFileSync(f, 'utf8');
  const want = [
    ['money.html', 'money-house-link', 'money', /same 12-month growth/],
    ['money.html', 'prices-house-link', 'inflation', /same consumer price figures/],
    ['debt.html', 'history-house-link', 'debt', /change each financial year, not the total/],
    ['debt.html', 'spending-house-link', 'spending', /not interest alone/],
    ['world.html', 'world-house-link', 'debt', /all levels of government/],
  ];
  for (const [file, id, measure, note] of want) {
    const m = page(file).match(new RegExp(`<p class="house-link"><a class="compare-link" id="${id}" href="housing\\.html\\?lm=${measure}#hl-(main|world)">Compare with house prices</a> <span class="small-note">([^<]+)</span>`));
    assert.ok(m, `${file} ${id}`);
    assert.match(m[2], note, id);
    assert.equal(H.parseLinkState(`?lm=${measure}`, real).measure, measure);
  }
});

// ---------- which levels of government, and which year ----------
test('IMF coverage file: last central-only year, switch year, no figures ignored, one switch only', () => {
  const head = 'country,isocode,ifscode,year,GG_budg,GG_debt,rev,exp,ie,prim_exp,pb,d,rltir,rgc';
  const row = (iso, y, b, d, exp, debt) => `"Test, ${iso}",${iso},1,${y},${b},${d},,${exp},,,,${debt},,`;
  const csv = [head, row('AAA', 1959, 0, 0, 1, 1), row('AAA', 1990, 1, 0, 20, 30), row('AAA', 1991, 1, 0, 20, ''), row('AAA', 1992, 1, 1, 21, 40),
    row('BBB', 1990, 0, 0, 10, 10), row('BBB', 1991, 0, 0, 10, 10)].join('\n');
  assert.deepEqual(parseImfCoverage(csv, { AAA: 'AA', BBB: 'BB' }, ['AA', 'BB']), {
    debt: { AA: { centralTo: 1990, switchYear: 1992 }, BB: { centralTo: 'latest', switchYear: null } },
    spending: { BB: { centralTo: 'latest', switchYear: null } },
  });
  assert.throws(() => parseImfCoverage(`${csv}\n${row('AAA', 1993, 1, 0, 1, 1)}`, { AAA: 'AA' }, ['AA']), /more than once/);
  assert.throws(() => parseImfCoverage('a,b\n1,2', {}, []), /no column/);
});

test('coverage: no change is calculated across a switch from central government to all levels', () => {
  const m = H.measureSeries(real, 'AU', 'debt', { source: 'imf' });
  assert.equal(m.coverage, 'mixed');
  assert.ok(m.level['1988-Q4'] != null && m.level['1989-Q4'] != null);
  assert.equal(m.x['1989-Q4'], undefined);
  assert.ok(m.x['1988-Q4'] != null && m.x['1990-Q4'] != null);
  // Every switch in the file, both measures.
  for (const k of ['debt', 'spending']) for (const [c, v] of Object.entries(real.coverage[k])) {
    if (!v.switchYear) continue;
    const s = H.measureSeries(real, c, k, { source: 'imf' });
    if (s.available) assert.equal(s.x[H.imfKey(v.switchYear, H.reportingYear(real, c))], undefined, `${k} ${c}`);
  }
});

test('coverage labels: only what the period shows, never "all levels" for central government figures', () => {
  const s = (c, k = 'debt') => H.measureSeries(real, c, k, { source: 'imf' });
  assert.equal(H.coverageLabel(s('AU')), 'Central government only to 1988, then all levels of government');
  assert.equal(H.coverageLabel(s('AU'), '2000-Q1'), 'All levels of government');
  for (const [c, k] of [['KR', 'debt'], ['KR', 'spending'], ['MA', 'debt'], ['HK', 'spending'], ['ZA', 'debt']]) assert.equal(H.coverageLabel(s(c, k), '2000-Q1'), 'Central government only', `${c} ${k}`);
  assert.equal(H.coverageLabel(s('US')), 'All levels of government');
  const note = (sel, o) => { const c = H.compareRows(real, sel, { measure: 'debt', ...o }); return H.coverageNote(real, c.rows, { period: o?.period, end: c.end }); };
  assert.match(note(['G7']), /for every country shown, including Australia\./);
  const g20 = note(['G20']);
  assert.match(g20, /except where listed here\. Central government only: [^.]*Korea[^.]*South Africa/);
  assert.match(g20, /change in what is counted: [^.]*Brazil \(2000\)/);
  assert.match(g20, /India \(April to March\)/);
  assert.match(note(['G7'], { period: 'all' }), /earlier years: Australia to 1988/);
  // Without the coverage file nothing is guessed.
  const none = H.measureSeries({ ...real, coverage: null }, 'US', 'debt');
  assert.equal(none.available, false);
  assert.match(none.reason, /Data unavailable/);
  assert.equal(H.measureSeries({ ...real, coverage: null }, 'AU', 'debt').available, true);
});

test('reporting years: house prices are matched to the quarter each country\'s year ends in', () => {
  const lvl = (c) => H.measureSeries(real, c, 'debt', { source: 'imf' });
  const at = (c, y) => { const s = real.links.debt[c]; return s.values[y - s.first]; };
  assert.equal(lvl('IN').level['2021-Q1'], at('IN', 2020)); // April 2020 to March 2021
  assert.equal(lvl('HK').level['2021-Q1'], at('HK', 2020));
  assert.equal(lvl('TH').level['2020-Q3'], at('TH', 2020)); // October 2019 to September 2020
  assert.equal(lvl('US').level['2020-Q4'], at('US', 2020));
  assert.equal(H.pointLabel('2021-Q1', lvl('IN')), '2020-21');
  assert.equal(H.pointLabel('2020-Q3', lvl('TH')), '2019-20');
  const r = H.analyse(real, 'IN', { measure: 'debt', period: 'all', delay: 12 });
  assert.ok(r.n > 0 && r.pairs.every((p) => p.xp.endsWith('-Q1') && p.yp === addQuarters(p.xp, 4)));
  // Compared side by side: the same IMF year for everyone, and nobody loses a year to another's calendar.
  const c = H.compareRows(real, ['IN', 'TH', 'US'], { measure: 'debt', period: 'since2000', delay: 12 });
  const last = Object.fromEntries(c.rows.map((x) => [x.code, x.res.last]));
  assert.deepEqual(last, { AU: '2025-Q4', IN: '2026-Q1', TH: '2025-Q3', US: '2025-Q4' });
  assert.equal(c.end, '2025-Q4');
  const g = H.glance(real, 'IN', { period: 'all' });
  assert.ok(g.years.length && g.years.every((k) => k.endsWith('-Q1')));
  assert.match(H.glanceIntro(real, g), /financial years to March/);
});

test('comparison rows carry the IMF series they describe, Australia included', () => {
  const au = H.compareRows(real, ['G7'], { measure: 'debt' }).rows[0];
  assert.equal(au.code, 'AU');
  assert.ok(Object.keys(au.m.x).every((k) => k.endsWith('-Q4')));
});

test('advertised home loan rate: no Canstar figures are stored, and old links say it is unavailable', () => {
  const h = real.links.australia.homeLoan;
  assert.equal(h.status, 'unavailable');
  assert.ok(!('values' in h));
  for (const f of fs.readdirSync(new URL('../data/', import.meta.url))) assert.doesNotMatch(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'), /FILRHLBVS/, f);
  const s = H.parseLinkState('?lr=homeLoan', real);
  assert.deepEqual([s.rate, s.country, s.notice], ['homeLoan', 'AU', null]);
  const res = H.analyse(real, 'AU', s);
  assert.equal(res.available, false);
  assert.match(H.finding(real, res, s).text, /Data unavailable\. The advertised home loan rate uses data owned by Canstar/);
  assert.equal(H.hasMeasure(real, 'AU', 'rates', { rate: 'cash' }), true);
});

test('Reserve Bank credits give the year', () => {
  assert.equal(rbaYear('RBA H5 GLFSURSA (ABS); RBA Table G1', '2026-12-30'), 'RBA 2026, H5 GLFSURSA (ABS); RBA 2026, Table G1');
  assert.equal(rbaYear('the RBA says', '2026-12-30'), 'the RBA says');
  for (const f of ['building', 'business', 'economy', 'house-links', 'households', 'trade']) {
    const d = JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
    assert.match(d.sources.rba.credit, /^Source: RBA 20\d\d; /, f);
  }
});
