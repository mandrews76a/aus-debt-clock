// "Does more money mean higher prices?": country picker, verdict, strength meter,
// line chart (one shared axis), dots view, delay table and compare-all view.
import {
  DELAYS, DEFAULT_DELAY, PERIODS, ORDER, STRENGTHS, MIN_QUARTERS, analyse, delayTable, pandemicCheck, verdict, directionText,
  compareAll, delayPhrase, delayShort, fmtR, quarterX, quarterLabel, addQuarters, yearsText,
  parsePricesState, serializePricesState, toCsv,
} from './money-prices.js';
import { renderLineChart, onResize } from './linechart.js';
import { renderScatter, miniChart } from './scatter.js';
import { keepOnly, MONEY_PAGE_KEYS } from './url.js';
import { compareAllFinding } from './findings.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const pctS = (v) => (v == null ? '–' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`);
const MONEY = { color: 'var(--s1)', dash: '7 4' };
const INFL = { color: 'var(--s2)' };
// Shown beside their terms on Money & prices (correlation, pandemic, inflation, delay) and all on Explained.
export const PRICES_EXPLAINERS = ['mp-inflation', 'mp-correlation', 'mp-why-up', 'mp-why-not', 'mp-delay', 'mp-pandemic', 'mp-research'];

function downloadCsv(name, rows) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function tableOf(head, rows) {
  const t = el('table');
  t.append(el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { textContent: h })))));
  const tb = el('tbody');
  for (const r of rows) tb.append(el('tr', {}, ...r.map((c) => el('td', { textContent: c ?? '–' }))));
  t.append(tb);
  return t;
}

