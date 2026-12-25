#!/usr/bin/env node
// Downloads official house price, consumer price, wage and money figures, builds
// data/housing.json and validates it.
//
// Each Australian line and each country is checked separately. If one fails (download error,
// implausible move, large revision, data more than a year old), it keeps its last good figures,
// marked stale with the date; the others are still updated, and the script exits with code 1
// so the GitHub Action goes red. If nothing usable is left, nothing is written.
//
// Usage: node scripts/fetch-housing.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/housing.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeGetter } from './lib/download.mjs';
import { parseRba, unzipFirst, quarterRange, addQuarters, addMonths } from './lib/money-build.mjs';
import {
  parseBisSpp, chainIndex, nextMonth, nextQuarter, rbaQuarters, toArray, span, trimmed,
  validateLine, validateCountrySeries, ageErrors,
} from './lib/housing-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const outFile = path.resolve(ROOT, opt('--out', 'data/housing.json'));
const get = makeGetter({ rawDir: opt('--raw-dir', null), saveRaw: opt('--save-raw', null) });
const today = new Date().toISOString().slice(0, 10);
const FIRST_QUARTER = '1970-Q1';

const RBA = 'https://www.rba.gov.au/statistics/tables/csv';
export const URLS = {
  bisSpp: 'https://data.bis.org/static/bulk/WS_SPP_csv_flat.zip',
  rbaG1: `${RBA}/g1-data.csv`,
  rbaH4: `${RBA}/h4-data.csv`,
  rbaD1: `${RBA}/d1-data.csv`,
};

const BIS_SOURCE = {
  name: 'BIS, Selected residential property prices (dataset WS_SPP)',
  url: 'https://data.bis.org/topics/RPP',
  documentation: 'https://www.bis.org/statistics/pp_selected_documentation.pdf',
  terms: 'https://data.bis.org/help/legal',
  credit: 'Source: Bank for International Settlements (BIS), Selected residential property prices; national sources.',
};

// Changes in what the Australian series measures, from the BIS documentation (last updated 31 July 2026).
const AU_BREAKS = [
  { quarter: '1986-Q3', label: 'BIS series changes source', detail: 'Before the September quarter 1986 the BIS series uses median dwelling prices in state capitals. From then until June 2003 it covers detached houses in eight capital cities.' },
  { quarter: '2003-Q3', label: 'All dwellings, eight cities', detail: 'From the September quarter 2003 to December 2021 the series covers all dwellings (houses and units) in the eight capital cities (ABS Residential Property Price Index).' },
  { quarter: '2022-Q1', label: 'Whole country', detail: 'From the March quarter 2022 the series covers all dwellings in the whole country, after the ABS index ended in December 2021. The BIS lists CoreLogic, the ABS and the Real Estate Institute of Australia as sources.' },
];

async function buildBis() {
  const text = unzipFirst(await get('bis-spp.zip', URLS.bisSpp, { binary: true })).toString('utf8');
  return parseBisSpp(text);
}

