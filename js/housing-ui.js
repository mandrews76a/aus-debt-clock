// Housing page: the main chart (house prices against consumer prices, wages and money),
// the average home price, and the country comparison. Calculations live in housing.js.
import {
  LINES, STARTS, PERIODS, MEASURES, QUICK, QUICK_LABELS, startQuarter, rebase, compareRows, ranked,
  parseHousingState, serializeHousingState, toggle, quarterLabel, quarterX, expandSelection, nameOf,
} from './housing.js';
import { housingFinding, housingCompareFinding, growthWords } from './findings.js';
import { renderLineChart, onResize } from './linechart.js';
import { initCombo } from './combo.js';
import { flag } from './compare.js';
import { pct, aud, dateLabel } from './format.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const SVGNS = 'http://www.w3.org/2000/svg';
// Each line has its own colour and its own dash pattern, so colour is never the only clue.
const STYLE = {
  house: { color: 'var(--s1)', dash: null, width: 3, pattern: 'solid line' },
  cpi: { color: 'var(--s3)', dash: '7 4', width: 2, pattern: 'dashed line' },
  wages: { color: 'var(--s4)', dash: '2 3', width: 2, pattern: 'dotted line' },
  money: { color: 'var(--s2)', dash: '10 3 2 3', width: 2, pattern: 'dash-dot line' },
};
// End labels on narrow charts.
const SHORT = { house: 'Houses', cpi: 'Prices', wages: 'Wages', money: 'Money' };
const WIDE = { cpi: 'Prices (CPI)' };
const swatch = (k) => {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('width', '28');
  s.setAttribute('height', '10');
  s.setAttribute('aria-hidden', 'true');
  const l = document.createElementNS(SVGNS, 'line');
  for (const [a, v] of Object.entries({ x1: 0, x2: 28, y1: 5, y2: 5, stroke: STYLE[k].color, 'stroke-width': STYLE[k].width })) l.setAttribute(a, v);
  if (STYLE[k].dash) l.setAttribute('stroke-dasharray', STYLE[k].dash);
  s.append(l);
  return s;
};
/** A signed growth figure for tables and bars: "+24%", "−3.2%", "0.0%". */
export function signed(g) {
  if (g == null) return '–';
  const w = growthWords(g);
  if (w.kind === 'none') return '0%';
  return `${w.kind === 'up' ? '+' : '−'}${w.num}`;
}

/** Average growth per year, one decimal place: "+2.2%", "−0.5%", "0.0%". */
export function perYearText(v) {
  if (v == null) return '–';
  const r = Math.round(v * 1000) / 10;
  return r === 0 ? '0.0%' : `${r > 0 ? '+' : '−'}${pct(Math.abs(r))}`;
}

