// Housing page: "What moves with house prices?" Calculations and wording live in house-links.js.
import * as H from './house-links.js';
import { quarterLabel, quarterX, nameOf } from './housing.js';
import { STRENGTHS, fmtR, addQuarters } from './link.js';
import { renderLineChart, onResize } from './linechart.js';
import { renderExplainer } from './explainer.js';
import { initPicker } from './picker.js';
import { mergeQuery, LINK_KEYS, HOUSING_PAGE_KEYS } from './url.js';
import { dateLabel, pct, rbaYear } from './format.js';
import { flag } from './compare.js';

const $ = (id) => document.getElementById(id);
const el = (tag, { dataset, ...props } = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (dataset) Object.assign(e.dataset, dataset);
  e.append(...kids);
  return e;
};
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const COLOR = { house: 'var(--s4)', rates: 'var(--s3)', inflation: 'var(--s2)', money: 'var(--s1)', debt: 'var(--debt)', spending: 'var(--s5)' };
const QUICK_LABELS = { G7: 'G7', G20: 'G20', EU: 'EU', US: 'USA', GB: 'UK', NZ: 'New Zealand' };
const first = (m) => Object.keys(m).sort()[0];
const last = (m) => Object.keys(m).sort().at(-1);
const nameIn = (housing, c) => (c === 'XM' ? 'Euro area' : nameOf(housing, c));
const signedPct = (v) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${pct(Math.abs(v))}`);

/** The quarters both charts show: the period, cut to where either series has figures. */
function windowFor(period, m, y) {
  const p = H.PERIODS[period];
  const from = [p.from || '0000', [first(m), first(y)].sort()[0]].sort().at(-1);
  const to = [p.to || '9999', [last(m), last(y)].sort().at(-1)].sort()[0];
  return { from, to };
}

/** A small line for the country rows. Gaps stay gaps; a dashed line marks zero. */
function spark(map, from, to, color, label, step = 1) {
  const W = 160;
  const Hh = 36;
  const qs = [];
  for (let q = from; q <= to; q = addQuarters(q, step)) qs.push(q);
  const vals = qs.map((q) => map[q]).filter((v) => v != null);
  const s = svgEl('svg', { viewBox: `0 0 ${W} ${Hh}`, width: W, height: Hh, class: 'hl-spark', 'aria-hidden': 'true' });
  if (!vals.length) return s;
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const X = (i) => 2 + (i / Math.max(1, qs.length - 1)) * (W - 4);
  const Y = (v) => 3 + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (Hh - 6);
  s.append(svgEl('line', { x1: 0, x2: W, y1: Y(0), y2: Y(0), stroke: 'var(--text-3)', 'stroke-dasharray': '2 3' }));
  let d = '';
  qs.forEach((q, i) => {
    const v = map[q];
    if (v == null) return;
    d += `${i && map[qs[i - 1]] != null ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  });
  s.append(svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': 1.75 }));
  const t = svgEl('title');
  t.textContent = label;
  s.prepend(t);
  return s;
}

/** Quarters from..to; for yearly figures only the quarter each year ends in. */
function keysIn(from, to, m) {
  const qs = [];
  for (let q = from; q <= to; q = addQuarters(q, 1)) qs.push(q);
  if (!m?.yearly) return qs;
  return qs.filter((q) => q.endsWith(`-Q${m.endQ}`));
}

