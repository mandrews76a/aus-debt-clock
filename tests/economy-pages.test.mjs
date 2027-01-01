// Jobs, Productivity and Interest rates: the calculations and the wording made from them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../js/economy.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const S = (first, ...values) => ({ first, values });

test('unemployment headline uses the latest month and compares the figures as shown', () => {
  const m = (a, b) => ({ first: '2025-01', values: [a, ...Array(11).fill(5), b] });
  assert.equal(E.unemploymentFinding(m(4.04, 4.31)).detail, 'That is up from 4.0% a year earlier.');
  assert.equal(E.unemploymentFinding(m(4.31, 4.29)).detail, 'That is the same as a year earlier.');
  assert.equal(E.unemploymentFinding(m(5, 4)).headline, "4.0% of Australia's workforce was unemployed in January 2026");
  assert.equal(E.unemploymentFinding({ first: '2026-01', values: [4, null] }).month, '2026-01');
});

test('unemployed people for every vacancy keeps the gap in the survey', () => {
  const r = E.perVacancy(S('2020-Q1', 600, 700, 800), S('2020-Q1', 200, null, 400));
  assert.deepEqual(r.values, [3, null, 2]);
});

test('growth by decade is compounded and the latest period is not called a decade', () => {
  const s = { first: '1990-Q1', values: Array.from({ length: 61 }, (_, i) => 100 * 1.02 ** (i / 4)) };
  const d = E.byDecade(s);
  assert.deepEqual(d.map((x) => x.label), ['1990s', 'Since 2000']);
  for (const x of d) assert.ok(Math.abs(x.value - 2) < 1e-9);
  assert.equal(d[1].to, '2005-Q1');
});

test('cash rate after inflation is a difference in percentage points, blank where either is missing', () => {
  const [cash, cpi] = [S('2020-Q1', 1, 2, 3), S('2020-Q1', 3, null, 1)];
  const r = E.realRate(cash, cpi);
  assert.deepEqual(r.values, [-2, null, 2]);
  assert.equal(E.realRateFinding(r, cash, cpi).headline, 'The cash rate was 2.0 percentage points above inflation in the September quarter 2020');
  assert.match(E.realRateFinding(S('2020-Q1', -2), cash, cpi).headline, /2\.0 percentage points below inflation/);
});

const areas = { countries: { AU: { name: 'Australia' }, US: { name: 'United States' }, JP: { name: 'Japan' }, FR: { name: 'France' } }, groups: { G7: { label: 'G7', members: ['FR', 'JP', 'US'] } } };
test('countries are compared for one shared period; stopped and lagging series are left out, never filled in', () => {
  const d = { AU: S('2024-Q1', 4, 4, 4, 4, 5, 6), US: S('2024-Q1', 3, 3, 3, 3, 7), JP: { ...S('2020-Q1', 2), ended: '2020-Q1' }, G7: S('2024-Q1', 1, 1, 1, 1, 4) };
  const w = E.worldRows(areas, ['G7'], (c) => d[c] ?? null);
  assert.equal(w.period, '2025-Q1');
  assert.deepEqual(w.rows.map((r) => [r.code, r.value]), [['AU', 5], ['FR', null], ['JP', null], ['US', 7]]);
  assert.equal(w.rows[2].reason, 'figures stop in the March quarter 2020');
  assert.equal(w.groups[0].value, 4);
  assert.deepEqual(E.worldFinding(w, { subject: 'X', when: 'in P', fmt: (v) => `${v}%` }), { headline: 'X was 5% in P', detail: "That is lower than the United States' 7%." });
});

test('the country sentence counts ties as neither higher nor lower', () => {
  const f = (au, ...o) => E.worldFinding({ rows: [{ isAustralia: true, value: au }, ...o.map((value) => ({ value, name: 'Japan' }))] }, { subject: 'X', when: 'in P', fmt: String }).detail;
  assert.equal(f(5, 5.01, 6, 4), 'That is lower than in 1 and higher than in 1 of the 3 other countries shown.');
  assert.equal(f(5, 5, 6), 'That is lower than in 1 of the 2 other countries shown and the same as in the rest.');
  assert.equal(f(5, 6, 6), 'That is lower than in all 2 other countries shown.');
  assert.equal(f(5, 5.04), "That is the same as Japan's 5.");
  // A long headline leaves out the period, which the page gives on its next line (checked in the browser).
  const long = E.worldFinding({ rows: [{ isAustralia: true, value: 5 }, { value: 6, name: 'Japan' }] }, { subject: "Australia's average yearly growth in household income per person", when: 'over the 10 years to 2025', fmt: String });
  assert.deepEqual(long, { headline: "Australia's average yearly growth in household income per person was 5", detail: "That is lower than Japan's 6." });
  assert.equal(E.worldFinding({ rows: [{ isAustralia: true, value: null }] }, { subject: 'X', when: 'in P', fmt: String }).headline, 'Data unavailable for Australia in P');
});

test('address settings: bad values fall back, good ones survive a round trip', () => {
  const o = { measures: ['level', 'growth'] };
  assert.deepEqual(E.parseEconState('?es=zzz&em=x&ec=au,xx,us,us', areas, o), { start: 'all', measure: 'level', selected: ['US'] });
  const q = 'es=2000&em=growth&ec=US%2CJP';
  assert.equal(E.serializeEconState(E.parseEconState(`?${q}`, areas, o), o), q);
  assert.equal(E.serializeEconState(E.parseEconState('', areas, o), o), '');
});

test('real data: every country and group in the measures has a name, and the headlines can be written', () => {
  const [d, h] = [read('economy'), read('house-links').australia];
  for (const m of Object.values(d.measures)) for (const c of Object.keys(m.countries)) assert.ok(d.areas.countries[c]?.name, c);
  for (const g of Object.values(d.areas.groups)) for (const c of g.members) assert.ok(d.areas.countries[c]?.name, c);
  const A = d.australia;
  const f = E.productivityFinding(A.productivity);
  assert.match(f.headline, /^Output per hour worked has (grown|fallen|not changed).* on average (since|in the) \d{4}/);
  assert.match(f.detail, /^In the \d{4}s it (grew|fell|did not change)/);
  const real = E.realRate(h.cash, h.cpi);
  for (const f of [E.unemploymentFinding(A.unemployment.monthly), E.vacancyFinding(E.perVacancy(A.unemployedCount, A.vacancyCount)), E.productivityFinding(A.productivity),
    E.payFinding({ earnings: A.earnings, output: E.yearGrowth(A.productivity), labourCosts: A.labourCosts }), E.cashRateFinding(h.today, h.decisions), E.realRateFinding(real, h.cash, h.cpi)]) {
    assert.ok(!/NaN|undefined|null/.test(f.headline + f.detail), f.headline);
  }
});
