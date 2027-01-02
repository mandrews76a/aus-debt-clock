#!/usr/bin/env node
// Downloads jobs, productivity, growth and bond yield figures and builds data/economy.json:
//   - Australia: ABS figures republished by the Reserve Bank (RBA tables H5, H4, H1)
//   - Australia and other economies: OECD Data API (unemployment, GDP per person employed,
//     GDP per hour worked, real GDP growth, long-term government bond yields)
// Cash rate, central bank rates and consumer prices are in data/house-links.json.
//
// Every series is checked on its own. If one fails (download error, value out of range, large
// revision), it keeps its last good figures, marked stale with the date; the others are still
// updated and the script exits with code 1 so the GitHub Action goes red.
//
// Usage: node scripts/fetch-economy.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/economy.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeGetter } from './lib/download.mjs';
import { parseRba, addQuarters } from './lib/money-build.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { GROUPS } from './lib/imf-build.mjs';
import { monthlyToQuarterly, toSeries, quarterOf } from './lib/house-links-build.mjs';
import {
  parseOecd, byArea, quarterlySeries, yearlySeries, monthlySeries, onceAQuarter, lastQuarter,
  seriesErrors, monthlyErrors, levelErrors, disagreements, OECD_GROUPS,
} from './lib/economy-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const outFile = path.resolve(ROOT, opt('--out', 'data/economy.json'));
const get = makeGetter({ rawDir: opt('--raw-dir', null), saveRaw: opt('--save-raw', null) });
const today = new Date().toISOString().slice(0, 10);

const RBA = 'https://www.rba.gov.au/statistics/tables/csv';
const OECD = 'https://sdmx.oecd.org/public/rest/data';
const oecdUrl = (flow, key, from) => `${OECD}/${flow},/${key}?startPeriod=${from}&format=csvfile`;

// One OECD request per measure. `expect` is checked on every row.
const FLOWS = {
  unemployment: {
    file: 'oecd-unemployment.csv', flow: 'DSD_LFS@DF_IALFS_UNE_M',
    url: oecdUrl('OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M', '..PT_LF_SUB._Z.Y._T.Y_GE15._Z.Q', 1955),
    expect: { FREQ: 'Q', MEASURE: 'UNE_LF_M', UNIT_MEASURE: 'PT_LF_SUB', ADJUSTMENT: 'Y', SEX: '_T', AGE: 'Y_GE15' },
  },
  productivity: {
    file: 'oecd-gdp-per-worker.csv', flow: 'DSD_PDB@DF_PDB_ULC_Q',
    url: oecdUrl('OECD.SDD.TPS,DSD_PDB@DF_PDB_ULC_Q', '.Q.GDPEMP._T.IX.Q._Z.S.', '1955-Q1'),
    expect: { FREQ: 'Q', MEASURE: 'GDPEMP', ACTIVITY: '_T', UNIT_MEASURE: 'IX', PRICE_BASE: 'Q', TRANSFORMATION: '_Z', ADJUSTMENT: 'S' },
  },
  perHour: {
    file: 'oecd-gdp-per-hour.csv', flow: 'DSD_PDB@DF_PDB',
    url: oecdUrl('OECD.SDD.TPS,DSD_PDB@DF_PDB', '.A.GDPHRS._T.USD_PPP_H..N..', 1970),
    expect: { FREQ: 'A', MEASURE: 'GDPHRS', ACTIVITY: '_T', UNIT_MEASURE: 'USD_PPP_H', PRICE_BASE: ['V', 'LR', 'L'], TRANSFORMATION: 'N', CONVERSION_TYPE: 'PPP' },
  },
  gdpGrowth: {
    file: 'oecd-gdp-growth.csv', flow: 'DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD',
    url: oecdUrl('OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD', 'Q.Y..S1.S1.B1GQ._Z._Z._Z.PC.L.GY.T0102', '1955-Q1'),
    expect: { FREQ: 'Q', ADJUSTMENT: 'Y', TRANSACTION: 'B1GQ', UNIT_MEASURE: 'PC', PRICE_BASE: 'L', TRANSFORMATION: 'GY' },
  },
  bond10: {
    file: 'oecd-long-rates.csv', flow: 'DSD_STES@DF_FINMARK',
    url: oecdUrl('OECD.SDD.STES,DSD_STES@DF_FINMARK', '.M.IRLT.PA.....', '1953-01'),
    expect: { FREQ: 'M', MEASURE: 'IRLT', UNIT_MEASURE: 'PA' },
  },
};

