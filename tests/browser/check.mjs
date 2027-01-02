// Browser checks across every page: console errors, layout overflow, menu, old links,
// state toggle, comparison, money and prices, keyboard and touch use.
// Usage: node tests/browser/check.mjs [--shots]   (screenshots go to ./screenshots/)
// The parts do not depend on each other, so they can run at the same time, each as its own command:
//   node tests/browser/check.mjs --part=layout     (also: general, housing, links, links2, economy, together, households, government, life, pages, theme)
// Two at a time is enough for a computer with 4 GB of memory.
// With no --part, everything runs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve } from '../../scripts/serve.mjs';

const shots = process.argv.includes('--shots');
const PARTS = ['layout', 'general', 'housing', 'links', 'links2', 'economy', 'together', 'households', 'government', 'life', 'pages', 'theme', 'metrics'];
const only = process.argv.find((a) => a.startsWith('--part='))?.slice(7);
if (only && !PARTS.includes(only)) throw new Error(`Unknown part "${only}": use ${PARTS.join(', ')}`);
const runs = (part) => !only || only === part;
const PORT = 8765 + PARTS.indexOf(only) + 1;
const server = await serve(PORT);
const BASE = `http://127.0.0.1:${PORT}/`;
const W = BASE + 'world.html';
const M = BASE + 'money.html';
const browser = await chromium.launch();
const failures = [];
const fail = (m) => {
  failures.push(m);
  console.error('FAIL ' + m);
};
const pass = (m) => console.log('ok   ' + m);

const PAGES = ['', 'debt.html', 'world.html', 'money.html', 'housing.html', 'links.html', 'jobs.html', 'productivity.html', 'rates.html', 'households.html', 'budget.html', 'trade.html', 'building.html', 'business.html', 'life.html', 'explained.html'];
const HO = BASE + 'housing.html';
// What each page fills in once its data has loaded.
const READY = {
  '': () => document.getElementById('gross-clock')?.textContent.startsWith('$') && document.getElementById('find-prices')?.textContent.length > 0 && document.getElementById('find-rates-detail')?.textContent.length > 0,
  'debt.html': () => document.querySelectorAll('#state-list li').length > 0 && document.getElementById('gross-clock').textContent.startsWith('$'),
  'world.html': () => document.getElementById('compare-summary').textContent.length > 0,
  'money.html': () => document.getElementById('pr-verdict-head').textContent.length > 0 && document.querySelectorAll('#mc-bars .bar').length > 0,
  'housing.html': () => document.querySelector('#hp-chart svg') && document.querySelectorAll('#hw-bars .bar').length > 0 && document.querySelector('#hl-chart-house svg') && document.querySelectorAll('#hlw-rows li').length > 0,
  'links.html': () => document.querySelectorAll('#pair .chart-box svg').length === 2 && (document.querySelectorAll('#lw-bars .bar').length > 0 || document.getElementById('lw-body').hidden) && document.querySelectorAll('.lg-cell').length > 0,
  'budget.html': () => document.querySelectorAll('.chart-box svg').length === 7 && document.querySelectorAll('#w-bars .bar').length > 0,
  'trade.html': () => document.querySelectorAll('.chart-box svg').length === 4 && document.querySelectorAll('#w-bars .bar').length > 0,
  'building.html': () => document.querySelectorAll('.chart-box svg').length === 4 && document.querySelectorAll('#w-bars .bar').length > 0,
  'business.html': () => document.querySelectorAll('.chart-box svg').length === 2 && document.querySelectorAll('#w-bars .bar').length > 0,
  'life.html': () => document.querySelectorAll('.chart-box svg').length === 1 && document.querySelectorAll('.lf-grid tbody tr').length === 11 && document.querySelectorAll('#w-bars .bar').length > 0,
  'households.html': () => document.querySelectorAll('.chart-box svg').length === 6 && document.querySelectorAll('#w-bars .bar').length > 0,
  'jobs.html': () => document.querySelectorAll('.chart-box svg').length === 3 && document.querySelectorAll('#w-bars .bar').length > 0,
  'productivity.html': () => document.querySelectorAll('.chart-box svg').length === 2 && document.querySelectorAll('#w-bars .bar').length > 0,
  'rates.html': () => document.querySelectorAll('.chart-box svg').length === 2 && document.querySelectorAll('#w-bars .bar').length > 0,
  'explained.html': () => document.querySelectorAll('#tables table').length >= 5,
};
const pageOf = (url) => (Object.keys(READY).find((k) => k && new URL(url).pathname.endsWith('/' + k)) ?? '');

