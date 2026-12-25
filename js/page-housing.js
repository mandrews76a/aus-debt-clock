// Housing: have house prices outrun everything else?
import { loadData } from './data.js';
import { initHousing } from './housing-ui.js';
import { renderAllExplainers } from './explainer.js';

const d = await loadData(['housing', 'housing-coverage', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, {});
initHousing({ housing: d.housing, coverage: d['housing-coverage'] });
