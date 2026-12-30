import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  AU_MEASURES, countryValue, auHeadline, compareRows, groupRows, latestCommonMonth, populationAt, moneyFigureRows, parseMoneyState,
} from '../js/money.js';
import { resolveExplainer, expandedWords, SECTION_KEYS, MAX_WORDS, countWords } from '../js/explainer.js';
import {
  parseRba, parseFedDdp, parseEcb, parseBoe, parseBoj, parseValet, parseBea, parseOns, parseEurostat, parseEsri,
  annualGdp, growthFromLevels, validateCountry, LEVEL_RANGE,
} from '../scripts/lib/money-build.mjs';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const money = load('money');
const imf = load('imf');
const pop = load('population');
const explainers = load('explainers');
const data = { federal: load('federal'), population: pop, states: load('states') };
const html = ['debt.html', 'money.html', 'explained.html'].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
const ctx = { imf, pop };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// ---------- explainers: every measure must have both versions ----------
const DEBT_STATS = ['gross-debt', 'net-debt', 'debt-per-person', 'debt-per-taxpayer', 'interest', 'pct-gdp', 'state-debt'];
const AU_KEYS = { currency: 'au-currency', base: 'au-base', m1: 'au-m1', m3: 'au-m3', broad: 'au-broad' };
const REQUIRED = [
  ...DEBT_STATS,
  ...Object.values(AU_KEYS),
  ...Object.values(money.countries).map((c) => c.explainer),
  'm2', 'm3', 'gb-m4ex', 'ea-m3', 'jp-m3', 'us-m2', 'cn-m2',
];
// Official definitions that could not be checked at the source yet (listed under "Still to verify" in UPDATING.md).
// Their explainers say "Not available" for the official definition until one is added.
export const PENDING_OFFICIAL = ['hp-wages', 'hp-cpi', 'hp-average', 'hl-govdebt', 'jb-vacancies', 'pd-unitcost', 'pd-ppp', 'bd-approvals', 'bz-insolvency', 'hh-energy'];

test('every measure on the page has a one-sentence and an expanded explainer', () => {
  const onPage = [...html.matchAll(/data-explainer="([^"]+)"/g)].map((m) => m[1]);
  for (const k of DEBT_STATS) assert.ok(onPage.includes(k), `debt.html has no explainer slot for debt statistic "${k}"`);
  // Question-style explainers (with a body, such as "What is inflation?") are tested in money-prices.test.mjs.
  for (const k of new Set([...onPage, ...REQUIRED].filter((k) => !explainers.items[k]?.body))) {
    const item = resolveExplainer(explainers.items[k], data);
    assert.ok(item, `missing explainer "${k}"`);
    assert.ok(item.short && countWords(item.short) <= 30, `"${k}" needs a one-sentence version`);
    for (const s of SECTION_KEYS) assert.ok(item[s]?.trim(), `"${k}" is missing "${s}"`);
    if (PENDING_OFFICIAL.includes(k)) assert.ok(!item.official, `"${k}" now has an official definition: remove it from PENDING_OFFICIAL`);
    else assert.ok(item.official?.text && item.official?.url && item.official?.source, `"${k}" is missing its official definition or link`);
  }
});

test('every Australian measure and every country in the comparison maps to an explainer', () => {
  for (const k of AU_MEASURES) assert.ok(explainers.items[AU_KEYS[k]], k);
  for (const [code, c] of Object.entries(money.countries)) assert.ok(explainers.items[c.explainer], `${code} -> ${c.explainer}`);
});

test(`each expanded explainer is under ${MAX_WORDS} words`, () => {
  for (const [k, item] of Object.entries(explainers.items)) {
    const n = expandedWords(resolveExplainer(item, data));
    assert.ok(n < MAX_WORDS, `"${k}" has ${n} words`);
  }
});

test('explainers avoid predictions and advice', () => {
  const banned = /\b(will (rise|fall|go up|go down)|should (buy|sell|invest)|you should|we recommend|good investment)\b/i;
  for (const [k, item] of Object.entries(explainers.items)) {
    for (const s of ['short', ...SECTION_KEYS]) assert.ok(!banned.test(item[s] || ''), `"${k}".${s}`);
  }
});

