// Small dependency-free SVG line chart with hover crosshair, tooltip, end labels,
// dashed projections, optional event markers and a table view.
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/**
 * opts: {
 *   series: [{ name, shortName?, endLabel?, color, width?, dash?, points: [{ x, label, value, projected, note? }] }],
 *     value may be null: the line breaks there (gaps stay gaps). dash: e.g. '7 4' for a dashed line.
 *     note: extra text shown after the value in the tooltip (e.g. which quarter a shifted value is from).
 *   formatY(v), formatValue(v), ariaLabel,
 *   projectionFrom?: x where dashed lines begin,
 *   markers?: [{ x, n, label }]   numbered vertical markers
 *   tableEl?: element to receive a table version
 *   projectedNote?: text appended to projected labels in tooltip/table
 *   xHeading?: first column heading of the table view (default 'Year')
 *   x may be fractional (e.g. 2026.833 for November 2026); axis ticks stay on whole years.
 *   xDomain?: [x0, x1] fixed timeline, so two charts stacked one above the other line up
 *   height?: fixed height in pixels
 *   onHover?(x | null): called when the reader points at, taps or moves the keyboard to a date
 *   keyboard?: true makes the chart focusable; left and right arrows (Home, End) move along it
 *   hoverGaps?: true lets the reader move to dates with no value (the tooltip shows "–")
 * }
 * Returns { highlight(x | null) } to show the same date from outside (for linked charts).
 */
