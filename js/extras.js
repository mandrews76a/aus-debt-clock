// Phase 4 sections: personal share, debt history, interest vs spending, explainers, image/share.
import { aud, audWords, audShort, pct, dateLabel } from './format.js';
import { personalShare } from './personal.js';
import { renderLineChart, onResize } from './linechart.js';
import { drawSnapshot, snapshotFacts } from './snapshot.js';
import { valueAt } from './compare.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};

export function initExtras({ federal, states, pop, history, spending, imf, fx, current }) {
  setupPersonal(federal, states, pop);
  setupHistory(history);
  setupSpending(spending, federal);
  setupExplainers(federal, imf, fx);
  setupShare(federal, current);
}

// ---------- What does this mean for me? ----------
function setupPersonal(federal, states, pop) {
  const form = $('me-form');
  const out = $('me-result');
  if (!federal || !states || !pop?.taxableIncome) {
    out.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    form.hidden = true;
    return;
  }
  const sel = $('me-state');
  for (const s of states.states) sel.append(el('option', { value: s.code, textContent: s.name }));
  const F = federal.figures;
  $('me-assumptions').replaceChildren(
    ...[
      'Illustration only: you will not receive a bill, and government debt is not repaid by individuals directly.',
      `Your share is your taxable income as a fraction of the taxable income of everyone who lodged a tax return (${audWords(pop.taxableIncome.value)} in Australia, ${pop.taxableIncome.asAt}, the latest ATO year). Incomes have grown since then, so this somewhat overstates your share.`,
      'Your state share uses the taxable income of people in your state.',
      `Interest: the federal government's estimated interest payments on its securities in ${F.interestAgs.period} (${audWords(F.interestAgs.value)}). State interest is not included.`,
      `Debt: federal net debt (${audWords(F.netDebtForecast.value)}) and your state's net debt, both forecast for ${dateLabel(F.netDebtForecast.asAt)}. Net debt is used for both so they are measured the same way.`,
      'Everything is calculated in your browser. Nothing you enter is stored or sent anywhere.',
    ].map((t) => el('li', { textContent: t })),
  );
  const calc = (e) => {
    e?.preventDefault();
    const income = Number(String($('me-income').value).replace(/[^0-9.]/g, ''));
    const r = personalShare(income, sel.value, { federal, states, pop });
    if (r.error) {
      out.replaceChildren(el('p', { className: 'error-msg', textContent: r.error }));
      return;
    }
    const row = (label, value) => el('div', { className: 'me-row' }, el('span', { textContent: label }), el('strong', { className: 'big', textContent: value }));
    out.replaceChildren(
      row(`Share of federal interest in ${F.interestAgs.period}`, r.interest != null ? aud(r.interest) : 'Data unavailable'),
      row('Share of federal net debt', r.federalNetDebt != null ? aud(r.federalNetDebt) : 'Data unavailable'),
      row(`Share of ${r.stateName} net debt`, r.stateNetDebt != null ? aud(r.stateNetDebt) : 'Data unavailable'),
      row('Federal plus state net debt', r.totalNetDebt != null ? aud(r.totalNetDebt) : 'Data unavailable'),
    );
  };
  form.addEventListener('submit', calc);
}

// ---------- Debt history ----------
function setupHistory(history) {
  const box = $('history-chart');
  if (!history) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  const endYear = (fy) => Number(fy.slice(0, 4)) + 1; // 2008-09 -> 2009
  const estFrom = endYear(history.estimatesFrom);
  const pts = (key) => history.rows.filter((r) => r[key] != null).map((r) => ({ x: endYear(r.year), label: r.year, value: r[key], projected: r.estimate }));
  const markers = history.events.map((e, i) => ({ x: endYear(e.year), n: i + 1, label: `${e.label} (${e.year})` }));
  $('history-key').replaceChildren(...markers.map((m) => el('li', { textContent: m.label })));
  $('history-source').replaceChildren(
    `${history.series.gross.definition} Source: `,
    el('a', { href: history.sourceUrl, textContent: history.source }),
    '. Event dates: ',
    el('a', { href: history.eventsSourceUrl, textContent: history.eventsSource }),
    '. Years are financial years ending 30 June; dashed lines are official estimates.',
  );
  const draw = () =>
    renderLineChart(box, {
      series: [
        { name: 'Gross debt', color: 'var(--s1)', width: 3, points: pts('grossPctGdp') },
        { name: 'Net debt', color: 'var(--s2)', points: pts('netPctGdp') },
      ],
      formatY: (v) => `${v}%`,
      formatValue: (v) => pct(v),
      projectionFrom: estFrom,
      projectedNote: 'official estimate',
      markers,
      ariaLabel: 'Line chart of Australian Government gross and net debt as a percentage of GDP from 1970-71 to 2029-30, with numbered markers for events. The same data is in the table below.',
      tableEl: $('history-table'),
    });
  draw();
  onResize(draw);
}

