// Writes tasks/links-review.md: every result on "What moves together?", for checking by hand.
// Usage: node tests/tools/links-review.mjs
import fs from 'node:fs';
import * as L from '../../js/links.js';
const joined = (f) => `${f.text}. ${f.detail}`.trim();
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
const data = { economy: read('economy'), housing: read('housing'), links: read('house-links'), money: read('money-prices'), history: read('history'), payments: read('federal-payments'), coverage: read('imf-coverage') };
const reasons = read('link-reasons');
const out = ['# What moves together? Results to review', '', `Written by tests/tools/links-review.mjs from the data in this branch (economy data downloaded ${data.economy.generatedAt}).`, 'Rows are the first measure, columns the second. "n/a": linked by arithmetic, not compared. "(n)": too little data, with the number of quarters or years.', ''];
const cell = (c) => (!c ? '·' : c.blocked ? 'n/a' : !c.enough ? `(${c.n})` : c.flat ? 'flat' : c.strength === 'none' ? L.fmtR(c.r) : `**${L.fmtR(c.r)}**`);
const grid = (code, period, delay) => {
  const g = L.grid(data, code, { period, delay });
  out.push(joined(L.gridText(g)), '', `| First, then | ${g.keys.map((k) => L.MEASURES[k].label).join(' | ')} |`, `|---|${g.keys.map(() => '---').join('|')}|`, ...g.cells.map((r, i) => `| ${L.MEASURES[g.keys[i]].label} | ${r.map(cell).join(' | ')} |`), '');
};
out.push('## Part 1. Australia: every pair', '');
for (const [p, { label }] of Object.entries(L.PERIODS)) for (const d of L.DELAYS_YEARLY) { out.push(`### ${label}, ${d ? `${L.delayShort(d, true)} later` : 'same time'}`, ''); grid('AU', p, d); }
out.push('## Part 2. Australia: what the page says for each pair', '', 'Since 2000, second measure a year later (the page\'s starting choices).', '');
for (const a of L.ORDER) for (const b of L.ORDER) {
  if (a === b || L.blocked(a, b)) continue;
  const { state } = L.settle(data, { ...L.DEFAULTS, a, b });
  const res = L.analyse(data, 'AU', a, b, state);
  const r = L.reasonsFor(reasons, a, b);
  const why = (e) => (!e ? 'no official source found' : e.explainer ? `explainer "${e.explainer}"` : `${e.text} [${reasons.sources[e.source].name}]`);
  out.push(`### ${L.wordsFor(a).label}, then ${L.wordsFor(b).label.toLowerCase()}`, '', `${L.finding(data, res).text} ${L.resultLine(res)}`, '',
    `- Which first: ${L.whichFirst(data, 'AU', a, b, state).text}`, `- Earlier and later: ${L.halves(data, 'AU', a, b, state).text}`, `- Pandemic: ${L.pandemic(data, 'AU', a, b, state)?.text ?? 'not in this period'}`,
    `- Allowing for: ${L.allowing(data, 'AU', a, b, state.control, state).text}`, `- Reason: ${why(r.forward)}`, `- Reverse: ${why(r.reverse)}`, `- May move both: ${r.both.map((z) => L.MEASURES[z.key].label.toLowerCase()).join(', ') || 'none found'}`, '');
}
out.push('## Part 3. Other countries', '', 'Since 2000, second measure a year later. Each country\'s own page view.', '');
for (const [c, x] of Object.entries(data.housing.countries).sort((p, q) => p[1].name.localeCompare(q[1].name))) if (c !== 'AU') { out.push(`### ${c === 'XM' ? 'Euro area' : x.name}`, ''); grid(c, 'since2000', 12); }
fs.writeFileSync(new URL('../../tasks/links-review.md', import.meta.url), `${out.join('\n').trimEnd()}\n`);
console.log(`Wrote tasks/links-review.md (${out.length} lines)`);
