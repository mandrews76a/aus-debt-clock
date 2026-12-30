// Productivity: are we producing more for each hour worked?
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { productivityFinding, payFinding, byDecade, yearGrowth, rebased, points, last, quarterLabel, mapSeries } from './economy.js';
import { $, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit, bars } from './economy-ui.js';
import { pct } from './format.js';

const signed = (v) => { const x = Math.round(v * 10) / 10; return x === 0 ? '0.0%' : `${x > 0 ? '+' : '−'}${pct(Math.abs(x))}`; };
const d = await loadData(['economy', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.economy) unavailable('pd-finding', 'pp-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.economy;
  const { state, save } = pageState(areas, { measures: ['level', 'growth'] });
  staleNotice('pd-stale', [A.productivity, A.earnings, A.labourCosts]);

  setFinding('pd-finding', productivityFinding(A.productivity));
  bars($('pd-decades'), byDecade(A.productivity).map((x) => ({ label: x.label, value: x.value, text: signed(x.value) })));
  const drawIndex = lineTool({ chart: 'pd-chart', table: 'pd-table' }, [{ key: 'p', name: 'Output per hour worked', short: 'Output', points: (f) => chartPoints(rebased(A.productivity, f), f) }], { fmt: (v) => v.toFixed(1), axis: (v) => String(Math.round(v)), label: 'output per hour worked, starting at 100' });

  const output = yearGrowth(A.productivity);
  setFinding('pp-finding', payFinding({ earnings: A.earnings, output, labourCosts: A.labourCosts }));
  const drawPay = lineTool({ chart: 'pp-chart', table: 'pp-table', lines: 'pp-lines' }, [
    { key: 'e', name: 'Pay per hour', short: 'Pay', points: (f) => chartPoints(A.earnings, f) },
    { key: 'o', name: 'Output per hour', short: 'Output', points: (f) => chartPoints(mapSeries(output, (v, q) => (q < A.earnings.first ? null : v)), f || A.earnings.first) },
    { key: 'c', name: 'Labour cost of each unit of output', short: 'Cost', mid: 'Labour cost', points: (f) => chartPoints(A.labourCosts, f) },
  ], { fmt: signed, axis: (v) => `${v}%`, label: 'change over the year' });

  const mark = startButtons($('pd-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, last(A.productivity));
    drawIndex(from);
    drawPay(from);
    const first = points(A.productivity, from).find((p) => p.value != null).quarter;
    $('pd-start').textContent = `Start: ${quarterLabel(first)} = 100. Latest: ${quarterLabel(last(A.productivity))}.`;
  };
  draw();
  $('pd-sources').replaceChildren(...sourceItems([A.productivity, A.earnings, A.labourCosts], generatedAt));

  // Growth over 10 years, per year, from the inflation-free figures.
  const YEARS = 10;
  const tenYear = (s) => s && { first: s.constant.first + YEARS, values: s.constant.values.slice(YEARS).map((v, i) => { const b = s.constant.values[i]; return v == null || b == null ? null : ((v / b) ** (1 / YEARS) - 1) * 100; }) };
  const get = (c) => M.perHour.countries[c] ?? M.perHour.groups[c];
  const special = (res) => (res.rows.some((r) => ['IE', 'LU'].includes(r.code)) ? 'The OECD says figures for Ireland and Luxembourg are inflated by the activities of multinational companies.' : null);
  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'level', label: 'Output per hour', subject: "Australia's output per hour worked", heading: 'Output per hour worked, in US dollars adjusted for prices in each country', yearly: true, dp: 0,
        seriesOf: (c) => get(c)?.current ?? null, fmt: (v) => `US$${Math.round(v)}`, source: oecdCredit(sources.perHour, generatedAt),
        note: (res) => ['This covers the whole economy, including farming, so it differs from the Australian chart above.', special(res)],
      },
      {
        key: 'growth', label: `Growth over ${YEARS} years`, subject: "Australia's average yearly growth in output per hour", heading: `Average growth per year in output per hour over ${YEARS} years`, yearly: true, when: (res) => `over the ${YEARS} years to ${res.period}`,
        seriesOf: (c) => tenYear(get(c)) ?? null, fmt: signed, source: oecdCredit(sources.perHour, generatedAt),
        note: (res) => [`Average yearly growth, compounded, from ${res.period - YEARS} to ${res.period}, with inflation removed.`, special(res)],
      },
    ],
  });
}
