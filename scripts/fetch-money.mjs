#!/usr/bin/env node
// Downloads official money supply figures, builds data/money.json and validates it.
//
// Each country is built separately. If one source fails or fails validation, that
// country keeps its last good figures (marked stale, with the date), the others are
// still updated, and the script exits with code 1 so the GitHub Action goes red.
// If nothing usable is left, nothing is written.
//
// Usage: node scripts/fetch-money.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/money.json]
//   --raw-dir   read previously saved downloads instead of the network
//   --save-raw  save each download into DIR (for tests and debugging)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  FIRST_MONTH, COMPARE_MONTHS, addMonths, monthRange, growthFromLevels, annualGdp,
  parseRba, parseFedDdp, parseEcb, parseBoe, parseBoj, parseValet, parseBea, parseOns, parseEurostat, parseEsri,
  validateCountry, validateAustralia,
} from './lib/money-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const rawDir = opt('--raw-dir', null);
const saveRaw = opt('--save-raw', null);
const outFile = path.resolve(ROOT, opt('--out', 'data/money.json'));
const today = new Date().toISOString().slice(0, 10);
const UA = 'aus-debt-clock-data-bot (+https://github.com/mandrews76a/aus-debt-clock)';

// ---------- sources ----------
const RBA = 'https://www.rba.gov.au/statistics/tables/csv';
const FED_H6 = 'https://www.federalreserve.gov/datadownload/Output.aspx?rel=H6&series=798e2796917702a5f8423426ba7e6b42&lastobs=&from=&to=&filetype=csv&label=include&layout=seriescolumn';
const ECB = 'https://data-api.ecb.europa.eu/service/data/BSI';
const BOE = (codes) => `https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Jan/1998&Dateto=now&SeriesCodes=${codes}&CSVF=TN&UsingCodes=Y`;
const BOJ = (codes) => `https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db=MD02&code=${codes}&startDate=199801`;
const VALET = (id) => `https://www.bankofcanada.ca/valet/observations/${id}/json?start_date=1998-01-01`;
const ESRI = 'https://www.esri.cao.go.jp';

export const URLS = {
  rbaD3: `${RBA}/d3-data.csv`,
  rbaD1: `${RBA}/d1-data.csv`,
  rbaH1: `${RBA}/h1-data.csv`,
  rbaF11: `${RBA}/f11.1-data.csv`,
  fedH6: FED_H6,
  bea: 'https://apps.bea.gov/national/Release/TXT/NipaDataQ.txt',
  ecbM3: `${ECB}/M.U2.Y.V.M30.X.1.U2.2300.Z01.E?format=csvdata&startPeriod=1998-01`,
  ecbM3g: `${ECB}/M.U2.Y.V.M30.X.I.U2.2300.Z01.A?format=csvdata&startPeriod=1998-01`,
  eurostat: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/namq_10_gdp?geo=EA21&unit=CP_MEUR&s_adj=SCA&na_item=B1GQ&sinceTimePeriod=2023-Q1&format=JSON&lang=EN',
  boe: BOE('RPMB53Q,RPMB56Q'),
  ons: 'https://www.ons.gov.uk/generator?format=csv&uri=/economy/grossdomesticproductgdp/timeseries/ybha/qna',
  boj: BOJ('MAM1XAM3M3MO,MAM1YAM3M3MO'),
  esriIndex: `${ESRI}/en/sna/data/sokuhou/files/toukei_top.html`,
  valet: VALET('V41552801'),
};

