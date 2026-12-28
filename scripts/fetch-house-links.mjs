#!/usr/bin/env node
// Downloads the extra figures for "What moves with house prices?" and builds data/house-links.json:
//   - Australia: cash rate target (RBA F1.1), advertised standard variable home loan rate (RBA F5),
//     cash rate decisions and today's target (RBA A2), consumer prices (ABS CPI from RBA G1)
//   - other economies: central bank policy rates (BIS WS_CBPOL) and consumer prices (BIS WS_LONG_CPI)
// House prices come from data/housing.json and money supply from data/money-prices.json.
//
// Every series is checked on its own. If one fails (download error, value out of range, large
// revision), it keeps its last good figures, marked stale with the date; the others are still
// updated and the script exits with code 1 so the GitHub Action goes red.
//
// Usage: node scripts/fetch-house-links.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/house-links.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeGetter } from './lib/download.mjs';
import { parseRba, unzipFirst, parseBisCpi, quarterlyAverage, yoyQuarterly } from './lib/money-build.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import {
  parseBisCbpolDaily, breakDates, dailyToQuarterly, monthlyToQuarterly, toSeries, euroSplice, euroFrom, quarterOf,
  parseRbaA2, rateErrors, EURO_JOIN, imfYearly, yearlyErrors,
} from './lib/house-links-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const outFile = path.resolve(ROOT, opt('--out', 'data/house-links.json'));
const get = makeGetter({ rawDir: opt('--raw-dir', null), saveRaw: opt('--save-raw', null) });
const today = new Date().toISOString().slice(0, 10);
const FIRST_QUARTER = '1970-Q1';

const RBA = 'https://www.rba.gov.au/statistics/tables/csv';
export const URLS = {
  rbaA2: `${RBA}/a2-data.csv`,
  rbaF11: `${RBA}/f1.1-data.csv`,
  rbaF5: `${RBA}/f5-data.csv`,
  rbaG1: `${RBA}/g1-data.csv`,
  bisCbpol: 'https://data.bis.org/static/bulk/WS_CBPOL_csv_flat.zip',
  bisCpi: 'https://data.bis.org/static/bulk/WS_LONG_CPI_csv_flat.zip',
  imfDebt: 'https://www.imf.org/external/datamapper/api/v1/d',
  imfExp: 'https://www.imf.org/external/datamapper/api/v1/exp',
};

const SOURCES = {
  rba: { name: 'Reserve Bank of Australia statistical tables A2, F1.1, F5 and G1', url: 'https://www.rba.gov.au/statistics/tables/', terms: 'https://www.rba.gov.au/copyright/', credit: 'Source: RBA (Table F5 uses Canstar data); ABS.' },
  bisCbpol: { name: 'BIS, Central bank policy rates (dataset WS_CBPOL)', url: 'https://data.bis.org/topics/CBPOL', terms: 'https://data.bis.org/help/legal', credit: 'Source: Bank for International Settlements (BIS), Central bank policy rates; national sources.' },
  bisCpi: { name: 'BIS, Consumer prices (dataset WS_LONG_CPI)', url: 'https://data.bis.org/topics/CPI', terms: 'https://data.bis.org/help/legal', credit: 'Sources: National sources; BIS long consumer prices database, www.bis.org/statistics/cp.htm.' },
  imf: { name: 'IMF, Public Finances in Modern History Database (indicators d and exp)', url: 'https://www.imf.org/external/datamapper/datasets/FPP', terms: 'https://www.imf.org/en/About/copyright-and-terms', credit: 'Source: International Monetary Fund, Public Finances in Modern History Database.' },
  ecb: { name: 'European Central Bank, Joining the euro area', url: 'https://www.ecb.europa.eu/euro/intro/html/index.en.html' },
};

const from1970 = (m) => Object.fromEntries(Object.entries(m).filter(([q]) => q >= FIRST_QUARTER));
const lastOf = (s) => {
  if (!s.first) return null;
  const [y, q] = s.first.split('-Q').map(Number);
  const t = y * 4 + q - 1 + s.values.length - 1;
  return `${Math.floor(t / 4)}-Q${(t % 4) + 1}`;
};

