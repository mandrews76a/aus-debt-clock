import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  parseOecd, byArea, quarterlySeries, yearlySeries, monthlySeries, onceAQuarter, lastQuarter, seriesErrors, levelErrors, disagreements,
} from '../scripts/lib/economy-build.mjs';

const data = JSON.parse(fs.readFileSync(new URL('../data/economy.json', import.meta.url), 'utf8'));
const iso = { AUS: 'AU', KOR: 'KR' };
const csv = (rows, head = 'DATAFLOW,REF_AREA,FREQ,UNIT,TIME_PERIOD,OBS_VALUE,OBS_STATUS') => [head, ...rows].join('\n');
const spec = { flow: 'DSD_X@DF_Y', expect: { FREQ: 'Q', UNIT: 'PC' } };
const row = (area, q, v, { unit = 'PC', status = 'A', flow = 'DSD_X@DF_Y' } = {}) => `OECD.A:${flow}(1.0),${area},Q,${unit},${q},${v},${status}`;

test('OECD files: a wrong dataset, unit, layout or value stops the update', () => {
  assert.equal(parseOecd(csv([row('AUS', '2020-Q1', 5.1)]), spec)[0].value, 5.1);
  assert.throws(() => parseOecd(csv([row('AUS', '2020-Q1', 5.1, { unit: 'PS' })]), spec), /UNIT is "PS"/);
  assert.throws(() => parseOecd(csv([row('AUS', '2020-Q1', 5.1, { flow: 'DSD_X@DF_YZ' })]), spec), /expected DSD_X@DF_Y/);
  assert.throws(() => parseOecd(csv([row('AUS', '2020-Q1', 'abc')]), spec), /bad value/);
  assert.throws(() => parseOecd(csv([row('AUS', '2020-Q1', 5)], 'DATAFLOW,AREA,FREQ,UNIT,TIME_PERIOD,OBS_VALUE,OBS_STATUS'), spec), /no column REF_AREA/);
  assert.throws(() => parseOecd(csv([]), spec), /no rows/);
});

test('OECD files: areas are keyed once, blanks stay gaps, breaks are kept, duplicates stop the update', () => {
  const rows = parseOecd(csv([row('AUS', '2020-Q1', 5), row('AUS', '2020-Q2', ''), row('AUS', '2020-Q3', 7, { status: 'B' }), row('EA20', '2020-Q1', 8), row('G7', '2020-Q1', 6), row('ZZZ', '2020-Q1', 1)]), spec);
  const by = byArea(rows, iso);
  assert.deepEqual(Object.keys(by).sort(), ['AU', 'G7', 'XM']);
  assert.deepEqual(quarterlySeries(by.AU), { first: '2020-Q1', values: [5, null, 7], breaks: ['2020-Q3'] });
  assert.throws(() => byArea(parseOecd(csv([row('AUS', '2020-Q1', 5), row('AUS', '2020-Q1', 6)]), spec), iso), /appears twice/);
  assert.throws(() => byArea(parseOecd(csv([row('EA', '2020-Q1', 5), row('EA20', '2020-Q2', 6)]), spec), iso), /both EA and EA20/);
});

test('series shapes: a break at the very start is not a break; months and years keep their gaps', () => {
  assert.deepEqual(quarterlySeries({ obs: { '2020-Q1': 1, '2020-Q2': 2 }, breaks: ['2020-Q1'] }), { first: '2020-Q1', values: [1, 2] });
  assert.deepEqual(yearlySeries({ 2020: 1, 2022: 3 }), { first: 2020, values: [1, null, 3] });
  assert.deepEqual(monthlySeries({ '2020-11': 1, '2021-02': 4 }), { first: '2020-11', values: [1, null, null, 4] });
  assert.deepEqual(onceAQuarter({ '2020-02': 1, '2020-05': 2 }), { '2020-Q1': 1, '2020-Q2': 2 });
  assert.throws(() => onceAQuarter({ '2020-02': 1, '2020-03': 2 }), /two figures/);
});

