// Households: are they better off?
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { rebased, last, points, quarterLabel } from './economy.js';
import { incomeFinding, growthFinding, savingFinding, debtFinding, repaymentFinding, growthOver } from './households.js';
import { $, el, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit } from './economy-ui.js';
import { gapFinding, wealthFinding, energyFinding, yearPoints, upTo, nearest } from './living.js';
import { totalChange } from './trade.js';
import { pct } from './format.js';

const signed = (v) => (v == null ? 'Data unavailable' : `${v > 0.049 ? '+' : ''}${pct(v)}`);
const d = await loadData(['households', 'living', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.households) unavailable('hh-finding', 'hg-finding', 'hs-finding', 'hd-finding', 'hr-finding', 'ig-finding', 'iw-finding', 'en-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.households;
  const { state, save } = pageState(areas, { measures: ['income', 'debt', 'saving', 'output', ...(d.living ? ['gap', 'wealth', 'energy'] : [])] });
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
      { key: 'd', name: 'All debt', color: 'var(--debt)', short: 'All', mid: 'All debt', points: (f) => chartPoints(A.debt, f) },
      { key: 'h', name: 'Housing loans', color: 'var(--debt-2)', short: 'Homes', mid: 'Housing', points: (f) => chartPoints(A.housingDebt, f) },
    ], { ...percent, label: 'household debt compared with a year\'s income' }));
  } else unavailable('hd-finding');
  if (A.repayments && A.interest) {
    setFinding('hr-finding', repaymentFinding(A.repayments, A.interest));
    draws.push(lineTool({ chart: 'hr-chart', table: 'hr-table', lines: 'hr-lines' }, [
      { key: 'r', name: 'Scheduled repayments', short: 'Repaid', mid: 'Repayments', points: (f) => chartPoints(A.repayments, f) },
      { key: 'i', name: 'Interest charged', short: 'Interest', points: (f) => chartPoints(A.interest, f) },
    ], { ...percent, label: 'home loan repayments and interest as a share of household income' }));
  } else unavailable('hr-finding');

  const L = d.living?.measures;
  const au = (k) => L?.[k].countries.AU;
  if (au('incomeGap') && au('lowIncome') && au('topWealth') && au('bottomWealth')) {
    const gap = gapFinding(au('incomeGap'), au('lowIncome'));
    setFinding('ig-finding', gap);
    setFinding('iw-finding', wealthFinding(au('topWealth'), au('bottomWealth')));
    $('ig-note').textContent = `These are the latest figures the OECD has for Australia. They are for ${gap.year}, so they do not show what has happened since.`;
    const cols = [['incomeGap', 'Income near the top compared with near the bottom', (v) => `${v.toFixed(1)} times`], ['lowIncome', 'People with less than half the middle income', pct], ['topWealth', 'Wealth held by the top 10%', pct], ['bottomWealth', 'Wealth held by the bottom 40%', pct]];
    const byYear = cols.map(([k, , f]) => Object.fromEntries(yearPoints(au(k)).map((p) => [p.year, f(p.value)])));
    const years = [...new Set(byYear.flatMap((o) => Object.keys(o)))].sort().reverse();
    const cell = (tag, textContent) => el(tag, { textContent });
    $('ig-table').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, cell('th', 'Year'), ...cols.map((c) => cell('th', c[1])))), el('tbody', {}, ...years.map((y) => el('tr', {}, cell('td', y), ...byYear.map((o) => cell('td', o[y] ?? '–')))))));
    $('ig-source').replaceChildren(...oecdCredit(d.living.sources.income, d.living.generatedAt), ' ', ...oecdCredit(d.living.sources.wealth, d.living.generatedAt));
  } else unavailable('ig-finding', 'iw-finding');
  if (au('energy') && au('prices')) {
    const [energy, all] = [au('energy'), au('prices')];
    setFinding('en-finding', energyFinding(energy, all));
    const tool = lineTool({ chart: 'en-chart', table: 'en-table', lines: 'en-lines' }, [
      { key: 'e', name: 'Energy', short: 'Energy', points: (f) => chartPoints(rebased(energy, f), f) },
      { key: 'a', name: 'All prices', short: 'All', mid: 'All prices', points: (f) => chartPoints(rebased(all, f), f) },
    ], { fmt: (v) => v.toFixed(1), axis: (v) => String(Math.round(v)), label: 'energy prices and all consumer prices, starting at 100' });
    draws.push((f) => { tool(f); $('en-start').textContent = `Start: ${quarterLabel(f || energy.first)} = 100. Latest: ${quarterLabel(last(energy))}.`; });
    $('en-source').replaceChildren(...oecdCredit(d.living.sources.prices, d.living.generatedAt));
  } else unavailable('en-finding');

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
      ...(au('incomeGap') && au('topWealth') && au('energy') ? livingMeasures() : []),
    ],
  });

  function livingMeasures() {
    const from = (k) => yearPoints(au(k)).at(-1).year;
    const credit = (k) => oecdCredit(d.living.sources[k], d.living.generatedAt);
    const [gapYear, wealthYear] = [from('incomeGap'), from('topWealth')];
    return [
      {
        key: 'gap', label: 'Income gap', subject: 'The income gap in Australia', heading: 'Income near the top compared with income near the bottom', yearly: true,
        seriesOf: (c) => upTo(L.incomeGap.countries[c], gapYear), fmt: (v) => `${v.toFixed(1)} times`, source: credit('income'),
        showing: `Every figure is for ${gapYear}, the latest year with figures for Australia. Some countries have newer ones.`,
        note: 'The person near the top has a higher income than 90% of people. The person near the bottom has a higher income than 10% of people.',
      },
      {
        key: 'wealth', label: 'Wealth', subject: "The share of Australia's household wealth held by the wealthiest 10%", heading: 'Share of household wealth held by the wealthiest 10% of households', yearly: true,
        when: () => `in ${wealthYear}`, seriesOf: (c) => nearest(L.topWealth.countries[c], wealthYear, 2), fmt: pct, source: credit('wealth'),
        showing: `Australia's figure is for ${wealthYear}, its latest. Most countries measure wealth only every few years, so theirs is the closest figure within two years of that.`,
        note: (res) => { const other = res.rows.map((r) => [r.name, nearest(L.topWealth.countries[r.code], wealthYear, 2)?.from]).filter(([, y]) => y && y !== wealthYear); return other.length ? `Years that differ: ${other.map(([n, y]) => `${n} ${y}`).join(', ')}.` : null; },
      },
      {
        key: 'energy', label: 'Energy prices', subject: "The change in Australia's energy prices", heading: 'Change in energy prices over the year',
        when: (res) => `over the year to the ${quarterLabel(res.period)}`, seriesOf: (c) => totalChange(L.energy.countries[c] ?? L.energy.groups[c], 1), fmt: signed, source: credit('prices'),
        note: 'Covers electricity, gas and other home fuels, and petrol and diesel. It shows how fast prices changed, not how high they are.',
      },
    ];
  }
}
