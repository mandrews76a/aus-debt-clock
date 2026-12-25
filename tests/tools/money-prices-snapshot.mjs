// Writes every result of the money-and-prices tool for the current data to
// tests/fixtures/money-prices-snapshot.json. Taken before shared code was moved to js/link.js;
// tests/link.test.mjs checks the tool still gives exactly these results.
import fs from 'node:fs';
import * as MP from '../../js/money-prices.js';

export function snapshot(data) {
  const out = {};
  for (const [code, c] of Object.entries(data.countries)) {
    if (c.status !== 'ok') continue;
    for (const period of Object.keys(MP.PERIODS)) for (const delay of MP.DELAYS) for (const adjust of [false, true]) {
      if (adjust && !c.realGdp) continue;
      const opts = { period, delay, adjust };
      const res = MP.analyse(c, opts);
      const v = MP.verdict(c.name, res, opts);
      const pc = MP.pandemicCheck(c, opts);
      out[`${code}|${period}|${delay}|${adjust}`] = {
        n: res.n, r: res.r, strength: res.strength, label: res.label, direction: res.direction, first: res.first, last: res.last,
        headline: v.headline, sentence: v.sentence, dir: MP.directionText(res), pandemic: pc?.sentence ?? null,
      };
    }
  }
  for (const period of Object.keys(MP.PERIODS)) for (const delay of MP.DELAYS) for (const adjust of [false, true]) {
    const r = MP.compareAll(data, { period, delay, adjust });
    out[`all|${period}|${delay}|${adjust}`] = { common: r.common, span: r.span, ranked: r.ranked.map((x) => [x.code, x.result.r, x.result.n]), excluded: r.excluded.map((x) => [x.code, x.why]), dots: r.dots };
  }
  out.verdictTexts = MP.allVerdictTexts();
  return out;
}

if (process.argv[1].endsWith('money-prices-snapshot.mjs')) {
  // A frozen copy of the data, so monthly updates do not change the expected results.
  const data = JSON.parse(fs.readFileSync('tests/fixtures/money-prices-data.json', 'utf8'));
  fs.writeFileSync('tests/fixtures/money-prices-snapshot.json', JSON.stringify({ dataGeneratedAt: data.generatedAt, results: snapshot(data) }));
  console.log('Wrote tests/fixtures/money-prices-snapshot.json');
}
