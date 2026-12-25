#!/usr/bin/env node
// Rebuilds data/federal-payments.json from the text of Table E.1 of the latest Budget, MYEFO or
// Final Budget Outcome (Appendix E, "Australian Government general government sector receipts,
// payments, net Future Fund earnings and underlying cash balance").
//
// Usage: node scripts/update-federal-payments.mjs <table-e1.txt> "<document name>" <pdf url>
//   table-e1.txt: the two pages of Table E.1 as text (e.g. `pdftotext -layout`), one year per line.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTableE1 } from './lib/house-links-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [file, doc, url] = process.argv.slice(2);
if (!file || !doc || !url) {
  console.error('Usage: node scripts/update-federal-payments.mjs <table-e1.txt> "<document name>" <pdf url>');
  process.exit(1);
}
const rows = parseTableE1(fs.readFileSync(file, 'utf8'));
const out = path.join(ROOT, 'data/federal-payments.json');
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
const errs = [];
if (rows.length < 50 || rows[0].year !== '1970-71') errs.push(`expected rows from 1970-71, got ${rows.length} from ${rows[0]?.year}`);
for (const r of rows) if (r.paymentsPctGdp < 10 || r.paymentsPctGdp > 45) errs.push(`${r.year}: ${r.paymentsPctGdp}% of GDP is implausible`);
for (const p of prev?.rows || []) {
  const r = rows.find((x) => x.year === p.year);
  if (!p.estimate && r && !r.estimate && Math.abs(r.paymentsPctGdp - p.paymentsPctGdp) > 1) errs.push(`${p.year} revised from ${p.paymentsPctGdp} to ${r.paymentsPctGdp}: check before accepting`);
}
if (errs.length) {
  console.error('Not written:');
  for (const e of errs) console.error('  - ' + e);
  process.exit(1);
}
const next = {
  schemaVersion: 1,
  title: 'Australian Government general government sector payments as % of GDP',
  definition: 'Cash payments for operating activities, purchases of non-financial assets and principal payments of lease liabilities, as % of GDP, financial years ending 30 June. Federal only (Australian Government general government sector).',
  rows,
  estimatesFrom: rows.find((r) => r.estimate)?.year ?? null,
  source: `${doc}, Appendix E, Table E.1`,
  sourceUrl: url,
  lastChecked: new Date().toISOString().slice(0, 10),
};
fs.writeFileSync(out, JSON.stringify(next, null, 2) + '\n');
console.log(`Wrote data/federal-payments.json: ${rows.length} years, ${rows[0].year} to ${rows.at(-1).year}; estimates from ${next.estimatesFrom}.`);