async function get(name, url, { binary = false } = {}) {
  const file = (dir) => path.join(dir, name);
  if (rawDir) {
    const b = fs.readFileSync(file(rawDir));
    return binary ? b : b.toString('utf8');
  }
  const done = (buf) => {
    if (saveRaw) {
      fs.mkdirSync(saveRaw, { recursive: true });
      fs.writeFileSync(file(saveRaw), buf);
    }
    return binary ? buf : buf.toString('utf8');
  };
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return done(Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      lastErr = e;
      if (/^HTTP 4/.test(e.message)) break; // a refusal will not change on retry
      // Some servers drop Node's connections on some networks; curl is a reliable second try.
      try {
        return done(execFileSync('curl', ['-sSfL', '-m', '120', '-A', UA, url], { maxBuffer: 200 * 1024 * 1024 }));
      } catch (e2) {
        lastErr = new Error(`${e.message}; curl: ${String(e2.stderr || e2.message).trim()}`);
      }
      if (attempt < 3) await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw new Error(`${name}: ${lastErr.message}`);
}
const getJson = async (name, url) => JSON.parse(await get(name, url));

// ---------- builders ----------
function lastKey(map) {
  return Object.keys(map).sort().at(-1);
}

/** Common shape for every country in the comparison. levels: {month: millions}. */
function countryEntry(base, { levels, growthOfficial, gdp }) {
  const latest = lastKey(levels);
  const months = monthRange(addMonths(latest, -(COMPARE_MONTHS - 1)), latest);
  const calc = growthFromLevels(levels, months);
  // Official rates are published to one decimal place; the ECB's API gives more digits.
  const growth = growthOfficial ? months.map((k) => (growthOfficial[k] == null ? null : Math.round(growthOfficial[k] * 10) / 10)) : calc;
  return {
    ...base,
    status: 'ok',
    months,
    level: months.map((k) => (levels[k] == null ? null : Math.round(levels[k]))),
    growth,
    gdp,
    retrieved: today,
  };
}

const scale = (map, f) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v * f]));

async function buildAustralia() {
  const d3 = parseRba(await get('rba-d3.csv', URLS.rbaD3));
  const d1 = parseRba(await get('rba-d1.csv', URLS.rbaD1));
  const h1 = parseRba(await get('rba-h1.csv', URLS.rbaH1));
  const units = (t, id) => {
    if (t.meta[id]?.units !== '$ billion') throw new Error(`RBA ${id}: expected "$ billion", got "${t.meta[id]?.units}"`);
    return scale(t.data[id], 1000); // $ billion -> $ million
  };
  const MEASURES = {
    currency: { name: 'Currency', level: 'DMACS', seasonal: 'Seasonally adjusted' },
    base: { name: 'Money base', level: 'DMAMMB', seasonal: 'Original (not seasonally adjusted)' },
    m1: { name: 'M1', level: 'DMAM1S', seasonal: 'Seasonally adjusted' },
    m3: { name: 'M3', level: 'DMAM3S', growth: 'DGFAM312', seasonal: 'Seasonally adjusted' },
    broad: { name: 'Broad money', level: 'DMABMS', growth: 'DGFABM12', seasonal: 'Seasonally adjusted' },
  };
  const latest = lastKey(d3.data.DMABMS);
  const months = monthRange(FIRST_MONTH, latest);
  const series = {};
  for (const [k, m] of Object.entries(MEASURES)) {
    const levels = units(d3, m.level);
    const official = m.growth ? d1.data[m.growth] : null;
    if (m.growth && d1.meta[m.growth]?.units !== 'Per cent') throw new Error(`RBA ${m.growth}: expected per cent`);
    series[k] = {
      name: m.name,
      levelSeries: m.level,
      growthSeries: m.growth || null,
      growthMethod: official ? 'official' : 'calculated',
      seasonal: m.seasonal,
      level: months.map((mk) => (levels[mk] == null ? null : Math.round(levels[mk]))),
      growth: official ? months.map((mk) => official[mk] ?? null) : growthFromLevels(levels, months),
    };
  }
  const gdpQ = {};
  for (const [k, v] of Object.entries(h1.data.GGDPECCPGDP || {})) {
    const [y, m] = k.split('-').map(Number);
    if (m % 3 === 0) gdpQ[`${y}-Q${m / 3}`] = v;
  }
  if (h1.meta.GGDPECCPGDP?.units !== '$ million') throw new Error('RBA H1 nominal GDP: expected $ million');
  const gdp = annualGdp(gdpQ, { annualised: false });
  return {
    months,
    published: d3.meta.DMABMS.published,
    series,
    gdp: gdp && { ...gdp, currency: 'AUD', unit: 'million', source: 'RBA Table H1 (ABS national accounts)', series: 'GGDPECCPGDP', sourceUrl: 'https://www.rba.gov.au/statistics/tables/#output-and-labour' },
    source: 'Reserve Bank of Australia, Table D3 Monetary Aggregates (levels) and Table D1 (official growth rates)',
    sourceUrl: 'https://www.rba.gov.au/statistics/tables/#money-credit',
    unitNote: 'RBA publishes $ billion; stored here in $ million.',
    attribution: `Source: RBA ${today.slice(0, 4)}`,
    retrieved: today,
  };
}

