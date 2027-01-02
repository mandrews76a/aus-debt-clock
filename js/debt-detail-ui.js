// The Debt page's sections on past forecasts, what changed debt, bonds maturing, super and combined debt.
import { bars } from './bars.js';
import { audWords, audShort, int, dateLabel } from './format.js';
import { forecastYears, forecastsFor, forecastFinding, debtChange, changeFinding, maturityRows, maturityFinding, superFinding, combinedDebt, combinedFinding, yearEnd, bn } from './debt-detail.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const link = (text, href) => el('a', { href, textContent: text });
const cite = (x) => [link(x.source, x.sourceUrl), ` (checked ${dateLabel(x.lastChecked)}).`];
const table = (head, rows) => el('table', {}, el('thead', {}, el('tr', {}, ...head.map((t) => el('th', { textContent: t })))),
  el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((t) => (t instanceof Node ? el('td', {}, t) : el('td', { textContent: t })))))));
function finding(id, f) {
  $(id).textContent = f ? f.headline : 'Data unavailable: the figures could not be loaded.';
  if ($(`${id}-detail`)) $(`${id}-detail`).textContent = f?.detail ?? '';
}

export function setupForecasts(detail) {
  const sel = $('fc-year');
  if (!detail) { finding('fc-finding', null); sel.closest('.field').hidden = true; return; }
  const years = forecastYears(detail.forecasts);
  for (const y of years) sel.append(el('option', { value: y, textContent: yearEnd(y) }));
  sel.value = detail.years.rows.find((r) => r.estimate)?.year ?? years.at(-1);
  const draw = () => {
    const { year, list, actual } = forecastsFor(detail, sel.value);
    finding('fc-finding', forecastFinding(detail, year));
    $('fc-heading').textContent = `Gross debt forecast for ${yearEnd(year)}, by when it was forecast`;
    bars($('fc-bars'), [
      ...list.map((u, i) => ({ label: `${u.name}${/\(/.test(u.name) ? '' : ` (${u.when.slice(0, 3)} ${u.when.slice(-4)})`}`, value: u.value, text: bn(u.value), isDebt: actual == null && i === list.length - 1 })),
      ...(actual == null ? [] : [{ label: 'What it was', value: actual, text: bn(actual), isDebt: true }]),
    ]);
    $('fc-note').textContent = list.find((u) => u.note)?.note ?? '';
  };
  sel.addEventListener('change', draw);
  draw();
  const rows = detail.years.rows;
  $('fc-table').replaceChildren(table(['Forecast made in', ...years.map(yearEnd)], [
    ...detail.forecasts.updates.map((u) => [link(u.name, u.sourceUrl), ...years.map((y) => (u.values[y] == null ? '–' : bn(u.values[y])))]),
    ['What it was', ...years.map((y) => { const r = rows.find((x) => x.year === y); return r && !r.estimate ? bn(r.gross / 1000) : '–'; })],
  ]));
  $('fc-source').replaceChildren(`${detail.forecasts.definition} Checked ${dateLabel(detail.forecasts.lastChecked)}. Actual figures: `, ...cite(detail.years));
}

export function setupChange(detail, budget) {
  if (!detail || !budget) { finding('ch-finding', null); return; }
  const rows = detail.years.rows;
  const next = rows.findIndex((r) => r.estimate);
  const box = $('ch-years');
  let year = rows[next].year;
  const signed = (v) => `${v < 0 ? '−' : '+'}${audShort(Math.abs(v) * 1e6)}`;
  const draw = () => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.y === year));
    const c = debtChange(detail, budget, year);
    finding('ch-finding', c && changeFinding(c));
    if (!c) return;
    $('ch-heading').textContent = `What changed federal gross debt in ${year}${c.estimate ? ' (official estimates)' : ''}`;
    bars($('ch-bars'), [
      [c.deficit < 0 ? 'Budget surplus' : 'Budget deficit', c.deficit], [c.investments < 0 ? 'Money back from loans and investments' : 'Loans and investments', c.investments], ['Everything else', c.other],
    ].map(([label, v]) => ({ label, value: v * 1e6, text: signed(v) })));
    $('ch-total').textContent = `Debt at the start of the year: ${bn(Math.round(c.start / 1000))}. At the end: ${bn(Math.round(c.end / 1000))}. Change: ${signed(c.change)}.`;
  };
  for (const r of [rows[next - 1], rows[next]]) {
    const b = el('button', { type: 'button', textContent: `${r.year}${r.estimate ? ' (estimate)' : ''}` });
    b.dataset.y = r.year;
    b.addEventListener('click', () => { year = r.year; draw(); });
    box.append(b);
  }
  draw();
  $('ch-source').replaceChildren('Debt: ', ...cite(detail.years), ' Balance, loans and investments: ', ...cite(budget));
}

