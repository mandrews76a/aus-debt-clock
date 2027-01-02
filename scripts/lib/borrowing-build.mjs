// Pure helpers for scripts/fetch-borrowing.mjs: reads the AOFM's spreadsheets and works out which
// financial year each bond matures in.
import { inflateRawSync } from 'node:zlib';

const unescapeXml = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Every file in a zip -> { name: () => text }. */
function unzipText(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a spreadsheet (no zip directory)');
  const out = {};
  for (let n = buf.readUInt16LE(eocd + 10), p = buf.readUInt32LE(eocd + 16); n > 0; n--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('spreadsheet: bad zip directory');
    const [method, size, nameLen, extra, comment, local] = [buf.readUInt16LE(p + 10), buf.readUInt32LE(p + 20), buf.readUInt16LE(p + 28), buf.readUInt16LE(p + 30), buf.readUInt16LE(p + 32), buf.readUInt32LE(p + 42)];
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out[buf.toString('utf8', p + 46, p + 46 + nameLen)] = () => {
      const data = buf.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error(`spreadsheet: compression method ${method}`);
      return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    };
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

/** One sheet of an .xlsx file -> rows of { column letter: number | text }. Empty cells are left out. */
export function readSheet(buf, name) {
  const files = unzipText(buf);
  const attr = (tag, a) => tag.match(new RegExp(`\\b${a}="([^"]*)"`))?.[1];
  const sheet = (files['xl/workbook.xml']().match(/<sheet [^>]*>/g) ?? []).find((t) => unescapeXml(attr(t, 'name')) === name);
  if (!sheet) throw new Error(`spreadsheet: no sheet called ${name}`);
  const rel = files['xl/_rels/workbook.xml.rels']().match(/<Relationship [^>]*>/g).find((t) => attr(t, 'Id') === attr(sheet, 'r:id'));
  const path = attr(rel, 'Target').replace(/^\/?(xl\/)?/, 'xl/');
  const strings = files['xl/sharedStrings.xml'] ? [...files['xl/sharedStrings.xml']().matchAll(/<si>(.*?)<\/si>/gs)].map((m) => unescapeXml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(''))) : [];
  return [...files[path]().matchAll(/<row [^>]*?(?:\/>|>(.*?)<\/row>)/gs)].map((m) => {
    const row = {};
    // An empty cell is written <c .../>, so it must be matched as a whole before <c ...>...</c>.
    for (const c of (m[1] ?? '').matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1];
      if (v == null) continue;
      row[c[1].match(/\br="([A-Z]+)\d+"/)[1]] = /\bt="s"/.test(c[1]) ? strings[Number(v)] : /\bt="str"/.test(c[1]) ? unescapeXml(v) : Number(v);
    }
    return row;
  });
}

/** An Excel day number -> "2026-11-30". */
export const excelDate = (n) => new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
/** "2027-04-21" -> "2026-27", the financial year (July to June) it falls in. */
export function financialYear(date) {
  const y = Number(date.slice(0, 4)) - (date.slice(5, 7) < '07' ? 1 : 0);
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

/**
 * The FaceValue sheet of an AOFM "portfolio aggregate" file -> { asAt, total, lines: [{ maturity, value }] } in dollars,
 * for the latest month. The file shows debts as negative amounts. The lines must add up to its own total.
 */
export function parsePortfolio(buf, instrument) {
  const rows = readSheet(buf, 'FaceValue');
  const label = rows.find((r) => r.A === 'Instrument');
  if (!Object.values(label ?? {}).some((v) => String(v).startsWith(instrument))) throw new Error(`AOFM file: instrument is ${JSON.stringify(label?.B)}, expected ${instrument}`);
  if (rows.find((r) => String(r.A).startsWith('Currency'))?.B !== 'AUD') throw new Error('AOFM file: currency is not AUD');
  const head = rows.find((r) => r.A === 'Maturity');
  const last = rows.filter((r) => typeof r.A === 'number').at(-1);
  if (!head || !last) throw new Error('AOFM file: no maturity row or no monthly rows');
  const lines = [];
  let total = null;
  for (const [col, v] of Object.entries(last)) {
    if (col === 'A') continue;
    if (typeof head[col] === 'number') lines.push({ maturity: excelDate(head[col]), value: -v });
    else if (total != null) throw new Error('AOFM file: two total columns');
    else total = -v;
  }
  const sum = lines.reduce((a, l) => a + l.value, 0);
  if (total == null || Math.abs(sum - total) > 1) throw new Error(`AOFM file: the lines add up to ${sum}, the total is ${total}`);
  const asAt = excelDate(last.A);
  const bad = lines.find((l) => l.value < 0 || (l.value > 0 && l.maturity <= asAt));
  if (bad) throw new Error(`AOFM file: ${bad.maturity} has ${bad.value} on ${asAt}`);
  return { asAt, total, lines: lines.filter((l) => l.value > 0) };
}

/** Face value maturing in each financial year, $ million: [{ year, bonds, indexed }], with empty years kept as zero. */
export function byYear(bonds, indexed) {
  const sums = {};
  for (const [key, list] of [['bonds', bonds], ['indexed', indexed]]) for (const l of list) (sums[financialYear(l.maturity)] ??= { bonds: 0, indexed: 0 })[key] += l.value;
  const ys = Object.keys(sums).sort();
  const out = [];
  for (let y = Number(ys[0].slice(0, 4)); y <= Number(ys.at(-1).slice(0, 4)); y++) {
    const year = financialYear(`${y}-07-01`);
    out.push({ year, bonds: Math.round((sums[year]?.bonds ?? 0) / 1e6), indexed: Math.round((sums[year]?.indexed ?? 0) / 1e6) });
  }
  return out;
}

/** AOFM "How much interest are we paying on our long term debt?" -> [{ year, interest ($ billion), rate (%) }]. */
export function parseCost(text) {
  const [head, ...rows] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim()));
  if (head.join('|') !== 'FY|Interest expense ($b)|Effective yield %') throw new Error(`AOFM interest file: columns are ${head.join(', ')}`);
  return rows.map(([year, a, b], i) => {
    const [interest, rate] = [Number(a), Number(b)];
    if (!/^\d{4}-\d{2}$/.test(year) || !(interest > 5 && interest < 200) || !(rate > 0.5 && rate < 15)) throw new Error(`AOFM interest file: bad row ${year},${a},${b}`);
    if (i && Number(year.slice(0, 4)) !== Number(rows[i - 1][0].slice(0, 4)) + 1) throw new Error(`AOFM interest file: ${rows[i - 1][0]} is followed by ${year}`);
    return { year, interest, rate };
  });
}

/** Quarterly nominal GDP { "2026-Q2": $m } -> growth in each whole financial year, %: { "2025-26": 5.5 }. */
export function yearlyGdpGrowth(q) {
  const sum = {};
  for (const [k, v] of Object.entries(q)) {
    if (v == null) continue;
    const y = Number(k.slice(0, 4)) - (Number(k.slice(6)) < 3 ? 1 : 0);
    (sum[y] ??= []).push(v);
  }
  const total = (y) => (sum[y]?.length === 4 ? sum[y].reduce((a, b) => a + b, 0) : null);
  const out = {};
  for (const y of Object.keys(sum).map(Number)) if (total(y) && total(y - 1)) out[financialYear(`${y}-07-01`)] = Math.round((total(y) / total(y - 1) - 1) * 1000) / 10;
  return out;
}
