// Old shared links pointed at the single-page site, e.g.
//   /aus-debt-clock/?m=debt&cmp=MAE&y=2026&pc=AU&pp=since2000&pd=12#prices
// Home sends them to the page that now holds the tool, carrying the settings across.
// Pure functions: no page code, so every case can be tested.
import { COMPARE_KEYS, MONEY_KEYS, PRICES_KEYS, MONEY_PAGE_KEYS, ALL_KEYS, keepOnly } from './url.js';
import { DEFAULT_COUNTRY, DEFAULT_PERIOD, DEFAULT_DELAY } from './money-prices.js';
import { DEFAULT_COMPARE, DEFAULT_AU_MEASURE } from './money.js';

const DEFAULT_MEASURE = 'debt';
const DEFAULT_CMP = 'MAE';
const DEFAULT_MONEY_MEASURE = 'growth';

/** Old section anchors and the page that now holds each one. #me is still on Home. */
export const ANCHORS = { '#compare': 'world.html', '#money': 'money.html', '#prices': 'money.html' };
const STAYS_HOME = ['#me'];

const list = (s) => (s || '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).sort().join(',');

/** Does the link set the comparison to anything other than its defaults? */
export function compareIsCustom(search, defaultYear = null) {
  const q = new URLSearchParams(search);
  if (q.has('m') && q.get('m') !== DEFAULT_MEASURE) return true;
  if (q.has('cmp') && list(q.get('cmp')) !== DEFAULT_CMP) return true;
  // Old pages always wrote the year. It only counts if it differs from the default year,
  // which depends on the IMF data; if that is unknown, the year is not counted.
  if (q.has('y') && defaultYear != null && Number(q.get('y')) !== defaultYear) return true;
  return false;
}

export function pricesIsCustom(search) {
  const q = new URLSearchParams(search);
  if (q.has('pc') && q.get('pc') !== DEFAULT_COUNTRY) return true;
  if (q.has('pp') && q.get('pp') !== DEFAULT_PERIOD) return true;
  if (q.has('pd') && Number(q.get('pd')) !== DEFAULT_DELAY) return true;
  return q.get('pg') === '1';
}

export function moneyIsCustom(search) {
  const q = new URLSearchParams(search);
  if (q.has('mm') && q.get('mm') !== DEFAULT_MONEY_MEASURE) return true;
  if (q.has('mc') && list(q.get('mc')) !== list(DEFAULT_COMPARE.join(','))) return true;
  return q.has('mau') && q.get('mau') !== DEFAULT_AU_MEASURE;
}

/**
 * Where an old link arriving at Home should go, or null to stay on Home.
 * 1. A plain link, or one with no old settings or anchors, stays.
 * 2. A section anchor wins: #compare -> World, #money and #prices -> Money & prices, #me stays on Home.
 * 3. Otherwise, if only the Money & prices settings differ from the defaults, go there.
 *    If only the comparison's do, or both, or neither, go to World.
 * The whole query string is carried across, so no setting is lost.
 */
export function legacyTarget(search, hash, { defaultYear = null } = {}) {
  const q = new URLSearchParams(search);
  const hasSettings = ALL_KEYS.some((k) => q.has(k));
  if (STAYS_HOME.includes(hash)) return null;
  const anchorPage = ANCHORS[hash];
  if (!hasSettings && !anchorPage) return null;
  const qs = q.toString() ? `?${q}` : '';
  if (anchorPage) return `${anchorPage}${qs}${hash}`;
  const compare = compareIsCustom(search, defaultYear);
  const prices = pricesIsCustom(search);
  const money = moneyIsCustom(search);
  if ((prices || money) && !compare) return `money.html${qs}${prices ? '#prices' : '#money'}`;
  return `world.html${qs}`;
}

/**
 * When a link carries settings for a tool on another page (because both tools had
 * settings and only one page could open), a link to open the other tool with them.
 */
export function otherToolLink(search, page, { defaultYear = null } = {}) {
  if (page === 'world' && (pricesIsCustom(search) || moneyIsCustom(search))) {
    const prices = pricesIsCustom(search);
    return {
      href: `money.html?${keepOnly(search, MONEY_PAGE_KEYS)}${prices ? '#prices' : '#money'}`,
      text: prices ? 'This link also had settings for the inflation tool.' : 'This link also had settings for the money supply comparison.',
      action: prices ? 'Open the inflation tool with them' : 'Open the money supply comparison with them',
    };
  }
  if (page === 'money' && compareIsCustom(search, defaultYear)) {
    return { href: `world.html?${keepOnly(search, COMPARE_KEYS)}`, text: 'This link also had settings for the country comparison.', action: 'Open the comparison with them' };
  }
  return null;
}

export { COMPARE_KEYS, MONEY_KEYS, PRICES_KEYS };
