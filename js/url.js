// Which settings each page keeps in its address. Each page writes only its own.
export const COMPARE_KEYS = ['m', 'cmp', 'y'];              // World: country comparison
export const MONEY_KEYS = ['mm', 'mc', 'mau'];              // Money & prices: money supply
export const PRICES_KEYS = ['pc', 'pp', 'pd', 'pg'];        // Money & prices: inflation tool
export const MONEY_PAGE_KEYS = [...MONEY_KEYS, ...PRICES_KEYS];
export const HOUSING_KEYS = ['hs', 'hl', 'hy', 'hm', 'hc'];      // Housing: start, lines off, years, measure, countries
export const ALL_KEYS = [...COMPARE_KEYS, ...MONEY_PAGE_KEYS];

/** The query string (without "?") with only `keys` kept, in their original order. */
export function keepOnly(search, keys) {
  const q = new URLSearchParams(search);
  for (const k of [...q.keys()]) if (!keys.includes(k)) q.delete(k);
  return q.toString();
}
