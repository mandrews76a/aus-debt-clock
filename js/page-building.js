// Building & population.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { last, monthPoints, monthName, monthX, quarterLabel } from './economy.js';
import { approvalsFinding, homesFinding, spendingFinding, yearTotal, peoplePerHome, yearChange, yearlyAverageGrowth, fourQuarters } from './building.js';
import { totalChange } from './trade.js';
import { $, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit } from './economy-ui.js';
import { pct, int } from './format.js';

const signed = (v) => (v == null ? 'Data unavailable' : `${v > 0.049 ? '+' : ''}${pct(v).replace('-', '−')}`);
const d = await loadData(['building', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.building) unavailable('ba-finding', 'bh-finding', 'bm-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.building;
  const { state, save } = pageState(areas, { measures: ['people', 'spending', 'permits'] });
  staleNotice('ba-stale', Object.values(A));
  setFinding('ba-finding', approvalsFinding(A.approvals.monthly));
  setFinding('bh-finding', homesFinding(A.people, A.homes));
  setFinding('bm-finding', spendingFinding(A.spending));

  const total = yearTotal(A.approvals.monthly);
  const month = (q) => (q ? `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}` : '');
  const growth = { people: yearChange(A.people), homes: yearChange(A.homes) };
  const each = peoplePerHome(A.people, A.homes);
  const draws = [
    lineTool({ chart: 'ba-chart', table: 'ba-table' }, [{ key: 'a', name: 'Homes approved in the past 12 months', short: 'Homes', points: (f) => monthPoints(total, month(f)).filter((p) => p.value != null).map((p) => ({ x: monthX(p.month), label: `Year to ${monthName(p.month)}`, value: p.value * 1000 })) }], { fmt: (v) => int(Math.round(v / 100) * 100), axis: (v) => (v ? `${v / 1000}k` : '0'), label: 'private homes approved in the past 12 months', xHeading: 'Period' }),
    lineTool({ chart: 'bh-chart', table: 'bh-table', lines: 'bh-lines' }, [
      { key: 'p', name: 'People', short: 'People', points: (f) => chartPoints(growth.people, f || growth.homes.first) },
      { key: 'h', name: 'Homes', short: 'Homes', points: (f) => chartPoints(growth.homes, f) },
    ], { fmt: signed, axis: (v) => `${v}%`, label: 'growth over the year in the number of people and homes' }),
    lineTool({ chart: 'be-chart', table: 'be-table' }, [{ key: 'e', name: 'People for each home', short: 'People', points: (f) => chartPoints(each, f) }], { fmt: (v) => v.toFixed(2), axis: (v) => v.toFixed(1), label: 'people for each home', fitY: true }),
    lineTool({ chart: 'bm-chart', table: 'bm-table' }, [{ key: 's', name: 'Spending on homes', short: 'Homes', points: (f) => chartPoints(A.spending, f) }], { fmt: pct, axis: (v) => `${v}%`, label: 'spending on building and improving homes as a share of the economy' }),
  ];
  const mark = startButtons($('ba-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    for (const f of draws) f(startOf(state.start, last(A.spending)));
  };
  draw();
  $('ba-sources').replaceChildren(...sourceItems([A.approvals], generatedAt));
  $('bh-sources').replaceChildren(...sourceItems([A.homes, A.people], generatedAt));
  $('bm-sources').replaceChildren(...sourceItems([A.spending], generatedAt));

  const YEARS = 10;
  const both = (k) => (c) => M[k].countries[c] ?? M[k].groups[c] ?? null;
  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'people', label: 'Population growth', subject: "Australia's average yearly population growth", heading: `Average population growth per year over ${YEARS} years`, yearly: true,
        when: (res) => `over the ${YEARS} years to ${res.period}`, seriesOf: (c) => yearlyAverageGrowth(both('population')(c), YEARS), fmt: signed, source: oecdCredit(sources.population, generatedAt),
        note: 'Population grows when births are higher than deaths, or when more people move to a country than leave it.',
      },
      {
        key: 'spending', label: 'Spending on homes', subject: "Australia's spending on building and improving homes, as a share of the economy,", heading: 'Spending on building and improving homes, as a share of the economy', yearly: true,
        seriesOf: both('homeSpending'), fmt: pct, source: oecdCredit(sources.homeSpending, generatedAt),
        note: 'Calculated by this site from two OECD figures: all investment as a share of the economy, and the part of it spent on homes.',
      },
      {
        key: 'permits', label: 'Homes approved', subject: "The change in Australia's home approvals", heading: `Change in homes approved over ${YEARS} years`,
        when: (res) => `over the ${YEARS} years to the ${quarterLabel(res.period)}`, seriesOf: (c) => totalChange(fourQuarters(both('permits')(c)), YEARS), fmt: signed, source: oecdCredit(sources.permits, generatedAt),
        note: ['Compares the average of the latest four quarters with the same four quarters 10 years earlier. It shows the change, not how many homes were approved.', 'Some countries count homes started instead of homes approved.'],
      },
    ],
  });
}
