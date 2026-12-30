#!/usr/bin/env node
// Downloads tax and government spending by purpose as a share of the economy, for Australia and other
// countries, and builds data/tax-spending.json from the OECD Data API. All levels of government.
// Federal figures from the budget papers are in data/budget.json and data/spending.json.
// Usage: node scripts/fetch-tax-spending.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/tax-spending.json]
import { options, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { yearlySeries, yearlyErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/tax-spending.json');
const API = 'https://sdmx.oecd.org/public/rest/data';
const TAX = 'DSD_REV_COMP_OECD@DF_RSOECD';
const SPEND = 'DSD_NAAG_VI@DF_NAAG_OTEF';
const PURPOSES = { spending: '_T', health: 'GF07', education: 'GF09', protection: 'GF10', defence: 'GF02' };

const flows = {
  tax: {
    file: 'oecd-tax.csv', flow: TAX, url: `${API}/OECD.CTP.TPS,${TAX},/.TAX_REV.S13._T._T.PT_B1GQ.A?startPeriod=1990&format=csvfile`,
    expect: { FREQ: 'A', MEASURE: 'TAX_REV', SECTOR: 'S13', STANDARD_REVENUE: '_T', UNIT_MEASURE: 'PT_B1GQ' },
  },
  ...Object.fromEntries(Object.entries(PURPOSES).map(([k, code]) => [k, {
    file: `oecd-spend-${k}.csv`, flow: SPEND, url: `${API}/OECD.SDD.NAD,${SPEND},/A..OTES13F.${code}.PT_B1GQ.NAAG_VI?startPeriod=1990&format=csvfile`,
    expect: { FREQ: 'A', MEASURE: 'OTES13F', EXPENDITURE: code, UNIT_MEASURE: 'PT_B1GQ', SECTOR: 'S13' },
  }])),
};
// Small shares move a lot in proportion, so the jump limit is wide; the range is the main check.
const LIMITS = { tax: [5, 60, 60], spending: [10, 80, 90], health: [0.1, 20, 150], education: [0.5, 15, 150], protection: [0.3, 35, 150], defence: [0, 12, 400] };

await updateFile({
  outFile,
  note: 'Yearly series: { first: year, values }, % of GDP, all levels of government. tax: total tax revenue, including social security contributions. spending: total government spending. health, education, protection (pensions, family, unemployment, sickness and disability support) and defence: spending by purpose.',
  sources: {
    tax: oecdSource('Revenue Statistics (tax revenue as a share of GDP)', TAX, 'OECD.CTP.TPS'),
    spending: oecdSource('Government spending by function', SPEND, 'OECD.SDD.NAD'),
  },
  australia: {}, kinds: {}, required: [],
  measures: Object.fromEntries(Object.entries(flows).map(([k, f]) => {
    const [min, max, maxMovePct] = LIMITS[k];
    return [k, { yearly: true, load: (iso) => oecdMeasure(get, f, iso, (a) => yearlySeries(a.obs)), check: (key, a, b) => yearlyErrors(key, a, b, { min, max, maxMovePct }) }];
  })),
});
