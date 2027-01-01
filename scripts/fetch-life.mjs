#!/usr/bin/env node
// Downloads living standards and quality of life figures from the OECD and builds data/life.json (Quality of life page).
// Usage: node scripts/fetch-life.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/life.json]
import { options, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { quarterlySeries, yearlySeries, yearlyErrors, seriesErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/life.json');
const WELL = 'DSD_HSL@DF_HSL_CWB';
const IDD = 'DSD_WISE_IDD@DF_IDD';
const PPP = 'DSD_NAMAIN10@DF_TABLE4';
const FOOD = 'DSD_NAMAIN10@DF_TABLE5A_T501'; // spending by purpose, newer categories (COICOP 2018)
const FOOD_OLD = 'DSD_NAMAIN10@DF_TABLE5_T501'; // older categories, still used by Australia and others
const JOBS = 'DSD_LFS@DF_IALFS_EMP_WAP_Q';
const DEATHS = 'DSD_HEALTH_STAT@DF_AM';

const V1 = 'https://sdmx.oecd.org/public/rest/data';
/**
 * One download. key: the filter, one part for each column, in the address itself. Filters after the "?" are not safe:
 * the OECD's server can answer with a stored copy made for a different filter. `expect` checks what came back.
 */
const flow = (agency, id, file, key, expect, from, dp) => ({ file, flow: id, expect, dp, url: `${V1}/${agency},${id},/${key}?startPeriod=${from}&format=csvfile` });

// Measures that share a file are asked for together, because the OECD limits how many files it sends.
const saved = {};
const once = (name, url) => (saved[name] ??= get(name, url));
/** One part of a shared file: the rows where `column` is `code`. */
const only = (column, code) => async (name, url) => {
  const [head, ...lines] = (await once(name, url)).replace(/^\uFEFF/, '').split(/\r?\n/);
  const i = head.split(',').indexOf(column);
  if (i < 0) throw new Error(`OECD ${name}: no column ${column}`);
  if (lines.some((l) => l.includes('"'))) throw new Error(`OECD ${name}: quoted text, so its columns cannot be split safely`);
  return [head, ...lines.filter((l) => l.split(',')[i] === code)].join('\n');
};
// The newest version of this dataset holds no data yet, so "+" asks for the latest version that does.
const WELL_FILE = { file: 'oecd-well-being.csv', flow: WELL, url: `https://sdmx.oecd.org/public/rest/v2/data/dataflow/OECD.WISE.WDP/${WELL}/+/*.*.*._T._T._T.*?format=csvfile` };
const well = (code, unit) => (iso) => oecdMeasure(only('MEASURE', code), { ...WELL_FILE, expect: { MEASURE: code, UNIT_MEASURE: unit, AGE: '_T', SEX: '_T', EDUCATION_LEV: '_T' } }, iso, (a) => yearlySeries(a.obs));
const income = (measure, stat, unit, file, dp) => flow('OECD.WISE.INE', IDD, file, `.A.${measure}.${stat}.${unit}._T.METH2012.D_CUR.`, { MEASURE: measure, STATISTICAL_OPERATION: stat, UNIT_MEASURE: unit, AGE: '_T', METHODOLOGY: 'METH2012', DEFINITION: 'D_CUR' }, 2005, dp);
const obs = (f, iso, from = get) => oecdMeasure(from, f, iso, (a) => a.obs);
const food = (id, file) => (code, iso) => obs(flow('OECD.SDD.NAD', id, file, 'A..S14..P31DC...CP01+CP111+_T.XDC.V..', { FREQ: 'A', SECTOR: 'S14', EXPENDITURE: code, TRANSACTION: 'P31DC', UNIT_MEASURE: 'XDC', PRICE_BASE: 'V' }, 2000), iso, only('EXPENDITURE', code));
const yearsOf = (parts, fn) => Object.fromEntries(Object.keys(parts[0]).filter((y) => parts.every((p) => p[y] != null)).map((y) => [y, fn(...parts.map((p) => p[y]))]));

/** Middle income in each country's money, divided by the prices households pay there compared with the US. */
async function middleIncome(iso) {
  const [local, prices] = await Promise.all([
    obs(income('INC_DISP', 'MEDIAN', 'XDC_HH_EQ', 'oecd-middle-income.csv'), iso),
    obs(flow('OECD.SDD.NAD', PPP, 'oecd-price-levels.csv', 'A....PPP_P31S14.......', { FREQ: 'A', TRANSACTION: 'PPP_P31S14', UNIT_MEASURE: 'XDC_USD' }, 2005, 6), iso),
  ]);
  const countries = {};
  for (const [c, o] of Object.entries(local.countries)) {
    const both = prices.countries[c] ? yearsOf([o, prices.countries[c]], (a, p) => Math.round(a / p)) : {};
    if (Object.keys(both).length) countries[c] = yearlySeries(both);
  }
  return { countries, groups: {} };
}

/** Food bought for home plus meals out, as a % of everything households spent in the country. One set of categories per country. */
async function foodShare(iso) {
  const load = (part) => Promise.all(['CP01', 'CP111', '_T'].map((code) => part(code, iso)));
  const sets = [await load(food(FOOD, 'oecd-food-new.csv')), await load(food(FOOD_OLD, 'oecd-food-old.csv'))];
  const out = { countries: {}, groups: {} };
  for (const [home, eaten, all] of sets) for (const c of Object.keys(all.countries)) {
    if (!home.countries[c] || !eaten.countries[c]) continue;
    const s = yearlySeries(yearsOf([home.countries[c], eaten.countries[c], all.countries[c]], (h, e, t) => Math.round(((h + e) / t) * 10000) / 100));
    const end = (x) => x.first + x.values.length;
    if (s.values.length && (!out.countries[c] || end(s) > end(out.countries[c]))) out.countries[c] = s;
  }
  return out;
}
const inequality = async (iso) => {
  const g = await oecdMeasure(get, income('INC_DISP_GINI', '_Z', '0_TO_1', 'oecd-inequality.csv', 10), iso, (a) => yearlySeries(Object.fromEntries(Object.entries(a.obs).map(([y, v]) => [y, Math.round(v * 10000) / 100]))));
  return { countries: g.countries, groups: {} };
};
const yearly = (load, min, max, maxMovePct = 40) => ({ yearly: true, load: typeof load === 'function' ? load : (iso) => oecdMeasure(get, load, iso, (a) => yearlySeries(a.obs)), check: (k, a, b) => yearlyErrors(k, a, b, { min, max, maxMovePct, minYears: 1 }) });
// Small shares can double on a tiny change, so these limits are in percentage points: just above the largest real move.
const points = (load, min, max, maxMove) => ({ yearly: true, load, check: (k, a, b) => yearlyErrors(k, a, b, { min, max, maxMove, minYears: 1 }) });
const CREDIT = "How's Life? well-being database";

await updateFile({
  outFile,
  note: "Yearly series { first, values }, gaps null; employment is quarterly. income: middle (median) household income after tax, adjusted for household size, US dollars at the prices households pay, not adjusted for inflation; calculated by this site from two OECD figures. wealth: middle household wealth, US dollars adjusted for prices, in 2023 prices. housingLeft: % of household income left after housing costs. housingStress: % of the 40% of people with the lowest incomes who spend more than 40% of income on housing. food: % of household spending on food at home and eating out, calculated by this site. inequality: Gini coefficient x 100. employment: % of people aged 25 to 54 with a job. youth: % of people aged 15 to 24 not in work, education or training. longHours: % of employees who usually work 50 or more hours a week. lifeExpectancy: years. deaths: deaths before age 75 that could have been prevented or treated, per 100,000 people, adjusted for age.",
  sources: {
    well: oecdSource(CREDIT, WELL, 'OECD.WISE.WDP'),
    income: oecdSource('Income distribution database', IDD, 'OECD.WISE.INE'),
    prices: oecdSource('Purchasing power parities', PPP, 'OECD.SDD.NAD'),
    food: oecdSource('Household spending by purpose', FOOD, 'OECD.SDD.NAD'),
    foodOld: oecdSource('Household spending by purpose (older categories)', FOOD_OLD, 'OECD.SDD.NAD'),
    employment: oecdSource('Employment rate', JOBS, 'OECD.SDD.TPS'),
    deaths: oecdSource('Avoidable mortality', DEATHS, 'OECD.ELS.HD'),
  },
  australia: {}, kinds: {}, required: [],
  measures: {
    income: yearly(middleIncome, 200, 120000, 60),
    wealth: yearly(well('1_3', 'USD_HH_PPP'), 1000, 2000000, 90),
    housingLeft: yearly(well('3_2', 'PT_B7G_S14'), 50, 99, 15),
    housingStress: points(well('3_3', 'PT_POP'), 0, 90, 22),
    food: yearly(foodShare, 5, 75, 40),
    inequality: yearly(inequality, 15, 75, 30),
    employment: { load: (iso) => oecdMeasure(get, flow('OECD.SDD.TPS', JOBS, 'oecd-employment.csv', '.EMP_WAP...Y._T.Y25T54..Q', { MEASURE: 'EMP_WAP', AGE: 'Y25T54', SEX: '_T', ADJUSTMENT: 'Y', FREQ: 'Q' }, '2000-Q1'), iso, quarterlySeries), check: (k, a, b) => seriesErrors(k, 'employment', a, b, { minQuarters: 12 }) },
    youth: points(well('2_4', 'PT_POP_Y15T24'), 0.5, 60, 18),
    longHours: points(well('2_7', 'PT_SAL'), 0, 70, 10),
    lifeExpectancy: yearly(well('5_1', 'Y'), 45, 95, 10), // Mexico regained 9% in 2022, after the pandemic
    // Peru's figure more than doubled in 2020, the first year of the pandemic, so the jump limit allows for it.
    deaths: yearly(flow('OECD.ELS.HD', DEATHS, 'oecd-deaths.csv', '..AVM.DT_10P5HB._T._T...STANDARD....', { MEASURE: 'AVM', UNIT_MEASURE: 'DT_10P5HB', SEX: '_T', CALC_METHODOLOGY: 'STANDARD' }, 2000), 50, 1500, 180),
  },
});
