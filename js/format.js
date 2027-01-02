// Number formatting shared by the page and tests.
const nf = (opts) => new Intl.NumberFormat('en-AU', opts);

export const aud = (n) => nf({ style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);
export const int = (n) => nf({ maximumFractionDigits: 0 }).format(n);
export const pct = (n, dp = 1) => `${nf({ minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n)}%`;

/** $1,008.9 billion / $51.3 billion / $950 million */
export function audWords(n, dp = 1) {
  const a = Math.abs(n);
  if (a >= 1e12) return `$${nf({ minimumFractionDigits: dp + 2, maximumFractionDigits: dp + 2 }).format(n / 1e12)} trillion`;
  if (a >= 1e9) return `$${nf({ minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n / 1e9)} billion`;
  if (a >= 1e6) return `$${nf({ maximumFractionDigits: 0 }).format(n / 1e6)} million`;
  return aud(n);
}

/** Short form for chart labels: $129.3b */
export function audShort(n) {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(1)}b`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(0)}m`;
  return aud(n);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-12-04' -> '4 Dec 2026'; other strings pass through unchanged. */
export function dateLabel(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) return s || '';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "That's about $36,700 for every person in Australia." (rounded to the nearest $100) */
export const perPersonSentence = (v) => `That's about $${int(Math.round(v / 100) * 100)} for every person in Australia.`;

/** The Reserve Bank asks to be credited with the year: "RBA H5 ..." -> "RBA 2026, H5 ...". date: when the figures were downloaded. */
export const rbaYear = (text, date) => text.replace(/\bRBA (?=(?:Tables? )?[A-I]\d)/g, `RBA ${String(date).slice(0, 4)}, `);
