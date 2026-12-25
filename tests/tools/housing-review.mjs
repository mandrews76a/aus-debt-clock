// Prints the housing review lists: findings per start year, growth tables for Australia, the G7 and
// New Zealand, every generated sentence form, and every explainer. Usage: node tests/tools/housing-review.mjs
import fs from 'node:fs';
import { STARTS, LINES, startQuarter, compareRows, PERIODS, quarterLabel } from '../../js/housing.js';
import { housingFinding, housingCompareFinding } from '../../js/findings.js';
import { signed, perYearText as pctY } from '../../js/housing-ui.js';

const housing = JSON.parse(fs.readFileSync('data/housing.json'));
const ex = JSON.parse(fs.readFileSync('data/explainers.json'));
const au = housing.australia;
const out = [];
out.push('## Main finding for each start year', '', '| Start | Finding |', '|---|---|');
for (const s of STARTS) out.push(`| ${s.label} | ${housingFinding(au, startQuarter(au, s.key), LINES).text}. |`);
for (const m of ['real', 'nominal']) {
  const res0 = compareRows(housing, ['G7', 'NZ'], m, 1);
  out.push('', `## ${m === 'real' ? 'After inflation' : 'Before inflation'}: Australia, the G7 members and New Zealand (all end in the ${quarterLabel(res0.end)})`, '', `| Country | ${PERIODS.map((y) => `${y} yr total (per year)`).join(' | ')} |`, `|---|${PERIODS.map(() => '---').join('|')}|`);
  const by = Object.fromEntries(PERIODS.map((y) => [y, compareRows(housing, ['G7', 'NZ'], m, y)]));
  for (const r of by[1].rows) out.push(`| ${r.name} | ${PERIODS.map((y) => { const x = by[y].rows.find((z) => z.code === r.code); return `${signed(x.total)} (${pctY(x.perYear)})`; }).join(' | ')} |`);
}
out.push('', '## Comparison findings (real data)', '');
for (const sel of [['G7'], ['G20'], ['EU'], ['US'], ['GB'], ['NZ'], []]) for (const m of ['real', 'nominal']) for (const y of PERIODS) {
  const f = housingCompareFinding(housing, compareRows(housing, sel, m, y), m, y);
  if (y === 10 || (sel[0] === 'NZ' && m === 'real')) out.push(`- ${sel.join(',') || 'Australia alone'}, ${m}, ${y} yr: ${f.text}.`);
}
out.push('', '## Explainers', '');
for (const k of Object.keys(ex.items).filter((k) => k.startsWith('hp-'))) {
  const it = ex.items[k];
  out.push(`### ${it.title} (${k})`, `Short: ${it.short}`);
  if (it.body) out.push(...it.body.map((p) => `- ${p}`), it.link ? `- Link: ${it.link.text} (${it.link.url})` : '');
  else {
    for (const h of ['what', 'contains', 'goodFor', 'notTell', 'risesFalls']) out.push(`- ${ex.headings[h]}: ${it[h]}`);
    out.push(`- ${ex.headings.official}: ${it.official ? `"${it.official.text}" (${it.official.source})` : 'Not available (to check)'}`);
  }
  out.push('');
}
console.log(out.join('\n'));
