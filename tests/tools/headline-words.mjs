// Lists the headlines each page shows, with their word counts, longest first.
// Usage: node tests/tools/headline-words.mjs [most words to leave out, default 0]
import { chromium } from 'playwright';
import { serve } from '../../scripts/serve.mjs';
import { PAGES } from '../../scripts/build-pages.mjs';
const over = Number(process.argv[2] ?? 0);
const server = await serve(8772);
const b = await chromium.launch();
const p = await b.newPage();
const out = [];
for (const { file } of PAGES) {
  await p.goto(`http://127.0.0.1:8772/${file}`, { waitUntil: 'networkidle' });
  out.push(...await p.$$eval('.finding, .find-card h4', (e, f) => e.filter((x) => x.offsetParent).map((x) => ({ f, id: x.id || x.firstElementChild?.id, t: x.textContent.trim() })), file));
}
await b.close();
server.close();
const n = (t) => t.split(/\s+/).length;
for (const x of out.sort((a, c) => n(c.t) - n(a.t))) if (n(x.t) > over) console.log(n(x.t), x.f, x.id, '|', x.t);