// Australia only, each month: people aged 15 to 24.
const YOUTH = {
  file: 'oecd-youth-unemployment.csv', flow: 'DSD_LFS@DF_IALFS_UNE_M',
  url: oecdUrl('OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M', 'AUS..PT_LF_SUB._Z.Y._T.Y15T24._Z.M', 1966),
  expect: { REF_AREA: 'AUS', FREQ: 'M', MEASURE: 'UNE_LF_M', UNIT_MEASURE: 'PT_LF_SUB', ADJUSTMENT: 'Y', SEX: '_T', AGE: 'Y15T24' },
};
// The Reserve Bank's tables and the OECD do not publish Australia's underemployment rate. Fill this in when the ABS site is back.
const UNDEREMPLOYMENT = { status: 'unavailable', reason: 'The Australian Bureau of Statistics publishes this figure, and its website is closed until 4 January 2027.' };

const oecdSource = (name, page) => ({ name: `OECD, ${name}`, url: `https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=${encodeURIComponent(page.flow)}&df[ag]=${page.agency}`, terms: 'https://www.oecd.org/en/about/terms-conditions.html', credit: `Source: OECD, ${name}.` });
const SOURCES = {
  rba: { name: 'Reserve Bank of Australia statistical tables H1, H4 and H5 (ABS figures)', url: 'https://www.rba.gov.au/statistics/tables/#output-and-labour', terms: 'https://www.rba.gov.au/copyright/', credit: `Source: RBA ${new Date().getUTCFullYear()}; ABS.` },
  unemployment: oecdSource('Monthly unemployment rates', { flow: FLOWS.unemployment.flow, agency: 'OECD.SDD.TPS' }),
  productivity: oecdSource('Productivity and unit labour costs (GDP per person employed)', { flow: FLOWS.productivity.flow, agency: 'OECD.SDD.TPS' }),
  perHour: oecdSource('Productivity database (GDP per hour worked)', { flow: FLOWS.perHour.flow, agency: 'OECD.SDD.TPS' }),
  gdpGrowth: oecdSource('Quarterly real GDP growth', { flow: FLOWS.gdpGrowth.flow, agency: 'OECD.SDD.NAD' }),
  bond10: oecdSource('Long-term interest rates', { flow: FLOWS.bond10.flow, agency: 'OECD.SDD.STES' }),
};

const RBA_SERIES = {
  h5: { GLFSURSA: ['Unemployment rate', 'Per cent'], GLFSPRSA: ['Participation rate', 'Per cent'], GLFOSVTLF: ['Vacancies to labour force ratio', 'Per cent'], GLFOSVT: ['Job vacancies', "'000"], GLFSUPSA: ['Unemployment', "'000"] },
  h4: { GNFPROSQI: ['Non-farm labour productivity per hour', 'Index'], GNFULCYP: ['Year-ended non-farm unit labour costs growth', 'Per cent'], GNFAEYP: ['Year-ended non-farm average earnings per hour growth', 'Per cent'], GWPIYP: ['Year-ended wage growth', 'Per cent'] },
  h1: { GGDPCVGDP: ['Real GDP', '$ million'] },
};

async function rbaTable(t) {
  const table = parseRba(await get(`rba-${t}.csv`, `${RBA}/${t}-data.csv`));
  for (const [id, [title, units]] of Object.entries(RBA_SERIES[t])) {
    const m = table.meta[id];
    if (m?.title !== title || m.units !== units || m.type !== 'Seasonally adjusted') throw new Error(`RBA ${t.toUpperCase()} ${id}: expected "${title}" in ${units}, seasonally adjusted; found ${JSON.stringify(m)}`);
  }
  return table;
}

