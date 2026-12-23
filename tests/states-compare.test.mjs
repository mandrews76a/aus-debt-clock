import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stateRows, STATE_MEASURES } from '../js/states.js';
import { parseState, serializeState, toggleSelection, summarySentence, barRows, groupMembers, valueAt } from '../js/compare.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const states = load('states');
const pop = load('population');
const imf = load('imf');
const fx = load('fx');

test('state data: one measure, one date, all eight jurisdictions', () => {
  assert.equal(states.states.length, 8);
  for (const s of states.states) {
    assert.equal(s.asAt, '2027-06-30');
    assert.ok(s.source && s.sourceUrl && s.lastChecked, s.code);
  }
  const qld = states.states.find((s) => s.code === 'QLD');
  assert.equal(qld.netDebt, 51329000000); // not the $147.8b borrowings figure
  const nt = states.states.find((s) => s.code === 'NT');
  assert.equal(nt.netDebt, 9944600000); // general government, not the $12.56b non-financial public sector figure
  assert.equal(states.states.find((s) => s.code === 'ACT').netDebt, 12483400000);
});

test('a state with no figure is listed last as "Data unavailable"', () => {
  const partial = { ...states, states: states.states.map((s) => (s.code === 'ACT' ? { ...s, netDebt: null } : s)) };
  for (const key of Object.keys(STATE_MEASURES)) {
    const { rows } = stateRows(partial, pop, key);
    assert.equal(rows.at(-1).code, 'ACT');
    assert.equal(rows.at(-1).label, 'Data unavailable');
    assert.equal(rows.at(-1).widthPct, 0);
  }
});

for (const key of Object.keys(STATE_MEASURES)) {
  test(`state rows for "${key}" are sorted by that measure and labelled for it`, () => {
    const { heading, rows } = stateRows(states, pop, key);
    assert.equal(heading, STATE_MEASURES[key].heading);
    const vals = rows.filter((r) => r.value != null).map((r) => r.value);
    assert.deepEqual(vals, [...vals].sort((a, b) => b - a));
    assert.equal(rows[0].widthPct, 100);
    for (const r of rows.filter((r) => r.value == null)) assert.equal(r.label, 'Data unavailable');
  });
}

test('state per-person and per-taxpayer values match a hand calculation', () => {
  const nsw = (k) => stateRows(states, pop, k).rows.find((r) => r.code === 'NSW').value;
  // 129,348m / 8,681,330 people = $14,899.56 ; / 4,043,818 taxable individuals = $31,986.6
  assert.ok(Math.abs(nsw('perPerson') - 14899.56) < 0.01);
  assert.ok(Math.abs(nsw('perTaxpayer') - 31986.6) < 0.1);
  // 129,348m / 907,428m GSP = 14.254%
  assert.ok(Math.abs(nsw('pctEconomy') - 14.254) < 0.001);
});

test('compare: URL state round-trips and rejects unknown codes', () => {
  const s = parseState('?m=perPerson&cmp=usa,MAE,NOPE,AUS&y=2026', imf);
  assert.deepEqual(s, { measure: 'perPerson', selected: ['USA', 'MAE'], year: 2026 });
  assert.deepEqual(parseState(`?${serializeState(s)}`, imf), s);
  assert.deepEqual(parseState('', imf).selected, ['MAE']);
});

test('compare: selection is capped at five and Australia cannot be removed', () => {
  let sel = [];
  for (const c of ['MAE', 'G20', 'EU', 'EURO', 'ADVEC']) sel = toggleSelection(sel, c).selected;
  const r = toggleSelection(sel, 'USA');
  assert.equal(r.selected.length, 5);
  assert.match(r.error, /up to 5/);
  assert.deepEqual(toggleSelection(sel, 'AUS').selected, sel);
});

test('compare: per person converts USD to AUD at the dated RBA rate (hand-worked)', { skip: imf.release !== 'World Economic Outlook (October 2026)' }, () => {
  // Australia 2026: 52.6% x US$75,172.49 GDP per person = US$39,541 -> / 0.6483 = A$60,992
  const v = valueAt(imf, fx, 'perPerson', 'AUS', 2026);
  assert.equal(imf.series.perPersonUsd.AUS[imf.years.indexOf(2026)], 39541);
  assert.ok(Math.abs(v - 39541 / 0.6483) < 0.01);
});

