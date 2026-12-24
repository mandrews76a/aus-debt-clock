import {
  PRESETS, PRESET_LABELS, MAX_SELECTED, projFrom, parseState, serializeState, toggleSelection,
  barRows, lineSeries, summarySentence, groupMembers, groupNote, defaultYear, yearStatus, formatValue,
  displayName, flag, valueAt,
} from './compare.js';
import { pct, dateLabel } from './format.js';
import { compareFinding } from './findings.js';
import { renderLineChart, onResize } from './linechart.js';

const $ = (id) => document.getElementById(id);
// Quick buttons: G7, G20, EU, USA, UK and New Zealand.
const QUICK = ['MAE', 'G20', 'EU', 'USA', 'GBR', 'NZL'];
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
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

  // ----- presets: the six most used as quick buttons, the rest under "More options" -----
  const presets = $('presets');
  const presetsMore = $('presets-more');
  for (const code of PRESETS) {
    if (!imf.entities[code]) continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: PRESET_LABELS[code] });
    b.dataset.code = code;
    b.addEventListener('click', () => select(code));
    (QUICK.includes(code) ? presets : presetsMore).append(b);
  }
  // Arriving with settings that live under "More options": open it, so they can be seen.
  const more = $('compare-more');
  if (state.measure !== 'debt' || state.year !== defaultYear(imf, state.measure) || state.selected.some((c) => !QUICK.includes(c))) more.open = true;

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

  // ----- render -----
  function render() {
    assignColors();
    measureSel.value = state.measure;
    fillYears();
    const { measure, year, selected } = state;
    // Only the comparison's own settings go in the address (other pages keep theirs).
    history.replaceState(null, '', `${location.pathname}?${serializeState(state)}${location.hash}`);

    for (const b of [...presets.children, ...presetsMore.children]) b.setAttribute('aria-pressed', String(selected.includes(b.dataset.code)));
    const f = compareFinding(imf, fx, measure, year, selected);
    $('compare-finding').textContent = f ? f.text : 'How does Australia compare?';
    $('compare-showing').replaceChildren('Showing: ', el('strong', { textContent: imf.measures[measure].label }), `, ${year} (${yearStatus(year, imf)}). Change the measure or year under More options.`);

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

  // ----- line chart -----
  let lastSeries = null;
  onResize(() => lastSeries && renderLines(lastSeries));
  function renderLines(series) {
    lastSeries = series;
    const { measure } = state;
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
    renderLineChart($('line-chart'), {
      series: series.map((s) => ({
        name: s.name,
        shortName: s.name.replace(/ \(.*\)$/, ''),
        color: colorOf.get(s.code),
        width: s.code === 'AUS' ? 3 : 2,
        points: s.points.map((p) => ({ x: p.year, label: String(p.year), value: p.value, projected: p.projected })),
      })),
      formatY: (v) => (measure === 'perPerson' ? `$${Math.round(v / 1000)}k` : `${v}%`),
      formatValue: (v) => formatValue(measure, v),
      projectionFrom: PROJECTION_FROM,
      projectedNote: 'IMF projection',
      ariaLabel: `Line chart of ${imf.measures[measure].label} over time. The same data is available as a table below.`,
      tableEl: $('line-table'),
    });
  }

  render();
}

