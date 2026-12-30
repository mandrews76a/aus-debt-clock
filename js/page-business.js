// Business investment and insolvencies.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { last, quarterLabel } from './economy.js';
import { investmentFinding, insolvencyFinding, insolvencyYear, insolvencyChange } from './business.js';
import { $, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit } from './economy-ui.js';
import { pct, int } from './format.js';

const signed = (v) => (v == null ? 'Data unavailable' : `${v > 0.049 ? '+' : ''}${pct(v).replace('-', '−')}`);
const d = await loadData(['business', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.business) unavailable('zi-finding', 'zc-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.business;
  const { state, save } = pageState(areas, { measures: ['investment', 'insolvency'] });
  const failed = M.insolvencies.countries.AU;
  staleNotice('zi-stale', [...Object.values(A), failed && { ...failed, name: 'Company insolvencies' }].filter(Boolean));
  setFinding('zi-finding', investmentFinding(A.share, A.growth));
  const draws = [lineTool({ chart: 'zi-chart', table: 'zi-table' }, [{ key: 'i', name: 'Business investment', short: 'Invested', points: (f) => chartPoints(A.share, f) }], { fmt: pct, axis: (v) => `${v}%`, label: 'business investment as a share of the economy' })];
  if (failed) {
    setFinding('zc-finding', insolvencyFinding(failed));
    const year = insolvencyYear(failed);
    draws.push(lineTool({ chart: 'zc-chart', table: 'zc-table' }, [{ key: 'c', name: 'Companies that became insolvent in the past four quarters', short: 'Companies', points: (f) => chartPoints(year, f).filter((p) => p.value != null) }], { fmt: int, axis: (v) => int(v), label: 'companies that became insolvent in the past four quarters' }));
  } else unavailable('zc-finding');
  const mark = startButtons($('zi-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    for (const f of draws) f(startOf(state.start, last(A.share)));
  };
  draw();
  $('zi-sources').replaceChildren(...sourceItems([A.share, A.growth].filter(Boolean), generatedAt));
  $('zc-source').replaceChildren(...oecdCredit(sources.insolvencies, generatedAt));

  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'investment', label: 'Investment', subject: "Australia's investment in things other than homes, as a share of the economy,", heading: 'Investment in things other than homes, as a share of the economy', yearly: true,
        seriesOf: (c) => M.investment.countries[c] ?? M.investment.groups[c] ?? null, fmt: pct, source: oecdCredit(sources.investment, generatedAt),
        note: ['This covers governments as well as businesses, because the figures for businesses alone are not published for every country. So Australia\'s figure is higher than the one above.', 'Calculated by this site from two OECD figures: all investment as a share of the economy, and the part of it spent on homes.'],
      },
      {
        maxLag: 1, // some countries report many months late; waiting for them would hide the latest year
        key: 'insolvency', label: 'Insolvencies', subject: "The change in Australia's company insolvencies", heading: 'Change in insolvencies compared with the year before',
        when: (res) => `over the year to the ${quarterLabel(res.period)}`, seriesOf: (c) => insolvencyChange(M.insolvencies.countries[c]), fmt: signed, source: oecdCredit(sources.insolvencies, generatedAt),
        note: (res) => {
          const all = res.rows.filter((r) => r.value != null && M.insolvencies.countries[r.code]?.allBusinesses).map((r) => r.name);
          return ['Insolvency laws differ, so only the change is compared, not the number.', all.length ? `Figures for ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]} also include businesses that are not companies.` : null];
        },
      },
    ],
  });
}
