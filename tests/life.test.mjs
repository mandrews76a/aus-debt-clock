// Quality of life: places, same-year comparison and the headline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIFE, places, lifeTable, lifeFinding, seriesOf } from '../js/life.js';
import { yearPoints } from '../js/living.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const [life, living, explainers] = ['life', 'living', 'explainers'].map(load);
const y = (values, first = 2020) => ({ first, values });
const rows = (...v) => v.map((value, i) => ({ code: 'ABCDEFGH'[i], value }));
const areas = { countries: { AU: { name: 'Australia' }, CA: { name: 'Canada' }, JP: { name: 'Japan' } }, groups: { G7: { label: 'G7', members: ['CA', 'JP'] } } };
const blank = () => Object.fromEntries(LIFE.map((m) => [m.key, { countries: {}, groups: {} }]));

test('places are counted from the better end, and equal figures as shown share one', () => {
  const p = (opts, ...v) => places(rows(...v), { dp: 1, ...opts }).map((r) => r.place);
  assert.deepEqual(p({ better: 'high' }, 83.04, 84.1, 83.01, 81), [2, 1, 2, 4]);
  assert.deepEqual(p({ better: 'low' }, 9.7, 3.1, null, 2.7), [3, 2, null, 1]);
  assert.deepEqual(p({ better: 'high', dp: -2 }, 36240, 36160, 40000), [2, 2, 1]);
});

test('the table uses one year for everyone, or says which year differs', () => {
  const measures = blank();
  measures.deaths.countries = { AU: y([150, 151, 156, 147, 148]), CA: y([190, 199, 198, 183]), JP: y([134, 135, 140]) };
  measures.wealth.countries = { AU: y([300000], 2020), CA: y([200000, null, null, 250000], 2019), JP: y([100000], 2014) };
  const t = lifeTable({ areas, measures });
  const row = (k) => t.find((r) => r.m.key === k);
  assert.equal(row('deaths').when, '2022');
  assert.deepEqual(row('deaths').cells.map((c) => c.value), [156, 198, 140]);
  assert.equal(row('wealth').when, '2020');
  assert.deepEqual(row('wealth').cells.map((c) => [c.value, c.year, c.place]), [[300000, null, 1], [200000, 2019, 2], [null, null, null]]);
  assert.equal(row('wealth').count, 2);
  assert.equal(row('food'), undefined, 'a measure with no Australian figure is left out');
});

test('the headline names the highest and lowest place, and never adds them up', () => {
  const row = (label, when, place, count) => ({ m: { label }, when, count, cells: [{ isAustralia: true, place }] });
  const f = lifeFinding([row('Middle wealth', '2020', 1, 8), row('Life expectancy', '2024', 3, 8), row('Long working hours', '2025', 7, 7)]);
  assert.equal(f.headline, 'Australia ranks 1st of 8 for middle wealth, but 7th of 7 for long working hours');
  assert.match(f.detail, /3 measures/);
  assert.equal(lifeFinding([]), null);
});

test('data/life.json: every measure covers Australia, and agrees with figures already on the site', () => {
  for (const m of LIFE) {
    assert.ok(life.measures[m.key]?.countries.AU, m.key);
    for (const s of m.source) assert.ok(life.sources[s], s);
    assert.ok(explainers.items[`li-${m.key}`], `explainer for ${m.key}`);
  }
  for (const c of ['US', 'FR', 'AU']) {
    // The same OECD survey: where the 90/10 gap exists, so does the Gini figure.
    const gap = yearPoints(living.measures.incomeGap.countries[c]).map((p) => p.year);
    const gini = yearPoints(life.measures.inequality.countries[c]).map((p) => p.year);
    for (const yr of gini) assert.ok(gap.includes(yr), `${c} ${yr}`);
  }
  const G7 = ['CA', 'DE', 'FR', 'GB', 'IT', 'JP', 'US'];
  for (const { m, cells } of lifeTable(life)) {
    assert.equal(cells.length, 8, m.key);
    const missing = cells.filter((c) => c.value == null).map((c) => c.code);
    assert.ok(missing.length <= 1, `${m.key}: no figure for ${missing}`);
    assert.ok(G7.every((c) => cells.some((x) => x.code === c)));
    for (const c of cells) if (c.year) assert.ok(Math.abs(c.year - seriesOf(life, m)('AU').first) <= 3);
  }
  // Middle income is compared with US prices, so the US figure is its own money.
  assert.ok(yearPoints(life.measures.income.countries.US).at(-1).value > 40000);
});

test('the page words its comparison neutrally', () => {
  const html = fs.readFileSync(new URL('../life.html', import.meta.url), 'utf8');
  assert.match(html, /usually seen as better/);
  assert.match(html, /no overall score/i);
  assert.doesNotMatch(html, /\b(best|worst)\b/i);
});
