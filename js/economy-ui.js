// Shared by the Jobs, Productivity and Interest rates pages: headline text, line charts with a
// start choice and switchable lines, and the country comparison. Calculations are in economy.js.
import { STARTS, startOf, points, last, quarterLabel, quarterX, worldRows, rankedRows, worldFinding, parseEconState, serializeEconState, ECON_KEYS } from './economy.js';
import { QUICK, QUICK_LABELS } from './housing.js';
import { renderLineChart, onResize } from './linechart.js';
import { initPicker } from './picker.js';
import { mergeQuery } from './url.js';
import { dateLabel } from './format.js';

export const $ = (id) => document.getElementById(id);
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const SVGNS = 'http://www.w3.org/2000/svg';
// Each line on a chart has its own colour and dash pattern, so colour is never the only clue.
export const STYLES = [
  { color: 'var(--s1)', dash: null, width: 3, pattern: 'solid line' },
  { color: 'var(--s2)', dash: '10 3 2 3', width: 2, pattern: 'dash-dot line' },
  { color: 'var(--s4)', dash: '7 4', width: 2, pattern: 'dashed line' },
];
function swatch(st) {
  const s = document.createElementNS(SVGNS, 'svg');
  for (const [k, v] of Object.entries({ width: 28, height: 10, 'aria-hidden': 'true' })) s.setAttribute(k, v);
  const l = document.createElementNS(SVGNS, 'line');
  for (const [k, v] of Object.entries({ x1: 0, x2: 28, y1: 5, y2: 5, stroke: st.color, 'stroke-width': st.width, ...(st.dash && { 'stroke-dasharray': st.dash }) })) l.setAttribute(k, v);
  s.append(l);
  return s;
}

/** Sets a finding and its detail line; keeps the question already in the page if there is none. */
export function setFinding(id, f) {
  if (!f) return;
  $(id).textContent = f.headline;
  if ($(`${id}-detail`)) $(`${id}-detail`).textContent = f.detail || '';
}
export function unavailable(...ids) {
  for (const id of ids) $(id).textContent = 'Data unavailable: the figures could not be loaded.';
}

/** The page's settings, read from and kept in the address. */
export function pageState(areas, opts) {
  const state = parseEconState(location.search, areas, opts);
  const save = () => {
    const q = mergeQuery(location.search, ECON_KEYS, ECON_KEYS, serializeEconState(state, opts));
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
  };
  return { state, save };
}

/** A row of "which years" buttons. */
export function startButtons(box, state, onChange) {
  for (const s of STARTS) {
    const b = el('button', { type: 'button', textContent: s.label });
    b.dataset.k = s.key;
    b.addEventListener('click', () => { state.start = s.key; onChange(); });
    box.append(b);
  }
  return () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.k === state.start)); };
}

/** The quarterly points of a series for a chart, from quarter `from`. */
export const chartPoints = (s, from = '') => points(s, from).map((p) => ({ x: quarterX(p.quarter), label: quarterLabel(p.quarter), value: p.value }));

/**
 * A line chart with switchable lines. lines: [{ key, name, short, points(from), color? }]. ids: { chart, table, lines? }.
 * opts: { fmt, axis, label, xHeading?, fitY?, projectionFrom?, projectedNote? }. Returns draw(from).
 */
export function lineTool({ chart, table, lines: linesId }, lines, { fmt, axis, label, xHeading = 'Quarter', fitY = false, projectionFrom, projectedNote }) {
  const off = new Set();
  const styleOf = (l) => ({ ...STYLES[lines.indexOf(l)], ...(l.color && { color: l.color }) }); // a line about debt brings its own colour
  let from = '';
  const draw = (f = from) => {
    from = f;
    const shown = lines.filter((l) => !off.has(l.key));
    if (linesId) for (const b of $(linesId).children) b.setAttribute('aria-pressed', String(!off.has(b.dataset.k)));
    if (!shown.length) {
      $(chart).replaceChildren(el('p', { className: 'unavailable', textContent: 'No lines are turned on.' }));
      $(table).replaceChildren();
      return;
    }
    const narrow = ($(chart).clientWidth || 720) < 500;
    renderLineChart($(chart), {
      series: shown.map((l) => {
        const st = styleOf(l);
        return { name: l.name, endLabel: narrow ? l.short : l.mid || l.short, ...st, points: l.points(from) };
      }),
      formatY: axis,
      formatValue: fmt,
      ariaLabel: `Line chart: ${label}: ${shown.map((l) => l.name).join(', ')}. The same data is in a table under Details and sources.`,
      xHeading,
      fitY,
      projectionFrom,
      projectedNote,
      tableEl: $(table),
      keyboard: true,
    });
  };
  if (linesId) {
    for (const [i, l] of lines.entries()) {
      const b = el('button', { type: 'button', className: 'btn hp-line' }, swatch(styleOf(l)), ` ${l.name}`, el('span', { className: 'visually-hidden', textContent: ` (${styleOf(l).pattern})` }));
      b.dataset.k = l.key;
      b.addEventListener('click', () => { off.has(l.key) ? off.delete(l.key) : off.add(l.key); draw(); });
      $(linesId).append(b);
    }
  }
  onResize(() => draw());
  return draw;
}