function australiaCountry(au) {
  const levels = {};
  const official = {};
  au.months.forEach((k, i) => {
    levels[k] = au.series.broad.level[i];
    official[k] = au.series.broad.growth[i];
  });
  return countryEntry(
    {
      name: 'Australia', localName: 'Broad money', explainer: 'au-broad', currency: 'AUD',
      growthMethod: 'official', seasonal: 'Seasonally adjusted',
      source: 'Reserve Bank of Australia, Tables D3 and D1', sourceUrl: au.sourceUrl,
      series: { level: 'DMABMS', growth: 'DGFABM12' },
      unitNote: au.unitNote, attribution: au.attribution,
    },
    { levels, growthOfficial: official, gdp: au.gdp },
  );
}

async function buildUS() {
  const h6 = parseFedDdp(await get('fed-h6.csv', URLS.fedH6), 'H6/H6_M2/M2.M');
  if (h6.multiplier !== 1e9) throw new Error(`Fed M2: expected multiplier 1e9, got ${h6.multiplier}`);
  const levels = scale(h6.data, 1000); // billions -> millions
  const bea = parseBea(await get('bea-nipa-q.txt', URLS.bea), 'A191RC'); // $ million, seasonally adjusted annual rate
  const gdp = annualGdp(bea, { annualised: true });
  return countryEntry(
    {
      name: 'United States', localName: 'M2', explainer: 'us-m2', currency: 'USD',
      growthMethod: 'calculated', seasonal: 'Seasonally adjusted',
      source: 'Federal Reserve Board, H.6 Money Stock Measures (same data as FRED series M2SL)',
      sourceUrl: 'https://www.federalreserve.gov/releases/h6/',
      series: { level: 'H6/H6_M2/M2.M' },
      unitNote: 'The Fed publishes $ billion; stored here in $ million.',
      attribution: 'Source: Board of Governors of the Federal Reserve System (US), H.6',
    },
    { levels, gdp: gdp && { ...gdp, currency: 'USD', unit: 'million', source: 'US Bureau of Economic Analysis, NIPA (seasonally adjusted annual rate)', series: 'A191RC', sourceUrl: 'https://apps.bea.gov/national/Release/TXT/NipaDataQ.txt' } },
  );
}

async function buildEA() {
  const stock = parseEcb(await get('ecb-m3.csv', URLS.ecbM3));
  const g = parseEcb(await get('ecb-m3g.csv', URLS.ecbM3g));
  if (stock.unitMult !== 6) throw new Error(`ECB M3: expected UNIT_MULT 6 (millions), got ${stock.unitMult}`);
  const es = parseEurostat(await getJson('eurostat-gdp.json', URLS.eurostat)); // EUR million, quarterly, not annualised
  const gdp = annualGdp(es, { annualised: false });
  return countryEntry(
    {
      name: 'Euro area', localName: 'M3', explainer: 'ea-m3', currency: 'EUR',
      growthMethod: 'official', seasonal: 'Seasonally and working-day adjusted',
      growthNote: "The ECB's growth rate allows for reclassifications and other changes that are not transactions, so it can differ from a simple calculation on the totals.",
      source: 'European Central Bank, Data Portal (BSI dataset)',
      sourceUrl: 'https://data.ecb.europa.eu/data/datasets/BSI',
      series: { level: 'BSI.M.U2.Y.V.M30.X.1.U2.2300.Z01.E', growth: 'BSI.M.U2.Y.V.M30.X.I.U2.2300.Z01.A' },
      unitNote: 'The ECB publishes EUR millions.',
      attribution: 'Source: ECB statistics',
    },
    { levels: stock.data, growthOfficial: g.data, gdp: gdp && { ...gdp, currency: 'EUR', unit: 'million', source: 'Eurostat namq_10_gdp, euro area 21 countries (EA21)', series: 'namq_10_gdp EA21 CP_MEUR SCA B1GQ', sourceUrl: 'https://ec.europa.eu/eurostat/databrowser/view/namq_10_gdp/default/table' } },
  );
}

