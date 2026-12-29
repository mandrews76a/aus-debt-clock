// Which levels of government each IMF debt and spending figure covers, and which countries' years are
// not calendar years. Run by hand when the IMF releases a new Public Finances in Modern History file:
//   1. Download the full Excel file (https://www.imf.org/external/datamapper/datasets/FPP) and save its "data" sheet as CSV.
//   2. node scripts/update-imf-coverage.mjs file.csv "December 2025"
// REPORTING_YEARS and CENTRAL_BY_NOTE come from the country notes in the World Economic Outlook
// database file; check them against the latest edition at the same time.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseImfCoverage } from './lib/house-links-build.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEO = 'October 2026';
// endQ: the quarter the reporting year ends in. shift: 1 if IMF year 2020 ends in 2021.
const REPORTING_YEARS = {
  HK: { months: 'April to March', endQ: 1, shift: 1, note: 'The IMF gives the reporting year as April/March but not which year names it. Assumed to be the year it starts, as for India: the pandemic spending peak is in the IMF\'s 2020.' },
  IN: { months: 'April to March', endQ: 1, shift: 1, note: 'IMF: "Fiscal data are mapped to calendar year as follows: FY(t/t+1) = CY(t)."' },
  TH: { months: 'October to September', endQ: 3, shift: 0, note: 'The IMF gives the reporting year as October/September but not which year names it. Assumed to be the year it ends.' },
};
// The country notes say these cover central government only, although the file marks later years as all levels.
const CENTRAL_BY_NOTE = {
  debt: { ZA: 'IMF: "Gross debt does not include other accounts payable and refers to Central Government debt only."' },
  spending: {},
};

const [file, release] = process.argv.slice(2);
if (!file || !release) {
  console.error('Usage: node scripts/update-imf-coverage.mjs file.csv "December 2025"');
  process.exit(1);
}
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const { debt, spending } = parseImfCoverage(fs.readFileSync(file, 'utf8'), read('scripts/lib/iso3-to-iso2.json'), Object.keys(read('data/housing.json').countries));
for (const [key, set] of Object.entries({ debt, spending })) {
  for (const [code, note] of Object.entries(CENTRAL_BY_NOTE[key])) set[code] = { switchYear: null, ...set[code], centralTo: 'latest', note };
}
const out = {
  schemaVersion: 1,
  lastChecked: new Date().toISOString().slice(0, 10),
  note: 'Countries not listed under debt or spending have figures for all levels of government in every year from 1960. centralTo: last year that covers central government only ("latest" = every year). switchYear: first year the file marks as all levels; no change is calculated into that year. Countries not listed under reportingYears report calendar years.',
  source: `IMF, Public Finances in Modern History Database, full file, ${release} (columns GG_debt and GG_budg)`,
  sourceUrl: 'https://www.imf.org/external/datamapper/datasets/FPP',
  reportingSource: `IMF, World Economic Outlook Database, ${WEO}, country notes`,
  reportingSourceUrl: 'https://www.imf.org/en/Publications/SPROLLS/world-economic-outlook-databases',
  debt,
  spending,
  reportingYears: REPORTING_YEARS,
};
fs.writeFileSync(path.join(ROOT, 'data/imf-coverage.json'), `${JSON.stringify(out, null, 1)}\n`);
console.log(`Wrote data/imf-coverage.json: ${Object.keys(debt).length} economies with central-only debt years, ${Object.keys(spending).length} with central-only spending years.`);
