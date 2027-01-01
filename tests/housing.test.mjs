import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  LINES, STARTS, startQuarter, earliestShared, rebase, lineGrowth, growth, compound, valueIn, compareRows, ranked,
  commonEnd, expandSelection, parseHousingState, serializeHousingState, toggle, quarterLabel, PERIODS,
} from '../js/housing.js';
import { housingFinding, housingCompareFinding, growthWords } from '../js/findings.js';
import { parseBisSpp, chainIndex, nextQuarter, validateLine, revisionErrors, ageErrors, trimmed } from '../scripts/lib/housing-build.mjs';
import { quarterRange } from '../scripts/lib/money-build.mjs';
import { expandedWords, resolveExplainer, MAX_WORDS, countWords } from '../js/explainer.js';
import { GLOSSARY } from '../scripts/build-pages.mjs';
import { ALL_KEYS, HOUSING_KEYS } from '../js/url.js';
import { signed, perYearText } from '../js/housing-ui.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const housing = load('housing');
const explainers = load('explainers');
const coverage = load('housing-coverage');
const page = fs.readFileSync(new URL('../housing.html', import.meta.url), 'utf8');
const au = housing.australia;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// ---------- the data file ----------
test('data: every Australian line records its source, code, units, coverage, latest quarter and date', () => {
  for (const k of LINES) {
    const L = au.lines[k];
    for (const f of ['name', 'source', 'sourceUrl', 'series', 'units', 'coverage', 'method', 'latest', 'retrieved']) assert.ok(L[f], `${k}.${f}`);
    assert.equal(L.values.length, au.quarters.length, k);
    assert.equal(au.quarters[L.values.findLastIndex((v) => v != null)], L.latest, `${k} latest`);
  }
  assert.equal(au.lines.house.series, 'BIS WS_SPP Q:AU:N:628');
});

test('data: real start dates, as checked on 25 Dec 2026', () => {
  const first = (k) => au.quarters[au.lines[k].values.findIndex((v) => v != null)];
  assert.equal(first('house'), '1970-Q1'); // stored from 1970; BIS Australia begins 1970-Q1
  assert.equal(first('cpi'), '1970-Q1'); // stored from 1970 (the ABS CPI goes back to 1922)
  assert.equal(first('wages'), '1997-Q3'); // Wage Price Index begins
  assert.equal(earliestShared(au), '1997-Q3');
});

test('data: the money line starts where the official growth rates start, not before', () => {
  // D1 monthly broad money growth begins September 1976, so the linked index begins in the
  // September quarter 1976 (anchored at August 1976 = 100). Quarters before that are empty.
  const i = au.quarters.indexOf('1976-Q2');
  const firstMoney = au.lines.money.values.findIndex((v) => v != null);
  assert.ok(firstMoney > i, `money starts at ${au.quarters[firstMoney]}`);
  assert.equal(au.quarters[firstMoney], '1976-Q3');
});

test('data: rough check against the BIS index published in March 2026', () => {
  // About 211.0 for Q4 2025 when published in March 2026. Revisions since then are small.
  const v = au.lines.house.values[au.quarters.indexOf('2025-Q4')];
  near(v, 211.0, 211 * 0.02, 'BIS Australia nominal 2025-Q4');
  // The Australia line and the Australia country series are the same BIS series.
  assert.equal(valueIn(housing.countries.AU.nominal, '2025-Q4'), v);
});

test('data: G7 and EU members all have BIS figures; G20 lacks only Argentina and Saudi Arabia', () => {
  for (const m of housing.groups.G7.members) assert.ok(housing.countries[m], m);
  for (const m of housing.groups.EU.members) assert.ok(housing.countries[m], m);
  assert.deepEqual(housing.groups.G20.members.filter((m) => !housing.countries[m]).sort(), ['AR', 'SA']);
  assert.equal(housing.groups.EU.members.length, 27);
  // The euro area is a separate BIS figure and is not used for the EU.
  assert.ok(!housing.groups.EU.members.includes('XM'));
});

