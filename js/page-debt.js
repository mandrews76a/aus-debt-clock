// Debt: federal gross and net debt, per person and per taxpayer, history, interest vs spending, states.
import { loadData } from './data.js';
import { setupFederal, startClock } from './federal-ui.js';
import { setupStates } from './states-ui.js';
import { setupHistory, setupSpending } from './extras.js';
import { renderAllExplainers } from './explainer.js';

const d = await loadData(['federal', 'population', 'states', 'history', 'spending', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, { federal: d.federal, population: d.population, states: d.states });
startClock(setupFederal(d.federal, d.population));
setupStates(d.states, d.population);
setupHistory(d.history);
setupSpending(d.spending, d.federal);
