import { chromium } from 'playwright';
import { serve } from '../../scripts/serve.mjs';
const server = await serve(8766);
const b = await chromium.launch();
const pages = process.argv.slice(2).length ? process.argv.slice(2) : [''];
for (const p of pages) for (const [w,h] of [[390,844],[1440,900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const pg = await ctx.newPage();
  await pg.goto('http://127.0.0.1:8766/' + p); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(() => ({ H: document.documentElement.scrollHeight, controls: document.querySelectorAll('button, select, input, a[href], summary').length, ex: document.querySelectorAll('.ex-btn, .info-btn').length }));
  console.log(p || 'index', w, (r.H / h).toFixed(1), 'screens', r.controls, 'controls', r.ex, 'explainer buttons');
  await ctx.close();
}
await b.close(); server.close();