test('data: every country shown has coverage notes from the BIS documentation', () => {
  for (const c of Object.keys(housing.countries)) assert.ok(coverage.countries[c]?.compilation?.length, c);
  assert.match(coverage.countries.AU.compilation[0], /whole country/);
});

test('data: the average home price is unavailable until its reuse terms are confirmed', () => {
  assert.equal(housing.dwellings.status, 'unavailable');
  assert.ok(housing.dwellings.reason);
});

// ---------- rebasing ----------
test('every line equals exactly 100 in the chosen start quarter', () => {
  for (const s of STARTS) {
    const q = startQuarter(au, s.key);
    for (const k of LINES) {
      const pts = rebase(au.quarters, au.lines[k].values, q);
      assert.ok(pts, `${k} has a value in ${q}`);
      assert.equal(pts[0].quarter, q);
      assert.equal(pts[0].value, 100, `${k} at ${q}`);
    }
  }
});

test('rebase leaves gaps as gaps and stops at the last official figure', () => {
  const qs = ['2000-Q1', '2000-Q2', '2000-Q3', '2000-Q4', '2001-Q1'];
  const pts = rebase(qs, [50, null, 75, null, null], '2000-Q1');
  assert.deepEqual(pts.map((p) => p.value), [100, null, 150]);
  assert.equal(rebase(qs, [null, 1, 2, 3, 4], '2000-Q1'), null); // no value in the start quarter
});

test('a line that starts after the start quarter is left out of the finding', () => {
  const fake = { quarters: ['1990-Q1', '1990-Q2'], lines: { house: { values: [10, 11] }, wages: { values: [null, 5] } } };
  assert.equal(lineGrowth(fake, 'wages', '1990-Q1'), null);
  const f = housingFinding(fake, '1990-Q1', ['house', 'wages']);
  assert.equal(f.text, 'Since the March quarter 1990, house prices have grown 10%');
});

// ---------- growth: hand-worked examples ----------
test('growth and compound growth: hand-worked example', () => {
  // 100 -> 150 over 5 years: total 50%; per year 1.5^(1/5) - 1 = 8.4472%.
  near(growth(100, 150), 0.5, 1e-12, 'total');
  near(compound(100, 150, 5), 0.0844717712, 1e-9, 'per year');
  // A fall: 200 -> 150 over 10 years: -25%; per year 0.75^(1/10) - 1 = -2.8358%.
  near(growth(200, 150), -0.25, 1e-12, 'total fall');
  near(compound(200, 150, 10), -0.0283582, 1e-6, 'per year fall');
  // Compound, not simple division: 50% over 5 years is not 10% a year.
  assert.notEqual(Math.round(compound(100, 150, 5) * 1000), 100);
});

test('Australia and New Zealand over 10 years after inflation match a hand calculation from the BIS figures', () => {
  const res = compareRows(housing, ['NZ'], 'real', 10);
  // Same end quarter for both: the earlier of the two latest quarters.
  const ends = ['AU', 'NZ'].map((c) => { const s = housing.countries[c].real; return quarterRange(s.first, '2100-Q4')[s.values.findLastIndex((v) => v != null)]; });
  assert.equal(res.end, ends.sort()[0]);
  const [y, q] = res.end.split('-Q');
  assert.equal(res.start, `${Number(y) - 10}-Q${q}`);
  for (const code of ['AU', 'NZ']) {
    const s = housing.countries[code].real;
    const qs = quarterRange(s.first, '2100-Q4');
    const a = s.values[qs.indexOf(res.start)];
    const b = s.values[qs.indexOf(res.end)];
    const row = res.rows.find((r) => r.code === code);
    near(row.total, b / a - 1, 1e-12, `${code} total`);
    near(row.perYear, Math.pow(b / a, 1 / 10) - 1, 1e-12, `${code} per year`);
  }
});

