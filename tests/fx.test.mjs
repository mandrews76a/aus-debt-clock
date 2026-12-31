import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { AREAS, FX_SERIES, readRates, ratesPerAud, fxErrors, dailyFx } from '../scripts/lib/fx-build.mjs';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const PER_USD = { AUD: 1.6, EUR: 0.88, GBP: 0.8, JPY: 160, CAD: 1.4, CNY: 6.4, NZD: 1.76 };

/** A one-file zip laid out like the BIS bulk download. */
function zipOf(rows) {
  const csv = ['STRUCTURE,STRUCTURE_ID,ACTION,FREQ:Frequency,REF_AREA:Reference area,CURRENCY:Currency,COLLECTION:Collection,TIME_PERIOD:Time period or range,OBS_VALUE:Observation Value',
    ...rows.map(([f, a, c, col, t, v]) => `dataflow,BIS:WS_XRU(1.0),I,${f}: x,${a}: x,${c}: x,${col}: x,${t},${v}`)].join('\n');
  const data = zlib.deflateRawSync(Buffer.from(csv));
  const name = Buffer.from('x.csv');
  const len = Buffer.byteLength(csv);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(len, 22); local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(len, 24); dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(dir.length + name.length, 12); end.writeUInt32LE(30 + name.length + data.length, 16);
  return Buffer.concat([local, name, data, dir, name, end]);
}

test('BIS rates for one US dollar become rates for one Australian dollar', () => {
  const rows = Object.entries(AREAS).map(([c, a]) => ['M', a, c, 'E', '2026-11', PER_USD[c]]);
  // Monthly averages and other countries must be ignored.
  const perUsd = readRates(zipOf([...rows, ['M', 'AU', 'AUD', 'A', '2026-11', 9], ['M', 'CH', 'CHF', 'E', '2026-11', 9]]));
  const r = ratesPerAud(perUsd, ['2026-11', '2026-12']);
  assert.deepEqual(r['2026-11'], { USD: 0.625, EUR: 0.55, GBP: 0.5, JPY: 100, CAD: 0.875, CNY: 4, NZD: 1.1 });
  assert.ok(Object.values(r['2026-12']).every((v) => v === null), 'a month without a figure stays empty');
  assert.throws(() => readRates(zipOf(rows.slice(1))), /AUD/);
});

test('a stored month-end rate that moves or disappears is refused', () => {
  const old = { '2026-11': { USD: 0.66 } };
  assert.deepEqual(fxErrors({ '2026-11': { USD: 0.661 }, '2026-12': { USD: null } }, old), []);
  assert.match(fxErrors({ '2026-11': { USD: 1.51 } }, old)[0], /USD 2026-11/);
  assert.match(fxErrors({ '2026-11': { USD: null } }, old)[0], /missing/);
});

test('the daily rate is the latest one, and an old or impossible one is refused', () => {
  const day = (t, v) => ['D', 'AU', 'AUD', 'A', t, v];
  const fx = dailyFx(zipOf([day('2026-12-18', 1.5), day('2026-12-21', 1.6)]), '2026-12-31');
  assert.equal(fx.usdPerAud, 0.625);
  assert.equal(fx.asAt, '2026-12-21');
  assert.throws(() => dailyFx(zipOf([day('2026-10-01', 1.6)]), '2026-12-31'), /latest daily rate is for/);
  assert.throws(() => dailyFx(zipOf([day('2026-12-21', 0.6)]), '2026-12-31'), /outside/);
});

test('no stored exchange rate comes from the Reserve Bank table', () => {
  const [fx, money] = [load('fx'), load('money').fx];
  for (const s of [fx.source, money.source]) assert.match(s, /^Bank for International Settlements/);
  assert.deepEqual(money.series, FX_SERIES);
  // The two files and the Trade page use the same BIS dataset, so they must be close.
  const trade = load('trade').australia.dollar.monthly;
  const [y, m] = trade.first.split('-').map(Number);
  for (const [k, r] of Object.entries(money.rates)) {
    const avg = trade.values[(Number(k.slice(0, 4)) - y) * 12 + Number(k.slice(5)) - m];
    if (avg != null) assert.ok(Math.abs(r.USD * 100 / avg - 1) < 0.08, `${k}: ${r.USD} against an average of ${avg} cents`);
  }
});
