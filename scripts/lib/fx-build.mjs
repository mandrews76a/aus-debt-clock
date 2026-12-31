// Exchange rates from the BIS bulk file WS_XRU. The BIS gives units of each currency for one US dollar.
// The Reserve Bank's Table F11.1 is not used: its rates come from WM/Reuters, and the bank's copyright page says others' material needs their permission.
import { unzipFirst } from './money-build.mjs';
import { parseBisFlat } from './economy-build.mjs';

export const XRU_URL = 'https://data.bis.org/static/bulk/WS_XRU_csv_flat.zip';
export const FX_TERMS = 'https://data.bis.org/help/legal';
/** Currency -> BIS reference area. The US dollar is the base of the file, so it has no row. */
export const AREAS = { AUD: 'AU', EUR: 'XM', GBP: 'GB', JPY: 'JP', CAD: 'CA', CNY: 'CN', NZD: 'NZ' };
const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;

/** Month-end rates: { currency: { month: units for one US dollar } }. */
export function readRates(zip) {
  const byArea = parseBisFlat(unzipFirst(zip), 'WS_XRU', { FREQ: 'M', COLLECTION: 'E', REF_AREA: Object.values(AREAS), CURRENCY: Object.keys(AREAS) });
  const out = Object.fromEntries(Object.entries(AREAS).map(([cur, a]) => [cur, byArea[a]]));
  for (const cur of Object.keys(AREAS)) if (!out[cur]) throw new Error(`BIS WS_XRU: no month-end rates for ${cur}`);
  return out;
}

/** Units of each currency for one Australian dollar in each month (null where the BIS has no figure). */
export function ratesPerAud(perUsd, months) {
  const cur = { USD: null, ...AREAS };
  delete cur.AUD;
  return Object.fromEntries(months.map((m) => [m, Object.fromEntries(Object.keys(cur).map((c) => {
    const aud = perUsd.AUD[m];
    const other = c === 'USD' ? 1 : perUsd[c][m];
    return [c, aud && other ? round(other / aud, c === 'JPY' ? 2 : 4) : null];
  }))]));
}
export const FX_SERIES = Object.fromEntries(['USD', ...Object.keys(AREAS).filter((c) => c !== 'AUD')].map((c) => [c, c === 'USD' ? 'WS_XRU M.AU.AUD.E' : `WS_XRU M.${AREAS[c]}.${c}.E ÷ M.AU.AUD.E`]));

/** A month-end rate does not change once published, so a move of more than 5% means a wrong unit or currency. */
export function fxErrors(rates, prev) {
  const errors = [];
  for (const [m, row] of Object.entries(rates)) for (const [c, v] of Object.entries(row)) {
    const old = prev?.[m]?.[c];
    if (v != null && old && Math.abs(v / old - 1) > 0.05) errors.push(`exchange rate ${c} ${m}: ${v}, was ${old}`);
    if (v == null && old) errors.push(`exchange rate ${c} ${m}: missing, was ${old}`);
  }
  return errors;
}

/** data/fx.json from the latest daily rate. */
export function dailyFx(zip, today, prev) {
  const days = parseBisFlat(unzipFirst(zip), 'WS_XRU', { FREQ: 'D', REF_AREA: 'AU', CURRENCY: 'AUD', COLLECTION: 'A' }).AU;
  const asAt = Object.keys(days).sort().at(-1);
  const usdPerAud = round(1 / days[asAt], 4);
  if (!(usdPerAud > 0.4 && usdPerAud < 1.2)) throw new Error(`A$1 = US$${usdPerAud} is outside 0.4 to 1.2`);
  if ((Date.parse(today) - Date.parse(asAt)) / 864e5 > 31) throw new Error(`the latest daily rate is for ${asAt}`);
  if (prev && prev.asAt > asAt && prev.source.startsWith('Bank for')) throw new Error(`the latest daily rate (${asAt}) is older than the stored one (${prev.asAt})`);
  return {
    schemaVersion: 1,
    usdPerAud,
    asAt,
    definition: `A$1 = US$${usdPerAud}: 1 divided by the BIS daily rate of ${days[asAt]} Australian dollars for one US dollar.`,
    source: 'Bank for International Settlements (BIS), US dollar exchange rates, series WS_XRU D.AU.AUD.A',
    sourceUrl: 'https://data.bis.org/topics/XRU',
    lastChecked: today,
  };
}
