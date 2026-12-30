#!/usr/bin/env node
// Downloads IMF DataMapper data, builds data/imf.json and validates it.
// Writes nothing unless every check passes. Exit code 1 on any failure.
//
// Usage: node scripts/fetch-imf.mjs [--raw-dir DIR] [--out data/imf.json] [--check-year 2026]
//   --raw-dir  read previously downloaded <INDICATOR>.json files instead of the network
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INDICATORS, buildDataset, validateDataset } from './lib/imf-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://www.imf.org/external/datamapper/api/v1';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const rawDir = opt('--raw-dir', null);
const outFile = path.resolve(ROOT, opt('--out', 'data/imf.json'));
const checkYear = Number(opt('--check-year', new Date().getUTCFullYear()));
const lastYear = checkYear + 5;

async function getJson(name) {
  if (rawDir) return JSON.parse(fs.readFileSync(path.join(rawDir, `${name}.json`), 'utf8'));
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/${name}`, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; data-update-script)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw new Error(`Download failed for ${name}: ${lastErr.message}`);
}

async function main() {
  const raw = { meta: {} };
  const indicatorsMeta = (await getJson('indicators')).indicators;
  for (const code of new Set(Object.values(INDICATORS))) {
    const body = await getJson(code);
    // The API ignores filters and returns every economy, so take only this indicator's values.
    if (!body?.values?.[code]) throw new Error(`No values returned for ${code}`);
    raw[code] = body.values[code];
    raw.meta[code] = indicatorsMeta?.[code] || {};
  }
  raw.countries = (await getJson('countries')).countries;
  if (!raw.countries?.AUS) throw new Error('Country list is missing Australia');

  const iso2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/lib/iso3-to-iso2.json'), 'utf8'));
  const next = buildDataset(raw, { lastYear, iso2, generatedAt: new Date().toISOString().slice(0, 10) });
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const errors = validateDataset(next, prev, { checkYear });
  if (errors.length) {
    console.error(`IMF data FAILED validation (${errors.length} problem(s)); ${path.relative(ROOT, outFile)} was NOT changed:`);
    for (const e of errors.slice(0, 200)) console.error('  - ' + e);
    process.exit(1);
  }
  // Keep the file unchanged if only the generation date would differ.
  if (prev) {
    const strip = (d) => JSON.stringify({ ...d, generatedAt: null });
    if (strip(prev) === strip(next)) {
      console.log('IMF data unchanged.');
      return;
    }
  }
  const tmp = outFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next) + '\n');
  fs.renameSync(tmp, outFile);
  console.log(`Wrote ${path.relative(ROOT, outFile)} from "${next.release}" (${Object.keys(next.entities).length} entities).`);
}

main().catch((e) => {
  console.error('IMF update FAILED: ' + e.message);
  process.exit(1);
});
