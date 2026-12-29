// Housing: have house prices outrun everything else?
import { loadData } from './data.js';
import { initHousing } from './housing-ui.js';
import { initHouseLinks } from './house-links-ui.js';
import { renderAllExplainers } from './explainer.js';

const d = await loadData(['housing', 'housing-coverage', 'house-links', 'money-prices', 'history', 'federal-payments', 'imf-coverage', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
initHousing({ housing: d.housing, coverage: d['housing-coverage'] });
initHouseLinks({ housing: d.housing, links: d['house-links'], money: d['money-prices'], history: d.history, payments: d['federal-payments'], coverage: d['imf-coverage'], explainers: d.explainers });
