import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import {
  pearson, strengthOf, makePairs, analyse, delayTable, verdict, verdictSentence, pandemicCheck, compareAll,
  parsePricesState, serializePricesState, allVerdictTexts, delayPhrase, PERIODS, DELAYS, MIN_QUARTERS, STRENGTHS, toCsv,
} from '../js/money-prices.js';
import { expandedWords, MAX_WORDS, countWords } from '../js/explainer.js';
import {
  unzipFirst, parseBisCpi, quarterEndValues, quarterlyAverage, yoyQuarterly, annualAverageInflation,
  alignQuarters, dropBreakDistortions, validatePrices, quarterRange,
} from '../scripts/lib/money-build.mjs';
import { PRICES_EXPLAINERS } from '../js/money-prices-ui.js';

const load = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const prices = load('money-prices');
const explainers = load('explainers');
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const ANY = {}; // a period with no limits

/** A made-up country over n quarters from 2000-Q1. */
function fake(money, inflation, realGdp = null) {
  const quarters = quarterRange('2000-Q1', '2100-Q4').slice(0, Math.max(money.length, inflation.length));
  return { name: 'Testland', status: 'ok', quarters, money, inflation, realGdp };
}
const wave = (n, f = (i) => Math.sin(i / 3) * 4 + (i % 5)) => Array.from({ length: n }, (_, i) => Math.round(f(i) * 100) / 100);

