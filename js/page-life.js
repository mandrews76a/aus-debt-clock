// Quality of life: Australia beside the G7, and each measure in detail.
import { loadData } from './data.js';
import { renderAllExplainers, renderExplainer } from './explainer.js';
import { LIFE, lifeTable, lifeFinding, seriesOf, australiaYear } from './life.js';
import { yearPoints } from './living.js';
import { $, el, setFinding, unavailable, pageState, chartPoints, staleNotice, initWorld, oecdCredit, STYLES } from './economy-ui.js';
import { renderLineChart, onResize } from './linechart.js';
import { ordinal } from './format.js';

const SHORT = { GB: 'UK', US: 'US' };
const d = await loadData(['life', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.life) unavailable('lf-finding', 'w-finding');
else {
  const life = d.life;
  const table = lifeTable(life);
  const shown = table.map((t) => t.m);
  const { state, save } = pageState(life.areas, { measures: shown.map((m) => m.key) });
  staleNotice('lf-stale', shown.map((m) => ({ ...life.measures[m.key].countries.AU, name: m.label })));
  setFinding('lf-finding', lifeFinding(table));
  $('lf-table').replaceChildren(grid());

  const credit = (m) => m.source.flatMap((k, i) => [...(i ? [' '] : []), ...oecdCredit(life.sources[k], life.generatedAt)]);
  initWorld({
    areas: life.areas, state, save,
    onShow: detail,
    measures: shown.map((m) => {
      const year = m.near && australiaYear(life, m);
      return {
        key: m.key, label: m.label, subject: m.subject, heading: m.heading, yearly: !m.quarterly, maxLag: m.maxLag, dp: m.dp, fmt: m.fmt, source: credit(m), seriesOf: seriesOf(life, m),
        ...(year && { when: () => `in ${year}`, showing: `Australia's figure is for ${year}, its latest. Each other country's is the closest one within ${m.near} years of that.` }),
        note: (res) => {
          const other = year ? res.rows.filter((r) => r.value != null && seriesOf(life, m)(r.code).from !== year).map((r) => `${r.name} ${seriesOf(life, m)(r.code).from}`) : [];
          return [...m.notes, other.length ? `Years that differ: ${other.join(', ')}.` : null];
        },
      };
    }),
  });
  onResize(() => detail({ key: state.measure }));

  /** Australia's own history for the chosen measure. */
  function detail({ key }) {
    const m = LIFE.find((x) => x.key === key);
    const s = life.measures[key].countries.AU;
    const points = m.quarterly ? chartPoints(s).filter((p) => p.value != null) : yearPoints(s).map((p) => ({ x: p.year, label: String(p.year), value: p.value }));
    $('lf-chart-title').textContent = `Australia over time: ${m.heading.charAt(0).toLowerCase()}${m.heading.slice(1)}`;
    if (d.explainers && $('lf-explain').dataset.key !== key) {
      $('lf-explain').dataset.key = key;
      renderExplainer($('lf-explain'), `li-${key}`, d.explainers, {});
    }
    renderLineChart($('lf-chart'), {
      series: [{ name: 'Australia', endLabel: 'Australia', ...STYLES[0], color: 'var(--au)', points }],
      formatY: (v) => (m.dp === -2 ? (v ? `$${Math.round(v / 1000)}k` : '$0') : m.fmt(v).replace(/ years| per 100,000/, '').replace(/\.0(?=%?$)/, '')),
      formatValue: m.fmt,
      ariaLabel: `Line chart: Australia, ${m.heading}. The same data is in a table under Details and sources.`,
      xHeading: m.quarterly ? 'Quarter' : 'Year', fitY: Boolean(m.fit), tableEl: $('lf-chart-table'), keyboard: true,
    });
    const gaps = !m.quarterly && points.length - 1 < points.at(-1).x - points[0].x;
    $('lf-chart-note').textContent = [m.fit ? 'The scale does not start at zero.' : '', gaps ? 'There are no figures for some years. The line joins the years that have one.' : ''].filter(Boolean).join(' ');
  }

  /** Measures down the side, countries across the top. On phones each row becomes a card (site.css). */
  function grid() {
    const head = el('tr', {}, el('th', { scope: 'col', textContent: 'Measure' }), ...table[0].cells.map((c) => el('th', { scope: 'col', className: c.isAustralia ? 'au' : '', textContent: c.name })));
    const rows = table.map(({ m, when, cells, count }) => el('tr', {},
      el('th', { scope: 'row' },
        el('a', { href: `?em=${m.key}#detail`, textContent: m.label }),
        el('span', { className: 'lf-unit', textContent: m.unit }),
        el('span', { className: 'lf-unit', textContent: `${when}. 1st = ${m.better === 'high' ? 'highest' : 'lowest'}` })),
      ...cells.map((c) => {
        const td = el('td', { className: c.isAustralia ? 'au' : '' });
        td.dataset.label = c.isAustralia ? c.name : SHORT[c.code] ?? c.name;
        if (c.value == null) {
          td.classList.add('none');
          td.append(el('span', { className: 'lf-v', textContent: 'Data unavailable' }));
          return td;
        }
        // Shading repeats the place shown in the cell: the closer to 1st, the stronger.
        td.style.setProperty('--p', `${Math.round(70 - (58 * (c.place - 1)) / Math.max(1, count - 1))}%`);
        td.append(el('span', { className: 'lf-v', textContent: (m.cell ?? m.fmt)(c.value) }), el('span', { className: 'lf-place', textContent: `${ordinal(c.place)}${c.isAustralia ? ` of ${count}` : ''}${c.year ? `, ${c.year}` : ''}` }));
        return td;
      })));
    return el('table', { className: 'lf-grid' }, el('caption', { className: 'visually-hidden', textContent: 'Living standards in Australia and the G7 countries, with each country\'s place' }), el('thead', {}, head), el('tbody', {}, ...rows));
  }
}
