import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyTarget, otherToolLink, compareIsCustom, pricesIsCustom, moneyIsCustom } from '../js/legacy.js';
import { keepOnly } from '../js/url.js';

const DY = 2026; // default comparison year in these tests

test('plain links to Home never redirect', () => {
  assert.equal(legacyTarget('', ''), null);
  assert.equal(legacyTarget('?utm_source=x', ''), null);
  assert.equal(legacyTarget('', '#main'), null);
});

test('section anchors go to the matching page, carrying the settings', () => {
  assert.equal(legacyTarget('', '#compare'), 'world.html#compare');
  assert.equal(legacyTarget('', '#money'), 'money.html#money');
  assert.equal(legacyTarget('', '#prices'), 'money.html#prices');
  assert.equal(legacyTarget('?pc=US&pd=24', '#prices'), 'money.html?pc=US&pd=24#prices');
  assert.equal(legacyTarget('?m=net&cmp=USA', '#prices'), 'money.html?m=net&cmp=USA#prices');
});

test('#me stays on Home, where the calculator still is', () => {
  assert.equal(legacyTarget('', '#me'), null);
  assert.equal(legacyTarget('?pc=US', '#me'), null);
});

test('the example old link (all defaults) opens World with every setting', () => {
  const s = '?m=debt&cmp=MAE&y=2026&pc=AU&pp=since2000&pd=12';
  assert.equal(legacyTarget(s, '', { defaultYear: DY }), `world.html${s}`);
});

test('only one tool customised: open that tool', () => {
  assert.equal(legacyTarget('?m=net&cmp=MAE&y=2026&pc=AU&pp=since2000&pd=12', '', { defaultYear: DY }), 'world.html?m=net&cmp=MAE&y=2026&pc=AU&pp=since2000&pd=12');
  assert.equal(legacyTarget('?m=debt&cmp=MAE&y=2026&pc=US&pp=since2000&pd=12', '', { defaultYear: DY }), 'money.html?m=debt&cmp=MAE&y=2026&pc=US&pp=since2000&pd=12#prices');
  assert.equal(legacyTarget('?mau=m1', ''), 'money.html?mau=m1#money');
  assert.equal(legacyTarget('?pg=1', ''), 'money.html?pg=1#prices');
  assert.equal(legacyTarget('?cmp=USA,GBR', ''), 'world.html?cmp=USA%2CGBR');
});

test('both customised: open World', () => {
  assert.equal(legacyTarget('?cmp=USA&pc=US', ''), 'world.html?cmp=USA&pc=US');
});

test('an old year counts only when it differs from the default year', () => {
  assert.equal(compareIsCustom('?m=debt&cmp=MAE&y=2026', DY), false);
  assert.equal(compareIsCustom('?m=debt&cmp=MAE&y=2019', DY), true);
  assert.equal(compareIsCustom('?y=2019', null), false);
  assert.equal(legacyTarget('?y=2019&pc=US', '', { defaultYear: DY }), 'world.html?y=2019&pc=US');
  assert.equal(legacyTarget('?y=2026&pc=US', '', { defaultYear: DY }), 'money.html?y=2026&pc=US#prices');
});

test('defaults are recognised for every key', () => {
  assert.equal(compareIsCustom('?cmp=mae'), false);
  assert.equal(compareIsCustom('?cmp='), true);
  assert.equal(pricesIsCustom('?pc=AU&pp=since2000&pd=12'), false);
  assert.equal(pricesIsCustom('?pd=0'), true);
  assert.equal(pricesIsCustom('?pp=all'), true);
  assert.equal(moneyIsCustom('?mm=growth&mc=GB,US,EA&mau=broad'), false);
  assert.equal(moneyIsCustom('?mm=perPerson'), true);
  assert.equal(moneyIsCustom('?mc=US'), true);
});

test('the other tool\'s settings get a link when both were set', () => {
  const w = otherToolLink('?cmp=USA&pc=US&pd=24', 'world');
  assert.equal(w.href, 'money.html?pc=US&pd=24#prices');
  const m = otherToolLink('?m=net&pc=US', 'money');
  assert.equal(m.href, 'world.html?m=net');
  assert.equal(otherToolLink('?cmp=MAE&pc=AU', 'world'), null);
  assert.equal(otherToolLink('?pc=US', 'money'), null);
});

test('keepOnly keeps just one page\'s settings', () => {
  assert.equal(keepOnly('?m=net&pc=US&mau=m1&x=1', ['pc', 'mau']), 'pc=US&mau=m1');
  assert.equal(keepOnly('', ['pc']), '');
});
