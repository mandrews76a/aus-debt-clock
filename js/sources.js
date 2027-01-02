// Builds the 'Every figure' tables on the Explained page from the same data files the clock uses.
import { dateLabel, int } from './format.js';
import { moneyFigureRows, monthLabel } from './money.js';

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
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
  return [el('h4', { textContent: title }), el('div', { className: 'table-wrap' }, t)];
}

/** Every figure, with its definition, date and source, written into `out`. */
export function renderSources(out, { federal, pop, states, fx, imf, history, spending, money, prices, tax, detail }) {
  if (federal) {
    out.append(...table('Federal debt and interest', Object.values(federal.figures).filter((f) => f.value !== 0)));
    out.append(...table('Facts used in the explainers', Object.entries(federal.facts || {}).map(([k, f]) => ({ label: k, ...f }))));
  }
  if (detail) out.append(...table('Public service super, and the rate assumed on new bonds', [...Object.values(detail.super), detail.newBorrowing]));
  if (states) out.append(...table('State and territory net debt, 30 June 2027', states.states.map((s) => ({ label: s.name, value: s.netDebt, ...s }))));
  if (pop) {
    out.append(...table('Population and taxpayers', [pop.population, pop.taxpayers]));
    const S = pop.stateSources;
    out.append(...table('State population, taxpayers and economy', Object.entries(pop.states).flatMap(([code, s]) => [
      { label: `${code} population`, value: s.population, unit: 'persons', ...S.population },
      { label: `${code} taxable individuals`, value: s.taxpayers, unit: 'persons', ...S.taxpayers },
      { label: `${code} gross state product`, value: s.gsp, unit: 'AUD', ...S.gsp },
    ])));
  }
  if (tax) {
    const row = (label, value, unit = 'AUD') => ({ ...tax, label, value, unit });
    const over = (x) => `$${int(x.over)}`;
    const per = (r) => +(r * 100).toFixed(1);
    out.append(...table(`Income tax used in "What does this mean for me?", ${tax.year}`, [
      ...tax.brackets.map((b) => row(`Income tax rate on income over ${over(b)}`, per(b.rate), '%')),
      row('Low income tax offset, most', tax.lowIncomeOffset.max),
      ...tax.lowIncomeOffset.reductions.map((b) => row(`Low income tax offset falls for income over ${over(b)}, by`, per(b.rate), '%')),
      row('Medicare levy', per(tax.medicareLevy.rate), '%'),
      { ...row('Medicare levy threshold, single person', tax.medicareLevy.threshold), definition: `${tax.medicareLevy.note} Above it, the levy is ${per(tax.medicareLevy.phaseInRate)}% of the income over the threshold until that reaches the full rate.` },
    ]));
  }
  if (fx) out.append(...table('Exchange rate', [{ label: 'A$1 in US$', value: fx.usdPerAud, unit: 'USD', ...fx }]));
  if (spending) out.append(...table(`Federal expenses by function, ${spending.year}`, spending.items.map((i) => ({ ...i, unit: 'AUD', asAt: spending.year, definition: i.isInterest ? spending.definition : '', source: spending.source, sourceUrl: spending.sourceUrl, lastChecked: spending.lastChecked }))));
  if (history) out.append(el('h4', { textContent: 'Debt history' }), el('p', {}, `${history.rows.length} financial years, ${history.rows[0].year} to ${history.rows.at(-1).year}. `, link(history.source, history.sourceUrl), '. Event dates: ', link(history.eventsSource, history.eventsSourceUrl), '.'));
  if (imf) {
    out.append(el('h4', { textContent: 'International data (IMF DataMapper)' }));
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
    out.append(el('h4', { textContent: 'Money supply', id: 'sources-money' }));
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
    out.append(el('p', {}, 'Attribution: ', [...new Set(Object.values(money.countries).filter((c) => c.attribution).map((c) => c.attribution))].join('. '), '. Exchange rates: Bank for International Settlements (BIS), US dollar exchange rates; national sources. GDP: ABS (via RBA), US Bureau of Economic Analysis, Eurostat, Office for National Statistics, Cabinet Office of Japan.'));
  }

  if (prices) {
    out.append(el('h4', { textContent: 'Does more money mean higher prices? Method and sources', id: 'sources-money-prices' }));
    const P = (t) => el('p', {}, t);
    out.append(
      P(`Downloaded ${dateLabel(prices.generatedAt)} by scripts/fetch-money.mjs. Everything is converted to quarterly figures so all countries are treated the same.`),
      P('Money growth: the official 12-month growth rate (or the 12-month change in the published total where no rate is published) in the last month of each quarter, for each country\'s main broad measure. Growth rates distorted by a change of definition are removed unless the official series is already adjusted for it.'),
      P('Inflation: the change in the average price index for the quarter from the same quarter a year earlier. Australia uses the ABS quarterly consumer price index (RBA Table G1), because Australia measured prices only every quarter until late 2025. Other countries use the BIS consumer prices dataset; for the euro area this is Eurostat\'s HICP.'),
      P('Delay: money growth in quarter t is compared with inflation in quarter t plus the delay. A pair is used only when both figures exist, and both quarters must fall inside the chosen period. Gaps are left as gaps.'),
      P('Correlation: the Pearson correlation of the two 12-month growth rates. Raw levels are never correlated: both rise over time, so they would look strongly linked even if they were not. The strength labels use the size of the correlation: under 0.2 no clear link, 0.2 to 0.39 weak, 0.4 to 0.69 moderate, 0.7 and above strong. These cut-offs are a convention, not a law. The label is based on the correlation rounded to two decimal places, as shown.'),
      P('At least 40 quarters are needed for a label. 12-month growth rates overlap from one quarter to the next, so there is less independent evidence than the number of quarters suggests. For that reason no p-values or claims of statistical significance are shown, and all five delays are shown together rather than picking the one with the strongest result.'),
      P('Without 2020 to 2023: pairs where either quarter falls between the March quarter 2020 and the December quarter 2023 are left out.'),
      P('Allow for economic growth: money growth minus the 12-month growth in real GDP for the same quarter, as in the BIS research. Not available for Canada, because Statistics Canada blocks automated downloads.'),
      P('Compare all countries: the same period, delay and switch for every country, using only the money-growth quarters that all countries with enough data have in common. A country with fewer than 40 quarters in the period is left out of the shared years and the ranking. The dots chart shows each country\'s average money growth and average inflation over those years.'),
    );
    const t = el('table');
    t.append(el('thead', {}, el('tr', {}, ...['Country', 'Money series', 'Inflation series', 'Real GDP series', 'Quarters', 'Retrieved'].map((h) => el('th', { textContent: h })))));
    const tb = el('tbody');
    for (const c of Object.values(prices.countries)) {
      if (c.status !== 'ok') { tb.append(el('tr', {}, el('td', { textContent: c.name }), el('td', { colSpan: 5, textContent: c.reason || 'Data unavailable' }))); continue; }
      const first = (k) => c.quarters[c[k].findIndex((v) => v != null)];
      const last = (k) => c.quarters[c[k].findLastIndex((v) => v != null)];
      tb.append(el('tr', {},
        el('td', { textContent: c.name }),
        el('td', { className: 'wrap-cell' }, `${c.moneyName}: ${c.moneySeries}, `, link(c.moneySource, c.moneySourceUrl)),
        el('td', { className: 'wrap-cell' }, `${c.inflationName}: ${c.inflationSeries}, `, link(c.inflationSource, c.inflationSourceUrl)),
        el('td', { className: 'wrap-cell' }, ...(c.realGdpSeries ? [`${c.realGdpSeries}, `, link(c.realGdpSource, c.realGdpSourceUrl)] : ['Data unavailable'])),
        el('td', { textContent: `Money ${first('money')} to ${last('money')}; inflation ${first('inflation')} to ${last('inflation')}` }),
        el('td', { textContent: c.retrieved }),
      ));
    }
    for (const u of Object.values(prices.unavailable)) tb.append(el('tr', {}, el('td', { textContent: u.name }), el('td', { colSpan: 5, textContent: `Data unavailable. ${u.reason}` })));
    t.append(tb);
    out.append(el('div', { className: 'table-wrap' }, t));
    const yr = '2022';
    out.append(P(`Cross-check: annual average inflation in ${yr} from the data used here, against the IMF World Economic Outlook (PCPIPCH): ${Object.values(prices.annual).map((a) => `${a.name} ${a.bis[yr] ?? '–'}% (IMF ${a.imf[yr] ?? '–'}%)`).join('; ')}.`));
    out.append(el('p', {}, `${prices.sources.bis.citation} BIS statistics are used under the `, link('BIS terms of permitted use', prices.sources.bis.terms), `. Australian inflation: Source: ABS; RBA ${prices.generatedAt.slice(0, 4)}.`));
  }
}