export function setupMaturing(borrowing) {
  const b = borrowing?.bonds;
  if (!b) { finding('mt-finding', null); return; }
  finding('mt-finding', maturityFinding(b));
  $('mt-heading').textContent = `Bonds the government must repay, by financial year, as at ${dateLabel(b.asAt)}`;
  bars($('mt-bars'), maturityRows(b).map((r) => ({ label: r.label, value: r.value, text: audShort(r.value * 1e6), isDebt: !r.isRest })));
  $('mt-notes').textContent = `The first bar covers only the rest of ${b.years[0].year}. The government also had ${audWords(b.notes * 1e6)} of Treasury Notes, which are loans of less than a year.`;
  $('mt-table').replaceChildren(table(['Financial year', 'Treasury Bonds', 'Treasury Indexed Bonds'], b.years.filter((y) => y.bonds || y.indexed).map((y) => [y.year, `$${int(y.bonds)}m`, `$${int(y.indexed)}m`])));
  $('mt-source').replaceChildren(`${b.definition} Source: `, ...cite(b), b.stale ? ` The last download failed its checks on ${dateLabel(b.lastAttempt)}, so these are the last good figures.` : '');
}

export function setupSuper(detail) {
  const s = detail?.super;
  const f = superFinding(s);
  finding('su-finding', f);
  if (!f) return;
  bars($('su-bars'), [{ label: 'Super owed', value: s.liability.value, text: audShort(s.liability.value) }, { label: 'Future Fund', value: s.futureFund.value, text: audShort(s.futureFund.value) }]);
  $('su-rate').textContent = `The amount owed depends on the interest rate used to value it. The figure above uses bond rates on ${dateLabel(s.liability.asAt)}. Budget documents use a fixed 5.0%, which gives an estimate of ${audWords(s.liabilityBudgetBasis.value)} for ${dateLabel(s.liabilityBudgetBasis.asAt)}.`;
  $('su-source').replaceChildren('Super owed: ', ...cite(s.liability), ' Future Fund: ', ...cite(s.futureFund), ' Budget estimate: ', ...cite(s.liabilityBudgetBasis));
}

export function setupCombined(federal, states) {
  const c = combinedDebt(federal, states);
  const f = combinedFinding(c);
  $('cb-finding').textContent = f ? f.headline : 'Data unavailable';
  if (!f) return;
  $('cb-detail').textContent = f.detail;
  bars($('cb-bars'), [
    { label: 'Federal', value: c.federal, text: audShort(c.federal), isDebt: true },
    { label: 'States and territories', value: c.states, text: audShort(c.states), isPart: true },
  ]);
}

export function setupRating(detail) {
  const r = detail?.rating;
  $('rating').replaceChildren(...(r ? [`Credit rating: the 2026-27 MYEFO says "${r.text}". Source: `, ...cite(r)] : ['Credit rating: data unavailable.']));
}

/** Opens a folded section when a link or the address points to it. */
export function openFromAddress() {
  const go = () => {
    const d = location.hash && document.getElementById(location.hash.slice(1));
    if (d?.tagName !== 'DETAILS') return;
    d.open = true;
    d.scrollIntoView();
  };
  window.addEventListener('hashchange', go);
  for (const a of document.querySelectorAll('.on-this-page a')) a.addEventListener('click', () => { if (a.hash === location.hash) go(); });
  go();
}