/** "Name: source (code; units). Method. Latest: ..." for each Australian series. */
export function sourceItems(list, retrieved) {
  return list.map((s) => el('li', {}, el('strong', { textContent: `${s.name}: ` }),
    `${s.series}; ${s.units.charAt(0).toLowerCase()}${s.units.slice(1)}. ${s.method} Latest: ${quarterLabel(last(s))}. Downloaded ${dateLabel(retrieved)}.${s.stale ? ` The last download failed its checks on ${dateLabel(s.lastAttempt)}, so these are the last good figures.` : ''}`));
}

/** A warning when any series shown is an older copy because its last download failed. */
export function staleNotice(id, list) {
  const bad = list.filter((s) => s?.stale);
  if (!bad.length) return;
  $(id).textContent = `The latest download of ${bad.map((s) => s.name.toLowerCase()).join(' and ')} failed its checks, so the last good figures are shown.`;
  $(id).hidden = false;
}

/** Horizontal bars. rows: [{ label, value, text, isAustralia, isGroup }]; value null = no figure. full: the value that fills the bar (default: the largest); room: space kept for the text. */
export function bars(box, rows, { full = null, room = '6rem' } = {}) {
  const span = full ?? Math.max(1e-9, ...rows.filter((r) => r.value != null).map((r) => Math.abs(r.value)));
  box.replaceChildren(...rows.map((r) => {
    const area = el('div', { className: 'area' });
    if (r.value != null) {
      const b = el('div', { className: `b${r.value < 0 ? ' neg' : ''}` });
      b.style.width = `calc((100% - ${room}) * ${(Math.abs(r.value) / span).toFixed(4)})`;
      b.setAttribute('aria-hidden', 'true');
      area.append(b);
    }
    area.append(el('span', { className: 'v', textContent: r.text }));
    return el('div', { className: `bar${r.isAustralia ? ' au' : ''}${r.isGroup ? ' group' : ''}${r.value == null ? ' none' : ''}` }, el('span', { className: 'lbl', textContent: r.label }), area);
  }));
}

/**
 * The country comparison. measures: [{ key, label, subject, heading, seriesOf(code), yearly, dp, fmt, note, source }].
 * onShow(measure), if given, runs each time the page redraws. Expects the shared ids w-finding, w-showing, w-notes, w-heading, w-bars, w-measures, w-quick...
 */
export function initWorld({ areas, measures, state, save, onShow }) {
  const picker = initPicker({
    housing: areas, quick: QUICK, labels: QUICK_LABELS, idPrefix: 'w-opt', euroNote: 'shared figure; not the EU',
    els: { quick: $('w-quick'), chips: $('w-chips'), input: $('w-input'), list: $('w-list'), error: $('w-error'), more: $('w-more') },
    get: () => state.selected,
    set: (sel) => { state.selected = sel; render(); },
  });
  const box = $('w-measures');
  if (measures.length > 1) for (const m of measures) {
    const b = el('button', { type: 'button', textContent: m.label });
    b.dataset.m = m.key;
    b.addEventListener('click', () => { state.measure = m.key; render(); });
    box.append(b);
  } else box.closest('.w-measure').hidden = true;

  function render() {
    save();
    const m = measures.find((x) => x.key === state.measure);
    picker.render();
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.m === m.key));
    const res = worldRows(areas, state.selected, m.seriesOf, { yearly: m.yearly, maxLag: m.maxLag });
    const when = res.period == null ? '' : m.when ? m.when(res) : m.yearly ? `in ${res.period}` : `in the ${quarterLabel(res.period)}`;
    setFinding('w-finding', worldFinding(res, { subject: m.subject, when, dp: m.dp, fmt: m.fmt }));
    $('w-showing').textContent = res.period == null ? '' : m.showing ?? `Every figure is for ${m.when ? m.when(res).replace(/^over /, '') : m.yearly ? res.period : `the ${quarterLabel(res.period)}`}, the latest period that these countries have in common.`;
    $('w-heading').textContent = `${m.heading}${res.period == null ? '' : `, ${m.yearly ? res.period : quarterLabel(res.period)}`}`;
    const order = rankedRows([...res.rows, ...res.groups]);
    bars($('w-bars'), [
      ...order.map((r) => ({ ...r, label: r.isGroup ? `${r.name} as a whole` : r.name, text: m.fmt(r.value) })),
      ...res.rows.filter((r) => r.value == null).map((r) => ({ ...r, label: r.name, text: `Data unavailable: ${r.reason}` })),
    ]);
    $('w-notes').replaceChildren(...[
      ...state.selected.filter((g) => areas.groups[g] && !res.groups.some((x) => x.code === g)).map((g) => `${areas.groups[g].label}: its members are shown side by side. This source has no single figure for the group, and this site does not calculate one.`),
      ...res.groups.map((g) => `"${g.name} as a whole" is the source's own figure for the group.`),
      ...[].concat(typeof m.note === 'function' ? m.note(res) : m.note || []),
    ].filter(Boolean).map((t) => el('p', { className: 'small-note', textContent: t })));
    $('w-source').replaceChildren(...[].concat(m.source));
    onShow?.(m);
  }
  render();
}

export const link = (text, href) => el('a', { href, textContent: text });
/** "Source: OECD, X. Terms." for one entry of economy.json's sources. */
export const oecdCredit = (s, generatedAt) => [`${s.credit} Downloaded ${dateLabel(generatedAt)}. `, link('Data', s.url), ', ', link('OECD terms', s.terms), '.'];
export { startOf };
