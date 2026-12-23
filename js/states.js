// State comparison: one measure (general government net debt at 30 June 2027),
// shown four ways. Pure functions, used by the page and the tests.
import { audShort, aud, pct } from './format.js';

export const STATE_MEASURES = {
  total: {
    label: 'Total',
    heading: 'State and territory net debt, 30 June 2027 (budget estimate)',
    value: (s) => s.netDebt,
    format: (v) => audShort(v),
  },
  perPerson: {
    label: 'Per person',
    heading: 'State and territory net debt per person, 30 June 2027 (budget estimate)',
    value: (s) => s.netDebt / s.population,
    format: (v) => aud(v),
  },
  perTaxpayer: {
    label: 'Per taxpayer',
    heading: 'State and territory net debt per taxpayer, 30 June 2027 (budget estimate)',
    value: (s) => s.netDebt / s.taxpayers,
    format: (v) => aud(v),
  },
  pctEconomy: {
    label: '% of state economy',
    heading: 'State and territory net debt (30 June 2027 budget estimate) as % of the state economy (2025-26 gross state product, latest ABS)',
    value: (s) => (s.netDebt / s.gsp) * 100,
    format: (v) => pct(v),
  },
};

/**
 * Join net debt with population, taxpayers and GSP and return rows sorted by
 * the chosen measure (highest first). States without a confirmed figure are
 * returned at the end with value null so the page can say "Data unavailable".
 */
export function stateRows(statesData, popData, measureKey) {
  const m = STATE_MEASURES[measureKey];
  if (!m) throw new Error(`Unknown measure ${measureKey}`);
  const rows = statesData.states.map((s) => {
    const p = popData.states[s.code] || {};
    const joined = { ...s, population: p.population, taxpayers: p.taxpayers, gsp: p.gsp };
    const ok = s.netDebt != null && [p.population, p.taxpayers, p.gsp].every((x) => x > 0);
    const value = ok ? m.value(joined) : null;
    return { code: s.code, name: s.name, value, label: value == null ? 'Data unavailable' : m.format(value) };
  });
  const have = rows.filter((r) => r.value != null).sort((a, b) => b.value - a.value);
  const missing = rows.filter((r) => r.value == null);
  const max = Math.max(0, ...have.map((r) => r.value));
  return {
    heading: m.heading,
    rows: [...have, ...missing].map((r) => ({ ...r, widthPct: r.value == null || max <= 0 ? 0 : Math.max(0, (r.value / max) * 100) })),
  };
}
