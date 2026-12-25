// Screenshot elements: node tests/tools/el-shot.mjs <page> <width> <outprefix> <selector...>
import { chromium } from 'playwright';
import { serve } from '../../scripts/serve.mjs';
const [, , page, w, out, ...sels] = process.argv;
const server = await serve(8771);
const b = await chromium.launch();
const pg = await (await b.newContext({ viewport: { width: Number(w), height: 800 } })).newPage();
await pg.goto('http://127.0.0.1:8771/' + page); await pg.waitForTimeout(1500);
// HIDE_NAV=1 hides the fixed phone menu, which otherwise covers part of each element shot.
if (process.env.HIDE_NAV) await pg.addStyleTag({ content: '.main-nav { display: none !important; }' });
let i = 0;
for (const s of sels) { await pg.locator(s).first().screenshot({ path: `${out}-${i++}.png` }); }
console.log(await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth));
await b.close(); server.close();
