// Explained: every explainer grouped by topic, common questions, "Is this level of debt a problem?",
// and sources and method.
import { loadData } from './data.js';
import { renderAllExplainers } from './explainer.js';
import { setupExplainers } from './extras.js';
import { renderSources } from './sources.js';
import { sourcesList } from './sources-list.js';

const d = await loadData(['explainers', 'federal', 'population', 'states', 'fx', 'imf', 'history', 'spending', 'money', 'money-prices', 'housing', 'house-links', 'federal-payments', 'imf-coverage', 'economy', 'households', 'budget', 'tax-spending', 'trade', 'building', 'business', 'living', 'life', 'personal-tax', 'debt-detail', 'borrowing', 'ageing']);
if (d.explainers) renderAllExplainers(document, d.explainers, { federal: d.federal, population: d.population, states: d.states });
setupExplainers(d.federal, d.imf, d.fx);
sourcesList(document.getElementById('source-list'), { ...d, prices: d['money-prices'], links: d['house-links'], payments: d['federal-payments'], coverage: d['imf-coverage'], taxSpending: d['tax-spending'], detail: d['debt-detail'] });
renderSources(document.getElementById('tables'), { ...d, pop: d.population, prices: d['money-prices'], tax: d['personal-tax'], detail: d['debt-detail'] });
// The word list is filled in after load, so go to a linked entry once it is there.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