// ---------- hand-worked examples ----------
test('Australia: growth, % of GDP and per person match a hand calculation', () => {
  const au = money.australia;
  const i = au.months.length - 1;
  const month = au.months[i];
  const broad = au.series.broad.level[i]; // $ million
  const h = auHeadline(money, 'broad', ctx);
  // Growth: the RBA's official D1 rate is used as published.
  assert.equal(h.growthMethod, 'official');
  assert.equal(h.growth, au.series.broad.growth[i]);
  // % of GDP: money / sum of four quarters of nominal GDP (quarterly, not annualised).
  assert.equal(au.gdp.method, 'sum of four quarters');
  near(h.pctGdp, (broad / au.gdp.value) * 100, 1e-9, 'pctGdp');
  // Per person: ABS population at 30 June projected forward by its annual growth to the month end.
  const [y, m] = month.split('-').map(Number);
  const days = (Date.UTC(y, m, 0) - Date.UTC(2026, 5, 30)) / 86400000;
  const people = pop.population.value + (pop.population.annualGrowth * days) / 365.25;
  near(h.perPerson, (broad * 1e6) / people, 0.01, 'perPerson');
  // November 2026 worked by hand: 3,539,900 / 2,979,053 = 118.83%; 3,539,900e6 / 28,153,885 = $125,734.
  if (month === '2026-11' && broad === 3539900) {
    near(h.pctGdp, 118.83, 0.01, 'Nov 2026 pctGdp');
    near(h.perPerson, 125734, 5, 'Nov 2026 per person');
  }
});

test('Australia: calculated growth matches the change in totals over 12 months', () => {
  const au = money.australia;
  const s = au.series.m1;
  assert.equal(s.growthMethod, 'calculated');
  const i = au.months.length - 1;
  const expected = Math.round((s.level[i] / s.level[i - 12] - 1) * 1000) / 10;
  near(s.growth[i], expected, 0.051, 'M1 growth');
});

test('United States: growth, % of GDP and per person match a hand calculation', () => {
  const us = money.countries.US;
  const k = us.months.indexOf('2026-10');
  assert.ok(k >= 12, 'October 2026 is in the data');
  // Growth calculated from totals: Oct 2026 vs Oct 2025.
  const g = countryValue(money, 'US', 'growth', '2026-10', ctx).value;
  near(g, Math.round((us.level[k] / us.level[k - 12] - 1) * 1000) / 10, 1e-9, 'growth');
  // GDP: BEA reports quarters at an annual rate, so the four quarters are averaged, not added.
  assert.match(us.gdp.method, /average/);
  const pg = countryValue(money, 'US', 'pctGdp', '2026-10', ctx).value;
  near(pg, (us.level[k] / us.gdp.value) * 100, 1e-9, 'pctGdp');
  assert.ok(pg > 50 && pg < 100, `US M2 is ${pg}% of GDP: a factor-of-four error would give ~18%`);
  // Per person in AUD: USD per person / (USD per A$1).
  const people = imf.series.population.USA[imf.years.indexOf(2026)] * 1e6;
  const rate = money.fx.rates['2026-10'].USD;
  const pp = countryValue(money, 'US', 'perPerson', '2026-10', ctx).value;
  near(pp, (us.level[k] * 1e6) / people / rate, 0.01, 'perPerson');
  // Worked by hand with Oct 2026 inputs: 23,532,100m / 342.84m people = US$68,638.4; / 0.7040 = A$97,498.
  if (us.level[k] === 23532100 && rate === 0.704) near(pp, 97498, 5, 'Oct 2026 per person');
});

test('US M2 for October 2026 is about US$23,532.8 billion (allowing for FRED revisions)', () => {
  const us = money.countries.US;
  const v = us.level[us.months.indexOf('2026-10')] / 1000; // billions
  near(v, 23532.8, 25, 'US M2 Oct 2026 ($ billion)');
});

