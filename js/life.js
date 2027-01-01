// Quality of life: how Australia compares with the G7. Pure functions, no DOM. Data: data/life.json (scripts/fetch-life.mjs).
import { worldRows, quarterLabel } from './economy.js';
import { nearest, yearPoints } from './living.js';
import { pct, int, ordinal } from './format.js';

const hundreds = (v) => int(Math.round(v / 100) * 100);
const dollars = { dp: -2, fmt: (v) => (v == null ? 'Data unavailable' : `US$${hundreds(v)}`), cell: (v) => `$${hundreds(v)}` };
const share = { dp: 1, fmt: (v) => (v == null ? 'Data unavailable' : pct(v)) };
const plain = (dp, unit = '') => ({ dp, fmt: (v) => (v == null ? 'Data unavailable' : `${v.toFixed(dp)}${unit}`), cell: (v) => v.toFixed(dp) });

/**
 * Every measure, in the order shown. better: which end is usually seen as better; places are counted from that end.
 * near: Australia's figure is older than most, so others use the closest year within this many years.
 * maxLag: how many years behind the newest figure a country may be and still be included.
 */
export const LIFE = [
  { key: 'income', label: 'Middle income', unit: 'Household income after tax, in US dollars adjusted for prices', better: 'high', near: 3, source: ['income', 'prices'], subject: 'Middle household income in Australia', heading: 'Middle household income after tax', notes: ['Half of people have more than this and half have less. It is adjusted for household size, and for what households pay for goods and services in each country.', 'Calculated by this site from two OECD figures. The chart is not adjusted for inflation.'], ...dollars },
  { key: 'wealth', label: 'Middle wealth', unit: 'What households own minus what they owe, in US dollars adjusted for prices', better: 'high', near: 3, source: ['well'], subject: 'Middle household wealth in Australia', heading: 'Middle household wealth', notes: ['Half of households have more than this and half have less. Figures are in 2023 prices. For most Australian households, the home is the largest part.'], ...dollars },
  { key: 'housingLeft', label: 'Left after housing costs', unit: 'Share of household income left after paying for housing', better: 'high', source: ['well'], subject: 'The share of household income left after housing costs in Australia', heading: 'Share of household income left after housing costs', fit: true, notes: ['This is for all households together. It counts home owners as if they paid rent to themselves, so it is not what a typical renter or borrower has left.'], ...share },
  { key: 'housingStress', label: 'High housing costs', unit: 'Lower-income people spending over 40% of income on housing', better: 'low', near: 3, source: ['well'], subject: 'The share of lower-income people with high housing costs in Australia', heading: 'Lower-income people spending more than 40% of their income on housing', notes: ['"Lower-income" means the 40% of people with the lowest incomes.'], ...share },
  { key: 'food', label: 'Spending on food', unit: 'Share of household spending, including eating out', better: 'low', source: ['food', 'foodOld'], subject: 'The share of household spending that went on food in Australia', heading: 'Share of household spending that goes on food', notes: ['Calculated by this site: food and soft drinks bought for home, plus meals and drinks out, divided by all household spending. It includes spending by visitors.', 'Some countries, including Australia, still use an older set of spending categories, so small differences between countries mean little.'], ...share },
  { key: 'inequality', label: 'Income inequality', unit: 'Gini coefficient: 0 is equal, 100 is one person having everything', better: 'low', near: 3, source: ['income'], subject: 'Income inequality in Australia', heading: 'Income inequality after tax (Gini coefficient, 0 to 100)', notes: ['A lower figure means income is shared more evenly.'], ...plain(1) },
  { key: 'employment', label: 'People with a job', unit: 'Share of people aged 25 to 54', better: 'high', quarterly: true, source: ['employment'], subject: 'The share of people aged 25 to 54 with a job in Australia', heading: 'People aged 25 to 54 with a job', fit: true, notes: ['Seasonally adjusted. Part-time work counts.'], ...share },
  { key: 'youth', label: 'Young people not in work or study', unit: 'Share of people aged 15 to 24', better: 'low', source: ['well'], subject: 'The share of young people not in work or study in Australia', heading: 'People aged 15 to 24 not in work, education or training', notes: [], ...share },
  { key: 'longHours', label: 'Long working hours', unit: 'Share of employees usually working 50 or more hours a week', better: 'low', source: ['well'], subject: 'The share of employees working long hours in Australia', heading: 'Employees who usually work 50 or more hours a week', notes: ['People who work for themselves are not counted. Japan has no figure on this basis.'], ...share },
  { key: 'lifeExpectancy', label: 'Life expectancy', unit: 'Years, at birth', better: 'high', source: ['well'], subject: 'Life expectancy in Australia', heading: 'Life expectancy at birth', fit: true, notes: [], ...plain(1, ' years') },
  { key: 'deaths', label: 'Avoidable deaths', unit: 'Deaths before age 75 that could have been prevented or treated, per 100,000 people', better: 'low', maxLag: 2, source: ['deaths'], subject: 'The rate of avoidable deaths in Australia', heading: 'Deaths before age 75 that could have been prevented or treated, per 100,000 people', notes: ['Adjusted for differences in age between countries. Germany reports later than most, so comparisons that include it use an earlier year.'], ...plain(0, ' per 100,000') },
];
const rounded = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;
export const australiaYear = (life, m) => yearPoints(life.measures[m.key].countries.AU).at(-1)?.year;

