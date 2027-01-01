// Renders the social preview images (1200x630). og-image.png (Home) uses the snapshot code behind
// "Download image"; og-debt.png, og-world.png, og-money.png, og-housing.png and og-explained.png show each page's question.
// Dev only: node scripts/make-og-image.mjs [file.png ...]   (needs Playwright). With file names, only those
// images are made. Re-run og-image.png after updating figures.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { serve } from './serve.mjs';

const only = process.argv.slice(2);
const want = (f) => !only.length || only.includes(f);
const server = await serve(8767);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:8767/');
  if (want('og-image.png')) {
  await page.waitForFunction(() => document.getElementById('gross-clock').textContent.startsWith('$'));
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
  }
  const CARDS = {
    'og-debt.png': { page: 'Debt', question: 'Where is it, and is it growing?', covers: 'Federal gross and net debt, debt over time, interest compared with spending, per person, and every state and territory.' },
    'og-world.png': { page: 'World', question: 'How do we compare?', covers: 'Australia against the G7, G20, EU and any country, using IMF figures.' },
    'og-money.png': { page: 'Money & prices', question: 'Is more money pushing up prices?', covers: 'How fast money is growing in Australia and other countries, and whether faster money growth has gone with higher inflation.' },
    'og-housing.png': { page: 'Housing', question: 'Have house prices outrun everything else?', covers: 'Australian house prices against consumer prices, wages and money supply, and how fast prices have grown in other countries.' },
    'og-links.png': { page: 'Links', question: 'What moves together?', covers: 'Compare any two measures, from interest rates to wages, in Australia and other countries, with clues about cause.' },
    'og-households.png': { page: 'Households', question: 'Are households better off?', covers: 'Income after inflation, growth for each person, saving, debt, home loan repayments, and other countries.' },
    'og-budget.png': { page: 'Tax & spending', question: 'Where does the money come from, and where does it go?', covers: 'Federal tax and other income, spending by area, tax since 1970, and other countries.' },
    'og-trade.png': { page: 'Trade & the dollar', question: 'Are we selling more to the world than we buy?', covers: 'Exports and imports, the Australian dollar, trade prices, the current account, and other countries.' },
    'og-building.png': { page: 'Building & population', question: 'Are homes being built as fast as the population is growing?', covers: 'Homes approved, homes and people, spending on building, and other countries.' },
    'og-business.png': { page: 'Business', question: 'Are businesses investing and staying afloat?', covers: 'Business investment, company insolvencies, and other countries.' },
    'og-life.png': { page: 'Quality of life', question: 'How does life in Australia compare?', covers: 'Income, wealth, housing costs, work and health in Australia and the G7.' },
    'og-jobs.png': { page: 'Jobs', question: 'How many people are out of work?', covers: 'Unemployment since 1978, unemployed people for every job vacancy, who is in the workforce, and other countries.' },
    'og-productivity.png': { page: 'Productivity', question: 'Are we producing more for each hour worked?', covers: 'How fast output per hour has grown, whether pay has kept up, and how Australia compares with other countries.' },
    'og-rates.png': { page: 'Interest rates', question: "What's happening to interest rates?", covers: 'The cash rate, home loan rate and government bond yields, what is left after inflation, and other countries.' },
    'og-explained.png': { page: 'Explained', question: 'What do these words mean?', covers: 'Gross debt, net debt, money supply and inflation in plain English, with every source and method.' },
  };
  for (const [file, card] of Object.entries(CARDS)) {
    if (!want(file)) continue;
    const url = await page.evaluate(async (card) => {
      const { drawPageCard } = await import('./js/snapshot.js');
      await document.fonts.ready;
      return drawPageCard(document.createElement('canvas'), card).toDataURL('image/png');
    }, card);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`Wrote ${file}`);
  }
} finally {
  await browser.close();
  server.close();
}