// ---------- units ----------
test('units are correct for every country', () => {
  for (const [code, c] of Object.entries(money.countries)) {
    if (c.status !== 'ok') {
      assert.ok(c.reason, `${code} is unavailable but gives no reason`);
      continue;
    }
    const i = c.months.length - 1;
    const [lo, hi] = LEVEL_RANGE[code];
    assert.ok(c.level[i] >= lo && c.level[i] <= hi, `${code} level ${c.level[i]} million outside ${lo}..${hi}`);
    assert.ok(c.unitNote && c.currency && c.seasonal && c.source && c.series?.level, `${code} metadata`);
    if (c.gdp) {
      assert.equal(c.gdp.unit, 'million', code);
      assert.equal(c.gdp.currency, c.currency, code);
      const r = (c.level[i] / c.gdp.value) * 100;
      assert.ok(r > 30 && r < 350, `${code} money is ${r.toFixed(1)}% of GDP`);
    }
    const month = c.months[i];
    const pp = countryValue(money, code, 'perPerson', month, ctx);
    if (pp) assert.ok(pp.value > 20000 && pp.value < 500000, `${code} per person A$${pp.value}`);
  }
  // Australia's detail block: RBA $ billion converted to $ million.
  const au = money.australia;
  const i = au.months.length - 1;
  assert.ok(au.series.broad.level[i] > 1e6 && au.series.broad.level[i] < 2e7, 'AU broad money in $ million');
});

test('Australian measures nest: currency <= M1 <= M3 <= broad money', () => {
  const s = money.australia.series;
  const i = money.australia.months.length - 1;
  assert.ok(s.currency.level[i] <= s.m1.level[i] && s.m1.level[i] <= s.m3.level[i] && s.m3.level[i] <= s.broad.level[i]);
});

test('every figure records source, series code, month, adjustment, units and retrieval date', () => {
  for (const r of moneyFigureRows(money)) {
    if (r.value == null) {
      assert.ok(r.source, `${r.label} unavailable without a reason`);
      continue;
    }
    for (const f of ['source', 'series', 'month', 'seasonal', 'units', 'retrieved']) assert.ok(r[f], `${r.label} missing ${f}`);
  }
});

// ---------- comparison rules ----------
test('comparison uses the latest month available for every selected country', () => {
  const sel = ['US', 'EA', 'GB', 'JP'];
  const m = latestCommonMonth(money, ['AU', ...sel]);
  const { month, rows } = compareRows(money, sel, 'growth', ctx);
  assert.equal(month, m);
  for (const code of ['AU', ...sel]) assert.ok(money.countries[code].months.at(-1) >= month);
  for (const r of rows.filter((r) => money.countries[r.code].status === 'ok')) assert.ok(r.value != null, r.code);
});

test('unavailable countries say so and are never given a figure', () => {
  const { rows } = compareRows(money, ['CN', 'NZ'], 'growth', ctx);
  for (const r of rows.filter((r) => r.code !== 'AU')) {
    assert.equal(r.value, null);
    assert.equal(r.label, 'Data unavailable');
    assert.ok(r.why);
  }
});

test('groups list members side by side, count the euro area once and give no total', () => {
  for (const g of ['G7', 'G20', 'EU']) {
    const out = groupRows(money, g, 'growth', ctx);
    assert.equal(out.rows.filter((r) => r.code === 'EA').length, 1, `${g}: euro area once`);
    assert.ok(!('total' in out) && !('value' in out), `${g}: no combined figure`);
    assert.ok(!out.rows.some((r) => ['FR', 'DE', 'IT'].includes(r.code)), `${g}: euro members not listed separately`);
  }
  const g7 = groupRows(money, 'G7', 'growth', ctx);
  assert.deepEqual(g7.rows.map((r) => r.code), ['US', 'JP', 'GB', 'CA', 'EA']);
});

test('euro area population is the sum of all 21 members, and never partial', () => {
  const p = populationAt('EA', '2026-10', ctx);
  assert.ok(p > 300e6 && p < 400e6, p);
});

test('URL state for the money section round-trips and rejects unknown codes', () => {
  const s = parseMoneyState('?mm=pctGdp&mc=US,XX,JP&mau=m1', money);
  assert.deepEqual(s, { measure: 'pctGdp', selected: ['US', 'JP'], auMeasure: 'm1' });
  assert.equal(parseMoneyState('', money).auMeasure, 'broad');
});

