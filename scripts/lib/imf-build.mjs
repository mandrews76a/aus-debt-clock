// Pure functions that turn raw IMF DataMapper responses into data/imf.json,
// and validate the result. No network or file access here, so it is testable.

export const FIRST_YEAR = 2000;

export const INDICATORS = {
  debt: 'GGXWDG_NGDP',
  net: 'GGXWDN_G01_GDP_PT',
  interest: 'ie',
  balance: 'GGXCNL_NGDP',
  gdp: 'NGDPD',
  gdppc: 'NGDPDPC',
  pop: 'LP',
};

// Measures shown on the page. perPerson is derived (debt % of GDP x GDP per person).
export const MEASURES = {
  debt: { label: 'Government debt as % of the economy', unit: 'pctGdp', indicator: 'GGXWDG_NGDP' },
  net: { label: 'Net debt as % of the economy', unit: 'pctGdp', indicator: 'GGXWDN_G01_GDP_PT' },
  perPerson: { label: 'Debt per person, in AUD', unit: 'aud', indicator: 'GGXWDG_NGDP x NGDPDPC' },
  interest: { label: 'Interest cost as % of the economy', unit: 'pctGdp', indicator: 'ie' },
  balance: { label: 'Budget surplus or deficit as % of the economy', unit: 'pctGdp', indicator: 'GGXCNL_NGDP' },
};

// Group membership (IMF World Economic Outlook composition). The API does not
// publish membership, so it is listed here and checked in tests by rebuilding
// IMF's own published group averages from these members.
const EURO_AREA = 'AUT BEL BGR HRV CYP EST FIN FRA DEU GRC IRL ITA LVA LTU LUX MLT NLD PRT SVK SVN ESP'.split(' ');
export const GROUPS = {
  MAE: { name: 'G7', members: 'CAN FRA DEU ITA JPN GBR USA'.split(' ') },
  G20: {
    name: 'G20 (19 member countries, our calculation)',
    shortName: 'G20',
    members: 'ARG AUS BRA CAN CHN FRA DEU IND IDN ITA JPN KOR MEX RUS SAU ZAF TUR GBR USA'.split(' '),
    note: 'The European Union and the African Union are also G20 members but are not countries, so they are not included.',
    alwaysCalculate: true,
  },
  EU: { name: 'European Union', shortName: 'EU', members: [...EURO_AREA, 'CZE', 'DNK', 'HUN', 'POL', 'ROU', 'SWE'] },
  EURO: { name: 'Euro area', members: EURO_AREA },
  ADVEC: {
    name: 'Advanced economies',
    members: 'AND AUS AUT BEL CAN HRV CYP CZE DNK EST FIN FRA DEU GRC HKG ISL IRL ISR ITA JPN KOR LVA LTU LUX MAC MLT NLD NZL NOR PRT PRI SMR SGP SVK SVN ESP SWE CHE TWN GBR USA'.split(' '),
  },
  WEOWORLD: { name: 'World', members: null }, // null = every country in the GDP data
};

// A calculated group average is shown only if members with data make up at
// least this share of the group's GDP (or population for per-person).
export const MIN_COVERAGE = 0.8;

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

function seriesFor(values, code, years) {
  const row = values?.[code];
  return years.map((y) => {
    const v = row ? num(row[String(y)]) : null;
    return v == null ? null : round(v, 2);
  });
}

/** Weighted aggregate over members for one year. Returns { value, missing, coverage }. */
export function weightedAggregate(members, valueAt, weightAt, totalWeightAt) {
  let sum = 0;
  let w = 0;
  let total = 0;
  const missing = [];
  for (const c of members) {
    const tw = totalWeightAt(c);
    if (tw != null) total += tw;
    const v = valueAt(c);
    const wt = weightAt(c);
    if (v == null || wt == null) {
      missing.push(c);
      continue;
    }
    sum += v * wt;
    w += wt;
  }
  const coverage = total > 0 ? w / total : 0;
  return { value: w > 0 ? sum / w : null, missing, coverage, weight: w, weighted: sum };
}

