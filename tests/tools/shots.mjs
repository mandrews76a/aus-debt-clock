// Screenshots and quick checks of each page. Usage: node tests/tools/shots.mjs <outdir> [page ...]
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve } from '../../scripts/serve.mjs';
const out = process.argv[2] || 'screenshots';
const pages = process.argv.slice(3).length ? process.argv.slice(3) : ['index.html', 'debt.html', 'world.html', 'money.html', 'housing.html', 'jobs.html', 'productivity.html', 'rates.html', 'explained.html'];
fs.mkdirSync(out, { recursive: true });
const server = await serve(8768);
const b = await chromium.launch();
for (const p of pages) for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  pg.on('pageerror', (e) => errors.push(e.message));
  await pg.goto(`http://127.0.0.1:8768/${p}`);
  await pg.waitForTimeout(2000);
  const r = await pg.evaluate(() => ({ H: document.documentElement.scrollHeight, over: document.documentElement.scrollWidth - innerWidth }));
  const name = p.replace('.html', '');
  await pg.screenshot({ path: `${out}/${name}-${w}-first.png` });
  await pg.screenshot({ path: `${out}/${name}-${w}-full.png`, fullPage: true });
  console.log(name, w, `${(r.H / h).toFixed(1)} screens`, r.over > 0 ? `OVERFLOW ${r.over}` : '', errors.join(' | '));
  await ctx.close();
}
await b.close();
server.close();