export function initPrices({ prices, explainers, data }) {
  const section = $('prices');
  if (!section) return;
  if (!prices?.countries) {
    $('pr-verdict-head').textContent = 'Data unavailable.';
    return;
  }
  const state = parsePricesState(location.search, prices);
  let dots = false;
  let compare = false;
  const moneyWord = () => (state.adjust ? 'Money growth minus economic growth' : 'Money growth');

  // ----- controls -----
  const cbox = $('pr-countries');
  for (const code of ORDER) {
    const c = prices.countries[code];
    if (!c || c.status !== 'ok') continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: c.name });
    b.dataset.code = code;
    b.addEventListener('click', () => { state.country = code; render(); });
    cbox.append(b);
  }
  const un = Object.values(prices.unavailable || {}).map((u) => u.name);
  $('pr-unavailable').textContent = un.length ? `${un.join(' and ')}: Data unavailable. Their inflation figures exist, but their money supply figures can't be downloaded reliably.` : '';
  const period = $('pr-period');
  for (const [k, p] of Object.entries(PERIODS)) period.append(el('option', { value: k, textContent: p.label }));
  period.addEventListener('change', () => { state.period = period.value; render(); });
  const delay = $('pr-delay');
  for (const d of DELAYS) delay.append(el('option', { value: String(d), textContent: delayShort(d) }));
  delay.addEventListener('change', () => { state.delay = Number(delay.value); render(); });
  const adjust = $('pr-adjust');
  adjust.addEventListener('change', () => { state.adjust = adjust.checked; render(); });
  const dotsBtn = $('pr-dots-toggle');
  dotsBtn.addEventListener('click', () => { dots = !dots; render(); });
  const cmpBtn = $('pr-compare-toggle');
  cmpBtn.addEventListener('click', () => { compare = !compare; render(); });
  const meter = $('pr-meter');
  for (const s of [...STRENGTHS].reverse()) meter.append(el('span', { className: 'seg-m', textContent: s.label }));

  const opts = () => ({ delay: state.delay, period: state.period, adjust: state.adjust });
  // Arriving with a delay or growth setting that lives under "More options": open it, so it can be seen.
  if (state.delay !== DEFAULT_DELAY || state.adjust) $('pr-more').open = true;

  function render() {
    for (const b of cbox.children) b.setAttribute('aria-pressed', String(b.dataset.code === state.country));
    period.value = state.period;
    delay.value = String(state.delay);
    adjust.checked = state.adjust;
    dotsBtn.setAttribute('aria-pressed', String(dots));
    cmpBtn.setAttribute('aria-pressed', String(compare));
    cmpBtn.textContent = compare ? 'Hide the ranking and dots chart' : 'Show the ranking and dots chart';
    // The delay in use is always stated, even though its control is under "More options".
    $('pr-delay-note').replaceChildren(...(state.delay
      ? ['Delay: ', el('strong', { textContent: `${state.delay} months` }), ` (inflation compared with money growth ${state.delay} months earlier)${state.adjust ? ', allowing for economic growth' : ''}. Change it under More options.`]
      : ['Delay: ', el('strong', { textContent: 'none' }), ` (money growth and inflation in the same quarter)${state.adjust ? ', allowing for economic growth' : ''}. Change it under More options.`]));
    const c = prices.countries[state.country];
    const noGdp = state.adjust && !c.realGdp;
    const res = noGdp ? { n: 0, pairs: [] } : analyse(c, opts());
    renderVerdict(c, res, noGdp);
    renderMain(c, res);
    renderDelays(c, noGdp);
    renderBreaks(c);
    renderCompare();
    renderSource(c);
    history.replaceState(null, '', `${location.pathname}?${serializePricesState(state, keepOnly(location.search, MONEY_PAGE_KEYS))}${location.hash}`);
  }

  function renderVerdict(c, res, noGdp) {
    const v = noGdp
      ? { headline: `${c.name}: Data unavailable.`, sentence: c.realGdpUnavailable || 'Real GDP figures are not available, so economic growth cannot be allowed for.' }
      : verdict(c.name, res, { adjust: state.adjust });
    $('pr-verdict-head').textContent = v.headline;
    $('pr-verdict-text').textContent = v.sentence;
    const active = res.enough ? STRENGTHS.find((s) => s.key === res.strength).label : null;
    for (const s of meter.children) {
      const on = s.textContent === active;
      s.classList.toggle('on', on);
      if (on) s.setAttribute('aria-current', 'true');
      else s.removeAttribute('aria-current');
    }
    meter.setAttribute('aria-label', `Strength of the link: ${active || (res.n ? 'too little data for a reliable answer' : 'data unavailable')}`);
    meter.classList.toggle('empty', !active);
    $('pr-direction').textContent = directionText(res);
    $('pr-r').textContent = res.n
      ? `Correlation: ${res.flat ? 'not defined (one line barely changed)' : fmtR(res.r)}, from ${res.n} quarters${res.enough ? '' : ` (at least ${MIN_QUARTERS} are needed for a label)`}. −1 means they always moved in opposite directions, 0 no pattern, 1 always together.`
      : '';
    const pc = noGdp ? null : pandemicCheck(c, opts());
    $('pr-pandemic').textContent = pc?.sentence || (state.period === 'pre2020' ? 'This period ends before 2020, so the pandemic years are not included.' : '');
    $('pr-shift').textContent = state.delay
      ? `The dashed money line has been shifted ${state.delay} months later, so each point sits above the inflation figure it is compared with.`
      : 'No delay: money growth and inflation are compared in the same quarter.';
  }

  function renderMain(c, res) {
    const lag = state.delay / 3;
    const box = $('pr-chart');
    const heading = $('pr-chart-heading');
    if (!res.n) {
      heading.textContent = `${c.name}`;
      box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
      $('pr-summary').textContent = '';
      $('pr-table').replaceChildren();
      $('pr-legend').hidden = true;
      return;
    }
    // Rows over the quarters of inflation used (money shown at the quarter it is compared with).
    const iqFirst = res.pairs[0].iq;
    const iqLast = res.pairs.at(-1).iq;
    const rows = [];
    for (let q = iqFirst; q <= iqLast; q = addQuarters(q, 1)) {
      const i = c.quarters.indexOf(q);
      const mi = i - lag;
      const m = mi >= 0 ? c.money[mi] : null;
      const g = mi >= 0 ? c.realGdp?.[mi] : null;
      const mv = m == null ? null : state.adjust ? (g == null ? null : Math.round((m - g) * 100) / 100) : m;
      rows.push({ q, mq: mi >= 0 ? c.quarters[mi] : null, money: mv, inflation: c.inflation[i] ?? null });
    }
    const moneyName = `${moneyWord()} (${c.moneyName})${state.delay ? `, shifted ${state.delay} months later` : ''}`;
    $('pr-legend').hidden = dots;
    $('pr-legend-money').textContent = moneyName;
    $('pr-legend-infl').textContent = `Inflation: ${c.inflationName.replace(/^Consumer price index/, 'consumer price index')}`;
    if (dots) {
      $('pr-shift').textContent = state.delay
        ? `Each dot pairs money growth in one quarter with inflation ${state.delay} months later.`
        : 'Each dot pairs money growth and inflation in the same quarter.';
    }
    if (dots) {
      heading.textContent = `${c.name}: one dot per quarter, ${yearsText(res)}`;
      renderScatter(box, {
        points: res.pairs.map((p) => ({ x: p.money, y: p.inflation, text: `${moneyWord()} in the ${quarterLabel(p.mq)}: ${pctS(p.money)}. Inflation in the ${quarterLabel(p.iq)}: ${pctS(p.inflation)}.` })),
        xLabel: `${moneyWord()}, % over 12 months`,
        yLabel: `Inflation ${delayPhrase(state.delay)}, %`,
        format: (v) => `${v}%`,
        ariaLabel: `Scatter chart for ${c.name}: each dot is one quarter, with ${moneyWord().toLowerCase()} across and inflation ${delayPhrase(state.delay)} up.`,
      });
    } else {
      heading.textContent = `${c.name}: ${moneyWord().toLowerCase()} and inflation, % change over 12 months`;
      const breaks = (c.breaks || []).map((b, i) => ({ x: quarterX(addQuarters(b.quarter, lag)), n: i + 1, label: b.label }));
      renderLineChart(box, {
        series: [
          { name: 'Inflation', shortName: 'Inflation', ...INFL, points: rows.map((r) => ({ x: quarterX(r.q), label: quarterLabel(r.q), value: r.inflation })) },
          { name: 'Money', shortName: 'Money', ...MONEY, points: rows.map((r) => ({ x: quarterX(r.q), label: quarterLabel(r.q), value: r.money, note: state.delay && r.mq ? `(from ${quarterLabel(r.mq)})` : '' })) },
        ],
        formatY: (v) => `${v}%`,
        formatValue: pctS,
        markers: breaks,
        ariaLabel: `Line chart for ${c.name}: inflation (solid line) and ${moneyWord().toLowerCase()} (dashed line${state.delay ? `, shifted ${state.delay} months later` : ''}), both as % change over 12 months, on one shared scale. A table follows.`,
      });
    }
    const vals = (k) => rows.map((r) => r[k]).filter((v) => v != null);
    const lo = (k) => pctS(Math.min(...vals(k)));
    const hi = (k) => pctS(Math.max(...vals(k)));
    $('pr-summary').textContent = `${quarterLabel(res.pairs[0].iq)} to ${quarterLabel(iqLast)}, ${res.n} quarters compared. ${moneyWord()} ranged from ${lo('money')} to ${hi('money')}; inflation ranged from ${lo('inflation')} to ${hi('inflation')}. ${dots ? 'Both axes use the same scale.' : 'Both use the same vertical scale.'}`;
    const head = ['Quarter (inflation)', 'Inflation, %', `Quarter (money)`, `${moneyWord()}, %`];
    const body = rows.map((r) => [quarterLabel(r.q), r.inflation?.toFixed(2), r.mq ? quarterLabel(r.mq) : '', r.money?.toFixed(2)]);
    $('pr-table').replaceChildren(tableOf(head, body));
    $('pr-csv').onclick = () => downloadCsv(`money-and-prices-${state.country}-${state.period}-${state.delay}m.csv`, [head, ...rows.map((r) => [r.q, r.inflation, r.mq || '', r.money])]);
  }

  function renderDelays(c, noGdp) {
    if (noGdp) { $('pr-delays').replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' })); return; }
    const all = delayTable(c, opts());
    const without = delayTable(c, { ...opts(), excludePandemic: true });
    const lab = (r) => (r.enough ? `${r.label}${r.direction === 'opposite' ? ' (opposite)' : ''}` : 'Too little data');
    $('pr-delays').replaceChildren(tableOf(
      ['Delay', 'Result', 'Correlation', 'Quarters', 'Without 2020–23', 'Correlation', 'Quarters'],
      all.map((r, i) => [delayShort(r.delay), lab(r), fmtR(r.r), String(r.n), lab(without[i]), fmtR(without[i].r), String(without[i].n)]),
    ));
  }

  function renderBreaks(c) {
    const list = $('pr-breaks');
    const b = c.breaks || [];
    list.replaceChildren(...b.map((x) => el('li', { textContent: `${x.label} (${quarterLabel(x.quarter)}). ${x.detail}${x.adjusted ? ' The official growth rate used here is already adjusted for it.' : ' Growth rates for the 12 months after it are left out.'}` })));
    list.hidden = !b.length;
  }

  function renderCompare() {
    const panel = $('pr-compare');
    panel.hidden = !compare;
    const res = compareAll(prices, opts());
    const f = compareAllFinding(res);
    $('pr-compare-finding').textContent = f ? f.text : 'Too few countries have enough data for these choices';
    $('pr-compare-finding-detail').textContent = f?.detail ?? '';
    const p = PERIODS[state.period].label.toLowerCase();
    $('pr-compare-intro').textContent = res.common
      ? `Same choices for every country: ${p}, inflation ${delayPhrase(state.delay)}${state.adjust ? ', allowing for economic growth' : ''}. Only the years all of them have in common are used: money growth from the ${quarterLabel(res.common.from)} to the ${quarterLabel(res.common.to)}. Ranked by correlation.`
      : 'No years in common with enough data for these choices.';
    $('pr-compare-excluded').replaceChildren(...res.excluded.map((x) => el('li', { textContent: `${x.name}: ${x.why}` })),
      ...Object.values(prices.unavailable || {}).map((u) => el('li', { textContent: `${u.name}: Data unavailable. ${u.reason}` })));
    if (!compare) return;
    $('pr-compare-rows').replaceChildren(...res.ranked.map((r, i) => {
      const c = prices.countries[r.code];
      const range = r.result.pairs;
      const vals = (k) => range.map((x) => x[k]);
      return el('div', { className: 'cmp-row' },
        el('span', { className: 'cmp-rank', textContent: `${i + 1}` }),
        el('span', { className: 'cmp-name' }, `${r.name} `, el('small', { textContent: `${c.moneyName}; ${c.inflationName}` })),
        miniChart([{ values: vals('inflation'), ...INFL }, { values: vals('money'), ...MONEY }]),
        el('span', { className: 'cmp-res' }, el('strong', { textContent: r.result.label }), ` ${r.result.direction === 'opposite' ? '(opposite directions) ' : ''}`, el('small', { textContent: `correlation ${fmtR(r.result.r)} · ${r.result.n} quarters · ${yearsText(r.result)}` })),
      );
    }));
    const n = res.dots.length;
    $('pr-dots-heading').textContent = `Average yearly money growth and inflation, one dot per country${res.span ? `, ${res.span.first.slice(0, 4)} to ${res.span.last.slice(0, 4)}` : ''}`;
    // Countries with identical averages share one dot, so neither hides the other.
    const merged = [];
    for (const d of res.dots) {
      const same = merged.find((m) => m.x === d.money && m.y === d.inflation);
      if (same) { same.names.push(d.name); continue; }
      merged.push({ x: d.money, y: d.inflation, names: [d.name] });
    }
    renderScatter($('pr-dots-chart'), {
      points: merged.map((d) => {
        const who = d.names.join(' and ');
        return { x: d.x, y: d.y, name: d.names.join(', '), text: `${who}: ${moneyWord().toLowerCase()} averaged ${pctS(d.x)} a year; inflation averaged ${pctS(d.y)}.` };
      }),
      xLabel: `${moneyWord()}, average % a year`,
      yLabel: 'Inflation, average % a year',
      format: (v) => `${v}%`,
      ariaLabel: `Scatter chart with one dot per country: average ${moneyWord().toLowerCase()} across and average inflation up.`,
    });
    $('pr-dots-note').textContent = n
      ? `${n} ${n === 1 ? 'country' : 'countries'}, over the shared years above. A handful of dots can't prove a pattern.`
      : 'No countries have enough data for these choices.';
    const head = ['Country', `${moneyWord()}, average % a year`, 'Inflation, average % a year'];
    $('pr-dots-table').replaceChildren(tableOf(head, res.dots.map((d) => [d.name, d.money.toFixed(1), d.inflation.toFixed(1)])));
    $('pr-dots-csv').onclick = () => downloadCsv(`money-and-prices-all-${state.period}-${state.delay}m.csv`, [
      ['Country', 'Strength', 'Correlation', 'Quarters', 'From', 'To', 'Money average %', 'Inflation average %'],
      ...res.ranked.map((r, i) => [r.name, r.result.label, r.result.r, r.result.n, r.result.first, r.result.last, res.dots[i].money, res.dots[i].inflation]),
    ]);
  }

  function renderSource(c) {
    const parts = [`Money: ${c.moneySource} (${c.moneySeries}). ${c.moneyAttribution}.`, `Inflation: ${c.inflationSource} (${c.inflationSeries}). ${c.inflationAttribution.replace(/\.?$/, '.')}`];
    if (c.inflationNote) parts.push(c.inflationNote);
    if (state.adjust) parts.push(c.realGdpSource ? `Real GDP: ${c.realGdpSource} (${c.realGdpSeries}).` : `Real GDP: ${c.realGdpUnavailable}`);
    if (c.stale) parts.push(`The latest update could not be completed, so these are the last good figures (retrieved ${c.retrieved}).`);
    $('pr-source').replaceChildren(parts.join(' '), ' How this is calculated: ', el('a', { href: 'explained.html#sources-money-prices', textContent: 'method and sources' }), '.');
  }

  onResize(() => render());
  render();
}
