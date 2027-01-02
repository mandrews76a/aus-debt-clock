// The pages: shared parts in step, one main heading each, own metadata, own data,
// every link target present, and nothing from the old single page missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVED_OR_RETIRED } from './fixtures/moved.mjs';
import fs from 'node:fs';
import { buildAll, PAGES, GLOSSARY, SITE } from '../scripts/build-pages.mjs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = Object.fromEntries(PAGES.map((p) => [p.file, read(p.file)]));
const ids = (s) => new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test('header, menu, footer and head tags match the shared source (run scripts/build-pages.mjs)', () => {
  for (const r of buildAll()) assert.equal(r.before, r.after, `${r.file} is out of date`);
});

test('each page: one h1, the menu in the HTML with its own page marked, its own title and preview', () => {
  const titles = new Set();
  for (const p of PAGES) {
    const s = html[p.file];
    assert.equal((s.match(/<h1[\s>]/g) || []).length, 1, `${p.file} needs exactly one h1`);
    // Compare trends and Explained are in the menu twice (in the More list on phones, on the bar on wide screens); only one is ever shown.
    assert.equal((s.match(/aria-current="page"/g) || []).length, p.phoneMore ? 2 : 1, p.file);
    assert.equal((s.match(/class="nav-more[^"]* is-here[" ]/g) || []).length, p.group ? 1 : 0, `${p.file}: Economy marked when its page is inside`);
    assert.match(s, new RegExp(`<a href="${p.href.replace('.', '\\.')}"[^>]*aria-current="page"`), `${p.file} marks the wrong page`);
    for (const q of PAGES) assert.ok(s.includes(`<a href="${q.href}"`), `${p.file} menu lacks ${q.href}`);
    const url = SITE + (p.file === 'index.html' ? '' : p.file);
    assert.ok(s.includes(`<link rel="canonical" href="${url}">`), p.file);
    assert.ok(s.includes(`<meta property="og:url" content="${url}">`), p.file);
    assert.ok(fs.existsSync(new URL(`../${p.ogImage}`, import.meta.url)), `${p.ogImage} missing`);
    const t = s.match(/<title>([^<]+)<\/title>/)[1];
    assert.ok(!titles.has(t), `duplicate title ${t}`);
    titles.add(t);
    assert.ok(s.includes('<main id="main"'), p.file);
  }
});

test('each page loads only the data it needs', () => {
  const NEEDS = {
    home: ['federal', 'population', 'states', 'imf', 'fx', 'history', 'money-prices', 'economy', 'house-links', 'households', 'budget', 'trade', 'building', 'business', 'life', 'personal-tax'],
    debt: ['federal', 'population', 'states', 'history', 'spending', 'debt-detail', 'borrowing', 'budget', 'explainers'],
    world: ['imf', 'fx', 'federal'],
    money: ['money', 'money-prices', 'imf', 'population', 'explainers'],
    housing: ['housing', 'housing-coverage', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'explainers'],
    links: ['economy', 'housing', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'link-reasons', 'explainers'],
    jobs: ['economy', 'explainers'],
    productivity: ['economy', 'explainers'],
    rates: ['economy', 'house-links', 'explainers'],
    households: ['households', 'living', 'explainers'],
    building: ['building', 'explainers'],
    business: ['business', 'explainers'],
    life: ['life', 'explainers'],
    budget: ['budget', 'spending', 'tax-spending', 'debt-detail', 'borrowing', 'ageing', 'explainers'],
    trade: ['trade', 'explainers'],
    explained: ['explainers', 'federal', 'population', 'states', 'fx', 'imf', 'history', 'spending', 'money', 'money-prices', 'housing', 'house-links', 'federal-payments', 'imf-coverage', 'economy', 'households', 'budget', 'tax-spending', 'trade', 'building', 'business', 'living', 'life', 'debt-detail', 'borrowing', 'ageing', 'personal-tax'],
  };
  for (const p of PAGES) {
    const js = read(p.script);
    const names = [...js.matchAll(/loadData\(\[([^\]]+)\]\)/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
    assert.deepEqual(names.sort(), NEEDS[p.key].slice().sort(), p.script);
    assert.ok(!/from '\.\/app\.js'/.test(js));
  }
  assert.ok(!fs.existsSync(new URL('../js/app.js', import.meta.url)), 'the old all-in-one script is gone');
});

test('every link between pages points at a page and a section that exist', () => {
  // Sections filled in by script after load.
  const DYNAMIC = { 'explained.html': ['sources-money', 'sources-money-prices'] };
  const all = { ...html, 'sources.html': read('sources.html') };
  for (const [file, s] of Object.entries(all)) {
    for (const [, href] of s.matchAll(/href="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(href)) continue;
      const [path, frag] = href.split('#');
      const target = path === '' ? file : path.split('?')[0] === './' ? 'index.html' : path.split('?')[0];
      assert.ok(fs.existsSync(new URL(`../${target}`, import.meta.url)), `${file}: ${href}`);
      if (frag && target.endsWith('.html')) {
        const ok = ids(all[target] || read(target)).has(frag) || DYNAMIC[target]?.includes(frag);
        assert.ok(ok, `${file}: ${href} has no #${frag}`);
      }
    }
  }
  for (const f of ['js/money-ui.js', 'js/money-prices-ui.js', 'js/explainer.js']) {
    for (const [, href] of read(f).matchAll(/href: '([^']+\.html[^']*)'/g)) {
      const [path, frag] = href.split('#');
      assert.ok(ids(html[path]).has(frag) || ['sources-money', 'sources-money-prices'].includes(frag), `${f}: ${href}`);
    }
  }
});

test('the Explained page lists every explainer once, grouped by topic', () => {
  const explainers = JSON.parse(read('data/explainers.json'));
  const listed = GLOSSARY.flatMap((g) => g.keys);
  assert.equal(new Set(listed).size, listed.length, 'listed twice');
  assert.deepEqual(listed.slice().sort(), Object.keys(explainers.items).sort(), 'every explainer, and only those');
  for (const k of listed) assert.ok(html['explained.html'].includes(`id="term-${k}"`), k);
});

// Every element of the old single page, and where it lives now.

test('nothing from the old page is missing: every old id is on one of the new pages', () => {
  const old = ids(read('tests/fixtures/old-index.html'));
  const now = new Map();
  for (const p of PAGES) for (const id of ids(html[p.file])) now.set(id, [...(now.get(id) || []), p.file]);
  const missing = [...old].filter((id) => !now.has(id) && !MOVED_OR_RETIRED[id]);
  assert.deepEqual(missing, []);
  // Every old explainer slot, chart and table still exists.
  const oldSlots = [...read('tests/fixtures/old-index.html').matchAll(/data-explainer="([^"]+)"/g)].map((m) => m[1]);
  const newHtml = Object.values(html).join('\n');
  for (const k of oldSlots) assert.ok(newHtml.includes(`data-explainer="${k}"`), k);
});

test('sources.html forwards to Explained, with and without JavaScript', () => {
  const s = read('sources.html');
  assert.ok(s.includes('url=explained.html#sources'));
  assert.ok(s.includes("location.replace('explained.html'"));
  assert.ok(s.includes('<a href="explained.html#sources">'));
});
