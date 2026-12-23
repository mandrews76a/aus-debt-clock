// Renders og-image.png (social preview, 1200x630) with the snapshot code used by "Download image".
// Dev only: node scripts/make-og-image.mjs   (needs Playwright). Re-run after updating figures.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve } from './serve.mjs';

const server = await serve(8767);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:8767/');
  await page.waitForFunction(() => document.getElementById('compare-summary').textContent.length > 0);
  const dataUrl = await page.evaluate(async () => {
    const { drawSnapshot, snapshotFacts } = await import('./js/snapshot.js');
    const { interpolate, clockFromFigures } = await import('./js/clock.js');
    const federal = await (await fetch('data/federal.json')).json();
    const pop = await (await fetch('data/population.json')).json();
    const now = Date.now();
    const v = (k) => {
      const c = clockFromFigures(federal.clocks[k], federal.figures);
      return interpolate(c.start, c.end, now).value;
    };
    const gross = v('gross');
    // Same projection as the page: ABS figure plus a year's growth, pro rata.
    const t0 = Date.parse(pop.population.asAtTime);
    const people = pop.population.value + (pop.population.annualGrowth * (now - t0)) / (365 * 86400e3);
    await document.fonts.ready;
    const canvas = drawSnapshot(document.createElement('canvas'), snapshotFacts(federal, { gross, net: v('net'), perPerson: gross / people }));
    return canvas.toDataURL('image/png');
  });
  fs.writeFileSync('og-image.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('Wrote og-image.png');
} finally {
  await browser.close();
  server.close();
}