// Open World's "More groups and countries" (and any "Details and sources") so their controls can be used.
const openAll = (page) => page.evaluate(() => { for (const d of document.querySelectorAll('.more-opts, .dets')) d.open = true; });
async function open(width, url = BASE, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(READY[pageOf(page.url())]);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

try {
  if (shots) fs.mkdirSync('screenshots', { recursive: true });
  if (runs('layout')) for (const path of PAGES) for (const width of [320, 390, 768, 1440, 1920]) {
    const { ctx, page, errors } = await open(width, BASE + path);
    const where = `${path || 'home'} ${width}px`;
    if (errors.length) fail(`${where} console errors: ${errors.join(' | ')}`);
    const o = await page.evaluate(() => {
      const doc = document.documentElement;
      // The menu's list can only be measured while it is open.
      document.querySelector('.nav-group details').open = true;
      const clipped = [...document.querySelectorAll('.clock, .big, .stat-small, .bar, .state-row, .me-row, .money-big, .tile-num, .main-nav a, h1, h2')].filter((e) => !e.classList.contains('visually-hidden'))
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.id || e.className);
      const width = doc.scrollWidth - window.innerWidth;
      document.querySelector('.nav-group details').open = false;
      return { page: Math.max(width, doc.scrollWidth - window.innerWidth), clipped };
    });
    if (o.page > 0) fail(`${where} page scrolls sideways by ${o.page}px`);
    else if (o.clipped.length) fail(`${where} clipped: ${o.clipped.join(', ')}`);
    else pass(`${where} no overflow or clipping`);
    if (shots && (width === 390 || width === 1440)) await page.screenshot({ path: `screenshots/${path.replace('.html', '') || 'home'}-${width}.png`, fullPage: true });
    await ctx.close();
  }

  if (runs('general')) await generalChecks();
  if (runs('housing')) await housingChecks();
  if (runs('links')) await houseLinkChecks();
  if (runs('links2')) await houseLinkStage2Checks();

  if (runs('economy')) await economyChecks();
  if (runs('together')) await togetherChecks();
  if (runs('households')) await householdChecks();
  if (runs('government')) await governmentChecks();
  if (runs('life')) await lifeChecks();

  // The menu at the widths where its layout changes.
  if (runs('layout')) for (const width of [320, 719, 720, 768, 839, 840, 999, 1000, 1023, 1024]) {
    const { ctx, page } = await open(width, BASE + 'links.html');
    const over = await page.evaluate(() => { const b = document.querySelector('.main-nav').getBoundingClientRect(); return { page: document.documentElement.scrollWidth - innerWidth, nav: Math.round(b.right - innerWidth), hits: document.querySelector('.brand').getBoundingClientRect().right > b.left && innerWidth >= 720 }; });
    const head = await page.evaluate(() => {
      const r = (x) => document.querySelector(x).getBoundingClientRect();
      const [brand, nav, btn] = [r('.brand'), r('.main-nav'), r('#theme-btn')];
      const meet = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      return { meet: meet(brand, nav) || meet(nav, btn) || meet(brand, btn), inside: btn.right <= innerWidth && btn.width >= 44 && btn.height >= 44 };
    });
    !head.meet && head.inside ? pass(`theme button has its own space at ${width}px`) : fail(`theme button at ${width}px: ${JSON.stringify(head)}`);
    over.page <= 0 && over.nav <= 0 && !over.hits ? pass(`menu fits at ${width}px`) : fail(`menu at ${width}px: ${JSON.stringify(over)}`);
    await ctx.close();
  }

  if (runs('pages')) await pageChecks();
  if (runs('theme')) await themeChecks();
  if (runs('metrics')) await metricChecks();
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} browser check(s) failed`);
  process.exit(1);
}
console.log('\nAll browser checks passed');

async function pageChecks() {
  // ----- Every page: menu, headings, focus, data loaded, links -----
  const NEEDS = {
    '': ['federal', 'population', 'states', 'imf', 'fx', 'history', 'money-prices', 'economy', 'house-links', 'households', 'budget', 'trade', 'building', 'business', 'life', 'personal-tax'],
    'debt.html': ['federal', 'population', 'states', 'history', 'spending', 'debt-detail', 'borrowing', 'budget', 'explainers'],
    'world.html': ['imf', 'fx', 'federal'],
    'money.html': ['money', 'money-prices', 'imf', 'population', 'explainers'],
    'housing.html': ['housing', 'housing-coverage', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'explainers'],
    'links.html': ['economy', 'housing', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'link-reasons', 'explainers'],
    'jobs.html': ['economy', 'explainers'],
    'households.html': ['households', 'living', 'explainers'],
    'building.html': ['building', 'explainers'],
    'business.html': ['business', 'explainers'],
    'life.html': ['life', 'explainers'],
    'budget.html': ['budget', 'spending', 'tax-spending', 'debt-detail', 'borrowing', 'ageing', 'explainers'],
    'trade.html': ['trade', 'explainers'],
    'productivity.html': ['economy', 'explainers'],
    'rates.html': ['economy', 'house-links', 'explainers'],
    'explained.html': ['explainers', 'federal', 'population', 'states', 'fx', 'imf', 'history', 'spending', 'money', 'money-prices', 'housing', 'house-links', 'federal-payments', 'imf-coverage', 'economy', 'households', 'budget', 'tax-spending', 'trade', 'building', 'business', 'living', 'life', 'debt-detail', 'borrowing', 'ageing', 'personal-tax'],
  };
  const hrefs = new Set();
  for (const path of PAGES) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const loaded = [];
    page.on('request', (r) => { const m = r.url().match(/\/data\/([\w-]+)\.json/); if (m) loaded.push(m[1]); });
    await page.goto(BASE + path);
    await page.waitForFunction(READY[path]);
    const r = await page.evaluate(() => {
      const nav = document.querySelector('.main-nav');
      const box = nav.getBoundingClientRect();
      const more = nav.querySelector('details');
      const seen = () => [...nav.querySelectorAll('a, summary')].filter((a) => a.checkVisibility()).map((a) => a.innerText.trim());
      const tabs = seen();
      more.open = true;
      const all = seen();
      const links = [...nav.querySelectorAll('a, summary')].filter((a) => a.checkVisibility()).map((a) => a.getBoundingClientRect());
      const current = [...nav.querySelectorAll('[aria-current="page"]')].filter((a) => a.checkVisibility()).map((a) => a.getAttribute('href')).join();
      const list = nav.querySelector('details > ul').getBoundingClientRect();
      const listFits = list.top >= 0 && list.left >= 0 && list.right <= innerWidth && Math.round(list.bottom) <= Math.round(box.top) + 1;
      more.open = false;
      return {
        h1: document.querySelectorAll('h1').length,
        current, all: all.join('|'), listFits,
        bottom: Math.round(innerHeight - box.bottom),
        tabs: links.length,
        small: links.filter((l) => l.width < 44 || l.height < 44).length,
        names: tabs,
        hrefs: [...document.querySelectorAll('a[href]')].map((a) => a.href),
      };
    });
    r.hrefs.forEach((h) => hrefs.add(h));
    const want = path || './';
    const okMenu = r.h1 === 1 && r.current === want && r.bottom === 0 && r.names.join('|') === 'Home|Debt|World|Housing|More' && !r.small && r.listFits && r.all === 'Home|Debt|World|Housing|More|Money & prices|Jobs|Productivity|Interest rates|Households|Tax & spending|Trade & the dollar|Building & population|Business|Quality of life|Compare trends|Explained';
    okMenu ? pass(`${path || 'home'}: one h1, phone menu fixed to the bottom with five tabs, the rest under More (44px+), current page marked`) : fail(`${path || 'home'} menu: ${JSON.stringify({ ...r, hrefs: undefined })}`);
    // Menu stays on screen after scrolling to the end
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const still = await page.evaluate(() => { const b = document.querySelector('.main-nav').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
    still ? pass(`${path || 'home'}: menu still visible after scrolling`) : fail(`${path || 'home'}: menu scrolled away`);
    const extra = [...new Set(loaded)].sort().join(',');
    extra === NEEDS[path].slice().sort().join(',') ? pass(`${path || 'home'} loads only its data: ${extra}`) : fail(`${path || 'home'} loaded ${extra}`);
    await ctx.close();
  }
  {
    // Desktop: the menu bar stays at the top while scrolling; keyboard focus is visible.
    const { ctx, page } = await open(1440, BASE + 'money.html');
    await page.evaluate(() => window.scrollTo(0, 3000));
    const top = await page.evaluate(() => Math.round(document.querySelector('.site-bar').getBoundingClientRect().top));
    top === 0 ? pass('desktop: menu bar stays at the top while scrolling') : fail(`desktop menu bar top ${top}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return { text: e.textContent.trim(), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 }; });
    focus.outline ? pass(`keyboard focus is visible (on "${focus.text}")`) : fail(`focus not visible: ${JSON.stringify(focus)}`);
    await ctx.close();
  }
  {
    // No broken links: every same-site link on every page answers 200, and its #section exists.
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const bad = [];
    for (const h of hrefs) {
      if (!h.startsWith(BASE)) continue;
      const u = new URL(h);
      const res = await page.request.get(u.origin + u.pathname);
      if (res.status() !== 200) { bad.push(`${h} ${res.status()}`); continue; }
      if (u.hash && u.pathname.endsWith('.html') || (u.hash && u.pathname.endsWith('/'))) {
        await page.goto(h);
        const p = pageOf(h);
        if (READY[p]) await page.waitForFunction(READY[p]);
        if (!(await page.evaluate((id) => !!document.getElementById(id), decodeURIComponent(u.hash.slice(1))))) bad.push(`${h} (no section)`);
      }
    }
    bad.length ? fail(`broken links: ${bad.join(', ')}`) : pass(`no broken links (${[...hrefs].filter((h) => h.startsWith(BASE)).length} checked)`);
    await ctx.close();
  }

  // ----- Old single-page links -----
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const go = async (q) => {
      await page.goto(BASE + q);
      await page.waitForFunction(() => !document.documentElement.classList.contains('legacy') || location.pathname !== '/', null, { timeout: 8000 });
      await page.waitForLoadState('load');
      const p = pageOf(page.url());
      if (READY[p]) await page.waitForFunction(READY[p]);
      return page.url().replace(BASE, '');
    };
    const cases = [
      ['', ''],
      ['#me', '#me'],
      ['?m=debt&cmp=MAE&y=2026&pc=AU&pp=since2000&pd=12', 'world.html?m=debt&cmp=MAE&y=2026'],
      ['#compare', 'world.html?m=debt&cmp=MAE&y=2026#compare'],
      ['?m=debt&cmp=MAE&y=2026&pc=US&pp=pre2020&pd=24', 'money.html?pc=US&pp=pre2020&pd=24#prices'],
      ['?mau=m1', 'money.html?mau=m1#money'],
      ['?m=net&cmp=USA&y=2026', 'world.html?m=net&cmp=USA&y=2026'],
      ['?cmp=USA&pc=US', 'world.html?m=debt&cmp=USA&y=2026'],
    ];
    for (const [from, want] of cases) {
      const got = await go(from);
      // The page's own settings are written back in full; compare the page and the settings that matter.
      const ok = got.split('#')[0].split('?')[0] === want.split('#')[0].split('?')[0] && (got.split('#')[1] || '') === (want.split('#')[1] || '')
        && [...new URLSearchParams(want.split('#')[0].split('?')[1] || '')].every(([k, v]) => new URLSearchParams(got.split('#')[0].split('?')[1] || '').get(k) === v);
      ok ? pass(`old link "/${from}" opens "/${got}"`) : fail(`old link "/${from}" opened "/${got}", expected "/${want}"`);
    }
    // Settings carried across: the inflation tool shows the US before 2020 with a 24-month delay.
    await go('?m=debt&cmp=MAE&y=2026&pc=US&pp=pre2020&pd=24');
    const v = await page.evaluate(() => ({ head: document.getElementById('pr-verdict-head').textContent, delay: document.getElementById('pr-delay').value }));
    v.head.startsWith('United States, ') && v.head.includes('to 2019') && v.delay === '24' ? pass('old link carries the inflation tool settings across') : fail(`carried: ${JSON.stringify(v)}`);
    // Both tools set: World opens, with a link to the inflation tool's settings.
    await go('?cmp=USA&pc=US&pd=24');
    const other = await page.evaluate(() => { const p = document.getElementById('other-tool'); return { shown: !p.hidden, href: p.querySelector('a')?.getAttribute('href') }; });
    other.shown && other.href === 'money.html?pc=US&pd=24#prices' ? pass('both tools set: World opens with a link to the other settings') : fail(`other tool: ${JSON.stringify(other)}`);
    // Back is not trapped: Home -> old link -> Back returns to Home and stays there.
    await page.goto(BASE);
    await page.waitForFunction(READY['']);
    await go('?pc=US');
    await page.goBack();
    await page.waitForTimeout(1500);
    const back = page.url();
    back === BASE ? pass('Back after an old link returns to Home and stays') : fail(`Back went to ${back}`);
    // Each page writes only its own settings.
    await page.goto(BASE + 'money.html?m=net&cmp=USA&pc=US');
    await page.waitForFunction(READY['money.html']);
    const q = new URLSearchParams(new URL(page.url()).search);
    !q.has('m') && !q.has('cmp') && q.get('pc') === 'US' ? pass('Money & prices writes only its own settings') : fail(`money URL ${page.url()}`);
    await page.goto(BASE + 'world.html?m=net&pc=US');
    await page.waitForFunction(READY['world.html']);
    const q2 = new URLSearchParams(new URL(page.url()).search);
    !q2.has('pc') && q2.get('m') === 'net' ? pass('World writes only its own settings') : fail(`world URL ${page.url()}`);
    // sources.html keeps its old sections
    await page.goto(BASE + 'sources.html#money-prices');
    await page.waitForURL(/explained\.html#sources-money-prices$/);
    pass('sources.html#money-prices opens Explained at the same section');
    if (errors.length) fail(`old link errors: ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Reduced motion: the clock does not tick ten times a second
  {
    const { ctx, page } = await open(1440, BASE, { reducedMotion: 'reduce' });
    const a = await page.textContent('#gross-clock');
    await page.waitForTimeout(1500);
    const b = await page.textContent('#gross-clock');
    a === b ? pass('reduced motion: clock does not animate') : fail('reduced motion: clock still ticking');
    const live = await page.$$eval('[aria-live]', (els) => els.map((e) => e.id));
    !live.some((id) => /clock/.test(id)) ? pass('no live region on ticking numbers') : fail(`live regions: ${live}`);
    await ctx.close();
  }
}

async function generalChecks() {
  // Headline fits at its widest plausible value
  {
    const { ctx, page } = await open(320);
    const fits = await page.evaluate(() => {
      const c = document.getElementById('gross-clock');
      c.textContent = '$9,999,999,999,999';
      return c.scrollWidth <= c.clientWidth;
    });
    fits ? pass('headline fits a 13-digit value at 320px') : fail('headline overflows with a 13-digit value at 320px');
    await ctx.close();
  }

  // State toggle: heading, values and order follow the selection
  {
    const { ctx, page } = await open(1440, BASE + 'debt.html');
    const first = await page.evaluate(() => [document.querySelector('#state-toggle [aria-pressed="true"]')?.textContent, document.getElementById('f-state').textContent, document.querySelector('#state-list .name').textContent]);
    first[0] === 'Per person' && first[1].includes(`${first[2]} owes the most per person`) ? pass(`states open on per person: "${first[1]}"`) : fail(`states default: ${first}`);
    for (const label of ['Total', 'Per person', 'Per taxpayer', '% of state economy']) {
      await page.getByRole('button', { name: label, exact: true }).click();
      const r = await page.evaluate(() => ({
        heading: document.getElementById('state-heading').textContent,
        vals: [...document.querySelectorAll('#state-list .val')].map((v) => v.textContent),
        widths: [...document.querySelectorAll('#state-list .fill')].map((f) => parseFloat(f.style.width)),
        pressed: document.querySelector('#state-toggle [aria-pressed="true"]')?.textContent,
      }));
      const nums = r.vals.filter((v) => v !== 'Data unavailable').map((v) => parseFloat(v.replace(/[^0-9.-]/g, '')));
      const sorted = nums.every((n, i) => i === 0 || nums[i - 1] >= n);
      const widthsSorted = r.widths.every((w, i) => i === 0 || r.widths[i - 1] >= w);
      const headingOk = { Total: /net debt, 30 June/, 'Per person': /per person/, 'Per taxpayer': /per taxpayer/, '% of state economy': /% of the state economy/ }[label].test(r.heading);
      const unitOk = label === '% of state economy' ? nums.length === 0 || r.vals.some((v) => v.endsWith('%')) : true;
      if (r.pressed === label && sorted && widthsSorted && headingOk && unitOk) pass(`state toggle "${label}"`);
      else fail(`state toggle "${label}": ${JSON.stringify(r)}`);
    }
    await ctx.close();
  }

  // Compare: presets, limit of 5, URL state, compare links, members
  {
    const { ctx, page, errors } = await open(1440, W + '?cmp=');
    const presets = ['G7', 'G20', 'EU', 'Euro area', 'Advanced economies', 'World', 'USA', 'UK', 'New Zealand', 'Canada', 'Japan'];
    const measures = await page.$$eval('#measure-select option', (o) => o.map((x) => x.value));
    for (const p of presets) {
      await page.goto(W + '?cmp=');
      await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
      await openAll(page);
      await page.locator('#presets, #presets-more').getByRole('button', { name: p, exact: true }).click();
      for (const m of measures) {
        await page.selectOption('#measure-select', m);
        const t = await page.evaluate(() => ({
          summary: document.getElementById('compare-summary').textContent,
          bars: [...document.querySelectorAll('#compare-bars .v')].map((v) => v.textContent),
        }));
        const ok = t.bars.length === 2 && t.bars.every((b) => b.length > 0) && t.summary.startsWith('In ');
        if (!ok) fail(`compare ${p}/${m}: ${JSON.stringify(t)}`);
      }
    }
    pass(`every preset x measure renders a value or "No data"`);
    // Country, measure, year and six quick buttons above the chart; the other groups in a closed list,
    // which opens by itself when the visitor arrives with one of them chosen.
    for (const [q, want] of [['?cmp=', false], ['', false], ['?cmp=USA,NZL', false], ['?cmp=JPN', true], ['?cmp=FRA', false], ['?m=net', false], ['?y=2010', false]]) {
      await page.goto(W + q);
      await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
      const r = await page.evaluate(() => ({ open: document.getElementById('compare-more').open, quick: [...document.querySelectorAll('#presets button')].map((b) => b.textContent), above: ['country-input', 'measure-select', 'year-select'].every((i) => { const e = document.getElementById(i); return e.offsetParent && !e.closest('details') && e.getBoundingClientRect().bottom < document.getElementById('compare-bars').getBoundingClientRect().top; }), m: document.getElementById('measure-select').value, y: document.getElementById('year-select').value }));
      if (r.open !== want || r.quick.join() !== 'G7,G20,EU,USA,UK,New Zealand' || !r.above || (q === '?m=net' && r.m !== 'net') || (q === '?y=2010' && r.y !== '2010')) fail(`more options for "${q}": ${JSON.stringify(r)}`);
    }
    pass('World: country, measure and year above the chart; the list of other groups opens by itself only when the address sets one of them');
    await page.goto(W + '?cmp=');
    await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
    await openAll(page);
    for (const p of presets.slice(0, 6)) await page.locator('#presets, #presets-more').getByRole('button', { name: p, exact: true }).click();
    const err = await page.textContent('#compare-error');
    const chips = await page.$$eval('#chips li', (l) => l.length);
    err.includes('up to 5') && chips === 6 ? pass('selection is capped at 5 plus Australia') : fail(`cap: chips=${chips} err="${err}"`);
    const url = page.url();
    const { page: p2, ctx: c2 } = await open(1440, url);
    const chips2 = await p2.$$eval('#chips li', (l) => l.length);
    chips2 === 6 ? pass('selection restored from shared URL') : fail(`URL restore gave ${chips2} chips`);
    await c2.close();
    // "Compare" link on the Debt page opens World with that measure
    const { page: p3, ctx: c3 } = await open(1440, BASE + 'debt.html');
    await p3.click('a[href="world.html?m=perPerson"]');
    await p3.waitForFunction(READY['world.html']);
    (await p3.inputValue('#measure-select')) === 'perPerson' ? pass('"Compare" link on Debt opens World with the right measure') : fail('compare link');
    await c3.close();
    // members + rank
    await page.goto(W + '?cmp=ADVEC&m=debt');
    await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
    await openAll(page);
    await page.getByText('Show members of Advanced economies').click();
    // The list is built on the details "toggle" event, which fires after the click.
    await page.waitForFunction(() => /ranks/.test(document.getElementById('members-area').textContent), null, { timeout: 3000 }).catch(() => {});
    const rank = await page.textContent('#members-area');
    /Australia ranks \d+(st|nd|rd|th) highest of \d+/.test(rank) ? pass('group members list shows Australia\'s rank') : fail('members rank missing');
    if (errors.length) fail(`compare console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Keyboard: reach and use the controls without a mouse
  {
    const { ctx, page } = await open(1440, W + '?cmp=');
    await page.focus('#country-input');
    await page.keyboard.type('new zea');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const chips = await page.$$eval('#chips li', (l) => l.map((x) => x.textContent));
    chips.some((c) => c.includes('New Zealand')) ? pass('country picker works by keyboard') : fail(`keyboard picker: ${chips}`);
    await page.focus('#presets button');
    await page.keyboard.press('Enter');
    (await page.getAttribute('#presets button', 'aria-pressed')) === 'true' ? pass('preset buttons work by keyboard') : fail('preset keyboard');
    await page.goto(BASE + 'debt.html');
    await page.waitForFunction(READY['debt.html']);
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => document.activeElement?.closest('#state-toggle') != null);
    }
    reached ? pass('state toggle reachable with Tab') : fail('state toggle not reachable with Tab');
    await ctx.close();
  }

  // Phase 4: personal share, history, spending, image download, sources page
  {
    const { ctx, page, errors } = await open(390, BASE, { acceptDownloads: true });
    await page.focus('#me-income');
    await page.keyboard.type('80000');
    await page.selectOption('#me-state', 'QLD');
    await page.keyboard.press('Enter');
    const rows = await page.$$eval('#me-result .me-row strong', (e) => e.map((x) => x.textContent));
    rows.length === 4 && rows.every((r) => r.startsWith('$')) ? pass('personal share calculates by keyboard') : fail(`personal share: ${rows}`);
    await page.selectOption('#me-state', 'NT');
    await page.click('#me-form button');
    const nt = await page.$$eval('#me-result .me-row strong', (e) => e.map((x) => x.textContent));
    nt.length === 4 && nt.every((r) => r.startsWith('$')) ? pass('personal share includes NT net debt') : fail(`NT: ${nt}`);
    const links = await page.$$eval('#me-assumptions a', (e) => e.map((x) => x.getAttribute('href')));
    links.length === 3 && links.every((h) => /^https:\/\//.test(h)) ? pass('calculator assumptions link to their sources') : fail(`assumption links: ${links}`);
    await page.fill('#me-income', '18000');
    await page.click('#me-form button');
    const zero = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#me-result .me-row strong')].map((x) => x.textContent), note: document.querySelector('#me-result .me-zero')?.textContent }));
    zero.rows.length === 2 && zero.rows[0] === '$0' && /No income tax is due/.test(zero.note) ? pass('personal share explains when no tax is due') : fail(`zero tax: ${JSON.stringify(zero)}`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download-image')]);
    /\.png$/.test(dl.suggestedFilename()) ? pass('Download image produces a PNG') : fail('download image');
    await page.goto(BASE + 'debt.html');
    await page.waitForFunction(READY['debt.html']);
    const note = await page.textContent('#state-sources');
    note.includes('ACT figure excludes superannuation-related investments.') ? pass('ACT note shown under states') : fail(`state note: ${note}`);
    const hist = await page.evaluate(() => ({ paths: document.querySelectorAll('#history-chart path').length, markers: document.querySelectorAll('#history-chart .marker-num').length, rows: document.querySelectorAll('#history-table tbody tr').length }));
    hist.paths >= 4 && hist.markers === 9 && hist.rows === 60 ? pass('history chart: lines, 9 events, 60-year table') : fail(`history: ${JSON.stringify(hist)}`);
    const sp = await page.$$eval('#spending-bars .v', (e) => e.map((x) => parseFloat(x.textContent.replace(/[^0-9.]/g, ''))));
    const lastLabel = await page.$eval('#spending-bars .bar:last-child .lbl', (e) => e.textContent);
    const total = await page.evaluate(async () => (await (await fetch('data/spending.json')).json()).totalExpenses / 1e9);
    sp.length >= 9 && lastLabel === 'Everything else' && sp.slice(0, -1).every((v, i) => i === 0 || sp[i - 1] >= v) && Math.abs(sp.reduce((x, y) => x + y, 0) - total) < 0.7 ? pass(`spending bars sorted, "Everything else" last, and they add up to $${total.toFixed(1)}b`) : fail(`spending: ${sp} ${lastLabel}`);
    await page.goto(BASE + 'explained.html');
    await page.waitForFunction(READY['explained.html']);
    const facts = await page.$$eval('[data-fact]', (e) => e.map((x) => x.textContent));
    facts.every((t) => t && t !== '–' && t !== 'data unavailable') ? pass('explainer facts filled from data') : fail(`facts: ${facts}`);
    if (errors.length) fail(`phase 4 console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  for (const width of [320, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + 'sources.html');
    await page.waitForURL(/explained\.html#sources$/);
    await page.waitForFunction(() => document.querySelectorAll('#tables table').length >= 5);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    !errors.length && over <= 0 ? pass(`sources.html forwards to Explained at ${width}px: no errors or overflow`) : fail(`sources ${width}px: overflow ${over}, ${errors}`);
    await ctx.close();
  }

  // Money supply section and explainers
  // Explainers on every page that has them: Debt 7; Money & prices 5 (the selected measure, plus
  // inflation, correlation, delay and the pandemic years); Explained 28 (every explainer once, open).
  for (const [path, want] of [['debt.html', 12], ['explained.html', 136]]) {
    const { ctx, page, errors } = await open(390, BASE + path);
    const r = await page.evaluate(() => ({
      hosts: document.querySelectorAll('.explainer').length,
      complete: [...document.querySelectorAll('.explainer')].every((e) => { const b = e.querySelector('.ex-body'); return e.querySelector('.ex-short')?.textContent && b && (b.classList.contains('ex-open') || document.querySelector(`.info-btn[aria-controls="${b.id}"]`)) && (b.querySelectorAll('dd').length === 6 || b.querySelectorAll('p').length >= 2); }),
      buttons: [...document.querySelectorAll('.info-btn')].map((b) => ({ name: b.getAttribute('aria-label'), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })),
      missing: document.body.textContent.includes('Explanation unavailable'),
    }));
    const named = r.buttons.every((b) => /^What (is|are) .+\?$|\?$/.test(b.name) && b.w >= 44 && b.h >= 44);
    const btnWant = path === 'explained.html' ? 0 : want;
    r.hosts === want && r.complete && !r.missing && r.buttons.length === btnWant && named && !errors.length
      ? pass(`${path}: ${r.hosts} explainers complete; ${r.buttons.length} info buttons, each named as a question and at least 44px`)
      : fail(`${path} explainers: ${JSON.stringify(r)} ${errors.join(' | ')}`);
    await ctx.close();
  }
  for (const width of [320, 390, 768, 1440]) {
    const { ctx, page, errors } = await open(width, M);
    const r = await page.evaluate(() => ({
      hosts: document.querySelectorAll('.explainer').length,
      complete: [...document.querySelectorAll('.explainer')].every((e) => { const b = e.querySelector('.ex-body'); return e.querySelector('.ex-short')?.textContent && b && (b.classList.contains('ex-open') || document.querySelector(`.info-btn[aria-controls="${b.id}"]`)) && (b.querySelectorAll('dd').length === 6 || b.querySelectorAll('p').length >= 2); }),
      buttons: [...document.querySelectorAll('.info-btn')].map((b) => ({ name: b.getAttribute('aria-label'), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height })),
      missing: document.body.textContent.includes('Explanation unavailable'),
      head: document.getElementById('mh-growth').textContent,
      lead: document.querySelector('#money .caution').textContent,
      over: document.documentElement.scrollWidth - window.innerWidth,
    }));
    const ok = r.hosts === 5 && r.complete && r.buttons.length === 5 && r.buttons.every((b) => b.w >= 44 && b.h >= 44) && !r.missing && /%$/.test(r.head) && r.lead.startsWith('Money supply is not government debt.') && r.over <= 0 && !errors.length;
    ok ? pass(`${width}px money section: ${r.hosts} explainers complete, headline ${r.head}, no overflow or errors`) : fail(`${width}px money: ${JSON.stringify(r)} ${errors.join(' | ')}`);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(390, M);
    // Explainer opens and closes by keyboard
    const btn = page.locator('#mh-explainer .info-btn');
    await btn.focus();
    await page.keyboard.press('Enter');
    const opened = await page.evaluate(() => {
      const b = document.querySelector('#mh-explainer .info-btn');
      return b.getAttribute('aria-expanded') === 'true' && !document.getElementById(b.getAttribute('aria-controls')).hidden;
    });
    await page.keyboard.press('Space');
    const closed = await page.evaluate(() => document.querySelector('#mh-explainer .info-btn').getAttribute('aria-expanded') === 'false');
    opened && closed ? pass('explainer opens with Enter and closes with Space') : fail(`explainer keyboard: opened ${opened} closed ${closed}`);
    // Measure switch by keyboard, with series breaks for M1
    await page.locator('#money-measures button[data-m="m1"]').focus();
    await page.keyboard.press('Enter');
    const m1 = await page.evaluate(() => ({
      label: document.getElementById('mh-label').textContent,
      breaks: document.getElementById('money-breaks').textContent,
      rows: document.querySelectorAll('#money-table tbody tr').length,
      selected: document.querySelector('.nest .is-selected')?.dataset.m,
      url: location.search,
    }));
    m1.label.startsWith('M1:') && /Apr 2002/.test(m1.breaks) && /Jul 2019/.test(m1.breaks) && m1.rows > 280 && m1.selected === 'm1' && /mau=m1/.test(m1.url)
      ? pass('measure switch by keyboard: M1 headline, diagram, chart table and series breaks')
      : fail(`measure switch: ${JSON.stringify(m1)}`);
    // Comparison: add Japan, check the common month and an unavailable country
    const before = await page.locator('#mc-bars .bar').count();
    await page.click('#mc-countries button[data-code="JP"]');
    await page.click('#mc-countries button[data-code="CN"]');
    const cmp = await page.evaluate(() => ({
      n: document.querySelectorAll('#mc-bars .bar').length,
      month: document.getElementById('mc-month').textContent,
      cn: [...document.querySelectorAll('#mc-bars .bar')].find((b) => b.textContent.includes('China'))?.textContent,
    }));
    cmp.n === before + 2 && /latest month available for every country/.test(cmp.month) && /Data unavailable/.test(cmp.cn || '')
      ? pass('comparison: countries toggle, common month shown, China marked "Data unavailable"')
      : fail(`comparison: ${JSON.stringify(cmp)}`);
    // Groups: members side by side, no total, euro area once
    await page.click('#mc-groups button[data-group="G7"]');
    const g = await page.evaluate(() => ({
      note: document.querySelector('#mc-group .note')?.textContent || '',
      rows: [...document.querySelectorAll('#mc-group tbody tr')].map((r) => r.cells[0].textContent),
    }));
    /no single G7 money supply figure/.test(g.note) && g.rows.length === 5 && g.rows.filter((n) => n.startsWith('Euro area')).length === 1
      ? pass('G7 view lists members side by side, euro area once, no combined total')
      : fail(`G7: ${JSON.stringify(g)}`);
    await page.selectOption('#mc-measure', 'perPerson');
    const pp = await page.$$eval('#mc-bars .bar .v', (e) => e.map((x) => x.textContent));
    pp.filter((v) => v.startsWith('$')).length >= 3 ? pass('per person comparison shows AUD values') : fail(`per person: ${pp}`);
    if (errors.length) fail(`money console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  {
    // Explainers work by touch (no hover needed)
    const { ctx, page } = await open(390, BASE + 'debt.html', { hasTouch: true, isMobile: true });
    const sel = '#term-gross .info-btn';
    await page.waitForSelector(sel);
    const name = await page.getAttribute(sel, 'aria-label');
    await page.tap(sel);
    const t = await page.getAttribute(sel, 'aria-expanded');
    const link = await page.evaluate(() => document.querySelector('[data-explainer="gross-debt"] .ex-body:not([hidden]) .ex-more a')?.getAttribute('href'));
    t === 'true' && name === 'What is gross debt?' && link === 'explained.html#term-gross-debt'
      ? pass('info button "What is gross debt?" opens by touch, with a link to its Explained entry')
      : fail(`info button by touch: ${name} ${t} ${link}`);
    await ctx.close();
  }

  // Does more money mean higher prices?
  for (const width of [320, 390, 768, 1440]) {
    const { ctx, page, errors } = await open(width, M);
    const r = await page.evaluate(() => ({
      head: document.getElementById('pr-verdict-head').textContent,
      causation: document.querySelector('#prices .causation')?.offsetHeight > 0,
      au: document.querySelector('#pr-countries [aria-pressed="true"]')?.textContent,
      delay: document.getElementById('pr-delay').value,
      paths: document.querySelectorAll('#pr-chart svg path').length,
      dashed: [...document.querySelectorAll('#pr-chart svg path')].some((p) => p.getAttribute('stroke-dasharray')),
      over: document.documentElement.scrollWidth - window.innerWidth,
      clipped: [...document.querySelectorAll('#prices h2, #prices h3, .verdict-head, .meter .seg-m, .cmp-row')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className),
    }));
    const ok = /^Australia, \d{4} to \d{4}: /.test(r.head) && r.causation && r.au === 'Australia' && r.delay === '12' && r.paths >= 2 && r.dashed && r.over <= 0 && !r.clipped.length && !errors.length;
    ok ? pass(`${width}px money and prices: "${r.head}", default delay 12, two lines (one dashed), no overflow`) : fail(`${width}px prices: ${JSON.stringify(r)} ${errors.join(' | ')}`);
    await ctx.close();
  }
  {
    // Keyboard: pick a country, period and delay; the URL keeps them; the verdict follows.
    const { ctx, page, errors } = await open(1440, M);
    await page.focus('#pr-countries button[data-code="US"]');
    await page.keyboard.press('Enter');
    await page.focus('#pr-period');
    await page.selectOption('#pr-period', 'pre2020');
    const closedFirst = await page.evaluate(() => !document.getElementById('pr-more').open && /^Delay: 12 months/.test(document.getElementById('pr-delay-note').textContent));
    closedFirst ? pass('inflation tool: delay and growth under a closed "More options", and "Delay: 12 months" still stated') : fail('pr-more not closed or delay not stated');
    await page.focus('#pr-more > summary');
    await page.keyboard.press('Enter');
    await page.selectOption('#pr-delay', '24');
    const stated = await page.textContent('#pr-delay-note');
    /^Delay: 24 months/.test(stated) ? pass('the delay in use follows the control') : fail(`delay note: ${stated}`);
    const st = await page.evaluate(() => ({
      head: document.getElementById('pr-verdict-head').textContent,
      text: document.getElementById('pr-verdict-text').textContent,
      shift: document.getElementById('pr-shift').textContent,
      url: location.search,
      delays: document.querySelectorAll('#pr-delays tbody tr').length,
    }));
    const ok = st.head.startsWith('United States, ') && st.head.includes('to 2019') && /24 months later/.test(st.text + st.head) && /shifted 24 months later/.test(st.shift)
      && /pc=US/.test(st.url) && /pp=pre2020/.test(st.url) && /pd=24/.test(st.url) && st.delays === 5;
    ok ? pass('money and prices by keyboard: country, period and delay change the verdict and the URL; five delays shown') : fail(`prices keyboard: ${JSON.stringify(st)}`);
    // Shared link restores the view
    const p2 = await ctx.newPage();
    await p2.goto(`${M}${st.url}`);
    await p2.waitForFunction(() => document.getElementById('pr-verdict-head').textContent.length > 0);
    const h2 = await p2.textContent('#pr-verdict-head');
    const moreOpen = await p2.evaluate(() => document.getElementById('pr-more').open);
    h2 === st.head && moreOpen ? pass('shared URL restores country, period and delay, with "More options" open to show the delay') : fail(`shared URL: ${h2} vs ${st.head}, more open ${moreOpen}`);
    // 2020 onwards: too little data, chart still shown
    await page.selectOption('#pr-period', 'from2020');
    const few = await page.evaluate(() => ({ head: document.getElementById('pr-verdict-head').textContent, svg: !!document.querySelector('#pr-chart svg') }));
    /too little data for a reliable answer/.test(few.head) && few.svg ? pass('2020 onwards shows the chart with "too little data"') : fail(`from2020: ${JSON.stringify(few)}`);
    // Dots view: keyboard moves between dots and shows the year
    await page.selectOption('#pr-period', 'since2000');
    await page.click('#pr-dots-toggle');
    await page.focus('#pr-chart svg');
    await page.keyboard.press('ArrowRight');
    const tip = await page.evaluate(() => { const t = document.querySelector('#pr-chart .tooltip'); return t && !t.hidden ? t.textContent : ''; });
    /quarter \d{4}/.test(tip) ? pass(`dots view: keyboard focus shows "${tip.slice(0, 60)}…"`) : fail(`dots tooltip: "${tip}"`);
    // Growth switch: Canada has no real GDP figures
    await page.click('#pr-countries button[data-code="CA"]');
    await page.check('#pr-adjust');
    const ca = await page.textContent('#pr-verdict-head');
    /Canada: Data unavailable/.test(ca) ? pass('growth switch: Canada shows Data unavailable') : fail(`CA adjust: ${ca}`);
    await page.uncheck('#pr-adjust');
    // Compare all countries
    await page.click('#pr-compare-toggle');
    const cmp = await page.evaluate(() => ({
      rows: document.querySelectorAll('#pr-compare-rows .cmp-row').length,
      intro: document.getElementById('pr-compare-intro').textContent,
      note: document.getElementById('pr-dots-note').textContent,
      dots: document.querySelectorAll('#pr-dots-chart svg circle').length,
    }));
    cmp.rows >= 5 && /in common/.test(cmp.intro) && /can't prove a pattern/.test(cmp.note) && cmp.dots > 0
      ? pass(`compare all: ${cmp.rows} countries ranked over shared years, dots chart with sample-size note`) : fail(`compare: ${JSON.stringify(cmp)}`);
    if (errors.length) fail(`prices console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(390, M, { hasTouch: true, isMobile: true });
    await page.click('#pr-dots-toggle');
    await page.evaluate(() => document.getElementById('pr-chart').scrollIntoView({ block: 'center' }));
    const dot = await page.$('#pr-chart svg circle[fill="transparent"]');
    const bb = await dot.boundingBox();
    await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
    const tip = await page.evaluate(() => { const t = document.querySelector('#pr-chart .tooltip'); return t && !t.hidden ? t.textContent : ''; });
    /quarter \d{4}/.test(tip) ? pass('dots view: a tap shows the quarter') : fail(`tap tooltip: "${tip}"`);
    if (errors.length) fail(`touch errors: ${errors.join(' | ')}`);
    await ctx.close();
  }

  // ----- Housing -----
}

async function housingChecks() {
  // Main chart: every line starts at 100; start year, toggles and finding follow the controls, by keyboard.
  {
    const { ctx, page, errors } = await open(1440, HO);
    const f0 = `${await page.textContent('#hp-finding')} | ${await page.textContent('#hp-finding-detail')}`;
    /^Since the March quarter 2000, house prices have grown \d+% \| Consumer prices have grown \d+%, wages \d+% and the money supply \d+%\.$/.test(f0) ? pass(`housing finding: "${f0}"`) : fail(`housing finding: ${f0}`);
    await openAll(page);
    const firstRow = await page.$$eval('#hp-table tbody tr:first-child td', (tds) => tds.map((t) => t.textContent));
    firstRow.slice(1).every((v) => v === '100.0') && firstRow.length === 5 ? pass(`every line is 100.0 in the start quarter (${firstRow[0]})`) : fail(`start row: ${firstRow}`);
    // Keyboard: Tab to the 2010 button and press Enter.
    await page.focus('#hp-starts button[data-k="2010"]');
    await page.keyboard.press('Enter');
    const f1 = await page.textContent('#hp-finding');
    const start1 = await page.textContent('#hp-start');
    f1.startsWith('Since the March quarter 2010') && start1.includes('March quarter 2010 = 100') && page.url().includes('hs=2010') ? pass('start year by keyboard: finding, start date and address follow') : fail(`start 2010: ${f1} | ${start1} | ${page.url()}`);
    // Turn the money line off with the keyboard (Space).
    await page.focus('#hp-lines button[data-k="money"]');
    await page.keyboard.press('Space');
    const f2 = `${await page.textContent('#hp-finding')} ${await page.textContent('#hp-finding-detail')}`;
    const pressed = await page.getAttribute('#hp-lines button[data-k="money"]', 'aria-pressed');
    const cols = await page.$$eval('#hp-table thead th', (t) => t.length);
    !/money/.test(f2) && pressed === 'false' && cols === 4 && page.url().includes('hl=money') ? pass('line toggle: money supply off (finding, chart table, address)') : fail(`toggle: ${f2} ${pressed} ${cols} ${page.url()}`);
    // Earliest shared
    await page.click('#hp-starts button[data-k="earliest"]');
    const f3 = await page.textContent('#hp-finding');
    f3.startsWith('Since the September quarter 1997') ? pass('earliest shared start: September quarter 1997') : fail(`earliest: ${f3}`);
    // Every measure has a visible one-sentence explanation and a working info button.
    const ex = await page.$$eval('#main section:not([id^="hl-"]):not([hidden]) [data-explainer]', (els) => els.map((e) => ({ k: e.dataset.explainer, short: e.querySelector('.ex-short')?.offsetParent !== null && e.querySelector('.ex-short')?.textContent.length > 10, btn: !!e.querySelector('.info-btn') })));
    ex.length === 9 && ex.every((x) => x.short && x.btn) ? pass(`housing: ${ex.length} visible one-sentence explainers, each with an info button`) : fail(`explainers: ${JSON.stringify(ex)}`);
    await page.click('[data-explainer="hp-index"] .info-btn');
    const opened = await page.isVisible('[data-explainer="hp-index"] .ex-body');
    opened ? pass('info button opens the full house price index explainer') : fail('info button did not open');
    if (errors.length) fail(`housing console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  // Shared link restores every housing setting.
  {
    const { ctx, page } = await open(1440, `${HO}?hs=2020&hl=cpi,wages&hy=5&hm=nominal&hc=NZ,FR`);
    const r = await page.evaluate(() => ({
      start: document.querySelector('#hp-starts [aria-pressed="true"]')?.dataset.k,
      off: [...document.querySelectorAll('#hp-lines [aria-pressed="false"]')].map((b) => b.dataset.k).join(','),
      years: document.querySelector('#hw-periods [aria-pressed="true"]')?.dataset.y,
      measure: document.querySelector('#hw-measures [aria-pressed="true"]')?.dataset.m,
      chips: [...document.querySelectorAll('#hw-chips li')].map((l) => l.textContent).join('|'),
      more: document.getElementById('hw-more').open,
      finding: document.getElementById('hw-finding').textContent,
      bars: document.querySelectorAll('#hw-bars .bar').length,
    }));
    r.start === '2020' && r.off === 'cpi,wages' && r.years === '5' && r.measure === 'nominal' && /New Zealand/.test(r.chips) && /France/.test(r.chips) && r.more && r.bars === 3 && /5 years.*before inflation/.test(r.finding)
      ? pass('shared housing link restores start, lines, period, measure and countries') : fail(`shared link: ${JSON.stringify(r)}`);
    await ctx.close();
  }
  // Country comparison: groups show members with a rank; the same end quarter; search by keyboard.
  {
    const { ctx, page } = await open(1440, HO);
    const g7 = await page.evaluate(() => ({ bars: document.querySelectorAll('#hw-bars .bar').length, note: document.getElementById('hw-group-note').textContent, showing: document.getElementById('hw-showing').textContent }));
    g7.bars === 8 && /no single G7 figure/.test(g7.note) && /same quarter/.test(g7.showing) ? pass('G7: members side by side with Australia (8 bars), no group figure, same end quarter') : fail(`G7: ${JSON.stringify(g7)}`);
    await page.click('#hw-quick button[data-code="G20"]');
    const g20 = await page.evaluate(() => ({ none: [...document.querySelectorAll('#hw-bars .bar.none .lbl')].map((e) => e.textContent), note: document.getElementById('hw-group-note').textContent }));
    /Argentina or Saudi Arabia/.test(g20.note) ? pass('G20: says the BIS has no figures for Argentina or Saudi Arabia') : fail(`G20: ${JSON.stringify(g20)}`);
    await page.click('#hw-more summary');
    await page.focus('#hw-input');
    await page.keyboard.type('Swed');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const chips = await page.$$eval('#hw-chips li', (l) => l.map((x) => x.textContent).join('|'));
    /Sweden/.test(chips) && page.url().includes('SE') ? pass('country search by keyboard adds Sweden') : fail(`search: ${chips} ${page.url()}`);
    await page.click('#hw-periods button[data-y="20"]');
    const t = await page.$$eval('#hw-table thead th', (th) => th.map((x) => x.textContent).join('|'));
    t === 'Country|Total|Per year' ? pass('comparison table shows total and average per year') : fail(`table: ${t}`);
    const hd = await page.evaluate(() => ['hp-dollars', 'hd-link'].map((i) => document.getElementById(i).offsetParent === null));
    hd.every(Boolean) ? pass('average home price: section and page link hidden while there are no figures') : fail(`dwellings: ${hd}`);
    await ctx.close();
  }
  // Touch: tap a quick button and a line toggle on a phone.
  {
    const { ctx, page } = await open(390, HO, { hasTouch: true, isMobile: true });
    await page.locator('#hp-lines button[data-k="house"]').scrollIntoViewIfNeeded();
    await page.tap('#hp-lines button[data-k="house"]');
    await page.locator('#hw-quick button[data-code="NZ"]').scrollIntoViewIfNeeded();
    await page.tap('#hw-quick button[data-code="NZ"]');
    const r = await page.evaluate(() => ({ house: document.querySelector('#hp-lines [data-k="house"]').getAttribute('aria-pressed'), nz: document.querySelector('#hw-quick [data-code="NZ"]').getAttribute('aria-pressed') }));
    r.house === 'false' && r.nz === 'true' ? pass('touch: line toggle and quick button work by tap') : fail(`touch: ${JSON.stringify(r)}`);
    await ctx.close();
  }
}

async function houseLinkChecks() {
  const hl = (q = '') => `${HO}${q}`;
  // Defaults, the delay always stated, and the two linked charts by keyboard.
  {
    const { ctx, page, errors } = await open(1440, hl());
    const f = await page.textContent('#hl-finding');
    const delay = await page.textContent('#hl-delay-now');
    const pressed = await page.getAttribute('#hl-measures button[data-k="rates"]', 'aria-pressed');
    /^Since 2000, house price growth in Australia .*cash rate/.test(f) && /Delay: 12 months/.test(delay) && pressed === 'true'
      ? pass(`links: default finding "${f}"`) : fail(`links default: ${f} | ${delay} | ${pressed}`);
    await page.focus('#hl-chart-house svg');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const tips = await page.evaluate(() => ['hl-chart-house', 'hl-chart-measure'].map((id) => {
      const t = document.querySelector(`#${id} .tooltip`);
      return t && !t.hidden ? t.querySelector('strong').textContent : null;
    }));
    tips[0] && tips[0] === tips[1] ? pass(`links: arrow keys on one chart show the same quarter on both (${tips[0]})`) : fail(`linked keyboard: ${JSON.stringify(tips)}`);
    const ex = await page.$$eval('#hl-main .explainer', (els) => els.filter((e) => e.offsetParent !== null).map((e) => ({ short: e.querySelector('.ex-short')?.textContent.length > 10, btn: !!e.querySelector('.info-btn') })));
    ex.length === 9 && ex.every((x) => x.short && x.btn) ? pass(`links: ${ex.length} visible explainers, each with an info button`) : fail(`links explainers: ${JSON.stringify(ex)}`);
    const labels = await page.$$eval('#hl-main .hp-ex .ex-label', (l) => l.map((x) => x.textContent).filter(Boolean));
    labels.includes('Why might interest rates affect house prices?') && labels.includes('Could it work the other way round?') ? pass('links: the three questions are shown as questions') : fail(`questions: ${labels}`);
    await openAll(page);
    const delays = await page.$$eval('#hl-delays tbody tr', (r) => r.length);
    const cycles = await page.$$eval('#hl-cycles tbody tr', (r) => r.map((x) => x.textContent));
    delays === 5 && cycles.length > 10 && /still under way/.test(cycles[0]) ? pass(`links: every delay in Details (5 rows); rate periods table with the latest still under way (${cycles.length} periods)`) : fail(`delays ${delays}; cycles ${cycles[0]}`);
    // Inflation: "after inflation" is turned off with a reason; country and period are kept.
    await page.click('#hl-periods button[data-k="since2010"]');
    await page.click('#hl-basis button[data-k="real"]');
    await page.click('#hl-measures button[data-k="inflation"]');
    const r = await page.evaluate(() => ({
      disabled: document.querySelector('#hl-basis button[data-k="real"]').disabled,
      why: document.getElementById('hl-basis-why').textContent,
      notice: document.getElementById('hl-notice').textContent,
      period: document.querySelector('#hl-periods [aria-pressed="true"]').dataset.k,
      f: document.getElementById('hl-finding').textContent,
    }));
    r.disabled && /arithmetic/.test(r.why) && /before inflation/.test(r.notice) && r.period === 'since2010' && /Australia/.test(r.f) && !page.url().includes('lb=')
      ? pass('links: inflation turns off "after inflation", says why, keeps the period') : fail(`inflation: ${JSON.stringify(r)} ${page.url()}`);
    if (errors.length) fail(`links console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  // Shared links: inflation with "after inflation" in the address still uses before; money for NZ switches to Australia and says why.
  {
    const { ctx, page } = await open(1440, hl('?lm=inflation&lb=real&ld=24&lp=all'));
    const r = await page.evaluate(() => ({
      basis: document.querySelector('#hl-basis [aria-pressed="true"]')?.dataset.k,
      delay: document.querySelector('#hl-delay [aria-pressed="true"]')?.dataset.k,
      title: document.getElementById('hl-top-title').textContent,
    }));
    r.basis === 'nominal' && r.delay === '24' && /before inflation/.test(r.title) ? pass('links: a shared link cannot use "after inflation" with inflation') : fail(`shared inflation: ${JSON.stringify(r)}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(1440, hl('?lm=money&lc=NZ&hs=2010'));
    const r = await page.evaluate(() => ({ country: document.getElementById('hl-country').value, notice: document.getElementById('hl-notice').textContent, start: document.querySelector('#hp-starts [aria-pressed="true"]')?.dataset.k }));
    r.country === 'AU' && /New Zealand has no money supply figures/.test(r.notice) && r.start === '2010'
      ? pass('links: money for New Zealand switches to Australia and says why; house price settings kept') : fail(`NZ money: ${JSON.stringify(r)}`);
    // Changing the house price tool keeps the links settings, and the other way round.
    await page.click('#hp-starts button[data-k="2020"]');
    await page.click('#hl-periods button[data-k="all"]');
    const u = new URL(page.url()).searchParams;
    u.get('hs') === '2020' && u.get('lm') === 'money' && u.get('lp') === 'all' ? pass('links: both tools keep each other\'s settings in the address') : fail(`address: ${page.url()}`);
    await ctx.close();
  }
  // Countries: G7 members side by side, the rates note, euro note, missing list.
  {
    const { ctx, page } = await open(1440, hl());
    const r = await page.evaluate(() => ({
      rows: document.querySelectorAll('#hlw-rows li').length,
      note: !document.getElementById('hlw-rates-note').hidden,
      euro: !document.getElementById('hlw-euro-note').hidden,
      showing: document.getElementById('hlw-showing').textContent,
    }));
    r.rows === 8 && r.note && r.euro && /ends in the/.test(r.showing) ? pass('links: G7 shows 8 rows, the home loans note, the euro note and the shared end quarter') : fail(`links G7: ${JSON.stringify(r)}`);
    await page.click('#hl-measures button[data-k="money"]');
    await page.click('#hlw-quick button[data-code="G20"]');
    await openAll(page);
    const miss = await page.textContent('#hlw-missing');
    /China/.test(miss) && /Argentina/.test(miss) ? pass('links: missing countries listed with reasons (China, Argentina)') : fail(`missing: ${miss}`);
    await ctx.close();
  }
  // Touch: tap a measure and tap a chart; the other chart shows the same quarter.
  {
    const { ctx, page } = await open(390, hl(), { hasTouch: true, isMobile: true });
    await page.locator('#hl-measures button[data-k="money"]').scrollIntoViewIfNeeded();
    await page.tap('#hl-measures button[data-k="money"]');
    const box = await page.locator('#hl-chart-measure svg').boundingBox();
    await page.locator('#hl-chart-measure svg').scrollIntoViewIfNeeded();
    const b2 = await page.locator('#hl-chart-measure svg').boundingBox();
    await page.touchscreen.tap(b2.x + b2.width * 0.5, b2.y + b2.height * 0.5);
    const tips = await page.evaluate(() => ['hl-chart-house', 'hl-chart-measure'].map((id) => {
      const t = document.querySelector(`#${id} .tooltip`);
      return t && !t.hidden ? t.querySelector('strong').textContent : null;
    }));
    const m = await page.getAttribute('#hl-measures button[data-k="money"]', 'aria-pressed');
    m === 'true' && box && tips[1] && tips[0] === tips[1] ? pass(`links touch: measure by tap; tapping a chart shows ${tips[1]} on both`) : fail(`links touch: ${m} ${JSON.stringify(tips)}`);
    await ctx.close();
  }
}

async function houseLinkStage2Checks() {
  // Debt: yearly delays, federal label, estimates dashed, linked charts by keyboard show the same financial year.
  {
    const { ctx, page, errors } = await open(1440, `${HO}?ld=18`);
    await page.click('#hl-measures button[data-k="debt"]');
    const r = await page.evaluate(() => ({
      delays: [...document.querySelectorAll('#hl-delay button')].map((b) => b.textContent).join('|'),
      pressed: document.querySelector('#hl-delay [aria-pressed="true"]')?.textContent,
      notice: document.getElementById('hl-notice').textContent,
      title: document.getElementById('hl-bottom-title').textContent,
      note: document.getElementById('hl-measure-note').textContent,
      result: document.getElementById('hl-result').textContent,
      dashed: document.querySelectorAll('#hl-chart-measure path[stroke-dasharray="6 5"]').length,
      finding: document.getElementById('hl-finding').textContent,
    }));
    r.delays === 'Same year|1 year|2 years' && r.pressed === '1 year' && /delay is now 1 year/.test(r.notice) && /federal only/.test(r.title) && /economy shrinks/.test(r.note) && /years.*one unusual year/.test(r.result) && r.dashed === 1 && /federal debt/.test(r.finding)
      ? pass(`links debt: yearly delays, delay change explained, federal label, estimates dashed: "${r.finding}"`) : fail(`debt: ${JSON.stringify(r)}`);
    await page.focus('#hl-chart-measure svg');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    const tips = await page.evaluate(() => ['hl-chart-house', 'hl-chart-measure'].map((id) => {
      const t = document.querySelector(`#${id} .tooltip`);
      return t && !t.hidden ? t.querySelector('strong').textContent : null;
    }));
    tips[1] && /^\d{4}-\d{2}/.test(tips[1]) && tips[0] && tips[1].startsWith(tips[0]) ? pass(`links debt: keyboard on the debt chart shows the same financial year on both (${tips[0]} | ${tips[1]})`) : fail(`debt keyboard: ${JSON.stringify(tips)}`);
    // Since 2010: too little data, but the charts stay.
    await page.click('#hl-periods button[data-k="since2010"]');
    const t = await page.evaluate(() => ({ f: document.getElementById('hl-finding').textContent, svg: !!document.querySelector('#hl-chart-measure svg'), glance: document.getElementById('hl-glance-intro').textContent }));
    /Too little data for a reliable answer: only \d+ years/.test(t.f) && t.svg && /small charts show the figures without a label/.test(t.glance) ? pass('links debt since 2010: "Too little data", charts still shown, overview without labels') : fail(`since 2010: ${JSON.stringify(t)}`);
    // Back to a quarterly measure: 1 year becomes 12 months.
    await page.click('#hl-measures button[data-k="rates"]');
    const back = await page.evaluate(() => document.querySelector('#hl-delay [aria-pressed="true"]')?.textContent);
    back === '12 months' ? pass('links: back to interest rates keeps the 12-month delay') : fail(`back: ${back}`);
    if (errors.length) fail(`links stage 2 console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  // Spending comparison: all levels of government for everyone, coverage note, years.
  {
    const { ctx, page } = await open(1440, `${HO}?lm=spending`);
    const r = await page.evaluate(() => ({
      gov: document.getElementById('hlw-gov-note').textContent,
      hidden: document.getElementById('hlw-gov-note').hidden,
      showing: document.getElementById('hlw-showing').textContent,
      rows: document.querySelectorAll('#hlw-rows li').length,
      rowText: document.querySelector('#hlw-rows li')?.textContent,
      rates: document.getElementById('hlw-rates-note').hidden,
      euro: document.getElementById('hlw-euro-note').hidden,
    }));
    !r.hidden && /cover all levels of government \(national, state and local\) for every country shown, including Australia/.test(r.gov) && /ends in \d{4}/.test(r.showing) && r.rows === 8 && /years/.test(r.rowText) && r.rates && r.euro
      ? pass('links spending comparison: all levels for every country, coverage note, yearly end date, no euro or rates note') : fail(`spending compare: ${JSON.stringify(r)}`);
    // All five at a glance: fixed order, chance note.
    const g = await page.evaluate(() => ({
      rows: [...document.querySelectorAll('#hl-glance tbody th')].map((t) => t.textContent),
      sparks: document.querySelectorAll('#hl-glance svg').length,
      chance: [...document.querySelectorAll('#hl-glance-block .caution')].map((c) => c.textContent).join(''),
    }));
    g.rows.length === 5 && /^Interest rates/.test(g.rows[0]) && /^Government spending/.test(g.rows[4]) && g.sparks === 10 && /linked by chance/.test(g.chance)
      ? pass('all five at a glance: fixed order, paired small charts, chance note') : fail(`glance: ${JSON.stringify(g)}`);
    await ctx.close();
  }
  // Coverage and reporting years: central government only, a switch inside the period, years to March.
  {
    const { ctx, page, errors } = await open(390, `${HO}?lm=debt&lc=KR&lx=KR,IN,TH,BR`);
    const read = () => page.evaluate(() => ({
      title: document.getElementById('hl-bottom-title').textContent, top: document.getElementById('hl-top-title').textContent,
      note: document.getElementById('hl-measure-note').textContent, gov: document.getElementById('hlw-gov-note').textContent,
      showing: document.getElementById('hlw-showing').textContent, glance: document.getElementById('hl-glance').textContent,
      table: document.getElementById('hl-table').textContent, rows: [...document.querySelectorAll('#hlw-rows li')].map((l) => l.textContent),
      blank: [...document.querySelectorAll('#hlw-rows svg path')].filter((x) => !x.getAttribute('d')).length,
      over: document.documentElement.scrollWidth - innerWidth,
    }));
    const kr = await read();
    /central government only/.test(kr.title) && /Government debt \(central government only\)/.test(kr.glance) && /Central government only: Korea/.test(kr.gov) && /India \(April to March\)/.test(kr.gov) && /own reporting year/.test(kr.showing) && kr.rows.length === 5 && kr.blank === 0 && kr.over <= 0
      ? pass('links coverage: Korea labelled central government only; India and Thailand years explained; every small chart drawn') : fail(`coverage KR: ${JSON.stringify(kr)}`);
    await page.selectOption('#hl-country', 'IN');
    await page.click('#hl-periods button[data-k="all"]');
    const ind = await read();
    /to the March quarter/.test(ind.top) && /only to 1990-91, then all levels/i.test(ind.title) && /in 1991-92, so no change is calculated/.test(ind.note) && /1990-91 \(central government only\)/.test(ind.table) && !/1991-92 \(central/.test(ind.table) && ind.over <= 0
      ? pass('links coverage: India uses years to March, marks its central-only years and the switch') : fail(`coverage IN: ${JSON.stringify({ ...ind, rows: 0 })}`);
    if (errors.length) fail(`links coverage console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }
  // Links from other pages open the tool with the right measure; the World link carries the countries.
  for (const [path, id, measure] of [['money.html', 'money-house-link', 'money'], ['money.html', 'prices-house-link', 'inflation'], ['debt.html', 'history-house-link', 'debt'], ['debt.html', 'spending-house-link', 'spending']]) {
    const { ctx, page } = await open(1440, BASE + path);
    await page.click(`#${id}`);
    await page.waitForFunction(READY['housing.html']);
    const k = await page.evaluate(() => document.querySelector('#hl-measures [aria-pressed="true"]')?.dataset.k);
    k === measure ? pass(`${path} "Compare with house prices" opens ${measure}`) : fail(`${path} ${id}: ${k}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(1440, `${BASE}world.html?m=debt&cmp=USA,GBR`);
    const href = await page.getAttribute('#world-house-link', 'href');
    await page.click('#world-house-link');
    await page.waitForFunction(READY['housing.html']);
    const r = await page.evaluate(() => ({ k: document.querySelector('#hl-measures [aria-pressed="true"]')?.dataset.k, rows: [...document.querySelectorAll('#hlw-rows li strong')].map((s) => s.textContent).join('|') }));
    r.k === 'debt' && /United States/.test(r.rows) && /United Kingdom/.test(r.rows) ? pass(`World "Compare with house prices" opens debt for the same countries (${href})`) : fail(`world link: ${href} ${JSON.stringify(r)}`);
    await ctx.close();
  }
  // Phone: tap government debt.
  {
    const { ctx, page } = await open(390, HO, { hasTouch: true, isMobile: true });
    await page.locator('#hl-measures button[data-k="debt"]').scrollIntoViewIfNeeded();
    await page.tap('#hl-measures button[data-k="debt"]');
    const r = await page.evaluate(() => ({ k: document.querySelector('#hl-measures [aria-pressed="true"]')?.dataset.k, over: document.documentElement.scrollWidth - innerWidth }));
    r.k === 'debt' && r.over <= 0 ? pass('links touch: government debt by tap, no sideways scrolling') : fail(`touch debt: ${JSON.stringify(r)}`);
    await ctx.close();
  }
}


// ----- Jobs, Productivity and Interest rates, and the menu's Economy list -----
async function economyChecks() {
  const EC = JSON.parse(fs.readFileSync(new URL('../../data/economy.json', import.meta.url)));
  {
    const { ctx, page, errors } = await open(1440, BASE + 'jobs.html');
    const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
    const v = EC.australia.unemployment.monthly.values.at(-1);
    (await text('jb-finding')).startsWith(`${v.toFixed(1)}% of Australia`) ? pass(`jobs: headline "${await text('jb-finding')}"`) : fail(`jobs headline: ${await text('jb-finding')}`);
    const rows = () => page.evaluate(() => document.querySelectorAll('#jb-table tbody tr').length);
    const all = await rows();
    await page.click('#jb-starts [data-k="10y"]');
    const ten = await rows();
    all > 500 && ten > 110 && ten < 130 && page.url().includes('es=10y') ? pass(`years shown: ${all} months, then ${ten} for the last 10 years, kept in the address`) : fail(`years shown: ${all} -> ${ten}, ${page.url()}`);
    // Remove the G7, add Japan by keyboard, and reload from the address.
    await page.click('#w-chips button');
    const alone = await page.evaluate(() => document.querySelectorAll('#w-bars .bar').length);
    await openAll(page);
    await page.fill('#w-input', 'japan');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const two = `${await text('w-finding')} ${await text('w-finding-detail')}`;
    alone === 1 && /^Australia's unemployment rate was \d+\.\d% in the .+ quarter \d{4} That is (higher than|lower than|the same as) Japan's \d+\.\d%\.$/.test(two) ? pass(`one country: "${two}"`) : fail(`one country: ${alone} "${two}"`);
    const url = page.url();
    await page.goto(url);
    await page.waitForFunction(READY['jobs.html']);
    `${await text('w-finding')} ${await text('w-finding-detail')}` === two && (await rows()) === ten ? pass('jobs: the address brings back every choice') : fail('jobs: address not restored');
    errors.length ? fail(`jobs errors: ${errors.join(' | ')}`) : pass('jobs: no console errors');
    await ctx.close();
  }
  for (const [p, seriesBtns, ms] of [['productivity.html', '#pp-lines', ['level', 'growth']], ['rates.html', '#rt-lines', ['policy', 'bond']]]) {
    const { ctx, page, errors } = await open(1440, BASE + p);
    const seen = [];
    for (const m of ms) {
      await page.click(`#w-measures [data-m="${m}"]`);
      seen.push(await page.evaluate(() => `${document.getElementById('w-finding').textContent}|${document.getElementById('w-heading').textContent}|${document.querySelectorAll('#w-bars .bar .b').length}`));
    }
    new Set(seen).size === 2 && seen.every((x) => Number(x.split('|')[2]) >= 7) ? pass(`${p}: both comparisons work: ${seen.map((x) => x.split('|')[0]).join(' / ')}`) : fail(`${p}: ${seen.join(' / ')}`);
    const n = () => page.evaluate((s) => document.querySelector(s).parentElement.querySelectorAll('.chart-box thead th').length + document.querySelector(s).parentElement.querySelectorAll('.table-wrap thead th').length, seriesBtns);
    const before = await n();
    await page.click(`${seriesBtns} button:nth-child(2)`);
    const after = await n();
    before - after === 1 ? pass(`${p}: a line can be turned off`) : fail(`${p}: columns ${before} -> ${after}`);
    for (const b of await page.$$(`${seriesBtns} button[aria-pressed="true"]`)) await b.click();
    (await page.evaluate((s) => document.querySelector(s).parentElement.querySelector('.chart-box').textContent, seriesBtns)).includes('No lines are turned on') ? pass(`${p}: no lines gives a message`) : fail(`${p}: no message with every line off`);
    errors.length ? fail(`${p} errors: ${errors.join(' | ')}`) : pass(`${p}: no console errors`);
    await ctx.close();
  }
  {
    // A failed download of the data says so and shows no figure.
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route('**/data/economy.json*', (r) => r.fulfill({ status: 404, body: '' }));
    for (const [p, id] of [['jobs.html', 'jb-finding'], ['productivity.html', 'pd-finding'], ['rates.html', 'rt-finding']]) {
      await page.goto(BASE + p);
      await page.waitForFunction((i) => document.getElementById(i).textContent.startsWith('Data unavailable'), id, { timeout: 5000 }).then(() => pass(`${p}: says "Data unavailable" when the file is missing`), () => fail(`${p}: no message when the file is missing`));
    }
    await ctx.close();
  }
  {
    // The Economy list: keyboard, Escape, click outside; and it opens without JavaScript.
    const { ctx, page } = await open(1440, BASE + 'rates.html');
    const isOpen = () => page.evaluate(() => document.querySelector('.nav-group details').open);
    await page.focus('.nav-more');
    await page.keyboard.press('Enter');
    const a = await isOpen();
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => document.activeElement.innerText.trim());
    await page.keyboard.press('Escape');
    const b = await isOpen();
    const back = await page.evaluate(() => document.activeElement.matches('.nav-more'));
    await page.click('.nav-more');
    const c = await isOpen();
    await page.mouse.click(200, 700);
    const d = await isOpen();
    a && first === 'Money & prices' && !b && back && c && !d ? pass('Economy list: opens by keyboard, Escape returns to it, a click outside closes it') : fail(`Economy list: ${JSON.stringify({ a, first, b, back, c, d })}`);
    await ctx.close();
    const off = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const p2 = await off.newPage();
    await p2.goto(BASE + 'jobs.html');
    await p2.click('.nav-more');
    (await p2.isVisible('.nav-group a[href="rates.html"]')) ? pass('More list opens without JavaScript') : fail('More list needs JavaScript');
    await off.close();
  }
}

// ----- What moves together? -----
async function togetherChecks() {
  const { ctx, page, errors } = await open(1440, BASE + 'links.html');
  const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
  const q = () => new URL(page.url()).search;
  q() === '' && (await text('lk-finding')).startsWith('In Australia, ') ? pass(`links: "${await text('lk-finding')}"`) : fail(`links default: ${q()} ${await text('lk-finding')}`);
  // Same answer as the Housing page for the same pair.
  await page.click('#lk-popular [data-pair="cash,house"]');
  const mine = (await text('lk-result')).match(/correlation (\S+)\), from (\d+) quarters/)?.slice(1).join();
  const h = await open(1440, BASE + 'housing.html');
  const theirs = await h.page.evaluate(() => document.getElementById('hl-result').textContent.match(/correlation (\S+)\), from (\d+) quarters/)?.slice(1).join());
  await h.ctx.close();
  mine && mine === theirs ? pass(`links: same result as the Housing page (${mine})`) : fail(`links ${mine} against housing ${theirs}`);
  // Swap, then an arithmetic pair, then a yearly pair.
  await page.click('#lk-swap');
  (await page.inputValue('#lk-a')) === 'house' && (await page.inputValue('#lk-b')) === 'cash' && q() === '?xa=house&xb=cash' ? pass('links: swap') : fail(`links swap: ${q()}`);
  await page.selectOption('#lk-a', 'gdp');
  await page.selectOption('#lk-b', 'productivity');
  (await text('lk-finding')).includes('by arithmetic alone') && !(await page.isVisible('#lc-body')) && !(await page.isVisible('#lw-body')) ? pass('links: a pair linked by arithmetic is refused with a reason') : fail(`links arithmetic: ${await text('lk-finding')}`);
  await page.selectOption('#lk-a', 'unemployment');
  await page.click('#lk-delays button:nth-child(2)');
  await page.selectOption('#lk-b', 'debt');
  const labels = await page.evaluate(() => [...document.querySelectorAll('#lk-delays button')].map((b) => b.textContent).join('|'));
  labels === 'Same year|1 year|2 years' && (await text('lk-notice')).includes('delay is now 1 year') ? pass('links: yearly pair uses yearly delays and says so') : fail(`links yearly: ${labels} "${await text('lk-notice')}"`);
  // A country without the measure falls back to Australia with a notice.
  await page.goto(BASE + 'links.html?xa=wages&xb=unemployment&xc=US&xd=0&xz=cash&xs=JP');
  await page.waitForFunction(READY['links.html']);
  (await page.inputValue('#lk-country')) === 'AU' && (await text('lk-notice')).includes('Australia is shown instead') && (await page.inputValue('#lc-control')) === 'cash' && (await text('lw-finding')).includes('for Australia only') ? pass('links: address settings, and a country without figures, are handled') : fail(`links address: ${await text('lk-notice')} | ${await text('lw-finding')}`);
  // The home loan rate is hidden until Canstar agrees; old links still open and say so.
  const offered = () => page.evaluate(() => !!document.querySelector('#lk-a option[value="homeLoan"]'));
  const before = await offered();
  await page.goto(BASE + 'links.html?xa=homeLoan&xb=unemployment');
  await page.waitForFunction(() => document.getElementById('lk-finding').textContent.startsWith('Data unavailable'), null, { timeout: 5000 }).catch(() => {});
  !before && (await offered()) && (await text('lk-finding')).includes('Canstar') && !(await page.evaluate(() => document.querySelector('#pair .chart-box svg'))) ? pass('links: old home loan rate link says data unavailable') : fail(`links home loan: ${before} ${await text('lk-finding')}`);
  await page.goto(BASE + 'rates.html');
  await page.waitForFunction(READY['rates.html']);
  (await text('rt-loan-status')).startsWith('Data unavailable') && (await page.locator('#rt-lines button').count()) === 2 && !(await text('rt-table')).includes('home loan') ? pass('rates: home loan rate marked unavailable, two lines left') : fail(`rates home loan: ${await text('rt-loan-status')}`);
  await page.goto(BASE + 'housing.html?lr=homeLoan');
  await page.waitForFunction(() => document.getElementById('hl-finding').textContent.includes('Canstar'), null, { timeout: 5000 }).catch(() => {});
  const old = [await text('hl-finding'), await page.isVisible('#hl-rate-row') && !(await page.isVisible('#hl-notice')) && (await page.evaluate(() => document.querySelector('#hl-country option:checked').textContent)) === 'Australia'];
  await page.click('#hl-rate button:first-child');
  old[0].includes('Data unavailable') && old[1] && !(await page.isVisible('#hl-rate-row')) && (await page.locator('#hl-chart-measure svg').count()) === 1 ? pass('housing: old home loan rate link says data unavailable, and the cash rate is one tap away') : fail(`housing home loan: ${old}`);
  // Another country works all the way through.
  await page.goto(BASE + 'links.html?xc=US');
  await page.waitForFunction(READY['links.html']);
  (await text('lk-finding')).includes('the United States') && (await text('lc-finding')).includes('central bank rate') && (await text('lk-title-a')).startsWith('Central bank rate, United States') ? pass(`links: "${await text('lk-finding')}"`) : fail(`links US: ${await text('lk-finding')}`);
  // Choosing a cell shows that pair; the two charts share one date under the keyboard.
  await page.click('.lg-cell[data-pair="inflation,unemployment"]');
  (await page.inputValue('#lk-a')) === 'inflation' && (await page.evaluate(() => document.activeElement.id)) === 'lk-finding' ? pass('links: a cell in the grid opens that pair') : fail('links: grid cell');
  await page.focus('#lk-chart-a svg[tabindex], #lk-chart-a [tabindex="0"]');
  await page.keyboard.press('ArrowLeft');
  const tips = await page.evaluate(() => ['lk-chart-a', 'lk-chart-b'].map((i) => document.getElementById(i).textContent.match(/quarter \d{4}/)?.[0]));
  tips[0] && tips[0] === tips[1] ? pass(`links: both charts show the same date (${tips[0]})`) : fail(`links tooltips: ${tips}`);
  const all = await page.evaluate(() => document.body.innerText);
  /NaN|undefined|\[object/.test(all) ? fail('links: broken text on the page') : pass('links: no broken text');
  errors.length ? fail(`links errors: ${errors.join(' | ')}`) : pass('links: no console errors');
  await ctx.close();
}

// ----- Tax & spending, and Trade & the dollar -----
async function lifeChecks() {
  for (const width of [320, 390, 768, 1000, 1440]) {
    const { ctx, page, errors } = await open(width, BASE + 'life.html');
    await page.waitForFunction(READY['life.html']);
    const at = `life.html at ${width}px`;
    const t = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.lf-grid tbody td')];
      // Text wider than its box would run into the next one, and a figure must never break over two lines.
      const spill = cells.filter((c) => c.scrollWidth > c.clientWidth + 1 || (!c.classList.contains('none') && c.querySelector('.lf-v').getBoundingClientRect().height > 32)).length;
      const au = [...document.querySelectorAll('.lf-grid tbody td.au')];
      return { cells: cells.length, spill, au: au.length, places: au.every((c) => /^\d+(st|nd|rd|th) of [78]/.test(c.querySelector('.lf-place').textContent)), none: cells.filter((c) => c.classList.contains('none')).map((c) => c.dataset.label), over: document.documentElement.scrollWidth - innerWidth, h: document.getElementById('lf-finding').textContent };
    });
    t.cells === 88 && !t.spill && t.au === 11 && t.places && t.over <= 0 && t.none.length <= 1 ? pass(`${at}: 11 measures for 8 countries, no text spills; "${t.h}"`) : fail(`${at}: ${JSON.stringify(t)}`);
    const keys = await page.evaluate(() => [...document.querySelectorAll('#w-measures button')].map((b) => b.dataset.m));
    const bad = [];
    for (const k of keys) {
      await page.click(`#w-measures [data-m="${k}"]`);
      const r = await page.evaluate((key) => {
        const num = (x) => x.match(/[\d,.]+/)?.[0];
        const row = document.querySelector(`.lf-grid a[href="?em=${key}#detail"]`).closest('tr');
        const bars = [...document.querySelectorAll('#w-bars .bar:not(.none)')].map((b) => num(b.querySelector('.v').textContent));
        const cells = [...row.querySelectorAll('td:not(.none) .lf-v')].map((c) => num(c.textContent));
        return { same: bars.sort().join() === cells.sort().join(), title: document.getElementById('w-finding').textContent, chart: document.querySelectorAll('#lf-chart svg').length, rows: document.querySelectorAll('#lf-chart-table tbody tr').length, info: document.querySelector('#lf-explain .info-btn')?.dataset.key };
      }, k);
      if (!r.same || r.chart !== 1 || r.rows < 2 || r.info !== `li-${k}` || !/Australia/.test(r.title)) bad.push(`${k} ${JSON.stringify(r)}`);
    }
    bad.length || keys.length !== 11 ? fail(`${at} measures: ${bad.join(' | ')}`) : pass(`${at}: all 11 measures show the same figures as the table, with a chart and an explainer`);
    await page.click('#w-quick button:nth-child(3)');
    const eu = await page.evaluate(() => document.querySelectorAll('#w-bars .bar').length);
    eu > 20 && page.url().includes('ec=') ? pass(`${at}: EU comparison shows ${eu} bars`) : fail(`${at} EU: ${eu} ${page.url()}`);
    const all = await page.evaluate(() => document.querySelector('main').textContent);
    /NaN|undefined|\[object|null/.test(all) ? fail(`${at}: broken text`) : pass(`${at}: no broken text`);
    errors.length ? fail(`${at} errors: ${errors.join(' | ')}`) : pass(`${at}: no console errors`);
    await ctx.close();
  }
}
async function governmentChecks() {
  for (const [file, finding, starts, table, measures] of [
    ['budget.html', 'bb-finding', '#bb-starts', 'bb-table', { tax: 'total tax', spending: 'total government spending', health: 'on health', education: 'on education', protection: 'on social support', defence: 'on defence' }],
    ['trade.html', 'tb-finding', '#tb-starts', 'tb-table', { balance: 'current account balance', currency: 'buying power' }],
    ['building.html', 'bh-finding', '#ba-starts', 'bh-table', { people: 'population growth', spending: 'improving homes', permits: 'home approvals' }],
    ['business.html', 'zc-finding', '#zi-starts', 'zi-table', { investment: 'other than homes', insolvency: 'company insolvencies' }],
  ]) {
    const { ctx, page, errors } = await open(1440, BASE + file);
    await page.waitForFunction(READY[file]);
    const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
    const rows = (id) => page.evaluate((i) => document.querySelectorAll(`#${i} tbody tr`).length, id);
    const before = await rows(table);
    await page.click(`${starts} button:last-child`);
    const after = await rows(table);
    after < before && after > 8 && page.url().includes('es=10y') ? pass(`${file}: "${await text(finding)}"; years ${before} to ${after}`) : fail(`${file} years: ${before} ${after} ${page.url()}`);
    for (const [m, want] of Object.entries(measures)) {
      await page.click(`#w-measures [data-m="${m}"]`);
      const t = await text('w-finding');
      const n = await page.evaluate(() => document.querySelectorAll('#w-bars .bar:not(.group):not(.none)').length);
      t.includes(want) && n >= ({ permits: 4, insolvency: 3 }[m] ?? 7) ? pass(`${file}: "${t}" (${n} bars)`) : fail(`${file} ${m}: ${n} bars, ${t}`);
    }
    /\d{4}/.test(await text('w-showing')) ? pass(`${file}: the period is stated under the country headline`) : fail(`${file}: no period: ${await text('w-showing')}`);
    const d = await page.evaluate(async () => ({ b: await (await fetch('data/budget.json')).json(), s: await (await fetch('data/spending.json')).json() }));
    if (file === 'budget.html') {
      const sum = (id) => page.evaluate((i) => [...document.querySelectorAll(`#${i} .v`)].reduce((s, e) => s + Number(e.textContent.match(/^\$([\d.]+)b/)[1]), 0), id);
      const [r, s] = [await sum('br-bars'), await sum('bs-bars')];
      Math.abs(r - d.b.receipts.total.estimate / 1000) < 0.5 && Math.abs(s - d.s.totalExpenses / 1e9) < 0.7 ? pass(`budget: bars add up to the official totals ($${r.toFixed(1)}b in, $${s.toFixed(1)}b out)`) : fail(`budget bars: ${r} ${s}`);
    }
    const all = await page.evaluate(() => document.querySelector('main').textContent);
    /NaN|undefined|\[object|null/.test(all) ? fail(`${file}: broken text on the page`) : pass(`${file}: no broken text`);
    errors.length ? fail(`${file} errors: ${errors.join(' | ')}`) : pass(`${file}: no console errors`);
    await ctx.close();
  }
}

// ----- Households -----
async function householdChecks() {
  const { ctx, page, errors } = await open(1440, BASE + 'households.html');
  const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
  const rows = (id) => page.evaluate((i) => document.querySelectorAll(`#${i} tbody tr`).length, id);
  const file = await page.evaluate(async () => (await fetch('data/households.json')).json());
  for (const [id, key] of [['hs-finding', 'saving'], ['hr-finding', 'repayments']]) {
    const v = file.australia[key].values.at(-1).toFixed(1);
    (await text(id)).includes(`${v}%`) ? pass(`households: "${await text(id)}"`) : fail(`households ${id}: ${await text(id)}`);
  }
  (await text('hd-finding')).includes(`$${Math.round(file.australia.debt.values.at(-1))} for every $100`) ? pass(`households: "${await text('hd-finding')}"`) : fail(`households debt: ${await text('hd-finding')}`);
  // Each chart is also a table, and the years buttons change all of them.
  const before = await rows('hs-table');
  await page.click('#hh-starts [data-k="10y"]');
  (await rows('hs-table')) === 41 && before > 200 && (await rows('hd-table')) === 41 && page.url().includes('es=10y') && (await text('hh-start')).startsWith('Start: ') ? pass('households: years buttons') : fail(`households years: ${before} ${await rows('hs-table')} ${await rows('hd-table')}`);
  // Measures and countries, kept in the address.
  for (const [m, want] of [['debt', '% of income'], ['saving', '%'], ['output', 'US$'], ['income', 'a year']]) {
    await page.click(`#w-measures [data-m="${m}"]`);
    const t = await text('w-finding');
    (m === 'income' ? t.includes('average yearly growth') : t.includes(want)) && (await page.evaluate(() => document.querySelectorAll('#w-bars .bar:not(.group)').length)) === 8 ? pass(`households: "${t}"`) : fail(`households ${m}: ${t}`);
  }
  const japan = await page.evaluate(() => [...document.querySelectorAll('#w-bars .bar')].find((b) => b.textContent.startsWith('Japan')).textContent);
  japan.includes('Data unavailable') ? pass(`households: "${japan}"`) : fail(`households Japan: ${japan}`);
  await page.goto(BASE + 'households.html?es=2000&em=debt&ec=NZ,NO');
  await page.waitForFunction(READY['households.html']);
  const w = await page.evaluate(() => document.getElementById('w-bars').textContent);
  (await text('w-finding')).startsWith('Australia\'s household debt was') && (w.match(/Data unavailable/g) || []).length === 2 ? pass('households: the address brings back every choice; missing countries say so') : fail(`households address: ${w}`);
  const all = await page.evaluate(() => document.body.innerText);
  /NaN|undefined|\[object|null/.test(all) ? fail('households: broken text on the page') : pass('households: no broken text');
  errors.length ? fail(`households errors: ${errors.join(' | ')}`) : pass('households: no console errors');
  await ctx.close();
}

// ---------- light and dark themes, and the small Home charts ----------
async function themeChecks() {
  // Every visible word on every page, against the colour behind it, in both themes.
  const lowContrast = () => {
    const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const memo = new Map();
    const rgba = (c) => {
      if (!memo.has(c)) { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); }
      return memo.get(c);
    };
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
    const behind = (e) => {
      const stack = [];
      for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3]) stack.push(c); if (c[3] === 1) break; }
      return stack.reverse().reduce((base, c) => over(c, base), [255, 255, 255]);
    };
    const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bad = new Set();
    let n = 0;
    for (const d of document.querySelectorAll('details')) d.open = true;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const t = walk.currentNode;
      const e = t.parentElement;
      if (!t.data.trim() || e.closest('script, style, noscript, [hidden], button:disabled') || !e.getClientRects().length) continue;
      const st = getComputedStyle(e);
      if (st.visibility === 'hidden') continue;
      n += 1;
      const bg = behind(e);
      const fg = over(rgba(e instanceof SVGElement ? st.fill : st.color), bg);
      const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      const c = (hi + 0.05) / (lo + 0.05);
      if (c < 4.5) bad.add(`${t.data.trim().slice(0, 30)} ${c.toFixed(2)}`);
    }
    return { n, bad: [...bad].slice(0, 5), theme: getComputedStyle(document.documentElement).colorScheme };
  };
  for (const colorScheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const path of PAGES) {
      await page.goto(BASE + path);
      if (READY[path]) await page.waitForFunction(READY[path]);
      const r = await page.evaluate(lowContrast);
      r.theme === colorScheme && r.n > 20 && !r.bad.length ? pass(`${path || 'home'}: follows a ${colorScheme} device, and all ${r.n} pieces of text have enough contrast`) : fail(`${path || 'home'} ${colorScheme}: ${JSON.stringify(r)}`);
    }
    errors.length ? fail(`${colorScheme} theme errors: ${errors.join(' | ')}`) : pass(`${colorScheme} theme: no errors`);
    await ctx.close();
  }
  // The switch: by keyboard, kept on the next page, then back to following the device.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const page = await ctx.newPage();
  const state = () => page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, label: document.getElementById('theme-btn').getAttribute('aria-label'), stored: localStorage.getItem('theme'), bar: document.querySelector('meta[name="theme-color"]').content }));
  await page.goto(BASE + 'debt.html');
  await page.waitForSelector('#theme-btn:not([hidden])');
  await page.focus('#theme-btn');
  await page.keyboard.press('Enter');
  let s = await state();
  s.bg === 'rgb(248, 250, 252)' && s.label === 'Switch to the dark theme' && s.stored === 'light' && s.bar === '#f8fafc' ? pass('theme switch: a dark device can show the light theme') : fail(`theme switch: ${JSON.stringify(s)}`);
  await page.goto(BASE + 'world.html');
  await page.waitForSelector('#theme-btn:not([hidden])');
  s = await state();
  s.bg === 'rgb(248, 250, 252)' ? pass('theme switch: the choice is kept on the next page') : fail(`theme kept: ${JSON.stringify(s)}`);
  await page.click('#theme-btn');
  s = await state();
  s.bg === 'rgb(2, 6, 23)' && s.stored === null ? pass('theme switch: switching back follows the device again') : fail(`theme back: ${JSON.stringify(s)}`);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.getElementById('theme-btn').getAttribute('aria-label') === 'Switch to the dark theme', null, { timeout: 5000 }).catch(() => {});
  s = await state();
  s.bg === 'rgb(248, 250, 252)' && s.label === 'Switch to the dark theme' ? pass('theme: changes when the device setting changes') : fail(`theme device change: ${JSON.stringify(s)}`);
  // Home: the chart under the clock and the small charts.
  await page.goto(BASE);
  await page.waitForFunction(READY['']);
  await page.waitForSelector('#find-business-spark svg');
  const h = await page.evaluate(() => ({
    dashed: document.querySelectorAll('#home-history path[stroke-dasharray]').length, lines: document.querySelectorAll('#home-history path').length,
    sparks: [...document.querySelectorAll('.find-spark')].map((e) => e.querySelectorAll('svg path').length > 0 && e.textContent.length > 20), note: document.getElementById('home-history-note').textContent,
  }));
  h.dashed === 1 && h.lines === 2 && /forecast to be [\d.]+%/.test(h.note) ? pass('home: debt chart under the clock, forecast dashed') : fail(`home chart: ${JSON.stringify(h)}`);
  h.sparks.length === 8 && h.sparks.every(Boolean) ? pass('home: eight small charts, each with its figures in words') : fail(`home small charts: ${JSON.stringify(h.sparks)}`);
  await ctx.close();
}

