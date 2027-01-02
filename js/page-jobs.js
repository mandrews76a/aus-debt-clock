// Jobs: how many people are out of work?
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { unemploymentFinding, youthFinding, vacancyFinding, perVacancy, monthPoints, monthName, monthX, last } from './economy.js';
import { $, el, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit, link } from './economy-ui.js';
import { pct, dateLabel } from './format.js';

const d = await loadData(['economy', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.economy) unavailable('jb-finding', 'jy-finding', 'jv-finding', 'w-finding');
else {
  const { australia: A, measures: M, more, areas, sources, generatedAt } = d.economy;
  const opts = { measures: ['unemployment'] };
  const { state, save } = pageState(areas, opts);
  staleNotice('jb-stale', [A.unemployment, A.participation, A.vacancies, A.vacancyCount, A.unemployedCount]);

  setFinding('jb-finding', unemploymentFinding(A.unemployment.monthly));
  const month = (s) => (from) => monthPoints(s.monthly, from ? `${from.slice(0, 4)}-${String(Number(from.slice(6)) * 3 - 2).padStart(2, '0')}` : '').map((p) => ({ x: monthX(p.month), label: monthName(p.month), value: p.value }));
  const drawRate = lineTool({ chart: 'jb-chart', table: 'jb-table' }, [{ key: 'u', name: 'Unemployment rate', short: 'Rate', mid: 'Unemployed', points: month(A.unemployment) }], { fmt: pct, axis: (v) => `${v}%`, label: 'unemployed people as a share of the workforce, each month', xHeading: 'Month' });
  const drawPart = lineTool({ chart: 'jp-chart', table: 'jp-table' }, [{ key: 'p', name: 'Participation rate', short: 'Rate', mid: 'In workforce', points: month(A.participation) }], { fmt: pct, axis: (v) => `${v}%`, label: 'people aged 15 and over who are working or looking for work, each month', xHeading: 'Month' });

  // Young people. A line needs at least two years of figures; with fewer, the table shows them.
  const Y = more?.youth;
  let drawYouth = () => {};
  if (!Y) unavailable('jy-finding');
  else {
    setFinding('jy-finding', youthFinding(Y.monthly, A.unemployment.monthly));
    staleNotice('jy-stale', [Y]);
    const rows = monthPoints(Y.monthly);
    if (rows.length >= 24) drawYouth = lineTool({ chart: 'jy-chart', table: 'jy-table' }, [{ key: 'y', name: 'Youth unemployment rate', short: 'Rate', mid: 'Aged 15-24', points: month(Y) }], { fmt: pct, axis: (v) => `${v}%`, label: 'unemployed people aged 15 to 24 as a share of the workforce that age, each month', xHeading: 'Month' });
    else {
      $('jy-chart').replaceChildren(el('p', { className: 'unavailable', textContent: `Chart unavailable: only ${rows.length} months have been downloaded so far.` }));
      $('jy-note').textContent = `The figures from ${monthName(rows[0].month)} are in the table below. Earlier months will be added when the source allows the download.`;
      $('jy-note').hidden = false;
      $('jy-table').replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Month' }), el('th', { textContent: 'Rate' }))), el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', { textContent: monthName(r.month) }), el('td', { textContent: r.value == null ? '–' : pct(r.value) }))))));
    }
    $('jy-source').replaceChildren(`${Y.series}; ${Y.units.toLowerCase()}. ${Y.method} Downloaded ${dateLabel(Y.retrieved)}. `, link('Data', sources.unemployment.url), ', ', link('OECD terms', sources.unemployment.terms), '.');
  }
  $('ju-status').textContent = `Data unavailable. ${more?.underemployment?.reason ?? ''}`.trim();

  const part = monthPoints(A.participation.monthly).findLast((p) => p.value != null);
  $('jp-finding').textContent = `${pct(part.value)} of people aged 15 and over were working or looking for work in ${monthName(part.month)}`;
  const ratio = perVacancy(A.unemployedCount, A.vacancyCount);
  setFinding('jv-finding', vacancyFinding(ratio));
  const drawVac = lineTool({ chart: 'jv-chart', table: 'jv-table' }, [{ key: 'r', name: 'Unemployed people for every vacancy', short: 'People', points: (f) => chartPoints(ratio, f) }], { fmt: (v) => v.toFixed(1), axis: (v) => String(v), label: 'number of unemployed people for every job vacancy' });

  const mark = startButtons($('jb-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, last(A.unemployment));
    for (const f of [drawRate, drawYouth, drawPart, drawVac]) f(from);
  };
  draw();
  $('jb-sources').replaceChildren(...sourceItems([A.unemployment, A.participation, A.vacancyCount, A.unemployedCount], generatedAt));

  initWorld({
    areas, state, save,
    measures: [{
      key: 'unemployment', label: 'Unemployment', subject: "Australia's unemployment rate", heading: 'Unemployed people as a share of the workforce',
      seriesOf: (c) => M.unemployment.countries[c] ?? M.unemployment.groups[c], fmt: pct, source: oecdCredit(sources.unemployment, generatedAt),
      note: 'Countries follow the same international definition of unemployment, but run their own surveys, so small differences may not mean much.',
    }],
  });
}