async function buildGB() {
  const boe = parseBoe(await get('boe-m4ex.csv', URLS.boe));
  const gdp = annualGdp(parseOns(await get('ons-ybha.csv', URLS.ons)), { annualised: false }); // £ million per quarter
  return countryEntry(
    {
      name: 'United Kingdom', localName: 'M4ex', explainer: 'gb-m4ex', currency: 'GBP',
      growthMethod: 'official', seasonal: 'Seasonally adjusted',
      source: 'Bank of England, Bankstats Table A2.2.3 (M4 excluding intermediate OFCs)',
      sourceUrl: 'https://www.bankofengland.co.uk/statistics/tables',
      series: { level: 'RPMB53Q', growth: 'RPMB56Q' },
      unitNote: 'The Bank of England publishes £ millions.',
      attribution: 'Contains Bank of England data, Open Government Licence v3.0',
    },
    { levels: boe.RPMB53Q, growthOfficial: boe.RPMB56Q, gdp: gdp && { ...gdp, currency: 'GBP', unit: 'million', source: 'Office for National Statistics, GDP at current prices, seasonally adjusted', series: 'YBHA', sourceUrl: 'https://www.ons.gov.uk/economy/grossdomesticproductgdp/timeseries/ybha/qna' } },
  );
}

async function esriLatestCsv() {
  const top = await get('esri-top.html', URLS.esriIndex);
  const year = top.match(/\/en\/sna\/data\/sokuhou\/files\/(\d{4})\/toukei_\d{4}\.html/)?.[0];
  if (!year) throw new Error('ESRI: no yearly index found');
  const yp = await get('esri-year.html', ESRI + year);
  const menu = yp.match(/\/en\/sna\/data\/sokuhou\/files\/\d{4}\/qe\d+(?:_\d)?\/gdemenuea\.html/)?.[0];
  if (!menu) throw new Error('ESRI: no release menu found');
  const mp = await get('esri-menu.html', ESRI + menu);
  const csv = mp.match(/\/jp\/sna\/data\/data_list\/sokuhou\/files\/\d{4}\/qe\d+(?:_\d)?\/tables\/gaku-mk\d+\.csv/)?.[0];
  if (!csv) throw new Error('ESRI: no nominal seasonally adjusted CSV link found');
  const buf = await get('esri-gaku-mk.csv', ESRI + csv, { binary: true });
  const text = new TextDecoder('shift_jis').decode(buf);
  if (!/Nominal, Seasonally Adjusted/.test(text) || !/年率/.test(text)) throw new Error('ESRI: CSV is not nominal seasonally adjusted at annual rate');
  return { quarters: parseEsri(text), url: ESRI + csv };
}

async function buildJP() {
  const boj = parseBoj(await getJson('boj.json', URLS.boj));
  const lvl = boj.MAM1XAM3M3MO;
  if (lvl?.unit !== '100 million yen') throw new Error(`BoJ M3: expected "100 million yen", got "${lvl?.unit}"`);
  const levels = scale(lvl.data, 100); // 100 million yen -> million yen
  const esri = await esriLatestCsv(); // billion yen, seasonally adjusted annual rate
  const g = annualGdp(esri.quarters, { annualised: true });
  return countryEntry(
    {
      name: 'Japan', localName: 'M3', explainer: 'jp-m3', currency: 'JPY',
      growthMethod: 'official', seasonal: 'Seasonally adjusted (level); growth rate is not seasonally adjusted',
      growthNote: 'Japan reports average amounts during the month, not month-end amounts.',
      source: 'Bank of Japan, Money Stock statistics (Time-Series Data Search API)',
      sourceUrl: 'https://www.boj.or.jp/en/statistics/money/ms/index.htm',
      series: { level: 'MAM1XAM3M3MO', growth: 'MAM1YAM3M3MO' },
      unitNote: 'The Bank of Japan publishes 100 million yen; stored here in million yen.',
      attribution: 'Source: Bank of Japan',
    },
    { levels, growthOfficial: boj.MAM1YAM3M3MO.data, gdp: g && { ...g, value: g.value * 1000, currency: 'JPY', unit: 'million', source: 'Cabinet Office, Japan (ESRI), quarterly GDP, nominal, seasonally adjusted annual rate', series: 'gaku-mk (GDP, expenditure approach)', sourceUrl: esri.url } },
  );
}