test('compare: summary sentence is neutral and generated from the data', { skip: imf.release !== 'World Economic Outlook (October 2026)' }, () => {
  const s = summarySentence(imf, fx, 'debt', 2026, ['MAE']);
  assert.equal(s, "In 2026, Australia's government debt is 52.6% of its economy, compared with 123.9% for the G7.");
  assert.doesNotMatch(s, /only|just|massive|huge|better|worse/i);
});

test('compare: bars are sorted with Australia always present', () => {
  const rows = barRows(imf, fx, 'debt', 2026, ['USA', 'NZL']);
  assert.deepEqual(rows.map((r) => r.code), ['USA', 'NZL', 'AUS']);
});

test('compare: group members include rank for Australia', () => {
  const g = groupMembers(imf, fx, 'debt', 2026, 'MAE');
  assert.equal(g.auIsMember, false);
  assert.match(g.rankText, /would rank 8th highest of 8/);
});

// ---------- phase 4 ----------
import { personalShare } from '../js/personal.js';
const federal = load('federal');
const history = load('history');
const spending = load('spending');

test('personal share matches a hand-worked example', () => {
  // $100,000 / $1,295,674,406,714 national taxable income = 7.7180e-8
  //   x $29,011m interest           = $2,239.07
  //   x $584,453m federal net debt  = $45,108.01
  // NSW: $100,000 / $417,911,448,036 = 2.39285e-7 x $129,348m = $30,951.05
  const r = personalShare(100000, 'NSW', { federal, states, pop });
  assert.ok(Math.abs(r.interest - 2239.07) < 0.01, r.interest);
  assert.ok(Math.abs(r.federalNetDebt - 45108.01) < 0.01, r.federalNetDebt);
  assert.ok(Math.abs(r.stateNetDebt - 30951.05) < 0.01, r.stateNetDebt);
  assert.ok(Math.abs(r.totalNetDebt - (r.federalNetDebt + r.stateNetDebt)) < 1e-6);
});

test('personal share: unavailable state debt and bad input are handled', () => {
  const partial = { ...states, states: states.states.map((s) => (s.code === 'ACT' ? { ...s, netDebt: null } : s)) };
  const r = personalShare(80000, 'ACT', { federal, states: partial, pop });
  assert.equal(r.stateNetDebt, null);
  assert.equal(r.totalNetDebt, null);
  assert.ok(r.federalNetDebt > 0);
  assert.ok(personalShare(0, 'NSW', { federal, states, pop }).error);
  assert.ok(personalShare(NaN, 'NSW', { federal, states, pop }).error);
});

test('state taxable incomes plus overseas add up to the national total', () => {
  const sum = Object.values(pop.states).reduce((a, s) => a + s.taxableIncome, 0);
  assert.equal(sum + 4875311895, pop.taxableIncome.value); // overseas residents: ATO Table 2A
});

test('history: continuous financial years, estimates flagged, matches MYEFO 2025-26', () => {
  const ys = history.rows.map((r) => Number(r.year.slice(0, 4)));
  ys.forEach((y, i) => i && assert.equal(y, ys[i - 1] + 1));
  const r = history.rows.find((x) => x.year === '2025-26');
  assert.deepEqual([r.grossPctGdp, r.netPctGdp, r.estimate], [33.1, 18.7, false]);
  assert.ok(history.rows.filter((x) => x.estimate).every((x) => x.year >= history.estimatesFrom));
  for (const e of history.events) assert.ok(history.rows.some((x) => x.year === e.year), e.year);
});

test('spending comparison: one year, one source, interest included and consistent', () => {
  assert.equal(spending.year, '2026-27');
  assert.equal(spending.items.filter((i) => i.isInterest).length, 1);
  assert.ok(spending.items.reduce((a, i) => a + i.value, 0) < spending.totalExpenses);
});
