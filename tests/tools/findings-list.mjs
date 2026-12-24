// Every finding sentence the site generates from the current data, for review.
// Usage: node tests/tools/findings-list.mjs > findings.md
import fs from 'node:fs';
import * as F from '../../js/findings.js';
import { debtFinding, worldFinding, pricesFinding } from '../../js/home.js';
import { stateRows, STATE_MEASURES } from '../../js/states.js';
import { PRESETS, defaultYear } from '../../js/compare.js';
import { AU_MEASURES, COMPARE_MEASURES, COMPARE_ORDER, auHeadline, compareRows } from '../../js/money.js';
import { DELAYS, PERIODS, ORDER, analyse, verdict, pandemicCheck, compareAll } from '../../js/money-prices.js';
import { valueAt } from '../../js/compare.js';

const L = (f) => JSON.parse(fs.readFileSync(`data/${f}.json`, 'utf8'));
const [fed, pop, states, hist, spend, imf, fx, money, prices] = ['federal', 'population', 'states', 'history', 'spending', 'imf', 'fx', 'money', 'money-prices'].map(L);
const out = [];
const h = (t) => out.push('', `## ${t}`, '');
const add = (label, f) => { const t = typeof f === 'object' && f ? (f.text ?? f.headline) : f; return push(label, t); };
const push = (label, t) => out.push(`- ${label ? `**${label}:** ` : ''}${t ?? '(no sentence: data unavailable)'}`);

h('Home');
add('Debt card', debtFinding(hist));
const y = defaultYear(imf, 'debt');
add('World card', worldFinding(valueAt(imf, fx, 'debt', 'AUS', y), valueAt(imf, fx, 'debt', 'MAE', y), y, 'IMF projection'));
add('Prices card', pricesFinding(analyse(prices.countries.AU, { period: 'since2000', delay: 12 })));

h('Debt');
add('Federal debt now', F.debtNowFinding(fed)?.text);
add('Per person (example figures)', F.perPersonFinding(35861, 76325)?.text);
add('Over time', debtFinding(hist));
add('Interest and spending', F.spendingFinding(spend)?.text);
for (const m of Object.keys(STATE_MEASURES)) add(`States: ${m}`, F.stateFinding(m, stateRows(states, pop, m).rows)?.text);

h(`World (year ${y}; each quick or more-options preset alone, then G7 + G20 + NZ)`);
for (const m of Object.keys(imf.measures)) {
  const yr = defaultYear(imf, m);
  for (const c of PRESETS) add(`${m}, ${c}, ${yr}`, F.compareFinding(imf, fx, m, yr, [c])?.text);
  add(`${m}, MAE+G20+NZL, ${yr}`, F.compareFinding(imf, fx, m, yr, ['MAE', 'G20', 'NZL'])?.text);
  add(`${m}, nothing else selected`, F.compareFinding(imf, fx, m, yr, [])?.text);
}

h('Money supply in Australia');
for (const k of AU_MEASURES) add(k, F.moneyFinding(auHeadline(money, k, { imf, pop }))?.text);

h('Money in other countries');
for (const m of Object.keys(COMPARE_MEASURES)) {
  add(`${m}, default (US, EA, GB)`, F.moneyCompareFinding(m, compareRows(money, ['US', 'EA', 'GB'], m, { imf, pop }).rows)?.text);
  for (const c of COMPARE_ORDER) add(`${m}, ${c} alone`, F.moneyCompareFinding(m, compareRows(money, [c], m, { imf, pop }).rows)?.text);
  add(`${m}, all`, F.moneyCompareFinding(m, compareRows(money, COMPARE_ORDER, m, { imf, pop }).rows)?.text);
}

h('Does more money mean higher prices? (verdict, then the pandemic sentence), every country, period and delay, growth off');
for (const code of ORDER) {
  const c = prices.countries[code];
  if (!c || c.status !== 'ok') continue;
  for (const period of Object.keys(PERIODS)) for (const delay of DELAYS) {
    const v = verdict(c.name, analyse(c, { period, delay }), {});
    const pc = pandemicCheck(c, { period, delay });
    add(`${code} ${period} ${delay}m`, `${v.headline} ${v.sentence}${pc ? ` / ${pc.sentence}` : ''}`);
  }
}

h('Compare all countries, every period and delay, growth off and on');
for (const adjust of [false, true]) for (const period of Object.keys(PERIODS)) for (const delay of DELAYS) {
  add(`${period} ${delay}m${adjust ? ' growth on' : ''}`, F.compareAllFinding(compareAll(prices, { period, delay, adjust }))?.text);
}
console.log(`# Every generated finding sentence\n\nFrom the data in /data as of ${fed.figures.grossDebtActual.asAt}.${out.join('\n')}`);
