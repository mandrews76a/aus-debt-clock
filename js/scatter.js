// Small dependency-free SVG scatter chart. Each dot shows its label on hover, tap or
// keyboard focus: the chart takes focus as one stop, and the arrow keys move between dots.
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/**
 * opts: {
 *   points: [{ x, y, text, name? }]  text = full tooltip text; name = direct label beside the dot
 *   xLabel, yLabel, ariaLabel, format(v)
 *   color
 * }
 * Both axes use the same scale, so equal growth rates sit on the diagonal.
 */
export function renderScatter(box, opts) {
  const { points, format, color = 'var(--s2)' } = opts;
  if (!points.length) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  const W = Math.max(280, Math.round(box.clientWidth || 600));
  const H = Math.round(Math.min(W, 420));
  const m = { l: 52, r: 16, t: 14, b: 44 };
  const vals = points.flatMap((p) => [p.x, p.y]);
  let lo = Math.min(0, ...vals);
  let hi = Math.max(0, ...vals);
  const step = niceStep((hi - lo) / 5);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step || step;
  const X = (v) => m.l + ((v - lo) / (hi - lo)) * (W - m.l - m.r);
  const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', tabindex: '0', 'aria-label': `${opts.ariaLabel} Use the arrow keys to move between dots.` });
  const grid = svg('g', { class: 'grid axis' });
  for (let v = lo; v <= hi + 1e-9; v += step) {
    const t = +v.toFixed(2);
    grid.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }));
    grid.append(svg('line', { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b }));
    const ty = svg('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end' });
    ty.textContent = format(t);
    const tx = svg('text', { x: X(t), y: H - m.b + 16, 'text-anchor': 'middle' });
    tx.textContent = format(t);
    grid.append(ty, tx);
  }
  const xl = svg('text', { x: (m.l + W - m.r) / 2, y: H - 6, 'text-anchor': 'middle', class: 'axis-title' });
  xl.textContent = opts.xLabel;
  const yl = svg('text', { x: 12, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', class: 'axis-title', transform: `rotate(-90 12 ${(m.t + H - m.b) / 2})` });
  yl.textContent = opts.yLabel;
  root.append(grid, xl, yl);
  if (lo < 0) {
    root.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: 'var(--text-3)' }));
    root.append(svg('line', { x1: X(0), x2: X(0), y1: m.t, y2: H - m.b, stroke: 'var(--text-3)' }));
  }

  const tip = el('div', { className: 'tooltip', hidden: true });
  const live = el('p', { className: 'visually-hidden' });
  live.setAttribute('aria-live', 'polite');
  const ring = svg('circle', { r: 9, fill: 'none', stroke: 'var(--text)', 'stroke-width': 2, visibility: 'hidden' });
  let active = -1;
  const show = (i) => {
    active = i;
    const p = points[i];
    ring.setAttribute('cx', X(p.x));
    ring.setAttribute('cy', Y(p.y));
    ring.setAttribute('visibility', 'visible');
    tip.textContent = p.text;
    tip.hidden = false;
    const r = root.getBoundingClientRect();
    const px = (X(p.x) / W) * r.width;
    const py = (Y(p.y) / H) * r.height;
    tip.style.left = `${Math.min(Math.max(0, px + 12), Math.max(0, r.width - tip.offsetWidth))}px`;
    tip.style.top = `${Math.max(0, py - tip.offsetHeight - 12)}px`;
    live.textContent = p.text;
  };
  const hide = () => {
    tip.hidden = true;
    ring.setAttribute('visibility', 'hidden');
  };

  // Dots: 2px surface ring so overlapping dots stay distinct; a larger invisible target for touch.
  points.forEach((p) => {
    root.append(svg('circle', { cx: X(p.x), cy: Y(p.y), r: 4.5, fill: color, stroke: 'var(--surface)', 'stroke-width': 2 }));
  });
  // Direct labels: to the left of dots near the right edge, nudged apart so they never overlap.
  const labels = points.filter((p) => p.name).map((p) => {
    const left = X(p.x) > W * 0.6;
    return { p, left, x: X(p.x) + (left ? -9 : 9), y: Y(p.y) + 4, w: p.name.length * 7 };
  }).sort((a, b) => a.y - b.y);
  const placed = [];
  for (const l of labels) {
    const box = () => (l.left ? [l.x - l.w, l.x] : [l.x, l.x + l.w]);
    let guard = 0;
    while (guard++ < 20 && placed.some((o) => Math.abs(o.y - l.y) < 14 && box()[0] < o.box[1] && o.box[0] < box()[1])) l.y += 14;
    placed.push({ y: l.y, box: box() });
    const t = svg('text', { x: l.x, y: l.y, class: 'end-label', 'text-anchor': l.left ? 'end' : 'start' });
    t.textContent = l.p.name;
    root.append(t);
  }
  points.forEach((p, i) => {
    const hit = svg('circle', { cx: X(p.x), cy: Y(p.y), r: 12, fill: 'transparent' });
    hit.addEventListener('pointerenter', () => show(i));
    hit.addEventListener('pointerdown', () => show(i));
    hit.addEventListener('pointerleave', hide);
    root.append(hit);
  });
  root.append(ring);
  root.addEventListener('focus', () => show(active < 0 ? 0 : active));
  root.addEventListener('blur', hide);
  root.addEventListener('keydown', (e) => {
    const n = points.length;
    if (['ArrowRight', 'ArrowUp'].includes(e.key)) show((active + 1) % n);
    else if (['ArrowLeft', 'ArrowDown'].includes(e.key)) show((active - 1 + n) % n);
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(n - 1);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
  });
  box.replaceChildren(root, tip, live);
}

/** Tiny two-line chart for the compare view (decorative; the row text carries the numbers). */
export function miniChart(series, { width = 160, height = 44 } = {}) {
  const vals = series.flatMap((s) => s.values).filter((v) => v != null);
  const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true', class: 'mini' });
  if (!vals.length) return root;
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const n = Math.max(...series.map((s) => s.values.length));
  const X = (i) => 2 + (i / Math.max(1, n - 1)) * (width - 4);
  const Y = (v) => 2 + (1 - (v - lo) / (hi - lo || 1)) * (height - 4);
  if (lo < 0) root.append(svg('line', { x1: 0, x2: width, y1: Y(0), y2: Y(0), stroke: 'var(--border)' }));
  for (const s of series) {
    const d = s.values.map((v, i) => (v == null ? '' : `${i && s.values[i - 1] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join('');
    root.append(svg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 1.5, ...(s.dash ? { 'stroke-dasharray': s.dash } : {}) }));
  }
  return root;
}
