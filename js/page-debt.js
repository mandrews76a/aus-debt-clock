// Debt: federal gross and net debt, per person and per taxpayer, history, interest vs spending, states.
import { loadData } from './data.js';
import { setupFederal, startClock } from './federal-ui.js';
import { setupStates } from './states-ui.js';
import { setupHistory, setupSpending } from './extras.js';
import { renderAllExplainers } from './explainer.js';
import { debtNowFinding, perPersonFinding, spendingFinding } from './findings.js';
import { debtFinding } from './home.js';
import { setupForecasts, setupChange, setupMaturing, setupSuper, setupCombined, setupRating, openFromAddress } from './debt-detail-ui.js';

const $ = (id) => document.getElementById(id);
const setFinding = (id, f) => { if (f) $(id).textContent = f.text ?? f.headline; };

const d = await loadData(['federal', 'population', 'states', 'history', 'spending', 'debt-detail', 'borrowing', 'budget', 'explainers']);
if (d.explainers) renderAllExplainers(document, d.explainers, { federal: d.federal, population: d.population, states: d.states });
const clock = setupFederal(d.federal, d.population);
startClock(clock);
setFinding('f-now', debtNowFinding(d.federal));
if (clock?.latest) setFinding('f-pp', perPersonFinding(clock.latest.perPerson, clock.latest.gross && clock.taxpayers ? clock.latest.gross / clock.taxpayers : null));
const hist = debtFinding(d.history);
setFinding('f-hist', hist);
if (hist) $('f-hist-detail').textContent = hist.detail;
setFinding('f-spend', spendingFinding(d.spending));
setupStates(d.states, d.population);
setupHistory(d.history);
setupSpending(d.spending, d.federal);
const detail = d['debt-detail'];
setupForecasts(detail);
setupChange(detail, d.budget);
setupMaturing(d.borrowing);
setupSuper(detail);
setupCombined(d.federal, d.states);
setupRating(detail);
openFromAddress();
