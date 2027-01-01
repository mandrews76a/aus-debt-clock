// Tax & spending, and Trade & the dollar: reading the tables, the stored files, and the wording of each headline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseReceipts, parseHistory } from '../scripts/lib/budget-build.mjs';
import { parseBisFlat } from '../scripts/lib/economy-build.mjs';
import { at, points } from '../js/economy.js';
import { balanceFinding, twoBalancesFinding, taxFinding, receiptRows, receiptFinding, spendingRows, areasFinding } from '../js/budget.js';
import { tradeFinding, termsFinding, dollarFinding, currentAccountFinding, totalChange } from '../js/trade.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const [budget, spending, taxes, trade, payments, history] = ['budget', 'spending', 'tax-spending', 'trade', 'federal-payments', 'history'].map(load);
const s = (values, first = '2020-Q1') => ({ first, values });

test('budget file: every year since 1970-71, parts add up, and it agrees with the payments file', () => {
  assert.equal(budget.years[0].year, '1970-71');
  const paid = Object.fromEntries(payments.rows.map((r) => [r.year, r.paymentsPctGdp]));
  budget.years.forEach((r, i) => {
    assert.equal(Number(r.year.slice(0, 4)), 1970 + i);
    assert.equal(paid[r.year], r.paymentsPct, r.year);
    assert.ok(r.taxPct < r.receiptsPct, r.year);
    assert.ok(Math.abs(r.receipts - r.payments + r.investments - r.headline) <= 2, `${r.year}: headline balance`);
    assert.ok(r.headlinePct === 0 || Math.sign(r.headlinePct) === Math.sign(r.headline), r.year);
  });
  const { items, total, actualYear, estimateYear } = budget.receipts;
  for (const k of ['actual', 'estimate']) assert.ok(Math.abs(items.reduce((a, x) => a + x[k], 0) - total[k]) <= 2, k);
  assert.ok(items.every((x) => x.actual > 0 && x.estimate > 0));
  assert.equal(budget.years.find((r) => r.year === actualYear).estimate, false);
  assert.equal(estimateYear, spending.year.replace('\u2013', '-'), 'money in and money out must show the same year');
  assert.equal(history.estimatesFrom, estimateYear);
});

test('the budget tables are read exactly, and problems stop the update', () => {
  const t = `Table 3.6: Australian Government general government (cash) receipts
 Actual  Estimates
 2025-26 2026-27 2027-28 2028-29 2029-30
Total individuals and other withholding tax 50 51 52 53 54
Company tax 20 21 22 23 24
Superannuation fund taxes 5 5 5 5 5
Goods and services tax 10 11 12 13 14
Total excise and customs duty 4 4 4 4 4
Taxation receipts 100 104 108 112 116
Non-taxation receipts 8 8 8 8 8
Total receipts 108 112 116 120 124`;
  assert.deepEqual(parseReceipts(t).rows.total, [108, 112]);
  assert.throws(() => parseReceipts(t.replace('Total receipts 108', 'Total receipts 118')), /do not add up/);
  assert.throws(() => parseReceipts(t.replace('Company tax', 'Firm tax')), /Company tax/);
  assert.throws(() => parseReceipts(t.replace('Actual ', '')), /columns/);
  assert.throws(() => parseHistory('1970-71 1 1 1 na 1 - 0 0'), /expected every year/);
});