/** code -> the series used for comparing. For a "near" measure: one figure, with the year it is from. */
export function seriesOf(life, m) {
  const all = life.measures[m.key].countries;
  if (!m.near) return (c) => all[c] ?? null;
  const year = australiaYear(life, m);
  return (c) => nearest(all[c], year, m.near);
}

/** Places among rows with a figure, from the better end. Figures that look the same share a place. */
export function places(rows, { better, dp }) {
  const have = rows.filter((r) => r.value != null);
  return rows.map((r) => {
    if (r.value == null) return { ...r, place: null };
    const v = rounded(r.value, dp);
    return { ...r, place: 1 + have.filter((o) => (better === 'high' ? rounded(o.value, dp) > v : rounded(o.value, dp) < v)).length };
  });
}

/** One row for each measure: Australia and the G7, in the same year where possible. */
export function lifeTable(life) {
  return LIFE.filter((m) => life.measures[m.key]?.countries.AU).map((m) => {
    const get = seriesOf(life, m);
    const res = worldRows(life.areas, ['G7'], get, { yearly: !m.quarterly, maxLag: m.maxLag });
    const cells = places(res.rows, m).map((r) => {
      const from = get(r.code)?.from;
      return { ...r, year: r.value != null && from && from !== res.period ? from : null };
    });
    return { m, period: res.period, when: m.quarterly ? quarterLabel(res.period) : String(res.period), cells, count: cells.filter((c) => c.value != null).length };
  });
}

/** Australia's highest and lowest places. No overall score: the measures are not alike, so they are never added up. */
export function lifeFinding(table) {
  const au = table.map((t) => ({ name: t.m.label.toLowerCase(), place: t.cells.find((c) => c.isAustralia)?.place, count: t.count, year: t.when })).filter((x) => x.place && x.count > 1);
  if (!au.length) return null;
  const rel = (x) => (x.place - 1) / (x.count - 1);
  const top = au.reduce((a, b) => (rel(b) < rel(a) ? b : a));
  const low = au.reduce((a, b) => (rel(b) > rel(a) ? b : a));
  const say = (x) => `${ordinal(x.place)} of ${x.count} for ${x.name}`;
  return {
    headline: top === low ? `Australia ranks ${say(top)}` : `Australia ranks ${say(top)}, but ${say(low)}`,
    detail: `Compared with the G7 countries, these are its highest and lowest places on the ${au.length} measures here.`,
  };
}
