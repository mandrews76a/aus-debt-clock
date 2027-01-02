#!/usr/bin/env node
// Downloads trade and exchange rate figures and builds data/trade.json:
//   - Australia: RBA tables I1 (exports, imports, trade and current account balances) and H1 (terms of trade), both ABS figures
//   - Exchange rates: BIS bulk files (US dollar rates; effective exchange rates allowing for prices).
//     The RBA's own US dollar rate comes from WM/Reuters and may not be republished, so it is not used here.
//   - Other economies' current account balances: OECD Data API
// Usage: node scripts/fetch-trade.mjs [--raw-dir DIR] [--save-raw DIR] [--out data/trade.json]
import { options, rbaTable, oecdMeasure, oecdSource, updateFile } from './lib/update-file.mjs';
import { rbaQuarters } from './lib/housing-build.mjs';
import { unzipFirst } from './lib/money-build.mjs';
import { toSeries, monthlyToQuarterly } from './lib/house-links-build.mjs';
import { quarterlySeries, monthlySeries, seriesErrors, parseBisFlat } from './lib/economy-build.mjs';

const { outFile, get } = options('data/trade.json');
const BOP = 'DSD_BOP@DF_BOP';
const SA = 'Seasonally adjusted';
const T = {
  i1: { HXEGSCPGDP: ['Exports as a share of output', 'Per cent', SA], HMIGSCPGDP: ['Imports as a share of output', 'Per cent', SA], HTBGSCPGDP: ['Trade balance as a per cent of output', 'Per cent', SA], HCAGSCPGDP: ['Current account balance as a per cent of output', 'Per cent', SA] },
  h1: { GOPITT: ['Terms of trade', 'Index', SA] },
};
const fromRba = (table, rows) => async () => {
  const data = await rbaTable(get, table, T[table]);
  return Object.fromEntries(Object.entries(rows).map(([k, [id, name, units, source]]) => [k, { name, series: `RBA ${table.toUpperCase()} ${id} (${source})`, units, method: 'Seasonally adjusted.', ...toSeries(rbaQuarters(data[id])) }]));
};
const bis = async (dataset, want) => parseBisFlat(unzipFirst(await get(`bis-${dataset}.zip`, `https://data.bis.org/static/bulk/${dataset}_csv_flat.zip`, { binary: true })), dataset, want);
const NA = 'ABS National Accounts and Balance of Payments';
const GDP = 'Per cent of GDP';
const bisSource = (name, dataset, page) => ({ name: `BIS, ${name} (dataset ${dataset})`, url: `https://data.bis.org/topics/${page}`, terms: 'https://data.bis.org/help/legal', credit: `Source: Bank for International Settlements (BIS), ${name}; national sources.` });

async function dollar() {
  const perUsd = (await bis('WS_XRU', { FREQ: 'M', REF_AREA: 'AU', CURRENCY: 'AUD', COLLECTION: 'A' })).AU;
  const cents = Object.fromEntries(Object.entries(perUsd).filter(([m]) => m >= '1970-01').map(([m, v]) => [m, 100 / v]));
  return { dollar: { name: 'Australian dollar in US cents', series: 'BIS WS_XRU M.AU.AUD.A', units: 'US cents', method: 'Average of each month, calculated by this site from the BIS rate (Australian dollars for one US dollar).', monthly: monthlySeries(cents), ...toSeries(monthlyToQuarterly(cents)) } };
}
async function currency() {
  const all = await bis('WS_EER', { FREQ: 'M', EER_TYPE: 'R', EER_BASKET: 'B' });
  return { countries: Object.fromEntries(Object.entries(all).sort().map(([a, m]) => [a, quarterlySeries({ obs: monthlyToQuarterly(m) })])), groups: {} };
}
const flow = {
  file: 'oecd-current-account.csv', flow: BOP, url: `https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,${BOP},/..CA.B..Q.PT_B1GQ.Y?startPeriod=1990-Q1&format=csvfile`,
  expect: { FREQ: 'Q', MEASURE: 'CA', ACCOUNTING_ENTRY: 'B', UNIT_MEASURE: 'PT_B1GQ', ADJUSTMENT: 'Y' },
};
const check = (kind) => (key, a, b) => seriesErrors(key, kind, a, b);

await updateFile({
  outFile,
  note: 'Quarterly series: { first, values } with one value per quarter from "first" (null = gap); ended = last quarter of a series that has stopped. currentAccount: % of GDP, seasonally adjusted. currency: real effective exchange rate, broad basket of 64 economies, index; a rise means the currency buys more abroad, allowing for prices.',
  sources: {
    rba: { name: 'Reserve Bank of Australia statistical tables I1 and H1 (ABS figures)', url: 'https://www.rba.gov.au/statistics/tables/', terms: 'https://www.rba.gov.au/copyright/', credit: `Source: RBA ${new Date().getUTCFullYear()}; ABS.` },
    dollar: bisSource('US dollar exchange rates', 'WS_XRU', 'XRU'),
    currency: bisSource('Effective exchange rates', 'WS_EER', 'EER'),
    currentAccount: oecdSource('Balance of payments (current account)', BOP, 'OECD.SDD.TPS'),
  },
  australia: {
    'RBA I1': fromRba('i1', {
      exports: ['HXEGSCPGDP', 'Exports', GDP, NA], imports: ['HMIGSCPGDP', 'Imports', GDP, NA],
      tradeBalance: ['HTBGSCPGDP', 'Trade balance', GDP, NA], currentAccount: ['HCAGSCPGDP', 'Current account balance', GDP, NA],
    }),
    'RBA H1': fromRba('h1', { termsOfTrade: ['GOPITT', 'Terms of trade', 'Index', 'ABS National Accounts'] }),
    'BIS exchange rates': dollar,
  },
  kinds: { exports: 'shareOfGdp', imports: 'shareOfGdp', tradeBalance: 'balance', currentAccount: 'balance', termsOfTrade: 'tradePrices', dollar: 'dollar' },
  required: ['exports', 'imports', 'tradeBalance', 'dollar'],
  measures: {
    currentAccount: { load: (iso) => oecdMeasure(get, flow, iso, quarterlySeries), check: check('balance') },
    currency: { load: currency, check: check('currency') },
  },
});
