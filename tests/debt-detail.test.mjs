// Past debt forecasts, what changed debt, bonds maturing, super, interest per $100, ageing and youth unemployment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { forecastYears, forecastsFor, forecastFinding, debtChange, changeFinding, maturityRows, maturityFinding, superFinding, combinedDebt, combinedFinding, yearEnd } from '../js/debt-detail.js';
import { interestPer100, interestPer100Finding, rateAndGrowth, rateFinding, workersPerOlder, ageingFinding, careFinding, yearPoints } from '../js/ageing.js';
import { youthFinding } from '../js/economy.js';
import { monthlyErrors } from '../scripts/lib/economy-build.mjs';
import { financialYear, excelDate, byYear, parseCost, yearlyGdpGrowth } from '../scripts/lib/borrowing-build.mjs';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const [detail, borrowing, ageing, budget, federal, states, economy, history] = ['debt-detail', 'borrowing', 'ageing', 'budget', 'federal', 'states', 'economy', 'history'].map(load);
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);

test('every new figure has a source, definition, date and last checked date', () => {
  for (const x of [...Object.values(detail.super), detail.newBorrowing]) for (const k of ['value', 'source', 'sourceUrl', 'definition', 'asAt', 'lastChecked']) assert.ok(x[k], `${x.label}: ${k}`);
  for (const x of [detail.years, borrowing.bonds, borrowing.cost, borrowing.gdp]) for (const k of ['source', 'sourceUrl', 'definition', 'lastChecked']) assert.ok(x[k], k);
  for (const u of detail.forecasts.updates) assert.match(u.sourceUrl, /^https:\/\/(archive\.)?budget\.gov\.au\//);
  for (const s of Object.values(ageing.series)) assert.ok(s.definition && s.chart && s.values.every(Number.isFinite));
});

test('debt detail agrees with the figures already on the site', () => {
  const row = (y) => detail.years.rows.find((r) => r.year === y);
  const F = federal.figures;
  const fy = financialYear(F.grossDebtForecast.asAt);
  assert.equal(row(fy).gross * 1e6, F.grossDebtForecast.value);
  assert.equal(detail.forecasts.updates.at(-1).values[fy] * 1e9, F.grossDebtForecast.value, 'the newest forecast is the one the clock uses');
  const years = detail.years.rows.map((r) => r.year);
  years.slice(1).forEach((y, i) => assert.equal(Number(y.slice(0, 4)), Number(years[i].slice(0, 4)) + 1));
  for (const u of detail.forecasts.updates) for (const [y, v] of Object.entries(u.values)) assert.ok(v > 450 && v < 1400, `${u.name} ${y}`);
  const months = detail.forecasts.updates.map((u) => u.month);
  assert.deepEqual(months, months.slice().sort());
  assert.ok(history);
});

test('forecasts: sorted by date, with the actual once known', () => {
  const now = forecastsFor(detail, '2026-27');
  assert.equal(now.actual, null);
  assert.deepEqual([now.list[0].value, now.list.at(-1).value], [1224, 1026]);
  assert.equal(forecastFinding(detail, '2026-27').detail, 'The first forecast shown here, from April 2022, was $1.224 trillion: $198 billion more.');
  const past = forecastsFor(detail, '2020-21');
  assert.equal(Math.round(past.actual), 817);
  assert.match(forecastFinding(detail, '2020-21').headline, /^Gross debt was \$817 billion at 30 June 2021$/);
  assert.match(forecastFinding(detail, '2020-21').detail, /\$211 billion less\.$/);
  for (const y of forecastYears(detail.forecasts)) assert.doesNotMatch(Object.values(forecastFinding(detail, y)).join(' '), /cause|blame|wrong|null|NaN|undefined/);
  assert.equal(yearEnd('2026-27'), '30 June 2027');
});

test('what changed debt: the parts add up to the change', () => {
  for (const y of ['2024-25', '2025-26', '2026-27']) { const c = debtChange(detail, budget, y); near(c.start + c.deficit + c.investments + c.other, c.end, 1e-6); }
  const c = debtChange(detail, budget, '2026-27');
  assert.equal(c.change, 54558);
  assert.match(changeFinding(c).headline, /expected to rise by about \$55 billion in 2026-27/);
  const fall = changeFinding({ year: '2007-08', estimate: false, change: -5000, deficit: -3000, investments: -1000 });
  assert.match(fall.headline, /fell by/);
  assert.match(fall.detail, /budget surplus.*money back from loans and investments/);
  assert.equal(debtChange(detail, budget, '1990-91'), null);
});

test('bonds: years add up to the totals, and the chart keeps every dollar', () => {
  const b = borrowing.bonds;
  const sum = (k) => b.years.reduce((a, y) => a + y[k], 0);
  near(sum('bonds'), b.totalBonds, b.years.length);
  near(sum('indexed'), b.totalIndexed, b.years.length);
  near(maturityRows(b).reduce((a, r) => a + r.value, 0), sum('bonds') + sum('indexed'), 1e-6);
  near((b.totalBonds + b.totalIndexed + b.notes) * 1e6 / federal.figures.grossDebtActual.value, 1, 0.08);
  assert.match(maturityFinding(b).headline, /most bonds due in one year/);
});

test('borrowing script: dates, years and the interest file', () => {
  assert.equal(excelDate(46356), '2026-11-30');
  assert.deepEqual(['2027-06-30', '2027-07-01'].map(financialYear), ['2026-27', '2027-28']);
  assert.deepEqual(byYear([{ maturity: '2027-04-21', value: 2e6 }], [{ maturity: '2028-08-21', value: 3e6 }]).map((y) => [y.year, y.bonds, y.indexed]), [['2026-27', 2, 0], ['2027-28', 0, 0], ['2028-29', 0, 3]]);
  const head = 'FY,Interest expense ($b),Effective yield %\n';
  assert.deepEqual(parseCost(`${head}2024-25,24,2.4\n2025-26,26.2,2.8`).at(-1), { year: '2025-26', interest: 26.2, rate: 2.8 });
  assert.throws(() => parseCost('Year,Interest\n2024-25,24'), /columns/);
  assert.throws(() => parseCost(`${head}2023-24,24,2.4\n2025-26,26,2.8`), /followed by/);
  const q = {}; for (const [y, v] of [[2023, 100], [2024, 110]]) Object.assign(q, { [`${y}-Q3`]: v, [`${y}-Q4`]: v, [`${y + 1}-Q1`]: v, [`${y + 1}-Q2`]: v });
  assert.deepEqual(yearlyGdpGrowth(q), { '2024-25': 10 });
});

test('super and combined debt', () => {
  assert.match(superFinding(detail.super).headline, /\$309\.9 billion/);
  assert.equal(superFinding({}), null);
  const c = combinedDebt(federal, states);
  assert.equal(c.total, federal.figures.netDebtForecast.value + states.states.reduce((a, s) => a + s.netDebt, 0));
  assert.match(combinedFinding(c).headline, /about \$1\.03 trillion/);
  const other = structuredClone(states); other.states[0].asAt = '2028-06-30';
  assert.equal(combinedDebt(federal, other), null, 'never adds figures for different dates');
  other.states[0].netDebt = null;
  assert.equal(combinedDebt(federal, other), null);
});

test('interest per $100, and the average rate', () => {
  const rows = interestPer100(detail, budget);
  near(rows.find((r) => r.year === '2025-26').value, 3.5286, 0.001);
  near(rows.find((r) => r.year === '2026-27').value, 3.8295, 0.001);
  assert.match(interestPer100Finding(rows).headline, /\$3\.53 in interest for every \$100/);
  const r = rateAndGrowth(borrowing);
  assert.ok(r.every((x) => x.rate > 0 && x.growth != null));
  assert.match(rateFinding(r, detail.newBorrowing).detail, /5\.0% a year/);
  // The AOFM's interest cost and MYEFO's cash interest measure different things but should be close.
  for (const y of borrowing.cost.years) near(y.interest * 1000 / detail.years.rows.find((x) => x.year === y.year).interestPaid, 1, 0.25);
});

test('ageing: turned around correctly, years line up', () => {
  const w = workersPerOlder(ageing);
  assert.deepEqual([w[0].year, w.at(-1).year], ['1985-86', '2065-66']);
  near(w.find((x) => x.year === '2025-26').value, 3.65, 0.01);
  assert.match(ageingFinding(w, ageing.estimatesFrom).detail, /projects 2\.5 by 2065-66/);
  for (const s of Object.values(ageing.series)) assert.equal(yearPoints(s, ageing.estimatesFrom).at(-1).year, '2065-66');
  assert.match(careFinding(ageing).headline, /4\.0% to 6\.2% of the economy by 2065-66/);
});

test('youth unemployment, and underemployment shown as unavailable', () => {
  const Y = economy.more.youth;
  assert.match(youthFinding(Y.monthly, economy.australia.unemployment.monthly).headline, /aged 15 to 24 was unemployed in/);
  assert.equal(youthFinding({ first: '2026-01', values: [null] }, Y.monthly), null);
  assert.equal(economy.more.underemployment.status, 'unavailable');
  const lim = { min: 3, max: 40, maxMove: 6, maxRevision: 1.5, minMonths: 2 };
  const old = { first: '2026-01', values: [10, 11, 12] };
  assert.deepEqual(monthlyErrors('y', old, old, lim), []);
  assert.match(monthlyErrors('y', { first: '2026-01', values: [10, 11] }, old, lim).join(), /ends earlier/);
  assert.match(monthlyErrors('y', { first: '2026-01', values: [10, 20, 12] }, old, lim).join(), /in one month.*revised/);
  assert.match(monthlyErrors('y', { first: '2026-01', values: [10] }, null, lim).join(), /fewer than/);
});
