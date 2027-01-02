#!/usr/bin/env node
// Downloads what the federal government has borrowed and what it costs, and builds data/borrowing.json:
//   - AOFM data hub: bonds and notes on issue by maturity date (month-end, face value), and the
//     average interest rate on long-term debt (yearly)
//   - RBA Table H1 (ABS): nominal GDP, for growth in each financial year
// Each part is checked on its own. One that fails keeps its last good figures, marked stale, and
// the script exits with code 1 so the GitHub Action goes red.
//
// Usage: node scripts/fetch-borrowing.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/borrowing.json]
import fs from 'node:fs';
import { options, rbaTable } from './lib/update-file.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { parsePortfolio, byYear, parseCost, yearlyGdpGrowth } from './lib/borrowing-build.mjs';

const { outFile, get } = options('data/borrowing.json');
const today = new Date().toISOString().slice(0, 10);
const HUB = 'https://www.aofm.gov.au/data-hub';

const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
const problems = [];
const part = async (key, fn) => {
  try { return await fn(prev?.[key]); } catch (e) {
    problems.push(`${key}: ${e.message}`);
    return prev?.[key] ? { ...prev[key], stale: true, lastAttempt: today } : null;
  }
};

// The files sit in dated folders, so their addresses are read from the data hub page.

async function file(html, name, binary) {
  const hits = [...new Set([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => decodeURIComponent(h).endsWith(`/${name}`)))];
  if (hits.length !== 1) throw new Error(`${name}: found ${hits.length} times on the data hub page`);
  return get(name, new URL(hits[0], HUB).href, { binary });
}

let html = null;
try { html = await get('aofm-hub.html', HUB); } catch (e) { problems.push(`data hub page: ${e.message}`); }
const [bonds, cost, gdp] = await Promise.all([
  part('bonds', async (old) => {
    if (!html) throw new Error('data hub page not available');
    const [tb, tib, tn] = await Promise.all([['treasury_bonds', 'Treasury Bonds'], ['treasury_indexed_bonds', 'Treasury Indexed Bonds'], ['treasury_notes', 'Treasury Notes']]
      .map(async ([f, name]) => parsePortfolio(await file(html, `portfolio_aggregate_-_${f}_-_settlement.xlsx`, true), name)));
    if (tb.asAt !== tib.asAt || tb.asAt !== tn.asAt) throw new Error(`the three files end on different dates: ${tb.asAt}, ${tib.asAt}, ${tn.asAt}`);
    if (old && tb.asAt < old.asAt) throw new Error(`ends on ${tb.asAt}, earlier than the last good file (${old.asAt})`);
    if (Date.parse(today) - Date.parse(tb.asAt) > 200 * 864e5) throw new Error(`the latest month is ${tb.asAt}`);
    const all = tb.total + tib.total + tn.total;
    const before = old && (old.totalBonds + old.totalIndexed + old.notes) * 1e6;
    if (all < 5e11 || all > 3e12 || (before && Math.abs(all / before - 1) > 0.15)) throw new Error(`total on issue is ${all}`);
    const m = (v) => Math.round(v / 1e6);
    return { asAt: tb.asAt, totalBonds: m(tb.total), totalIndexed: m(tib.total), notes: m(tn.total), lastNote: tn.lines.map((l) => l.maturity).sort().at(-1), years: byYear(tb.lines, tib.lines), lastChecked: today };
  }),
  part('cost', async (old) => {
    if (!html) throw new Error('data hub page not available');
    const years = parseCost(await file(html, 'interest_expense_yield.csv'));
    if (old && years.length < old.years.length) throw new Error('fewer years than the last good file');
    for (const o of old?.years ?? []) { const n = years.find((y) => y.year === o.year); if (!n || Math.abs(n.rate - o.rate) > 0.2) throw new Error(`${o.year} revised from ${o.rate} to ${n?.rate}`); }
    return { years, lastChecked: today };
  }),
  part('gdp', async (old) => {
    const data = await rbaTable(get, 'h1', { GGDPECCPGDP: ['Nominal GDP', '$ million', 'Seasonally adjusted'] });
    const all = yearlyGdpGrowth(rbaQuarters(data.GGDPECCPGDP));
    const years = Object.entries(all).filter(([y]) => y >= '2010-11').sort().map(([year, growth]) => ({ year, growth }));
    if (years.length < 10 || years.some((y) => Math.abs(y.growth) > 20)) throw new Error('growth is missing or out of range');
    if (old && years.at(-1).year < old.years.at(-1).year) throw new Error('ends earlier than the last good file');
    return { years, lastChecked: today };
  }),
]);
if (!bonds || !cost || !gdp) {
  console.error('Borrowing update FAILED and there is no previous file. Nothing written.');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

const next = {
  schemaVersion: 1,
  note: 'Federal government borrowing. bonds: face value on issue at the end of a month, $ million, by the financial year it matures in; indexed = bonds whose value rises with inflation, counted before that rise; notes = Treasury Notes, short-term debt repaid within a year. cost: interest on long-term debt, $ billion, and the average rate paid, %. gdp: growth in nominal GDP (before taking out inflation) over each financial year, %, calculated by this site from quarterly figures.',
  bonds: { ...bonds, definition: 'Face value of Australian Government Securities on issue, by maturity date. It includes securities issued on behalf of the states and territories and those the Commonwealth holds itself, so the total differs a little from the gross debt figure.', source: 'Australian Office of Financial Management, Data Hub, End of month positions (settlement basis)', sourceUrl: HUB },
  cost: { ...cost, definition: 'Debt servicing cost of the AOFM\'s long-term debt portfolio divided by the amount of that debt (the effective yield). Short-term Treasury Notes are not included.', source: 'Australian Office of Financial Management, Data Hub (AOFM annual reports)', sourceUrl: HUB },
  gdp: { ...gdp, definition: 'Nominal GDP, seasonally adjusted, four quarters to June compared with the four quarters before.', source: 'ABS National Accounts, from RBA Table H1 (GGDPECCPGDP)', sourceUrl: 'https://www.rba.gov.au/statistics/tables/#output-and-labour' },
};
const strip = (d) => JSON.stringify(d, (k, v) => (['lastChecked', 'lastAttempt'].includes(k) ? undefined : v));
if (prev && strip(prev) === strip(next)) console.log('Borrowing data unchanged.');
else {
  fs.writeFileSync(`${outFile}.tmp`, `${JSON.stringify(next, null, 1)}\n`);
  fs.renameSync(`${outFile}.tmp`, outFile);
  console.log(`Wrote data/borrowing.json: bonds at ${bonds.asAt}, cost to ${cost.years.at(-1).year}, GDP to ${gdp.years.at(-1).year}.`);
}
if (problems.length) {
  console.error(`${problems.length} problem(s). Affected parts kept their last good figures.`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