test('comparison: one end quarter for everyone; groups expand to members; no group average', () => {
  const res = compareRows(housing, ['G7'], 'real', 5);
  assert.deepEqual(res.rows.map((r) => r.code), ['AU', ...housing.groups.G7.members]);
  assert.equal(res.end, commonEnd(housing, expandSelection(housing, ['G7']), 'real'));
  assert.ok(!res.rows.some((r) => r.code === 'G7'));
  const r = ranked(res.rows);
  assert.equal(r.of, 8);
  assert.ok(r.rank >= 1 && r.rank <= 8);
});

test('comparison: a country without enough history comes back with no figure, and a reason', () => {
  const fake = {
    groups: {},
    countries: {
      AU: { name: 'Australia', real: { first: '2000-Q1', values: Array(40).fill(0).map((_, i) => 100 + i) } },
      PL: { name: 'Poland', real: { first: '2008-Q1', values: Array(8).fill(100) } },
    },
  };
  const res = compareRows(fake, ['PL', 'AR'], 'real', 5);
  assert.equal(res.end, '2009-Q4');
  const pl = res.rows.find((r) => r.code === 'PL');
  assert.equal(pl.total, null);
  assert.match(pl.reason, /December quarter 2004/);
  assert.equal(res.rows.find((r) => r.code === 'AR').reason, 'no BIS series');
});

// ---------- findings ----------
const fakeAu = (vals) => ({ quarters: ['2000-Q1', '2026-Q3'], lines: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { values: v }])) });

test('main finding: all rising', () => {
  const f = housingFinding(fakeAu({ house: [100, 515.3], cpi: [100, 214.1], wages: [100, 227.6], money: [100, 727.8] }), '2000-Q1', LINES);
  assert.equal(f.text, 'Since the March quarter 2000, house prices have grown 415%');
  assert.equal(f.detail, 'Consumer prices have grown 114%, wages 128% and the money supply 628%.');
});

test('main finding: falls and no change get their own verbs', () => {
  const f = housingFinding(fakeAu({ house: [100, 96.5], cpi: [100, 105], wages: [100, 100.02], money: [100, 90] }), '2000-Q1', LINES);
  assert.equal(f.kind, 'mixed');
  assert.equal(f.text, 'Since the March quarter 2000, house prices have fallen 3.5%');
  assert.equal(f.detail, 'Consumer prices have grown 5.0%, wages have not changed and the money supply has fallen 10%.');
  const all = housingFinding(fakeAu({ house: [100, 90], cpi: [100, 95] }), '2000-Q1', ['house', 'cpi']);
  assert.equal(all.kind, 'down');
  const none = housingFinding(fakeAu({ house: [100, 100] }), '2000-Q1', ['house']);
  assert.equal(none.text, 'Since the March quarter 2000, house prices have not changed');
});

test('main finding: lines switched off are left out; with none on, it says so', () => {
  const d = fakeAu({ house: [100, 200], cpi: [100, 150], wages: [100, 160], money: [100, 300] });
  assert.deepEqual(housingFinding(d, '2000-Q1', ['house', 'wages']), { kind: 'up', text: 'Since the March quarter 2000, house prices have grown 100%', detail: 'Wages have grown 60%.' });
  assert.equal(housingFinding(d, '2000-Q1', ['cpi']).detail, '');
  assert.equal(housingFinding(d, '2000-Q1', ['cpi']).text, 'Since the March quarter 2000, consumer prices have grown 50%');
  assert.equal(housingFinding(d, '2000-Q1', []).kind, 'empty');
});

test('main finding for each start year on the real data never says "cause"', () => {
  for (const s of STARTS) {
    const f = housingFinding(au, startQuarter(au, s.key), LINES);
    assert.match(f.text, /^Since the (March|June|September|December) quarter \d{4}, house prices have/);
    assert.ok(!/caus/i.test(f.text + f.detail));
  }
});

