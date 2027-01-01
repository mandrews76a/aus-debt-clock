// Tax & spending: where federal money comes from and where it goes.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { startOf } from './economy.js';
import { balanceFinding, twoBalancesFinding, taxFinding, receiptFinding, areasFinding, receiptRows, spendingRows, firstEstimate, latestActual, endYear } from './budget.js';
import { $, el, link, setFinding, unavailable, pageState, startButtons, lineTool, bars, initWorld, oecdCredit } from './economy-ui.js';
import { pct, audShort, dateLabel } from './format.js';

const d = await loadData(['budget', 'spending', 'tax-spending', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
const T = d['tax-spending'];
const { state, save } = pageState(T?.areas ?? { groups: {}, countries: {} }, { measures: ['tax', 'spending', 'health', 'education', 'protection', 'defence'] });
const cited = (x) => [link(x.source, x.sourceUrl), ` (checked ${dateLabel(x.lastChecked)}).`];
const oneLine = (f) => ({ ...f, headline: f.headline.replace(/(\d{4})-(\d{2})/g, '$1\u2011$2') }); // years such as 2026-27 stay on one line
const money = (r) => ({ label: r.label, value: r.value, text: `${audShort(r.value)} (${pct(r.share)})` });

if (!d.budget) unavailable('bb-finding', 'b2-finding', 'br-finding', 'bt-finding');
else {
  const { years, receipts } = d.budget;
  const est = firstEstimate(years);
  const pts = (key) => (from) => years.filter((r) => !from || endYear(r.year) >= Number(from.slice(0, 4))).map((r) => ({ x: endYear(r.year), label: r.year, value: r[key], projected: r.estimate }));
  const opts = { fmt: pct, axis: (v) => `${v}%`, xHeading: 'Financial year', projectionFrom: est ? endYear(est.year) : undefined, projectedNote: 'official estimate' };
  setFinding('bb-finding', oneLine(balanceFinding(years)));
  setFinding('b2-finding', oneLine(twoBalancesFinding(years)));
  setFinding('bt-finding', oneLine(taxFinding(years)));
  setFinding('br-finding', oneLine(receiptFinding(receipts)));
  const drawBalance = lineTool({ chart: 'bb-chart', table: 'bb-table', lines: 'bb-lines' }, [
    { key: 'p', name: 'Money out (payments)', short: 'Out', mid: 'Money out', points: pts('paymentsPct') },
    { key: 'r', name: 'Money in (receipts)', short: 'In', mid: 'Money in', points: pts('receiptsPct') },
  ], { ...opts, fitY: true, label: 'federal payments and receipts as a share of the economy' });
  const drawTwo = lineTool({ chart: 'b2-chart', table: 'b2-table', lines: 'b2-lines' }, [
    { key: 'h', name: 'Headline balance', short: 'Headline', points: pts('headlinePct') },
    { key: 'u', name: 'Underlying balance', short: 'Underlying', points: pts('balancePct') },
  ], { ...opts, label: 'headline and underlying cash balance as a share of the economy' });
  const drawTax = lineTool({ chart: 'bt-chart', table: 'bt-table' }, [{ key: 't', name: 'Federal tax', short: 'Tax', points: pts('taxPct') }], { ...opts, fitY: true, label: 'federal tax as a share of the economy' });
  const mark = startButtons($('bb-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, `${endYear(latestActual(years).year)}-Q2`);
    for (const f of [drawBalance, drawTwo, drawTax]) f(from);
  };
  draw();
  const rows = receiptRows(receipts);
  $('br-heading').textContent = `Where federal money comes from, ${receipts.estimateYear} (official estimates)`;
  bars($('br-bars'), rows.map(money), { room: '9rem' });
  const cell = (tag, t) => el(tag, { textContent: t });
  $('br-table').replaceChildren(el('table', {},
    el('thead', {}, el('tr', {}, ...['Type', `${receipts.actualYear} (actual)`, `${receipts.estimateYear} (estimate)`].map((t) => cell('th', t)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, cell('td', r.label), cell('td', audShort(r.actual)), cell('td', audShort(r.value)))),
      el('tr', {}, cell('td', 'Total'), cell('td', audShort(receipts.total.actual * 1e6)), cell('td', audShort(receipts.total.estimate * 1e6))))));
  for (const id of ['bb-source', 'b2-source', 'bt-source', 'br-source']) $(id).replaceChildren('Source: ', ...cited(d.budget));
}
if (!d.spending) unavailable('bs-finding');
else {
  setFinding('bs-finding', oneLine(areasFinding(d.spending)));
  $('bs-heading').textContent = `Where federal money goes, ${d.spending.year} (official estimates)`;
  bars($('bs-bars'), spendingRows(d.spending).map(money), { room: '9rem' });
  $('bs-source').replaceChildren('"Everything else" is calculated by this site: the official total minus the areas shown. Source: ', ...cited(d.spending));
}
if (!T) unavailable('w-finding');
else {
  const M = T.measures;
  const all = 'This covers every level of government, so Australia\'s figure includes the states, territories and councils and is larger than the federal one above.';
  const measure = (key, label, subject, heading, source, note = []) => ({
    key, label, subject, heading: `${heading}, as a share of the economy`, yearly: true, fmt: pct, note: [...[].concat(note), all],
    seriesOf: (c) => M[key].countries[c] ?? M[key].groups[c] ?? null, source: oecdCredit(T.sources[source], T.generatedAt),
  });
  const spent = (key, label, what, note) => measure(key, label, `Australia's government spending on ${what} as a share of the economy`, `Government spending on ${what}`, 'spending', note);
  initWorld({
    areas: T.areas, state, save,
    measures: [
      measure('tax', 'Tax', "Australia's total tax as a share of the economy", 'All taxes', 'tax', 'Some countries collect compulsory payments for pensions or health insurance as a tax. Australia\'s compulsory superannuation is not a tax, so it is not counted.'),
      measure('spending', 'All spending', "Australia's total government spending as a share of the economy", 'All government spending', 'spending'),
      spent('health', 'Health', 'health'), spent('education', 'Education', 'education'),
      spent('protection', 'Social support', 'social support', 'Includes pensions, and support for families, people out of work, and people who are sick or have a disability. The OECD calls this "social protection".'),
      spent('defence', 'Defence', 'defence'),
    ],
  });
}
