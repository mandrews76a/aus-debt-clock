// The small charts on the Home cards: about the last ten years of each card's main measure.
// They use data files Home already loads. homeSparks is a pure function, so it can be tested.
import { points, monthPoints, monthName, quarterLabel, addQuarters, addMonths, last } from './economy.js';
import { peoplePerHome } from './building.js';
import { latestActual } from './budget.js';
import { pct } from './format.js';

const YEARS = 10;
const share = (v, dp = 1) => pct(v, dp).replace('-', '−');

function quarters(s, name, fmt) {
  const end = last(s);
  if (!end) return null;
  return build(name, points(s, addQuarters(end, -4 * YEARS)).filter((p) => p.quarter <= end).map((p) => ({ label: `the ${quarterLabel(p.quarter)}`, value: p.value })), fmt);
}

/** { points, text }: the line, and the words below it with its first and last figures. */
function build(name, pts, fmt, extra = '') {
  const real = pts.filter((p) => p.value != null && !p.projected);
  if (real.length < 2) return null;
  const [a, b] = [real[0], real.at(-1)];
  return { points: pts, text: `${name}: ${fmt(a.value)} in ${a.label}, ${fmt(b.value)} in ${b.label}.${extra}` };
}

/** For an index, whose level means nothing by itself: the total change instead. */
function indexSpark(s, name) {
  const r = quarters(s, name, String);
  if (!r) return null;
  const real = r.points.filter((p) => p.value != null);
  const v = Math.round((real.at(-1).value / real[0].value - 1) * 1000) / 10;
  const moved = v > 0 ? `up ${pct(v)}` : v < 0 ? `down ${pct(-v)}` : 'no change';
  return { points: r.points, text: `${name}: ${moved} from ${real[0].label} to ${real.at(-1).label}.` };
}

/** The cash rate at the end of each month, from the dates it changed. */
export function cashMonths(decisions, years = YEARS) {
  if (!decisions?.length) return [];
  const end = decisions.at(-1).date.slice(0, 7);
  const out = [];
  for (let m = addMonths(end, -12 * years); m <= end; m = addMonths(m, 1)) {
    const d = decisions.findLast((x) => x.date.slice(0, 7) <= m);
    out.push({ label: monthName(m), value: d ? d.rate : null });
  }
  return out;
}

export function homeSparks({ budget, economy, links, households, trade, building, business }) {
  const out = {};
  const put = (id, fn) => { const r = fn(); if (r) out[id] = r; };
  if (budget?.years) {
    put('find-budget', () => {
      const now = latestActual(budget.years);
      const i = budget.years.indexOf(now);
      const rows = budget.years.slice(Math.max(0, i - YEARS));
      const pts = rows.map((r) => ({ label: r.year, value: r.balancePct, projected: r.estimate }));
      return build('Budget balance as a share of the economy', pts, share, pts.some((p) => p.projected) ? ' Dashed: official estimates.' : '');
    });
  }
  const E = economy?.australia;
  if (E) {
    put('find-jobs', () => {
      const p = monthPoints(E.unemployment.monthly);
      const end = p.findLastIndex((x) => x.value != null);
      return build('Unemployment rate', p.slice(Math.max(0, end - 12 * YEARS), end + 1).map((x) => ({ label: monthName(x.month), value: x.value })), share);
    });
    put('find-productivity', () => indexSpark(E.productivity, 'Output per hour worked'));
  }
  if (links?.australia?.decisions) put('find-rates', () => build('Cash rate', cashMonths(links.australia.decisions), (v) => share(v, 2)));
  const income = households?.measures?.income.countries.AU;
  if (income) put('find-households', () => indexSpark(income, 'Household income per person, after inflation'));
  if (trade?.australia) put('find-trade', () => quarters(trade.australia.tradeBalance, 'Trade balance as a share of the economy', share));
  if (building?.australia) put('find-building', () => quarters(peoplePerHome(building.australia.people, building.australia.homes), 'People for each home', (v) => v.toFixed(2)));
  if (business?.australia) put('find-business', () => quarters(business.australia.share, 'Business investment as a share of the economy', share));
  return out;
}

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/** Draws one small chart. It is decorative: the words below it give the figures. */
export function renderSpark(box, { points: pts, text }) {
  const [W, H] = [300, 40];
  const vals = pts.map((p) => p.value).filter((v) => v != null);
  let [lo, hi] = [Math.min(...vals), Math.max(...vals)];
  if (hi === lo) [lo, hi] = [lo - 1, hi + 1];
  const X = (i) => 3 + (i / (pts.length - 1)) * (W - 6);
  const Y = (v) => 4 + (1 - (v - lo) / (hi - lo)) * (H - 8);
  const path = (list) => list.map((p, k) => (p.value == null ? '' : `${k && list[k - 1].value != null ? 'L' : 'M'}${X(p.i).toFixed(1)},${Y(p.value).toFixed(1)}`)).join('');
  const all = pts.map((p, i) => ({ ...p, i }));
  const cut = all.findIndex((p) => p.projected);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const line = { fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' };
  if (lo < 0 && hi > 0) root.append(svg('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), stroke: 'var(--text-3)', 'vector-effect': 'non-scaling-stroke' }));
  root.append(svg('path', { d: path(cut < 0 ? all : all.slice(0, cut)), ...line }));
  if (cut > 0) root.append(svg('path', { d: path(all.slice(cut - 1)), ...line, 'stroke-dasharray': '4 4' }));
  const words = document.createElement('p');
  words.textContent = text;
  box.replaceChildren(root, words);
}
