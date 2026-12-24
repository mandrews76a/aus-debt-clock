// Money & prices: money supply, and whether faster money growth has gone with higher inflation.
import { loadData } from './data.js';
import { initMoney } from './money-ui.js';
import { initPrices } from './money-prices-ui.js';
import { otherToolLink } from './legacy.js';
import { renderAllExplainers } from './explainer.js';

// Read before the tools rewrite the address with only this page's settings.
const other = otherToolLink(location.search, 'money');
if (other) {
  const p = document.getElementById('other-tool');
  const a = Object.assign(document.createElement('a'), { href: other.href, textContent: other.action });
  p.append(`${other.text} `, a, '.');
  p.hidden = false;
}
const d = await loadData(['money', 'money-prices', 'imf', 'population', 'explainers']);
// Money explainers carry their own official definitions, so no debt files are needed here.
const exData = { population: d.population };
if (d.explainers) {
  // Inline explainers beside their terms (inflation, correlation, delay, pandemic years).
  renderAllExplainers(document, d.explainers, exData);
  initMoney({ money: d.money, imf: d.imf, pop: d.population, explainers: d.explainers, data: exData });
  initPrices({ prices: d['money-prices'], explainers: d.explainers, data: exData });
}
