// The two colour themes: enough contrast, the two copies of the light colours match, and no colour is
// written outside the lists at the top of css/site.css (it would not change with the theme).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shownTheme, nextTheme, initTheme, BAR } from '../js/theme.js';
import { homeSparks, cashMonths } from '../js/sparks.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const css = read('css/site.css');
const block = (sel) => { const i = css.indexOf(sel); assert.ok(i >= 0, sel); return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i)); };
const tokens = (b) => Object.fromEntries([...b.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
const dark = tokens(block(':root {\n  color-scheme: dark;'));
const light = tokens(block(':root[data-theme="light"]'));
const device = tokens(block(':root:not([data-theme="dark"])'));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));

test('the two copies of the light colours match, and both themes set the same colours', () => {
  assert.deepEqual(device, light);
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());
  assert.equal(BAR.light, light['--bg']);
  assert.equal(BAR.dark, dark['--bg']);
});

for (const [name, t] of [['dark', dark], ['light', light]]) {
  test(`${name} theme: text is at least 4.5:1, and bars, lines and borders of controls at least 3:1`, () => {
    const check = (fg, bg, min) => { const c = contrast(rgb(t[fg]), rgb(t[bg])); assert.ok(c >= min, `${name}: ${fg} on ${bg} is ${c.toFixed(2)}:1`); };
    for (const bg of ['--bg', '--surface']) {
      for (const fg of ['--text', '--text-2', '--text-3', '--link', '--link-hover', '--debt-text', '--au-text']) check(fg, bg, 4.5);
      // Lines carry their name at the end in the same colour, so they need text contrast too.
      for (const fg of ['--debt', '--debt-2', '--au', '--s1', '--s2', '--s3', '--s4', '--s5']) check(fg, bg, 4.5);
      for (const fg of ['--neutral-bar', '--focus']) check(fg, bg, 3);
    }
    for (const fg of ['--text', '--text-2', '--text-3', '--au-text', '--link']) check(fg, '--surface-2', 4.5);
    check('--text', '--select-bg', 4.5);
    check('--on-link', '--link', 4.5);
    check('--on-link', '--link-hover', 4.5);
    check('--warn-text', '--warn-bg', 4.5);
  });
  test(`${name} theme: words on the shaded grids are at least 4.5:1`, () => {
    for (const [heat, p] of [['--heat-1', 0.7], ['--heat-1', 0.62], ['--heat-2', 0.62]]) {
      const c = contrast(rgb(t['--text']), mix(rgb(t[heat]), rgb(t['--surface']), p));
      assert.ok(c >= 4.5, `${heat} at ${p}: ${c.toFixed(2)}`);
    }
  });
}

test('no colour is written outside the theme lists', () => {
  const rest = css.slice(css.indexOf('*, *::before'));
  assert.deepEqual(rest.match(/#[0-9a-f]{3,8}\b(?=[^{}]*[;}])|rgba?\(/gi) ?? [], []);
  for (const f of fs.readdirSync(new URL('../js', import.meta.url))) {
    if (['snapshot.js', 'theme.js'].includes(f)) continue; // the downloaded picture is always dark
    assert.doesNotMatch(read(`js/${f}`), /['"`]#[0-9a-f]{6}['"`]/i, f);
  }
});

test('every colour used is in the lists', () => {
  const known = new Set([...Object.keys(dark), ...Object.keys(tokens(css))]);
  const files = [...fs.readdirSync(new URL('../js', import.meta.url)).map((f) => `js/${f}`), 'css/site.css', 'money.html', 'debt.html'];
  for (const f of files) for (const m of read(f).matchAll(/var\((--[\w-]+)/g)) assert.ok(known.has(m[1]), `${f}: ${m[1]}`);
});

test('the theme follows the device until the reader chooses, and can go back', () => {
  assert.equal(shownTheme(undefined, true), 'light');
  assert.equal(shownTheme(null, false), 'dark');
  assert.equal(shownTheme('dark', true), 'dark');
  assert.equal(shownTheme('nonsense', true), 'light');
  assert.deepEqual(nextTheme(undefined, false), { theme: 'light', stored: 'light' });
  assert.deepEqual(nextTheme('light', false), { theme: 'dark', stored: null });
  assert.deepEqual(nextTheme(undefined, true), { theme: 'dark', stored: 'dark' });
  assert.deepEqual(nextTheme('dark', true), { theme: 'light', stored: null });
});

test('the theme button works when the browser blocks storage', () => {
  let press;
  const attrs = {};
  const button = { hidden: true, setAttribute: (k, v) => { attrs[k] = v; }, addEventListener: (_, f) => { press = f; } };
  const doc = { getElementById: () => button, documentElement: { dataset: {} }, querySelectorAll: () => [] };
  const win = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, get localStorage() { throw new Error('blocked'); } };
  initTheme(doc, win);
  assert.equal(button.hidden, false);
  assert.equal(attrs['aria-label'], 'Switch to the light theme');
  press();
  assert.equal(doc.documentElement.dataset.theme, 'light');
  assert.equal(attrs['aria-label'], 'Switch to the dark theme');
  press();
  assert.equal(doc.documentElement.dataset.theme, undefined);
});

test('small Home charts: first and last figures match the data, estimates are marked, missing data gives no chart', () => {
  const d = (n) => JSON.parse(read(`data/${n}.json`));
  const economy = d('economy');
  const s = homeSparks({ budget: d('budget'), economy, links: d('house-links'), households: d('households'), trade: d('trade'), building: d('building'), business: d('business') });
  assert.deepEqual(Object.keys(s).sort(), ['budget', 'building', 'business', 'households', 'jobs', 'productivity', 'rates', 'trade'].map((k) => `find-${k}`));
  for (const [k, v] of Object.entries(s)) {
    assert.ok(v.points.length > 10 && v.points.length <= 121, k);
    assert.doesNotMatch(v.text, /undefined|NaN|null/);
  }
  const u = economy.australia.unemployment.monthly.values.filter((v) => v != null);
  assert.equal(s['find-jobs'].points.at(-1).value, u.at(-1));
  assert.ok(s['find-jobs'].text.includes(`${u.at(-1).toFixed(1)}%`));
  assert.equal(s['find-rates'].points.at(-1).value, d('house-links').australia.today.rate);
  const b = s['find-budget'];
  assert.equal(b.points.filter((p) => p.projected).length, d('budget').years.filter((r) => r.estimate).length);
  assert.match(b.text, /Dashed: official estimates/);
  assert.deepEqual(homeSparks({}), {});
  assert.deepEqual(homeSparks({ economy: null, links: { australia: {} } }), {});
});

test('the cash rate line steps in the month a decision took effect', () => {
  const m = cashMonths([{ date: '2024-02-07', rate: 4 }, { date: '2025-06-15', rate: 3.5 }], 1);
  assert.equal(m.length, 13);
  assert.deepEqual([m[0].value, m[11].value, m[12]], [4, 4, { label: 'June 2025', value: 3.5 }]);
  assert.deepEqual(cashMonths([]), []);
});
