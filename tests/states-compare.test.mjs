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

test('compare: per person converts USD to AUD at the dated BIS rate (hand-worked)', { skip: imf.release !== 'World Economic Outlook (October 2026)' }, () => {
  // Australia 2026: 52.6% x US$75,172.49 GDP per person = US$39,541 -> / 0.6482 = A$61,001
  const v = valueAt(imf, fx, 'perPerson', 'AUS', 2026);
  assert.equal(imf.series.perPersonUsd.AUS[imf.years.indexOf(2026)], 39541);
  assert.ok(Math.abs(v - 39541 / 0.6482) < 0.01);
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
import { personalShare, incomeTax } from '../js/personal.js';
const federal = load('federal');
const history = load('history');
const spending = load('spending');

const rules = load('personal-tax');
const { receipts } = load('budget');
const share = (income, code = 'NSW', more = {}) => personalShare(income, code, { federal, states, pop, rules, receipts, ...more });
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a}, expected ${b}`);

test('income tax and Medicare levy match hand-worked figures', { skip: rules.year !== '2026-27' }, () => {
  assert.equal(incomeTax(18000, rules), 0);
  // $45,000: 15% of $26,800 = $4,020, less offset ($700 - 5% of $7,500 = $325), plus 2% levy $900
  near(incomeTax(45000, rules), 4595);
  // $80,000: $4,020 + 30% of $35,000 = $14,520; no offset left; plus levy $1,600
  near(incomeTax(80000, rules), 16120);
  // $200,000: $51,370 + 45% of $10,000 = $55,870; plus levy $4,000
  near(incomeTax(200000, rules), 59870);
});

test('income tax: every threshold', { skip: rules.year !== '2026-27' }, () => {
  const noLevy = { ...rules, medicareLevy: { rate: 0, threshold: 0, phaseInRate: 0 } };
  // Base amounts published for the start of each bracket (the offset has run out by $135,000)
  near(incomeTax(45000, noLevy) + 325, 4020);
  near(incomeTax(135000, noLevy), 31020);
  near(incomeTax(190000, noLevy), 51370);
  // The offset clears all tax up to $18,200 + $700 / 15% = $22,866
  assert.equal(incomeTax(22866, rules), 0);
  assert.ok(incomeTax(22870, rules) > 0);
  near(incomeTax(37500, noLevy), 19300 * 0.15 - 700);
  near(incomeTax(66667, noLevy), 4020 + 21667 * 0.3, 0.02);
  // The levy starts at $28,011 and reaches 2% of income at $35,013.75
  const levy = (x) => incomeTax(x, rules) - incomeTax(x, noLevy);
  near(levy(28011), 0);
  near(levy(30011), 200);
  near(levy(35014), 700.28);
  // More income never means less tax
  for (let x = 0, last = 0; x <= 250000; x += 250) {
    const t = incomeTax(x, rules);
    assert.ok(t >= last - 1e-9, `tax falls at $${x}`);
    last = t;
  }
});

test('personal share: $18,000, $45,000, $80,000 and $200,000', { skip: rules.year !== '2026-27' }, () => {
  // tax / $387,100m x $584,453m net debt and x $29,011m interest
  const want = { 18000: [0, 0], 45000: [6937.6, 344.37], 80000: [24338.27, 1208.1], 200000: [90393.18, 4486.94] };
  for (const [income, [debt, interest]] of Object.entries(want)) {
    const r = share(Number(income));
    near(r.federalNetDebt, debt, 0.5);
    near(r.interest, interest, 0.5);
    near(r.stateNetDebt, 14899.56); // $129,348m / 8,681,330 people, the same at every income
  }
  assert.equal(share(18000).tax, 0);
  assert.equal(share(80000).totalNetDebt, undefined, 'the two shares use different methods and are never added');
});

test('personal share: missing data, mismatched years and bad input are handled', () => {
  const partial = { ...states, states: states.states.map((s) => (s.code === 'ACT' ? { ...s, netDebt: null } : s)) };
  const r = share(80000, 'ACT', { states: partial });
  assert.equal(r.stateNetDebt, null);
  assert.ok(r.federalNetDebt > 0);
  assert.ok(share(0).error);
  assert.ok(share(NaN).error);
  assert.ok(share(80000, 'NSW', { rules: { ...rules, year: '2025-26' } }).error, 'tax rules and the national total must be for the same year');
  assert.ok(share(80000, 'NSW', { receipts: null }).error);
});

test('the tax file has a source and date, and matches the year of the debt and interest figures', () => {
  assert.ok(rules.source && rules.sourceUrl && rules.definition && rules.asAt && rules.lastChecked);
  assert.equal(rules.year, receipts.estimateYear);
  assert.equal(rules.year, federal.figures.interestAgs.period);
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
