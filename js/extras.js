// Personal share (Home), debt history and interest vs spending (Debt), explainer facts
// (Explained) and image/share (Home). Each page calls only the parts it shows.
import { aud, audWords, audShort, pct, dateLabel } from './format.js';
import { personalShare } from './personal.js';
import { renderLineChart, onResize } from './linechart.js';
import { drawSnapshot, snapshotFacts } from './snapshot.js';
import { valueAt } from './compare.js';
import { spendingRows } from './budget.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};

// ---------- What does this mean for me? ----------
export function setupPersonal(federal, states, pop, rules, budget) {
  const receipts = budget?.receipts;
  const form = $('me-form');
  const out = $('me-result');
  if (!federal || !states || !pop || !rules || !receipts) {
    out.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    form.hidden = true;
    return;
  }
  const sel = $('me-state');
  for (const s of states.states) sel.append(el('option', { value: s.code, textContent: s.name }));
  const F = federal.figures;
  const allTax = receipts.items.find((x) => x.key === 'personal').estimate;
  const link = (x, text) => el('a', { href: x.sourceUrl, textContent: text });
  $('me-assumptions').replaceChildren(
    ...[
      ['Illustration only: you will not receive a bill, and government debt is not repaid by individuals directly.'],
      [`Your federal share is your estimated income tax and Medicare levy for ${rules.year}, divided by all the personal income tax the federal government expects to collect that year (${audWords(allTax * 1e6)}, `, link(budget, 'MYEFO'), ').'],
      [`Income tax is ${Math.round((allTax / receipts.total.estimate) * 100)}% of the money the federal government expects to receive in ${rules.year}. The rest comes from company tax, GST, fuel tax and other sources. People help pay many of those too, so this is only part of the picture.`],
      [`Your tax is for a single resident under pension age with no dependants. It uses ${rules.year} rates, the low income tax offset and the Medicare levy (`, link(rules, 'Budget tax calculator'), '). Other offsets are not counted.'],
      ['The Medicare levy is counted for you and in the national total. The clearest official statement that the total includes it is from ', link(rules.levyInTotal, 'the 2005-06 Budget'), '.'],
      [`Your state or territory share is its net debt divided by everyone who lives there (${dateLabel(pop.stateSources.population.asAt)}), because states and territories do not charge income tax. It is the same at every income. It is worked out differently from the federal share, so the two are not added together.`],
      [`Interest: the federal government's estimated interest payments on its securities in ${F.interestAgs.period} (${audWords(F.interestAgs.value)}). State interest is not included.`],
      [`Debt: federal net debt (${audWords(F.netDebtForecast.value)}) and your state or territory's net debt, both forecast for ${dateLabel(F.netDebtForecast.asAt)}.`],
      ['Everything is calculated in your browser. Nothing you enter is stored or sent anywhere.'],
    ].map((t) => el('li', {}, ...t)),
  );
  const calc = (e) => {
    e?.preventDefault();
    const income = Number(String($('me-income').value).replace(/[^0-9.]/g, ''));
    const r = personalShare(income, sel.value, { federal, states, pop, rules, receipts });
    if (r.error) {
      out.replaceChildren(el('p', { className: 'error-msg', textContent: r.error }));
      return;
    }
    const row = (label, value) => el('div', { className: 'me-row' }, el('span', { textContent: label }), el('strong', { className: 'big', textContent: value != null ? aud(value) : 'Data unavailable' }));
    const none = Math.round(r.tax) === 0;
    out.replaceChildren(
      row(`Estimated income tax and Medicare levy, ${rules.year}`, r.tax),
      ...(none
        ? [el('p', { className: 'me-zero', textContent: `No income tax is due on this income in ${rules.year}, so this method gives you no share of federal debt or interest. You still help fund the government in other ways, such as GST on things you buy.` })]
        : [row(`Share of federal interest in ${F.interestAgs.period}`, r.interest), row('Share of federal net debt', r.federalNetDebt)]),
      row(`${r.stateName} net debt per person`, r.stateNetDebt),
    );
  };
  form.addEventListener('submit', calc);
}

// ---------- Debt history ----------
export function setupHistory(history) {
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
        { name: 'Gross debt', color: 'var(--debt)', width: 3, points: pts('grossPctGdp') },
        { name: 'Net debt', color: 'var(--debt-2)', points: pts('netPctGdp') },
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

/** Home: gross debt only, under the clock. The full chart, with a table, is on the Debt page. */
export function setupHomeHistory(history) {
  const box = $('home-history');
  const rows = history?.rows?.filter((r) => r.grossPctGdp != null) ?? [];
  const last = rows.at(-1);
  const actual = rows.findLast((r) => !r.estimate);
  if (!last || !actual) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  const endYear = (fy) => Number(fy.slice(0, 4)) + 1;
  const points = rows.map((r) => ({ x: endYear(r.year), label: r.year, value: r.grossPctGdp, projected: r.estimate }));
  const words = `It was ${pct(actual.grossPctGdp)} in ${actual.year}${last.estimate ? ` and is forecast to be ${pct(last.grossPctGdp)} in ${last.year}` : ''}.`;
  $('home-history-note').replaceChildren(
    `${words} At 30 June each year.${last.estimate ? ' Dashed: official forecasts.' : ''} Source: `,
    el('a', { href: history.sourceUrl, textContent: history.source.split(',')[0] }), '. ',
    el('a', { href: 'debt.html#history', textContent: 'Full chart and table' }), '.');
  const draw = () => renderLineChart(box, {
    series: [{ name: 'Gross debt', endLabel: pct(last.grossPctGdp), color: 'var(--debt)', width: 2.5, points }],
    formatY: (v) => `${v}%`, formatValue: (v) => pct(v),
    projectionFrom: last.estimate ? endYear(history.estimatesFrom) : undefined, projectedNote: 'official estimate',
    height: 180, keyboard: true,
    ariaLabel: `Line chart: federal gross debt as a share of the economy, ${rows[0].year} to ${last.year}. ${words} The figures are in a table on the Debt page.`,
  });
  draw();
  onResize(draw);
}

// ---------- Interest vs spending ----------
export function setupSpending(spending, federal) {
  const box = $('spending-bars');
  if (!spending) {
    box.replaceChildren(el('p', { className: 'unavailable', textContent: 'Data unavailable.' }));
    return;
  }
  $('spending-heading').textContent = `Interest compared with major federal spending areas, ${spending.year} (estimates)`;
  const items = spendingRows(spending);
  const max = Math.max(...items.map((i) => i.value));
  box.replaceChildren(
    ...items.map((i) => {
      const row = el('div', { className: `bar${i.isInterest ? ' debt' : ''}` });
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
    `Public debt interest is ${pct((interest.value / spending.totalExpenses) * 100)} of total federal expenses (${audWords(spending.totalExpenses)}). "Everything else" is calculated by this site: the official total minus the areas shown. ${spending.definition} Source: `,
    el('a', { href: spending.sourceUrl, textContent: spending.source }),
    '.',
  );
}

// ---------- Explainers (figures come from the data files) ----------
export function setupExplainers(federal, imf, fx) {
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
export function setupShare(federal, current) {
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
      const a = el('a', { href: URL.createObjectURL(blob), download: `the-public-purse-${new Date().toISOString().slice(0, 10)}.png` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      msg.textContent = 'Image downloaded.';
    }, 'image/png');
  });
  share.addEventListener('click', async () => {
    const data = { title: 'The Public Purse', text: 'Live estimate of Australian government debt, based on official figures.', url: location.href };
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