async function buildCA() {
  const v = parseValet(await getJson('valet.json', URLS.valet), 'V41552801'); // $ million
  return countryEntry(
    {
      name: 'Canada', localName: 'M2++ (gross)', explainer: 'ca-m2pp', currency: 'CAD',
      growthMethod: 'calculated', seasonal: 'Seasonally adjusted',
      source: 'Bank of Canada, Valet API (Selected monetary aggregates, formerly E1)',
      sourceUrl: 'https://www.bankofcanada.ca/rates/banking-and-financial-statistics/selected-monetary-aggregates-and-their-components-formerly-e1/',
      series: { level: 'V41552801' },
      unitNote: 'The Bank of Canada publishes $ millions (month-end).',
      attribution: 'Source: Bank of Canada',
      gdpUnavailable: 'Statistics Canada blocks automated downloads, so the % of GDP figure cannot be checked.',
    },
    { levels: v.data, gdp: null },
  );
}

const UNAVAILABLE = {
  CN: {
    name: 'China', localName: 'M2', explainer: 'cn-m2', currency: 'CNY', status: 'unavailable',
    reason: "The People's Bank of China's English-language Money Supply table stops at October 2025 and has no stable download link, so no current figure can be confirmed.",
    sourceUrl: 'http://www.pbc.gov.cn/en/3688247/3688975/index.html',
  },
  NZ: {
    name: 'New Zealand', localName: 'Broad money', explainer: 'nz-broad', currency: 'NZD', status: 'unavailable',
    reason: "The Reserve Bank of New Zealand's website blocks automated downloads, so its figures cannot be checked.",
    sourceUrl: 'https://www.rbnz.govt.nz/statistics',
  },
};

// Groups: no combined total, because definitions differ. Euro members are shown once, as the euro area.
const EURO = 'AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES'.split(' ');
export const GROUPS = {
  G7: { name: 'G7', members: ['US', 'JP', 'GB', 'CA', 'FR', 'DE', 'IT'] },
  G20: { name: 'G20', members: ['AR', 'AU', 'BR', 'CA', 'CN', 'FR', 'DE', 'IN', 'ID', 'IT', 'JP', 'KR', 'MX', 'RU', 'SA', 'ZA', 'TR', 'GB', 'US', 'EU'] },
  EU: { name: 'European Union', members: [...EURO, 'CZ', 'DK', 'HU', 'PL', 'RO', 'SE'] },
};

async function buildFx(countries) {
  const f = parseRba(await get('rba-f11.csv', URLS.rbaF11));
  const IDS = { USD: 'FXRUSD', EUR: 'FXREUR', GBP: 'FXRUKPS', JPY: 'FXRJY', CAD: 'FXRCD', CNY: 'FXRCR', NZD: 'FXRNZD' };
  const months = [...new Set(Object.values(countries).flatMap((c) => c.months || []))].sort();
  const rates = {};
  for (const k of months) {
    rates[k] = {};
    for (const [cur, id] of Object.entries(IDS)) rates[k][cur] = f.data[id]?.[k] ?? null; // last trading day of the month
  }
  return {
    source: 'Reserve Bank of Australia, Table F11.1 Exchange Rates (4 pm Eastern Australian time, last trading day of each month)',
    sourceUrl: 'https://www.rba.gov.au/statistics/tables/#exchange-rates',
    series: IDS,
    note: 'Units of foreign currency per A$1.',
    retrieved: today,
    rates,
  };
}

