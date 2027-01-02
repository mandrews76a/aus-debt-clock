// Tax & spending: where federal money comes from and where it goes.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { startOf } from './economy.js';
import { balanceFinding, twoBalancesFinding, taxFinding, receiptFinding, areasFinding, receiptRows, spendingRows, firstEstimate, latestActual, endYear } from './budget.js';
import { $, el, link, setFinding, unavailable, pageState, startButtons, lineTool, bars, initWorld, oecdCredit } from './economy-ui.js';
import { interestPer100, interestPer100Finding, rateAndGrowth, rateFinding, workersPerOlder, ageingFinding, careFinding, yearPoints } from './ageing.js';
import { pct, audShort, dateLabel } from './format.js';

const d = await loadData(['budget', 'spending', 'tax-spending', 'debt-detail', 'borrowing', 'ageing', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
const T = d['tax-spending'];
const { state, save } = pageState(T?.areas ?? { groups: {}, countries: {} }, { measures: ['tax', 'spending', 'health', 'education', 'protection', 'defence'] });
const cited = (x) => [link(x.source, x.sourceUrl), ` (checked ${dateLabel(x.lastChecked)}).`];
const oneLine = (f) => ({ ...f, headline: f.headline.replace(/(\d{4})-(\d{2})/g, '$1\u2011$2') }); // years such as 2026-27 stay on one line
const money = (r) => ({ label: r.label, value: r.value, text: `${audShort(r.value)} (${pct(r.share)})` });

if (!d.budget) unavailable('bb-finding', 'b2-finding', 'br-finding', 'bt-finding', 'ip-finding', 'ir-finding', 'ag-finding', 'ac-finding');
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
  // Sections from other files. Each one is shown only if its own data loaded.
  const extra = [];
  const yearly = (rows, key = 'value') => (from) => rows.filter((r) => !from || endYear(r.year) >= Number(from.slice(0, 4))).map((r) => ({ x: endYear(r.year), label: r.year, value: r[key], projected: r.estimate }));
  const detail = d['debt-detail'];
  if (detail) {
    const rows = interestPer100(detail, d.budget);
    setFinding('ip-finding', oneLine(interestPer100Finding(rows)));
    extra.push(lineTool({ chart: 'ip-chart', table: 'ip-table' }, [{ key: 'i', name: 'Interest for every $100 received', short: 'Interest', points: yearly(rows), color: 'var(--debt)' }], { ...opts, fmt: (v) => `$${v.toFixed(2)}`, axis: (v) => `$${v}`, label: 'interest paid for every $100 the federal government receives' }));
    $('ip-source').replaceChildren('Interest: ', ...cited(detail.years), ' Receipts: ', ...cited(d.budget));
  } else unavailable('ip-finding');
  if (d.borrowing) {
    const rows = rateAndGrowth(d.borrowing);
    setFinding('ir-finding', oneLine(rateFinding(rows, detail?.newBorrowing)));
    extra.push(lineTool({ chart: 'ir-chart', table: 'ir-table', lines: 'ir-lines' }, [
      { key: 'r', name: 'Average interest rate on debt', short: 'Rate', mid: 'Interest rate', points: yearly(rows, 'rate'), color: 'var(--debt)' },
      { key: 'g', name: 'Growth in the economy', short: 'Growth', points: yearly(rows, 'growth'), color: 'var(--s1)' },
    ], { fmt: pct, axis: (v) => `${v}%`, xHeading: 'Financial year', label: 'average interest rate on long-term federal debt, and growth in the economy before taking out inflation' }));
    const { cost, gdp } = d.borrowing;
    $('ir-source').replaceChildren(`${cost.definition} Source: `, ...cited(cost), ` Growth is calculated by this site. ${gdp.definition} Source: `, ...cited(gdp), ...(detail ? [' New bonds: ', ...cited(detail.newBorrowing)] : []), ...([cost, gdp].some((x) => x.stale) ? [' The last download failed its checks, so some of these are the last good figures.'] : []));
  } else unavailable('ir-finding');
  if (d.ageing) {
    const A = d.ageing;
    const proj = { projectionFrom: endYear(A.estimatesFrom), projectedNote: 'official projection', xHeading: 'Financial year' };
    const older = workersPerOlder(A);
    setFinding('ag-finding', oneLine(ageingFinding(older, A.estimatesFrom)));
    setFinding('ac-finding', oneLine(careFinding(A)));
    extra.push(
      lineTool({ chart: 'ag-chart', table: 'ag-table' }, [{ key: 'w', name: 'People aged 15 to 64 for each person aged 65 or over', short: 'People', points: yearly(older) }], { ...proj, fmt: (v) => v.toFixed(1), axis: (v) => String(v), label: 'people aged 15 to 64 for each person aged 65 or over' }),
      lineTool({ chart: 'ac-chart', table: 'ac-table', lines: 'ac-lines' }, ['health', 'agedCare', 'ndis'].map((k) => ({ key: k, name: A.series[k].name, short: A.series[k].name, points: yearly(yearPoints(A.series[k], A.estimatesFrom)) })), { ...proj, fmt: pct, axis: (v) => `${v}%`, label: 'health, aged care and NDIS spending as a share of the economy' }),
    );
    $('ag-source').replaceChildren(`${A.series.dependency.definition} This site turns it around: 100 divided by the ratio. ${A.series.dependency.chart}. Source: `, ...cited(A));
    $('ac-source').replaceChildren(`${['health', 'agedCare', 'ndis'].map((k) => `${A.series[k].definition.replace(/\.$/, '')} (${A.series[k].chart}).`).join(' ')} Source: `, ...cited(A));
  } else unavailable('ag-finding', 'ac-finding');

  const mark = startButtons($('bb-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, `${endYear(latestActual(years).year)}-Q2`);
    for (const f of [drawBalance, drawTwo, drawTax, ...extra]) f(from);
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
