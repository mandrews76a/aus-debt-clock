// Which settings each page keeps in its address. Each page writes only its own.
export const COMPARE_KEYS = ['m', 'cmp', 'y'];              // World: country comparison
export const MONEY_KEYS = ['mm', 'mc', 'mau'];              // Money & prices: money supply
export const PRICES_KEYS = ['pc', 'pp', 'pd', 'pg'];        // Money & prices: inflation tool
export const MONEY_PAGE_KEYS = [...MONEY_KEYS, ...PRICES_KEYS];
export const HOUSING_KEYS = ['hs', 'hl', 'hy', 'hm', 'hc'];      // Housing: start, lines off, years, measure, countries
export const LINK_KEYS = ['lm', 'lc', 'lp', 'lb', 'ld', 'lr', 'lx']; // Housing: what moves with house prices
export const HOUSING_PAGE_KEYS = [...HOUSING_KEYS, ...LINK_KEYS];
export const ALL_KEYS = [...COMPARE_KEYS, ...MONEY_PAGE_KEYS];

/** The query string (without "?") with only `keys` kept, in their original order. */
export function keepOnly(search, keys) {
  const q = new URLSearchParams(search);
  for (const k of [...q.keys()]) if (!keys.includes(k)) q.delete(k);
  return q.toString();
}

/**
 * The query string with one tool's settings replaced and every other setting the page keeps
 * left as it was, so two tools on one page do not wipe each other's settings.
 */
export function mergeQuery(search, pageKeys, ownKeys, own) {
  const q = new URLSearchParams(keepOnly(search, pageKeys));
  for (const k of ownKeys) q.delete(k);
  for (const [k, v] of new URLSearchParams(own)) q.set(k, v);
  return q.toString();
}
