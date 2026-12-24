// Live federal clocks: gross and net debt, interest so far this financial year, population,
// and debt per person and per taxpayer. Used by Home and Debt; each page has only some of
// these elements, and any that are missing are skipped.
import { interpolate, clockFromFigures, parseOffsetTime } from './clock.js';
import { aud, audWords, int, dateLabel, perPersonSentence } from './format.js';

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const set = (id, text) => {
  const e = $(id);
  if (e && e.textContent !== text) e.textContent = text;
};

export function sourceLink(fig, text = 'Source') {
  const a = document.createElement('a');
  a.href = fig.sourceUrl;
  a.textContent = text;
  a.title = fig.source;
  a.rel = 'noopener';
  return a;
}

function metaLine(el, parts) {
  if (!el) return;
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

export function unavailable(...ids) {
  for (const id of ids) {
    const el = $(id);
    if (el) {
      el.textContent = 'Data unavailable';
      el.classList.add('unavailable');
    }
  }
}

export function setupFederal(federal, popData) {
  if (!federal) {
    unavailable('gross-clock', 'net-clock', 'interest-clock', 'gross-rate', 'per-person', 'per-taxpayer', 'net-per-person', 'net-per-taxpayer', 'pp-sentence');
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
  set('interest-meta', `Estimate for the year: ${audWords(F.interestAgs.value)} (${F.interestAgs.source}).`);

  // Population: ABS figure projected forward at the latest annual growth (an estimate).
  let pop = null;
  if (popData?.population) {
    const P = popData.population;
    const t0 = P.asAtTime;
    const endMs = parseOffsetTime(t0) + 365 * 86400e3;
    pop = { start: { value: P.value, time: t0 }, end: { value: P.value + P.annualGrowth, time: new Date(endMs).toISOString() } };
    $('pop-meta')?.replaceChildren(
      `ABS estimate ${int(P.value)} at ${dateLabel(P.asAt)}, projected forward at the latest annual growth (${int(P.annualGrowth)} a year). Next ABS update: ${dateLabel(P.nextOfficialUpdate)}. `,
      sourceLink(P),
    );
    const T = popData.taxpayers;
    $('taxpayer-meta')?.replaceChildren(`Divides by ${int(T.value)} taxable individuals (${T.asAt}, the latest ATO year). `, sourceLink(T));
  } else {
    unavailable('pop-clock', 'per-person', 'per-taxpayer', 'net-per-person', 'net-per-taxpayer', 'pp-sentence');
  }

  return { federal, gross, net, interest, pop, taxpayers: popData?.taxpayers?.value };
}

let lastSr = 0;
export function tick(state) {
  const now = Date.now();
  const g = state.gross && interpolate(state.gross.start, state.gross.end, now);
  const n = state.net && interpolate(state.net.start, state.net.end, now);
  const i = state.interest && interpolate(state.interest.start, state.interest.end, now);
  const p = state.pop && interpolate(state.pop.start, state.pop.end, now);
  if (g) set('gross-clock', aud(g.value));
  if (n) set('net-clock', aud(n.value));
  if (i) set('interest-clock', aud(i.value));
  if (p) set('pop-clock', int(p.value));
  state.latest = { gross: g?.value ?? null, net: n?.value ?? null, perPerson: g && p ? g.value / p.value : null };
  if (g && p) {
    set('per-person', aud(g.value / p.value));
    set('net-per-person', n ? aud(n.value / p.value) : 'Data unavailable');
    set('pp-sentence', perPersonSentence(g.value / p.value));
  }
  if (g && state.taxpayers) {
    set('per-taxpayer', aud(g.value / state.taxpayers));
    set('net-per-taxpayer', n ? aud(n.value / state.taxpayers) : 'Data unavailable');
  }
  // Screen readers get a rounded figure, refreshed at most once a minute, never announced live.
  if (now - lastSr > 60000) {
    lastSr = now;
    if (g) set('gross-sr', `About ${audWords(g.value)}.`);
    if (n) set('net-sr', `About ${audWords(n.value)}.`);
    if (i) set('interest-sr', `About ${audWords(i.value)}.`);
    if (p) set('pop-sr', `About ${int(Math.round(p.value / 1000) * 1000)} people.`);
    if (g && p) set('per-person-sr', `About ${aud(Math.round(g.value / p.value))}.`);
  }
  const stale = [g, n, i].some((r) => r && r.status === 'stale');
  const notice = $('stale-notice');
  if (stale && notice?.hidden) {
    notice.textContent = 'Data needs updating: the date of the latest official forecast has passed, so the clock has stopped at that forecast until new official figures are added.';
    notice.hidden = false;
  }
}

export function startClock(state) {
  if (!state) return;
  if (state.gross) {
    const r = interpolate(state.gross.start, state.gross.end, Date.now());
    set('gross-rate', r.status === 'stale' ? 'Stopped (forecast date passed)' : `+${aud(r.ratePerSecond).replace('A$', '$')}`);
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
