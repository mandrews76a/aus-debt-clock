// Every version of every generated finding sentence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  debtNowFinding, perPersonFinding, spendingFinding, stateFinding, pairFinding, compareFinding,
  moneyFinding, moneyCompareFinding, compareAllFinding,
} from '../js/findings.js';
import { pandemicSentence, pandemicCheck, compareAll } from '../js/money-prices.js';
import { stateRows, STATE_MEASURES } from '../js/states.js';
import { compareRows } from '../js/money.js';

const load = (f) => JSON.parse(fs.readFileSync(`data/${f}.json`, 'utf8'));
const fed = (a, b) => ({ figures: { grossDebtActual: { value: a, asAt: '2026-12-04' }, grossDebtForecast: { value: b, asAt: '2027-06-30' } } });

test('debt now: rise, fall, steady', () => {
  assert.equal(debtNowFinding(fed(1008.9e9, 1026e9)).text, 'Federal gross debt is forecast to rise to $1.026 trillion by 30 June 2027');
  assert.equal(debtNowFinding(fed(1026e9, 1008.9e9)).text, 'Federal gross debt is forecast to fall to $1.009 trillion by 30 June 2027');
  assert.equal(debtNowFinding(fed(1000e9, 1003e9)).text, 'Federal gross debt is forecast to stay at about $1.003 trillion until 30 June 2027');
  assert.equal(debtNowFinding(null), null);
  assert.equal(debtNowFinding(load('federal')).kind, 'rise');
});

test('per person: with and without taxpayers', () => {
  assert.equal(perPersonFinding(35861, 76420).text, 'Federal gross debt is about $35,900 for every person, or $76,400 for every taxpayer');
  assert.equal(perPersonFinding(35861, null).text, 'Federal gross debt is about $35,900 for every person in Australia');
  assert.equal(perPersonFinding(null, 1), null);
});

test('interest vs spending: most, least, between', () => {
  const sp = (vals) => ({ year: '2026-27', items: vals.map(([label, value, isInterest]) => ({ label, value, isInterest })) });
  assert.equal(spendingFinding(sp([['Health', 1], ['Public debt interest', 5, true]])).text, 'Federal debt interest is estimated to cost more than any of these spending areas');
  assert.equal(spendingFinding(sp([['Health', 9], ['Public debt interest', 5, true]])).text, 'Federal debt interest is estimated to cost less than any of these spending areas');
  assert.equal(spendingFinding(load('spending')).text, 'Federal debt interest is estimated to cost less than defence but more than fuel and energy');
  assert.equal(spendingFinding({ items: [] }), null);
});

test('states: every measure, with the real data', () => {
  const states = load('states');
  const pop = load('population');
  const got = Object.keys(STATE_MEASURES).map((m) => stateFinding(m, stateRows(states, pop, m).rows).text);
  assert.deepEqual(got, [
    'Victoria owes the most of any state or territory',
    'The Northern Territory owes the most per person of any state or territory',
    'The Northern Territory owes the most per taxpayer of any state or territory',
    'The Northern Territory owes the most relative to the size of its economy',
  ]);
  assert.equal(stateFinding('total', [{ name: 'X', value: null }]), null);
});

test('World, one place: every band and every budget case', () => {
  const f = (a, b) => pairFinding('debt', a, b, 'the G7');
  assert.equal(f(52.6, 123.9), "Australia's government debt is less than half the G7's, relative to the size of its economy");
  assert.equal(f(80, 100), "Australia's government debt is lower than the G7's, relative to the size of its economy");
  assert.equal(f(100, 100), "Australia's government debt is about the same as the G7's, relative to the size of its economy");
  assert.equal(f(150, 100), "Australia's government debt is higher than the G7's, relative to the size of its economy");
  assert.equal(f(250, 100), "Australia's government debt is more than double the G7's, relative to the size of its economy");
  assert.equal(pairFinding('perPerson', 30000, 60000, 'Japan'), "Australia's government debt per person is lower than Japan's");
  assert.equal(pairFinding('interest', 2, 2, 'the United States'), "Australia's interest bill is about the same as the United States', relative to the size of its economy");
  const b = (a, o) => pairFinding('balance', a, o, 'the G7');
  assert.equal(b(-1, -4), "Australia's budget deficit is smaller than the G7's, relative to the size of its economy");
  assert.equal(b(-4, -1), "Australia's budget deficit is larger than the G7's, relative to the size of its economy");
  assert.equal(b(-2, -2.1), "Australia's budget deficit is about the same size as the G7's, relative to the size of its economy");
  assert.equal(b(1, -2), 'Australia has a budget surplus, while the G7 has a deficit');
  assert.equal(b(-1, 2), 'Australia has a budget deficit, while the G7 has a surplus');
  assert.equal(b(2, 1), "Australia's budget surplus is larger than the G7's, relative to the size of its economy");
  assert.equal(b(0, 0), 'Australia and the G7 both have balanced budgets');
});