export function initHouseLinks({ housing, links, money, history: debtHistory, payments, coverage, explainers }) {
  if (!housing?.countries || !links?.australia) {
    $('hl-finding').textContent = 'What moves with house prices? Data unavailable: the figures could not be loaded.';
    $('hlw-finding').textContent = 'Data unavailable.';
    return;
  }
  $('hl-source').firstChild.textContent = rbaYear($('hl-source').firstChild.textContent, links.generatedAt);
  const data = { housing, links, money, history: debtHistory, payments, coverage };
  const state = H.parseLinkState(location.search, data);
  let notice = state.notice;
  const save = () => {
    const q = mergeQuery(location.search, HOUSING_PAGE_KEYS, LINK_KEYS, H.serializeLinkState(state));
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
  };
  const opts = () => ({ measure: state.measure, delay: state.delay, period: state.period, basis: state.basis, rate: state.rate });

  // ===== controls =====
  const seg = (id, entries, key, onPick) => {
    const box = $(id);
    for (const [k, label] of entries) {
      const b = el('button', { type: 'button', textContent: label });
      b.dataset.k = String(k);
      b.addEventListener('click', () => onPick(k));
      box.append(b);
    }
    return () => {
      for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.k === String(state[key])));
    };
  };
  const pressMeasure = seg('hl-measures', H.MEASURE_ORDER.map((k) => [k, H.MEASURES[k].label]), 'measure', (k) => {
    if (k === state.measure) return;
    const was = state.measure;
    state.measure = k;
    const changes = [];
    const r = H.resolveCountry(data, k, state.country, { rate: state.rate });
    if (r.country !== state.country) changes.push(r.notice);
    state.country = r.country;
    const dl = H.delayFor(k, state.delay);
    if (dl.notice) {
      state.delay = dl.delay;
      changes.push(dl.notice);
    }
    if (k === 'inflation' && state.basis === 'real') {
      state.basis = 'nominal';
      changes.push(`House prices are now shown before inflation. ${H.INFLATION_BASIS_REASON}`);
    }
    notice = changes.join(' ') || null;
    if (was !== k) fillCountries();
    renderAll();
  });
  const pressPeriod = seg('hl-periods', H.PERIOD_ORDER.map((k) => [k, H.PERIODS[k].label]), 'period', (k) => { state.period = k; notice = null; renderAll(); });
  const pressBasis = seg('hl-basis', Object.entries(H.BASES), 'basis', (k) => { state.basis = k; notice = null; renderAll(); });
  // Delay buttons depend on the measure: months for quarterly figures, years for yearly ones.
  const delayBox = $('hl-delay');
  let delayFreq = null;
  const pressDelay = () => {
    const f = H.MEASURES[state.measure].freq;
    if (f !== delayFreq) {
      delayFreq = f;
      delayBox.replaceChildren(...H.delaysFor(state.measure).map((d) => {
        const b = el('button', { type: 'button', textContent: H.delayShort(d, f === 'y') });
        b.dataset.k = String(d);
        b.addEventListener('click', () => { state.delay = d; notice = null; renderAll(); });
        return b;
      }));
    }
    for (const b of delayBox.children) b.setAttribute('aria-pressed', String(b.dataset.k === String(state.delay)));
  };
  const pressRate = seg('hl-rate', Object.entries(H.RATE_KINDS), 'rate', (k) => { state.rate = k; notice = null; renderAll(); });

  // An old link to the hidden home loan rate: show the button that switches back to the cash rate.
  if (state.rate === 'homeLoan' && !links.australia.homeLoan?.values) $('hl-more').open = true;

  const select = $('hl-country');
  function fillCountries() {
    const codes = Object.keys(housing.countries).filter((c) => c !== 'AU').sort((a, b) => nameIn(housing, a).localeCompare(nameIn(housing, b)));
    select.replaceChildren(...['AU', ...codes].map((c) => {
      const ok = H.hasMeasure(data, c, state.measure);
      const o = el('option', { value: c, textContent: `${nameIn(housing, c)}${ok ? '' : ` (no ${H.MEASURES[state.measure].noun} figures)`}`, disabled: !ok });
      return o;
    }));
    select.value = state.country;
  }
  select.addEventListener('change', () => {
    state.country = select.value;
    notice = null;
    renderAll();
  });
  fillCountries();

  // ===== main view =====
  let charts = null;
  function renderMain() {
    const o = opts();
    const res = H.analyse(data, state.country, o);
    const m = H.measureSeries(data, state.country, state.measure, o);
    const w = H.words(state.measure, { code: state.country, rate: state.rate });
    pressMeasure(); pressPeriod(); pressBasis(); pressDelay(); pressRate();
    select.value = state.country;

    $('hl-notice').textContent = notice || '';
    $('hl-notice').hidden = !notice;
    $('hl-finding').textContent = H.finding(data, res, o).text;
    $('hl-result').textContent = H.resultLine(res);
    $('hl-delay-now').textContent = H.delayStatement(state.delay, res.yearly);
    const yearly = Boolean(m.yearly);
    const fy = m.yearKind === 'fy';
    const periodFrom = H.PERIODS[state.period].from ?? null;
    // Years covering central government only are marked where they sit beside years for all levels.
    const central = (q) => m.coverage === 'mixed' && m.level?.[q] != null && H.isCentral(m, q);
    const unitWord = yearly ? 'year' : 'quarter';
    const lab = (q) => H.pointLabel(q, m);
    $('hl-link-note').textContent = `The two charts share one timeline. Point at, tap, or use the arrow keys on either chart to see the same ${unitWord} on both.`;

    // House prices before or after inflation: inflation always uses before.
    const inflation = state.measure === 'inflation';
    for (const b of $('hl-basis').children) b.disabled = inflation && b.dataset.k === 'real';
    $('hl-basis-why').textContent = inflation ? `"After inflation" is turned off for this measure. ${H.INFLATION_BASIS_REASON}` : '';
    $('hl-basis-why').hidden = !inflation;
    // The choice of rate is shown only when there is one, or when an old link asked for the hidden one.
    $('hl-rate-row').hidden = !(state.measure === 'rates' && state.country === 'AU' && (links.australia.homeLoan?.values || state.rate === 'homeLoan'));

    // Explainers beside each chart, and the three questions for this measure.
    renderExplainer($('hl-measure-ex'), H.explainerKey(data, state.measure, state.country, state.rate), explainers, {});
    H.QUESTION_KEYS(state.measure).forEach((k, i) => {
      $(`hl-q${i + 1}-label`).textContent = explainers?.items?.[k]?.title || '';
      renderExplainer($(`hl-q${i + 1}`), k, explainers, {});
    });
    $('hl-research-box').hidden = state.measure !== 'rates';
    $('hl-measure-note').textContent = H.measureNote(state.measure, m, periodFrom);

    const basisWord = res.basis === 'real' ? 'after inflation' : 'before inflation';
    $('hl-top-title').textContent = yearly
      ? `House prices in ${nameIn(housing, state.country)}: growth over each ${fy ? 'financial year' : 'year'} (to the ${H.QUARTER_MONTH[m.endQ]} quarter), ${basisWord}`
      : `House prices in ${nameIn(housing, state.country)}: 12-month growth, ${basisWord}`;
    const cov = H.coverageLabel(m, periodFrom);
    const where = `${nameIn(housing, state.country)}${cov ? ` (${cov.toLowerCase()})` : ''}`;
    $('hl-bottom-title').textContent = m.available ? `${w.title}, ${where}: ${w.compared.charAt(0).toLowerCase()}${w.compared.slice(1)}` : `${w.title}, ${where}`;

    // Today's cash rate is shown on its own; the charts use quarterly averages.
    const t = links.australia.today;
    const showToday = state.measure === 'rates' && state.country === 'AU' && state.rate === 'cash' && t;
    $('hl-today').hidden = !showToday;
    if (showToday) {
      $('hl-today').replaceChildren('Cash rate target today: ', el('strong', { textContent: pct(t.rate, 2) }), `, since ${dateLabel(t.since)} (RBA Table A2${t.published ? `, updated ${t.published.replace(/-/g, ' ')}` : ''}). The charts use quarterly averages.`);
    }

    // Two charts on one timeline: house prices above, the measure below. Never two scales on one chart.
    if (!m.available) {
      for (const id of ['hl-chart-house', 'hl-chart-measure']) $(id).replaceChildren(el('p', { className: 'unavailable', textContent: `Data unavailable. ${m.reason || ''}`.trim() }));
      $('hl-table').replaceChildren();
      charts = null;
    } else {
      const y = H.houseGrowth(data, state.country, res.basis);
      // Budget estimates (federal debt and spending) are shown dashed after the last actual year, never used in the result.
      const proj = {};
      if (yearly && m.projected && Object.keys(m.projected).length && !H.PERIODS[state.period].to) {
        const merged = { ...m.level, ...m.projected };
        const ch = H.change1y(merged);
        for (const k of Object.keys(m.projected)) if (ch[k] != null) proj[k] = ch[k];
      }
      const win = windowFor(state.period, { ...m.x, ...proj }, y);
      const qs = keysIn(win.from, win.to, m);
      const xDomain = [quarterX(qs[0] || win.from), quarterX(qs.at(-1) || win.to)];
      const narrow = ($('hl-chart-house').clientWidth || 720) < 500;
      const levelName = state.measure === 'rates' ? (state.country === 'AU' && state.rate === 'homeLoan' ? 'advertised rate' : state.country === 'AU' ? 'cash rate' : 'rate') : yearly ? '% of GDP' : null;
      const houseName = yearly ? 'House prices, growth over the year' : 'House prices, 12-month growth';
      const top = {
        series: [{ name: houseName, shortName: 'House prices', endLabel: 'Houses', color: COLOR.house, width: 2.5, points: qs.map((q) => ({ x: quarterX(q), label: lab(q), value: y[q] ?? null })) }],
        formatY: (v) => `${v}%`,
        formatValue: (v) => signedPct(v),
        xDomain,
        height: narrow ? 200 : 240,
        keyboard: true,
        hoverGaps: true,
        ariaLabel: `Line chart: ${houseName.toLowerCase()}, ${nameIn(housing, state.country)}, ${basisWord}, ${lab(qs[0])} to ${lab(qs.at(-1))}. Use the arrow keys to move along it. The same figures are in a table under Details and sources.`,
      };
      const bottom = {
        series: [{
          name: w.compared, shortName: w.title, endLabel: narrow ? w.title.split(' ')[0] : w.title, color: COLOR[state.measure], width: 2,
          points: qs.map((q) => {
            const isProj = proj[q] != null && m.x[q] == null;
            const lv = isProj ? m.projected[q] : m.level?.[q];
            const note = !levelName || lv == null ? '' : yearly ? `(${pct(lv, 1)} of GDP${isProj ? ', budget estimate' : ''}${central(q) ? ', central government only' : ''})` : `(${levelName} ${pct(lv, 2)})`;
            return { x: quarterX(q), label: lab(q), value: isProj ? proj[q] : m.x[q] ?? null, projected: isProj, note };
          }),
        }],
        projectedNote: 'budget estimate',
        formatY: (v) => (H.inPoints(state.measure) ? `${v > 0 ? '+' : ''}${v}` : `${v}%`),
        formatValue: (v) => H.comparedText(state.measure, v),
        xDomain,
        height: narrow ? 200 : 240,
        keyboard: true,
        hoverGaps: true,
        ariaLabel: `Line chart: ${w.compared.toLowerCase()}, ${nameIn(housing, state.country)}, on the same timeline as the house price chart above. Use the arrow keys to move along it.`,
      };
      charts = { top, bottom };
      drawCharts();

      // The same figures as a table.
      const table = el('table');
      table.append(el('caption', { textContent: `Both charts as a table, ${lab(qs[0])} to ${lab(qs.at(-1))}${Object.keys(proj).length ? '. Budget estimates are marked and are not used in the result' : ''}` }));
      const heads = [yearly ? (fy ? 'Financial year' : 'Year') : 'Quarter', `${houseName} (${basisWord})`, w.compared, ...(levelName ? [yearly ? `${w.title} (% of GDP)` : `${w.title} (quarterly average)`] : [])];
      table.append(el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col', textContent: h })))));
      const tb = el('tbody');
      for (const q of [...qs].reverse()) {
        const isProj = proj[q] != null && m.x[q] == null;
        const lv = isProj ? m.projected[q] : m.level?.[q];
        tb.append(el('tr', {},
          el('th', { scope: 'row', textContent: `${lab(q)}${isProj ? ' (budget estimate)' : ''}${central(q) ? ' (central government only)' : ''}` }),
          el('td', { textContent: signedPct(y[q]) }),
          el('td', { textContent: H.comparedShort(state.measure, isProj ? proj[q] : m.x[q]) }),
          ...(levelName ? [el('td', { textContent: lv != null ? pct(lv, yearly ? 1 : 2) : '–' })] : [])));
      }
      table.append(tb);
      $('hl-table').replaceChildren(table);
    }

    // Every delay together. None is highlighted.
    const rows = H.delayTable(data, state.country, o);
    const dt = el('table');
    dt.append(el('caption', { textContent: `Every delay, for ${nameIn(housing, state.country)}, ${H.PERIODS[state.period].label.toLowerCase()}, house prices ${res.basis === 'real' ? 'after' : 'before'} inflation` }));
    dt.append(el('thead', {}, el('tr', {}, ...['Delay', 'Correlation', 'Link', 'Direction', yearly ? 'Years' : 'Quarters'].map((h) => el('th', { scope: 'col', textContent: h })))));
    const dtb = el('tbody');
    for (const r of rows) {
      dtb.append(el('tr', {},
        el('th', { scope: 'row', textContent: H.delayShort(r.delay, r.yearly) }),
        el('td', { textContent: r.enough ? fmtR(r.r) : '–' }),
        el('td', { textContent: r.available ? (r.enough ? (r.flat ? 'No clear link' : r.label) : 'Too little data') : 'Data unavailable' }),
        el('td', { textContent: H.directionShort(r, state.measure, { code: state.country, rate: state.rate }) || '–' }),
        el('td', { textContent: String(r.n) })));
    }
    dt.append(dtb);
    $('hl-delays').replaceChildren(dt);

    const pc = H.pandemicCheck(data, state.country, o);
    $('hl-pandemic').textContent = pc ? pc.sentence : `This period has no ${unitWord}s from 2020 to 2023, so there is nothing to leave out.`;

    // Methods and sources for what is shown.
    const methods = [
      `House prices: 12-month growth of the BIS index ${res.basis === 'real' ? 'after inflation (Q:XX:R:628)' : 'before inflation (Q:XX:N:628)'}: index ÷ index a year earlier − 1.`,
    ];
    if (state.measure === 'rates' && state.country === 'AU' && m.available) methods.push(`${links.australia[state.rate === 'homeLoan' ? 'homeLoan' : 'cash'].name} (${links.australia[state.rate === 'homeLoan' ? 'homeLoan' : 'cash'].series}): ${links.australia[state.rate === 'homeLoan' ? 'homeLoan' : 'cash'].method} Change over 12 months = quarterly average − quarterly average a year earlier.`);
    else if (state.measure === 'rates' && m.available) methods.push(`Central bank rate (${m.series}): average over every calendar day of the quarter. A rate holds its value until the central bank changes it, so weekends and holidays take the last rate set. Change over 12 months = quarterly average − quarterly average a year earlier, never across a switch to a different rate${m.breaks?.length ? ` (switches: ${m.breaks.map(quarterLabel).join(', ')})` : ''}. What the BIS says about this series: ${m.note}`);
    if (state.measure === 'inflation' && m.available) methods.push(`Inflation (${m.series}): consumer price index, average of each quarter, compared with the same quarter a year earlier.`);
    if (state.measure === 'money' && m.available) methods.push(`Money supply (${m.series}): 12-month growth in the last month of each quarter, as on the Money & prices page.${m.shared ? ` Euro area figure, used from ${quarterLabel(m.euroFrom)}, when ${nameIn(housing, state.country)} joined the euro.` : ''}`);
    if (yearly && m.available && m.coverage === 'federal') {
      methods.push(state.measure === 'debt'
        ? `Federal gross debt as % of GDP at 30 June each year (${debtHistory?.source || 'data/history.json'}). Change over the year = this year's figure − last year's, in percentage points. Each financial year is matched with house price growth to the June quarter, when the financial year ends. Budget estimates are never used.`
        : `Federal payments as % of GDP, financial years to 30 June (${payments?.source}). Change over the year = this year's figure − last year's, in percentage points. Each financial year is matched with house price growth to the June quarter. Estimates (from ${payments?.estimatesFrom}) are never used.`);
    } else if (yearly && m.available) {
      methods.push(`${state.measure === 'debt' ? 'Government debt' : 'Government spending'} as % of GDP: ${m.series}. Coverage: ${H.coverageLabel(m).toLowerCase()} (${coverage.source}).${coverage[state.measure][state.country]?.note ? ` ${coverage[state.measure][state.country].note}` : ''}${m.breaks.length ? ` The file marks ${lab(m.breaks[0])} as the first year for all levels of government, so no change is calculated for that year.` : ''} Change over the year in percentage points. Each year is matched with house price growth to the ${H.QUARTER_MONTH[m.endQ]} quarter, when it ends${m.months ? `: this country's years run ${m.months}. ${m.yearNote}` : ' (calendar years).'} Reporting years: ${coverage.reportingSource}. Those notes describe recent figures; the IMF does not say whether earlier decades follow the same years.`);
    }
    methods.push(`Correlation: Pearson correlation of the pairs, rounded to two places; the label comes from the rounded number. At least ${res.min} ${res.unit} are needed for a label.`);
    $('hl-methods').replaceChildren(...methods.map((t2) => el('li', { textContent: t2 })));
    renderRatePeriods();
    renderGlance();
  }

  // ===== all five at a glance =====
  function renderGlance() {
    const g = H.glance(data, state.country, { period: state.period });
    $('hl-glance-intro').textContent = H.glanceIntro(data, g);
    $('hl-glance-head').textContent = `All five at a glance: ${nameIn(housing, state.country)}`;
    const t = el('table');
    t.append(el('caption', { textContent: `Each measure and house prices a year later, ${g.span ? `${g.yearKind === 'fy' ? 'financial years' : 'years'} ${g.span}` : 'no shared years'}. Fixed order, not sorted.` }));
    t.append(el('thead', {}, el('tr', {}, ...['Measure', 'House prices (top) and the measure (bottom)', 'Link'].map((h) => el('th', { scope: 'col', textContent: h })))));
    const tb = el('tbody');
    for (const r of g.rows) {
      const name = r.measure === 'debt' || r.measure === 'spending' ? `${H.MEASURES[r.measure].label}${r.available ? ` (${H.coverageShort(r.m, g.years[0])})` : ''}` : H.MEASURES[r.measure].label;
      const cell = el('td', { dataset: { label: 'Charts' } });
      if (r.available && g.years.length) {
        const yMap = Object.fromEntries(r.pairs.map((p) => [p.xp, p.y]));
        const xMap = Object.fromEntries(r.pairs.map((p) => [p.xp, p.x]));
        cell.append(el('div', { className: 'hl-glance-sparks' },
          spark(yMap, g.years[0], g.years.at(-1), COLOR.house, `House prices a year later, ${name}`, 4),
          spark(xMap, g.years[0], g.years.at(-1), COLOR[r.measure], name, 4)));
      } else cell.textContent = '–';
      tb.append(el('tr', {},
        el('th', { scope: 'row', textContent: name }),
        cell,
        el('td', { dataset: { label: 'Link' }, textContent: H.glanceText(r, g, state.country) })));
    }
    t.append(tb);
    $('hl-glance').replaceChildren(t);
  }

  function drawCharts() {
    if (!charts) return;
    let a = null;
    let b = null;
    a = renderLineChart($('hl-chart-house'), { ...charts.top, onHover: (x) => b?.highlight(x) });
    b = renderLineChart($('hl-chart-measure'), { ...charts.bottom, onHover: (x) => a?.highlight(x) });
  }
  onResize(drawCharts);

  // ===== rising and falling rates (Australia) =====
  function renderRatePeriods() {
    const show = state.measure === 'rates' && state.country === 'AU';
    $('hl-cycles-block').hidden = !show;
    if (!show) return;
    const basis = H.effectiveBasis(state.measure, state.basis);
    const index = H.toMap(housing.countries.AU[basis]);
    const rows = H.ratePeriodRows(links.australia.decisions, index, new Date().toISOString().slice(0, 10));
    $('hl-cycle-rule').textContent = H.RATE_PERIOD_RULE;
    const t = el('table');
    t.append(el('caption', { textContent: `Main periods of rising and falling cash rates since 1990, and house prices ${basis === 'real' ? 'after' : 'before'} inflation` }));
    t.append(el('thead', {}, el('tr', {}, ...['Period', 'Cash rate', 'House prices during', 'Following 12 months'].map((h) => el('th', { scope: 'col', textContent: h })))));
    const tb = el('tbody');
    const mon = (d) => dateLabel(d).replace(/^\d+ /, '');
    for (const r of [...rows].reverse()) {
      const span = r.start === r.end ? mon(r.start) : `${mon(r.start)} to ${mon(r.end)}`;
      tb.append(el('tr', {},
        el('th', { scope: 'row', textContent: `${r.dir === 'up' ? 'Rising' : 'Falling'}: ${span}${r.underWay ? ' (still under way)' : ''}` }),
        el('td', { dataset: { label: 'Cash rate' } }, H.pointsText(r.change), el('br'), el('span', { className: 'small-note', textContent: `${pct(r.from, 2)} to ${pct(r.to, 2)}, ${r.moves} move${r.moves === 1 ? '' : 's'}` })),
        el('td', { dataset: { label: 'House prices during' }, textContent: r.during == null ? '–' : `${signedPct(r.during)}${r.soFar ? ` so far (to the ${quarterLabel(r.duringTo)})` : ''}` }),
        el('td', { dataset: { label: 'Following 12 months' }, textContent: r.following == null ? r.followingNote || '–' : signedPct(r.following) })));
    }
    t.append(tb);
    $('hl-cycles').replaceChildren(t);
  }

  // ===== other countries =====
  const picker = initPicker({
    housing,
    quick: H.QUICK,
    labels: QUICK_LABELS,
    els: { quick: $('hlw-quick'), chips: $('hlw-chips'), input: $('hlw-input'), list: $('hlw-list'), error: $('hlw-error'), more: $('hlw-more') },
    idPrefix: 'hlw-opt',
    get: () => state.selected,
    set: (sel) => {
      state.selected = sel;
      save();
      renderWorld();
    },
  });

  function renderWorld() {
    picker.render();
    const o = opts();
    const { end, rows } = H.compareRows(data, state.selected, o);
    const w = H.words(state.measure, { code: 'XX' });
    const ok = rows.filter((r) => r.available);
    const found = H.compareFinding(rows, state.measure, state.delay);
    $('hlw-finding').textContent = found.text;
    $('hlw-finding-detail').textContent = found.detail;
    const yearly = H.isYearly(state.measure);
    const endText = !end ? '' : yearly ? `ends in ${end.slice(0, 4)} (house prices to the December quarter${ok.some((r) => r.m.endQ !== 4) ? ", or to the end of a country's own reporting year" : ''})` : `ends in the ${quarterLabel(end)}`;
    $('hlw-showing').replaceChildren('Showing: ', el('strong', { textContent: `${H.MEASURES[state.measure].label.toLowerCase()}${yearly ? ' (IMF figures)' : ''}, ${H.PERIODS[state.period].label.toLowerCase()}, ${state.delay ? `house prices ${H.delayShort(state.delay, yearly)} later` : 'no delay'}, house prices ${H.effectiveBasis(state.measure, state.basis) === 'real' ? 'after' : 'before'} inflation` }),
      end ? `. Every country uses the same period and delay, and ${endText}. Change these above.` : '.');
    $('hlw-gov-note').hidden = !yearly;
    $('hlw-gov-note').textContent = yearly ? `${H.coverageNote(data, rows, { period: state.period, end })} ${H.SHARE_OF_GDP}` : '';
    $('hlw-rates-note').hidden = state.measure !== 'rates';
    $('hlw-euro-note').hidden = !(state.measure !== 'inflation' && rows.some((r) => r.euro));
    $('hlw-euro-note').textContent = state.measure === 'rates'
      ? "Euro countries share one central bank rate, set by the European Central Bank, from the year they joined. It is one figure, not a separate figure for each country; only their house prices differ."
      : 'Euro countries share one money supply figure for the whole euro area, from the year they joined. It is one figure, not a separate figure for each country; only their house prices differ.';
    const notes = state.selected.filter((c) => housing.groups[c]).map((g) => `${housing.groups[g].label}: members are shown side by side. This site does not calculate a ${housing.groups[g].label} average or a group result.`);
    $('hlw-group-note').replaceChildren(...notes.map((t) => el('p', { className: 'note', textContent: t })));

    const list = el('ul', { className: 'hl-rows' });
    for (const r of ok) {
      const res = r.res;
      const from = res.first ? [res.first, H.PERIODS[state.period].from || res.first].sort().at(-1) : null;
      const { m, y } = r;
      const li = el('li', { className: `hl-row${r.isAustralia ? ' au' : ''}` });
      const head = el('p', { className: 'hl-row-head' }, el('strong', { textContent: `${r.isAustralia ? `${flag('AU')} ` : ''}${r.name}` }));
      const label = !res.enough ? `Too little data for a reliable answer (${res.n} ${res.unit})` : res.flat ? 'No clear link' : `${STRENGTHS.find((s) => s.key === res.strength).key === 'none' ? 'No clear link' : `${res.label} link`} (${fmtR(res.r)}). ${H.directionShort(res, state.measure, { code: r.code, coverage: 'all' })}. ${res.n} ${res.unit}, ${H.spanText(res)}.`;
      head.append(el('span', { textContent: label }));
      li.append(head);
      if (from && end) {
        const lvl = r.latest.level;
        const step = yearly ? 4 : 1;
        const mLabel = r.euro ? `${H.MEASURES[state.measure].label} (euro area)` : yearly ? `${H.MEASURES[state.measure].label} (${H.coverageShort(m, from)})` : H.MEASURES[state.measure].label;
        li.append(el('div', { className: 'hl-sparks' },
          el('div', {}, el('span', { className: 'hl-spark-label', textContent: 'House prices' }), spark(y, from, r.end, COLOR.house, `House prices, ${yearly ? 'growth over the year' : '12-month growth'}, ${r.name}`, step)),
          el('div', {}, el('span', { className: 'hl-spark-label', textContent: mLabel }), spark(m.x, from, r.end, COLOR[state.measure], `${w.compared}, ${r.name}`, step))));
        const when = (q) => H.pointLabel(q, m);
        const extra = !lvl ? '' : yearly ? `, ${pct(lvl.v, 1)} of GDP` : `, rate ${pct(lvl.v, 2)}`;
        li.append(el('p', { className: 'small-note', textContent: `Latest: house prices ${signedPct(r.latest.house?.v)} over ${yearly ? 'the year' : '12 months'} (${when(r.end)}); ${H.MEASURES[state.measure].label.toLowerCase()} ${H.comparedText(state.measure, r.latest.x.v)}${H.inPoints(state.measure) ? ` over ${yearly ? 'the year' : '12 months'}` : ''}${extra} (${when(r.latest.x.q)}).` }));
      }
      list.append(li);
    }
    $('hlw-rows').replaceChildren(list);

    const missing = rows.filter((r) => !r.available);
    $('hlw-missing').replaceChildren(...(missing.length
      ? missing.map((r) => el('li', {}, el('strong', { textContent: `${r.name}: ` }), r.reason))
      : [el('li', { textContent: 'Every country chosen has figures for this measure.' })]));
  }

  function renderAll() {
    save();
    renderMain();
    renderWorld();
  }
  renderAll();
}
