#!/usr/bin/env node
// Downloads income and wealth gaps and energy prices from the OECD and builds data/living.json (Households page).
// Usage: node scripts/fetch-living.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/living.json]
import { options, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { quarterlySeries, yearlySeries, yearlyErrors, seriesErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/living.json');
const API = 'https://sdmx.oecd.org/public/rest/data';
const IDD = 'DSD_WISE_IDD@DF_IDD';
const WDD = 'DSD_WEALTH@DF_WEALTH';
const CPI = 'DSD_PRICES_COICOP2018@DF_PRICES_C2018_ALL';
const income = (measure, unit, line, file) => ({ file, flow: IDD, url: `${API}/OECD.WISE.INE,${IDD},/.A.${measure}._Z.${unit}._T.METH2012.D_CUR.${line}?startPeriod=2005&format=csvfile`, expect: { MEASURE: measure, UNIT_MEASURE: unit, AGE: '_T', METHODOLOGY: 'METH2012', DEFINITION: 'D_CUR', POVERTY_LINE: line } });
const wealth = (measure, file) => ({ file, flow: WDD, url: `${API}/OECD.WISE.INE,${WDD},/..${measure}...?startPeriod=2005&format=csvfile`, expect: { MEASURE: measure, UNIT_MEASURE: 'PT_B90_S14' } });
const price = (code, file) => ({ file, flow: CPI, url: `${API}/OECD.SDD.TPS,${CPI},/.Q.N.CPI.IX.${code}.N._Z?startPeriod=1990&format=csvfile`, expect: { FREQ: 'Q', METHODOLOGY: 'N', MEASURE: 'CPI', UNIT_MEASURE: 'IX', EXPENDITURE: code, ADJUSTMENT: 'N', TRANSFORMATION: '_Z' } });
const yearly = (f, min, max) => ({ yearly: true, load: (iso) => oecdMeasure(get, f, iso, (a) => yearlySeries(a.obs)), check: (k, a, b) => yearlyErrors(k, a, b, { min, max, maxMovePct: 60, minYears: 1 }) });
const quarterly = (f) => ({ load: (iso) => oecdMeasure(get, f, iso, quarterlySeries), check: (k, a, b) => seriesErrors(k, 'prices', a, b) });

await updateFile({
  outFile,
  note: 'incomeGap: income of a person higher than 90% of people, divided by income of a person higher than 10% (P90/P10), after tax and benefits, adjusted for household size. lowIncome: % of people with less than half the middle income. topWealth and bottomWealth: % of all household wealth held by the top 10% and the bottom 40% of households. These are yearly with gaps. energy (electricity, gas, other home fuels and motor fuel) and prices (everything): consumer price indexes, 2015 = 100, quarterly.',
  sources: {
    income: oecdSource('Income distribution database', IDD, 'OECD.WISE.INE'),
    wealth: oecdSource('Wealth distribution database', WDD, 'OECD.WISE.INE'),
    prices: oecdSource('Consumer price indices', CPI, 'OECD.SDD.TPS'),
  },
  australia: {}, kinds: {}, required: [],
  measures: {
    incomeGap: yearly(income('D9_1_INC_DISP', 'FCTR', '_Z', 'oecd-income-gap.csv'), 1.5, 40),
    lowIncome: yearly(income('PR_INC_DISP', 'PT_POP', 'PL_50', 'oecd-low-income.csv'), 1, 45),
    topWealth: yearly(wealth('SH_TOP10', 'oecd-top-wealth.csv'), 20, 95),
    bottomWealth: yearly(wealth('SH_BOT40', 'oecd-bottom-wealth.csv'), -20, 30),
    energy: quarterly(price('CP045_0722', 'oecd-energy.csv')),
    prices: quarterly(price('_T', 'oecd-prices.csv')),
  },
});