test('growth words: whole per cent from 10%, one decimal below, and zero', () => {
  assert.deepEqual(growthWords(0.244), { kind: 'up', n: 24, num: '24%' });
  assert.equal(growthWords(0.065).num, '6.5%');
  assert.equal(growthWords(-0.049).num, '4.9%');
  assert.equal(growthWords(-0.049).kind, 'down');
  assert.equal(growthWords(0.0004).kind, 'none');
});

const fakeCountries = (vals) => ({
  groups: { G7: { label: 'G7', members: Object.keys(vals).filter((c) => c !== 'AU') } },
  countries: Object.fromEntries(Object.entries(vals).map(([c, [a, b]]) => [c, { name: { AU: 'Australia', NZ: 'New Zealand', US: 'United States', JP: 'Japan' }[c], real: { first: '2016-Q2', values: [a, ...Array(39).fill(null), b] } }])),
});

test('comparison finding: one other country, rise and fall', () => {
  const d = fakeCountries({ AU: [100, 124], NZ: [100, 106.5] });
  const res = compareRows(d, ['NZ'], 'real', 10);
  assert.deepEqual(housingCompareFinding(d, res, 'real', 10), { kind: 'pair', text: 'House prices in Australia grew 24% over 10 years, after inflation', detail: 'In New Zealand they grew 6.5%, over the 10 years to the June quarter 2026.' });
  const d2 = fakeCountries({ AU: [100, 95], US: [100, 100] });
  const res2 = compareRows(d2, ['US'], 'real', 10);
  assert.deepEqual(housingCompareFinding(d2, res2, 'real', 10), { kind: 'pair', text: 'House prices in Australia fell 5.0% over 10 years, after inflation', detail: 'In the United States they did not change, over the 10 years to the June quarter 2026.' });
});

test('comparison finding: rank among several, and no data', () => {
  const d = fakeCountries({ AU: [100, 124], NZ: [100, 106], US: [100, 130], JP: [100, 120] });
  const res = compareRows(d, ['G7'], 'real', 10);
  assert.equal(housingCompareFinding(d, res, 'real', 10).detail, 'That is the 2nd highest of the 4 countries shown, over the 10 years to the June quarter 2026.');
  const top = fakeCountries({ AU: [100, 200], NZ: [100, 106], US: [100, 130] });
  assert.match(housingCompareFinding(top, compareRows(top, ['G7'], 'real', 10), 'real', 10).detail, /^That is the highest of the 3 countries shown,/);
  const low = fakeCountries({ AU: [100, 101], NZ: [100, 106], US: [100, 130] });
  assert.match(housingCompareFinding(low, compareRows(low, ['G7'], 'real', 10), 'real', 10).detail, /^That is the lowest of the 3 countries shown,/);
  const nd = { groups: {}, countries: { AU: fakeCountries({ AU: [100, 124] }).countries.AU } };
  assert.equal(housingCompareFinding(nd, compareRows(nd, ['AR'], 'real', 10), 'real', 10).detail, 'That is over the 10 years to the June quarter 2026. There is no figure for Argentina for that period.');
});

test('comparison finding: before inflation, and a 1-year period', () => {
  const d = { groups: {}, countries: { AU: { name: 'Australia', nominal: { first: '2025-Q2', values: [100, null, null, null, 108] } } } };
  assert.deepEqual(housingCompareFinding(d, compareRows(d, [], 'nominal', 1), 'nominal', 1), { kind: 'alone', text: 'House prices in Australia grew 8.0% over the year, before inflation', detail: 'That is over the year to the June quarter 2026.' });
});

// ---------- explainers ----------
const MEASURES = ['hp-index', 'hp-average', 'hp-real', 'hp-nominal', 'hp-wages', 'hp-cpi'];
const QUESTIONS = ['hp-why-up', 'hp-money', 'hp-cpi-why'];

