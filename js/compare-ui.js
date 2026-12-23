import {
  PRESETS, PRESET_LABELS, MAX_SELECTED, projFrom, parseState, serializeState, toggleSelection,
  barRows, lineSeries, summarySentence, groupMembers, groupNote, defaultYear, yearStatus, formatValue,
  displayName, flag, valueAt,
} from './compare.js';
import { pct, aud, dateLabel } from './format.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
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

export function initCompare({ imf, fx, federal }) {
  const section = $('compare');
  if (!imf || !fx) {
    section.querySelector('#compare-summary').textContent = 'Data unavailable: the international data could not be loaded.';
    return;
  }
  const PROJECTION_FROM = projFrom(imf);
  const state = parseState(location.search, imf);
  if (state.year == null) state.year = defaultYear(imf, state.measure);
  // Colour follows the entity: assigned when first selected and kept until removed.
  const colorOf = new Map([['AUS', COLORS[0]]]);
  const assignColors = () => {
    for (const c of [...colorOf.keys()]) if (c !== 'AUS' && !state.selected.includes(c)) colorOf.delete(c);
    for (const c of state.selected) {
      if (!colorOf.has(c)) colorOf.set(c, COLORS.find((col) => ![...colorOf.values()].includes(col)) || COLORS[5]);
    }
  };

  // ----- basis note (federal vs general government) -----
  const au = valueAt(imf, fx, 'debt', 'AUS', PROJECTION_FROM);
  const fedPct = federal?.figures?.grossDebtForecast?.pctGdp ?? null;
  $('compare-basis').textContent =
    `These comparisons use IMF "general government" figures, which add up federal, state and local government for every country. ` +
    `That is why Australia shows ${au != null ? pct(au) : 'a higher figure'} of its economy here (IMF, ${PROJECTION_FROM}), ` +
    `compared with ${fedPct != null ? pct(fedPct) : 'a lower figure'} for federal gross debt alone (MYEFO forecast for 30 June 2027).`;

  // ----- measure + year selects -----
  const measureSel = $('measure-select');
  for (const [k, m] of Object.entries(imf.measures)) measureSel.append(el('option', { value: k, textContent: m.label }));
  const yearSel = $('year-select');
  const fillYears = () => {
    yearSel.replaceChildren(
      ...imf.years
        .filter((y) => valueAt(imf, fx, state.measure, 'AUS', y) != null)
        .reverse()
        .map((y) => el('option', { value: String(y), textContent: y >= PROJECTION_FROM ? `${y} (IMF projection)` : String(y) })),
    );
    if (![...yearSel.options].some((o) => Number(o.value) === state.year)) state.year = defaultYear(imf, state.measure);
    yearSel.value = String(state.year);
  };
  measureSel.addEventListener('change', () => {
    state.measure = measureSel.value;
    state.year = defaultYear(imf, state.measure);
    render();
  });
  yearSel.addEventListener('change', () => {
    state.year = Number(yearSel.value);
    render();
  });

  // ----- presets -----
  const presets = $('presets');
  for (const code of PRESETS) {
    if (!imf.entities[code]) continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: PRESET_LABELS[code] });
    b.dataset.code = code;
    b.addEventListener('click', () => select(code));
    presets.append(b);
  }

  const errorEl = $('compare-error');
  function select(code) {
    const r = toggleSelection(state.selected, code);
    errorEl.textContent = r.error || '';
    state.selected = r.selected;
    render();
  }

  // ----- searchable picker (ARIA combobox) -----
  const input = $('country-input');
  const list = $('country-list');
  const countries = Object.entries(imf.entities)
    .filter(([c, e]) => e.type === 'country' && c !== 'AUS' && imf.series.debt[c]?.some((v) => v != null))
    .map(([c, e]) => ({ code: c, name: e.name, flag: flag(e.iso2) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  let active = -1;
  let matches = [];
  const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const closeList = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const openList = () => {
    const q = norm(input.value.trim());
    matches = countries.filter((c) => !q || norm(c.name).includes(q)).slice(0, 50);
    list.replaceChildren(
      ...(matches.length
        ? matches.map((c, i) => {
            const li = el('li', { id: `opt-${c.code}`, textContent: `${c.flag} ${c.name}`.trim() });
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', String(i === active));
            if (state.selected.includes(c.code)) li.append(' ✓');
            li.addEventListener('mousedown', (e) => {
              e.preventDefault();
              choose(i);
            });
            return li;
          })
        : [el('li', { className: 'disabled', textContent: 'No matching country' })]),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const highlight = (i) => {
    active = Math.max(0, Math.min(matches.length - 1, i));
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === active)));
    const li = list.children[active];
    if (li) {
      input.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView({ block: 'nearest' });
    }
  };
  const choose = (i) => {
    const c = matches[i];
    if (!c) return;
    select(c.code);
    input.value = '';
    closeList();
  };
  input.addEventListener('input', () => {
    active = -1;
    openList();
  });
  input.addEventListener('focus', openList);
  input.addEventListener('blur', () => setTimeout(closeList, 100));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (list.hidden) openList();
      highlight(active + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(active - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active >= 0 ? active : 0);
    } else if (e.key === 'Escape') {
      closeList();
    }
  });

  // ----- "Compare" links elsewhere on the page -----
  for (const a of document.querySelectorAll('[data-compare]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      state.measure = a.dataset.compare;
      state.year = defaultYear(imf, state.measure);
      render();
      section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      section.focus({ preventScroll: true });
    });
  }

  // ----- render -----
  function render() {
    assignColors();
    measureSel.value = state.measure;
    fillYears();
    const { measure, year, selected } = state;
    history.replaceState(null, '', `?${serializeState(state, location.search)}${location.hash}`);

    for (const b of presets.children) b.setAttribute('aria-pressed', String(selected.includes(b.dataset.code)));

    // chips
    const chip = (code) => {
      const e = imf.entities[code];
      const li = el('li', { className: `chip${code === 'AUS' ? ' au' : ''}` });
      li.append(`${flag(e.iso2)} ${displayName(imf, code)}`.trim());
      if (code === 'AUS') li.append(' (always shown)');
      else {
        const x = el('button', { type: 'button', textContent: '✕' });
        x.setAttribute('aria-label', `Remove ${displayName(imf, code)}`);
        x.addEventListener('click', () => select(code));
        li.append(x);
      }
      return li;
    };
    $('chips').replaceChildren(chip('AUS'), ...selected.map(chip));

    $('compare-summary').textContent = summarySentence(imf, fx, measure, year, selected);

    // group notes
    const notes = selected.map((c) => groupNote(imf, measure, year, c)).filter(Boolean);
    const extra = [];
    if (measure === 'perPerson') extra.push(`Converted from US dollars at A$1 = US$${fx.usdPerAud} (RBA, ${dateLabel(fx.asAt)}). Group figures are total debt divided by total population.`);
    if (measure === 'interest') extra.push(`Interest data comes from the IMF Public Finances in Modern History database, which currently ends in ${defaultYear(imf, 'interest')}. Group figures are our calculation.`);
    if (measure === 'balance') extra.push('A negative figure is a deficit (spending more than revenue); a positive figure is a surplus.');
    if (measure === 'net') extra.push('Net debt is gross debt minus financial assets such as cash, deposits and loans owed to the government. The IMF has no net debt figure for some countries.');
    $('group-notes').replaceChildren(...[...extra, ...notes].map((t) => el('p', { className: 'note', textContent: t })));

    // bars
    $('bar-heading').textContent = `${imf.measures[measure].label}, ${year} (${yearStatus(year, imf)})`;
    const rows = barRows(imf, fx, measure, year, selected);
    const vals = rows.filter((r) => r.value != null).map((r) => r.value);
    const lo = Math.min(0, ...vals);
    const hi = Math.max(0, ...vals);
    const span = hi - lo || 1;
    $('compare-bars').replaceChildren(
      ...rows.map((r) => {
        const row = el('div', { className: `bar${r.isAustralia ? ' au' : ''}${r.value == null ? ' none' : ''}` });
        const area = el('div', { className: 'area' });
        if (r.value != null) {
          const b = el('div', { className: 'b' });
          // leave 7.5rem beside the longest bar for its value label
          b.style.width = `calc((100% - 7.5rem) * ${(Math.abs(r.value) / span).toFixed(4)})`;
          b.setAttribute('aria-hidden', 'true');
          area.append(b);
        }
        area.append(el('span', { className: 'v', textContent: r.value == null ? `No data for ${year}` : formatValue(measure, r.value) }));
        row.append(el('span', { className: 'lbl', textContent: r.name }), area);
        return row;
      }),
    );

    // members
    const groups = selected.filter((c) => imf.entities[c].type === 'group');
    $('members-area').replaceChildren(
      ...groups.map((g) => {
        const d = el('details');
        d.append(el('summary', { textContent: `Show members of ${displayName(imf, g)} (${imf.entities[g].members.length})` }));
        d.addEventListener('toggle', () => {
          if (!d.open || d.dataset.built === `${measure}-${year}`) return;
          d.dataset.built = `${measure}-${year}`;
          const m = groupMembers(imf, fx, measure, year, g);
          const ol = el('ol', { className: 'members' });
          for (const x of m.ranked) {
            const li = el('li', { textContent: `${flag(x.iso2)} ${x.name}: ${formatValue(measure, x.value)}${x.outsider ? ' (not a member)' : ''}` });
            if (x.code === 'AUS') li.className = 'au';
            ol.append(li);
          }
          d.replaceChildren(d.firstChild, el('p', { textContent: m.rankText }), ol);
          if (m.noData.length) d.append(el('p', { className: 'small-note', textContent: `No data for ${year}: ${m.noData.map((x) => x.name).join(', ')}.` }));
        });
        return d;
      }),
    );

    renderLines(lineSeries(imf, fx, measure, selected));
    $('compare-source').textContent = `Source: IMF DataMapper, ${imf.release}${measure === 'net' ? ` and ${imf.sources.net.source}` : ''}${measure === 'interest' ? ` and ${imf.sources.interest.source}` : ''}. Figures from ${PROJECTION_FROM} onwards are IMF projections (dashed lines). Data downloaded ${dateLabel(imf.generatedAt)}.`;
  }

  // ----- line chart (SVG) -----
  let lastSeries = null;
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => lastSeries && renderLines(lastSeries), 150);
  });
  function renderLines(series) {
    lastSeries = series;
    const box = $('line-chart');
    const { measure } = state;
    const all = series.flatMap((s) => s.points);
    const legend = $('line-legend');
    legend.replaceChildren(
      ...series.map((s) => {
        const li = el('li');
        const sw = el('span', { className: 'swatch' });
        sw.style.background = colorOf.get(s.code);
        li.append(sw, s.name + (s.points.length ? '' : ' (no data)'));
        return li;
      }),
      (() => {
        const li = el('li');
        li.append(el('span', { className: 'dash' }), 'IMF projection');
        return li;
      })(),
    );
    if (!all.length) {
      box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable for this measure.' }));
      $('line-table').replaceChildren();
      return;
    }
    // Draw at the container's real width so text stays 12px on phones.
    const W = Math.max(280, Math.round(box.clientWidth || 720));
    const H = Math.round(Math.max(240, Math.min(340, W * 0.55)));
    const m = { l: 48, r: W < 500 ? 84 : 110, t: 12, b: 28 };
    const years = [...new Set(all.map((p) => p.year))].sort((a, b) => a - b);
    const x0 = years[0], x1 = years.at(-1);
    let y0 = Math.min(0, ...all.map((p) => p.value));
    let y1 = Math.max(...all.map((p) => p.value));
    const step = niceStep((y1 - y0) / 5);
    y0 = Math.floor(y0 / step) * step;
    y1 = Math.ceil(y1 / step) * step || step;
    const X = (yr) => m.l + ((yr - x0) / Math.max(1, x1 - x0)) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);
    const fmtAxis = (v) => (measure === 'perPerson' ? `$${Math.round(v / 1000)}k` : `${v}%`);

    const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Line chart of ${imf.measures[measure].label} from ${x0} to ${x1}. The same data is available as a table below.` });
    const grid = svg('g', { class: 'grid axis' });
    for (let v = y0; v <= y1 + 1e-9; v += step) {
      grid.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }));
      const t = svg('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' });
      t.textContent = fmtAxis(+v.toFixed(2));
      grid.append(t);
    }
    const xStep = W < 500 ? 10 : 5;
    for (let yr = Math.ceil(x0 / xStep) * xStep; yr <= x1; yr += xStep) {
      const t = svg('text', { x: X(yr), y: H - 8, 'text-anchor': 'middle' });
      t.textContent = String(yr);
      grid.append(t);
    }
    root.append(grid);
    if (y0 < 0) root.append(svg('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: 'var(--text-3)' }));
    // projection boundary
    if (PROJECTION_FROM > x0 && PROJECTION_FROM <= x1) {
      root.append(svg('line', { x1: X(PROJECTION_FROM - 1), x2: X(PROJECTION_FROM - 1), y1: m.t, y2: H - m.b, stroke: 'var(--border)', 'stroke-dasharray': '2 4' }));
    }
    const labels = [];
    for (const s of series) {
      if (!s.points.length) continue;
      const col = colorOf.get(s.code);
      const w = s.code === 'AUS' ? 3 : 2;
      const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.year).toFixed(1)},${Y(p.value).toFixed(1)}`).join('');
      const hist = s.points.filter((p) => !p.projected);
      const proj = s.points.filter((p) => p.year >= PROJECTION_FROM - 1);
      if (hist.length) root.append(svg('path', { d: path(hist), fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linejoin': 'round' }));
      if (proj.length > 1) root.append(svg('path', { d: path(proj), fill: 'none', stroke: col, 'stroke-width': w, 'stroke-dasharray': '6 5' }));
      const last = s.points.at(-1);
      labels.push({ y: Y(last.value), x: X(last.year), text: s.name.replace(/ \(.*\)$/, ''), col });
    }
    // end labels, nudged apart so they do not overlap
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    for (const l of labels) {
      const t = svg('text', { x: l.x + 8, y: l.y + 4, class: 'end-label', fill: l.col, style: `fill:${l.col}` });
      const maxChars = W < 500 ? 9 : 14;
      t.textContent = l.text.length > maxChars ? l.text.slice(0, maxChars - 1) + '…' : l.text;
      root.append(t);
    }
    // hover crosshair + tooltip
    const cross = svg('line', { y1: m.t, y2: H - m.b, stroke: 'var(--text-3)', visibility: 'hidden' });
    root.append(cross);
    const hit = svg('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
    root.append(hit);
    const tip = el('div', { className: 'tooltip', hidden: true });
    const show = (clientX) => {
      const r = root.getBoundingClientRect();
      const sx = ((clientX - r.left) / r.width) * W;
      const yr = Math.round(x0 + ((sx - m.l) / (W - m.l - m.r)) * (x1 - x0));
      if (yr < x0 || yr > x1) return;
      cross.setAttribute('x1', X(yr));
      cross.setAttribute('x2', X(yr));
      cross.setAttribute('visibility', 'visible');
      tip.replaceChildren(el('strong', { textContent: `${yr}${yr >= PROJECTION_FROM ? ' (IMF projection)' : ''}` }));
      for (const s of series) {
        const p = s.points.find((q) => q.year === yr);
        const row = el('div', { className: 'row' });
        const sw = el('span', { className: 'swatch' });
        sw.style.background = colorOf.get(s.code);
        const name = el('span');
        name.append(sw, s.name.replace(/ \(.*\)$/, ''));
        row.append(name, el('span', { textContent: p ? formatValue(measure, p.value) : '–' }));
        tip.append(row);
      }
      tip.hidden = false;
      const px = (X(yr) / W) * r.width;
      tip.style.left = `${Math.min(Math.max(0, px + 12), r.width - tip.offsetWidth)}px`;
      tip.style.top = '8px';
    };
    hit.addEventListener('pointermove', (e) => show(e.clientX));
    hit.addEventListener('pointerleave', () => {
      tip.hidden = true;
      cross.setAttribute('visibility', 'hidden');
    });
    box.replaceChildren(root, tip);

    // table view
    const table = el('table');
    const head = el('tr', {}, el('th', { textContent: 'Year' }), ...series.map((s) => el('th', { textContent: s.name.replace(/ \(.*\)$/, '') })));
    table.append(el('thead', {}, head));
    const tb = el('tbody');
    for (const yr of years) {
      tb.append(
        el('tr', {},
          el('td', { textContent: `${yr}${yr >= PROJECTION_FROM ? ' (proj.)' : ''}` }),
          ...series.map((s) => el('td', { textContent: formatValue(measure, s.points.find((p) => p.year === yr)?.value ?? null) })),
        ),
      );
    }
    table.append(tb);
    $('line-table').replaceChildren(table);
  }

  render();
}

function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
