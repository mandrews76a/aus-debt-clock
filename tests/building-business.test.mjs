// Building & population, Business, and the income, wealth and energy parts of Households.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { inTurn, waitMs, UA } from '../scripts/lib/download.mjs';
import { at, last, points, addQuarters, worldRows } from '../js/economy.js';
import { yearTotal, approvalsFinding, homesFinding, spendingFinding, peoplePerHome, yearlyAverageGrowth, fourQuarters } from '../js/building.js';
import { investmentFinding, insolvencyFinding, insolvencyChange } from '../js/business.js';
import { gapFinding, wealthFinding, energyFinding, upTo, nearest, yearPoints } from '../js/living.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const [building, business, living, economy] = ['building', 'business', 'living', 'economy'].map(load);
const s = (values, first = '2020-Q1') => ({ first, values });
const y = (values, first = 2010) => ({ first, values });

test('downloads carry no personal details, and one site is asked one file at a time', async () => {
  assert.doesNotMatch(UA, /mandrews|debt-clock|github|@/i);
  for (const f of fs.readdirSync(new URL('../scripts/', import.meta.url)).filter((x) => x.endsWith('.mjs') && x.startsWith('fetch'))) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8'), /'User-Agent': '[^']*(debt-clock|mandrews)/i, f);
  }
  let running = 0;
  let most = 0;
  const job = async () => { most = Math.max(most, ++running); await new Promise((r) => { setTimeout(r, 5); }); running--; };
  await Promise.all([1, 2, 3].map(() => inTurn('https://slow.test/x', job, { 'slow.test': 1 })));
  assert.equal(most, 1);
  await assert.rejects(inTurn('https://slow.test/x', async () => { throw new Error('no'); }, { 'slow.test': 1 }), /no/);
  assert.equal(await inTurn('https://slow.test/x', async () => 7, { 'slow.test': 1 }), 7, 'a failure must not block the next file');
  assert.deepEqual([waitMs('10'), waitMs(null), waitMs('9999')], [10000, 65000, 300000]);
});

test('building file: sources agree with each other', () => {
  const A = building.australia;
  const pop = building.measures.population.countries.AU;
  for (const { year, value } of yearPoints(pop)) {
    const q = at(A.people, `${year}-Q2`);
    if (q != null) assert.ok(Math.abs(q * 1000 / value - 1) < 0.02, `${year}: ${q} against ${value}`);
  }
  for (const { quarter: q, value } of points(peoplePerHome(A.people, A.homes))) if (value != null) assert.ok(value > 2 && value < 3.2, q);
  const share = building.measures.homeSpending.countries.AU;
  for (const { year, value } of yearPoints(share)) {
    const qs = [1, 2, 3, 4].map((n) => at(A.spending, `${year}-Q${n}`));
    if (qs.every((v) => v != null)) assert.ok(Math.abs(qs.reduce((a, b) => a + b, 0) / 4 - value) < 1, `${year}: ${value}`);
  }
});

test('business file: Australia counts companies, and investment without homes is less than all investment', () => {
  const M = business.measures;
  assert.ok(M.insolvencies.countries.AU && !M.insolvencies.countries.AU.allBusinesses);
  const ours = yearPoints(M.investment.countries.AU).at(-1).value;
  assert.ok(ours > at(business.australia.share, last(business.australia.share)) && ours < 30);
});

test('living file: shares make sense, and the all-prices index matches the one used elsewhere', () => {
  const M = living.measures;
  for (const k of ['incomeGap', 'lowIncome', 'topWealth', 'bottomWealth', 'energy', 'prices']) assert.ok(M[k].countries.AU, k);
  for (const [c, t] of Object.entries(M.topWealth.countries)) for (const p of yearPoints(t)) {
    const b = M.bottomWealth.countries[c]?.values[p.year - M.bottomWealth.countries[c].first];
    if (b != null) assert.ok(p.value > b && p.value + b < 100, `${c} ${p.year}`);
  }
  assert.ok(M.energy.countries.AU.values.at(-1) != null && economy.generatedAt);
});