// ---------- main ----------
async function main() {
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const problems = [];
  const keepPrev = (code, err) => {
    problems.push(`${code}: ${err}`);
    const p = prev?.countries?.[code];
    if (p?.status === 'ok') return { ...p, stale: true, lastAttempt: today, lastError: String(err) };
    return { status: 'unavailable', reason: `Download failed (${err})`, name: code };
  };

  let australia;
  try {
    australia = await buildAustralia();
    const errs = validateAustralia(australia, prev?.australia);
    if (errs.length) throw new Error(errs.join('; '));
  } catch (e) {
    problems.push(`AU detail: ${e.message}`);
    australia = prev?.australia ? { ...prev.australia, stale: true, lastAttempt: today, lastError: e.message } : null;
  }
  if (!australia) {
    console.error('Money supply update FAILED: no Australian data and no previous file. Nothing written.');
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }

  const builders = { US: buildUS, EA: buildEA, GB: buildGB, JP: buildJP, CA: buildCA };
  const countries = {};
  countries.AU = australia.stale ? prev.countries.AU : australiaCountry(australia);
  for (const [code, fn] of Object.entries(builders)) {
    try {
      const c = await fn();
      const errs = validateCountry(code, c, prev?.countries?.[code], { today });
      if (errs.length) throw new Error(errs.join('; '));
      countries[code] = c;
    } catch (e) {
      countries[code] = keepPrev(code, e.message);
    }
  }
  if (!australia.stale) {
    const errs = validateCountry('AU', countries.AU, prev?.countries?.AU, { today });
    if (errs.length) problems.push(...errs);
  }
  Object.assign(countries, UNAVAILABLE);

  let fx;
  try {
    fx = await buildFx(countries);
  } catch (e) {
    problems.push(`FX: ${e.message}`);
    fx = prev?.fx ? { ...prev.fx, stale: true } : null;
  }

  const next = {
    schemaVersion: 1,
    generatedAt: today,
    note: 'All money amounts are in millions of each country\'s own currency.',
    australia,
    countries,
    groups: GROUPS,
    fx,
    breaks: BREAKS,
  };

  if (prev) {
    const strip = (d) => JSON.stringify(d, (k, v) => (k === 'generatedAt' || k === 'retrieved' || k === 'lastAttempt' ? undefined : v));
    if (strip(prev) === strip(next)) {
      console.log('Money supply data unchanged.');
      if (problems.length) fail(problems, false);
      return;
    }
  }
  const tmp = outFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next) + '\n');
  fs.renameSync(tmp, outFile);
  const summary = Object.entries(countries).map(([k, c]) => `${k} ${c.status === 'ok' ? c.months.at(-1) + (c.stale ? ' (stale)' : '') : 'unavailable'}`).join(', ');
  console.log(`Wrote ${path.relative(ROOT, outFile)}: ${summary}.`);
  if (problems.length) fail(problems, true);
}

function fail(problems, wrote) {
  console.error(`Money supply update had ${problems.length} problem(s).${wrote ? ' Affected countries kept their last good figures.' : ''}`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}

// Series breaks shown on charts and in notes. Checked against each source's own notes.
const BREAKS = [
  { country: 'AU', measures: ['m1'], month: '2002-04', label: 'M1 definition change', detail: 'From July 2019 the RBA redefined M1 to include all transaction deposits and revised the series back to April 2002. Earlier figures use the old, narrower definition, so there is a break at April 2002.', source: 'RBA Table D3 notes' },
  { country: 'AU', measures: ['currency', 'base', 'm1', 'm3', 'broad'], month: '2019-07', label: 'New RBA data collection', detail: 'From July 2019 the RBA compiles these figures from a new data collection, which caused sizeable movements between June and July 2019. The official growth rates for M3 and broad money are adjusted for this; growth calculated from the totals is not.', source: 'RBA Table D3 notes' },
  { country: 'US', measures: ['m1'], month: '2020-05', label: 'US M1 now includes savings accounts', detail: 'From May 2020 the Federal Reserve counts savings deposits in M1, which made M1 jump by about $11 trillion. M2, shown here, already included savings deposits and was not changed.', source: 'Federal Reserve H.6 Technical Q&As (17 Dec 2020)' },
  { country: 'CN', measures: ['m1'], month: '2025-01', label: 'China M1 redefined', detail: "From January 2025 the People's Bank of China's M1 also includes personal demand deposits and money held by non-bank payment institutions.", source: "People's Bank of China, Money Supply table note" },
];

main().catch((e) => {
  console.error('Money supply update FAILED: ' + e.message);
  process.exit(1);
});