export function initHousing({ housing, coverage }) {
  if (!housing?.australia) {
    for (const id of ['hp-finding', 'hw-finding']) $(id).textContent = 'Data unavailable: the housing data could not be loaded.';
    $('hd-body').replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  const state = parseHousingState(location.search, housing);
  const au = housing.australia;
  const save = () => {
    const q = serializeHousingState(state);
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
  };

  // ===== main chart =====
  const lineBox = $('hp-lines');
  for (const k of LINES) {
    const L = au.lines[k];
    const b = el('button', { type: 'button', className: 'btn hp-line' });
    b.dataset.k = k;
    b.append(swatch(k), ` ${L.name}`, el('span', { className: 'visually-hidden', textContent: ` (${STYLE[k].pattern})` }));
    b.addEventListener('click', () => {
      state.off = state.off.includes(k) ? state.off.filter((x) => x !== k) : [...state.off, k];
      renderMain();
    });
    lineBox.append(b);
  }
  const startBox = $('hp-starts');
  for (const s of STARTS) {
    const q = startQuarter(au, s.key);
    const b = el('button', { type: 'button', textContent: s.key === 'earliest' ? `${s.label} (${q.slice(0, 4)})` : s.label });
    b.dataset.k = s.key;
    b.addEventListener('click', () => {
      state.start = s.key;
      renderMain();
    });
    startBox.append(b);
  }
  // Methods, breaks and sources do not change with the controls.
  $('hp-methods').replaceChildren(
    ...LINES.map((k) => {
      const L = au.lines[k];
      return el('li', {}, el('strong', { textContent: `${L.name}: ` }), `${L.source} (${L.series}; ${L.units}). Covers: ${L.coverage} ${L.method} Latest: ${quarterLabel(L.latest)}. Downloaded ${dateLabel(L.retrieved)}.`);
    }),
  );
  $('hp-breaks').replaceChildren(...au.breaks.map((b) => el('li', { textContent: `${quarterLabel(b.quarter)}: ${b.label}. ${b.detail}` })));
  $('hp-source').replaceChildren(
    `${housing.sources.bis.credit} BIS figures may be reused if the BIS is credited; this site is not endorsed by the BIS (`,
    el('a', { href: housing.sources.bis.terms, textContent: 'BIS terms of use' }),
    '). Consumer prices and wages: ABS, from RBA Tables G1 and H4. Money supply: RBA Table D1.',
  );
  const stale = LINES.filter((k) => au.lines[k].stale);
  if (stale.length) {
    $('hp-stale').textContent = `The latest download of ${stale.map((k) => au.lines[k].name.toLowerCase()).join(' and ')} failed its checks, so the last good figures are shown (last tried ${dateLabel(au.lines[stale[0]].lastAttempt)}).`;
    $('hp-stale').hidden = false;
  }

  let lastMain = null;
  function renderMain() {
    save();
    const startQ = startQuarter(au, state.start);
    const shown = LINES.filter((k) => !state.off.includes(k));
    for (const b of lineBox.children) b.setAttribute('aria-pressed', String(!state.off.includes(b.dataset.k)));
    for (const b of startBox.children) b.setAttribute('aria-pressed', String(b.dataset.k === state.start));
    const f = housingFinding(au, startQ, shown);
    $('hp-finding').textContent = f ? f.text : 'How have house prices grown?';
    const last = LINES.map((k) => au.lines[k].latest).sort().at(-1);
    $('hp-start').replaceChildren('Start: ', el('strong', { textContent: `${quarterLabel(startQ)} = 100` }), ` for every line. Latest: ${quarterLabel(last)}.`);
    const narrow = ($('hp-chart').clientWidth || 720) < 500;
    const series = shown.map((k) => {
      const pts = rebase(au.quarters, au.lines[k].values, startQ) || [];
      return {
        name: au.lines[k].name,
        endLabel: narrow ? SHORT[k] : WIDE[k] || au.lines[k].name,
        color: STYLE[k].color,
        width: STYLE[k].width,
        dash: STYLE[k].dash,
        points: pts.map((p) => ({ x: quarterX(p.quarter), label: quarterLabel(p.quarter), value: p.value })),
      };
    });
    const startX = quarterX(startQ);
    lastMain = {
      series,
      formatY: (v) => String(Math.round(v)),
      formatValue: (v) => v.toFixed(1),
      markers: au.breaks.map((b, i) => ({ x: quarterX(b.quarter), n: i + 1, label: `${b.label} (${quarterLabel(b.quarter)})` })).filter((m) => m.x >= startX),
      ariaLabel: `Line chart: ${shown.map((k) => au.lines[k].name.toLowerCase()).join(', ') || 'no lines'}, each starting at 100 in the ${quarterLabel(startQ)}. The same data is in a table under Details and sources.`,
      xHeading: 'Quarter',
      tableEl: $('hp-table'),
    };
    if (!series.length) {
      $('hp-chart').replaceChildren(el('p', { className: 'unavailable', textContent: 'No lines are turned on.' }));
      $('hp-table').replaceChildren();
      return;
    }
    renderLineChart($('hp-chart'), lastMain);
  }
  onResize(() => lastMain?.series.length && renderLineChart($('hp-chart'), lastMain));
  renderMain();

  // ===== average home price =====
  renderDwellings(housing.dwellings);

  // ===== other countries =====
  const quick = $('hw-quick');
  for (const code of QUICK) {
    if (!housing.groups[code] && !housing.countries[code]) continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: QUICK_LABELS[code] });
    b.dataset.code = code;
    b.addEventListener('click', () => select(code));
    quick.append(b);
  }
  const periods = $('hw-periods');
  for (const y of PERIODS) {
    const b = el('button', { type: 'button', textContent: y === 1 ? '1 year' : `${y} years` });
    b.dataset.y = String(y);
    b.addEventListener('click', () => {
      state.years = y;
      renderWorld();
    });
    periods.append(b);
  }
  const measures = $('hw-measures');
  for (const [k, label] of Object.entries(MEASURES)) {
    const b = el('button', { type: 'button', textContent: label });
    b.dataset.m = k;
    b.addEventListener('click', () => {
      state.measure = k;
      renderWorld();
    });
    measures.append(b);
  }
  const items = Object.entries(housing.countries)
    .filter(([c]) => c !== 'AU' && !QUICK.includes(c))
    .map(([c, x]) => ({ code: c, name: x.name, label: c === 'XM' ? 'Euro area (BIS figure; not the EU)' : `${flag(c)} ${x.name}`.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  initCombo({ input: $('hw-input'), list: $('hw-list'), items, isSelected: (c) => state.selected.includes(c), onChoose: select, idPrefix: 'hw-opt' });
  if (state.selected.some((c) => !QUICK.includes(c))) $('hw-more').open = true;

  function select(code) {
    const r = toggle(state.selected, code);
    $('hw-error').textContent = r.error || '';
    state.selected = r.selected;
    renderWorld();
  }

  function renderWorld() {
    save();
    const { selected, measure, years } = state;
    for (const b of quick.children) b.setAttribute('aria-pressed', String(selected.includes(b.dataset.code)));
    for (const b of periods.children) b.setAttribute('aria-pressed', String(Number(b.dataset.y) === years));
    for (const b of measures.children) b.setAttribute('aria-pressed', String(b.dataset.m === measure));

    const res = compareRows(housing, selected, measure, years);
    const f = housingCompareFinding(housing, res, measure, years);
    $('hw-finding').textContent = f ? f.text : 'How does Australia compare?';
    const how = MEASURES[measure].toLowerCase();
    $('hw-showing').replaceChildren(
      'Showing: ', el('strong', { textContent: `${how}, ${years === 1 ? '1 year' : `${years} years`}` }),
      res.end ? `, from the ${quarterLabel(res.start)} to the ${quarterLabel(res.end)}. Every country shown ends in the same quarter.` : '.',
    );

    // Chips: Australia always, then each selection with a remove button.
    const label = (c) => QUICK_LABELS[c] || (c === 'XM' ? 'Euro area' : nameOf(housing, c));
    const chip = (c) => {
      const li = el('li', { className: `chip${c === 'AU' ? ' au' : ''}` }, `${c === 'AU' ? `${flag('AU')} Australia` : label(c)}`);
      if (c === 'AU') li.append(' (always shown)');
      else {
        const x = el('button', { type: 'button', textContent: '✕' });
        x.setAttribute('aria-label', `Remove ${label(c)}`);
        x.addEventListener('click', () => select(c));
        li.append(x);
      }
      return li;
    };
    $('hw-chips').replaceChildren(chip('AU'), ...selected.map(chip));

    // Groups: no published figure, so members side by side.
    const notes = [];
    for (const g of selected.filter((c) => housing.groups[c])) {
      const grp = housing.groups[g];
      const missing = grp.members.filter((m) => !housing.countries[m]).map((m) => nameOf(housing, m));
      notes.push(`${grp.note} Its members are shown side by side with Australia, ranked by growth; there is no single ${grp.label} figure, and this site does not calculate an average of its own.${missing.length ? ` The BIS has no figures for ${missing.join(' or ')}.` : ''}`);
    }
    $('hw-group-note').replaceChildren(...notes.map((t) => el('p', { className: 'note', textContent: t })));

    // Bars: highest growth first; countries with no figure at the end.
    const r = ranked(res.rows);
    const noData = res.rows.filter((x) => x.total == null);
    $('hw-heading').textContent = `Total growth in house prices ${how}, ${years === 1 ? 'over 1 year' : `over ${years} years`}`;
    const span = Math.max(1e-9, ...r.order.map((x) => Math.abs(x.total)));
    $('hw-bars').replaceChildren(
      ...[...r.order, ...noData].map((x) => {
        const row = el('div', { className: `bar${x.isAustralia ? ' au' : ''}${x.total == null ? ' none' : ''}` });
        const area = el('div', { className: 'area' });
        if (x.total != null) {
          const b = el('div', { className: `b${x.total < 0 ? ' neg' : ''}` });
          b.style.width = `calc((100% - 6rem) * ${(Math.abs(x.total) / span).toFixed(4)})`;
          b.setAttribute('aria-hidden', 'true');
          area.append(b);
        }
        area.append(el('span', { className: 'v', textContent: x.total == null ? `No data: ${x.reason}` : signed(x.total) }));
        row.append(el('span', { className: 'lbl', textContent: x.code === 'XM' ? 'Euro area' : x.name }), area);
        return row;
      }),
    );
    if (r.rank && r.of > 2) $('hw-bars').append(el('p', { className: 'small-note', textContent: `Australia ranks ${r.rank} of the ${r.of} countries shown with a figure.` }));

    // Table: total and average per year.
    const table = el('table');
    table.append(el('caption', { textContent: `House price growth ${how}: total over ${years === 1 ? '1 year' : `${years} years`}, and the average per year (compounded)` }));
    table.append(el('thead', {}, el('tr', {}, ...['Country', 'Total', 'Per year'].map((t) => el('th', { scope: 'col', textContent: t })))));
    const tb = el('tbody');
    for (const x of [...r.order, ...noData]) {
      const tr = el('tr', { className: x.isAustralia ? 'au' : '' });
      tr.append(el('th', { scope: 'row', textContent: x.code === 'XM' ? 'Euro area' : x.name }), el('td', { textContent: signed(x.total) }), el('td', { textContent: perYearText(x.perYear) }));
      tb.append(tr);
    }
    table.append(tb);
    $('hw-table').replaceChildren(table);

    // What each series covers.
    const codes = expandSelection(housing, selected).filter((c) => housing.countries[c]);
    $('hw-coverage').replaceChildren(
      ...codes.map((c) => {
        const cv = coverage?.countries?.[c];
        const name = c === 'XM' ? 'Euro area' : nameOf(housing, c);
        if (!cv) return el('li', {}, el('strong', { textContent: `${name}: ` }), 'Not described in the BIS documentation.');
        return el('li', {}, el('strong', { textContent: `${name}: ` }), `${cv.compilation.join('; ')}. Source: ${cv.sources}.`);
      }),
    );
    $('hw-source').replaceChildren(
      `${housing.sources.bis.credit} Series Q:XX:R:628 (after inflation) and Q:XX:N:628 (before inflation), index 2010 = 100. Coverage notes: `,
      el('a', { href: coverage?.url || housing.sources.bis.documentation, textContent: `BIS data documentation${coverage?.documentDate ? ` (${dateLabel(coverage.documentDate)})` : ''}` }),
      `. Downloaded ${dateLabel(housing.generatedAt)}. `,
      el('a', { href: housing.sources.bis.terms, textContent: 'BIS terms of use' }),
      '.',
    );
  }
  renderWorld();
}

/** Average home price: shown only when the figures and their reuse terms are confirmed. */
export function renderDwellings(d) {
  const body = $('hd-body');
  if (!d || d.status !== 'ok') {
    body.replaceChildren(
      el('p', { className: 'unavailable', textContent: 'Data unavailable.' }),
      el('p', { className: 'small-note', textContent: d?.reason || 'The figures could not be loaded.' }),
    );
    $('hd-source').textContent = 'Source when available: Australian Bureau of Statistics, Total Value of Dwellings (quarterly).';
    return;
  }
  const ch = (v, when) => (v == null ? `no figure for the change over the ${when}` : v === 0 ? `no change over the ${when}` : `${v > 0 ? 'up' : 'down'} ${aud(Math.abs(v))} over the ${when}`);
  const states = [...d.states].filter((s) => s.mean != null).sort((a, b) => b.mean - a.mean);
  const max = Math.max(...states.map((s) => s.mean));
  body.replaceChildren(
    el('p', { className: 'money-big', textContent: aud(d.mean) }),
    el('p', { textContent: `Average value of all homes in Australia, ${quarterLabel(d.quarter)}: ${ch(d.changeQuarter, 'quarter')}, ${ch(d.changeYear, 'year')}.${d.preliminary ? ' Preliminary: the latest figures get revised.' : ''}` }),
    el('h3', { className: 'chart-title', textContent: 'States and territories, highest first' }),
    el('div', { className: 'bars' }, ...states.map((s) => {
      const b = el('div', { className: 'b' });
      b.style.width = `calc((100% - 7rem) * ${(s.mean / max).toFixed(4)})`;
      b.setAttribute('aria-hidden', 'true');
      return el('div', { className: 'bar' }, el('span', { className: 'lbl', textContent: s.name }), el('div', { className: 'area' }, b, el('span', { className: 'v', textContent: aud(s.mean) })));
    })),
  );
  $('hd-source').replaceChildren(`Source: ${d.source}. `, el('a', { href: d.sourceUrl, textContent: 'ABS release' }), '.');
}
