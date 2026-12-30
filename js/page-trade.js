// Trade & the dollar.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { last, monthPoints, monthName, monthX, quarterLabel, points } from './economy.js';
import { tradeFinding, termsFinding, dollarFinding, currentAccountFinding, totalChange } from './trade.js';
import { $, link, setFinding, unavailable, pageState, startButtons, startOf, lineTool, chartPoints, sourceItems, staleNotice, initWorld, oecdCredit } from './economy-ui.js';
import { pct, dateLabel } from './format.js';

const neg = (t) => t.replace('-', '−');
const signed = (v) => (v == null ? 'Data unavailable' : `${v > 0.049 ? '+' : ''}${neg(pct(v))}`);
const d = await loadData(['trade', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
if (!d.trade) unavailable('tb-finding', 'tt-finding', 'td-finding', 'tc-finding', 'w-finding');
else {
  const { australia: A, measures: M, areas, sources, generatedAt } = d.trade;
  const { state, save } = pageState(areas, { measures: ['balance', 'currency'] });
  staleNotice('tb-stale', Object.values(A));
  const bisCredit = (s) => [`${s.credit} Downloaded ${dateLabel(generatedAt)}. `, link('Data', s.url), ', ', link('BIS terms of use', s.terms), '.'];
  const percent = { fmt: (v) => neg(pct(v)), axis: (v) => neg(`${v}%`) };
  const draws = [];

  setFinding('tb-finding', tradeFinding(A));
  draws.push(lineTool({ chart: 'tb-chart', table: 'tb-table', lines: 'tb-lines' }, [
    { key: 'x', name: 'Exports', short: 'Sold', mid: 'Exports', points: (f) => chartPoints(A.exports, f) },
    { key: 'm', name: 'Imports', short: 'Bought', mid: 'Imports', points: (f) => chartPoints(A.imports, f) },
  ], { ...percent, label: 'exports and imports as a share of the economy' }));

  setFinding('td-finding', dollarFinding(A.dollar.monthly, M.currency.countries.AU));
  const start = (q) => (q ? `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}` : '');
  draws.push(lineTool({ chart: 'td-chart', table: 'td-table' }, [{ key: 'd', name: 'US cents for one Australian dollar', short: 'US cents', points: (f) => monthPoints(A.dollar.monthly, start(f)).map((p) => ({ x: monthX(p.month), label: monthName(p.month), value: p.value })) }], { fmt: (v) => v.toFixed(1), axis: (v) => String(v), label: 'US cents for one Australian dollar, monthly average', xHeading: 'Month' }));

  if (A.termsOfTrade) {
    setFinding('tt-finding', termsFinding(A.termsOfTrade));
    draws.push(lineTool({ chart: 'tt-chart', table: 'tt-table' }, [{ key: 't', name: 'Terms of trade', short: 'Index', points: (f) => chartPoints(A.termsOfTrade, f) }], { fmt: (v) => v.toFixed(1), axis: (v) => String(v), label: 'export prices compared with import prices, index' }));
  } else unavailable('tt-finding');
  if (A.currentAccount) {
    setFinding('tc-finding', currentAccountFinding(A.currentAccount));
    draws.push(lineTool({ chart: 'tc-chart', table: 'tc-table', lines: 'tc-lines' }, [
      { key: 'c', name: 'Current account', short: 'Account', mid: 'Account', points: (f) => chartPoints(A.currentAccount, f) },
      { key: 'b', name: 'Trade only', short: 'Trade', points: (f) => chartPoints(A.tradeBalance, f) },
    ], { ...percent, label: 'current account and trade balance as a share of the economy' }));
  } else unavailable('tc-finding');

  const mark = startButtons($('tb-starts'), state, () => draw());
  const draw = () => {
    save();
    mark();
    for (const f of draws) f(startOf(state.start, last(A.exports)));
  };
  draw();
  $('tb-sources').replaceChildren(...sourceItems([A.exports, A.imports, A.tradeBalance], generatedAt));
  $('td-sources').replaceChildren(...sourceItems([A.dollar], generatedAt));
  $('td-credit').replaceChildren(...bisCredit(sources.dollar), ' Against 64 economies: ', ...bisCredit(sources.currency));
  $('tt-sources').replaceChildren(...sourceItems([A.termsOfTrade].filter(Boolean), generatedAt));
  $('tc-sources').replaceChildren(...sourceItems([A.currentAccount, A.tradeBalance].filter(Boolean), generatedAt));

  const YEARS = 10;
  initWorld({
    areas, state, save,
    measures: [
      {
        key: 'balance', label: 'Current account', subject: "Australia's current account balance", heading: 'Current account balance as a share of the economy',
        seriesOf: (c) => M.currentAccount.countries[c] ?? M.currentAccount.groups[c] ?? null, fmt: signed, source: oecdCredit(sources.currentAccount, generatedAt),
        note: ['A plus sign is a surplus. A minus sign is a deficit, shown with a striped bar.', 'One quarter can be unusual, especially in small countries where multinational companies are based.'],
      },
      {
        key: 'currency', label: 'Currency', subject: `The change in the Australian dollar's buying power`, heading: `Change in each currency's buying power over ${YEARS} years`,
        when: (res) => `over the ${YEARS} years to the ${quarterLabel(res.period)}`, seriesOf: (c) => totalChange(M.currency.countries[c], YEARS), fmt: signed, source: bisCredit(sources.currency),
        note: ['This compares each currency with those of 64 economies, allowing for price rises in each one. A plus sign means it buys more abroad than before.', 'Countries that use the euro differ because their trade and their price rises differ.'],
      },
    ],
  });
}
