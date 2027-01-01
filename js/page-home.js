// Home: the clock, four key facts, the personal calculator and three findings.
import { loadData } from './data.js';
import { legacyTarget, ANCHORS } from './legacy.js';
import { defaultYear, valueAt, yearStatus } from './compare.js';
import { setupFederal, startClock, tick, sourceLink, unavailable } from './federal-ui.js';
import { setupPersonal, setupShare, setupHomeHistory } from './extras.js';
import { analyse, DEFAULT_COUNTRY } from './money-prices.js';
import { debtFinding, worldFinding, pricesFinding } from './home.js';
import { unemploymentFinding, productivityFinding, cashRateFinding } from './economy.js';
import { incomeFinding } from './households.js';
import { balanceFinding } from './budget.js';
import { tradeFinding } from './trade.js';
import { homesFinding } from './building.js';
import { investmentFinding } from './business.js';
import { lifeTable, lifeFinding } from './life.js';
import { audWords, dateLabel, pct } from './format.js';
import { homeSparks, renderSpark } from './sparks.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

function setFinding(id, finding) {
  if (!finding) return; // keep the question already in the page
  $(id).textContent = finding.headline;
  $(`${id}-detail`).textContent = finding.detail;
}

async function main() {
  const pending = loadData(['federal', 'population', 'states', 'imf', 'fx', 'history', 'money-prices', 'personal-tax', 'budget']);

  // Old single-page links: send them to the page that now holds the tool.
  if (root.classList.contains('legacy')) {
    if (ANCHORS[location.hash]) {
      location.replace(legacyTarget(location.search, location.hash));
      return;
    }
    const { imf } = await pending;
    const target = legacyTarget(location.search, location.hash, { defaultYear: imf ? defaultYear(imf, 'debt') : null });
    if (target) {
      location.replace(target);
      return;
    }
    root.classList.remove('legacy');
  }

  const d = await pending;
  const { federal, population, states, imf, fx, history } = d;
  const prices = d['money-prices'];

  // ----- the clock -----
  const clock = setupFederal(federal, population);
  startClock(clock);
  if (federal) {
    const F = federal.figures;
    $('gross-asat').replaceChildren(
      `Live estimate between the official figures for ${dateLabel(F.grossDebtActual.asAt)} (${audWords(F.grossDebtActual.value)}) and ${dateLabel(F.grossDebtForecast.asAt)} (${audWords(F.grossDebtForecast.value)}, forecast). `,
      sourceLink(F.grossDebtActual, `Source: ${F.grossDebtActual.source.split(',')[0]}`),
    );
    $('t-gdp').textContent = F.grossDebtForecast.pctGdp != null ? pct(F.grossDebtForecast.pctGdp) : 'Data unavailable';
    $('t-interest-label').textContent = `Estimated interest on federal debt so far in ${F.interestAgs.period}`;
    $('t-interest-note').textContent = `Estimate for the whole year: ${audWords(F.interestAgs.value)}.`;
  } else unavailable('t-gdp');

  // ----- Australia and the G7 (IMF, all levels of government) -----
  let world = null;
  if (imf && fx) {
    const y = defaultYear(imf, 'debt');
    const au = valueAt(imf, fx, 'debt', 'AUS', y);
    const g7 = valueAt(imf, fx, 'debt', 'MAE', y);
    $('t-g7-au').textContent = au != null ? pct(au) : 'Data unavailable';
    $('t-g7').textContent = g7 != null ? pct(g7) : 'Data unavailable';
    $('t-g7-note').textContent = `Gross debt of federal, state and local government combined, ${y} (${yearStatus(y, imf)}).`;
    world = worldFinding(au, g7, y, yearStatus(y, imf));
  } else unavailable('t-g7-au', 't-g7');

  setupHomeHistory(history);

  // ----- calculator and findings -----
  setupPersonal(federal, states, population, d['personal-tax'], d.budget);
  setFinding('find-debt', debtFinding(history));
  setFinding('find-world', world);
  if (d.budget) setFinding('find-budget', balanceFinding(d.budget.years));
  const au = prices?.countries?.[DEFAULT_COUNTRY];
  if (au?.status === 'ok') setFinding('find-prices', pricesFinding(analyse(au)));

  // These files are only for the last cards, so they load after everything above.
  loadData(['economy', 'house-links', 'households', 'trade', 'building', 'business', 'life']).then((e) => {
    const A = e.economy?.australia;
    if (A) {
      setFinding('find-jobs', unemploymentFinding(A.unemployment.monthly));
      setFinding('find-productivity', productivityFinding(A.productivity));
    }
    const L = e['house-links']?.australia;
    if (L) setFinding('find-rates', cashRateFinding(L.today, L.decisions));
    if (e.trade) setFinding('find-trade', tradeFinding(e.trade.australia));
    if (e.building) setFinding('find-building', homesFinding(e.building.australia.people, e.building.australia.homes));
    if (e.business) setFinding('find-business', investmentFinding(e.business.australia.share, e.business.australia.growth));
    if (e.life) setFinding('find-life', lifeFinding(lifeTable(e.life)));
    for (const [id, spark] of Object.entries(homeSparks({ budget: d.budget, economy: e.economy, links: e['house-links'], households: e.households, trade: e.trade, building: e.building, business: e.business }))) renderSpark($(`${id}-spark`), spark);
    const H = e.households?.measures;
    if (H?.income.countries.AU && H.gdpPerPerson.countries.AU) setFinding('find-households', incomeFinding(H.income.countries.AU, H.gdpPerPerson.countries.AU));
  });

  setupShare(federal, () => (clock ? (tick(clock), clock.latest) : {}));
}

main();
