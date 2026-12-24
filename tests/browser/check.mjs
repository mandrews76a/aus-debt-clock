// Browser checks: console errors, layout overflow, state toggle, compare section, keyboard use.
// Usage: node tests/browser/check.mjs [--shots]   (screenshots go to ./screenshots/)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve } from '../../scripts/serve.mjs';

const shots = process.argv.includes('--shots');
const server = await serve(8765);
const BASE = 'http://127.0.0.1:8765/';
const browser = await chromium.launch();
const failures = [];
const fail = (m) => {
  failures.push(m);
  console.error('FAIL ' + m);
};
const pass = (m) => console.log('ok   ' + m);

async function open(width, url = BASE, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

try {
  if (shots) fs.mkdirSync('screenshots', { recursive: true });
  for (const width of [320, 390, 768, 1440, 1920]) {
    const { ctx, page, errors } = await open(width);
    if (errors.length) fail(`${width}px console errors: ${errors.join(' | ')}`);
    const o = await page.evaluate(() => {
      const doc = document.documentElement;
      const clipped = [...document.querySelectorAll('.clock, .big, .stat-small, .bar, .state-row, .me-row, .money-big, h1, h2')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.id || e.className);
      return { page: doc.scrollWidth - window.innerWidth, clipped };
    });
    if (o.page > 0) fail(`${width}px page scrolls sideways by ${o.page}px`);
    else if (o.clipped.length) fail(`${width}px clipped: ${o.clipped.join(', ')}`);
    else pass(`${width}px no overflow or clipping`);
    if (shots && (width === 390 || width === 1440)) await page.screenshot({ path: `screenshots/${width}.png`, fullPage: true });
    await ctx.close();
  }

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
    const { ctx, page } = await open(1440);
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
    const { ctx, page, errors } = await open(1440, BASE + '?cmp=');
    const presets = ['G7', 'G20', 'EU', 'Euro area', 'Advanced economies', 'World', 'USA', 'UK', 'New Zealand', 'Canada', 'Japan'];
    const measures = await page.$$eval('#measure-select option', (o) => o.map((x) => x.value));
    for (const p of presets) {
      await page.goto(BASE + '?cmp=');
      await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
      await page.locator('#presets').getByRole('button', { name: p, exact: true }).click();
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
    await page.goto(BASE + '?cmp=');
    await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
    for (const p of presets.slice(0, 6)) await page.locator('#presets').getByRole('button', { name: p, exact: true }).click();
    const err = await page.textContent('#compare-error');
    const chips = await page.$$eval('#chips li', (l) => l.length);
    err.includes('up to 5') && chips === 6 ? pass('selection is capped at 5 plus Australia') : fail(`cap: chips=${chips} err="${err}"`);
    const url = page.url();
    const { page: p2, ctx: c2 } = await open(1440, url);
    const chips2 = await p2.$$eval('#chips li', (l) => l.length);
    chips2 === 6 ? pass('selection restored from shared URL') : fail(`URL restore gave ${chips2} chips`);
    await c2.close();
    // compare link sets the measure
    await page.click('[data-compare="perPerson"]');
    (await page.inputValue('#measure-select')) === 'perPerson' ? pass('"Compare" link opens the right measure') : fail('compare link');
    // members + rank
    await page.goto(BASE + '?cmp=ADVEC&m=debt');
    await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
    await page.getByText('Show members of Advanced economies').click();
    const rank = await page.textContent('#members-area');
    /Australia ranks \d+(st|nd|rd|th) highest of \d+/.test(rank) ? pass('group members list shows Australia\'s rank') : fail('members rank missing');
    if (errors.length) fail(`compare console errors: ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Keyboard: reach and use the controls without a mouse
  {
    const { ctx, page } = await open(1440, BASE + '?cmp=');
    await page.focus('#country-input');
    await page.keyboard.type('new zea');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const chips = await page.$$eval('#chips li', (l) => l.map((x) => x.textContent));
    chips.some((c) => c.includes('New Zealand')) ? pass('country picker works by keyboard') : fail(`keyboard picker: ${chips}`);
    await page.focus('#presets button');
    await page.keyboard.press('Enter');
    (await page.getAttribute('#presets button', 'aria-pressed')) === 'true' ? pass('preset buttons work by keyboard') : fail('preset keyboard');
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
    const note = await page.textContent('#state-sources');
    note.includes('ACT figure excludes superannuation-related investments.') ? pass('ACT note shown under states') : fail(`state note: ${note}`);
    const hist = await page.evaluate(() => ({ paths: document.querySelectorAll('#history-chart path').length, markers: document.querySelectorAll('#history-chart .marker-num').length, rows: document.querySelectorAll('#history-table tbody tr').length }));
    hist.paths >= 4 && hist.markers === 9 && hist.rows === 60 ? pass('history chart: lines, 9 events, 60-year table') : fail(`history: ${JSON.stringify(hist)}`);
    const sp = await page.$$eval('#spending-bars .v', (e) => e.map((x) => parseFloat(x.textContent.replace(/[^0-9.]/g, ''))));
    sp.length >= 8 && sp.every((v, i) => i === 0 || sp[i - 1] >= v) ? pass('spending bars sorted') : fail(`spending: ${sp}`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#download-image')]);
    /\.png$/.test(dl.suggestedFilename()) ? pass('Download image produces a PNG') : fail('download image');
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
    await page.waitForFunction(() => document.querySelectorAll('#tables table').length >= 5);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    !errors.length && over <= 0 ? pass(`sources page at ${width}px: no errors or overflow`) : fail(`sources ${width}px: overflow ${over}, ${errors}`);
    await ctx.close();
  }

  // Money supply section and explainers
  for (const width of [320, 390, 768, 1440]) {
    const { ctx, page, errors } = await open(width);
    await page.waitForSelector('#mc-bars .bar');
    const r = await page.evaluate(() => ({
      hosts: document.querySelectorAll('.explainer').length,
      complete: [...document.querySelectorAll('.explainer')].every((e) => e.querySelector('.ex-short')?.textContent && e.querySelector('.ex-btn') && (e.querySelectorAll('.ex-body dd').length === 6 || e.querySelectorAll('.ex-body p').length >= 2)),
      missing: document.body.textContent.includes('Explanation unavailable'),
      head: document.getElementById('mh-growth').textContent,
      lead: document.querySelector('#money .lead-note').textContent,
      over: document.documentElement.scrollWidth - window.innerWidth,
    }));
    // 7 debt statistics + headline + 5 Australian measures + 7 countries + 2 general (M2, M3) + 7 money-and-prices questions
    const ok = r.hosts === 29 && r.complete && !r.missing && /%$/.test(r.head) && r.lead.startsWith('Money supply is not government debt.') && r.over <= 0 && !errors.length;
    ok ? pass(`${width}px money section: ${r.hosts} explainers complete, headline ${r.head}, no overflow or errors`) : fail(`${width}px money: ${JSON.stringify(r)} ${errors.join(' | ')}`);
    await ctx.close();
  }
  {
    const { ctx, page, errors } = await open(390);
    await page.waitForSelector('#mc-bars .bar');
    // Explainer opens and closes by keyboard
    const btn = page.locator('#mh-explainer .ex-btn');
    await btn.focus();
    await page.keyboard.press('Enter');
    const opened = await page.evaluate(() => {
      const b = document.querySelector('#mh-explainer .ex-btn');
      return b.getAttribute('aria-expanded') === 'true' && !document.getElementById(b.getAttribute('aria-controls')).hidden;
    });
    await page.keyboard.press('Space');
    const closed = await page.evaluate(() => document.querySelector('#mh-explainer .ex-btn').getAttribute('aria-expanded') === 'false');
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
    const { ctx, page } = await open(390, BASE, { hasTouch: true, isMobile: true });
    await page.waitForSelector('[data-explainer="gross-debt"] .ex-btn');
    await page.tap('[data-explainer="gross-debt"] .ex-btn');
    const t = await page.getAttribute('[data-explainer="gross-debt"] .ex-btn', 'aria-expanded');
    t === 'true' ? pass('explainer opens by touch') : fail('explainer did not open by touch');
    await ctx.close();
  }

  // Does more money mean higher prices?
  for (const width of [320, 390, 768, 1440]) {
    const { ctx, page, errors } = await open(width);
    await page.waitForFunction(() => document.getElementById('pr-verdict-head').textContent.length > 0);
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
    const { ctx, page, errors } = await open(1440);
    await page.waitForFunction(() => document.getElementById('pr-verdict-head').textContent.length > 0);
    await page.focus('#pr-countries button[data-code="US"]');
    await page.keyboard.press('Enter');
    await page.focus('#pr-period');
    await page.selectOption('#pr-period', 'pre2020');
    await page.selectOption('#pr-delay', '24');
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
    await p2.goto(`${BASE}${st.url}`);
    await p2.waitForFunction(() => document.getElementById('pr-verdict-head').textContent.length > 0);
    const h2 = await p2.textContent('#pr-verdict-head');
    h2 === st.head ? pass('shared URL restores country, period and delay') : fail(`shared URL: ${h2} vs ${st.head}`);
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
    const { ctx, page, errors } = await open(390, BASE, { hasTouch: true, isMobile: true });
    await page.waitForFunction(() => document.getElementById('pr-verdict-head').textContent.length > 0);
    await page.click('#pr-dots-toggle');
    const dot = await page.$('#pr-chart svg circle[fill="transparent"]');
    const bb = await dot.boundingBox();
    await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2);
    const tip = await page.evaluate(() => { const t = document.querySelector('#pr-chart .tooltip'); return t && !t.hidden ? t.textContent : ''; });
    /quarter \d{4}/.test(tip) ? pass('dots view: a tap shows the quarter') : fail(`tap tooltip: "${tip}"`);
    if (errors.length) fail(`touch errors: ${errors.join(' | ')}`);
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
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(`\n${failures.length} browser check(s) failed`);
  process.exit(1);
}
console.log('\nAll browser checks passed');