async function buildAustralia() {
  const f11 = parseRba(await get('rba-f1.1.csv', URLS.rbaF11));
  const f5 = parseRba(await get('rba-f5.csv', URLS.rbaF5));
  const a2text = await get('rba-a2.csv', URLS.rbaA2);
  const a2 = parseRbaA2(a2text);
  const pub = /Publication date,(\d{2}-[A-Za-z]{3}-\d{4})/.exec(a2text)?.[1] ?? null;
  const g1 = parseRba(await get('rba-g1.csv', URLS.rbaG1));
  for (const [t, id, unit] of [[f11, 'FIRMMCRT', /^Per cent/], [f5, 'FILRHLBVS', /^Per cent/], [g1, 'GCPIAG', /^Index/]]) {
    if (!t.meta[id]) throw new Error(`RBA: series ${id} not found`);
    if (!unit.test(t.meta[id].units || '')) throw new Error(`RBA ${id}: unexpected units "${t.meta[id].units}"`);
  }
  if (!/Cash Rate Target/i.test(f11.meta.FIRMMCRT.title)) throw new Error(`RBA F1.1 FIRMMCRT is "${f11.meta.FIRMMCRT.title}"`);
  if (!/Housing loans; Banks; Variable; Standard; Owner-occupier/.test(f5.meta.FILRHLBVS.title)) throw new Error(`RBA F5 FILRHLBVS is "${f5.meta.FILRHLBVS.title}"`);
  const last = a2.at(-1);
  return {
    cash: {
      name: 'Cash rate target', series: 'RBA F1.1 FIRMMCRT', units: 'Per cent',
      method: 'Average of the three monthly averages in each quarter. The Reserve Bank has set a cash rate target since August 1990, so the series starts in the first full quarter after that.',
      ...toSeries(monthlyToQuarterly(f11.data.FIRMMCRT)),
    },
    homeLoan: {
      name: 'Advertised standard variable home loan rate (banks, owner-occupiers)', series: 'RBA F5 FILRHLBVS', units: 'Per cent per year',
      method: 'Average of the three monthly figures in each quarter. This is the rate banks advertise; many borrowers pay less. It is never joined to RBA Table F6 (rates actually paid), which starts only in 2019.',
      ...toSeries(from1970(monthlyToQuarterly(f5.data.FILRHLBVS))),
    },
    decisions: a2.filter((d) => d.date >= '1990-01-01'),
    today: { rate: last.rate, since: last.date, published: pub },
    cpi: { name: 'Consumer price index', series: 'RBA G1 GCPIAG (ABS)', ...toSeries(from1970(yoyQuarterly(rbaQuarters(g1.data.GCPIAG)))) },
  };
}

async function buildBisRates(codes) {
  const buf = unzipFirst(await get('bis-cbpol.zip', URLS.bisCbpol, { binary: true }));
  const areas = [...new Set([...codes, 'XM'])];
  const bis = parseBisCbpolDaily(buf, areas);
  if (!bis.XM) throw new Error('BIS policy rates: no euro area series');
  const quarterly = {};
  const meta = {};
  for (const [a, d] of Object.entries(bis)) {
    quarterly[a] = from1970(dailyToQuarterly(d.obs));
    meta[a] = { compilation: d.compilation, breaks: breakDates(d.compilation, a).map(quarterOf), lastDay: d.obs.at(-1)[0] };
  }
  const out = {};
  const missing = {};
  for (const code of codes) {
    if (code === 'AU') continue;
    const join = euroFrom(code);
    if (join || code === 'XM') {
      const own = code === 'XM' ? null : quarterly[code];
      const map = code === 'XM' ? quarterly.XM : euroSplice(code, own, quarterly.XM);
      const breaks = [...(meta.XM.breaks)];
      if (own && Object.keys(own).some((q) => q < join)) breaks.push(join, ...meta[code].breaks);
      const series = toSeries(map);
      if (!series.first || series.values.filter((v) => v != null).length < 8) {
        missing[code] = `It joined the euro in ${EURO_JOIN[code]}, and the BIS publishes no policy rate for it before then.`;
        continue;
      }
      out[code] = {
        ...series, breaks: [...new Set(breaks)].filter((q) => q > series.first).sort(),
        euroFrom: join ?? null, series: code === 'XM' ? 'BIS WS_CBPOL D.XM' : own ? `BIS WS_CBPOL D.${code} to ${EURO_JOIN[code] - 1}, then D.XM` : 'BIS WS_CBPOL D.XM',
        note: code === 'XM' ? meta.XM.compilation : `From ${EURO_JOIN[code]}: the European Central Bank's rate, shared by every euro member.${own ? ` Before then: ${meta[code].compilation}` : ''}`,
      };
      continue;
    }
    if (!quarterly[code] || !Object.keys(quarterly[code]).length) {
      missing[code] = 'The BIS publishes no central bank policy rate for it.';
      continue;
    }
    const series = toSeries(quarterly[code]);
    out[code] = { ...series, breaks: meta[code].breaks.filter((q) => q > series.first), series: `BIS WS_CBPOL D.${code}`, note: meta[code].compilation };
    if (lastOf(series) < '2025-Q1') out[code].ended = `The BIS series stops in ${meta[code].lastDay.slice(0, 7)}.`;
  }
  return { rates: out, missing };
}