test('every housing measure has a visible one-sentence explanation and a full explainer, on the page and on Explained', () => {
  const housingWords = GLOSSARY.find((g) => g.id === 'words-housing').keys;
  const SHORT = {
    'hp-index': 'Tracks how much home prices have changed, starting from 100.',
    'hp-average': 'The value of all homes divided by the number of homes.',
    'hp-real': 'How much prices have grown beyond the general rise in the cost of living.',
    'hp-nominal': 'The change in the actual dollar price.',
    'hp-wages': 'Tracks how much pay for the same job has changed.',
  };
  for (const k of [...MEASURES, ...QUESTIONS]) {
    const item = explainers.items[k];
    assert.ok(item?.short && countWords(item.short) <= 30, k);
    assert.ok(page.includes(`data-explainer="${k}"`), `housing.html shows ${k}`);
    assert.ok(housingWords.includes(k), `Explained lists ${k}`);
    assert.ok(expandedWords(resolveExplainer(item)) < MAX_WORDS, `${k} is under ${MAX_WORDS} words`);
  }
  for (const [k, s] of Object.entries(SHORT)) assert.equal(explainers.items[k].short, s);
  for (const k of QUESTIONS) assert.ok(explainers.items[k].body?.length, k);
  // The money line uses the existing broad money explainer.
  assert.ok(page.includes('data-explainer="au-broad"'));
});

test('the factors behind house prices are all named, unranked; the money question runs both ways', () => {
  const t = explainers.items['hp-why-up'].body.join(' ').toLowerCase();
  for (const w of ['interest rates', 'housing supply', 'planning rules', 'population', 'incomes', 'lending', 'tax']) assert.ok(t.includes(w), w);
  assert.match(t, /no particular order/);
  const m = explainers.items['hp-money'].body.join(' ');
  assert.match(m, /creates a new deposit/);
  assert.match(m, /bigger loans/);
});

