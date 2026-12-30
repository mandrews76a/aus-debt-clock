// Households: are they better off?
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { rebased, last, points, quarterLabel } from './economy.js';
import { incomeFinding, growthFinding, savingFinding, debtFinding, repaymentFinding, growthOver } from './households.js';
import { $, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit } from './economy-ui.js';
import { pct } from './format.js';

const signed = (v) => (v == null ? 'Data unavailable' : `${v > 0.049 ? '+' : ''}${pct(v)}`);
const d = await loadData(['households', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.households) unavailable('hh-finding', 'hg-finding', 'hs-finding', 'hd-finding', 'hr-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.households;
  const { state, save } = pageState(areas, { measures: ['income', 'debt', 'saving', 'output'] });
  staleNotice('hh-stale', Object.values(A));
  const income = M.income.countries.AU;
  const person = M.gdpPerPerson.countries.AU;
  const draws = [];
  const percent = { fmt: pct, axis: (v) => `${v}%` };

  if (income && person) {
    setFinding('hh-finding', incomeFinding(income, person));
    draws.push(lineTool({ chart: 'hh-chart', table: 'hh-table', lines: 'hh-lines' }, [
      { key: 'i', name: 'Household income per person', short: 'Income', points: (f) => chartPoints(rebased(income, f), f) },
      { key: 'g', name: 'Output per person', short: 'Output', points: (f) => chartPoints(rebased(person, f), f) },
    ], { fmt: (v) => v.toFixed(1), axis: (v) => String(Math.round(v)), label: 'household income and output per person, starting at 100', fitY: true }));
  } else unavailable('hh-finding');
  if (A.growth && A.growthPerPerson) {
    setFinding('hg-finding', growthFinding(A.growth, A.growthPerPerson));
    draws.push(lineTool({ chart: 'hg-chart', table: 'hg-table', lines: 'hg-lines' }, [
      { key: 'p', name: 'For each person', short: 'Each', mid: 'Per person', points: (f) => chartPoints(A.growthPerPerson, f) },
      { key: 'g', name: 'Whole economy', short: 'All', mid: 'Economy', points: (f) => chartPoints(A.growth, f || A.growthPerPerson.first) },
    ], { ...percent, fmt: signed, label: 'growth over the year' }));
  } else unavailable('hg-finding');
  setFinding('hs-finding', savingFinding(A.saving));
  draws.push(lineTool({ chart: 'hs-chart', table: 'hs-table' }, [{ key: 's', name: 'Saving rate', short: 'Saved', points: (f) => chartPoints(A.saving, f) }], { ...percent, label: 'share of household income saved, each quarter' }));
  if (A.housingDebt && A.debtToAssets) {
    setFinding('hd-finding', debtFinding(A.debt, A.housingDebt, A.debtToAssets));
    draws.push(lineTool({ chart: 'hd-chart', table: 'hd-table', lines: 'hd-lines' }, [
      { key: 'd', name: 'All debt', short: 'All', mid: 'All debt', points: (f) => chartPoints(A.debt, f) },
      { key: 'h', name: 'Housing loans', short: 'Homes', mid: 'Housing', points: (f) => chartPoints(A.housingDebt, f) },
    ], { ...percent, label: 'household debt compared with a year\'s income' }));
  } else unavailable('hd-finding');
  if (A.repayments && A.interest) {
    setFinding('hr-finding', repaymentFinding(A.repayments, A.interest));
    draws.push(lineTool({ chart: 'hr-chart', table: 'hr-table', lines: 'hr-lines' }, [
      { key: 'r', name: 'Scheduled repayments', short: 'Repaid', mid: 'Repayments', points: (f) => chartPoints(A.repayments, f) },
      { key: 'i', name: 'Interest charged', short: 'Interest', points: (f) => chartPoints(A.interest, f) },
    ], { ...percent, label: 'home loan repayments and interest as a share of household income' }));
  } else unavailable('hr-finding');

  const mark = startButtons($('hh-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, last(A.saving));
    for (const f of draws) f(from);
    const first = income && points(income, from).find((p) => p.value != null)?.quarter;
    $('hh-start').textContent = first ? `Start: ${quarterLabel(first)} = 100. Latest: ${quarterLabel(last(income))}. The scale does not start at zero.` : '';
  };
  draw();
  $('hh-sources').replaceChildren(...oecdCredit(sources.dashboard, generatedAt));
  $('hg-sources').replaceChildren(...sourceItems([A.growth, A.growthPerPerson].filter(Boolean), generatedAt));
  $('hs-sources').replaceChildren(...sourceItems([A.saving], generatedAt));
  $('hd-sources').replaceChildren(...sourceItems([A.debt, A.housingDebt, A.debtToAssets].filter(Boolean), generatedAt));
  $('hr-sources').replaceChildren(...sourceItems([A.repayments, A.interest].filter(Boolean), generatedAt));

  const YEARS = 10;
  const get = (k) => (c) => M[k].countries[c] ?? M[k].groups[c] ?? null;
  const dash = oecdCredit.bind(null, sources.dashboard, generatedAt);
  const hundreds = (v) => `US$${(Math.round(v / 100) * 100).toLocaleString('en-AU')}`;
  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'income', label: 'Income growth', subject: "Australia's average yearly growth in household income per person", heading: `Average growth per year in household income per person over ${YEARS} years, after inflation`,
        when: (res) => `over the ${YEARS} years to the ${quarterLabel(res.period)}`, seriesOf: (c) => growthOver(get('income')(c), YEARS), fmt: signed, source: dash(),
        note: 'This shows how fast income grew, not how high it is.',
      },
      {
        key: 'debt', label: 'Debt', subject: "Australia's household debt", heading: 'Household debt compared with a year\'s income', dp: 0,
        seriesOf: get('debt'), fmt: (v) => `${Math.round(v)}% of income`, source: dash(),
        note: 'The OECD defines debt and income in its own way so that countries can be compared. That is why its figure for Australia differs from the one above.',
      },
      {
        key: 'saving', label: 'Saving', subject: "Australia's household saving rate", heading: 'Share of household income saved',
        seriesOf: get('saving'), fmt: pct, source: dash(),
        note: 'This is the OECD\'s gross saving rate, which also counts changes in pension savings. The Australian figure above is a net rate, so the two can\'t be compared.',
      },
      {
        key: 'output', label: 'Output per person', subject: "Australia's output per person", heading: 'Output per person, in US dollars adjusted for prices in each country', yearly: true, dp: -2,
        seriesOf: get('output'), fmt: hundreds, source: oecdCredit(sources.output, generatedAt),
        note: (res) => ['This is everything the economy produced, divided by the number of people. It is not what people earn.', res.rows.some((r) => ['IE', 'LU'].includes(r.code)) ? 'The OECD says figures for Ireland and Luxembourg are inflated by the activities of multinational companies.' : null],
      },
    ],
  });
}