/** The four Australian lines on one quarterly axis. Each is { values, ...metadata }. */
async function buildLines(bis) {
  const g1 = parseRba(await get('rba-g1.csv', URLS.rbaG1));
  const h4 = parseRba(await get('rba-h4.csv', URLS.rbaH4));
  const d1 = parseRba(await get('rba-d1.csv', URLS.rbaD1));
  const expect = (t, id, re, what) => {
    const u = t.meta[id]?.units || '';
    if (!re.test(u)) throw new Error(`RBA ${id}: expected ${what}, got "${u}"`);
  };
  expect(g1, 'GCPIAG', /^Index/, 'an index');
  expect(h4, 'GWPIQP', /^Per cent$/, 'per cent');
  expect(d1, 'DGFABMM', /^Per cent$/, 'per cent');

  // Wages: the Wage Price Index's official quarterly changes, linked into an index (start = 100).
  const wq = rbaQuarters(h4.data.GWPIQP);
  const wFirst = Object.keys(wq).sort()[0];
  const wages = chainIndex(wq, prev(wFirst), nextQuarter);
  // Money: official monthly broad money growth (adjusted for breaks such as July 2019), linked
  // into an index; each quarter takes the value in its last month.
  const mm = d1.data.DGFABMM;
  const mFirst = Object.keys(mm).sort()[0];
  const moneyMonthly = chainIndex(mm, prevMonth(mFirst), nextMonth);
  const money = rbaQuarters(moneyMonthly);

  const house = bis.AU?.N;
  if (!house || !Object.keys(house).length) throw new Error('BIS SPP: no Australian series');
  const maps = { house, cpi: rbaQuarters(g1.data.GCPIAG), wages, money };
  const last = Object.values(maps).map((m) => Object.keys(m).sort().at(-1)).sort().at(-1);
  const quarters = quarterRange(FIRST_QUARTER, last);
  const META = {
    house: {
      name: 'House prices', series: 'BIS WS_SPP Q:AU:N:628', units: 'Index, 2010 = 100 (before inflation)',
      source: BIS_SOURCE.name, sourceUrl: BIS_SOURCE.url,
      coverage: 'All dwellings in the whole country from 2022; all dwellings in the eight capital cities from 2003 to 2021; detached houses in the eight capital cities from 1986 to 2003.',
      method: 'Quarterly as published (the BIS averages any monthly figures).',
    },
    cpi: {
      name: 'Consumer prices', series: 'RBA G1 GCPIAG', units: `${g1.meta.GCPIAG.units} (original)`,
      source: 'ABS Consumer Price Index, All groups, from RBA Table G1', sourceUrl: 'https://www.rba.gov.au/statistics/tables/#prices-inflation',
      coverage: 'Weighted average of the eight capital cities.',
      method: 'Quarterly as published.',
    },
    wages: {
      name: 'Wages', series: 'RBA H4 GWPIQP', units: 'Index, linked from quarterly % changes (seasonally adjusted)',
      source: 'ABS Wage Price Index, quarterly change, from RBA Table H4', sourceUrl: 'https://www.rba.gov.au/statistics/tables/#output-and-labour',
      coverage: `Whole country, all industries; hourly pay rates excluding bonuses. Starts in the ${qName(prev(wFirst))}, when the Wage Price Index begins.`,
      method: `The official quarterly percentage changes (published to one decimal place) are linked into an index, starting at 100 in the ${qName(prev(wFirst))}. Linked this way, the index matches the official yearly changes to within 0.2 percentage points.`,
    },
    money: {
      name: 'Money supply', series: 'RBA D1 DGFABMM', units: 'Index, linked from monthly % changes (seasonally adjusted)',
      source: 'Reserve Bank of Australia, Table D1, broad money, monthly growth', sourceUrl: 'https://www.rba.gov.au/statistics/tables/#money-credit',
      coverage: 'Broad money: cash, bank deposits and similar holdings across Australia.',
      method: 'The raw totals have breaks, including a large one in July 2019 when the RBA changed its data collection. The RBA\'s official monthly growth rates are adjusted for these breaks, so they are linked into an index instead, and each quarter takes the value in its last month.',
    },
  };
  const lines = {};
  for (const [k, m] of Object.entries(maps)) {
    const values = toArray(m, quarters);
    lines[k] = { ...META[k], values, latest: span(quarters, values)?.last ?? null, retrieved: today };
  }
  return { quarters, lines };
}

const prev = (q) => addQuarters(q, -1);
const prevMonth = (k) => addMonths(k, -1);
const QN = { 1: 'March', 2: 'June', 3: 'September', 4: 'December' };
function qName(q) {
  const [y, s] = q.split('-Q');
  return `${QN[Number(s)]} quarter ${y}`;
}

/** G7, G20 and EU members as two-letter codes, from the same IMF groups the World page uses. */
function buildGroups() {
  const imf = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/imf.json'), 'utf8'));
  const iso = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/lib/iso3-to-iso2.json'), 'utf8'));
  const g = (code, label, note) => ({ label, members: imf.entities[code].members.map((c) => iso[c]).filter(Boolean), note });
  return {
    G7: g('MAE', 'G7', 'Neither the BIS nor the OECD publishes a house price figure for the G7 as a group.'),
    G20: g('G20', 'G20', 'Neither the BIS nor the OECD publishes a house price figure for the G20 as a group. The G20 also includes the European Union and the African Union, which are not single countries.'),
    EU: g('EU', 'EU', 'Neither the BIS nor the OECD publishes a house price figure for the European Union. The BIS does publish one for the euro area, but that is a smaller group of 20 or so countries, not the EU.'),
  };
}

