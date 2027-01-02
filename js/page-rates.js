// Interest rates: what do they cost, and what is left after inflation?
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { cashRateFinding, realRate, realRateFinding, last } from './economy.js';
import { $, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit, link } from './economy-ui.js';
import { pct, dateLabel } from './format.js';

const p2 = (v) => pct(v, 2);
const d = await loadData(['economy', 'house-links', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
const H = d['house-links'];
if (!d.economy || !H) unavailable('rt-finding', 'rr-finding', 'w-finding');
else {
  const { measures: M, areas, sources, generatedAt } = d.economy;
  const { cash, homeLoan, cpi, today, decisions } = H.australia;
  const bond = { ...M.bond10.countries.AU, name: '10-year government bond yield', series: 'OECD Long-term interest rates, Australia', units: 'Per cent per year', method: 'Average of the three monthly figures in each quarter.' };
  const { state, save } = pageState(areas, { measures: ['policy', 'bond'] });
  staleNotice('rt-stale', [cash, homeLoan, bond, { ...cpi, name: 'Consumer price index' }]);

  $('rt-loan-status').textContent = homeLoan?.values ? '' : `Data unavailable. ${homeLoan?.reason ?? ''}`.trim();
  $('rt-loan-status').hidden = Boolean(homeLoan?.values);

  setFinding('rt-finding', cashRateFinding(today, decisions));
  const line = (key, name, short, s, mid) => ({ key, name, short, mid, points: (f) => chartPoints(s, f) });
  const drawRates = lineTool({ chart: 'rt-chart', table: 'rt-table', lines: 'rt-lines' }, [
    line('cash', 'Cash rate', 'Cash', cash, 'Cash rate'),
    ...(homeLoan?.values ? [line('loan', 'Advertised home loan rate', 'Loans', homeLoan, 'Home loans')] : []),
    line('bond', '10-year government bond yield', 'Bonds', bond, '10-yr bonds'),
  ], { fmt: p2, axis: (v) => `${v}%`, label: 'interest rates, quarterly averages' });

  const real = realRate(cash, cpi);
  setFinding('rr-finding', realRateFinding(real, cash, cpi));
  const drawReal = lineTool({ chart: 'rr-chart', table: 'rr-table' }, [line('real', 'Cash rate minus inflation', 'Rate', real, 'Cash rate')], { fmt: (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} points`, axis: (v) => String(v).replace('-', '−'), label: 'cash rate minus inflation over the past year, in percentage points' });

  const mark = startButtons($('rt-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    const from = startOf(state.start, last(cash));
    drawRates(from);
    drawReal(from);
  };
  draw();
  $('rt-sources').replaceChildren(
    ...sourceItems([cash, ...(homeLoan?.values ? [homeLoan] : [])], H.generatedAt), ...sourceItems([bond], generatedAt),
    ...sourceItems([{ ...cpi, units: 'Per cent change over the year', method: 'Used for the cash rate after inflation.' }], H.generatedAt),
  );
  $('rt-credit').replaceChildren(`${H.sources.rba.credit} ${sources.bond10.credit}`);

  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'policy', label: 'Central bank rate', subject: "Australia's cash rate", heading: 'Average central bank interest rate', dp: 2, fmt: p2,
        seriesOf: (c) => (c === 'AU' ? cash : H.rates[c] ?? null),
        note: (res) => (res.rows.some((r) => H.euroJoin[r.code]) ? 'Countries that use the euro share one rate, set by the European Central Bank.' : null),
        source: [`${H.sources.bisCbpol.credit} Australia: RBA ${H.generatedAt.slice(0, 4)}. Downloaded ${dateLabel(H.generatedAt)}. `, link('Data', H.sources.bisCbpol.url), ', ', link('BIS terms of use', H.sources.bisCbpol.terms), '.'],
      },
      {
        key: 'bond', label: 'Long-term government bonds', subject: "The yield on Australia's long-term government bonds", heading: 'Average yield on government bonds of about 10 years', dp: 2, fmt: p2,
        seriesOf: (c) => M.bond10.countries[c] ?? null, source: oecdCredit(sources.bond10, generatedAt),
        note: 'A higher yield means the government pays more to borrow. It reflects expected inflation and interest rates as well as how lenders see the risk.',
      },
    ],
  });
}