test('World, several places or none, with the real data', () => {
  const imf = load('imf');
  const fx = load('fx');
  assert.equal(compareFinding(imf, fx, 'debt', 2026, ['MAE']).text, "Australia's government debt is less than half the G7's, relative to the size of its economy");
  assert.match(compareFinding(imf, fx, 'debt', 2026, ['MAE', 'G20', 'NZL']).text, /^Australia's government debt is the (\d+(st|nd|rd|th) )?(highest|lowest) of the 4 shown, relative to the size of each economy$/);
  assert.equal(compareFinding(imf, fx, 'debt', 2026, []).text, "Australia's government debt is 52.6% of GDP in 2026");
  assert.equal(compareFinding(imf, fx, 'debt', 1900, ['MAE']), null);
  const gap = { years: [2026], entities: {}, series: { net: { AUS: [34], G20: [null] } } };
  assert.equal(compareFinding(gap, {}, 'net', 2026, ['G20']).text, "Australia's net debt is 34.0% of GDP in 2026; there is no figure for the G20 for that year");
  assert.equal(pairFinding('debt', 50, 120, 'advanced economies'), "Australia's government debt is less than half advanced economies', relative to the size of its economy");
  // rank wording
  const fake = { years: [2026], series: { debt: { AUS: [50], A: [10], B: [20], C: [60], D: [70] } } };
  const r = (sel) => compareFinding(fake, {}, 'debt', 2026, sel).text.replace(/^Australia's government debt is | of the.*$/g, '');
  assert.equal(r(['A', 'B']), 'the highest');
  assert.equal(r(['C', 'D']), 'the lowest');
  assert.equal(r(['A', 'C', 'D']), 'the 3rd highest'.replace('3rd highest', '2nd lowest'));
  assert.equal(r(['A', 'B', 'C']), 'the 2nd highest');
});

test('money headline: grew, fell, did not change', () => {
  assert.equal(moneyFinding({ name: 'Broad money', growth: 5.8, month: '2026-11' }).text, 'Broad money grew 5.8% in the 12 months to November 2026');
  assert.equal(moneyFinding({ name: 'M1', growth: -2.04, month: '2026-11' }).text, 'M1 fell 2.0% in the 12 months to November 2026');
  assert.equal(moneyFinding({ name: 'M1', growth: 0.04, month: '2026-11' }).text, 'M1 did not change in the 12 months to November 2026');
  assert.equal(moneyFinding({ growth: null }), null);
});

test('money comparison: every version', () => {
  const rows = (au, ...o) => [{ isAustralia: true, value: au }, ...o.map(([code, name, value]) => ({ code, name, value }))];
  assert.equal(moneyCompareFinding('growth', rows(5, ['US', 'United States', 3])).text, 'Money grew faster in Australia than in the United States');
  assert.equal(moneyCompareFinding('growth', rows(2, ['US', 'United States', 3])).text, 'Money grew more slowly in Australia than in the United States');
  assert.equal(moneyCompareFinding('growth', rows(3, ['JP', 'Japan', 3])).text, 'Money grew about as fast in Australia as in Japan');
  assert.equal(moneyCompareFinding('growth', rows(9, ['US', 'x', 3], ['GB', 'y', 4])).text, 'Money grew faster in Australia than in all 2 other countries shown');
  assert.equal(moneyCompareFinding('growth', rows(1, ['US', 'x', 3], ['GB', 'y', 4])).text, 'Money grew more slowly in Australia than in all 2 other countries shown');
  assert.equal(moneyCompareFinding('growth', rows(3.5, ['US', 'x', 3], ['GB', 'y', 4], ['JP', 'z', 1])).text, 'Money grew faster in Australia than in 2 of the 3 other countries shown');
  assert.equal(moneyCompareFinding('pctGdp', rows(100, ['US', 'x', 80])).text, 'Australia has more money, relative to the size of its economy, than the United States');
  assert.equal(moneyCompareFinding('perPerson', rows(100, ['EA', 'Euro area', 200])).text, 'Australia has less money per person than the euro area');
  assert.equal(moneyCompareFinding('growth', rows(5, ['CN', 'China', null])).text, 'There is no figure for China to compare with Australia on this measure');
  assert.equal(moneyCompareFinding('growth', rows(5)), null);
  const money = load('money');
  const ctx = { imf: load('imf'), pop: load('population') };
  assert.ok(moneyCompareFinding('growth', compareRows(money, ['US', 'EA', 'GB'], 'growth', ctx).rows).text.startsWith('Money grew'));
});

test('compare all countries: every strength', () => {
  const R = (...s) => ({ ranked: s.map((k) => ({ result: { strength: k } })) });
  assert.equal(compareAllFinding(R('moderate', 'moderate', 'weak', 'none')).text, '2 of the 4 countries showed a moderate link between money growth and inflation');
  assert.equal(compareAllFinding(R('moderate', 'moderate', 'weak', 'none')).detail, 'No country showed a stronger link.');
  assert.equal(compareAllFinding(R('weak', 'none')).text, 'One of the 2 countries showed a weak link between money growth and inflation');
  assert.equal(compareAllFinding(R('strong', 'weak')).detail, '');
  assert.equal(compareAllFinding(R('strong', 'weak')).text, 'One of the 2 countries showed a strong link between money growth and inflation');
  assert.equal(compareAllFinding(R('moderate', 'moderate')).text, 'All 2 countries showed a moderate link between money growth and inflation');
  assert.equal(compareAllFinding(R('none', 'none')).text, 'None of the 2 countries showed a clear link between money growth and inflation');
  assert.equal(compareAllFinding({ ranked: [] }), null);
  assert.ok(compareAllFinding(compareAll(load('money-prices'), {})).text.includes('link between money growth and inflation'));
});

test('pandemic years: compare the numbers, not the labels', () => {
  assert.equal(pandemicSentence(0.23, 0.18), 'Leaving out 2020 to 2023 makes little difference: the correlation is 0.18 without those years, against 0.23 with them.');
  assert.equal(pandemicSentence(0.6, 0.25), 'Most of this link comes from the pandemic years. Without 2020 to 2023, the correlation falls from 0.60 to 0.25.');
  assert.equal(pandemicSentence(0.6, 0.35), 'Without 2020 to 2023 the link is weaker: the correlation falls from 0.60 to 0.35.');
  assert.equal(pandemicSentence(0.2, 0.45), 'Without 2020 to 2023 the link is stronger: the correlation rises from 0.20 to 0.45.');
  assert.equal(pandemicSentence(0.3, -0.2), 'Without 2020 to 2023 the link reverses: the correlation is −0.20 instead of 0.30.');
  assert.equal(pandemicSentence(-0.6, -0.2), 'Most of this link comes from the pandemic years. Without 2020 to 2023, the correlation falls from −0.60 to −0.20.');
  assert.equal(pandemicSentence(0.5, 0.25), 'Most of this link comes from the pandemic years. Without 2020 to 2023, the correlation falls from 0.50 to 0.25.');
  assert.equal(pandemicSentence(0.99, -0.04), 'Without 2020 to 2023 there is no clear link: the correlation is −0.04 instead of 0.99.');
  assert.equal(pandemicSentence(0.3, 0.1), 'Most of this link comes from the pandemic years. Without 2020 to 2023, the correlation falls from 0.30 to 0.10.');
  assert.equal(pandemicSentence(0.3, -0.1), 'Without 2020 to 2023 there is no clear link: the correlation is −0.10 instead of 0.30.');
  // Australia, since 2000, 12 months: the case that was wrong before.
  const au = load('money-prices').countries.AU;
  assert.match(pandemicCheck(au, { period: 'since2000', delay: 12 }).sentence, /^Leaving out 2020 to 2023 makes little difference/);
});
