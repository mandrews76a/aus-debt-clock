// What moves together? Any two measures on the site, for Australia and other countries.
// Calculations and wording live in links.js.
import { loadData } from './data.js';
import { renderAllExplainers, renderExplainer } from './explainer.js';
import * as L from './links.js';
import { QUICK, QUICK_LABELS, quarterLabel, quarterX, nameOf } from './housing.js';
import { addQuarters } from './link.js';
import { renderLineChart, onResize } from './linechart.js';
import { initPicker } from './picker.js';
import { mergeQuery } from './url.js';
import { dateLabel } from './format.js';
import { $, el, bars, link, unavailable } from './economy-ui.js';

const d = await loadData(['economy', 'housing', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'link-reasons', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.economy || !d.housing || !d['house-links']) unavailable('lk-finding', 'lc-finding', 'lg-finding', 'lw-finding');
else init({ economy: d.economy, housing: d.housing, links: d['house-links'], money: d['money-prices'], history: d.history, payments: d['federal-payments'], coverage: d['imf-coverage'] }, d['link-reasons'], d.explainers);

function init(data, reasons, explainers) {
  let { state, controls, notice } = L.settle(data, L.parse(location.search, data));
  const update = (change) => {
    ({ state, controls, notice } = L.settle(data, { ...state, ...change }));
    render();
  };
  const country = (c = state.country) => (c === 'XM' ? 'Euro area' : nameOf(data.housing, c));

  // ===== controls =====
  const select = (id, entries, onPick) => {
    $(id).replaceChildren(...entries.map(([v, t]) => el('option', { value: v, textContent: t })));
    $(id).addEventListener('change', () => onPick($(id).value));
  };
  // A measure with no figures at all is offered only when an old link asks for it.
  const offered = (k) => L.series(data, 'AU', k).available || [state.a, state.b].includes(k);
  const measures = L.ORDER.filter(offered).map((k) => [k, L.MEASURES[k].label]);
  // Choosing the measure already on the other side swaps the two.
  select('lk-a', measures, (v) => update(v === state.b ? { a: v, b: state.a } : { a: v }));
  select('lk-b', measures, (v) => update(v === state.a ? { b: v, a: state.b } : { b: v }));
  select('lk-country', Object.keys(data.housing.countries).map((c) => [c, country(c)]).sort((x, y) => (y[0] === 'AU') - (x[0] === 'AU') || x[1].localeCompare(y[1])), (v) => update({ country: v }));
  $('lk-swap').addEventListener('click', () => update({ a: state.b, b: state.a }));
  const seg = (id, entries, key) => {
    $(id).replaceChildren(...entries.map(([k, t]) => {
      const b = el('button', { type: 'button', textContent: t });
      b.setAttribute('aria-pressed', String(k === state[key]));
      b.addEventListener('click', () => { update({ [key]: k }); [...$(id).children].find((x) => x.textContent === t)?.focus(); });
      return b;
    }));
  };
  for (const [a, b] of L.POPULAR) {
    const btn = el('button', { type: 'button', className: 'btn', textContent: `${L.MEASURES[a].label} and ${L.MEASURES[b].label.toLowerCase()}` });
    btn.dataset.pair = `${a},${b}`;
    btn.addEventListener('click', () => update({ a, b }));
    $('lk-popular').append(btn);
  }
  $('lc-control').addEventListener('change', () => update({ control: $('lc-control').value }));
  const picker = initPicker({
    housing: data.housing, quick: QUICK, labels: QUICK_LABELS, idPrefix: 'lw-opt',
    els: { quick: $('lw-quick'), chips: $('lw-chips'), input: $('lw-input'), list: $('lw-list'), error: $('lw-error'), more: $('lw-more') },
    get: () => state.selected,
    set: (selected) => update({ selected }),
  });

  // ===== the pair =====
  let charts = null;
  function drawCharts() {
    if (!charts) return;
    let busy = false;
    const views = charts.map((c, i) => renderLineChart($(`lk-chart-${'ab'[i]}`), {
      ...c,
      onHover: (x) => { if (busy) return; busy = true; views?.[1 - i]?.highlight(x); busy = false; },
    }));
  }
  onResize(drawCharts);

  function renderPair(res) {
    const { a, b } = state;
    const f = L.finding(data, res);
    $('lk-finding').textContent = f.text;
    $('lk-result').textContent = L.resultLine(res);
    $('lk-delay-now').textContent = res.available ? (res.delay ? `The second measure is taken ${L.delayShort(res.delay, res.yearly).toLowerCase()} after the first.` : `Both are taken in the same ${res.yearly ? 'year' : 'quarter'}.`) : '';
    const S = [a, b].map((k) => L.series(data, state.country, k));
    const Y = S.find((s) => s.yearly);
    const p = L.PERIODS[state.period];
    const all = S.flatMap((s) => (s.available ? Object.keys(s.x) : [])).sort();
    const from = [p.from ?? '0000', S.map((s) => (s.available ? Object.keys(s.x).sort()[0] : null)).filter(Boolean).sort()[0] ?? ''].sort().at(-1);
    const to = [p.to ?? '9999', all.at(-1) ?? ''].sort()[0];
    const qs = [];
    if (all.length) for (let q = from; q <= to; q = addQuarters(q, 1)) if (!Y || q.endsWith(`-Q${Y.endQ}`)) qs.push(q);
    const lab = (q) => (Y ? L.pointLabel(q, Y) : quarterLabel(q));
    const narrow = ($('lk-chart-a').clientWidth || 720) < 500;
    charts = null;
    S.forEach((s, i) => {
      const k = [a, b][i];
      const w = L.wordsFor(k, state.country);
      const id = 'ab'[i];
      $(`lk-title-${id}`).textContent = `${w.label}, ${country()}: ${L.unitText(k, state.country, Boolean(Y))}`;
      if (!s.available) $(`lk-chart-${id}`).replaceChildren(el('p', { className: 'unavailable', textContent: `Data unavailable. ${s.reason}` }));
    });
    if (S.every((s) => s.available) && qs.length) {
      charts = S.map((s, i) => {
        const k = [a, b][i];
        const w = L.wordsFor(k, state.country);
        return {
          series: [{ name: w.label, endLabel: narrow ? w.label.split(' ')[0] : w.label, color: k === 'debt' ? 'var(--debt)' : i ? 'var(--s2)' : 'var(--s1)', width: 2.25, points: qs.map((q) => ({ x: quarterX(q), label: lab(q), value: s.x[q] ?? null })) }],
          formatY: (v) => (L.MEASURES[k].points ? `${v > 0 ? '+' : ''}${v}`.replace('-', '−') : `${v}%`.replace('-', '−')),
          formatValue: (v) => L.show(k, v),
          xDomain: [quarterX(qs[0]), quarterX(qs.at(-1))],
          height: narrow ? 180 : 210,
          keyboard: true,
          hoverGaps: true,
          ariaLabel: `Line chart: ${w.label}, ${country()}, ${L.unitText(k, state.country, Boolean(Y))}, ${lab(qs[0])} to ${lab(qs.at(-1))}. Use the arrow keys to move along it. The same figures are in a table under Details and sources.`,
        };
      });
      drawCharts();
    } else $('lk-chart-b').childElementCount || $('lk-chart-b').replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));

    const heads = [Y ? 'Year' : 'Quarter', ...[a, b].map((k) => `${L.wordsFor(k, state.country).label}: ${L.unitText(k, state.country, Boolean(Y))}`)];
    $('lk-table').replaceChildren(S.every((s) => s.available) ? table(heads, [...qs].reverse().map((q) => [lab(q), L.show(a, S[0].x[q]), L.show(b, S[1].x[q])])) : '');
    $('lk-series').replaceChildren(...S.map((s, i) => el('li', {}, el('strong', { textContent: `${L.wordsFor([a, b][i], state.country).label}: ` }), s.available ? `${s.series}.${s.stale ? ' The last download failed its checks, so these are the last good figures.' : ''}` : `Data unavailable. ${s.reason}`)));
    const share = [a, b].some((k) => ['debt', 'spending'].includes(k));
    $('lk-share').hidden = !share;
  }

  function table(heads, rows, caption) {
    return el('table', {}, ...(caption ? [el('caption', { textContent: caption })] : []),
      el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col', textContent: h })))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el(i ? 'td' : 'th', { ...(i ? {} : { scope: 'row' }), textContent: c }))))));
  }

  // ===== clues about cause =====
  function renderClues(res) {
    const { a, b, country: c } = state;
    const o = { period: state.period, delay: state.delay };
    $('lc-body').hidden = !res.available;
    if (!res.available) { $('lc-finding').textContent = 'There are no clues to show for this pair'; return; }
    $('lc-finding').textContent = `Does ${L.midName(a, c)} affect ${L.midName(b, c)}? These figures alone can't say`;

    const w = L.whichFirst(data, c, a, b, o);
    $('lc-first').textContent = w.text;
    const [A, B] = [a, b].map((k) => L.wordsFor(k, c).label);
    $('lc-first-table').replaceChildren(table(['Order', 'Link', 'Correlation', res.yearly ? 'Years' : 'Quarters'], w.rows.map((r) => [
      r.lead === null ? L.delayShort(0, res.yearly) : `${r.lead === 'a' ? A : B} first, by ${L.delayShort(r.delay, res.yearly).toLowerCase()}`,
      L.linkLabel(r.res), r.res.enough && !r.res.flat ? L.fmtR(r.res.r) : '–', String(r.res.n)])));

    $('lc-halves').textContent = L.halves(data, c, a, b, o).text;
    const pan = L.pandemic(data, c, a, b, o);
    $('lc-pandemic').textContent = pan ? pan.text : 'The period chosen has no figures from 2020 to 2023.';

    $('lc-control').replaceChildren(...controls.map((k) => el('option', { value: k, textContent: L.wordsFor(k, c).label })));
    if (state.control) $('lc-control').value = state.control;
    $('lc-control-row').hidden = !controls.length;
    $('lc-allow').textContent = L.allowing(data, c, a, b, state.control, o).text;

    const r = L.reasonsFor(reasons, a, b);
    const src = (e) => reasons.sources[e.source];
    const item = (host, e, from, to) => {
      host.replaceChildren();
      const x = `${L.midName(from, c)} might affect ${L.midName(to, c)}`;
      host.append(el('p', { className: 'ex-label', textContent: `Why ${x}` }));
      if (!e) { host.append(el('p', { className: 'small-note', textContent: 'No official source was found for an effect in this direction. That does not rule one out.' })); return; }
      if (e.explainer) { const box = el('div'); host.append(box); renderExplainer(box, e.explainer, explainers, {}); } else host.append(el('p', {}, `${e.text} `, link(src(e).name, src(e).url)));
      const lead = from === a ? res : L.analyse(data, c, from, to, o);
      if (e.sign && lead.enough && !lead.flat) host.append(el('p', { className: 'small-note', textContent: !lead.direction ? `The figures don't show this: with ${L.midName(from, c)} first, there is no clear link.` : (lead.direction === 'same') === (e.sign === '+') ? `The figures run in the direction this would suggest (correlation ${L.fmtR(lead.r)}).` : `The figures run the other way (correlation ${L.fmtR(lead.r)}).` }));
    };
    if (!reasons) $('lc-why').replaceChildren(el('p', { textContent: 'Data unavailable: the reasons could not be loaded.' }));
    else {
      item($('lc-why'), r.forward, a, b);
      item($('lc-reverse'), r.reverse, b, a);
      $('lc-both').replaceChildren(el('p', { className: 'ex-label', textContent: 'Could something else move both?' }), el('p', {}, r.both.length
        ? `Yes. Official sources describe ways that ${list(r.both.map((z) => L.midName(z.key, c)))} can affect both. Other things may too, such as world events, oil prices or population growth.`
        : 'Possibly. World events, oil prices and population growth can move many measures at once, and this tool does not include them.'));
    }
  }
  const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);

  // ===== every pair =====
  function renderGrid() {
    const g = L.grid(data, state.country, { period: state.period, delay: state.delay });
    const lbl = (k) => L.wordsFor(k, state.country).label;
    const found = L.gridText(g);
    $('lg-finding').textContent = found.text;
    $('lg-finding-detail').textContent = found.detail;
    $('lg-intro').textContent = `${country()}, ${L.PERIODS[state.period].label.toLowerCase()}. Each row's measure is compared with each column's measure ${g.delay ? `${L.delayShort(g.delay, true)} later` : 'at the same time'}. Choose a number to see that pair above.${g.missing.length ? ` No figures for: ${list(g.missing.map((k) => L.MEASURES[k].label.toLowerCase()))}.` : ''}`;
    const cell = (c, i, j) => {
      const td = el('td');
      if (!c) { td.append(el('span', { className: 'lg-x', textContent: '·' })); td.firstChild.setAttribute('aria-hidden', 'true'); return td; }
      const [a, b] = [g.keys[i], g.keys[j]];
      const t = c.blocked ? 'n/a' : !c.enough ? 'few' : c.flat ? 'flat' : L.fmtR(c.r);
      const btn = el('button', { type: 'button', className: 'lg-cell', textContent: t });
      btn.dataset.pair = `${a},${b}`;
      if (c.enough && !c.flat && c.direction) { btn.dataset.dir = c.direction; btn.dataset.s = c.strength; }
      if (a === state.a && b === state.b) btn.setAttribute('aria-current', 'true');
      btn.setAttribute('aria-label', `${lbl(a)}, then ${lbl(b).toLowerCase()}: ${c.blocked ? 'not compared, linked by arithmetic' : `${L.linkLabel(c).toLowerCase()}${c.enough && !c.flat ? `, ${L.fmtR(c.r)}` : ''}`}`);
      btn.addEventListener('click', () => { update({ a, b, delay: g.delay }); $('pair').scrollIntoView(); $('lk-finding').focus({ preventScroll: true }); });
      td.append(btn);
      return td;
    };
    $('lg-grid').replaceChildren(el('table', {},
      el('caption', { className: 'visually-hidden', textContent: 'Correlation of every pair. Rows are the first measure, columns the second.' }),
      el('thead', {}, el('tr', {}, el('td', { textContent: 'First ↓ Then →' }), ...g.keys.map((k) => el('th', { scope: 'col', textContent: lbl(k) })))),
      el('tbody', {}, ...g.cells.map((r, i) => el('tr', {}, el('th', { scope: 'row', textContent: lbl(g.keys[i]) }), ...r.map((c, j) => cell(c, i, j)))))));
  }

  // ===== other countries =====
  function renderWorld() {
    picker.render();
    const { a, b } = state;
    const why = L.blocked(a, b);
    const au = [a, b].find((k) => L.MEASURES[k].auOnly);
    $('lw-body').hidden = Boolean(why || au);
    if (why || au) { $('lw-finding-detail').textContent = ''; $('lw-finding').textContent = why ? "This pair can't be compared" : `Other countries: this site covers ${L.midName(au)} for Australia only`; return; }
    const { rows, end, yearly } = L.compareRows(data, state.selected, a, b, { period: state.period, delay: state.delay });
    const found = L.compareText(rows, a, b);
    $('lw-finding').textContent = found.text;
    $('lw-finding-detail').textContent = found.detail;
    const ok = rows.filter((r) => r.res);
    const longer = ok.some((r) => !r.res.enough) && state.period !== 'all';
    $('lw-showing').textContent = `${L.wordsFor(a, 'XX').label}, then ${L.wordsFor(b, 'XX').label.toLowerCase()} ${state.delay ? `${L.delayShort(state.delay, yearly).toLowerCase()} later` : 'at the same time'}, ${L.PERIODS[state.period].label.toLowerCase()}${end ? `, all ending in ${yearly ? end : `the ${quarterLabel(end)}`}` : ''}.${longer ? ' Choosing "All available" above gives more countries enough data.' : ''}`;
    bars($('lw-bars'), rows.map((r) => ({
      label: r.name, isAustralia: r.isAustralia, value: r.res?.enough && !r.res.flat ? r.res.r : null,
      text: !r.res ? `Data unavailable: ${r.reason}` : !r.res.enough ? `Too little data (${r.res.n} ${r.res.unit})` : r.res.flat ? 'No clear link' : `${L.fmtR(r.res.r)} ${L.linkLabel(r.res).toLowerCase()}`,
    })), { full: 1, room: '11rem' });
    const notes = [];
    if ([a, b].includes('cash') || [a, b].includes('money')) if (rows.some((r) => data.links.euroJoin?.[r.code])) notes.push(`Countries that use the euro share one ${[a, b].includes('cash') ? 'central bank rate' : 'money supply figure'}, so their results are not separate evidence.`);
    if ([a, b].includes('productivity')) notes.push('Here productivity is output per worker, not per hour, for every country including Australia, because that is what is published each quarter.');
    if (yearly) notes.push('Debt and spending here are IMF figures. For most countries shown they cover national, state and local government, so they differ from the federal figures above.');
    if (state.selected.some((s) => data.housing.groups[s])) notes.push('Group members are shown side by side. This site does not calculate a group result.');
    $('lw-notes').replaceChildren(...notes.map((t) => el('p', { className: 'small-note', textContent: t })));
  }

  function render() {
    const q = mergeQuery(location.search, L.KEYS, L.KEYS, L.serialize(state, controls));
    history.replaceState(null, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
    $('lk-a').value = state.a;
    $('lk-b').value = state.b;
    $('lk-country').value = state.country;
    seg('lk-periods', Object.entries(L.PERIODS).map(([k, p]) => [k, p.label]), 'period');
    seg('lk-delays', L.delaysFor(state.a, state.b).map((x) => [x, L.delayShort(x, L.isYearlyPair(state.a, state.b))]), 'delay');
    for (const b of $('lk-popular').children) b.setAttribute('aria-pressed', String(b.dataset.pair === `${state.a},${state.b}`));
    $('lk-notice').textContent = notice ?? '';
    $('lk-notice').hidden = !notice;
    const res = L.analyse(data, state.country, state.a, state.b, { period: state.period, delay: state.delay });
    renderPair(res);
    renderClues(res);
    renderGrid();
    renderWorld();
  }
  $('lk-credit').textContent = `Australian figures: ${data.economy.sources.rba.credit} Federal debt and payments: ${data.history?.source ?? 'Budget papers'}. ${data.economy.sources.unemployment.credit} ${data.links.sources.bisCbpol.credit} ${data.housing.sources.bis.credit} Money supply: each central bank, listed on the Money & prices page. Downloaded ${dateLabel(data.economy.generatedAt)} and earlier.`;
  render();
}
