#!/usr/bin/env node
// Builds data/budget.json from the text of four tables in the latest Budget or MYEFO:
//   the table of cash receipts by type (MYEFO Table 3.6), Tables E.1, E.2 and E.3.
// Usage: node scripts/update-budget.mjs <tables.txt> "<document name>" <pdf url>
//   tables.txt: those pages as text, one after another (`pdftotext -layout -f <page> -l <page>`).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseReceipts, parseHistory } from './lib/budget-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [file, doc, url] = process.argv.slice(2);
if (!file || !doc || !url) {
  console.error('Usage: node scripts/update-budget.mjs <tables.txt> "<document name>" <pdf url>');
  process.exit(1);
}
const text = fs.readFileSync(file, 'utf8');
const receipts = parseReceipts(text);
const years = parseHistory(text);
receipts.years.forEach((y, i) => {
  const h = years.find((r) => r.year === y);
  if (h?.receipts !== receipts.rows.total[i] || h.estimate !== Boolean(i)) throw new Error(`${y}: total receipts differ between the tables`);
});
const out = path.join(ROOT, 'data/budget.json');
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
for (const p of prev?.years ?? []) {
  const now = years.find((r) => r.year === p.year);
  if (!p.estimate && (!now || Math.abs(now.receiptsPct - p.receiptsPct) > 1 || Math.abs(now.paymentsPct - p.paymentsPct) > 1)) throw new Error(`${p.year} was revised by more than 1% of GDP: check before accepting`);
}
const R = receipts.rows;
const item = (key, label, v) => ({ key, label, actual: v[0], estimate: v[1] });
const items = [
  item('personal', 'Personal income tax', R.personal), item('company', 'Company tax', R.company), item('gst', 'Goods and services tax (GST)', R.gst),
  item('excise', 'Fuel, alcohol, tobacco and customs duties', R.excise), item('super', 'Tax on superannuation funds', R.super),
];
items.push(item('otherTax', 'Other taxes', [0, 1].map((i) => R.taxation[i] - items.reduce((s, x) => s + [x.actual, x.estimate][i], 0))));
items.push(item('nonTax', 'Interest, dividends, fees and sales', R.nonTax));
fs.writeFileSync(out, `${JSON.stringify({
  schemaVersion: 1,
  definition: 'Australian Government general government sector (federal only), cash basis, $ million and % of GDP, financial years ending 30 June.',
  years,
  receipts: { actualYear: receipts.years[0], estimateYear: receipts.years[1], items, total: { actual: R.total[0], estimate: R.total[1] } },
  source: `${doc}, Table 3.6 (receipts by type) and Appendix E, Tables E.1, E.2 and E.3`,
  sourceUrl: url,
  lastChecked: new Date().toISOString().slice(0, 10),
}, null, 1)}\n`);
console.log(`Wrote data/budget.json: ${years.length} years, ${years[0].year} to ${years.at(-1).year}; receipts for ${receipts.years.join(' and ')}.`);
