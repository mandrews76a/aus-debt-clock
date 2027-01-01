// Prints the review lists for "What moves with house prices?" as Markdown.
// Usage: node tests/tools/house-links-review.mjs > tasks/house-links-review.md
import fs from 'node:fs';
import * as H from '../../js/house-links.js';
import { STRENGTHS, addQuarters } from '../../js/link.js';
import { quarterLabel } from '../../js/housing.js';
const joined = (f) => `${f.text}. ${f.detail}`.trim();

const load = (n) => JSON.parse(fs.readFileSync(`data/${n}.json`, 'utf8'));
const data = { housing: load('housing'), links: load('house-links'), money: load('money-prices') };
const ex = load('explainers').items;
const out = [];
const p = (s = '') => out.push(s);
const lastQ = (s) => addQuarters(s.first, s.values.length - 1);

p('# What moves with house prices? Stage 1 review');
p();
p(`Generated from the data and code on the branch (data downloaded ${data.links.generatedAt}).`);
p();
p('## Australia: every measure, delay and period');
p();
p('Each cell: correlation, label, quarters it rests on | the same without 2020 to 2023. "–" for "without" means the period has no quarters from 2020 to 2023.');
for (const [measure, rate] of [['rates', 'cash'], ['rates', 'homeLoan'], ['inflation', 'cash'], ['money', 'cash']]) {
  for (const basis of measure === 'inflation' ? ['nominal'] : ['nominal', 'real']) {
    p();
    p(`### ${measure === 'rates' ? (rate === 'cash' ? 'Cash rate' : 'Advertised home loan rate') : H.MEASURES[measure].label}, house prices ${basis === 'real' ? 'after' : 'before'} inflation`);
    p();
    p(`| Period | ${H.DELAYS.map(H.delayShort).join(' | ')} |`);
    p(`|---|${H.DELAYS.map(() => '---').join('|')}|`);
    for (const period of H.PERIOD_ORDER) {
      const cells = H.DELAYS.map((delay) => {
        const o = { measure, rate, basis, period, delay };
        const a = H.analyse(data, 'AU', o);
        const pc = H.pandemicCheck(data, 'AU', o);
        const lab = a.enough ? a.label : 'too little';
        return `${H.fmtR(a.r)} ${lab}, ${a.n}q \\| ${pc ? `${H.fmtR(pc.without.r)}, ${pc.without.n}q` : '–'}`;
      });
      p(`| ${H.PERIODS[period].label} | ${cells.join(' | ')} |`);
    }
    const o = { measure, rate, basis, period: 'since2000', delay: 12 };
    p();
    p(`Default finding: "${H.finding(data, H.analyse(data, 'AU', o), o).text}"`);
    const pc = H.pandemicCheck(data, 'AU', o);
    if (pc) p(`Without 2020 to 2023 (since 2000, 12 months): "${pc.sentence}"`);
  }
}

p();
p('## Rate periods table (Australia, house prices before inflation)');
p();
p(`Rule: ${H.RATE_PERIOD_RULE}`);
p();
p('| Period | Cash rate | Moves | House prices during | Following 12 months |');
p('|---|---|---|---|---|');
const idx = H.toMap(data.housing.countries.AU.nominal);
const f1 = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
for (const r of H.ratePeriodRows(data.links.australia.decisions, idx, '2026-12-25')) {
  p(`| ${r.dir === 'up' ? 'Rising' : 'Falling'}: ${r.start} to ${r.end}${r.underWay ? ' (still under way)' : ''} | ${H.pointsText(r.change)}, ${r.from}% to ${r.to}% | ${r.moves} | ${f1(r.during)}${r.soFar ? ` so far (to ${quarterLabel(r.duringTo)})` : ''} | ${r.following == null ? r.followingNote : f1(r.following)} |`);
}

p();
p('## Country comparison (G7, interest rates, since 2000, 12 months, before inflation)');
p();
const cmp = H.compareRows(data, ['G7'], { measure: 'rates' });
p(`End quarter for everyone: ${quarterLabel(cmp.end)}. Finding: "${joined(H.compareFinding(cmp.rows, 'rates', 12))}"`);
p();
p('| Country | Correlation | Link | Direction | Quarters |');
p('|---|---|---|---|---|');
for (const r of cmp.rows) p(`| ${r.name} | ${r.available ? H.fmtR(r.res.r) : ''} | ${r.available ? (r.res.enough ? r.res.label : 'Too little data') : r.reason} | ${r.available ? H.directionShort(r.res, 'rates', { code: r.code }) : ''} | ${r.available ? r.res.n : ''} |`);

p();
p('## Every explainer');
p();
const keys = ['hl-growth', 'hl-cash', 'hl-policy', 'hl-homeloan', 'mp-inflation', 'au-broad', ...H.MEASURE_ORDER.flatMap(H.QUESTION_KEYS), 'hl-delay', 'hl-changes', 'mp-correlation', 'hl-research'];
for (const k of keys) {
  const e = ex[k];
  p(`**${e.title}** (\`${k}\`${k.startsWith('hl-') ? ', new' : ', reused'}). One sentence: ${e.short}`);
  if (e.body) for (const b of e.body) p(`- ${b}`);
  else for (const s of ['what', 'contains', 'goodFor', 'notTell', 'risesFalls']) p(`- ${s}: ${e[s]}`);
  if (e.official) p(`- Official definition: "${e.official.text}" (${e.official.source})`);
  else if (!e.body) p('- Official definition: Not available');
  if (e.link) p(`- Source: ${e.link.text}`);
  p();
}
p('Money supply for other countries uses the existing explainers: us-m2, ea-m3, gb-m4ex, jp-m3, ca-m2pp.');