test('building headlines', () => {
  const m = { first: '2024-01', values: [...Array(12).fill(10), ...Array(12).fill(12)] };
  assert.equal(yearTotal(m).values[10], null);
  assert.equal(yearTotal(m).values[11], 120);
  assert.equal(yearTotal({ first: '2024-01', values: [...Array(11).fill(1), null, 1] }).values.at(-1), null);
  assert.match(approvalsFinding(m).headline, /About 144,000 private homes were approved in the year to December 2025/);
  assert.match(approvalsFinding(m).detail, /20\.0% more than the year before\. It is the most/);
  assert.match(approvalsFinding({ ...m, values: [...m.values].reverse() }).detail, /16\.7% fewer .*most in any 12 months was about 144,000, in the year to December 2024/);
  const slow = homesFinding(s([1000, 1000, 1000, 1000, 1020]), s([400, 400, 400, 400, 404]));
  assert.match(slow.headline, /homes grew more slowly than the number of people over the year$/);
  assert.match(slow.detail, /Homes grew 1\.0% and people 2\.0% over the year to the March quarter 2021\. There were 2\.52 people for each home, compared with 2\.50/);
  assert.match(homesFinding(s([100, 100, 100, 100, 101]), s([40, 40, 40, 40, 42])).headline, /faster than/);
  assert.match(homesFinding(s([100, 100, 100, 100, 101]), s([50, 50, 50, 50, 50.5])).headline, /both grew 1\.0% over the year$/);
  assert.match(homesFinding(s([100, 100, 100, 100, 101]), s([50, 50, 50, 50, 50.5])).detail, /^That is for the year to the March quarter 2021\. There were/);
  assert.match(spendingFinding(s([5, 5, 5, 5, 5.04])).detail, /the same as a year earlier/);
  assert.equal(Math.round(yearlyAverageGrowth(y([100, ...Array(9).fill(110), 121.9]), 10).values.at(-1) * 10) / 10, 2);
  assert.equal(yearlyAverageGrowth(y([1, 2]), 10), null);
  assert.equal(fourQuarters(s([1, 2, 3])), null);
  assert.equal(fourQuarters(s([1, 2, 3, 6])).values.at(-1), 3);
  assert.equal(fourQuarters(s([1, 2, 3, 6]), 'sum').values.at(-1), 12);
});

test('business headlines', () => {
  assert.match(investmentFinding(s([12, 12, 12, 12, 13]), s([1, 1, 1, 1, -4])).headline, /13\.0% of the economy in the March quarter 2021$/);
  assert.match(investmentFinding(s([12, 12, 12, 12, 13]), s([1, 1, 1, 1, -4])).detail, /^That is up from 12\.0% a year earlier\. After inflation, it fell 4\.0%/);
  const f = s([100, 100, 100, 100, 150, 150, 150, 150]);
  assert.match(insolvencyFinding(f).headline, /^600 companies became insolvent in the year to the December quarter 2021/);
  assert.match(insolvencyFinding(f).detail, /50\.0% more than the year before\. It is the most in any four quarters since these figures begin in 2020/);
  assert.match(insolvencyFinding(s([...f.values].reverse())).detail, /33\.3% fewer .*The most in any four quarters was 600/);
  assert.equal(insolvencyChange(f).values.at(-1), 50);
});

test('income, wealth and energy headlines', () => {
  assert.match(gapFinding(y([4.4, null, 4.3]), y([12, null, 12])).headline, /had 4\.3 times the income of someone near the bottom in 2012/);
  assert.match(gapFinding(y([4.4, null, 4.3]), y([12, null, 12])).detail, /down from 4\.4 times in 2010\. 12\.0% of people .* the same as in 2010/);
  assert.match(wealthFinding(y([45, 47.4]), y([5, 3.9])).detail, /up from 45\.0% in 2010\. The 40% with the least wealth held 3\.9%/);
  const flat = s(Array(45).fill(100));
  const up = s([...Array(44).fill(100), 110]);
  assert.match(energyFinding(up, flat).headline, /Energy prices rose 10\.0% over the year to the March quarter 2031/);
  assert.match(energyFinding(up, flat).detail, /Prices overall did not change\. Over 10 years, energy prices rose 10\.0%/);
  assert.equal(addQuarters('2020-Q1', 44), '2031-Q1');
});

test('a country that reports late can be left out instead of holding everyone back', () => {
  const areas = { countries: { AU: { name: 'Australia' }, GB: { name: 'United Kingdom' }, US: { name: 'United States' } }, groups: {} };
  const all = { AU: s([1, 2, 3, 4, 5]), US: s([1, 2, 3, 4]), GB: s([1, 2]) };
  const period = (o) => worldRows(areas, ['GB', 'US'], (c) => all[c], o).period;
  assert.equal(period(), '2020-Q2');
  assert.equal(period({ maxLag: 1 }), '2020-Q4');
});

test('countries are compared in the same year, or the year used is recorded', () => {
  assert.deepEqual(upTo(y([1, 2, 3]), 2011).values, [1, 2]);
  assert.equal(upTo(y([1]), 2009), null);
  assert.deepEqual(nearest(y([1, null, 3]), 2011, 2), { first: 2011, values: [1], from: 2010 });
  assert.equal(nearest(y([1]), 2020, 2), null);
  assert.equal(nearest(undefined, 2020, 2), null);
});
