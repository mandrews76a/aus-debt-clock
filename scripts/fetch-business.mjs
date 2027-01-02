#!/usr/bin/env node
// Downloads business investment and company insolvency figures and builds data/business.json:
//   - Australia: RBA table H2 (business investment, ABS figures); company insolvencies from the OECD
//   - Other countries: OECD (investment other than homes, business bankruptcies)
// ASIC, which publishes Australia's insolvency figures, blocks automated downloads; the OECD republishes them.
// Usage: node scripts/fetch-business.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/business.json]
import { options, rbaTable, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { toSeries } from './lib/house-links-build.mjs';
import { quarterlySeries, yearlySeries, yearlyErrors, seriesErrors } from './lib/economy-build.mjs';

const { outFile, get } = options('data/business.json');
const API = 'https://sdmx.oecd.org/public/rest/data';
const TIE = 'DSD_TIE@DF_TIE';
const GFCF = 'DSD_NAAG@DF_NAAG_III_GFCF';
const bankrupt = (form, file) => ({ file, flow: TIE, url: `${API}/OECD.SDD.TPS,${TIE},/Q..BANKRUPTCIES._T._T.${form}.N.ENT?startPeriod=2007&format=csvfile`, expect: { FREQ: 'Q', MEASURE: 'BANKRUPTCIES', ACTIVITY: '_T', SIZE_CLASS: '_T', LEGAL_FORM: form, UNIT_MEASURE: 'ENT', UNIT_MULT: '0' } });
const F = {
  companies: bankrupt('LL', 'oecd-bankrupt-companies.csv'),
  all: bankrupt('_T', 'oecd-bankrupt-all.csv'),
  investment: { file: 'oecd-investment.csv', flow: GFCF, url: `${API}/OECD.SDD.NAD,${GFCF},/A..P51G.PT_B1GQ.?startPeriod=1990&format=csvfile`, expect: { FREQ: 'A', MEASURE: 'P51G', UNIT_MEASURE: 'PT_B1GQ' } },
  homesShare: { file: 'oecd-homes-share.csv', flow: GFCF, url: `${API}/OECD.SDD.NAD,${GFCF},/A..P51G_N111G.PT_P51G.?startPeriod=1990&format=csvfile`, expect: { FREQ: 'A', MEASURE: 'P51G_N111G', UNIT_MEASURE: 'PT_P51G' } },
};
const T = { GGDPECCVPSBS: ['Business investment share of output', 'Per cent', 'Seasonally adjusted'], GGDPECCVPSBY: ['Year-ended business investment growth', 'Per cent', 'Seasonally adjusted'] };

/** Investment other than homes, % of GDP: all investment x (1 - homes' share of it). */
async function otherInvestment(iso) {
  const [total, share] = await Promise.all([oecdMeasure(get, F.investment, iso, (a) => a.obs), oecdMeasure(get, F.homesShare, iso, (a) => a.obs)]);
  // Indonesia reports nearly all building work as homes (over 20% of GDP), so its split cannot be compared.
  const part = (k) => Object.fromEntries(Object.entries(share[k]).filter(([c]) => total[k][c] && c !== 'ID').map(([c, s]) => [c, yearlySeries(Object.fromEntries(Object.entries(s).filter(([y]) => total[k][c][y] != null).map(([y, v]) => [y, Math.round((100 - v) * total[k][c][y]) / 100])))]));
  return { countries: part('countries'), groups: part('groups') };
}
/** Companies where a country reports them on their own (as Australia does); otherwise all businesses, marked. */
async function insolvencies(iso) {
  const [ll, all] = await Promise.all([oecdMeasure(get, F.companies, iso, quarterlySeries), oecdMeasure(get, F.all, iso, quarterlySeries)]);
  const newest = (s) => (s?.first ? Number(s.first.slice(0, 4)) * 4 + Number(s.first[6]) + s.values.length : 0);
  const long = (s) => (s?.values.filter((v) => v != null).length ?? 0) >= 20; // a few countries have only recent years
  const countries = {};
  for (const c of new Set([...Object.keys(ll.countries), ...Object.keys(all.countries)])) {
    const [a, b] = [ll.countries[c], all.countries[c]];
    const whole = a && !a.values.slice(-8).includes(null); // a year-on-year change needs the last eight quarters
    if (long(a) && (!long(b) || (whole && newest(a) >= newest(b) - 2))) countries[c] = a;
    else if (long(b)) countries[c] = { ...b, allBusinesses: true };
  }
  return { countries, groups: {} };
}

await updateFile({
  outFile,
  note: 'Quarterly series: { first, values }; yearly: first is a year. insolvencies: companies entering insolvency each quarter, not seasonally adjusted; allBusinesses marks countries whose figure also covers businesses that are not companies. investment: all investment except homes (business and government), % of GDP, calculated by this site from two OECD shares.',
  sources: {
    rba: { name: 'Reserve Bank of Australia statistical table H2 (ABS figures)', url: 'https://www.rba.gov.au/statistics/tables/', terms: 'https://www.rba.gov.au/copyright/', credit: `Source: RBA ${new Date().getUTCFullYear()}; ABS.` },
    insolvencies: oecdSource('Timely indicators of entrepreneurship (business bankruptcies)', TIE, 'OECD.SDD.TPS'),
    investment: oecdSource('National accounts at a glance: investment by type', GFCF, 'OECD.SDD.NAD'),
  },
  australia: {
    'RBA H2': async () => {
      const d = await rbaTable(get, 'h2', T);
      const one = (id, name, units, method) => ({ name, series: `RBA H2 ${id} (ABS National Accounts)`, units, method, ...toSeries(rbaQuarters(d[id])) });
      return { share: one('GGDPECCVPSBS', 'Business investment', 'Per cent of GDP', 'Seasonally adjusted.'), growth: one('GGDPECCVPSBY', 'Business investment, change over the year', 'Per cent', 'Inflation removed. Seasonally adjusted.') };
    },
  },
  kinds: { share: 'shareOfGdp', growth: 'balance' },
  required: ['share'],
  measures: {
    insolvencies: { load: insolvencies, check: (k, a, b) => seriesErrors(k, 'insolvencies', a, b) },
    // Ireland's doubled in 2019, when multinationals moved intellectual property there.
    investment: { yearly: true, load: otherInvestment, check: (k, a, b) => yearlyErrors(k, a, b, { min: 2, max: 65, maxMovePct: 110 }) },
  },
});