async function buildJobs() {
  const { data } = await rbaTable('h5');
  const q = (id) => toSeries(monthlyToQuarterly(data[id]));
  return {
    unemployment: { name: 'Unemployment rate', series: 'RBA H5 GLFSURSA (ABS Labour Force)', units: 'Per cent of the labour force', method: 'Seasonally adjusted. Quarterly figures are the average of the three months.', monthly: monthlySeries(data.GLFSURSA), ...q('GLFSURSA') },
    participation: { name: 'Participation rate', series: 'RBA H5 GLFSPRSA (ABS Labour Force)', units: 'Per cent of people aged 15 and over', method: 'Seasonally adjusted. Quarterly figures are the average of the three months.', monthly: monthlySeries(data.GLFSPRSA), ...q('GLFSPRSA') },
    vacancies: { name: 'Job vacancies compared with the labour force', series: 'RBA H5 GLFOSVTLF (ABS Job Vacancies and Labour Force)', units: 'Per cent of the labour force', method: 'Collected once a quarter, in February, May, August and November. The ABS did not run the survey from late 2008 to mid 2009, so those quarters are blank.', ...toSeries(onceAQuarter(data.GLFOSVTLF)) },
    vacancyCount: { name: 'Job vacancies', series: 'RBA H5 GLFOSVT (ABS Job Vacancies)', units: 'Thousands', method: 'Collected once a quarter, in February, May, August and November. Blank from late 2008 to mid 2009, when the ABS did not run the survey.', ...toSeries(onceAQuarter(data.GLFOSVT)) },
    unemployedCount: { name: 'Unemployed people', series: 'RBA H5 GLFSUPSA (ABS Labour Force)', units: 'Thousands', method: 'Seasonally adjusted. Average of the three months.', ...q('GLFSUPSA') },
  };
}

async function buildProductivity() {
  const { data } = await rbaTable('h4');
  const q = (id, dp) => toSeries(onceAQuarter(Object.fromEntries(Object.entries(data[id]).filter(([, v]) => v != null)), dp));
  return {
    productivity: { name: 'Output per hour worked, outside farming', series: 'RBA H4 GNFPROSQI (ABS National Accounts)', units: 'Index', method: 'Seasonally adjusted.', ...q('GNFPROSQI', 2) },
    labourCosts: { name: 'Labour cost of each unit of output, change over the year', series: 'RBA H4 GNFULCYP (ABS National Accounts)', units: 'Per cent', method: 'Outside farming. Seasonally adjusted.', ...q('GNFULCYP', 2) },
    earnings: { name: 'Average earnings per hour, change over the year', series: 'RBA H4 GNFAEYP (ABS National Accounts)', units: 'Per cent', method: 'Outside farming. Seasonally adjusted.', ...q('GNFAEYP', 2) },
    wages: { name: 'Wage Price Index, change over the year', series: 'RBA H4 GWPIYP (ABS Wage Price Index)', units: 'Per cent', method: 'Seasonally adjusted.', ...q('GWPIYP', 2) },
  };
}

async function buildGdp() {
  const { data } = await rbaTable('h1');
  return { realGdp: { name: 'Real GDP', series: 'RBA H1 GGDPCVGDP (ABS National Accounts)', units: '$ million, inflation removed', method: 'Chain volume measure, seasonally adjusted.', ...toSeries(rbaQuarters(data.GGDPCVGDP)) } };
}