/**
 * Build the compact dataset.
 * raw: { [indicatorCode]: valuesObject }, plus raw.countries (code -> {label}),
 *      raw.meta (indicator code -> {source, 'last-modified'})
 */
export function buildDataset(raw, { lastYear, iso2 = {}, generatedAt }) {
  const years = [];
  for (let y = FIRST_YEAR; y <= lastYear; y++) years.push(y);
  const V = (k) => raw[INDICATORS[k]] || {};
  const gdp = V('gdp');
  const pop = V('pop');
  const countryCodes = Object.keys(raw.countries)
    .filter((c) => gdp[c] || V('debt')[c])
    .sort();

  const entities = {};
  for (const c of countryCodes) {
    entities[c] = { name: raw.countries[c].label, type: 'country', iso2: iso2[c] || null };
  }

  const series = { debt: {}, net: {}, interest: {}, balance: {}, perPersonUsd: {}, population: {} };
  for (const c of countryCodes) {
    for (const m of ['debt', 'net', 'interest', 'balance']) series[m][c] = seriesFor(V(m), c, years);
    // Population in millions (used by the money supply section for per-person figures).
    series.population[c] = seriesFor(pop, c, years);
    const pc = seriesFor(V('gdppc'), c, years);
    series.perPersonUsd[c] = years.map((_, i) =>
      series.debt[c][i] != null && pc[i] != null ? round((series.debt[c][i] / 100) * pc[i], 0) : null,
    );
  }

  const groupNotes = {};
  for (const [code, g] of Object.entries(GROUPS)) {
    const members = (g.members || countryCodes).filter((c) => g.members ? true : entities[c]);
    entities[code] = {
      name: g.name,
      shortName: g.shortName || g.name,
      type: 'group',
      members,
      note: g.note || null,
    };
    groupNotes[code] = {};
    const gdpAt = (c, i) => num(gdp[c]?.[String(years[i])]);
    const popAt = (c, i) => num(pop[c]?.[String(years[i])]);

    for (const m of ['debt', 'net', 'interest', 'balance']) {
      const published = !g.alwaysCalculate && V(m)[code];
      if (published) {
        series[m][code] = seriesFor(V(m), code, years);
        groupNotes[code][m] = { method: 'imf' };
        continue;
      }
      const out = [];
      const missingByYear = {};
      years.forEach((y, i) => {
        const a = weightedAggregate(members, (c) => series[m][c]?.[i] ?? null, (c) => gdpAt(c, i), (c) => gdpAt(c, i));
        if (a.value != null && a.coverage >= MIN_COVERAGE) {
          out.push(round(a.value, 2));
          if (a.missing.length) missingByYear[y] = a.missing;
        } else out.push(null);
      });
      series[m][code] = out;
      groupNotes[code][m] = { method: 'calc', weight: 'gdp', missingByYear };
    }

    // Debt per person for a group = total debt / total population (a population-weighted average).
    if (!g.alwaysCalculate && V('debt')[code] && V('gdppc')[code]) {
      const d = seriesFor(V('debt'), code, years);
      const pc = seriesFor(V('gdppc'), code, years);
      series.perPersonUsd[code] = years.map((_, i) => (d[i] != null && pc[i] != null ? round((d[i] / 100) * pc[i], 0) : null));
      groupNotes[code].perPerson = { method: 'imf' };
    } else {
      const missingByYear = {};
      series.perPersonUsd[code] = years.map((y, i) => {
        // value = debt per person (USD) for each member, weighted by population
        const a = weightedAggregate(
          members,
          (c) => series.perPersonUsd[c]?.[i] ?? null,
          (c) => (series.perPersonUsd[c]?.[i] != null ? popAt(c, i) : null),
          (c) => popAt(c, i),
        );
        if (a.value != null && a.coverage >= MIN_COVERAGE) {
          if (a.missing.length) missingByYear[y] = a.missing;
          return round(a.value, 0);
        }
        return null;
      });
      groupNotes[code].perPerson = { method: 'calc', weight: 'population', missingByYear };
    }
  }

  const sources = {};
  for (const [k, code] of Object.entries(INDICATORS)) {
    const meta = raw.meta?.[code] || {};
    sources[k] = { indicator: code, source: meta.source || null, lastModified: meta['last-modified'] || null };
  }

  return {
    schemaVersion: 1,
    generatedAt,
    release: sources.debt.source,
    // WEO projections start in the release's own year, e.g. "October 2026" -> 2026.
    projectionFrom: Number(/(\d{4})\)?\s*$/.exec(sources.debt.source || '')?.[1]) || null,
    sources,
    years,
    measures: MEASURES,
    entities,
    series,
    groupNotes,
  };
}