// ---------- Interest vs spending ----------
function setupSpending(spending, federal) {
  const box = $('spending-bars');
  if (!spending) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  $('spending-heading').textContent = `Interest compared with major federal spending areas, ${spending.year} (estimates)`;
  const items = [...spending.items].sort((a, b) => b.value - a.value);
  const max = items[0].value;
  box.replaceChildren(
    ...items.map((i) => {
      const row = el('div', { className: `bar${i.isInterest ? ' au' : ''}` });
      const area = el('div', { className: 'area' });
      const b = el('div', { className: 'b' });
      b.style.width = `calc((100% - 7.5rem) * ${(i.value / max).toFixed(4)})`;
      b.setAttribute('aria-hidden', 'true');
      area.append(b, el('span', { className: 'v', textContent: audShort(i.value) }));
      row.append(el('span', { className: 'lbl', textContent: i.label }), area);
      return row;
    }),
  );
  const interest = spending.items.find((i) => i.isInterest);
  $('spending-note').replaceChildren(
    `Public debt interest is ${pct((interest.value / spending.totalExpenses) * 100)} of total federal expenses (${audWords(spending.totalExpenses)}). ${spending.definition} Source: `,
    el('a', { href: spending.sourceUrl, textContent: spending.source }),
    '.',
  );
}

// ---------- Explainers (figures come from the data files) ----------
function setupExplainers(federal, imf, fx) {
  const F = federal?.figures;
  const set = (id, text) => {
    const e = $(id);
    if (e) e.textContent = text;
  };
  for (const span of document.querySelectorAll('[data-fact]')) {
    const f = federal?.facts?.[span.dataset.fact];
    if (!f) {
      span.textContent = 'data unavailable';
      continue;
    }
    if (span.dataset.part === 'asAt') span.textContent = f.asAt;
    else span.textContent = f.unit === 'years' ? `${f.value} years` : `${f.value.toFixed(f.unit === '%' ? 0 : 1)}%`;
    span.title = `${f.definition} Source: ${f.source}`;
  }
  if (F) {
    set('ex-gross', audWords(F.grossDebtForecast.value));
    set('ex-net', audWords(F.netDebtForecast.value));
    set('ex-gap', audWords(F.grossDebtForecast.value - F.netDebtForecast.value));
  }
  if (imf && fx) {
    const y = imf.projectionFrom ?? 2026;
    const au = valueAt(imf, fx, 'debt', 'AUS', y);
    const adv = valueAt(imf, fx, 'debt', 'ADVEC', y);
    if (au != null && adv != null) set('ex-intl', `${pct(au)} of GDP for Australia against ${pct(adv)} for advanced economies on average (IMF, all levels of government, ${y})`);
  }
}

// ---------- Download image / share ----------
function setupShare(federal, current) {
  const dl = $('download-image');
  const share = $('share-page');
  const msg = $('share-msg');
  if (!federal) {
    dl.disabled = true;
    return;
  }
  dl.addEventListener('click', async () => {
    await document.fonts?.ready;
    const canvas = drawSnapshot(document.createElement('canvas'), snapshotFacts(federal, current()));
    canvas.toBlob((blob) => {
      const a = el('a', { href: URL.createObjectURL(blob), download: `australian-debt-clock-${new Date().toISOString().slice(0, 10)}.png` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      msg.textContent = 'Image downloaded.';
    }, 'image/png');
  });
  share.addEventListener('click', async () => {
    const data = { title: 'Australian Debt Clock', text: 'Live estimate of Australian government debt, based on official figures.', url: location.href };
    try {
      if (navigator.share) {
        await navigator.share(data);
        msg.textContent = '';
      } else {
        await navigator.clipboard.writeText(location.href);
        msg.textContent = 'Link copied to the clipboard.';
      }
    } catch (e) {
      if (e?.name !== 'AbortError') msg.textContent = `Copy this link: ${location.href}`;
    }
  });
}
