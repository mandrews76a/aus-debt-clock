// Pure helpers for scripts/update-budget.mjs: reads four tables of a Budget or MYEFO from text.
const num = (s) => (s === '-' ? 0 : Number(s.replace(/,/g, '')));
const clean = (text) => text.replace(/\u2013/g, '-').split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' '));

// Table 3.6 lines that make up total receipts. The page shows these groups; the rest is "other taxes".
const LINES = {
  personal: 'Total individuals and other withholding tax', company: 'Company tax', gst: 'Goods and services tax', super: 'Superannuation fund taxes',
  excise: 'Total excise and customs duty', taxation: 'Taxation receipts', nonTax: 'Non-taxation receipts', total: 'Total receipts',
};

/** Table 3.6, "Australian Government general government (cash) receipts" -> { years: [actual, estimate], rows: {key: [$m, $m]} }. */
export function parseReceipts(text) {
  const lines = clean(text);
  const start = lines.findIndex((l) => /^Table 3\.\d+: Australian Government general government \(cash\) receipts$/.test(l));
  if (start < 0) throw new Error('receipts table not found');
  const part = lines.slice(start, start + 70);
  const years = part.map((l) => l.match(/\d{4}-\d{2}/g)).find((m) => m?.length >= 5);
  if (!years || !part.slice(0, 5).some((l) => /^Actual Estimates/.test(l))) throw new Error('receipts table: columns are not "Actual, Estimates"');
  const rows = {};
  for (const [k, label] of Object.entries(LINES)) {
    const hits = part.filter((l) => l.startsWith(`${label} `) && /^[\d,]+( [\d,]+){4}$/.test(l.slice(label.length + 1)));
    if (hits.length !== 1) throw new Error(`receipts table: "${label}" found ${hits.length} times`);
    rows[k] = hits[0].slice(label.length + 1).split(' ').slice(0, 2).map(num);
  }
  for (const i of [0, 1]) {
    if (Math.abs(rows.taxation[i] + rows.nonTax[i] - rows.total[i]) > 2) throw new Error('receipts table: tax and non-tax do not add up to the total');
    if (rows.personal[i] + rows.company[i] + rows.gst[i] + rows.super[i] + rows.excise[i] > rows.taxation[i]) throw new Error('receipts table: parts are larger than all tax');
  }
  return { years: years.slice(0, 2), rows };
}

/** Tables E.1 (receipts, payments, balance), E.2 (headline balance) and E.3 (taxation receipts) -> one row per year. */
export function parseHistory(text) {
  const e1 = {};
  const e2 = {};
  const e3 = {};
  let table = null; // E.2 and E.3 both have six columns, so the title above the rows decides
  for (const l of clean(text)) {
    table = l.match(/^Table (\w+\.\d+):/)?.[1] ?? table;
    const y = l.match(/^(\d{4}-\d{2})( ?\(e\))? (.+)$/);
    if (!y) continue;
    const v = y[3].split(' ');
    if (!v.every((x) => /^(-|na|-?[\d,]+(\.\d+)?)$/.test(x))) continue;
    // E.1: receipts $m, %, payments $m, real growth, %, Future Fund $m, balance $m, %
    if (v.length === 8) {
      if (e1[y[1]]) throw new Error(`Table E.1: ${y[1]} appears twice`);
      e1[y[1]] = { estimate: Boolean(y[2]), receipts: num(v[0]), receiptsPct: num(v[1]), payments: num(v[2]), paymentsPct: num(v[4]), balance: num(v[6]), balancePct: num(v[7]) };
    } else if (v.length === 6 && table === 'E.2') {
      // E.2: receipts $m, payments $m, investments $m, %, headline balance $m, %
      if (e2[y[1]]) throw new Error(`Table E.2: ${y[1]} appears twice`);
      e2[y[1]] = { receipts: num(v[0]), payments: num(v[1]), investments: num(v[2]), headline: num(v[4]), headlinePct: num(v[5]) };
    } else if (v.length === 6 && table === 'E.3') {
      // E.3: tax $m, %, non-tax $m, %, total $m, %
      if (e3[y[1]]) throw new Error(`Table E.3: ${y[1]} appears twice`);
      e3[y[1]] = { tax: num(v[0]), taxPct: num(v[1]), nonTax: num(v[2]), total: num(v[4]) };
    }
  }
  const years = Object.keys(e1).sort();
  if (years.length < 55 || years[0] !== '1970-71') throw new Error(`expected every year from 1970-71, got ${years.length} from ${years[0]}`);
  return years.map((y, i) => {
    if (Number(y.slice(0, 4)) !== 1970 + i) throw new Error(`a year is missing before ${y}`);
    const [a, h, b] = [e1[y], e2[y], e3[y]];
    if (!h) throw new Error(`Table E.2 has no ${y}`);
    if (!b) throw new Error(`Table E.3 has no ${y}`);
    if (h.receipts !== a.receipts || h.payments !== a.payments || Math.abs(h.receipts - h.payments + h.investments - h.headline) > 2) throw new Error(`${y}: Tables E.1 and E.2 disagree`);
    if (b.total !== a.receipts || Math.abs(b.tax + b.nonTax - b.total) > 2) throw new Error(`${y}: Tables E.1 and E.3 disagree`);
    // From 2005-06 to 2019-20 the Future Fund's earnings are also taken off, so only a rough match is expected.
    if (Math.abs(a.receipts - a.payments - a.balance) > 9000) throw new Error(`${y}: balance does not fit receipts and payments`);
    return { year: y, estimate: a.estimate, receipts: a.receipts, receiptsPct: a.receiptsPct, taxPct: b.taxPct, payments: a.payments, paymentsPct: a.paymentsPct, balance: a.balance, balancePct: a.balancePct, investments: h.investments, headline: h.headline, headlinePct: h.headlinePct };
  });
}
