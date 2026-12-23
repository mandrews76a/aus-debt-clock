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
