// State and territory net debt list with its measure switch (Debt page).
import { stateRows, STATE_MEASURES } from './states.js';
import { dateLabel } from './format.js';
import { stateFinding } from './findings.js';

const $ = (id) => document.getElementById(id);

function linkTo(s) {
  const a = document.createElement('a');
  a.href = s.sourceUrl;
  a.textContent = s.source.split(',')[0] + (s.source.includes('ATO') ? ' taxation statistics' : '');
  a.title = s.source;
  return a;
}

export function setupStates(statesData, popData) {
  const list = $('state-list');
  const toggle = $('state-toggle');
  if (!statesData || !popData) {
    list.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'Data unavailable', className: 'unavailable' }));
    return;
  }
  $('state-basis').textContent = statesData.basis;
  let current = 'perPerson';
  const render = () => {
    const { heading, rows } = stateRows(statesData, popData, current);
    $('state-heading-text').textContent = heading;
    const f = stateFinding(current, rows);
    if (f) $('f-state').textContent = f.text;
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
    'Net debt: budget estimates from each state and territory budget (listed under Sources and method). Population: ',
    linkTo(S.population),
    `, ${dateLabel(S.population.asAt)}. Taxpayers: `,
    linkTo(S.taxpayers),
    ` (taxable individuals, ${S.taxpayers.asAt}). State economy: `,
    linkTo(S.gsp),
    ` (gross state product, ${S.gsp.asAt}, the latest available).`,
    ...statesData.states.filter((s) => s.note && s.netDebt != null).map((s) => ` ${s.note}`),
  );
}