p();
p('## Every generated sentence');
p();
p('### Finding (one per strength and direction; shown here at a 12-month delay for Australia)');
for (const measure of H.MEASURE_ORDER) for (const rate of measure === 'rates' ? ['cash', 'homeLoan', 'policy'] : ['cash']) {
  p();
  p(`${measure}${measure === 'rates' ? ` (${rate})` : ''}:`);
  for (const s of STRENGTHS) for (const direction of s.key === 'none' ? [null] : ['same', 'opposite']) for (const period of ['since2000', 'pre2020']) {
    const res = { available: true, code: rate === 'policy' ? 'US' : 'AU', measure, n: 100, enough: true, flat: false, strength: s.key, direction, delay: 12, period, first: period === 'pre2020' ? '1991-Q4' : '2000-Q1', last: period === 'pre2020' ? '2019-Q4' : '2026-Q3', r: 0.5 };
    p(`- ${H.finding(data, res, { rate }).text}`);
  }
}
p();
p('### Delay wording (used in the finding)');
for (const d of H.DELAYS) p(`- ${d} months: "…${H.delayBefore(d)} the cash rate rose" / "…in step with changes in the cash rate${H.delayAfterNoun(d)}". Stated beside the result: "${H.delayStatement(d)}"`);
p();
p('### Other states');
const AU = (o) => ({ available: true, code: 'AU', measure: 'rates', delay: 12, period: 'since2000', ...o });
p(`- Too little data: "${H.finding(data, AU({ n: 27, enough: false }), {}).text}"`);
p(`- Flat: "${H.finding(data, AU({ n: 80, enough: true, flat: true }), {}).text}"`);
p(`- No data: "${H.finding(data, H.analyse(data, 'NZ', { measure: 'money' }), {}).text}"`);
p(`- Result line: "${H.resultLine(H.analyse(data, 'AU', {}))}"`);
p(`- Notice when a country has no figures: "${H.resolveCountry(data, 'money', 'NZ').notice}"`);
p(`- Inflation basis: "${H.INFLATION_BASIS_REASON}"`);
for (const m of H.MEASURE_ORDER) p(`- Note under the ${m} chart: "${H.measureNote(m, { breaks: m === 'rates' ? ['x'] : [] })}"`);
p('- Pandemic sentences: the same five forms as the money and prices tool (shared code in js/link.js).');
p('- Comparison finding forms:');
const fake = (dirs) => dirs.map((d) => (d === 'little' ? { available: true, res: { enough: false } } : { available: true, res: { enough: true, flat: false, direction: d } }));
for (const dirs of [['opposite', 'opposite', null, 'little'], ['same', 'opposite'], [null, null], ['little']]) p(`  - "${joined(H.compareFinding(fake(dirs), 'rates', 12))}"`);
p(`  - "${joined(H.compareFinding([], 'money', 12))}"`);

p();
p('## Sources, series, date ranges and missing countries');
p();
const A = data.links.australia;
p('| Measure | Source | Series | Range | Missing |');
p('|---|---|---|---|---|');
p(`| House prices | BIS selected residential property prices | Q:XX:N:628 and Q:XX:R:628 | Australia ${data.housing.countries.AU.nominal.first} to ${lastQ(data.housing.countries.AU.nominal)}; 58 economies | Argentina, Saudi Arabia (no BIS series) |`);
p(`| Cash rate | RBA Table F1.1 | ${A.cash.series} | ${A.cash.first} to ${lastQ(A.cash)} | — |`);
p(`| Cash rate today | RBA Table A2 | ARBAMPCNCRT | ${A.decisions.length} decisions since ${A.decisions[0].date}; today ${A.today.rate}% since ${A.today.since} (table updated ${A.today.published}) | — |`);
p(`| Advertised home loan rate | RBA Table F5 | ${A.homeLoan.series} | ${A.homeLoan.first} to ${lastQ(A.homeLoan)} (published from 1959; stored from 1970) | — |`);
p(`| Inflation, Australia | ABS CPI via RBA Table G1 | GCPIAG | ${A.cpi.first} to ${lastQ(A.cpi)} | — |`);
const rr = Object.entries(data.links.rates);
p(`| Central bank rates | BIS central bank policy rates | WS_CBPOL D.XX | ${rr.length} economies; latest ${rr.map(([, s]) => lastQ(s)).sort().at(-1)} | ${Object.entries(data.links.missing.rates).map(([c, r]) => `${c}: ${r}`).join(' ')} |`);
const ii = Object.entries(data.links.inflation);
p(`| Inflation, others | BIS consumer prices | WS_LONG_CPI M.XX.628 | ${ii.length} economies | none |`);
p(`| Money supply | data/money-prices.json | as on Money & prices | ${Object.entries(data.money.countries).map(([c, x]) => `${c} ${x.quarters[0]}`).join(', ')} | China, New Zealand (reasons on the site); every other economy: no source on this site. Euro members use euro area M3 from joining |`);
p();
p('Central bank rate series ending early or with breaks:');
for (const [c, s] of rr) if (s.ended || s.breaks.length) p(`- ${c}: ${s.first} to ${lastQ(s)}${s.breaks.length ? `; breaks ${s.breaks.join(', ')}` : ''}${s.ended ? `; ${s.ended}` : ''}`);
process.stdout.write(out.join('\n') + '\n');
