// Shared by the update scripts that build one data file from RBA tables and OECD flows
// (fetch-households.mjs, fetch-tax-spending.mjs, fetch-trade.mjs,
// fetch-building.mjs, fetch-business.mjs, fetch-living.mjs): each series is checked on its own, and one that fails keeps its last
// good figures, marked stale.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeGetter } from './download.mjs';
import { parseRba, addQuarters } from './money-build.mjs';
import { GROUPS } from './imf-build.mjs';
import { quarterOf } from './house-links-build.mjs';
import { parseOecd, byArea, lastQuarter, seriesErrors, OECD_GROUPS } from './economy-build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

/** Options: --raw-dir DIR (replay saved downloads), --save-raw DIR, --out FILE. */
export function options(dfltOut, args = process.argv.slice(2)) {
  const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
  return { outFile: path.resolve(ROOT, opt('--out', dfltOut)), get: makeGetter({ rawDir: opt('--raw-dir', null), saveRaw: opt('--save-raw', null) }) };
}

/** An RBA table, after checking the title, units and type of every series used. */
export async function rbaTable(get, table, series) {
  const t = parseRba(await get(`rba-${table}.csv`, `https://www.rba.gov.au/statistics/tables/csv/${table}-data.csv`));
  for (const [id, [title, units, type]] of Object.entries(series)) {
    const m = t.meta[id];
    if (m?.title !== title || m.units !== units || m.type !== type) throw new Error(`RBA ${table.toUpperCase()} ${id}: expected "${title}" in ${units}, ${type}; found ${JSON.stringify(m)}`);
  }
  return t.data;
}

/** One OECD measure -> { countries: {code: series}, groups: {code: series} }. make({obs, breaks}) -> series. */
export async function oecdMeasure(get, f, iso, make) {
  const all = byArea(parseOecd(await get(f.file, f.url), f), iso, { dp: f.dp ?? 2 });
  const out = { countries: {}, groups: {} };
  for (const code of Object.keys(all).sort()) if (Object.keys(all[code].obs).length) out[Object.values(OECD_GROUPS).includes(code) ? 'groups' : 'countries'][code] = make(all[code]);
  return out;
}

export const oecdSource = (name, flow, agency) => ({ name: `OECD, ${name}`, url: `https://data-explorer.oecd.org/vis?df[ds]=dsDisseminateFinalDMZ&df[id]=${encodeURIComponent(flow)}&df[ag]=${agency}`, terms: 'https://www.oecd.org/en/about/terms-conditions.html', credit: `Source: OECD, ${name}.` });

/**
 * Downloads, checks and writes one file.
 * australia: { label: async () => ({ key: series }) }, kinds: { key: check kind }, required: [keys]
 * measures: { key: { load: async (iso) => ({countries, groups}), check(key, now, old), yearly } }
 */
export async function updateFile({ outFile, note, sources, australia, kinds, required, measures, minQuarters = 60 }) {
  const today = new Date().toISOString().slice(0, 10);
  const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const iso = readJson('scripts/lib/iso3-to-iso2.json');
  const problems = [];
  const attempt = async (label, fn) => { try { return await fn(); } catch (e) { problems.push(`${label}: ${e.message}`); return null; } };
  const choose = (key, fresh, old, check) => {
    const errs = fresh ? check(key, fresh, old) : [];
    if (fresh && !errs.length) return fresh;
    problems.push(...errs);
    return old ? { ...old, stale: true, lastAttempt: today, ...(errs.length && { lastError: errs.slice(0, 3).join('; ') }) } : null;
  };

  const [au, intl] = await Promise.all([
    Promise.all(Object.entries(australia).map(([label, fn]) => attempt(label, fn))),
    Promise.all(Object.entries(measures).map(([k, m]) => attempt(k, () => m.load(iso)))),
  ]);
  const fresh = Object.assign({}, ...au);
  const outAu = {};
  for (const [k, kind] of Object.entries(kinds)) {
    const s = choose(`AU ${k}`, fresh[k], prev?.australia?.[k], (key, a, b) => seriesErrors(key, kind, a, b, { minQuarters }));
    if (s) outAu[k] = s;
  }
  const missing = required.filter((k) => !outAu[k]);
  if (missing.length) {
    console.error(`Update FAILED: no figures for ${missing.join(', ')} and no previous file. Nothing written.`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }

  // A series with nothing newer than about 21 months ago has stopped, not just run late.
  const stoppedBefore = addQuarters(quarterOf(today), -7);
  const outM = {};
  Object.entries(measures).forEach(([k, m], i) => {
    outM[k] = {};
    for (const part of ['countries', 'groups']) {
      const now = intl[i]?.[part] ?? {};
      const old = prev?.measures?.[k]?.[part] ?? {};
      outM[k][part] = {};
      for (const code of [...new Set([...Object.keys(now), ...Object.keys(old)])].sort()) {
        const s = choose(`${code} ${k}`, now[code], old[code], m.check);
        if (!s) continue;
        outM[k][part][code] = s;
        if (!m.yearly && lastQuarter(s) < stoppedBefore) s.ended = lastQuarter(s);
      }
    }
  });

  const empty = Object.keys(outM).filter((k) => !Object.keys(outM[k].countries).length);
  if (empty.length) {
    console.error(`Update FAILED: no country figures for ${empty.join(', ')} and no previous file. Nothing written.`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }

  // Names and group members for the country picker: the World page's own lists.
  const imf = readJson('data/imf.json');
  const names = Object.fromEntries(Object.values(imf.entities).filter((e) => e.iso2).map((e) => [e.iso2, e.name]));
  const groups = {};
  for (const [id, key] of [['MAE', 'G7'], ['G20', 'G20'], ['EU', 'EU']]) groups[key] = { label: key, members: GROUPS[id].members.map((c) => iso[c]).sort() };
  const codes = new Set([...Object.values(outM).flatMap((m) => Object.keys(m.countries)), ...Object.values(groups).flatMap((g) => g.members)]);
  const countries = Object.fromEntries([...codes].sort().map((c) => [c, { name: c === 'XM' ? 'Euro area' : names[c] }]));
  const unnamed = Object.keys(countries).filter((c) => !countries[c].name);
  if (unnamed.length) throw new Error(`no name for ${unnamed.join(', ')}`);

  const next = { schemaVersion: 1, generatedAt: today, note, australia: outAu, measures: outM, areas: { countries, groups }, sources };
  const strip = (d) => JSON.stringify(d, (k, v) => (['generatedAt', 'lastAttempt'].includes(k) ? undefined : v));
  const name = path.relative(ROOT, outFile);
  if (prev && strip(prev) === strip(next)) console.log(`${name}: unchanged.`);
  else {
    fs.writeFileSync(`${outFile}.tmp`, `${JSON.stringify(next)}\n`);
    fs.renameSync(`${outFile}.tmp`, outFile);
    console.log(`Wrote ${name}: Australia ${Object.entries(outAu).map(([k, s]) => `${k} to ${lastQuarter(s)}`).join(', ')}; countries: ${Object.entries(outM).map(([k, m]) => `${k} ${Object.keys(m.countries).length}`).join(', ')}.`);
  }
  if (problems.length) {
    console.error(`${problems.length} problem(s). Affected series kept their last good figures.`);
    for (const p of problems.slice(0, 40)) console.error(`  - ${p}`);
    process.exit(1);
  }
}
