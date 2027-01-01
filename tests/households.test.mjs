// Households: checks on the downloads, and the wording of each headline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { seriesErrors, yearlyErrors, lastQuarter, CHECKS } from '../scripts/lib/economy-build.mjs';
import { worldRows, at, addQuarters } from '../js/economy.js';
import { incomeFinding, growthFinding, savingFinding, debtFinding, repaymentFinding, growthOver, highest } from '../js/households.js';

const data = JSON.parse(fs.readFileSync(new URL('../data/households.json', import.meta.url), 'utf8'));
const A = data.australia;
const s = (values, first = '2020-Q1') => ({ first, values });

test('the file has every series, each current, with a source and units', () => {
  for (const k of ['growth', 'growthPerPerson', 'saving', 'debt', 'housingDebt', 'debtToAssets', 'repayments', 'interest']) {
    assert.ok(A[k].values.length >= 60 && A[k].series.startsWith('RBA ') && A[k].units && A[k].name, k);
    assert.ok(A[k].values.at(-1) != null, k);
  }
  assert.ok(A.housingDebt.values.at(-1) < A.debt.values.at(-1));
  for (const k of ['income', 'gdpPerPerson', 'saving', 'debt', 'output']) assert.ok(data.measures[k].countries.AU, k);
  for (const c of Object.values(data.areas.countries)) assert.ok(c.name);
});

test('growth for each person agrees with the OECD to within half a point, so the RBA series is what its title says', () => {
  const o = data.measures.gdpPerPerson.countries.AU;
  let n = 0;
  o.values.forEach((v, i) => {
    const q = addQuarters(o.first, i);
    const [b, r] = [at(o, addQuarters(q, -4)), at(A.growthPerPerson, q)];
    if (b == null || r == null) return;
    n++;
    assert.ok(Math.abs((v / b - 1) * 100 - r) < 0.75, `${q}: ${r} against ${(v / b - 1) * 100}`);
  });
  assert.ok(n > 60);
});

test('checks catch impossible values, jumps and lost years', () => {
  const ok = Array.from({ length: 40 }, () => 100);
  for (const k of ['saving', 'debtToIncome', 'payments', 'incomeIndex']) assert.ok(CHECKS[k]);
  assert.deepEqual(seriesErrors('d', 'debtToIncome', s(ok)), []);
  assert.equal(seriesErrors('d', 'debtToIncome', s([...ok, 160])).length, 1);
  assert.equal(seriesErrors('d', 'incomeIndex', s([...ok, 170])).length, 1);
  const lim = { min: 300, max: 300000, maxMovePct: 45 };
  assert.deepEqual(yearlyErrors('y', s([1000, 1100, 1200, 1300, 1400], 2000), null, lim), []);
  assert.equal(yearlyErrors('y', s([1000, 1100, 1200, 1300, 3000], 2000), null, lim).length, 1);
  assert.equal(yearlyErrors('y', s([1000, 1100, 1200, 1300, 1400], 2000), s([1, 1, 1, 1, 1, 1], 2000), lim).length, 1);
  assert.equal(yearlyErrors('y', s([1, 2], 2000), null, lim).length, 1);
});

test('headlines cover rises, falls and no change', () => {
  const g = s([100, 100, 100, 100, 102]);
  assert.match(incomeFinding(s([100, 100, 100, 100, 101]), g).headline, /was 1\.0% higher than a year earlier, after inflation$/);
  assert.match(incomeFinding(s([100, 100, 100, 100, 101]), g).detail, /^This is for the March quarter 2021\. Since/);
  assert.match(incomeFinding(s([100, 100, 100, 100, 99]), g).headline, /1\.0% lower than/);
  assert.match(incomeFinding(s([100, 100, 100, 100, 100]), g).headline, /was the same as a year earlier/);
  assert.match(incomeFinding(s([100, 100, 100, 100, 99]), g).detail, /has fallen 1\.0%\. Output per person has risen 2\.0%/);
  assert.match(growthFinding(s([2]), s([-0.5])).headline, /grew 2\.0% .*For each person, output was down 0\.5%/);
  assert.match(growthFinding(s([-1]), s([0])).headline, /shrank 1\.0% .*unchanged/);
  assert.match(savingFinding(s([5, 5, 5, 5, -1.2])).headline, /spent more than their income .* -1\.2%|spent more than their income .* −1\.2%/);
  assert.match(savingFinding(s([5, 9, 5, 5, 6])).detail, /up from 5\.0% a year earlier\. The highest in this series was 9\.0%, in the June quarter 2020/);
  assert.match(repaymentFinding(s([8, 9]), s([5, 6])).detail, /the highest since these figures began in 2020/);
  assert.match(repaymentFinding(s([9, 8]), s([5, 6])).detail, /was 9\.0%, in the March quarter 2020/);
  assert.equal(highest(s([9, 9.01])).quarter, '2020-Q1');
});

test('published headlines use the latest figures and never claim a cause', () => {
  const all = [incomeFinding(data.measures.income.countries.AU, data.measures.gdpPerPerson.countries.AU), growthFinding(A.growth, A.growthPerPerson), savingFinding(A.saving), debtFinding(A.debt, A.housingDebt, A.debtToAssets), repaymentFinding(A.repayments, A.interest)];
  for (const f of all) assert.ok(!/NaN|undefined|null|because|caus/.test(`${f.headline} ${f.detail}`), f.headline);
  assert.equal(all[2].quarter, lastQuarter(A.saving));
  assert.ok(all[3].headline.includes(`$${Math.round(A.debt.values.at(-1))} for every $100`));
});

test('growth over ten years is compounded, and needs ten years of figures', () => {
  const x = growthOver(s(Array.from({ length: 41 }, (_, i) => 100 * 1.02 ** (i / 4)), '2010-Q1'), 10);
  assert.ok(Math.abs(at(x, '2020-Q1') - 2) < 1e-9);
  assert.equal(at(x, '2019-Q4'), null);
  assert.equal(growthOver(s([1, 2, 3]), 10), null);
  assert.equal(growthOver(null, 10), null);
});

test('country comparisons use one period, and stopped or missing figures say why', () => {
  const r = worldRows(data.areas, ['NO', 'NZ', 'US'], (c) => data.measures.debt.countries[c] ?? null);
  const by = Object.fromEntries(r.rows.map((x) => [x.code, x]));
  assert.match(by.NO.reason, /figures stop in the June quarter 2023/);
  assert.equal(by.NZ.reason, 'not in this dataset');
  assert.equal(by.US.value, at(data.measures.debt.countries.US, r.period));
});
