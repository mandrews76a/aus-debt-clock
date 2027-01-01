// "What moves together?": calculations, wording, blocked pairs, sourced reasons, and agreement with the Housing page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../js/links.js';
import * as HL from '../js/house-links.js';
import { addQuarters, pearson } from '../js/link.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
const data = { economy: read('economy'), housing: read('housing'), links: read('house-links'), money: read('money-prices'), history: read('history'), payments: read('federal-payments'), coverage: read('imf-coverage') };
const reasons = read('link-reasons');
const explainers = read('explainers').items;
const pairs = L.ORDER.flatMap((a) => L.ORDER.filter((b) => b !== a).map((b) => [a, b]));

test('house price pairs give exactly the Housing page results, for every country, period and delay', () => {
  let n = 0;
  for (const code of Object.keys(data.housing.countries)) for (const [k, measure] of [['cash', 'rates'], ['inflation', 'inflation'], ['money', 'money'], ['debt', 'debt'], ['spending', 'spending']]) {
    for (const period of Object.keys(HL.PERIODS)) for (const delay of HL.delaysFor(measure)) {
      const h = HL.analyse(data, code, { measure, period, delay, basis: 'nominal' });
      const l = L.analyse(data, code, k, 'house', { period, delay });
      assert.deepEqual([l.available, l.n, l.r, l.strength], [h.available, h.n, h.r, h.strength], `${code} ${k} ${period} ${delay}`);
      n++;
    }
  }
  assert.ok(n > 4000);
});

test('pairs built from the same figure are blocked both ways round, with a reason', () => {
  const bad = pairs.filter(([a, b]) => L.blocked(a, b)).map((p) => p.join());
  assert.equal(bad.length, 12);
  for (const [a, b] of pairs) assert.equal(L.blocked(a, b), L.blocked(b, a));
  for (const p of ['productivity,gdp', 'debt,gdp', 'spending,gdp', 'debt,spending', 'productivity,debt', 'productivity,spending']) assert.ok(bad.includes(p), p);
  assert.equal(L.analyse(data, 'AU', 'gdp', 'debt').available, false);
});

test('no change is calculated across a break in a series', () => {
  const b = data.economy.measures.unemployment.countries.KR.breaks[0];
  const x = L.series(data, 'KR', 'unemployment').x;
  for (let i = 0; i < 4; i++) assert.equal(x[addQuarters(b, i)], undefined);
  assert.notEqual(x[addQuarters(b, 4)], undefined);
});

test('partial correlation: removes a shared cause, and leaves an unrelated measure alone', () => {
  assert.ok(Math.abs(L.partial(0.64, 0.8, 0.8)) < 1e-9);
  assert.equal(L.partial(0.5, 0, 0), 0.5);
  assert.equal(L.partial(0.5, 1, 0.5), null);
  // Against the textbook definition: correlate what is left after a straight-line fit on z.
  const res = L.analyse(data, 'AU', 'unemployment', 'wages');
  const Z = L.series(data, 'AU', 'inflation').x;
  const p = res.pairs.filter((r) => Z[r.xp] != null);
  const z = p.map((r) => Z[r.xp]);
  const mean = (v) => v.reduce((s, i) => s + i, 0) / v.length;
  const rest = (v) => { const [mv, mz] = [mean(v), mean(z)]; const slope = v.reduce((s, i, j) => s + (i - mv) * (z[j] - mz), 0) / z.reduce((s, i) => s + (i - mz) ** 2, 0); return v.map((i, j) => i - mv - slope * (z[j] - mz)); };
  const want = pearson(rest(p.map((r) => r.x)), rest(p.map((r) => r.y))).r;
  assert.equal(L.allowing(data, 'AU', 'unemployment', 'wages', 'inflation').after, Math.round(want * 100) / 100);
});

test('a yearly pair uses every year with both figures, whichever measure comes first', () => {
  const [x, y] = ['inflation', 'debt'].map((k) => L.series(data, 'AU', k).x);
  const want = Object.keys(x).filter((q) => q.endsWith('Q2') && y[addQuarters(q, 8)] != null).length;
  assert.equal(L.analyse(data, 'AU', 'inflation', 'debt', { period: 'all', delay: 24 }).n, want);
});

test('the two halves cover all the figures once, in order', () => {
  const h = L.halves(data, 'AU', 'cash', 'inflation', { delay: 12 });
  const full = L.analyse(data, 'AU', 'cash', 'inflation', { delay: 12, period: 'all' });
  assert.equal(h.parts[0].n + h.parts[1].n, full.n);
  assert.ok(h.parts[0].pairs.at(-1).xp < h.parts[1].pairs[0].xp);
});

test('every Australian pair, period and delay: wording is complete, matches the numbers, and never claims a cause', () => {
  for (const [a, b] of pairs) for (const period of Object.keys(L.PERIODS)) for (const delay of L.delaysFor(a, b)) {
    const res = L.analyse(data, 'AU', a, b, { period, delay });
    const f = L.finding(data, res);
    const t = `${f.text} ${L.resultLine(res)}`;
    assert.ok(!/NaN|undefined|null/.test(t), t);
    assert.ok(!/(inflation|growth\S*( in output per hour)?) were /.test(f.text), t);
    assert.ok(!/\b(caus|because of|led to|leads to|due to|result(s|ed)? in|made )/i.test(f.text), t);
    if (res.enough && !res.flat && res.available) {
      assert.equal(f.kind, res.strength);
      if (res.strength !== 'none') assert.ok(f.text.includes(res.r > 0 ? L.wordsFor(b).up : L.wordsFor(b).down), t);
    }
  }
});