// ---------- parsers and validation (formats as the sources publish them) ----------
test('RBA CSV parser reads series IDs, units and month-end values', () => {
  const csv = '\uFEFFD3 MONETARY AGGREGATES\nTitle,Broad money\nUnits,$ billion\nSeries ID,DMABMS\n31/10/2026,3519.8\n30/11/2026,3539.9\n';
  const t = parseRba(csv);
  assert.equal(t.meta.DMABMS.units, '$ billion');
  assert.deepEqual(t.data.DMABMS, { '2026-10': 3519.8, '2026-11': 3539.9 });
  const daily = parseRba('Series ID,FXRUSD\n27-Nov-2026,0.6661\n30-Nov-2026,0.6643\n');
  assert.equal(daily.data.FXRUSD['2026-11'], 0.6643, 'last trading day of the month');
});

test('other source parsers read their published formats', () => {
  const fed = parseFedDdp('"Series Description","M2; Seasonally adjusted"\n"Multiplier:","1e+09"\n"Unique Identifier: ","H6/H6_M2/M2.M"\n2026-10,23532.1\n', 'H6/H6_M2/M2.M');
  assert.equal(fed.multiplier, 1e9);
  assert.equal(fed.data['2026-10'], 23532.1);
  const ecb = parseEcb('KEY,TIME_PERIOD,OBS_VALUE,UNIT_MULT\nX,2026-10,17764067,6\n');
  assert.equal(ecb.unitMult, 6);
  assert.equal(ecb.data['2026-10'], 17764067);
  assert.equal(parseBoe('DATE,RPMB53Q,RPMB56Q\n31 Oct 2026,3079219,4\n').RPMB53Q['2026-10'], 3079219);
  const boj = parseBoj({ STATUS: 200, RESULTSET: [{ SERIES_CODE: 'MAM1XAM3M3MO', UNIT: '100 million yen', VALUES: { SURVEY_DATES: [202611], VALUES: [16359279] } }] });
  assert.equal(boj.MAM1XAM3M3MO.data['2026-11'], 16359279);
  assert.equal(parseValet({ observations: [{ d: '2026-10-01', V41552801: { v: '5373594' } }] }, 'V41552801').data['2026-10'], 5373594);
  assert.equal(parseBea('A191RC,2026Q3,"33,056,203"\nA191RX,2026Q3,"1"\n', 'A191RC')['2026-Q3'], 33056203);
  assert.equal(parseOns('"2026 Q3","797194"\n')['2026-Q3'], 797194);
  assert.equal(parseEurostat({ dimension: { time: { category: { index: { '2026-Q3': 0 } } } }, value: { 0: 4185486.3 } })['2026-Q3'], 4185486.3);
  const esri = parseEsri('2025/ 1- 3.,"655,334.6 "\n4- 6.,"672,293.2 "\n2026/ 1- 3.,"688,320.2 "\n');
  assert.deepEqual(esri, { '2025-Q1': 655334.6, '2025-Q2': 672293.2, '2026-Q1': 688320.2 });
});

test('annual GDP sums quarterly figures but averages annual-rate figures', () => {
  const q = { '2025-Q4': 10, '2026-Q1': 10, '2026-Q2': 10, '2026-Q3': 10 };
  assert.equal(annualGdp(q, { annualised: false }).value, 40);
  assert.equal(annualGdp(q, { annualised: true }).value, 10);
  assert.equal(annualGdp({ '2025-Q1': 1, '2025-Q2': 1, '2025-Q4': 1, '2026-Q1': 1 }, { annualised: false }), null, 'gap in quarters');
});

test('growth from levels is the 12-month percentage change', () => {
  assert.deepEqual(growthFromLevels({ '2025-10': 100, '2026-10': 105.62 }, ['2026-10']), [5.6]);
});

test('validation catches unit errors, implausible growth and big revisions', () => {
  const good = structuredClone(money.countries.US);
  assert.deepEqual(validateCountry('US', good, money.countries.US, {}), []);
  const thousand = structuredClone(good);
  thousand.level = thousand.level.map((v) => v * 1000);
  assert.ok(validateCountry('US', thousand, null, {}).some((e) => /unit error/.test(e)));
  const wild = structuredClone(good);
  wild.growth[wild.growth.length - 1] = 250;
  assert.ok(validateCountry('US', wild, null, {}).some((e) => /implausible/.test(e)));
  const revised = structuredClone(good);
  revised.level[0] *= 1.2;
  assert.ok(validateCountry('US', revised, good, {}).some((e) => /revised/.test(e)));
  const old = validateCountry('US', good, null, { today: '2027-09-01' });
  assert.ok(old.some((e) => /months old/.test(e)));
});