async function buildBisCpi(codes) {
  const text = unzipFirst(await get('bis-cpi.zip', URLS.bisCpi, { binary: true })).toString('utf8');
  if (!/WS_LONG_CPI/.test(text.slice(0, 2000))) throw new Error('BIS CPI: not the consumer prices dataset');
  const monthly = parseBisCpi(text, codes.filter((c) => c !== 'AU'));
  const out = {};
  const missing = {};
  for (const code of codes) {
    if (code === 'AU') continue;
    const m = monthly[code];
    if (!m || Object.keys(m).length < 120) { missing[code] = 'The BIS publishes too little monthly consumer price data for it.'; continue; }
    out[code] = { series: `BIS WS_LONG_CPI M.${code}.628`, ...toSeries(from1970(yoyQuarterly(quarterlyAverage(m)))) };
  }
  return { inflation: out, missing };
}

async function buildImf(codes) {
  const iso = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/lib/iso3-to-iso2.json'), 'utf8'));
  const out = { debt: {}, spending: {}, missing: { debt: {}, spending: {} }, release: null };
  for (const [key, ind, url] of [['debt', 'd', URLS.imfDebt], ['spending', 'exp', URLS.imfExp]]) {
    const body = JSON.parse(await get(`imf-${ind}.json`, url));
    const vals = body?.values?.[ind];
    if (!vals?.AUS) throw new Error(`IMF ${ind}: no figures for Australia`);
    out[key] = imfYearly(vals, iso, codes);
    for (const c of codes) {
      if (out[key][c]) continue;
      out.missing[key][c] = c === 'XM' ? 'The IMF publishes no figure for the euro area as a whole; each member has its own.' : `The IMF Public Finances in Modern History database has no ${key === 'debt' ? 'government debt' : 'government spending'} figures for it.`;
    }
  }
  return out;
}

/** Keep the new series if it passes the checks, otherwise the last good one (marked stale). */
function choose(key, fresh, prev, check, problems) {
  if (!fresh) {
    if (prev) return { ...prev, stale: true, lastAttempt: today };
    return null;
  }
  const errs = check(key, fresh, prev);
  if (!errs.length) return fresh;
  problems.push(...errs);
  return prev ? { ...prev, stale: true, lastAttempt: today, lastError: errs.slice(0, 3).join('; ') } : null;
}

function inflationErrors(key, s, prev) {
  const errs = [];
  if (!s.first || s.values.filter((v) => v != null).length < 40) errs.push(`${key}: fewer than 40 quarters`);
  const recent = s.values.slice(-12);
  for (const v of recent) if (v != null && (v < -20 || v > 150)) errs.push(`${key}: recent value ${v} is outside -20..150`);
  if (prev?.first === s.first) {
    prev.values.forEach((pv, i) => {
      const v = s.values[i];
      if (i < prev.values.length - 8 && pv != null && v != null && Math.abs(v - pv) > 1) errs.push(`${key} quarter ${i} revised from ${pv} to ${v}`);
    });
  }
  return errs;
}