async function main() {
  const prevFile = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const problems = [];

  let bis = null;
  try {
    bis = await buildBis();
  } catch (e) {
    problems.push(`BIS house prices: ${e.message}`);
  }

  // ----- Australia: four lines, each kept or replaced separately -----
  let au = null;
  try {
    if (!bis) throw new Error('no BIS data');
    au = await buildLines(bis);
  } catch (e) {
    problems.push(`Australian lines: ${e.message}`);
  }
  let australia;
  if (au) {
    const lines = {};
    for (const [k, line] of Object.entries(au.lines)) {
      const p = prevFile?.australia;
      const errs = validateLine(k, line, au.quarters, p?.lines?.[k], p?.quarters, { today });
      if (!errs.length) lines[k] = line;
      else {
        problems.push(...errs);
        const old = p?.lines?.[k];
        if (old) {
          const map = Object.fromEntries(p.quarters.map((q, i) => [q, old.values[i]]));
          lines[k] = { ...old, values: toArray(map, au.quarters), stale: true, lastAttempt: today, lastError: errs.join('; ') };
        } else lines[k] = { ...line, values: au.quarters.map(() => null), unavailable: true };
      }
    }
    australia = { quarters: au.quarters, lines, breaks: AU_BREAKS };
  } else if (prevFile?.australia) {
    australia = { ...prevFile.australia, stale: true, lastAttempt: today };
  } else {
    console.error('Housing update FAILED: no Australian data and no previous file. Nothing written.');
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }

  // ----- countries (BIS, before and after inflation) -----
  const countries = {};
  const codes = new Set([...Object.keys(bis || {}), ...Object.keys(prevFile?.countries || {})]);
  for (const code of [...codes].sort()) {
    const p = prevFile?.countries?.[code];
    const b = bis?.[code];
    if (!b) {
      if (p) countries[code] = { ...p, stale: true, lastAttempt: today };
      if (bis) problems.push(`${code}: missing from the BIS download; kept the last good figures`);
      continue;
    }
    const from1970 = (m) => Object.fromEntries(Object.entries(m).filter(([q]) => q >= FIRST_QUARTER));
    const c = { name: b.name, nominal: trimmed(from1970(b.N)), real: trimmed(from1970(b.R)) };
    const lastQ = [c.nominal, c.real].filter(Boolean).map((s) => addQuarters(s.first, s.values.length - 1)).sort()[0];
    c.latest = lastQ;
    const errs = [...validateCountrySeries(code, c, p, { today }), ...(code === 'AU' ? ageErrors('AU', lastQ, today) : [])];
    if (errs.length) {
      problems.push(...errs);
      countries[code] = p ? { ...p, stale: true, lastAttempt: today, lastError: errs.join('; ') } : undefined;
      if (!p) delete countries[code];
    } else countries[code] = c;
  }
  if (!countries.AU) {
    console.error('Housing update FAILED: no Australian house price series. Nothing written.');
    process.exit(1);
  }

  const next = {
    schemaVersion: 1,
    generatedAt: today,
    note: 'Quarterly indexes. Rebase to any start quarter: value / value in the start quarter x 100. BIS indexes are 2010 = 100 as published.',
    australia,
    countries,
    groups: buildGroups(),
    dwellings: prevFile?.dwellings ?? {
      status: 'unavailable',
      reason: 'The ABS figures are based on CoreLogic sales data, and the terms for republishing them have not yet been confirmed.',
    },
    sources: { bis: BIS_SOURCE },
  };

  if (prevFile) {
    const strip = (d) => JSON.stringify(d, (k, v) => (['generatedAt', 'retrieved', 'lastAttempt'].includes(k) ? undefined : v));
    if (strip(prevFile) === strip(next)) {
      console.log('Housing data unchanged.');
      if (problems.length) fail(problems);
      return;
    }
  }
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(next) + '\n');
  fs.renameSync(outFile + '.tmp', outFile);
  const L = australia.lines;
  console.log(`Wrote ${path.relative(ROOT, outFile)}: Australia ${Object.entries(L).map(([k, l]) => `${k} to ${l.latest}${l.stale ? ' (stale)' : ''}`).join(', ')}; ${Object.keys(countries).length} economies.`);
  if (problems.length) fail(problems);
}

function fail(problems) {
  console.error(`Housing update had ${problems.length} problem(s). Affected series kept their last good figures.`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}

main().catch((e) => {
  console.error('Housing update FAILED: ' + e.message);
  process.exit(1);
});