/** One OECD measure -> { countries, groups }. */
async function buildOecd(key, iso) {
  const f = FLOWS[key];
  const rows = parseOecd(await get(f.file, f.url), f);
  const split = (all, make) => {
    const out = { countries: {}, groups: {} };
    for (const code of Object.keys(all).sort()) {
      const s = make(all[code], code);
      if (s) out[Object.values(OECD_GROUPS).includes(code) ? 'groups' : 'countries'][code] = s;
    }
    return out;
  };
  if (key === 'perHour') {
    const current = byArea(rows.filter((r) => r.price === 'V'), iso);
    const constant = byArea(rows.filter((r) => r.price === 'LR'), iso);
    return split(current, (a, code) => constant[code] && { current: yearlySeries(a.obs), constant: yearlySeries(constant[code].obs) });
  }
  const all = byArea(rows, iso);
  if (key === 'bond10') return split(all, (a) => quarterlySeries({ obs: monthlyToQuarterly(a.obs), breaks: a.breaks }));
  return split(all, (a) => quarterlySeries(a));
}

async function buildYouth(iso) {
  const all = byArea(parseOecd(await get(YOUTH.file, YOUTH.url), YOUTH), iso);
  return { name: 'Youth unemployment rate', series: 'OECD Monthly unemployment rates, Australia, ages 15 to 24 (ABS Labour Force)', units: 'Per cent of the labour force aged 15 to 24', method: 'Seasonally adjusted.', monthly: monthlySeries(all.AU.obs), retrieved: today };
}

