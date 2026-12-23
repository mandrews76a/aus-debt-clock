// Builds the Sources and Method tables from the same data files the clock uses.
import { dateLabel, int } from './format.js';
import { moneyFigureRows, monthLabel } from './money.js';

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const load = (p) => fetch(p).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const fmtValue = (v, unit) => {
  if (v == null) return 'Data unavailable';
  if (unit === 'AUD') return `$${int(v)}`;
  if (unit === 'persons') return int(v);
  return `${v} ${unit || ''}`.trim();
};
const link = (text, url) => (url ? el('a', { href: url, textContent: text }) : text);

function table(title, rows) {
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, ...['Figure', 'Value', 'As at', 'Definition', 'Source', 'Checked'].map((h) => el('th', { textContent: h }))))); 
  const tb = el('tbody');
  for (const r of rows) {
    tb.append(el('tr', {},
      el('td', { textContent: r.label }),
      el('td', { textContent: fmtValue(r.value, r.unit) }),
      el('td', { textContent: dateLabel(r.asAt) }),
      el('td', { textContent: r.definition || '' , className: 'wrap-cell' }),
      el('td', { className: 'wrap-cell' }, link(r.source || '', r.sourceUrl)),
      el('td', { textContent: dateLabel(r.lastChecked) })));
  }
  t.append(tb);
  return [el('h3', { textContent: title }), el('div', { className: 'table-wrap' }, t)];
}

const [federal, pop, states, fx, imf, history, spending, money] = await Promise.all(
  ['federal', 'population', 'states', 'fx', 'imf', 'history', 'spending', 'money'].map((f) => load(`data/${f}.json`)),
);
const out = document.getElementById('tables');
if (federal) {
  out.append(...table('Federal debt and interest', Object.values(federal.figures).filter((f) => f.value !== 0)));
  out.append(...table('Facts used in the explainers', Object.entries(federal.facts || {}).map(([k, f]) => ({ label: k, ...f }))));
}
if (states) out.append(...table('State and territory net debt, 30 June 2027', states.states.map((s) => ({ label: s.name, value: s.netDebt, ...s }))));
if (pop) {
  out.append(...table('Population, taxpayers and income', [pop.population, pop.taxpayers, pop.taxableIncome]));
  const S = pop.stateSources;
  out.append(...table('State population, taxpayers, taxable income and economy', Object.entries(pop.states).flatMap(([code, s]) => [
    { label: `${code} population`, value: s.population, unit: 'persons', ...S.population },
    { label: `${code} taxable individuals`, value: s.taxpayers, unit: 'persons', ...S.taxpayers },
    { label: `${code} taxable income`, value: s.taxableIncome, unit: 'AUD', ...S.taxableIncome },
    { label: `${code} gross state product`, value: s.gsp, unit: 'AUD', ...S.gsp },
  ])));
}
if (fx) out.append(...table('Exchange rate', [{ label: 'A$1 in US$', value: fx.usdPerAud, unit: 'USD', ...fx }]));
if (spending) out.append(...table(`Federal expenses by function, ${spending.year}`, spending.items.map((i) => ({ ...i, unit: 'AUD', asAt: spending.year, definition: i.isInterest ? spending.definition : '', source: spending.source, sourceUrl: spending.sourceUrl, lastChecked: spending.lastChecked }))));
if (history) out.append(el('h3', { textContent: 'Debt history' }), el('p', {}, `${history.rows.length} financial years, ${history.rows[0].year} to ${history.rows.at(-1).year}. `, link(history.source, history.sourceUrl), '. Event dates: ', link(history.eventsSource, history.eventsSourceUrl), '.'));
if (imf) {
  out.append(el('h3', { textContent: 'International data (IMF DataMapper)' }));
  const ul = el('ul');
  for (const [k, s] of Object.entries(imf.sources)) ul.append(el('li', { textContent: `${k}: indicator ${s.indicator}, ${s.source}${s.lastModified ? ` (IMF last modified ${s.lastModified.slice(0, 10)})` : ''}` }));
  out.append(ul, el('p', {}, `Downloaded ${dateLabel(imf.generatedAt)} from `, link('the IMF DataMapper API', 'https://www.imf.org/external/datamapper/api/v1/'), '. Group members:'));
  const gl = el('ul');
  for (const [code, e] of Object.entries(imf.entities).filter(([, e]) => e.type === 'group')) {
    const methods = [...new Set(Object.values(imf.groupNotes[code]).map((n) => (n.method === 'imf' ? 'IMF published' : 'our calculation')))].join(' / ');
    gl.append(el('li', { textContent: `${e.name} (${methods}): ${e.members.map((c) => imf.entities[c]?.name || c).join(', ')}${e.note ? `. ${e.note}` : ''}` }));
  }
  out.append(gl);
}

if (money) {
  out.append(el('h3', { textContent: 'Money supply', id: 'money' }));
  out.append(el('p', {}, `Downloaded ${dateLabel(money.generatedAt)} by scripts/fetch-money.mjs. All money amounts are stored in millions of each country's own currency. Growth uses each central bank's official rate where one is published. % of GDP divides the month-end total by nominal GDP over the latest four quarters (US and Japanese GDP is published at an annual rate, so it is averaged, not added). Per person uses IMF population estimates (ABS for Australia) and RBA exchange rates on the last trading day of the month.`));
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, ...['Figure', 'Value', 'Month', 'Seasonal adjustment', 'Units', 'Series code', 'Source', 'Retrieved'].map((h) => el('th', { textContent: h })))));
  const tb = el('tbody');
  for (const r of moneyFigureRows(money)) {
    tb.append(el('tr', {},
      el('td', { className: 'wrap-cell', textContent: r.label }),
      el('td', { textContent: r.value == null ? 'Data unavailable' : String(r.value) }),
      el('td', { textContent: /^\d{4}-\d{2}$/.test(r.month) ? monthLabel(r.month) : r.month }),
      el('td', { className: 'wrap-cell', textContent: r.seasonal }),
      el('td', { className: 'wrap-cell', textContent: r.units }),
      el('td', { textContent: r.series }),
      el('td', { className: 'wrap-cell' }, link(r.source || '', r.url)),
      el('td', { textContent: r.retrieved ? dateLabel(r.retrieved) + (r.stale ? ' (update failed; last good figure)' : '') : '' })));
  }
  t.append(tb);
  out.append(el('div', { className: 'table-wrap' }, t));
  out.append(el('p', {}, 'Breaks in the data: ', ...money.breaks.flatMap((b, i) => [i ? ' ' : '', `${monthLabel(b.month)}, ${b.label}: ${b.detail} (${b.source}).`])));
  out.append(el('p', {}, 'Attribution: ', [...new Set(Object.values(money.countries).filter((c) => c.attribution).map((c) => c.attribution))].join('. '), '. Exchange rates: Source: RBA. GDP: ABS (via RBA), US Bureau of Economic Analysis, Eurostat, Office for National Statistics, Cabinet Office of Japan.'));
}
