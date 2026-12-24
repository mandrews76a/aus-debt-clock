// Money supply section: Australian headline figures, measure switch, nested diagram,
// growth chart and comparison with other countries.
import {
  AU_MEASURES, COMPARE_MEASURES, COMPARE_ORDER, GROUP_KEYS, auHeadline, auGrowthPoints, auBreaks,
  compareRows, groupRows, monthLabel, totalWords, parseMoneyState, serializeMoneyState,
} from './money.js';
import { pct, aud } from './format.js';
import { renderLineChart, onResize } from './linechart.js';
import { renderExplainer } from './explainer.js';
import { keepOnly, MONEY_PAGE_KEYS } from './url.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const AU_EXPLAINER = { currency: 'au-currency', base: 'au-base', m1: 'au-m1', m3: 'au-m3', broad: 'au-broad' };
const signed = (v) => (v == null ? 'Data unavailable' : `${v < 0 ? '−' : ''}${pct(Math.abs(v))}`);

export function initMoney({ money, imf, pop, explainers, data }) {
  const section = $('money');
  if (!money?.australia) {
    $('mh-growth').textContent = 'Data unavailable';
    $('mh-growth').classList.add('unavailable');
    return;
  }
  const ctx = { imf, pop };
  const state = parseMoneyState(location.search, money);
  let group = null;

  // ----- explainers for every measure (Australian measures, then each country's own) -----
  const list = $('money-explainers');
  for (const k of AU_MEASURES) {
    const host = el('div', { className: 'ex-item' });
    host.dataset.measure = k;
    host.append(el('h4', { textContent: money.australia.series[k].name }));
    const ex = el('div');
    host.append(ex);
    renderExplainer(ex, AU_EXPLAINER[k], explainers, data);
    list.append(host);
  }
  const clist = $('country-explainers');
  for (const code of COMPARE_ORDER) {
    const c = money.countries[code];
    if (!c?.explainer) continue;
    const host = el('div', { className: 'ex-item' });
    host.append(el('h4', { textContent: `${c.name}: ${c.localName}` }));
    const ex = el('div');
    host.append(ex);
    renderExplainer(ex, c.explainer, explainers, data);
    clist.append(host);
  }
  for (const key of ['m2', 'm3']) {
    const host = el('div', { className: 'ex-item' });
    host.append(el('h4', { textContent: explainers.items[key].title }));
    const ex = el('div');
    host.append(ex);
    renderExplainer(ex, key, explainers, data);
    $('generic-explainers').append(host);
  }

  // ----- Australian measure switch -----
  const seg = $('money-measures');
  for (const k of AU_MEASURES) {
    const b = el('button', { type: 'button', textContent: money.australia.series[k].name });
    b.dataset.m = k;
    b.addEventListener('click', () => {
      state.auMeasure = k;
      renderAu();
      saveUrl();
    });
    seg.append(b);
  }

  const renderAu = () => {
    const k = state.auMeasure;
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.m === k));
    const h = auHeadline(money, k, ctx);
    $('mh-label').textContent = `${h.name}: growth over the 12 months to ${monthLabel(h.month)}`;
    $('mh-growth').textContent = signed(h.growth);
    $('mh-method').textContent = h.growthMethod === 'official'
      ? `Official RBA growth rate (Table D1), ${h.seasonal.toLowerCase()}, adjusted for breaks in the series.`
      : `Calculated from the RBA's monthly totals (Table D3), ${h.seasonal.toLowerCase()}. Not adjusted for breaks in the series.`;
    $('mh-gdp').textContent = h.pctGdp == null ? 'Data unavailable' : pct(h.pctGdp);
    $('mh-person').textContent = h.perPerson == null ? 'Data unavailable' : aud(Math.round(h.perPerson / 10) * 10);
    $('mh-total').textContent = `Total: ${totalWords(h.total)} at the end of ${monthLabel(h.month)}. Monthly figure: it does not tick like the debt clock.`;
    const stale = $('mh-stale');
    stale.hidden = !h.stale;
    if (h.stale) stale.textContent = `The latest update could not be completed. These are the last good figures, for ${monthLabel(h.month)}.`;
    renderExplainer($('mh-explainer'), AU_EXPLAINER[k], explainers, data);
    for (const box of section.querySelectorAll('.nest [data-m]')) box.classList.toggle('is-selected', box.dataset.m === k);
    for (const item of list.children) item.classList.toggle('is-selected', item.dataset.measure === k);
    renderChart();
  };

  const renderChart = () => {
    const k = state.auMeasure;
    const name = money.australia.series[k].name;
    const markers = auBreaks(money, k);
    $('mg-heading').textContent = `${name}: growth over 12 months, since 2000`;
    renderLineChart($('money-chart'), {
      series: [{ name, color: 'var(--s2)', points: auGrowthPoints(money, k) }],
      formatY: (v) => `${v}%`,
      formatValue: signed,
      markers,
      xHeading: 'Month',
      tableEl: $('money-table'),
      ariaLabel: `Line chart of 12-month growth in ${name} since 2000. A table version follows.`,
    });
    $('money-breaks').replaceChildren(...markers.map((m) => el('li', { textContent: `${m.label}. ${m.detail}` })));
    $('money-breaks').hidden = !markers.length;
  };
  onResize(renderChart);

  // ----- comparison -----
  const sel = $('mc-measure');
  for (const [k, m] of Object.entries(COMPARE_MEASURES)) sel.append(el('option', { value: k, textContent: m.label }));
  sel.value = state.measure;
  sel.addEventListener('change', () => {
    state.measure = sel.value;
    renderCompare();
    saveUrl();
  });
  const cbox = $('mc-countries');
  for (const code of COMPARE_ORDER) {
    const c = money.countries[code];
    if (!c) continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: `${c.name} (${c.localName})` });
    b.dataset.code = code;
    b.addEventListener('click', () => {
      const i = state.selected.indexOf(code);
      if (i >= 0) state.selected.splice(i, 1);
      else state.selected.push(code);
      state.selected.sort((a, z) => COMPARE_ORDER.indexOf(a) - COMPARE_ORDER.indexOf(z));
      renderCompare();
      saveUrl();
    });
    cbox.append(b);
  }
  const gbox = $('mc-groups');
  for (const g of GROUP_KEYS) {
    const b = el('button', { type: 'button', className: 'btn', textContent: `${money.groups[g].name}: show members` });
    b.dataset.group = g;
    b.addEventListener('click', () => {
      group = group === g ? null : g;
      renderCompare();
    });
    gbox.append(b);
  }

  const renderCompare = () => {
    const m = state.measure;
    for (const b of cbox.children) b.setAttribute('aria-pressed', String(state.selected.includes(b.dataset.code)));
    for (const b of gbox.children) b.setAttribute('aria-pressed', String(b.dataset.group === group));
    const { month, rows } = compareRows(money, state.selected, m, ctx);
    $('mc-month').textContent = month
      ? `${COMPARE_MEASURES[m].label}, ${monthLabel(month)}: the latest month available for every country shown.`
      : 'Data unavailable.';
    $('mc-bars').replaceChildren(...barRows(rows, m));
    const notes = rows.filter((r) => r.why || r.stale).map((r) => `${r.name}: ${r.stale ? 'the latest update failed, so the last good figures are shown. ' : ''}${r.why || ''}`);
    if (m === 'growth') notes.push('Growth is measured in each country\'s own currency, so exchange rates do not affect it. "Official rate" means the growth rate the central bank publishes; the euro area\'s allows for reclassifications. "Calculated from totals" means the change in the published totals over 12 months.');
    if (m === 'pctGdp') notes.push('The money total at the end of the month divided by nominal GDP over the latest four quarters.');
    if (m === 'perPerson') notes.push('The money total divided by population (IMF estimates for other countries; ABS-based estimate for Australia), converted to Australian dollars at the RBA exchange rate on the last trading day of the month.');
    $('mc-notes').replaceChildren(...notes.map((t) => el('li', { textContent: t })));

    const area = $('mc-group');
    if (!group) {
      area.replaceChildren();
      return;
    }
    const g = groupRows(money, group, m, ctx);
    area.replaceChildren(
      el('h4', { textContent: `${g.name} members, side by side${g.month ? ` (${monthLabel(g.month)})` : ''}` }),
      el('p', { className: 'note', textContent: `There is no single ${g.name} money supply figure. Each country defines money differently, so adding them up or averaging them would mix measures that do not match. Euro area members share one currency and one money figure, so they appear once, as the euro area.` }),
      el('div', { className: 'table-wrap' }, groupTable(g, m)),
    );
  };

  function barRows(rows, m) {
    const vals = rows.filter((r) => r.value != null).map((r) => r.value);
    const lo = Math.min(0, ...vals);
    const hi = Math.max(0, ...vals);
    const span = hi - lo || 1;
    return rows.map((r) => {
      const row = el('div', { className: `bar${r.isAustralia ? ' au' : ''}${r.value == null ? ' none' : ''}` });
      const area = el('div', { className: 'area' });
      if (r.value != null) {
        const b = el('div', { className: 'b' });
        b.style.width = `calc((100% - 7.5rem) * ${(Math.abs(r.value) / span).toFixed(4)})`;
        b.setAttribute('aria-hidden', 'true');
        area.append(b);
      }
      area.append(el('span', { className: 'v', textContent: m === 'growth' ? signed(r.value) : r.label }));
      const lbl = el('span', { className: 'lbl', textContent: `${r.name} · ${r.localName}` });
      if (r.method) lbl.append(el('small', { className: 'method', textContent: r.method }));
      row.append(lbl, area);
      return row;
    });
  }

  function groupTable(g, m) {
    const t = el('table');
    t.append(el('thead', {}, el('tr', {}, el('th', { textContent: 'Member' }), el('th', { textContent: 'Local measure' }), el('th', { textContent: COMPARE_MEASURES[m].short }))));
    const tb = el('tbody');
    for (const r of g.rows) {
      tb.append(el('tr', {},
        el('td', { className: 'wrap-cell', textContent: r.name }),
        el('td', { textContent: r.localName || '–' }),
        el('td', { className: 'wrap-cell', textContent: r.value == null ? `Data unavailable${r.why ? `: ${r.why}` : ''}` : m === 'growth' ? signed(r.value) : r.label })));
    }
    t.append(tb);
    return t;
  }

  const saveUrl = () => {
    const q = serializeMoneyState(state, keepOnly(location.search, MONEY_PAGE_KEYS));
    history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
  };

  // ----- sources -----
  const au = money.australia;
  $('money-source').replaceChildren(
    `${au.attribution}. Australia: ${au.source}. Other countries: each central bank's own figures, listed on the `,
    el('a', { href: 'explained.html#sources-money', textContent: 'Sources and method' }),
    '. GDP: official national statistics. Exchange rates: RBA Table F11.1. Population: IMF World Economic Outlook and ABS.',
  );

  renderAu();
  renderCompare();
}
