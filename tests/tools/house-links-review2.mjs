// Prints the stage 2 review lists for "What moves with house prices?" as Markdown.
// Usage: node tests/tools/house-links-review2.mjs > tasks/house-links-review-stage2.md
import fs from 'node:fs';
import * as H from '../../js/house-links.js';
import { STRENGTHS } from '../../js/link.js';
const joined = (f) => `${f.text}. ${f.detail}`.trim();

const load = (n) => JSON.parse(fs.readFileSync(`data/${n}.json`, 'utf8'));
const data = { housing: load('housing'), links: load('house-links'), money: load('money-prices'), history: load('history'), payments: load('federal-payments') };
const ex = load('explainers').items;
const out = [];
const p = (s = '') => out.push(s);
const lab = (k, kind) => H.pointLabel(k, { yearly: true, yearKind: kind });

p('# What moves with house prices? Stage 2 review');
p();
p(`Generated from the data and code on the branch (data downloaded ${data.links.generatedAt}).`);
p();
p('## Australia: government debt and spending, every delay and period');
p();
p('Federal only, financial years; house price growth to the June quarter. Each cell: correlation, label, years it rests on | the same without 2020 to 2023 (any financial year touching 2020 to 2023 is left out). "–" means the period has no such years.');
for (const measure of ['debt', 'spending']) for (const basis of ['nominal', 'real']) {
  p();
  p(`### ${measure === 'debt' ? 'Federal gross debt' : 'Federal payments'}, house prices ${basis === 'real' ? 'after' : 'before'} inflation`);
  p();
  p(`| Period | ${H.DELAYS_YEARLY.map((d) => H.delayShort(d, true)).join(' | ')} |`);
  p(`|---|${H.DELAYS_YEARLY.map(() => '---').join('|')}|`);
  for (const period of H.PERIOD_ORDER) {
    const cells = H.DELAYS_YEARLY.map((delay) => {
      const o = { measure, basis, period, delay };
      const a = H.analyse(data, 'AU', o);
      const pc = H.pandemicCheck(data, 'AU', o);
      return `${H.fmtR(a.r)} ${a.enough ? a.label : 'too little'}, ${a.n}y \\| ${pc ? `${H.fmtR(pc.without.r)}, ${pc.without.n}y` : '–'}`;
    });
    p(`| ${H.PERIODS[period].label} | ${cells.join(' | ')} |`);
  }
  const o = { measure, basis, period: 'since2000', delay: 12 };
  const a = H.analyse(data, 'AU', o);
  p();
  p(`Default finding: "${H.finding(data, a, o).text}"`);
  p(`Result line: "${H.resultLine(a)}"`);
  const pc = H.pandemicCheck(data, 'AU', o);
  if (pc) p(`Without 2020 to 2023: "${pc.sentence}"`);
}

p();
p('## All five at a glance');
for (const [code, period] of [['AU', 'since2000'], ['AU', 'all'], ['AU', 'since2010'], ['US', 'since2000'], ['NZ', 'since2000']]) {
  const g = H.glance(data, code, { period });
  p();
  p(`### ${code === 'AU' ? 'Australia' : code === 'US' ? 'United States' : 'New Zealand'}, ${H.PERIODS[period].label.toLowerCase()}`);
  p();
  p(`Intro: "${H.glanceIntro(data, g)}"`);
  p();
  p(`Note shown: "${H.GLANCE_CHANCE}"`);
  p();
  p('| Measure | Shown | Correlation | Years |');
  p('|---|---|---|---|');
  for (const r of g.rows) p(`| ${H.MEASURES[r.measure].label}${r.coverage ? ` (${r.coverage === 'federal' ? 'federal only' : 'all levels'})` : ''} | ${H.glanceText(r, g, code)} | ${r.available ? H.fmtR(r.r) : ''} | ${r.available ? r.n : ''} |`);
}

p();
p('## Country comparison (G7, since 2000, 1 year, before inflation; all levels of government, IMF)');
for (const measure of ['debt', 'spending']) {
  const c = H.compareRows(data, ['G7'], { measure });
  p();
  p(`### ${H.MEASURES[measure].label}: ends in ${c.end.slice(0, 4)}`);
  p();
  p(`Finding: "${joined(H.compareFinding(c.rows, measure, 12))}"`);
  p();
  p('| Country | Correlation | Link | Direction | Years |');
  p('|---|---|---|---|---|');
  for (const r of c.rows) p(`| ${r.name} | ${r.available ? H.fmtR(r.res.r) : ''} | ${r.available ? (r.res.enough ? r.res.label : 'Too little data') : r.reason} | ${r.available ? H.directionShort(r.res, measure, { code: r.code, coverage: 'all' }) : ''} | ${r.available ? r.res.n : ''} |`);
}
p();
p(`Coverage note shown with the comparison: "${H.COVERAGE_NOTE} ${H.SHARE_OF_GDP}"`);

p();
p('## Links from other pages');
p();
p('| Page | Beside | Opens | Note shown under the link |');
p('|---|---|---|---|');
for (const [file, id, where] of [['money.html', 'money-house-link', 'Money supply in Australia'], ['money.html', 'prices-house-link', 'Does more money mean higher prices? (inflation)'], ['debt.html', 'history-house-link', 'How has federal debt changed over time?'], ['debt.html', 'spending-house-link', 'How does interest compare with spending?'], ['world.html', 'world-house-link', 'Compare Australia with other countries (debt)']]) {
  const m = fs.readFileSync(file, 'utf8').match(new RegExp(`id="${id}" href="([^"]+)">Compare with house prices</a> <span class="small-note">([^<]+)</span>`));
  p(`| ${file} | ${where} | ${m[1]}${id === 'world-house-link' ? ' plus the countries chosen on the World page (for example &lx=US,GB; the G7 carries over, other IMF groups do not)' : ''} | ${m[2]} |`);
}