// ---------- correlation ----------
test('Pearson correlation matches a hand-worked example', () => {
  // x = 1..5, y = 2,4,5,4,5: sxy = 6, sxx = 10, syy = 6, r = 6 / sqrt(60) = 0.7746
  const { r, n } = pearson([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
  assert.equal(n, 5);
  near(r, 6 / Math.sqrt(60), 1e-12, 'r');
  near(r, 0.7746, 1e-4, 'r rounded');
});

test('a delay pairs money in quarter t with inflation in quarter t + delay (hand-worked)', () => {
  // Delay 6 months = 2 quarters. Pairs: (1,2), (2,4), (3,5), (4,4).
  // x mean 2.5, y mean 3.75: sxy = 3.5, sxx = 5, syy = 4.75, r = 3.5 / sqrt(23.75) = 0.7182
  const c = fake([1, 2, 3, 4, 5, null], [9, 9, 2, 4, 5, 4]);
  const pairs = makePairs(c, { delay: 6, period: ANY });
  assert.deepEqual(pairs.map((p) => [p.money, p.inflation]), [[1, 2], [2, 4], [3, 5], [4, 4]]);
  assert.equal(pairs[0].mq, '2000-Q1');
  assert.equal(pairs[0].iq, '2000-Q3');
  near(pearson(pairs.map((p) => p.money), pairs.map((p) => p.inflation)).r, 3.5 / Math.sqrt(23.75), 1e-12, 'r');
});

test('the delay goes the right way: inflation copying money 12 months later scores 1.0 at 12 months', () => {
  const m = wave(80);
  const inf = [null, null, null, null, ...m.slice(0, 76)]; // inflation(t + 4 quarters) = money(t)
  const c = fake(m, inf);
  const res = analyse(c, { delay: 12, period: ANY });
  assert.equal(res.r, 1);
  assert.equal(res.strength, 'strong');
  assert.equal(res.direction, 'same');
  for (const row of delayTable(c, { period: ANY })) if (row.delay !== 12) assert.ok(row.r < 1, `delay ${row.delay} should not be a perfect match`);
  // If inflation came first instead, a 12-month delay must NOT find a perfect match.
  const lead = fake(m, [...m.slice(4), null, null, null, null]);
  assert.ok(analyse(lead, { delay: 12, period: ANY }).r < 0.99);
});

test('missing data is skipped, never filled in', () => {
  const m = wave(60);
  const inf = m.map((v, i) => (i % 7 === 0 ? null : v));
  m[10] = null;
  const c = fake(m, inf);
  const res = analyse(c, { delay: 0, period: ANY });
  const expected = m.filter((v, i) => v != null && inf[i] != null).length;
  assert.equal(res.n, expected);
  assert.ok(res.pairs.every((p) => p.money != null && p.inflation != null));
});

test('fewer than 40 quarters gives "too little data", not a strength label', () => {
  const m = wave(30);
  const res = analyse(fake(m, m), { delay: 0, period: ANY });
  assert.equal(res.n, 30);
  assert.equal(res.enough, false);
  assert.equal(res.strength, null);
  assert.equal(res.label, 'Too little data');
  const v = verdict('Testland', res);
  assert.match(v.headline, /too little data for a reliable answer/);
  assert.match(v.sentence, /Only 30 quarters/);
  assert.equal(MIN_QUARTERS, 40);
});

test('a flat series has no correlation and reads as no clear link', () => {
  const res = analyse(fake(wave(50), Array(50).fill(2)), { delay: 0, period: ANY });
  assert.equal(res.r, null);
  assert.equal(res.flat, true);
  const v = verdict('Testland', res);
  assert.match(v.headline, /no clear link/);
  assert.match(v.sentence, /barely changed/);
});

test('a negative correlation is reported as moving in opposite directions', () => {
  const m = wave(60);
  const res = analyse(fake(m, m.map((v) => -v + 3)), { delay: 0, period: ANY });
  assert.equal(res.r, -1);
  assert.equal(res.strength, 'strong');
  assert.equal(res.direction, 'opposite');
  assert.match(verdictSentence(res), /opposite direction/);
});

test('falling prices and negative money growth are handled like any other value', () => {
  const m = wave(48, (i) => -3 + Math.sin(i / 2) * 2);
  const res = analyse(fake(m, m.map((v) => v - 1)), { delay: 0, period: ANY });
  assert.ok(m.every((v) => v < 0));
  assert.equal(res.r, 1);
});

test('strength labels follow the cut-offs, by size and ignoring sign', () => {
  const cases = [[0.19, 'none'], [0.2, 'weak'], [0.39, 'weak'], [0.4, 'moderate'], [0.69, 'moderate'], [0.7, 'strong'], [-0.2, 'weak'], [-0.75, 'strong'], [0, 'none']];
  for (const [r, k] of cases) assert.equal(strengthOf(r).key, k, String(r));
});

test('the period filter keeps both quarters of a pair inside the period', () => {
  const c = prices.countries.AU;
  for (const [k, p] of Object.entries(PERIODS)) {
    for (const d of DELAYS) {
      for (const pair of makePairs(c, { period: k, delay: d })) {
        if (p.from) assert.ok(pair.mq >= p.from, `${k} ${d}`);
        if (p.to) assert.ok(pair.iq <= p.to, `${k} ${d}`);
      }
    }
  }
});

// ---------- wording ----------
test('the verdict always matches the number, period and delay shown', () => {
  for (const [code, c] of Object.entries(prices.countries)) {
    if (c.status !== 'ok') continue;
    for (const period of Object.keys(PERIODS)) {
      for (const delay of DELAYS) {
        for (const adjust of c.realGdp ? [false, true] : [false]) {
          const res = analyse(c, { period, delay, adjust });
          const v = verdict(c.name, res, { adjust });
          const where = `${code} ${period} ${delay} ${adjust}`;
          assert.ok(v.headline.startsWith(`${c.name}, ${res.first.slice(0, 4)}`), where);
          assert.ok(v.headline.includes(res.last.slice(0, 4)), where);
          if (!res.enough) assert.match(v.headline, /too little data/, where);
          else if (res.flat) assert.match(v.headline, /no clear link/, where);
          else {
            const s = strengthOf(res.r);
            assert.ok(v.headline.includes(`: ${s.phrase}.`), `${where}: ${v.headline} vs r=${res.r}`);
            assert.ok(v.sentence.includes(delayPhrase(delay)), `${where}: ${v.sentence}`);
            if (s.key !== 'none') assert.equal(res.direction === 'opposite', /opposite/.test(v.sentence), where);
          }
        }
      }
    }
  }
});

test('generated text never says money growth "caused" inflation, and avoids predictions', () => {
  const texts = allVerdictTexts().map((t) => t.text);
  for (const c of Object.values(prices.countries)) {
    for (const period of Object.keys(PERIODS)) for (const delay of DELAYS) {
      const pc = pandemicCheck(c, { period, delay });
      if (pc) texts.push(pc.sentence);
    }
  }
  assert.ok(texts.length > 100);
  for (const t of texts) {
    assert.ok(!/caus/i.test(t), t);
    assert.ok(!/\bwill\b|\bshould\b|\bpredict/i.test(t), t);
  }
});

test('leaving out 2020 to 2023 is explained in plain English when the label changes', () => {
  // Calm years with no pattern, then a pandemic-style surge that both lines share.
  const n = 96; // 2000-Q1 to 2023-Q4
  const m = wave(n, (i) => 5 + Math.sin(i * 1.7) * 0.5);
  const inf = wave(n, (i) => 2.5 + Math.cos(i * 2.3) * 0.5);
  for (let i = 80; i < 92; i++) { m[i] = 15 + (i - 80); inf[i] = 8 + (i - 80); }
  const c = fake(m, inf);
  const pc = pandemicCheck(c, { delay: 0, period: ANY });
  assert.ok(['strong', 'moderate'].includes(pc.full.strength), pc.full.strength);
  assert.equal(pc.without.strength, 'none');
  assert.match(pc.sentence, /^Without 2020 to 2023 there is no clear link: the correlation is −?0\.\d\d instead of 0\.\d\d\.$/);
  assert.equal(pandemicCheck(c, { delay: 0, period: 'pre2020' }), null);
});

// ---------- real data ----------
test('2022 annual inflation is close to the IMF figures', () => {
  // From the brief. The gap is above 0.3 points for none of them; China differs by 0.1
  // because the IMF rounds 1.97% to 2.0 and this site rounds the BIS figure to 1.9.
  const IMF_2022 = { AU: 6.6, US: 8.0, GB: 9.1, JP: 2.5, CN: 2.0, NZ: 7.2, CA: 6.8 };
  for (const [code, want] of Object.entries(IMF_2022)) {
    near(prices.annual[code].bis['2022'], want, 0.3, `${code} BIS vs brief`);
    near(prices.annual[code].bis['2022'], prices.annual[code].imf['2022'], 0.3, `${code} BIS vs downloaded IMF`);
  }
  near(prices.annual.AU.own['2022'], 6.6, 0.3, 'Australia, ABS quarterly CPI');
  near(prices.annual.EA.bis['2022'], prices.annual.EA.imf['2022'], 0.3, 'euro area');
});

test('the data file has one shared quarterly axis and the right sources', () => {
  for (const [code, c] of Object.entries(prices.countries)) {
    assert.equal(c.status, 'ok', code);
    for (const k of ['money', 'inflation']) assert.equal(c[k].length, c.quarters.length, `${code} ${k}`);
    if (c.realGdp) assert.equal(c.realGdp.length, c.quarters.length);
    assert.deepEqual(validatePrices(code, c, { today: prices.generatedAt }), [], code);
  }
  assert.match(prices.countries.EA.inflationName, /HICP/);
  assert.equal(prices.countries.AU.inflationSeries, 'GCPIAG');
  assert.match(prices.countries.AU.inflationSource, /quarterly|consumer price index/i);
  assert.equal(prices.countries.CA.realGdp, null);
  assert.ok(prices.countries.CA.realGdpUnavailable);
  assert.ok(prices.unavailable.CN && prices.unavailable.NZ);
  assert.match(prices.sources.bis.citation, /BIS long consumer prices database/);
});

test('compare all: same choices, shared years, too-little-data countries left out of the ranking', () => {
  const res = compareAll(prices, { period: 'since2000', delay: 12 });
  assert.ok(res.common);
  assert.equal(res.dots.length, res.ranked.length);
  for (const r of res.ranked) {
    assert.equal(r.result.delay, 12);
    assert.ok(r.result.pairs.every((p) => p.mq >= res.common.from && p.mq <= res.common.to));
    assert.ok(r.result.enough);
  }
  for (let i = 1; i < res.ranked.length; i++) assert.ok(res.ranked[i - 1].result.r >= res.ranked[i].result.r, 'ranked by correlation');
  const recent = compareAll(prices, { period: 'from2020', delay: 12 });
  assert.equal(recent.ranked.length, 0, '2020 onwards is too short for every country');
  assert.ok(recent.excluded.every((x) => /Too little data|unavailable/i.test(x.why)));
  const adj = compareAll(prices, { period: 'since2000', delay: 12, adjust: true });
  assert.ok(adj.excluded.some((x) => x.code === 'CA' && /Data unavailable/.test(x.why)));
});

test('the growth switch subtracts real GDP growth from money growth', () => {
  const c = fake([5, 6, 7], [2, 2, 3], [1, 3, null]);
  const pairs = makePairs(c, { delay: 0, period: ANY, adjust: true });
  assert.deepEqual(pairs.map((p) => p.money), [4, 3]);
});

test('URL state round-trips and rejects bad values', () => {
  const s = parsePricesState('?pc=US&pp=pre2020&pd=18&pg=1', prices);
  assert.deepEqual(s, { country: 'US', period: 'pre2020', delay: 18, adjust: true });
  assert.deepEqual(parsePricesState(`?${serializePricesState(s, '?mm=growth')}`, prices), s);
  assert.deepEqual(parsePricesState('?pc=CN&pp=x&pd=7', prices), { country: 'AU', period: 'since2000', delay: 12, adjust: false });
  assert.equal(parsePricesState('?pd=0', prices).delay, 0);
});

test('CSV escapes commas and quotes', () => {
  assert.equal(toCsv([['a', 'b,c', 'say "hi"'], [1, null, 2]]), 'a,"b,c","say ""hi"""\n1,,2\n');
});

// ---------- explainers ----------
test('every money-and-prices explainer exists, has both versions and stays under the limit', () => {
  for (const k of PRICES_EXPLAINERS) {
    const item = explainers.items[k];
    assert.ok(item, `missing explainer ${k}`);
    assert.ok(item.short && countWords(item.short) <= 30, `${k} needs a one-sentence version`);
    assert.ok(item.body?.length >= 2, `${k} needs an expanded version`);
    const n = expandedWords(item);
    assert.ok(n < MAX_WORDS, `${k} has ${n} words`);
    for (const t of [item.short, ...item.body]) assert.ok(!/\bwill (rise|fall)\b|you should|invest/i.test(t), `${k}: ${t}`);
  }
  assert.equal(explainers.items['mp-research'].link.url, 'https://www.bis.org/speeches/sp240124.htm');
  for (const w of ['supply', 'energy', 'Ukraine', 'government spending']) assert.ok(explainers.items['mp-pandemic'].body.join(' ').includes(w), w);
  for (const w of ['bank', 'growing economy', 'more slowly']) assert.ok(explainers.items['mp-why-not'].body.join(' ').includes(w), w);
  const html = fs.readFileSync(new URL('../money.html', import.meta.url), 'utf8');
  assert.ok(html.includes("Moving together doesn't prove that one causes the other."));
});

// ---------- builder helpers ----------
test('quarterly conversion: money at quarter end, inflation from the quarterly average index', () => {
  assert.deepEqual(quarterEndValues({ '2024-01': 1, '2024-02': 2, '2024-03': 3, '2024-06': 6 }), { '2024-Q1': 3, '2024-Q2': 6 });
  const idx = { '2024-01': 100, '2024-02': 101, '2024-03': 102, '2024-04': 103, '2024-05': 104 };
  assert.deepEqual(quarterlyAverage(idx), { '2024-Q1': 101 }, 'a quarter with a missing month is left out');
  assert.deepEqual(yoyQuarterly({ '2023-Q1': 100, '2024-Q1': 104, '2024-Q2': 105 }), { '2024-Q1': 4 });
  const monthly = {};
  for (let m = 1; m <= 12; m++) { monthly[`2021-${String(m).padStart(2, '0')}`] = 100; monthly[`2022-${String(m).padStart(2, '0')}`] = 105; }
  assert.deepEqual(annualAverageInflation(monthly), { 2022: 5 });
  const a = alignQuarters({ x: { '2024-Q1': 1, '2024-Q3': 3 }, y: null }, '2024-Q1', '2024-Q3');
  assert.deepEqual(a, { quarters: ['2024-Q1', '2024-Q2', '2024-Q3'], x: [1, null, 3], y: null });
});

test('growth rates distorted by an unadjusted definition change are removed', () => {
  const g = Object.fromEntries(quarterRange('2019-Q1', '2021-Q4').map((q, i) => [`${q.slice(0, 4)}-${String(q.slice(6) * 3).padStart(2, '0')}`, i]));
  const out = dropBreakDistortions(g, [{ month: '2020-03', adjusted: false }]);
  assert.ok(!('2020-03' in out) && !('2020-12' in out) && '2021-03' in out);
  assert.deepEqual(dropBreakDistortions(g, [{ month: '2020-03', adjusted: true }]), g);
});

test('BIS consumer prices: unzip and parse monthly index series only', () => {
  const csv = 'STRUCTURE,STRUCTURE_ID,ACTION,FREQ:Frequency,REF_AREA:Reference area,UNIT_MEASURE:Unit of measure,TIME_PERIOD:Time period or range,OBS_VALUE:Observation Value\n'
    + 'dataflow,BIS:WS_LONG_CPI(1.0),I,M: Monthly,US: United States,628: Index,2024-01,150.5\n'
    + 'dataflow,BIS:WS_LONG_CPI(1.0),I,M: Monthly,US: United States,771: Year-on-year changes,2024-01,3.1\n'
    + 'dataflow,BIS:WS_LONG_CPI(1.0),I,A: Annual,US: United States,628: Index,2024,151\n'
    + 'dataflow,BIS:WS_LONG_CPI(1.0),I,M: Monthly,FR: France,628: Index,2024-01,120\n';
  assert.deepEqual(parseBisCpi(csv, ['US', 'XM']), { US: { '2024-01': 150.5 }, XM: {} });
  // A minimal one-file ZIP (deflate), as the BIS bulk download is.
  const data = Buffer.from(csv);
  const comp = deflateRawSync(data);
  const name = Buffer.from('x.csv');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const cdOff = 30 + name.length + comp.length;
  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(46 + name.length, 12); eocd.writeUInt32LE(cdOff, 16);
  const zip = Buffer.concat([local, name, comp, cd, name, eocd]);
  assert.equal(unzipFirst(zip).toString(), csv);
});

test('the strength labels shown match the brief', () => {
  assert.deepEqual(STRENGTHS.map((s) => [s.label, s.min]), [['Strong', 0.7], ['Moderate', 0.4], ['Weak', 0.2], ['No clear link', 0]]);
});