test('the page shows the required cautions', () => {
  for (const s of [
    "Growing together doesn't prove that one causes the other.",
    'Choosing a different start year can change the picture.',
    'This compares how fast prices have grown, not how expensive homes are.',
    "Total money supply also grows because Australia's population and economy grow, so it isn't a like-for-like match with the price of one home.",
    'This is the average value of all homes, not the typical sale price.',
    'Index levels can\'t be compared between countries.',
  ]) assert.ok(page.includes(s.replace(/'/g, "'")), s);
});

// ---------- address settings ----------
test('shared links keep the housing settings; defaults keep a plain address', () => {
  const s = { start: '2010', off: ['money'], years: 20, measure: 'nominal', selected: ['NZ', 'EU'] };
  const q = serializeHousingState(s);
  assert.equal(q, 'hs=2010&hl=money&hy=20&hm=nominal&hc=NZ%2CEU');
  assert.deepEqual(parseHousingState(`?${q}`, housing), s);
  assert.equal(serializeHousingState(parseHousingState('', housing)), '');
  // Bad values fall back to the defaults; Australia and unknown codes are dropped.
  const bad = parseHousingState('?hs=1990&hl=foo&hy=7&hm=x&hc=AU,ZZ,US', housing);
  assert.deepEqual(bad, { start: '2000', off: [], years: 10, measure: 'real', selected: ['US'] });
  // An empty selection is kept (Australia alone).
  assert.deepEqual(parseHousingState('?hc=', housing).selected, []);
});

test('housing settings are separate from every older shared link', () => {
  for (const k of HOUSING_KEYS) assert.ok(!ALL_KEYS.includes(k), k);
});

test('selections: up to five, toggled', () => {
  let r = toggle(['G7'], 'NZ');
  assert.deepEqual(r.selected, ['G7', 'NZ']);
  r = toggle(r.selected, 'G7');
  assert.deepEqual(r.selected, ['NZ']);
  r = toggle(['A', 'B', 'C', 'D', 'E'], 'F');
  assert.ok(r.error);
  assert.equal(r.selected.length, 5);
});

// ---------- update script ----------
const CSV = [
  'STRUCTURE,STRUCTURE_ID,ACTION,FREQ:Frequency,REF_AREA:Reference area,VALUE:Value,UNIT_MEASURE:Unit of measure,TIME_PERIOD:Time period or range,OBS_VALUE:Observation Value,UNIT_MULT:Unit Multiplier',
  'dataflow,BIS:WS_SPP(1.0): Selected residential property prices,I,Q: Quarterly,AU: Australia,N: Nominal,"628: Index, 2010 = 100",2025-Q4,211.7052,0: Units',
  'dataflow,BIS:WS_SPP(1.0): Selected residential property prices,I,Q: Quarterly,AU: Australia,R: Real,"628: Index, 2010 = 100",2025-Q4,140.8098,0: Units',
  'dataflow,BIS:WS_SPP(1.0): Selected residential property prices,I,Q: Quarterly,AU: Australia,N: Nominal,"771: Year-on-year changes, in per cent",2025-Q4,8.1584,0: Units',
  'dataflow,BIS:WS_SPP(1.0): Selected residential property prices,I,Q: Quarterly,5R: Advanced economies,N: Nominal,"628: Index, 2010 = 100",2025-Q4,150,0: Units',
].join('\n');

test('update: BIS parser keeps only the quarterly index series and drops aggregates', () => {
  const out = parseBisSpp(CSV);
  assert.deepEqual(Object.keys(out), ['AU']);
  assert.deepEqual(out.AU.N, { '2025-Q4': 211.7052 });
  assert.deepEqual(out.AU.R, { '2025-Q4': 140.8098 });
  assert.throws(() => parseBisSpp(CSV.replace(/Index, 2010 = 100/g, 'Index, 2020 = 100')), /unit 628/);
});

test('update: official growth rates are linked into an index', () => {
  const idx = chainIndex({ '2000-Q1': 1, '2000-Q2': 2, '2000-Q3': -1 }, '1999-Q4', nextQuarter);
  assert.equal(idx['1999-Q4'], 100);
  near(idx['2000-Q3'], 100 * 1.01 * 1.02 * 0.99, 1e-9, 'linked');
  assert.throws(() => chainIndex({ '2000-Q1': 1, '2000-Q3': 1 }, '1999-Q4', nextQuarter), /missing/);
});

test('update: an implausible move, a large revision or old data keeps the last good figures', () => {
  const qs = quarterRange('1990-Q1', '2026-Q3');
  const ok = { values: qs.map((_, i) => 100 * 1.01 ** i) };
  assert.deepEqual(validateLine('x', ok, qs, null, null, { today: '2026-12-25' }), []);
  const jump = { values: ok.values.map((v, i) => (i === 100 ? v * 1.3 : v)) };
  assert.ok(validateLine('x', jump, qs, null, null, { today: '2026-12-25' }).some((e) => /moved/.test(e)));
  // A rebase (every value x 2) is not a revision; changing the shape is.
  assert.deepEqual(revisionErrors('x', qs, ok.values.map((v) => v * 2), qs, ok.values), []);
  const reshaped = ok.values.map((v, i) => (i < 50 ? v * 0.8 : v));
  assert.ok(revisionErrors('x', qs, reshaped, qs, ok.values).length);
  assert.ok(ageErrors('x', '2025-Q2', '2026-12-25').length);
  assert.deepEqual(ageErrors('x', '2026-Q3', '2026-12-25'), []);
  assert.deepEqual(trimmed({ '2000-Q2': 1, '2000-Q4': 3 }), { first: '2000-Q2', values: [1, null, 3] });
});

test('quarter labels are written out in full', () => {
  assert.equal(quarterLabel('2026-Q3'), 'September quarter 2026');
  assert.deepEqual(PERIODS, [1, 5, 10, 20]);
});

test('table figures: signs, and no "−0.0%"', () => {
  assert.equal(perYearText(-0.0004), '0.0%');
  assert.equal(perYearText(0.0221), '+2.2%');
  assert.equal(perYearText(-0.005), '−0.5%');
  assert.equal(signed(0.244), '+24%');
  assert.equal(signed(-0.015), '−1.5%');
  assert.equal(signed(0), '0%');
  assert.equal(signed(null), '–');
});
