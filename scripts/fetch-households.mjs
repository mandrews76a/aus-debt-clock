#!/usr/bin/env node
// Downloads household income, saving and debt figures and builds data/households.json:
//   - Australia: RBA tables H1, H2 (ABS National Accounts), E2 (household finances), E13 (home loan payments)
//   - Australia and other economies: OECD Data API (household dashboard, GDP per person)
// Usage: node scripts/fetch-households.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/households.json]
import { options, rbaTable, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { toSeries } from './lib/house-links-build.mjs';
import { quarterlySeries, yearlySeries, seriesErrors, yearlyErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/households.json');
const NAD = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD';
const DASH = 'DSD_HHDASH@DF_HHDASH_INDIC';
const PERSON = 'DSD_NAMAIN10@DF_TABLE1_EXPENDITURE_HCPC';
const dash = (file, measure, unit, expect) => ({
  file, flow: DASH, url: `${NAD},${DASH},/Q..${measure}.${unit}?startPeriod=1995-Q1&format=csvfile`,
  expect: { FREQ: 'Q', MEASURE: measure, UNIT_MEASURE: unit, ...expect },
});
const FLOWS = {
  income: dash('oecd-hh-income.csv', 'B6GS1M_R_POP', 'IX', { SECTOR: 'S1M', PRICE_BASE: 'LR', ADJUSTMENT: 'Y', TRANSFORMATION: 'IX' }),
  gdpPerPerson: dash('oecd-hh-gdp.csv', 'B1GQ_R_POP', 'IX', { SECTOR: 'S1', PRICE_BASE: 'LR', ADJUSTMENT: 'Y', TRANSFORMATION: 'IX' }),
  saving: dash('oecd-hh-saving.csv', 'B8GS1M_B6GA', 'PT_B6GA_S1M', { SECTOR: 'S1M', ADJUSTMENT: 'Y', TRANSFORMATION: 'N' }),
  debt: dash('oecd-hh-debt.csv', 'LES1M_FD4', 'PT_B6G_S1M', { SECTOR: 'S1M', INSTR_ASSET: 'FD4', TRANSFORMATION: 'C4' }),
  output: {
    file: 'oecd-gdp-per-person.csv', flow: PERSON, url: `${NAD},${PERSON},/A..S1.S1.B1GQ_POP._Z._Z._Z.USD_PPP_PS.V.N.T0102?startPeriod=1990&format=csvfile`,
    expect: { FREQ: 'A', TRANSACTION: 'B1GQ_POP', UNIT_MEASURE: 'USD_PPP_PS', PRICE_BASE: 'V', TRANSFORMATION: 'N' },
  },
};

const SA = 'Seasonally adjusted';
const T = {
  h1: { GGDPCVGDPY: ['Year-ended real GDP growth', 'Per cent', SA], GGDPCVGDPFY: ['Year-ended real GDP per capita growth', 'Per cent', SA] },
  h2: { GGDPICHDISR: ['Household saving ratio', 'Per cent', SA] },
  e2: { BHFDDIT: ['Household debt to income', 'Per cent', 'Original'], BHFDDIH: ['Housing debt to income', 'Per cent', 'Original'], BHFDA: ['Household debt to assets', 'Per cent', 'Original'] },
  e13: { LPHTSPRI: ['Payments; Housing; Total; Scheduled repayments to income', 'Per cent', SA], LPHTICRI: ['Payments; Housing; Total; Interest charged to income', 'Per cent', SA] },
};
/** One RBA table -> its series. rows: { key: [id, name, source, units, method] } */
const fromRba = (table, rows) => async () => {
  const data = await rbaTable(get, table, T[table]);
  return Object.fromEntries(Object.entries(rows).map(([k, [id, name, source, units, method]]) => [k, { name, series: `RBA ${table.toUpperCase()} ${id} (${source})`, units, method, ...toSeries(rbaQuarters(data[id])) }]));
};
const ACC = 'ABS National Accounts';
const quarterly = (f) => (iso) => oecdMeasure(get, f, iso, quarterlySeries);
const check = (kind) => (key, a, b) => seriesErrors(key, kind, a, b);
const RBA_PAGE = 'https://www.rba.gov.au/statistics/tables/';

await updateFile({
  outFile,
  note: 'Quarterly series: { first, values } with one value per quarter from "first" (null = gap); ended = last quarter of a series that has stopped. income: real gross disposable income per person of households and the charities that serve them, index. gdpPerPerson: real GDP per person, index. saving: gross saving, % of gross disposable income adjusted for the change in pension entitlements. debt: total gross debt, % of gross disposable income over the last four quarters. output: GDP per person in US dollars at purchasing power parity, current prices, yearly.',
  sources: {
    rba: { name: 'Reserve Bank of Australia statistical tables H1, H2, E2 and E13', url: RBA_PAGE, terms: 'https://www.rba.gov.au/copyright/', credit: `Source: RBA ${new Date().getUTCFullYear()}; ABS; APRA.` },
    dashboard: oecdSource('Household indicators dashboard', DASH, 'OECD.SDD.NAD'),
    output: oecdSource('Annual GDP per person, US dollars, current purchasing power parities', PERSON, 'OECD.SDD.NAD'),
  },
  australia: {
    'RBA H1': fromRba('h1', {
      growth: ['GGDPCVGDPY', 'Economic growth (real GDP), change over the year', ACC, 'Per cent', 'Inflation removed. Seasonally adjusted.'],
      growthPerPerson: ['GGDPCVGDPFY', 'Real GDP per person, change over the year', ACC, 'Per cent', 'Inflation removed. Seasonally adjusted.'],
    }),
    'RBA H2': fromRba('h2', { saving: ['GGDPICHDISR', 'Household saving ratio', ACC, 'Per cent of net disposable income', 'Net saving. Seasonally adjusted.'] }),
    'RBA E2': fromRba('e2', {
      debt: ['BHFDDIT', 'Household debt compared with income', 'ABS', 'Per cent of a year\'s disposable income', 'Not seasonally adjusted.'],
      housingDebt: ['BHFDDIH', 'Housing debt compared with income', 'ABS', 'Per cent of a year\'s disposable income', 'Not seasonally adjusted.'],
      debtToAssets: ['BHFDA', 'Household debt compared with assets', 'ABS', 'Per cent of assets', 'Not seasonally adjusted.'],
    }),
    'RBA E13': fromRba('e13', {
      repayments: ['LPHTSPRI', 'Scheduled home loan repayments', 'ABS, APRA and RBA', 'Per cent of household disposable income', 'Seasonally adjusted. Includes loans to investors.'],
      interest: ['LPHTICRI', 'Home loan interest', 'ABS, APRA and RBA', 'Per cent of household disposable income', 'Seasonally adjusted. Includes loans to investors.'],
    }),
  },
  kinds: { growth: 'gdpGrowth', growthPerPerson: 'gdpGrowth', saving: 'saving', debt: 'debtToIncome', housingDebt: 'debtToIncome', debtToAssets: 'debtToIncome', repayments: 'payments', interest: 'payments' },
  required: ['growthPerPerson', 'saving', 'debt'],
  measures: {
    income: { load: quarterly(FLOWS.income), check: check('incomeIndex') },
    gdpPerPerson: { load: quarterly(FLOWS.gdpPerPerson), check: check('incomeIndex') },
    saving: { load: quarterly(FLOWS.saving), check: check('saving') },
    debt: { load: quarterly(FLOWS.debt), check: check('debtToIncome') },
    output: { yearly: true, load: (iso) => oecdMeasure(get, FLOWS.output, iso, (a) => yearlySeries(a.obs)), check: (key, a, b) => yearlyErrors(key, a, b, { min: 300, max: 300000, maxMovePct: 45 }) },
  },
});
