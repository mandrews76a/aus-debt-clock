import { interpolate, clockFromFigures, parseOffsetTime } from './clock.js';
import { aud, audWords, int, dateLabel } from './format.js';
import { stateRows, STATE_MEASURES } from './states.js';
import { initCompare } from './compare-ui.js';
import { initExtras } from './extras.js';
import { initMoney } from './money-ui.js';
import { initPrices } from './money-prices-ui.js';
import { renderAllExplainers } from './explainer.js';

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

async function loadJson(path) {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    return await res.json();
  } catch (e) {
    console.warn(`Could not load ${path}`);
    return null;
  }
}

function sourceLink(fig) {
  const a = document.createElement('a');
  a.href = fig.sourceUrl;
  a.textContent = 'Source';
  a.title = fig.source;
  a.rel = 'noopener';
  return a;
}

function metaLine(el, parts) {
  el.replaceChildren();
  for (const [label, value] of parts) {
    const span = document.createElement('span');
    if (value instanceof Node) span.append(value);
    else {
      const s = document.createElement('strong');
      s.textContent = `${label}: `;
      span.append(s, value);
    }
    el.append(span);
  }
}

function unavailable(...ids) {
  for (const id of ids) {
    const el = $(id);
    if (el) {
      el.textContent = 'Data unavailable';
      el.classList.add('unavailable');
    }
  }
}

// ---------- federal clocks ----------
function setupFederal(federal, popData) {
  if (!federal) {
    unavailable('gross-clock', 'net-clock', 'interest-clock', 'gross-rate', 'per-person', 'per-taxpayer', 'net-per-person', 'net-per-taxpayer');
    return null;
  }
  const F = federal.figures;
  const gross = clockFromFigures(federal.clocks.gross, F);
  const net = clockFromFigures(federal.clocks.net, F);
  const interest = clockFromFigures(federal.clocks.interest, F);
  const next = federal.nextOfficialUpdate?.label || 'Not announced';

  metaLine($('gross-meta'), [
    ['Last updated', `${dateLabel(F.grossDebtActual.asAt)} (${audWords(F.grossDebtActual.value)} actual)`],
    ['Heading to', `${audWords(F.grossDebtForecast.value)} forecast for ${dateLabel(F.grossDebtForecast.asAt)}`],
    ['Next official update', next],
    ['', sourceLink(F.grossDebtActual)],
  ]);
  metaLine($('net-meta'), [
    ['Last updated', `${dateLabel(F.netDebtActual.asAt)} (${audWords(F.netDebtActual.value)} actual)`],
    ['Heading to', `${audWords(F.netDebtForecast.value)} forecast for ${dateLabel(F.netDebtForecast.asAt)}`],
    ['', sourceLink(F.netDebtActual)],
  ]);
  $('interest-meta').textContent = `Estimate for the year: ${audWords(F.interestAgs.value)} (${F.interestAgs.source}).`;

  // Population: ABS figure projected forward at the latest annual growth (an estimate).
  let pop = null;
  if (popData?.population) {
    const P = popData.population;
    const t0 = P.asAtTime;
    const endMs = parseOffsetTime(t0) + 365 * 86400e3;
    pop = { start: { value: P.value, time: t0 }, end: { value: P.value + P.annualGrowth, time: new Date(endMs).toISOString() } };
    $('pop-meta').replaceChildren(
      `ABS estimate ${int(P.value)} at ${dateLabel(P.asAt)}, projected forward at the latest annual growth (${int(P.annualGrowth)} a year). Next ABS update: ${dateLabel(P.nextOfficialUpdate)}. `,
      sourceLink(P),
    );
    const T = popData.taxpayers;
    $('taxpayer-meta').replaceChildren(`Divides by ${int(T.value)} taxable individuals (${T.asAt}, the latest ATO year). `, sourceLink(T));
  } else {
    unavailable('pop-clock', 'per-person', 'per-taxpayer', 'net-per-person', 'net-per-taxpayer');
  }

  return { federal, gross, net, interest, pop, taxpayers: popData?.taxpayers?.value };
}