test('Tables E.1, E.2 and E.3 are told apart by their titles and must agree', () => {
  const years = Array.from({ length: 56 }, (_, i) => `${1970 + i}-${String((71 + i) % 100).padStart(2, '0')}`);
  const t = (e1, e2, e3) => ['Table E.1: receipts', ...years.map((y) => `${y} ${e1}`), 'Table E.2: headline', ...years.map((y) => `${y} ${e2}`), 'Table E.3: tax', ...years.map((y) => `${y} ${e3}`)].join('\n');
  const good = ['100 20.0 110 1.0 22.0 - -10 -2.0', '100 110 -5 -1.0 -15 -3.0', '90 18.0 10 2.0 100 20.0'];
  const r = parseHistory(t(...good))[0];
  assert.deepEqual([r.balance, r.investments, r.headline, r.headlinePct], [-10, -5, -15, -3]);
  assert.throws(() => parseHistory(t(good[0], '100 110 -5 -1.0 -25 -3.0', good[2])), /E.1 and E.2 disagree/);
  assert.throws(() => parseHistory(t(...good).replace('Table E.2', 'Table E.9')), /Table E.2 has no/);
});

test('two balances: MYEFO figures and every version of the wording', () => {
  const row = (o) => [{ year: '2025-26', estimate: false }, { year: '2026-27', estimate: true, ...o }];
  const f = (o) => twoBalancesFinding(row(o));
  assert.equal(f({ balance: -25062, headline: -60393, investments: -35330 }).headline, 'Expected in 2026-27: a headline deficit of $60.4 billion and an underlying deficit of $25.1 billion');
  assert.match(f({ balance: -25062, headline: -60393, investments: -35330 }).detail, /\$35\.3 billion more going out than coming in/);
  assert.match(f({ balance: -1000, headline: 2000, investments: 3000 }).headline, /headline surplus of .* and an underlying deficit of/);
  assert.match(f({ balance: -1000, headline: 2000, investments: 3000 }).detail, /more coming in than going out/);
  const real = budget.years.find((r) => r.year === '2026-27');
  if (/MYEFO 2026-27/.test(budget.source)) assert.deepEqual([real.balance, real.headline, real.investments], [-25062, -60393, -35330]);
});

test('BIS files: only matching rows are read, and repeats are refused', () => {
  const head = 'STRUCTURE_ID,FREQ:Frequency,REF_AREA:Reference area,TIME_PERIOD:Time,OBS_VALUE:Value,NOTE\n';
  const row = (f, a, p, v) => `BIS:WS_X(1.0),${f}: x,${a}: Name,${p},${v},"a, note"\n`;
  const buf = (x) => Buffer.from(head + x);
  assert.deepEqual(parseBisFlat(buf(row('M', 'AU', '2026-01', 1.5) + row('D', 'AU', '2026-01', 9) + row('M', 'AU', '2026-02', 'NaN')), 'WS_X', { FREQ: 'M' }), { AU: { '2026-01': 1.5 } });
  assert.throws(() => parseBisFlat(buf(row('M', 'AU', '2026-01', 1) + row('M', 'AU', '2026-01', 2)), 'WS_X', { FREQ: 'M' }), /twice/);
  assert.throws(() => parseBisFlat(buf(row('M', 'AU', '2026-01', 1)), 'WS_X', { FREQ: 'Q' }), /no matching/);
  assert.throws(() => parseBisFlat(buf(''), 'WS_X', { OTHER: 'Q' }), /no column/);
});

test('trade file: sources agree with each other', () => {
  const A = trade.australia;
  for (const { quarter: q, value } of points(A.tradeBalance)) assert.ok(Math.abs(at(A.exports, q) - at(A.imports, q) - value) < 0.75, q);
  const o = trade.measures.currentAccount.countries.AU;
  for (const { quarter: q, value } of points(o)) if (q >= '2000' && value != null && at(A.currentAccount, q) != null) assert.ok(Math.abs(value - at(A.currentAccount, q)) < 0.5, q);
  assert.ok(A.dollar.monthly.values.at(-1) > 20 && A.dollar.series.startsWith('BIS '), 'the US dollar rate must come from the BIS, not the RBA');
});

test('spending by purpose is always less than all spending, and Australia is in every measure', () => {
  const M = taxes.measures;
  for (const k of Object.keys(M)) assert.ok(M[k].countries.AU, k);
  for (const [c, all] of Object.entries(M.spending.countries)) all.values.forEach((v, i) => {
    const parts = ['health', 'education', 'protection', 'defence'].map((k) => M[k].countries[c]?.values[all.first + i - M[k].countries[c].first]).filter((x) => x != null);
    if (v != null) assert.ok(parts.reduce((a, b) => a + b, 0) < v, `${c} ${all.first + i}`);
  });
});