function round(x, dp) {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}

// ---------- validation ----------

export const PLAUSIBLE_RANGE = {
  // Wide enough for real extremes (e.g. Liberia's post-war debt, debt-relief years),
  // narrow enough to catch unit errors such as values in billions or fractions.
  debt: [0, 1000],
  net: [-500, 1000],
  interest: [-1, 30],
  balance: [-200, 200],
  perPersonUsd: [-500000, 1000000],
  population: [0, 2000], // millions
};

// Largest allowed move in one value between the previous and new dataset.
export const MAX_MOVE = { debt: 15, net: 20, interest: 3, balance: 10 };
export const CORE = ['AUS', 'USA', 'GBR', 'NZL', 'CAN', 'JPN', 'MAE', 'G20', 'EU', 'EURO', 'ADVEC', 'WEOWORLD'];

/** Returns a list of error strings. Empty list = OK to publish. */
export function validateDataset(next, prev, { checkYear } = {}) {
  const errors = [];
  const yi = (y) => next.years.indexOf(y);
  // 1. Required coverage
  for (const c of ['AUS', 'MAE', 'EU', 'EURO', 'ADVEC', 'WEOWORLD', 'G20', 'USA', 'GBR', 'NZL', 'CAN', 'JPN']) {
    if (!next.entities[c]) errors.push(`Missing entity ${c}`);
  }
  if (checkYear != null) {
    const i = yi(checkYear);
    if (i < 0) errors.push(`Year ${checkYear} missing`);
    else
      for (const c of CORE) {
        if (next.series.debt[c]?.[i] == null) errors.push(`No gross debt value for ${c} in ${checkYear}`);
      }
  }
  if (next.series.debt.AUS?.filter((v) => v != null).length < 20) errors.push('Australia gross debt series is too short');
  const nCountries = Object.values(next.entities).filter((e) => e.type === 'country').length;
  if (nCountries < 150) errors.push(`Only ${nCountries} countries in data`);

  // 2. Plausible ranges
  for (const [m, [lo, hi]] of Object.entries(PLAUSIBLE_RANGE)) {
    for (const [c, arr] of Object.entries(next.series[m] || {})) {
      arr.forEach((v, i) => {
        if (v != null && (v < lo || v > hi)) errors.push(`${m} ${c} ${next.years[i]} = ${v} is outside ${lo}..${hi}`);
      });
    }
  }

  // 3. Compare with the previous dataset
  if (prev) {
    const prevCountries = Object.values(prev.entities).filter((e) => e.type === 'country').length;
    if (nCountries < prevCountries * 0.95) errors.push(`Country count fell from ${prevCountries} to ${nCountries}`);
    for (const [m, max] of Object.entries(MAX_MOVE)) {
      for (const [c, arr] of Object.entries(next.series[m] || {})) {
        const old = prev.series[m]?.[c];
        if (!old) {
          if (CORE.includes(c) && m === 'debt') errors.push(`${c} has no previous ${m} series`);
          continue;
        }
        next.years.forEach((y, i) => {
          const j = prev.years.indexOf(y);
          if (j < 0) return;
          const a = old[j];
          const b = arr[i];
          if (a != null && b == null && CORE.includes(c) && m !== 'interest') errors.push(`${m} ${c} ${y} disappeared (was ${a})`);
          if (a != null && b != null && Math.abs(b - a) > max) {
            errors.push(`${m} ${c} ${y} moved from ${a} to ${b} (limit ${max})`);
          }
        });
      }
    }
  }
  return errors;
}