export function renderLineChart(box, opts) {
  const { series, formatY, formatValue, projectionFrom, markers = [], projectedNote = 'projection' } = opts;
  const all = series.flatMap((s) => s.points).filter((p) => p.value != null);
  if (!all.length) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    opts.tableEl?.replaceChildren();
    return { highlight() {} };
  }
  const W = Math.max(280, Math.round(box.clientWidth || 720));
  const H = opts.height || Math.round(Math.max(240, Math.min(340, W * 0.55)));
  const m = { l: 48, r: W < 500 ? 84 : 122, t: markers.length ? 26 : 12, b: 28 };
  const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
  const x0 = opts.xDomain ? opts.xDomain[0] : xs[0];
  const x1 = opts.xDomain ? opts.xDomain[1] : xs.at(-1);
  // Points the reader can move to. hoverGaps: also dates with no value (shown as "–"), so two linked charts
  // with different coverage still show the same date.
  const hx = opts.hoverGaps ? [...new Set(series.flatMap((s) => s.points).map((p) => p.x))].sort((a, b) => a - b) : xs;
  // fitY: for an index, where zero means nothing, the scale starts just below the lowest figure.
  let y0 = Math.min(...(opts.fitY ? [] : [0]), ...all.map((p) => p.value));
  let y1 = Math.max(...all.map((p) => p.value));
  const step = niceStep((y1 - y0) / 5);
  y0 = Math.floor(y0 / step) * step;
  y1 = Math.ceil(y1 / step) * step || step;
  const X = (x) => m.l + ((x - x0) / Math.max(1, x1 - x0)) * (W - m.l - m.r);
  const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.ariaLabel });
  const grid = svg('g', { class: 'grid axis' });
  for (let v = y0; v <= y1 + 1e-9; v += step) {
    grid.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }));
    const t = svg('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' });
    t.textContent = formatY(+v.toFixed(2));
    grid.append(t);
  }
  const span = x1 - x0;
  const xStep = W < 500 ? (span > 30 ? 20 : 10) : span > 30 ? 10 : 5;
  for (let x = Math.ceil(x0 / xStep) * xStep; x <= x1; x += xStep) {
    const t = svg('text', { x: X(x), y: H - 8, 'text-anchor': 'middle' });
    t.textContent = String(x);
    grid.append(t);
  }
  root.append(grid);
  if (y0 < 0) root.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: 'var(--text-3)' }));
  if (projectionFrom != null && projectionFrom > x0 && projectionFrom <= x1) {
    root.append(svg('line', { x1: X(projectionFrom - 1), x2: X(projectionFrom - 1), y1: m.t, y2: H - m.b, stroke: 'var(--border)', 'stroke-dasharray': '2 4' }));
  }
  for (const mk of markers) {
    if (mk.x < x0 || mk.x > x1) continue;
    root.append(svg('line', { x1: X(mk.x), x2: X(mk.x), y1: m.t - 4, y2: H - m.b, stroke: 'var(--text-3)', 'stroke-dasharray': '1 3' }));
    const c = svg('text', { x: X(mk.x), y: m.t - 10, 'text-anchor': 'middle', class: 'marker-num' });
    c.textContent = String(mk.n);
    root.append(c);
  }

  const labels = [];
  // Start a new sub-path after every missing value, so gaps are drawn as gaps.
  const path = (pts) => pts.map((p, i) => (p.value == null ? '' : `${i && pts[i - 1].value != null ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.value).toFixed(1)}`)).join('');
  for (const s of series) {
    if (!s.points.length) continue;
    const w = s.width || 2;
    const hist = s.points.filter((p) => !p.projected);
    const firstProj = s.points.findIndex((p) => p.projected);
    const proj = firstProj < 0 ? [] : s.points.slice(Math.max(0, firstProj - 1));
    const dash = s.dash ? { 'stroke-dasharray': s.dash } : {};
    if (hist.length) root.append(svg('path', { d: path(hist), fill: 'none', stroke: s.color, 'stroke-width': w, 'stroke-linejoin': 'round', ...dash }));
    if (proj.length > 1) root.append(svg('path', { d: path(proj), fill: 'none', stroke: s.color, 'stroke-width': w, 'stroke-dasharray': '6 5' }));
    const last = s.points.findLast((p) => p.value != null);
    if (!last) continue;
    labels.push({ y: Y(last.value), x: X(last.x), text: s.endLabel || s.shortName || s.name, col: s.color });
  }
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
  const maxChars = W < 500 ? 10 : 14;
  for (const l of labels) {
    const t = svg('text', { x: l.x + 8, y: l.y + 4, class: 'end-label', style: `fill:${l.col}` });
    t.textContent = l.text.length > maxChars ? l.text.slice(0, maxChars - 1) + '…' : l.text;
    root.append(t);
  }

  const cross = svg('line', { y1: m.t, y2: H - m.b, stroke: 'var(--text-3)', visibility: 'hidden' });
  root.append(cross);
  const hit = svg('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
  root.append(hit);
  const tip = el('div', { className: 'tooltip', hidden: true });
  const pointAt = (s, x) => s.points.find((q) => q.x === x);
  const nearest = (x) => hx.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), hx[0]);
  let current = null;
  const hide = () => {
    current = null;
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
  };
  const showAt = (x) => {
    current = x;
    const r = root.getBoundingClientRect();
    cross.setAttribute('x1', X(x));
    cross.setAttribute('x2', X(x));
    cross.setAttribute('visibility', 'visible');
    const any = series.map((s) => pointAt(s, x)).find(Boolean);
    tip.replaceChildren(el('strong', { textContent: `${any?.label ?? x}${any?.projected ? ` (${projectedNote})` : ''}` }));
    for (const s of series) {
      const p = pointAt(s, x);
      const row = el('div', { className: 'row' });
      const sw = el('span', { className: 'swatch' });
      sw.style.background = s.color;
      const name = el('span');
      name.append(sw, s.shortName || s.name);
      row.append(name, el('span', { textContent: p && p.value != null ? `${formatValue(p.value)}${p.note ? ` ${p.note}` : ''}` : '–' }));
      tip.append(row);
    }
    for (const mk of markers.filter((k) => k.x === x)) tip.append(el('div', { className: 'small-note', textContent: `${mk.n}. ${mk.label}` }));
    tip.hidden = false;
    const px = (X(x) / W) * r.width;
    tip.style.left = `${Math.min(Math.max(0, px + 12), Math.max(0, r.width - tip.offsetWidth))}px`;
    tip.style.top = '8px';
  };
  const fromPointer = (clientX) => {
    const r = root.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    const x = hx.reduce((best, v) => (Math.abs(X(v) - sx) < Math.abs(X(best) - sx) ? v : best), hx[0]);
    showAt(x);
    opts.onHover?.(x);
  };
  hit.addEventListener('pointermove', (e) => fromPointer(e.clientX));
  hit.addEventListener('pointerdown', (e) => fromPointer(e.clientX));
  hit.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return; // a tap keeps its tooltip until the next tap
    hide();
    opts.onHover?.(null);
  });
  if (opts.keyboard) {
    root.setAttribute('tabindex', '0');
    root.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');
    root.addEventListener('focus', () => {
      const x = current ?? hx.at(-1);
      showAt(x);
      opts.onHover?.(x);
    });
    root.addEventListener('blur', () => {
      hide();
      opts.onHover?.(null);
    });
    root.addEventListener('keydown', (e) => {
      const i = hx.indexOf(current ?? hx.at(-1));
      const j = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: hx.length - 1 }[e.key];
      if (j == null) return;
      e.preventDefault();
      const x = hx[Math.max(0, Math.min(hx.length - 1, j))];
      showAt(x);
      opts.onHover?.(x);
    });
  }
  box.replaceChildren(root, tip);

  if (opts.tableEl) {
    const table = el('table');
    table.append(el('thead', {}, el('tr', {}, el('th', { textContent: opts.xHeading || 'Year' }), ...series.map((s) => el('th', { textContent: s.shortName || s.name })))));
    const tb = el('tbody');
    for (const x of xs) {
      const any = series.map((s) => pointAt(s, x)).find(Boolean);
      tb.append(
        el('tr', {},
          el('td', { textContent: `${any?.label ?? x}${any?.projected ? ` (${projectedNote})` : ''}` }),
          ...series.map((s) => el('td', { textContent: pointAt(s, x)?.value != null ? formatValue(pointAt(s, x).value) : '–' })),
        ),
      );
    }
    table.append(tb);
    opts.tableEl.replaceChildren(table);
  }
  return {
    highlight(x) {
      if (x == null) hide();
      else showAt(nearest(x));
    },
  };
}

/** Re-render on resize (debounced). Returns the render function for convenience. */
export function onResize(fn) {
  let t = null;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(fn, 150);
  });
}