async function main() {
  const prevFile = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const housing = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/housing.json'), 'utf8'));
  const codes = Object.keys(housing.countries).sort();
  const problems = [];

  let au = null;
  try { au = await buildAustralia(); } catch (e) { problems.push(`Australia (RBA): ${e.message}`); }
  let bisRates = null;
  try { bisRates = await buildBisRates(codes); } catch (e) { problems.push(`BIS policy rates: ${e.message}`); }
  let bisCpi = null;
  try { bisCpi = await buildBisCpi(codes); } catch (e) { problems.push(`BIS consumer prices: ${e.message}`); }
  let imf = null;
  try { imf = await buildImf(codes); } catch (e) { problems.push(`IMF debt and spending: ${e.message}`); }

  const P = prevFile?.australia;
  const australia = {
    cash: choose('AU cash rate', au?.cash, P?.cash, rateErrors, problems),
    homeLoan: choose('AU home loan rate', au?.homeLoan, P?.homeLoan, rateErrors, problems),
    decisions: au?.decisions ?? P?.decisions,
    today: au?.today ?? (P?.today ? { ...P.today, stale: true } : null),
    cpi: choose('AU inflation', au?.cpi, P?.cpi, inflationErrors, problems),
  };
  if (!australia.cash || !australia.decisions) {
    console.error('House links update FAILED: no Australian cash rate and no previous file. Nothing written.');
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }

  const rates = {};
  const inflation = {};
  for (const code of codes) {
    if (code === 'AU') continue;
    const r = choose(`${code} policy rate`, bisRates?.rates[code], prevFile?.rates?.[code], rateErrors, problems);
    if (r) rates[code] = r;
    const i = choose(`${code} inflation`, bisCpi?.inflation[code], prevFile?.inflation?.[code], inflationErrors, problems);
    if (i) inflation[code] = i;
  }
  const debt = {};
  const spending = {};
  for (const code of codes) {
    const d = choose(`${code} government debt`, imf?.debt[code], prevFile?.debt?.[code], yearlyErrors, problems);
    if (d) debt[code] = d;
    const e = choose(`${code} government spending`, imf?.spending[code], prevFile?.spending?.[code], yearlyErrors, problems);
    if (e) spending[code] = e;
  }

  const next = {
    schemaVersion: 1,
    generatedAt: today,
    note: 'Quarterly series: { first, values } with one value per quarter from "first" (null = gap). Rates are quarterly averages in per cent. Inflation is the 12-month change in the quarterly average consumer price index, in per cent.',
    yearlyNote: 'Yearly series (debt, spending): { first: year, values } as % of GDP, all levels of government where the IMF has them, actual figures only.',
    australia,
    rates,
    inflation,
    debt,
    spending,
    missing: {
      rates: bisRates?.missing ?? prevFile?.missing?.rates ?? {},
      inflation: bisCpi?.missing ?? prevFile?.missing?.inflation ?? {},
      debt: imf?.missing.debt ?? prevFile?.missing?.debt ?? {},
      spending: imf?.missing.spending ?? prevFile?.missing?.spending ?? {},
    },
    euroJoin: EURO_JOIN,
    sources: SOURCES,
  };

  if (prevFile) {
    const strip = (d) => JSON.stringify(d, (k, v) => (['generatedAt', 'lastAttempt'].includes(k) ? undefined : v));
    if (strip(prevFile) === strip(next)) {
      console.log('House links data unchanged.');
      if (problems.length) fail(problems);
      return;
    }
  }
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(next) + '\n');
  fs.renameSync(outFile + '.tmp', outFile);
  console.log(`Wrote ${path.relative(ROOT, outFile)}: cash rate to ${lastOf(australia.cash)} (today ${australia.today?.rate}% since ${australia.today?.since}); ${Object.keys(rates).length} policy rates; ${Object.keys(inflation).length} inflation series; IMF debt ${Object.keys(debt).length}, spending ${Object.keys(spending).length}.`);
  if (problems.length) fail(problems);
}

function fail(problems) {
  console.error(`House links update had ${problems.length} problem(s). Affected series kept their last good figures.`);
  for (const p of problems.slice(0, 40)) console.error('  - ' + p);
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
