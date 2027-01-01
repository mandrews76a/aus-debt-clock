// Compares every non-ticking figure on a copy of main (single page or multi-page) with this branch,
// for the same data and settings. Usage: node tests/tools/compare-main.mjs <path-to-main-copy>
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const serveDir = (root, port) => new Promise((ok) => {
  const s = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  s.listen(port, '127.0.0.1', () => ok(s));
});
const oldRoot = process.argv[2];
const s1 = await serveDir(oldRoot, 8781);
const s2 = await serveDir(path.resolve('.'), 8782);
const OLD = 'http://127.0.0.1:8781/';
const NEW = 'http://127.0.0.1:8782/';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const text = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.trim().replace(/\s+/g, ' ')).join(' | '), sel);
const settle = () => page.waitForTimeout(1200);

async function grab(base, where, steps) {
  const out = {};
  for (const [name, url, sel, act] of steps) {
    await page.goto(base + (url === 'old' ? '' : where[url] ?? url));
    await settle();
    // Controls inside closed <details> (More options, Details and sources) must be visible to use.
    await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
    if (act) await act();
    out[name] = await text(sel);
  }
  return out;
}
const click = (sel) => async () => { await page.click(sel); await page.waitForTimeout(300); };
const STEPS = [
  ['comparison summary (default)', 'world', '#compare-summary'],
  ['comparison bars (default)', 'world', '#compare-bars'],
  ['comparison basis note', 'world', '#compare-basis'],
  ['comparison, G20 + USA, net debt', 'world?', '#compare-bars, #compare-summary', async () => { await page.selectOption('#measure-select', 'net'); }],
  ['comparison line table', 'world', '#line-table'],
  ['states: total', 'debt', '#state-list', click('#state-toggle button[data-m="total"]')],
  ['states: per person', 'debt', '#state-list', click('#state-toggle button[data-m="perPerson"]')],
  ['states: per taxpayer', 'debt', '#state-list', click('#state-toggle button[data-m="perTaxpayer"]')],
  ['states: % of economy', 'debt', '#state-list', click('#state-toggle button[data-m="pctEconomy"]')],
  ['state sources note', 'debt', '#state-basis'],
  ['history table', 'debt', '#history-table'],
  ['spending bars and note', 'debt', '#spending-bars'],
  ['gross and net meta', 'debt', '#gross-meta, #net-meta, #interest-meta, #gross-rate'],
  ['taxpayer and population notes', 'debt', '#taxpayer-meta, #pop-meta'],
  ['money headline', 'money', '#mh-label, #mh-growth, #mh-method, #mh-gdp, #mh-person, #mh-total'],
  ['money headline M1', 'money', '#mh-label, #mh-growth, #mh-gdp, #mh-person', click('#money-measures button[data-m="m1"]')],
  ['money chart table', 'money', '#money-table'],
  ['money comparison', 'money', '#mc-month, #mc-bars, #mc-notes'],
  ['money comparison G7', 'money', '#mc-group', click('#mc-groups button[data-group="G7"]')],
  ['inflation verdict (default)', 'money', '#pr-verdict-head, #pr-verdict-text, #pr-direction, #pr-r, #pr-pandemic'],
  ['inflation delay table', 'money', '#pr-delays'],
  ['inflation data table', 'money', '#pr-table'],
  ['inflation, US before 2020, 24 months', 'moneyUS', '#pr-verdict-head, #pr-verdict-text, #pr-r, #pr-pandemic, #pr-shift'],
  ['compare all countries', 'money', '#pr-compare-intro, #pr-compare-rows, #pr-dots-note, #pr-dots-table', click('#pr-compare-toggle')],
  ['personal share, $80,000 in QLD', 'home', '#me-result', async () => { await page.fill('#me-income', '80000'); await page.selectOption('#me-state', 'QLD'); await page.click('#me-form button'); await page.waitForTimeout(200); }],
  ['assumptions', 'home', '#me-assumptions'],
  ['explainer facts', 'explained', '[data-fact], #ex-gross, #ex-net, #ex-gap, #ex-intl'],
];
const OLDW = { world: '', debt: '', money: '', home: '', explained: '', 'world?': '?cmp=G20,USA', moneyUS: '?pc=US&pp=pre2020&pd=24' };
const NEWW = { world: 'world.html', debt: 'debt.html', money: 'money.html', home: '', explained: 'explained.html', 'world?': 'world.html?cmp=G20,USA', moneyUS: 'money.html?pc=US&pp=pre2020&pd=24' };
// Once main has the multi-page layout, both sides use the same page addresses.
const a = await grab(OLD, fs.existsSync(path.join(oldRoot, 'world.html')) ? NEWW : OLDW, STEPS);
const c = await grab(NEW, NEWW, STEPS);
let bad = 0;
for (const [name] of STEPS) {
  const same = a[name] === c[name] && a[name].length > 0;
  if (!same) bad++;
  console.log(`${same ? 'same' : 'DIFF'}  ${name}${same ? '' : `\n  old: ${a[name].slice(0, 300)}\n  new: ${c[name].slice(0, 300)}`}`);
}
// Home tiles against the old page's figures
await page.goto(OLD + '?cmp=MAE&m=debt');
await settle();
const oldBars = await text('#compare-bars');
await page.goto(NEW);
await settle();
const tiles = await page.evaluate(() => ({ au: document.getElementById('t-g7-au').textContent, g7: document.getElementById('t-g7').textContent }));
const flat = oldBars.replace(/\s+/g, '');
const tileOk = flat.includes(`Australia${tiles.au}`) && flat.includes(`G7${tiles.g7}`);
console.log(`${tileOk ? 'same' : 'DIFF'}  Home G7 tile (${tiles.au}, ${tiles.g7}) vs old comparison bars (${oldBars})`);
if (!tileOk) bad++;
console.log(bad ? `\n${bad} difference(s)` : '\nEvery figure matches');
await b.close();
s1.close();
s2.close();
process.exit(bad ? 1 : 0);