p();
p('## New explainers');
p();
for (const k of ['hl-spending', 'hl-govdebt', 'gross-debt', ...['debt', 'spending'].flatMap(H.QUESTION_KEYS)]) {
  const e = ex[k];
  p(`**${e.title}** (\`${k}\`${k === 'gross-debt' ? ', reused' : ', new'}). One sentence: ${e.short}`);
  if (e.body) for (const b of e.body) p(`- ${b}`);
  else for (const s of ['what', 'contains', 'goodFor', 'notTell', 'risesFalls']) if (e[s]) p(`- ${s}: ${e[s]}`);
  if (e.official) p(`- Official definition: "${e.official.text}" (${e.official.source})`);
  else if (!e.body) p('- Official definition: Not available');
  p();
}

p('## Generated sentences for the yearly measures');
for (const [measure, code] of [['debt', 'AU'], ['debt', 'US'], ['spending', 'AU'], ['spending', 'US']]) {
  p();
  p(`${measure}, ${code === 'AU' ? 'Australia (federal only)' : 'other countries (all levels)'}:`);
  const yk = code === 'AU' ? 'fy' : 'cal';
  for (const s of STRENGTHS) for (const direction of s.key === 'none' ? [null] : ['same', 'opposite']) for (const period of ['since2000', 'pre2020']) {
    const res = { available: true, code, measure, n: 30, enough: true, flat: false, strength: s.key, direction, delay: 12, period, yearly: true, unit: 'years', min: 25, yearKind: yk, coverage: code === 'AU' ? 'federal' : 'all', first: period === 'pre2020' ? (yk === 'fy' ? '1972-Q2' : '1970-Q4') : (yk === 'fy' ? '2000-Q2' : '2000-Q4'), last: period === 'pre2020' ? (yk === 'fy' ? '2019-Q2' : '2019-Q4') : (yk === 'fy' ? '2026-Q2' : '2025-Q4'), r: 0.5 };
    p(`- ${H.finding(data, res, {}).text}`);
  }
}
p();
p('Delay wording (yearly):');
for (const d of H.DELAYS_YEARLY) p(`- ${H.delayShort(d, true)}: "…${H.delayBefore(d, true)} federal debt rose as a share of the economy" / "…${H.delayAfterNoun(d, true).trim()}". Stated beside the result: "${H.delayStatement(d, true)}"`);
p();
p('Other sentences:');
const AU = (o) => ({ available: true, code: 'AU', measure: 'debt', delay: 12, period: 'since2000', yearly: true, unit: 'years', min: 25, yearKind: 'fy', coverage: 'federal', ...o });
p(`- Too little data: "${H.finding(data, AU({ n: 16, enough: false }), {}).text}"`);
p(`- Result line, too little: "${H.resultLine(AU({ n: 16, enough: false }))}"`);
p(`- No figures: "${H.finding(data, H.analyse(data, 'SG', { measure: 'debt' }), {}).text}"`);
p(`- Euro area: "${H.finding(data, H.analyse(data, 'XM', { measure: 'spending' }), {}).text}"`);
p(`- Delay changed on switching measure: "${H.delayFor('debt', 18).notice}"`);
p(`- Note under the Australian debt chart: "${H.measureNote('debt', H.measureSeries(data, 'AU', 'debt'))}"`);
p(`- Note under the Australian spending chart: "${H.measureNote('spending', H.measureSeries(data, 'AU', 'spending'))}"`);
p(`- Note under another country's debt chart: "${H.measureNote('debt', H.measureSeries(data, 'US', 'debt'))}"`);
p(`- Comparison finding: "${joined(H.compareFinding(H.compareRows(data, ['G7'], { measure: 'spending', period: 'since2010' }).rows, 'spending', 12))}"`);

p();
p('## Sources, series, date ranges and missing countries');
p();
const lastYear = (s) => s.first + s.values.length - 1;
const hist = data.history.rows.filter((r) => !r.estimate);
const pay = data.payments.rows.filter((r) => !r.estimate);
p('| Measure | Source | Series | Range used | Missing |');
p('|---|---|---|---|---|');
p(`| Federal debt (Australia view) | ${data.history.source} | Gross debt, % of GDP, 30 June (data/history.json) | ${hist[0].year} to ${hist.at(-1).year} actual; estimates from ${data.history.estimatesFrom} shown dashed, never used | — |`);
p(`| Federal spending (Australia view) | ${data.payments.source} | Payments, % of GDP (data/federal-payments.json) | ${pay[0].year} to ${pay.at(-1).year} actual; estimates from ${data.payments.estimatesFrom} shown dashed, never used | — |`);
for (const [k, ind] of [['debt', 'd'], ['spending', 'exp']]) {
  const ss = Object.values(data.links[k]);
  p(`| Government ${k === 'debt' ? 'debt' : 'spending'} (comparison) | IMF Public Finances in Modern History (Dec 2025), DataMapper | ${ind}, % of GDP | ${Object.keys(data.links[k]).length} economies, stored from 1960; latest ${Math.max(...ss.map(lastYear))}; Australia ${data.links[k].AU.first} to ${lastYear(data.links[k].AU)} | ${Object.keys(data.links.missing[k]).join(', ')} |`);
}
p();
p('Interest rates, inflation, money supply and house prices: unchanged from stage 1 (see tasks/house-links-review.md).');
process.stdout.write(out.join('\n') + '\n');
