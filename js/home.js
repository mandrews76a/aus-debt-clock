// Generated findings for the Home page cards. Pure functions: the wording follows the
// data, so it stays correct after each update. Every version is tested.
import { pct } from './format.js';
import { yearsText, fmtR, delayPhrase } from './money-prices.js';

/** Debt card: where federal gross debt (% of GDP) is heading in the official estimates. */
export function debtFinding(history) {
  const rows = history?.rows?.filter((r) => r.grossPctGdp != null) || [];
  const actual = rows.filter((r) => !r.estimate).at(-1);
  const last = rows.at(-1);
  if (!actual || !last || !last.estimate) return null;
  const a = Math.round(actual.grossPctGdp * 10) / 10;
  const b = Math.round(last.grossPctGdp * 10) / 10;
  const diff = Math.round((b - a) * 10) / 10;
  const was = `It was ${pct(a)} in ${actual.year}, the latest actual year.`;
  const basis = 'Figures are for 30 June each year. Official budget estimates, federal government only.';
  // The highest forecast year, when it comes before the last one and is clearly above today's level.
  const peak = rows.filter((r) => r.estimate).reduce((x, y) => (y.grossPctGdp > x.grossPctGdp ? y : x));
  const top = Math.round(peak.grossPctGdp * 10) / 10;
  if (top > b && top - a >= 0.5) {
    return {
      headline: `Federal gross debt is forecast to peak at ${pct(top)} of the economy in ${peak.year}`,
      detail: `It is then forecast to be ${pct(b)} by ${last.year}. ${was} ${basis}`,
      kind: 'peak',
    };
  }
  let headline;
  if (Math.abs(diff) < 0.5) headline = `Federal gross debt is forecast to stay at about ${pct(b)} of the economy until ${last.year}`;
  else if (diff > 0) headline = `Federal gross debt is forecast to rise to ${pct(b)} of the economy by ${last.year}`;
  else headline = `Federal gross debt is forecast to fall to ${pct(b)} of the economy by ${last.year}`;
  return {
    headline,
    detail: `${was} ${basis}`,
    kind: Math.abs(diff) < 0.5 ? 'steady' : diff > 0 ? 'rise' : 'fall',
  };
}

/** World card: Australia against the G7, relative to the size of each economy (all levels of government). */
export function worldFinding(au, g7, year, status) {
  if (au == null || g7 == null || !(g7 > 0)) return null;
  // Compare the rounded figures that are shown, so the words always match the numbers.
  const a = Math.round(au * 10) / 10;
  const g = Math.round(g7 * 10) / 10;
  const ratio = a / g;
  let phrase;
  if (ratio < 0.5) phrase = 'less than half';
  else if (ratio < 0.9) phrase = 'lower than';
  else if (ratio <= 1.1) phrase = 'about the same as';
  else if (ratio < 2) phrase = 'higher than';
  else phrase = 'more than double';
  return {
    headline: `Australia's government debt is ${phrase} the G7's, relative to the size of its economy`,
    detail: `Australia ${pct(a)} of GDP, G7 ${pct(g)}, ${year} (${status}). All levels of government: federal, state and local.`,
    phrase,
  };
}

const LINK = { strong: 'a strong link', moderate: 'a moderate link', weak: 'only a weak link', none: 'no clear link' };

/** Money & prices card: the default inflation-tool result for Australia. Never says "cause". */
export function pricesFinding(res) {
  if (!res?.n || !res.enough) return null;
  const key = res.flat ? 'none' : res.strength;
  const opposite = key !== 'none' && res.direction === 'opposite' ? ', moving in opposite directions' : '';
  return {
    headline: `From ${yearsText(res)}, money growth and inflation in Australia had ${LINK[key]}${opposite}`,
    detail: `Money growth compared with inflation ${delayPhrase(res.delay)} (correlation ${fmtR(res.r)}). Moving together doesn't prove that one causes the other.`,
    strength: key,
  };
}