async function main() {
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const iso = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/lib/iso3-to-iso2.json'), 'utf8'));
  const problems = [];
  const attempt = async (label, fn) => {
    try { return await fn(); } catch (e) { problems.push(`${label}: ${e.message}`); return null; }
  };
  /** The new series if it passes its checks, otherwise the last good one (marked stale). */
  const choose = (key, fresh, old, check) => {
    const errs = fresh ? check(key, fresh, old) : [];
    if (fresh && !errs.length) return fresh;
    problems.push(...errs);
    return old ? { ...old, stale: true, lastAttempt: today, ...(errs.length && { lastError: errs.slice(0, 3).join('; ') }) } : null;
  };

  const [jobs, prod, gdp, ...oecd] = await Promise.all([
    attempt('RBA H5', buildJobs), attempt('RBA H4', buildProductivity), attempt('RBA H1', buildGdp),
    ...Object.keys(FLOWS).map((k) => attempt(`OECD ${k}`, () => buildOecd(k, iso))),
  ]);
  const intl = Object.fromEntries(Object.keys(FLOWS).map((k, i) => [k, oecd[i]]));

  // The OECD republishes each country's own figures, so its Australian unemployment rate must
  // match the Reserve Bank's copy of the ABS figure.
  if (jobs && intl.unemployment?.countries.AU) {
    const map = (s) => Object.fromEntries(s.values.map((v, i) => [`${Math.floor((Number(s.first.slice(0, 4)) * 4 + Number(s.first.slice(6)) - 1 + i) / 4)}-Q${((Number(s.first.slice(6)) - 1 + i) % 4) + 1}`, v]));
    const bad = disagreements(map(jobs.unemployment), map(intl.unemployment.countries.AU), 0.15);
    if (bad.length) {
      problems.push(`OECD unemployment: Australia differs from the RBA figure in ${bad.length} quarter(s), first ${bad[0]}`);
      intl.unemployment = null;
    }
  }

  let youth = await attempt('OECD youth unemployment', () => buildYouth(iso));
  const oldYouth = prev?.more?.youth;
  const youthErrs = youth ? monthlyErrors('youth unemployment', youth.monthly, oldYouth?.monthly, { min: 3, max: 40, maxMove: 6, maxRevision: 1.5 }) : [];
  problems.push(...youthErrs);
  if (!youth || youthErrs.length) youth = oldYouth ? { ...oldYouth, stale: true, lastAttempt: today } : null;

  const KINDS = { unemployment: 'unemployment', participation: 'participation', vacancies: 'vacancies', vacancyCount: 'count', unemployedCount: 'count', productivity: 'productivity', labourCosts: 'growth', earnings: 'growth', wages: 'growth', realGdp: 'realGdp' };
  const fresh = { ...jobs, ...prod, ...gdp };
  const australia = {};
  for (const [k, kind] of Object.entries(KINDS)) {
    const s = choose(`AU ${k}`, fresh[k], prev?.australia?.[k], (key, a, b) => seriesErrors(key, kind, a, b, { minQuarters: 80 }));
    if (s) australia[k] = s;
  }
  if (!australia.unemployment || !australia.productivity) {
    console.error('Economy update FAILED: no Australian unemployment or productivity figures and no previous file. Nothing written.');
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }

  // A series with nothing newer than about 21 months ago has stopped, not just run late.
  const stoppedBefore = addQuarters(quarterOf(today), -7);
  const measures = {};
  for (const k of Object.keys(FLOWS)) {
    measures[k] = {};
    for (const part of ['countries', 'groups']) {
      const now = intl[k]?.[part] ?? {};
      const old = prev?.measures?.[k]?.[part] ?? {};
      measures[k][part] = {};
      for (const code of [...new Set([...Object.keys(now), ...Object.keys(old)])].sort()) {
        const check = k === 'perHour' ? levelErrors : (key, a, b) => seriesErrors(key, k, a, b);
        const s = choose(`${code} ${k}`, now[code], old[code], check);
        if (!s) continue;
        measures[k][part][code] = s;
        if (k !== 'perHour' && lastQuarter(s) < stoppedBefore) s.ended = lastQuarter(s);
      }
    }
  }

  // Names and group members, for the country picker. Members are the World page's own lists.
  const imf = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/imf.json'), 'utf8'));
  const names = Object.fromEntries(Object.values(imf.entities).filter((e) => e.iso2).map((e) => [e.iso2, e.name]));
  const codes = [...new Set(Object.values(measures).flatMap((m) => Object.keys(m.countries)))].sort();
  const groups = {};
  for (const [id, key, label] of [['MAE', 'G7', 'G7'], ['G20', 'G20', 'G20'], ['EU', 'EU', 'EU']]) groups[key] = { label, members: GROUPS[id].members.map((c) => iso[c]).sort() };
  const countries = Object.fromEntries([...new Set([...codes, ...Object.values(groups).flatMap((g) => g.members)])].sort().map((c) => [c, { name: c === 'XM' ? 'Euro area' : names[c] }]));

  const next = {
    schemaVersion: 1,
    generatedAt: today,
    note: 'Quarterly series: { first, values } with one value per quarter from "first" (null = gap); breaks = quarters where the source marks a new way of measuring; ended = last quarter of a series that has stopped. unemployment: % of the labour force. productivity: GDP per person employed, index. gdpGrowth: real GDP, % change over the year. bond10: long-term (about 10 years) government bond yield, %. perHour: GDP per hour worked in US dollars at purchasing power parity, yearly; current = that year\'s prices, for comparing countries in one year; constant = inflation removed, for changes over time. more: monthly figures for Australia only; youth = unemployment among people aged 15 to 24.',
    australia,
    measures,
    more: { youth, underemployment: UNDEREMPLOYMENT },
    areas: { countries, groups },
    sources: SOURCES,
  };
  if (prev) {
    const strip = (d) => JSON.stringify(d, (k, v) => (['generatedAt', 'lastAttempt', 'retrieved'].includes(k) ? undefined : v));
    if (strip(prev) === strip(next)) {
      console.log('Economy data unchanged.');
      if (problems.length) fail(problems);
      return;
    }
  }
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(next) + '\n');
  fs.renameSync(outFile + '.tmp', outFile);
  console.log(`Wrote ${path.relative(ROOT, outFile)}: Australia ${Object.entries(australia).map(([k, s]) => `${k} to ${lastQuarter(s)}`).join(', ')}; countries: ${Object.entries(measures).map(([k, m]) => `${k} ${Object.keys(m.countries).length}`).join(', ')}.`);
  if (problems.length) fail(problems);
}

function fail(problems) {
  console.error(`Economy update had ${problems.length} problem(s). Affected series kept their last good figures.`);
  for (const p of problems.slice(0, 40)) console.error('  - ' + p);
  process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