test('checks: range, jumps, revisions and shorter files are caught; a marked break may jump', () => {
  const s = (values, extra) => ({ first: '2010-Q1', values, ...extra });
  const flat = Array(40).fill(5);
  const at = (i, v) => flat.map((x, j) => (j === i ? v : x));
  assert.deepEqual(seriesErrors('t', 'unemployment', s(flat), s(flat)), []);
  assert.match(seriesErrors('t', 'unemployment', s(at(10, 60)))[0], /outside/);
  assert.match(seriesErrors('t', 'unemployment', s(at(39, 20)))[0], /moved from 5 to 20/);
  assert.deepEqual(seriesErrors('t', 'unemployment', s(at(39, 20), { breaks: ['2019-Q4'] })), []);
  assert.match(seriesErrors('t', 'unemployment', s(at(10, 7)), s(flat))[0], /revised from 5 to 7/);
  assert.deepEqual(seriesErrors('t', 'unemployment', s(at(38, 7)), s(flat)), []); // the last two years may be revised
  assert.match(seriesErrors('t', 'unemployment', s(flat.slice(0, 30)), s(flat))[0], /earlier than the last good file/);
  assert.match(seriesErrors('t', 'unemployment', s([5, 5]))[0], /fewer than/);
  // An index that is only rebased has not been revised.
  const idx = flat.map((_, i) => 80 + i);
  assert.deepEqual(seriesErrors('t', 'productivity', s(idx.map((v) => v * 1.3)), s(idx)), []);
  const y = (values) => ({ current: { first: 2010, values }, constant: { first: 2010, values } });
  assert.deepEqual(levelErrors('t', y([50, 51, 52, 53, 54])), []);
  assert.match(levelErrors('t', y([50, 51, 52, 53, 90]))[0], /moved from 53 to 90/);
  const a = Object.fromEntries(flat.map((v, i) => [i, v]));
  assert.deepEqual(disagreements(a, { ...a, 7: 5.3 }, 0.15), ['7']);
});

test('real data: Australian series are complete, recent and in range', () => {
  const A = data.australia;
  for (const k of ['unemployment', 'participation', 'vacancies', 'productivity', 'labourCosts', 'earnings', 'wages', 'realGdp']) {
    assert.ok(A[k]?.name && A[k].series && A[k].units && A[k].method, k);
    assert.ok(A[k].values.length >= 80 && A[k].values.at(-1) != null, k);
  }
  assert.equal(A.unemployment.monthly.first, '1978-02');
  assert.equal(A.unemployment.first, '1978-Q2'); // February 1978 leaves the first quarter incomplete
  const gaps = A.vacancies.values.flatMap((v, i) => (v == null ? [i] : []));
  assert.equal(gaps.length, 5); // the survey was not run from late 2008 to mid 2009
});

test('real data: figures checked by hand against the source tables (30 Dec 2026)', { skip: data.generatedAt !== '2026-12-30' }, () => {
  assert.deepEqual(data.australia.unemployment.monthly.values.slice(-3), [4.7, 4.9, 4.8]);
  assert.equal(data.australia.productivity.values.at(-1), 101);
  assert.equal(data.measures.perHour.countries.US.current.values.at(-1), 104.74);
});

test('real data: every country has a name, groups are the OECD\'s own, nothing is dated after the file', () => {
  const imf = JSON.parse(fs.readFileSync(new URL('../data/imf.json', import.meta.url), 'utf8'));
  const names = new Set(Object.values(imf.entities).map((e) => e.iso2).filter(Boolean));
  const [y, m] = data.generatedAt.split('-').map(Number);
  const now = `${y}-Q${Math.ceil(m / 3)}`;
  for (const [k, { countries, groups }] of Object.entries(data.measures)) {
    assert.ok(Object.keys(countries).length >= 30, k);
    for (const c of Object.keys(countries)) assert.ok(c === 'XM' || names.has(c), `${k} ${c}`);
    for (const g of Object.keys(groups)) assert.ok(['G7', 'EU', 'OECD'].includes(g), `${k} ${g}`);
    for (const [c, s] of Object.entries({ ...countries, ...groups })) {
      if (k === 'perHour') assert.ok(s.current.first + s.current.values.length - 1 < y, `${k} ${c}: whole past years only`);
      else assert.ok(lastQuarter(s) <= now, `${k} ${c}`);
    }
    assert.ok(data.sources[k].url && data.sources[k].terms && data.sources[k].credit, k);
  }
});
