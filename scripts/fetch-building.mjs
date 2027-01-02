#!/usr/bin/env node
// Downloads home building and population figures and builds data/building.json:
//   - Australia: RBA tables H3 (private home approvals), E1 (number of homes) and H2 (spending on home building), ABS figures;
//     population from the OECD's quarterly national accounts
//   - Other countries: OECD (population, spending on homes, building permits)
// Usage: node scripts/fetch-building.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/building.json]
import { options, rbaTable, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { toSeries, monthlyToQuarterly } from './lib/house-links-build.mjs';
import { quarterlySeries, monthlySeries, yearlySeries, yearlyErrors, seriesErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/building.json');
const API = 'https://sdmx.oecd.org/public/rest/data';
const QNA = 'DSD_NAMAIN1@DF_QNA_POP_EMPNC';
const POP = 'DSD_POPULATION@DF_POP_HIST';
const GFCF = 'DSD_NAAG@DF_NAAG_III_GFCF';
const KEI = 'DSD_KEI@DF_KEI';
const F = {
  people: { file: 'oecd-people-au.csv', flow: QNA, url: `${API}/OECD.SDD.NAD,${QNA},/Q.N.AUS...POP.......?startPeriod=1988&format=csvfile`, expect: { FREQ: 'Q', ADJUSTMENT: 'N', TRANSACTION: 'POP', UNIT_MEASURE: 'PS', UNIT_MULT: '3', TRANSFORMATION: 'N' } },
  population: { file: 'oecd-population.csv', flow: POP, url: `${API}/OECD.ELS.SAE,${POP},/.POP.PS._T._T.?startPeriod=1990&format=csvfile`, expect: { MEASURE: 'POP', UNIT_MEASURE: 'PS', SEX: '_T', AGE: '_T' } },
  investment: { file: 'oecd-investment.csv', flow: GFCF, url: `${API}/OECD.SDD.NAD,${GFCF},/A..P51G.PT_B1GQ.?startPeriod=1990&format=csvfile`, expect: { FREQ: 'A', MEASURE: 'P51G', UNIT_MEASURE: 'PT_B1GQ' } },
  homesShare: { file: 'oecd-homes-share.csv', flow: GFCF, url: `${API}/OECD.SDD.NAD,${GFCF},/A..P51G_N111G.PT_P51G.?startPeriod=1990&format=csvfile`, expect: { FREQ: 'A', MEASURE: 'P51G_N111G', UNIT_MEASURE: 'PT_P51G' } },
  permits: { file: 'oecd-permits.csv', flow: KEI, url: `${API}/OECD.SDD.STES,${KEI},/.Q.NODW.IX...?startPeriod=1990&format=csvfile`, expect: { FREQ: 'Q', MEASURE: 'NODW', UNIT_MEASURE: 'IX', ADJUSTMENT: 'Y' } },
};
const SA = 'Seasonally adjusted';
const T = {
  h3: { GISPSDA: ['Private dwelling approvals', "'000", SA] },
  e1: { BSPNSHUDS: ['Household dwelling stock', "'000", 'Original'] },
  h2: { GGDPECCVPSDS: ['Dwelling investment share of output', 'Per cent', SA] },
};
const quarters = (table, id) => async () => toSeries(rbaQuarters((await rbaTable(get, table, T[table]))[id]));

/** Two yearly shares multiplied: homes as a % of investment x investment as a % of GDP. */
async function homesOfGdp(iso) {
  const [total, share] = await Promise.all([oecdMeasure(get, F.investment, iso, (a) => a.obs), oecdMeasure(get, F.homesShare, iso, (a) => a.obs)]);
  // Indonesia reports nearly all building work as homes (over 20% of GDP), so its split cannot be compared.
  const part = (k) => Object.fromEntries(Object.entries(share[k]).filter(([c]) => total[k][c] && c !== 'ID').map(([c, s]) => [c, yearlySeries(Object.fromEntries(Object.entries(s).filter(([y]) => total[k][c][y] != null).map(([y, v]) => [y, Math.round(v * total[k][c][y]) / 100])))]));
  return { countries: part('countries'), groups: part('groups') };
}

/** This flow has its own codes for the EU and G20 totals. */
async function population(iso) {
  const all = await oecdMeasure(get, F.population, { ...iso, EU27: 'EU', G20: 'G20' }, (a) => yearlySeries(a.obs));
  const { EU, G20, ...countries } = { ...all.groups, ...all.countries };
  const { G7, OECD, ...rest } = countries;
  return { countries: rest, groups: Object.fromEntries(Object.entries({ EU, G20, G7, OECD }).filter(([, s]) => s)) };
}

await updateFile({
  outFile,
  note: "Quarterly series: { first, values }; yearly: first is a year. approvals: private homes approved, '000 a month, with every month in \"monthly\". homes and people: '000. population: people, yearly. homeSpending: spending on building and improving homes, % of GDP, yearly, calculated by this site from two OECD shares. permits: homes approved or started, index, 2015 = 100, seasonally adjusted.",
  sources: {
    rba: { name: 'Reserve Bank of Australia statistical tables E1, H2 and H3 (ABS figures)', url: 'https://www.rba.gov.au/statistics/tables/', terms: 'https://www.rba.gov.au/copyright/', credit: `Source: RBA ${new Date().getUTCFullYear()}; ABS.` },
    people: oecdSource('Quarterly population, Australia', QNA, 'OECD.SDD.NAD'),
    population: oecdSource('Historical population data', POP, 'OECD.ELS.SAE'),
    homeSpending: oecdSource('National accounts at a glance: investment by type', GFCF, 'OECD.SDD.NAD'),
    permits: oecdSource('Key short-term economic indicators (homes approved or started)', KEI, 'OECD.SDD.STES'),
  },
  australia: {
    'RBA H3': async () => {
      const m = (await rbaTable(get, 'h3', T.h3)).GISPSDA;
      const byMonth = Object.fromEntries(Object.entries(m).map(([k, v]) => [k.slice(0, 7), v]));
      return { approvals: { name: 'Private homes approved', series: 'RBA H3 GISPSDA (ABS Building Approvals)', units: "'000 a month", method: 'Seasonally adjusted. Public housing is not included.', monthly: monthlySeries(byMonth), ...toSeries(monthlyToQuarterly(byMonth)) } };
    },
    'RBA E1': async () => ({ homes: { name: 'Number of homes', series: 'RBA E1 BSPNSHUDS (ABS and RBA)', units: "'000", method: 'At the end of each quarter.', ...(await quarters('e1', 'BSPNSHUDS')()) } }),
    'RBA H2': async () => ({ spending: { name: 'Spending on building and improving homes', series: 'RBA H2 GGDPECCVPSDS (ABS National Accounts)', units: 'Per cent of GDP', method: 'Seasonally adjusted.', ...(await quarters('h2', 'GGDPECCVPSDS')()) } }),
    'OECD population': async () => ({ people: { name: 'Population', series: 'OECD quarterly national accounts, Australia', units: "'000", method: 'Not seasonally adjusted.', ...(await oecdMeasure(get, F.people, { AUS: 'AU' }, quarterlySeries)).countries.AU } }),
  },
  kinds: { approvals: 'approvals', homes: 'homes', spending: 'shareOfGdp', people: 'people' },
  required: ['approvals', 'homes', 'spending', 'people'],
  measures: {
    population: { yearly: true, load: population, check: (k, a, b) => yearlyErrors(k, a, b, { min: 1e5, max: 1e10, maxMovePct: 12 }) },
    homeSpending: { yearly: true, load: homesOfGdp, check: (k, a, b) => yearlyErrors(k, a, b, { min: 0.1, max: 20, maxMovePct: 90 }) },
    permits: { load: (iso) => oecdMeasure(get, F.permits, iso, quarterlySeries), check: (k, a, b) => seriesErrors(k, 'permits', a, b) },
  },
});