test('clues for every Australian pair read properly', () => {
  for (const [a, b] of pairs.filter(([x, y]) => !L.blocked(x, y))) {
    const { state, controls } = L.settle(data, { ...L.DEFAULTS, a, b });
    for (const t of [L.whichFirst(data, 'AU', a, b, state).text, L.halves(data, 'AU', a, b, state).text, L.pandemic(data, 'AU', a, b, state)?.text ?? 'ok', L.allowing(data, 'AU', a, b, state.control, state).text]) assert.ok(t && !/NaN|undefined|null/.test(t), `${a} ${b}: ${t}`);
    for (const z of controls) assert.ok(!L.blocked(a, z) && !L.blocked(b, z) && z !== a && z !== b);
  }
});

test('reasons: each has a source with a link, or an existing explainer, and joins two comparable measures', () => {
  const seen = new Set();
  for (const e of reasons.edges) {
    assert.ok(L.MEASURES[e.from] && L.MEASURES[e.to] && !L.blocked(e.from, e.to), `${e.from} ${e.to}`);
    assert.ok(!seen.has(`${e.from},${e.to}`), 'listed twice');
    seen.add(`${e.from},${e.to}`);
    if (e.explainer) assert.ok(explainers[e.explainer], e.explainer);
    else assert.ok(e.text && /^[+-]$/.test(e.sign) && /^https:/.test(reasons.sources[e.source]?.url), `${e.from} ${e.to}`);
  }
  const r = L.reasonsFor(reasons, 'unemployment', 'wages');
  assert.deepEqual([r.forward.to, r.reverse.to], ['wages', 'unemployment']);
  assert.deepEqual(r.both.map((z) => z.key), ['gdp']);
  assert.equal(L.reasonsFor(reasons, 'homeLoan', 'cash').forward, null);
  assert.equal(L.reasonsFor(reasons, 'cash', 'homeLoan').forward.to, 'homeLoan');
});

test('countries: one period for all, and figures that stopped long ago do not cut the others short', () => {
  const { rows, end } = L.compareRows(data, ['EU'], 'productivity', 'unemployment', { period: 'all', delay: 12 });
  assert.ok(end >= '2026-Q1', end);
  assert.match(rows.find((r) => r.code === 'SK').reason, /stops in 202/);
  for (const r of rows.filter((x) => x.res)) assert.ok(r.res.last <= end);
  // Australia uses the same source as everyone else here.
  assert.equal(rows[0].res.source, 'shared');
  assert.ok(!L.compareRows(data, ['G20'], 'cash', 'unemployment').rows.find((r) => r.code === 'AR').reason.includes('house price'));
});

test('address settings: bad values fall back and good ones survive a round trip', () => {
  const go = (s) => { const x = L.settle(data, L.parse(s, data)); return L.serialize(x.state, x.controls); };
  assert.equal(go(''), '');
  assert.equal(go('?xa=nope&xb=constructor&xc=ZZ&xp=x&xd=7&xs=AU,ZZ'), 'xs=');
  assert.equal(go('?xa=wages&xb=wages'), 'xa=wages');
  const q = 'xa=unemployment&xb=inflation&xc=US&xp=all&xd=6&xz=house&xs=JP%2CEU';
  assert.equal(go(`?${q}`), q);
  assert.equal(go('?xa=wages&xb=inflation&xc=US'), 'xa=wages&xb=inflation');
});

test('the grid and country headlines keep every count, in the headline or on the line below', () => {
  const g = (strong, moderate, weak, none) => L.gridText({ total: strong + moderate + weak + none, counts: { strong, moderate, weak, none } });
  assert.equal(g(0, 15, 34, 49).text, '15 of 98 comparisons show a moderate link, and none a strong one');
  assert.match(g(0, 15, 34, 49).detail, /^Of the 98 with enough data, none show a strong link, 15 a moderate one, 34 a weak one and 49 no clear link\.$/);
  assert.equal(g(1, 2, 3, 4).text, '1 of 10 comparisons shows a strong link');
  assert.equal(g(0, 0, 3, 4).text, 'None of 7 comparisons show a strong link');
  assert.match(g(0, 0, 0, 0).text, /^No pair/);
  const state = { ...L.parse('', data) };
  const r = L.compareRows(data, ['G7'], state.a, state.b, state);
  const t = L.compareText(r.rows, state.a, state.b);
  const counts = [...`${t.text} ${t.detail}`.matchAll(/ in (\d+)/g)].map((m) => Number(m[1]));
  assert.equal(counts.reduce((a, b) => a + b, 0), Number(t.text.match(/of (\d+) countries/)[1]));
  assert.ok(counts.every((n) => n <= counts[0]), 'the most common result leads');
});
