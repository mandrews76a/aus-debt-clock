import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { debtFinding, worldFinding, pricesFinding } from '../js/home.js';
import { analyse } from '../js/money-prices.js';
import { perPersonSentence } from '../js/format.js';

const rows = (a, b) => ({ rows: [{ year: '2024-25', estimate: false, grossPctGdp: 30 }, { year: '2025-26', estimate: false, grossPctGdp: a }, { year: '2029-30', estimate: true, grossPctGdp: b }] });

test('debt finding: every version', () => {
  assert.equal(debtFinding(rows(33.1, 36.2)).headline, 'Federal gross debt is forecast to rise to 36.2% of the economy by 2029-30');
  assert.equal(debtFinding(rows(36.2, 33.1)).headline, 'Federal gross debt is forecast to fall to 33.1% of the economy by 2029-30');
  assert.equal(debtFinding(rows(33.1, 33.4)).headline, 'Federal gross debt is forecast to stay at about 33.4% of the economy until 2029-30');
  assert.equal(debtFinding(rows(33.1, 33.6)).kind, 'rise');
  assert.equal(debtFinding(rows(33.1, 32.6)).kind, 'fall');
  assert.match(debtFinding(rows(33.1, 36.2)).detail, /^It was 33.1% in 2025-26, the latest actual year\. .*federal government only\.$/);
  // A peak before the last year
  const h = (...v) => debtFinding({ rows: [{ year: '2025-26', estimate: false, grossPctGdp: 33.1 }, ...v.map((grossPctGdp, i) => ({ year: `${2026 + i}-${27 + i}`, estimate: true, grossPctGdp }))] });
  assert.equal(h(33.2, 35.1, 36.3, 36.2).headline, 'Federal gross debt is forecast to peak at 36.3% of the economy in 2028-29');
  assert.equal(h(33.2, 35.1, 36.3, 36.2).detail, 'It is then forecast to be 36.2% by 2029-30. It was 33.1% in 2025-26, the latest actual year. Figures are for 30 June each year. Official budget estimates, federal government only.');
  assert.equal(h(34, 32).kind, 'peak', 'a peak is reported even if debt ends lower');
  assert.equal(h(33.3, 31).kind, 'fall', 'a small rise first is not a peak');
  assert.equal(h(35, 36.3, 36.3).headline, 'Federal gross debt is forecast to rise to 36.3% of the economy by 2028-29');
  assert.equal(h(35, 36.34, 36.31).kind, 'rise', 'years that look the same when rounded are not a peak');
  assert.equal(debtFinding(null), null);
  assert.equal(debtFinding({ rows: [{ year: '2025-26', estimate: false, grossPctGdp: 30 }] }), null);
});

test('debt finding with the real data', () => {
  const h = JSON.parse(fs.readFileSync('data/history.json', 'utf8'));
  assert.match(debtFinding(h).headline, /^Federal gross debt is forecast to (rise|fall|stay|peak)/);
  const top = Math.max(...h.rows.filter((r) => r.estimate).map((r) => r.grossPctGdp));
  assert.ok(debtFinding(h).headline.includes(`${top}%`), 'the highest forecast year is the one reported');
});

test('world finding: every version, from the numbers shown', () => {
  const w = (a, g) => worldFinding(a, g, 2026, 'IMF projection').phrase;
  assert.equal(w(52.6, 123.9), 'less than half');
  assert.equal(w(50, 100), 'lower than');
  assert.equal(w(89, 100), 'lower than');
  assert.equal(w(90, 100), 'about the same as');
  assert.equal(w(110, 100), 'about the same as');
  assert.equal(w(111, 100), 'higher than');
  assert.equal(w(200, 100), 'more than double');
  const f = worldFinding(52.6, 123.9, 2026, 'IMF projection');
  assert.equal(f.headline, "Australia's government debt is less than half the G7's, relative to the size of its economy");
  assert.equal(f.detail, 'Australia 52.6% of GDP, G7 123.9%, 2026 (IMF projection). All levels of government: federal, state and local.');
  assert.equal(worldFinding(null, 100), null);
  assert.equal(worldFinding(50, 0), null);
});

test('prices finding: every version, never says "cause" except in the caution', () => {
  const base = { n: 100, enough: true, r: 0.23, delay: 12, first: '2000-Q1', last: '2026-Q3', flat: false };
  const f = (o) => pricesFinding({ ...base, ...o });
  assert.equal(f({ strength: 'weak', direction: 'same' }).headline, 'From 2000 to 2026, money growth and inflation in Australia had only a weak link');
  assert.equal(f({ strength: 'moderate', direction: 'same' }).headline, 'From 2000 to 2026, money growth and inflation in Australia had a moderate link');
  assert.equal(f({ strength: 'strong', direction: 'same' }).headline, 'From 2000 to 2026, money growth and inflation in Australia had a strong link');
  assert.equal(f({ strength: 'none', direction: null }).headline, 'From 2000 to 2026, money growth and inflation in Australia had no clear link');
  assert.equal(f({ strength: 'weak', direction: 'opposite', r: -0.3 }).headline, 'From 2000 to 2026, money growth and inflation in Australia had only a weak link, moving in opposite directions');
  assert.equal(f({ strength: 'moderate', flat: true }).strength, 'none');
  assert.equal(f({ enough: false }), null);
  assert.equal(pricesFinding({ n: 0 }), null);
  const d = f({ strength: 'weak', direction: 'same' }).detail;
  assert.equal(d, "Money growth compared with inflation 12 months later (correlation 0.23). Moving together doesn't prove that one causes the other.");
  for (const k of ['weak', 'moderate', 'strong', 'none']) assert.doesNotMatch(f({ strength: k, direction: 'same' }).headline, /caus/i);
});

test('prices finding with the real data matches the tool\'s default verdict', () => {
  const p = JSON.parse(fs.readFileSync('data/money-prices.json', 'utf8'));
  const res = analyse(p.countries.AU);
  const f = pricesFinding(res);
  assert.ok(f.headline.includes(res.strength === 'weak' ? 'only a weak link' : res.strength));
});

test('per person sentence rounds to the nearest $100', () => {
  assert.equal(perPersonSentence(35861.4), "That's about $35,900 for every person in Australia.");
  assert.equal(perPersonSentence(35849), "That's about $35,800 for every person in Australia.");
});