let lastSr = 0;
function tick(state) {
  const now = Date.now();
  const g = state.gross && interpolate(state.gross.start, state.gross.end, now);
  const n = state.net && interpolate(state.net.start, state.net.end, now);
  const i = state.interest && interpolate(state.interest.start, state.interest.end, now);
  const p = state.pop && interpolate(state.pop.start, state.pop.end, now);
  if (g) $('gross-clock').textContent = aud(g.value);
  if (n) $('net-clock').textContent = aud(n.value);
  if (i) $('interest-clock').textContent = aud(i.value);
  if (p) $('pop-clock').textContent = int(p.value);
  state.latest = { gross: g?.value ?? null, net: n?.value ?? null, perPerson: g && p ? g.value / p.value : null };
  if (g && p) {
    $('per-person').textContent = aud(g.value / p.value);
    $('net-per-person').textContent = n ? aud(n.value / p.value) : 'Data unavailable';
  }
  if (g && state.taxpayers) {
    $('per-taxpayer').textContent = aud(g.value / state.taxpayers);
    $('net-per-taxpayer').textContent = n ? aud(n.value / state.taxpayers) : 'Data unavailable';
  }
  // Screen readers get a rounded figure, refreshed at most once a minute, never announced live.
  if (now - lastSr > 60000) {
    lastSr = now;
    if (g) $('gross-sr').textContent = `About ${audWords(g.value)}.`;
    if (n) $('net-sr').textContent = `About ${audWords(n.value)}.`;
    if (i) $('interest-sr').textContent = `About ${audWords(i.value)}.`;
    if (p) $('pop-sr').textContent = `About ${int(Math.round(p.value / 1000) * 1000)} people.`;
  }
  const stale = [g, n, i].some((r) => r && r.status === 'stale');
  const notice = $('stale-notice');
  if (stale && notice.hidden) {
    notice.textContent = 'Data needs updating: the date of the latest official forecast has passed, so the clock has stopped at that forecast until new official figures are added.';
    notice.hidden = false;
  }
}

function startClock(state) {
  if (!state) return;
  if (state.gross) {
    const r = interpolate(state.gross.start, state.gross.end, Date.now());
    $('gross-rate').textContent = r.status === 'stale' ? 'Stopped (forecast date passed)' : `+${aud(r.ratePerSecond).replace('A$', '$')}`;
  }
  let timer = null;
  const run = () => {
    clearInterval(timer);
    tick(state);
    // Reduced motion: refresh once a minute instead of ten times a second.
    timer = setInterval(() => tick(state), reduceMotion.matches ? 60000 : 100);
  };
  run();
  reduceMotion.addEventListener?.('change', run);
}

// ---------- states ----------
function setupStates(statesData, popData) {
  const list = $('state-list');
  const toggle = $('state-toggle');
  if (!statesData || !popData) {
    list.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'Data unavailable', className: 'unavailable' }));
    return;
  }
  $('state-basis').textContent = statesData.basis;
  let current = 'total';
  const render = () => {
    const { heading, rows } = stateRows(statesData, popData, current);
    $('state-heading').textContent = heading;
    for (const b of toggle.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.m === current));
    list.replaceChildren(
      ...rows.map((r) => {
        const li = document.createElement('li');
        li.className = 'state-row';
        li.innerHTML = `<div class="top"><span class="name"></span><span class="val"></span></div><div class="track" aria-hidden="true"><div class="fill"></div></div>`;
        li.querySelector('.name').textContent = r.name;
        const v = li.querySelector('.val');
        v.textContent = r.label;
        if (r.value == null) v.classList.add('unavailable');
        li.querySelector('.fill').style.width = `${r.widthPct}%`;
        return li;
      }),
    );
  };
  for (const [key, m] of Object.entries(STATE_MEASURES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.m = key;
    b.textContent = m.label;
    b.addEventListener('click', () => {
      current = key;
      render();
    });
    toggle.append(b);
  }
  render();
  const S = popData.stateSources;
  $('state-sources').innerHTML = '';
  $('state-sources').append(
    'Net debt: budget estimates from each state and territory budget (sources below). Population: ',
    linkTo(S.population),
    `, ${dateLabel(S.population.asAt)}. Taxpayers: `,
    linkTo(S.taxpayers),
    ` (taxable individuals, ${S.taxpayers.asAt}). State economy: `,
    linkTo(S.gsp),
    ` (gross state product, ${S.gsp.asAt}, the latest available).`,
    ...statesData.states.filter((s) => s.note && s.netDebt != null).map((s) => ` ${s.note}`),
  );
}

function linkTo(s) {
  const a = document.createElement('a');
  a.href = s.sourceUrl;
  a.textContent = s.source.split(',')[0] + (s.source.includes('ATO') ? ' taxation statistics' : '');
  a.title = s.source;
  return a;
}

// ---------- sources list ----------
function sourcesList(federal, statesData, popData, fx, imf, money, prices) {
  const ul = $('source-list');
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
}

// ---------- boot ----------
const [federal, popData, statesData, fx, imf, history, spending, money, explainers, prices] = await Promise.all(
  ['data/federal.json', 'data/population.json', 'data/states.json', 'data/fx.json', 'data/imf.json', 'data/history.json', 'data/spending.json', 'data/money.json', 'data/explainers.json', 'data/money-prices.json'].map(loadJson),
);
const exData = { federal, population: popData, states: statesData };
if (explainers) renderAllExplainers(document, explainers, exData);
const clockState = setupFederal(federal, popData);
startClock(clockState);
setupStates(statesData, popData);
initCompare({ imf, fx, federal });
initExtras({
  federal, states: statesData, pop: popData, history, spending, imf, fx,
  current: () => (clockState ? (tick(clockState), clockState.latest) : {}),
});
if (explainers) initMoney({ money, imf, pop: popData, explainers, data: exData });
if (explainers) initPrices({ prices, explainers, data: exData });
sourcesList(federal, statesData, popData, fx, imf, money, prices);
