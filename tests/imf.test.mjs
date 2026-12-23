import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDataset, validateDataset, weightedAggregate, GROUPS, MEASURES } from '../scripts/lib/imf-build.mjs';

const imf = JSON.parse(fs.readFileSync(new URL('../data/imf.json', import.meta.url)));
const at = (m, c, y) => imf.series[m][c][imf.years.indexOf(y)];
// Exact check values belong to one IMF release; a new release is checked by validateDataset instead.
const CHECKED_RELEASE = 'World Economic Outlook (October 2026)';
const sameRelease = { skip: imf.release !== CHECKED_RELEASE && `data is from ${imf.release}` };

test('2026 gross debt matches the published IMF check values', sameRelease, () => {
  const expected = { AUS: 52.6, USA: 126.8, GBR: 102.0, MAE: 123.9, EU: 83.6, EURO: 88.0 };
  for (const [c, v] of Object.entries(expected)) assert.equal(at('debt', c, 2026), v, c);
});

// Hand-worked example:
//   A: debt 100% of GDP, GDP 2, population 1  -> debt 2,  per person 2.0
//   B: debt  50% of GDP, GDP 8, population 4  -> debt 4,  per person 1.0
//   C: no debt figure,   GDP 0.5             -> excluded, reported as missing
//   GDP-weighted debt  = (2 + 4) / (2 + 8) = 60%      coverage = 10 / 10.5 = 95.2%
//   Debt per person    = (2 + 4) / (1 + 4) = 1.2      (population-weighted, not the simple mean 1.5)
test('GDP-weighted group average matches the hand-worked example', () => {
  const debt = { A: 100, B: 50, C: null };
  const gdp = { A: 2, B: 8, C: 0.5 };
  const r = weightedAggregate(['A', 'B', 'C'], (c) => debt[c], (c) => gdp[c], (c) => gdp[c]);
  assert.equal(r.value, 60);
  assert.deepEqual(r.missing, ['C']);
  assert.ok(Math.abs(r.coverage - 10 / 10.5) < 1e-12);
});

test('buildDataset: calculated group and per-person figures match the hand-worked example', () => {
  const v = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, { 2000: x }]));
  const raw = {
    GGXWDG_NGDP: v({ A: 100, B: 50 }),
    GGXWDN_G01_GDP_PT: {},
    ie: {},
    GGXCNL_NGDP: {},
    NGDPD: v({ A: 2, B: 8, C: 0.5 }),
    NGDPDPC: v({ A: 2, B: 2, C: 1 }), // GDP / population
    LP: v({ A: 1, B: 4, C: 0.5 }),
    countries: { A: { label: 'A' }, B: { label: 'B' }, C: { label: 'C' } },
  };
  const saved = GROUPS.G20.members;
  GROUPS.G20.members = ['A', 'B', 'C'];
  try {
    const d = buildDataset(raw, { lastYear: 2000, generatedAt: 'x' });
    assert.equal(d.series.debt.G20[0], 60);
    assert.deepEqual(d.groupNotes.G20.debt.missingByYear['2000'], ['C']);
    // per person in USD: debt% x GDP per person
    assert.equal(d.series.perPersonUsd.A[0], 2);
    assert.equal(d.series.perPersonUsd.B[0], 1);
    // C has no debt, so population coverage is 5/5.5 = 91% (>= 80%) and the value is 6/5 = 1.2 -> rounds to 1
    assert.equal(d.series.perPersonUsd.G20[0], 1);
  } finally {
    GROUPS.G20.members = saved;
  }
});

test('IMF-published group values can be rebuilt from our member lists (membership check)', () => {
  // Same weighting as the IMF: GDP in US dollars. EU and G7 rebuild to within 0.1 point.
  // The euro area is published by the IMF on a different basis, so we show IMF's value and do not rebuild it.
  const raw = JSON.parse(fs.readFileSync(new URL('./fixtures/imf-2026-debt-gdp.json', import.meta.url)));
  for (const code of ['MAE', 'EU', 'ADVEC']) {
    const r = weightedAggregate(GROUPS[code].members, (c) => raw.debt[c] ?? null, (c) => raw.gdp[c] ?? null, (c) => raw.gdp[c] ?? null);
    const tol = code === 'ADVEC' ? 0.3 : 0.1;
    assert.ok(Math.abs(r.value - raw.debt[code]) <= tol, `${code}: ${r.value} vs IMF ${raw.debt[code]}`);
  }
});

test('G20 is our calculation and lists missing members; uncovered groups say unavailable', () => {
  assert.equal(imf.entities.G20.members.length, 19);
  assert.equal(imf.groupNotes.G20.debt.method, 'calc');
  if (imf.release === CHECKED_RELEASE) assert.equal(at('debt', 'G20', 2026), 104.71);
  // China, India, Russia and Argentina have no IMF net debt: below 80% GDP coverage -> no figure
  assert.equal(at('net', 'G20', 2026), null);
  assert.equal(at('net', 'WEOWORLD', 2026), null);
});

test('every group and measure combination has a value or is clearly unavailable', () => {
  const measureKey = { debt: 'debt', net: 'net', perPerson: 'perPersonUsd', interest: 'interest', balance: 'balance' };
  for (const g of Object.keys(GROUPS)) {
    for (const m of Object.keys(MEASURES)) {
      const s = imf.series[measureKey[m]][g];
      assert.ok(Array.isArray(s) && s.length === imf.years.length, `${g}/${m} series exists`);
      for (const v of s) assert.ok(v === null || Number.isFinite(v), `${g}/${m} values are numbers or null`);
    }
  }
});

test('validation refuses implausible moves and missing data', () => {
  const next = structuredClone(imf);
  const i = next.years.indexOf(2026);
  next.series.debt.AUS[i] = 152.6;
  assert.ok(validateDataset(next, imf, { checkYear: 2026 }).some((e) => e.includes('debt AUS 2026 moved')));
  const gone = structuredClone(imf);
  gone.series.debt.MAE[i] = null;
  assert.ok(validateDataset(gone, imf, { checkYear: 2026 }).length > 0);
  assert.deepEqual(validateDataset(imf, imf, { checkYear: 2026 }), []);
});
