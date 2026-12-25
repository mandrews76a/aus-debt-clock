import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { snapshot } from './tools/money-prices-snapshot.mjs';
import { yearInPandemic } from '../js/link.js';

test('money and prices tool gives exactly the same results as before code was shared', () => {
  const data = JSON.parse(fs.readFileSync('tests/fixtures/money-prices-data.json', 'utf8'));
  const want = JSON.parse(fs.readFileSync('tests/fixtures/money-prices-snapshot.json', 'utf8')).results;
  const got = JSON.parse(JSON.stringify(snapshot(data)));
  assert.equal(Object.keys(got).length, Object.keys(want).length);
  for (const k of Object.keys(want)) assert.deepEqual(got[k], want[k], k);
});

test('pandemic years: any quarter in 2020 to 2023', () => {
  assert.equal(yearInPandemic('2018-19'), false);
  assert.equal(yearInPandemic('2019-20'), true);
  assert.equal(yearInPandemic('2023-24'), true);
  assert.equal(yearInPandemic('2024-25'), false);
  assert.equal(yearInPandemic('2019'), false);
  assert.equal(yearInPandemic(2020), true);
  assert.equal(yearInPandemic('2023'), true);
  assert.equal(yearInPandemic('2024'), false);
});
