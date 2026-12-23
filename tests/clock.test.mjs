import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { interpolate, clockFromFigures, parseOffsetTime } from '../js/clock.js';

const federal = JSON.parse(fs.readFileSync(new URL('../data/federal.json', import.meta.url)));

for (const [name, def] of Object.entries(federal.clocks)) {
  test(`${name} clock equals the official actual on its as-at date and the forecast on its target date`, () => {
    const c = clockFromFigures(def, federal.figures);
    assert.ok(c, 'clock built');
    const t0 = parseOffsetTime(c.start.time);
    const t1 = parseOffsetTime(c.end.time);
    assert.equal(interpolate(c.start, c.end, t0).value, federal.figures[def.from].value);
    assert.equal(interpolate(c.start, c.end, t1).value, federal.figures[def.to].value);
    const mid = interpolate(c.start, c.end, (t0 + t1) / 2);
    assert.equal(mid.status, 'running');
    assert.ok(Math.abs(mid.value - (c.start.value + c.end.value) / 2) < 1);
  });

  test(`${name} clock stops at the forecast once its date passes`, () => {
    const c = clockFromFigures(def, federal.figures);
    const later = parseOffsetTime(c.end.time) + 400 * 86400e3;
    const r = interpolate(c.start, c.end, later);
    assert.equal(r.value, c.end.value);
    assert.equal(r.status, 'stale');
  });
}

test('rate is derived from the two official figures, never hard-coded', () => {
  const c = clockFromFigures(federal.clocks.gross, federal.figures);
  const r = interpolate(c.start, c.end, parseOffsetTime(c.start.time));
  const secs = (parseOffsetTime(c.end.time) - parseOffsetTime(c.start.time)) / 1000;
  assert.equal(r.ratePerSecond, (c.end.value - c.start.value) / secs);
  // Hand check: $1,026.0b - $1,008.892b over 4 Dec 2026 23:59:59 AEDT -> 30 Jun 2027 23:59:59 AEST
  // = 208 days + 1 hour = 17,974,800 s -> $951.78/s
  assert.equal(secs, 17_974_800);
  assert.ok(Math.abs(r.ratePerSecond - 951.78) < 0.01);
});

test('every timestamp carries an explicit offset (same number for every visitor)', () => {
  for (const f of Object.values(federal.figures)) assert.match(f.asAtTime, /[+-]\d{2}:\d{2}$/);
  assert.throws(() => parseOffsetTime('2027-06-30T23:59:59'));
});

test('every figure is fully sourced', () => {
  for (const [k, f] of Object.entries(federal.figures)) {
    for (const field of ['value', 'unit', 'asAt', 'definition', 'source', 'sourceUrl', 'lastChecked']) {
      assert.ok(f[field] !== undefined && f[field] !== '', `${k}.${field}`);
    }
  }
});

test('explainer facts are fully sourced', () => {
  for (const [k, f] of Object.entries(federal.facts || {})) {
    for (const field of ['value', 'unit', 'asAt', 'definition', 'source', 'sourceUrl', 'lastChecked']) assert.ok(f[field] !== undefined && f[field] !== '', `${k}.${field}`);
  }
});
