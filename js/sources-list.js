// The list of every source used on the site, with the date each was last checked (Explained page).
import { dateLabel } from './format.js';

export function sourcesList(ul, { federal, population: popData, states: statesData, fx, imf, money, prices, housing, links, payments, coverage, economy, households, budget, taxSpending, trade, building, business, living, life, detail, borrowing, ageing }) {
  const add = (text, url, checked) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = url;
    a.textContent = text;
    li.append(a, checked ? ` (checked ${dateLabel(checked)})` : '');
    ul.append(li);
  };
  if (federal) for (const f of Object.values(federal.figures)) if (f.value) add(`${f.label}: ${f.source}`, f.sourceUrl, f.lastChecked);
  if (popData) {
    add(popData.population.source, popData.population.sourceUrl, popData.population.lastChecked);
    add(popData.taxpayers.source, popData.taxpayers.sourceUrl, popData.taxpayers.lastChecked);
    add(popData.stateSources.gsp.source, popData.stateSources.gsp.sourceUrl, popData.stateSources.gsp.lastChecked);
  }
  if (statesData) for (const s of statesData.states) if (s.source) add(`${s.name}: ${s.source}`, s.sourceUrl, s.lastChecked);
  if (fx) add(`${fx.source} (${fx.definition})`, fx.sourceUrl, fx.lastChecked);
  if (imf) add(`IMF DataMapper: ${imf.release}; interest: ${imf.sources.interest.source}`, 'https://www.imf.org/external/datamapper/', imf.generatedAt);
  if (money) {
    for (const c of Object.values(money.countries)) if (c.status === 'ok') add(`Money supply, ${c.name} (${c.localName}): ${c.source}`, c.sourceUrl, c.retrieved);
  }
  if (prices) add(`Inflation: ${prices.sources.bis.citation} Australia: ABS consumer price index (RBA Table G1).`, prices.sources.bis.url, prices.generatedAt);
  if (housing) {
    add(`House prices: ${housing.sources.bis.credit}`, housing.sources.bis.url, housing.generatedAt);
    for (const k of ['cpi', 'wages', 'money']) {
      const L = housing.australia.lines[k];
      add(`Housing chart, ${L.name.toLowerCase()}: ${L.source} (${L.series})`, L.sourceUrl, L.retrieved);
    }
  }
  if (economy) {
    for (const s of Object.values(economy.australia)) add(`${s.name}, Australia: ${s.series}`, economy.sources.rba.url, economy.generatedAt);
    for (const k of ['unemployment', 'perHour', 'bond10']) add(`${economy.sources[k].name}: country comparisons`, economy.sources[k].url, economy.generatedAt);
  }
  if (households) {
    for (const s of Object.values(households.australia)) add(`${s.name}, Australia: ${s.series}`, households.sources.rba.url, households.generatedAt);
    add(`${households.sources.dashboard.name}: household income, saving and debt`, households.sources.dashboard.url, households.generatedAt);
    add(`${households.sources.output.name}: country comparisons`, households.sources.output.url, households.generatedAt);
  }
  if (economy?.more?.youth) add(`${economy.more.youth.name}, Australia: ${economy.more.youth.series}`, economy.sources.unemployment.url, economy.more.youth.retrieved);
  if (detail) {
    add(`Gross debt each year and interest paid: ${detail.years.source}`, detail.years.sourceUrl, detail.years.lastChecked);
    for (const u of detail.forecasts.updates) add(`Gross debt forecasts: ${u.note ? 'PEFO 2022, as quoted in MYEFO 2026-27' : u.name}`, u.sourceUrl, detail.forecasts.lastChecked);
    for (const f of [...Object.values(detail.super), detail.newBorrowing]) add(`${f.label}: ${f.source}`, f.sourceUrl, f.lastChecked);
    add(`Credit rating: ${detail.rating.source}`, detail.rating.sourceUrl, detail.rating.lastChecked);
  }
  if (borrowing) for (const [k, t] of [['bonds', 'Bonds maturing each year'], ['cost', 'Average interest rate on federal debt'], ['gdp', 'Growth in the economy, by financial year']]) add(`${t}: ${borrowing[k].source}`, borrowing[k].sourceUrl, borrowing[k].lastChecked);
  if (ageing) add(`Ageing, health, aged care and NDIS projections: ${ageing.source}`, ageing.sourceUrl, ageing.lastChecked);
  if (budget) add(`Federal receipts, payments and tax: ${budget.source}`, budget.sourceUrl, budget.lastChecked);
  if (taxSpending) for (const s of Object.values(taxSpending.sources)) add(`${s.name}: country comparisons`, s.url, taxSpending.generatedAt);
  if (trade) {
    for (const [k, s] of Object.entries(trade.australia)) if (k !== 'dollar') add(`${s.name}, Australia: ${s.series}`, trade.sources.rba.url, trade.generatedAt);
    for (const k of ['dollar', 'currency', 'currentAccount']) add(trade.sources[k].name, trade.sources[k].url, trade.generatedAt);
  }
  for (const f of [building, business, living, life].filter(Boolean)) {
    for (const s of Object.values(f.australia)) if (s.series.startsWith('RBA')) add(`${s.name}, Australia: ${s.series}`, f.sources.rba.url, f.generatedAt);
    for (const [k, s] of Object.entries(f.sources)) if (k !== 'rba') add(s.name, s.url, f.generatedAt);
  }
  if (payments) add(`What moves with house prices, federal spending: federal payments as % of GDP, ${payments.source}`, payments.sourceUrl, payments.lastChecked);
  if (links) {
    const A = links.australia;
    add(`What moves with house prices: cash rate target (${A.cash.series}) and decisions (RBA Table A2)`, 'https://www.rba.gov.au/statistics/cash-rate/', links.generatedAt);
    add(`What moves with house prices: advertised standard variable home loan rate (${A.homeLoan.series}, derived by the RBA using Canstar data)`, 'https://www.rba.gov.au/statistics/tables/#interest-rates', links.generatedAt);
    add(`What moves with house prices: ${links.sources.bisCbpol.credit}`, links.sources.bisCbpol.url, links.generatedAt);
    add(`What moves with house prices, inflation in other countries: ${links.sources.bisCpi.credit}`, links.sources.bisCpi.url, links.generatedAt);
    add('Euro area joining dates: European Central Bank', links.sources.ecb.url, links.generatedAt);
    if (links.sources.imf) add(`What moves with house prices, government debt and spending in the country comparison: ${links.sources.imf.credit}`, links.sources.imf.url, links.generatedAt);
    if (coverage) {
      add(`What moves with house prices, which levels of government each country's figures cover: ${coverage.source}`, coverage.sourceUrl, coverage.lastChecked);
      add(`What moves with house prices, countries whose years are not calendar years: ${coverage.reportingSource}`, coverage.reportingSourceUrl, coverage.lastChecked);
    }
  }
}