test('budget headlines cover deficits, surpluses and balance', () => {
  const y = (year, balance, estimate = false, taxPct = 20) => ({ year, balance, balancePct: balance / 1000, estimate, taxPct });
  assert.match(balanceFinding([y('2024-25', -2000), y('2025-26', 1500, true)]).headline, /spent \$2\.0 billion more than it received in 2024-25/);
  assert.match(balanceFinding([y('2024-25', -2000), y('2025-26', 1500, true)]).detail, /expects a surplus of \$1\.5 billion in 2025-26/);
  assert.match(balanceFinding([y('2024-25', 3000)]).headline, /\$3\.0 billion less than it received/);
  assert.match(balanceFinding([y('2024-25', 0)]).headline, /as much as it received/);
  assert.match(taxFinding([y('2000-01', 1, false, 22), y('2001-02', 1, false, 18), y('2002-03', 1, true, 30)]).detail, /from 18\.0% in 2001-02 to 22\.0% in 2000-01/);
  assert.match(receiptFinding(budget.receipts).headline, /of every \$100 in expected federal receipts is /);
  assert.match(areasFinding(spending).headline, /of every \$100 in expected federal spending goes on /);
  assert.ok(receiptFinding(budget.receipts).detail.startsWith(`This is the estimate for ${budget.receipts.estimateYear}. `));
  assert.ok(areasFinding(spending).detail.startsWith(`This is the estimate for ${spending.year}. `));
  assert.ok(Math.abs(receiptRows(budget.receipts).reduce((a, r) => a + r.share, 0) - 100) < 0.01);
  const rows = spendingRows(spending);
  assert.ok(Math.abs(rows.reduce((a, r) => a + r.value, 0) - spending.totalExpenses) < 1 && rows.at(-1).value > 0);
});

test('trade headlines cover both directions', () => {
  const t = (x, m) => tradeFinding({ exports: s([x]), imports: s([m]), tradeBalance: s([x - m]) });
  assert.match(t(22, 24).headline, /bought more .* than it sold .* March quarter 2020/);
  assert.match(t(22, 24).detail, /trade deficit was 2\.0%/);
  assert.match(t(25, 24).headline, /sold more/);
  assert.doesNotMatch(t(24, 24).detail, /deficit|surplus/);
  assert.match(termsFinding(s([100, 120, 100, 100, 90])).headline, /fell 10\.0% compared with import prices/);
  assert.match(termsFinding(s([100, 120, 100, 100, 90])).detail, /highest in the June quarter 2020, and are now 25\.0% below/);
  assert.match(termsFinding(s([100, 100, 100, 100, 130])).detail, /highest level in this series/);
  assert.match(currentAccountFinding(s([1.2, -2, -3])).detail, /last surplus was in the March quarter 2020/);
  assert.match(currentAccountFinding(s([-1, 2])).headline, /surplus equal to 2\.0% of the economy$/);
  assert.match(currentAccountFinding(s([-1, 2])).detail, /^This is for the June quarter 2020\. The last deficit was/);
  const m = { first: '2020-01', values: [70, ...Array(11).fill(80), 60] };
  assert.match(dollarFinding(m, s([100, 100, 100, 100, 95])).headline, /averaged 60\.0 US cents in January 2021/);
  assert.match(dollarFinding(m, s([100, 100, 100, 100, 95])).detail, /down from 70\.0 US cents .*it fell 5\.0% over the year/);
  assert.equal(totalChange(s(Array(20).fill(100)), 10), null);
  assert.equal(Math.round(totalChange(s([...Array(40).fill(100), 110]), 10).values.at(-1)), 10);
});