async function metricChecks() {
  // ----- Debt: past forecasts, folded sections, all governments together -----
  for (const width of [320, 390, 1280]) {
    const { ctx, page, errors } = await open(width, BASE + 'debt.html');
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const text = (id) => page.textContent(`#${id}`);
    const first = await text('fc-finding');
    const bars = await page.locator('#fc-bars .bar').count();
    await page.selectOption('#fc-year', '2020-21');
    const past = [await text('fc-finding'), await page.locator('#fc-bars .bar.debt .lbl').textContent()];
    /now forecast to be/.test(first) && bars > 5 && /^Gross debt was \$817 billion at 30 June 2021$/.test(past[0]) && past[1] === 'What it was'
      ? pass(`debt ${width}px: past forecasts follow the year chosen`) : fail(`debt ${width}px forecasts: ${first} ${bars} ${past}`);
    const folds = await page.evaluate(() => [...document.querySelectorAll('.fold')].map((d) => ({ open: d.open, h: d.querySelector('summary').getBoundingClientRect().height, text: d.querySelector('summary').textContent.trim() })));
    folds.length === 3 && folds.every((f) => !f.open && f.h >= 44 && /\d/.test(f.text)) ? pass(`debt ${width}px: three folded sections, each showing its finding`) : fail(`debt ${width}px folds: ${JSON.stringify(folds)}`);
    for (const id of ['change', 'maturing', 'super']) await page.locator(`#${id} > summary`).press('Enter');
    await page.click('#ch-years button:first-child');
    const c = await text('ch-finding');
    /rose by \$42\.8 billion in 2025-26/.test(c) && (await page.locator('#mt-bars .bar').count()) === 13 && (await page.locator('#su-bars .bar').count()) === 2 && (await wide()) <= 0
      ? pass(`debt ${width}px: opened by keyboard, year buttons work, nothing off the side`) : fail(`debt ${width}px opened: ${c} wide ${await wide()}`);
    /about \$1\.03 trillion/.test(await text('cb-finding')) && /one of only nine countries/.test(await text('rating')) ? pass(`debt ${width}px: combined debt and credit rating`) : fail(`debt ${width}px combined`);
    errors.length ? fail(`debt ${width}px errors: ${errors.join(' | ')}`) : pass(`debt ${width}px: no errors`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(390, BASE + 'debt.html#super');
    const r = await page.evaluate(() => ({ open: document.getElementById('super').open, others: document.getElementById('change').open, top: document.getElementById('super').getBoundingClientRect().top }));
    r.open && !r.others && r.top > -5 && r.top < 500 ? pass('a link to a folded section opens it') : fail(`folded link: ${JSON.stringify(r)}`);
    await ctx.close();
  }
  // ----- Tax & spending and Jobs -----
  {
    const { ctx, page, errors } = await open(390, BASE + 'budget.html');
    const r = await page.evaluate(() => ({ f: ['ip', 'ir', 'ag', 'ac'].map((k) => document.getElementById(`${k}-finding`).textContent), dashed: ['ip', 'ag', 'ac'].map((k) => document.querySelectorAll(`#${k}-chart path[stroke-dasharray]`).length), rows: document.querySelectorAll('#ip-table tbody tr').length }));
    r.f.every((t) => /\d/.test(t)) && r.dashed.every((n) => n > 0) && r.rows === 60 && !errors.length ? pass('budget: interest and ageing charts, estimates dashed') : fail(`budget metrics: ${JSON.stringify(r)} ${errors}`);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(390, BASE + 'jobs.html');
    const r = await page.evaluate(() => ({ y: document.getElementById('jy-finding').textContent, u: document.getElementById('ju-status').textContent, shown: !!document.querySelector('#jy-chart svg') || document.querySelectorAll('#jy-table tbody tr').length > 0 }));
    /aged 15 to 24/.test(r.y) && /^Data unavailable/.test(r.u) && r.shown && !errors.length ? pass('jobs: youth unemployment shown, underemployment marked unavailable') : fail(`jobs metrics: ${JSON.stringify(r)} ${errors}`);
    await ctx.close();
  }
  // ----- A missing file must leave the rest of the page working -----
  for (const [file, path, gone, still] of [['debt-detail', 'debt.html', 'fc-finding', 'mt-finding'], ['borrowing', 'debt.html', 'mt-finding', 'fc-finding'], ['ageing', 'budget.html', 'ag-finding', 'ip-finding'], ['debt-detail', 'budget.html', 'ip-finding', 'ag-finding']]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.route(`**/data/${file}.json*`, (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(BASE + path);
    await page.waitForFunction((id) => /\d/.test(document.getElementById(id).textContent), still).catch(() => {});
    const r = await page.evaluate(([a, b]) => [a, b].map((id) => document.getElementById(id).textContent), [gone, still]);
    /unavailable/i.test(r[0]) && /\d/.test(r[1]) ? pass(`${path} without ${file}: says unavailable, the rest still works`) : fail(`${path} without ${file}: ${r.join(' / ')}`);
    await ctx.close();
  }
}
