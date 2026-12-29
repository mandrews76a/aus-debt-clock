// What changed when IMF figures got coverage breaks and reporting years: old code against new.
// Usage: node tests/tools/imf-coverage-review.mjs <worktree-of-main> > tasks/imf-coverage-review.md
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as New from '../../js/house-links.js';

const dir = process.argv[2];
const Old = await import(pathToFileURL(path.join(dir, 'js/house-links.js')));
const load = (root, n) => JSON.parse(fs.readFileSync(path.join(root, 'data', `${n}.json`), 'utf8'));
const files = (root) => ({ housing: load(root, 'housing'), links: load(root, 'house-links'), money: load(root, 'money-prices'), history: load(root, 'history'), payments: load(root, 'federal-payments') });
const A = files(dir);
const B = { ...files('.'), coverage: load('.', 'imf-coverage') };
const p = (s = '') => console.log(s);
const codes = Object.keys(B.links.debt).sort();
const show = (H, r) => (!r.n ? 'Data unavailable' : !r.enough ? `Too little data (${r.n} years)` : r.flat ? `Flat (${r.n} years)` : `${H.fmtR(r.r)} ${r.label.toLowerCase()} (${r.n} years)`);
const why = (code, m) => [m.breaks.length ? `no change across ${New.pointLabel(m.breaks[0], m)}` : '', m.endQ !== 4 ? `years run ${m.months}` : ''].filter(Boolean).join('; ');

const all = [];
let total = 0;
for (const measure of ['debt', 'spending']) for (const code of codes) for (const period of New.PERIOD_ORDER) for (const delay of New.DELAYS_YEARLY) {
  const o = { measure, period, delay, source: 'imf' };
  const [a, b] = [Old.analyse(A, code, o), New.analyse(B, code, o)];
  total++;
  if (a.r === b.r && a.n === b.n) continue;
  const kind = a.enough !== b.enough ? (b.enough ? 'gains a label' : 'too little data now') : !a.enough ? 'still too little data' : a.strength !== b.strength || a.direction !== b.direction ? 'label changes' : 'number only';
  all.push({ measure, code, period, delay, a: show(Old, a), b: show(New, b), kind, why: why(code, New.measureSeries(B, code, measure, { source: 'imf' })) });
}
const name = (c) => B.housing.countries[c].name;
const table = (rows) => {
  p('| Country | Period | Delay | Before | After | What changes | Why |');
  p('|---|---|---|---|---|---|---|');
  for (const r of rows) p(`| ${name(r.code)} | ${New.PERIODS[r.period].label} | ${New.delayShort(r.delay, true)} | ${r.a} | ${r.b} | ${r.kind} | ${r.why} |`);
  p();
};
const count = (f) => all.filter(f).length;
p('# IMF debt and spending: results that change');
p();
p('Compares the results on `main` with this branch. House prices before inflation. Australia is shown with its IMF figures, as in the country comparison; its own federal-only view does not use the IMF and does not change.');
p();
p(`${all.length} of ${total} results change: ${count((r) => r.kind === 'too little data now')} now have too little data, ${count((r) => r.kind === 'gains a label')} gain a label, ${count((r) => r.kind === 'label changes')} change label or direction, ${count((r) => r.kind === 'number only')} change only in the number, ${count((r) => r.kind === 'still too little data')} had too little data and still do.`);
p();
for (const measure of ['debt', 'spending']) {
  p(`## ${New.MEASURES[measure].label}: what visitors see first (since 2000, 1 year)`);
  p();
  table(all.filter((r) => r.measure === measure && r.period === 'since2000' && r.delay === 12));
}
p('## Notes shown on the page');
p();
for (const [sel, period] of [[['G7'], 'since2000'], [['G20'], 'since2000'], [['G7'], 'all'], [['HK', 'MA', 'TH'], 'since2000']]) {
  const c = New.compareRows(B, sel, { measure: 'debt', period, delay: 12 });
  p(`- **${sel.join(', ')}, ${New.PERIODS[period].label.toLowerCase()}:** ${New.coverageNote(B, c.rows, { period, end: c.end })}`);
}
p();
for (const measure of ['debt', 'spending']) {
  p(`## ${New.MEASURES[measure].label}: every other result that changes`);
  p();
  table(all.filter((r) => r.measure === measure && !(r.period === 'since2000' && r.delay === 12)));
}
