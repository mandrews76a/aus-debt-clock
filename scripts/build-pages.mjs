// Writes the shared <head> tags, header, menu and footer into every page, so they come
// from one source and cannot drift apart. Output is plain HTML committed to the repo:
// GitHub Pages serves it as it is, and the menu works without JavaScript.
//
//   node scripts/build-pages.mjs          rewrite the pages
//   node scripts/build-pages.mjs --check  exit 1 if any page differs from what this would write
//
// Each page keeps its own content. Only the parts between <!-- build:NAME --> and
// <!-- /build:NAME --> are replaced.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://mandrews76a.github.io/aus-debt-clock/';

export const PAGES = [
  {
    file: 'index.html', key: 'home', nav: 'Home', href: './', icon: 'home',
    title: 'The Public Purse: Australia\'s debt and money, explained',
    description: 'How much do Australian governments owe? A live estimate of federal debt from official figures, with what it means per person and for you. Fully sourced and politically neutral.',
    ogTitle: 'The Public Purse: how much do we owe?',
    ogImage: 'og-image.png', ogAlt: 'The Public Purse: live estimate of federal gross debt',
    script: 'js/page-home.js',
  },
  {
    file: 'debt.html', key: 'debt', nav: 'Debt', href: 'debt.html', icon: 'debt',
    title: 'Debt: where is it, and is it growing? | The Public Purse',
    description: 'Australian federal gross and net debt, its history as a share of the economy, interest compared with spending, debt per person and per taxpayer, and every state and territory.',
    ogTitle: 'Where is Australia\'s debt, and is it growing?',
    ogImage: 'og-debt.png', ogAlt: 'The Public Purse: where is the debt, and is it growing?',
    script: 'js/page-debt.js',
  },
  {
    file: 'world.html', key: 'world', nav: 'World', href: 'world.html', icon: 'world',
    title: 'World: how does Australia compare? | The Public Purse',
    description: 'Compare Australia\'s government debt, deficit and interest with the G7, G20, EU and any country, using IMF figures.',
    ogTitle: 'How does Australia\'s debt compare with other countries?',
    ogImage: 'og-world.png', ogAlt: 'The Public Purse: how does Australia compare?',
    script: 'js/page-world.js',
  },
  {
    file: 'money.html', key: 'money', nav: 'Money & prices', href: 'money.html', icon: 'money', group: true,
    title: 'Money and prices: is more money pushing up prices? | The Public Purse',
    description: 'How much money there is in Australia and other countries, how fast it is growing, and whether faster money growth has gone with higher inflation.',
    ogTitle: 'Is more money pushing up prices?',
    ogImage: 'og-money.png', ogAlt: 'The Public Purse: is more money pushing up prices?',
    script: 'js/page-money.js',
  },
  {
    file: 'housing.html', key: 'housing', nav: 'Housing', href: 'housing.html', icon: 'housing',
    title: 'Housing: have house prices outrun everything else? | The Public Purse',
    description: 'How Australian house prices have grown compared with consumer prices, wages and money supply, how Australia compares with other countries, and what moves with house prices. Official BIS and RBA figures.',
    ogTitle: 'Have house prices outrun everything else?',
    ogImage: 'og-housing.png', ogAlt: 'The Public Purse: have house prices outrun everything else?',
    script: 'js/page-housing.js',
  },
  {
    file: 'links.html', key: 'links', nav: 'Compare trends', href: 'links.html', icon: 'links', phoneMore: true,
    title: 'What moves together? | The Public Purse',
    description: 'Choose any two measures, such as interest rates and unemployment, and see whether they have moved together in Australia and other countries, with clues about cause.',
    ogTitle: 'What moves together?',
    ogImage: 'og-links.png', ogAlt: 'The Public Purse: what moves together?',
    script: 'js/page-links.js',
  },
  {
    file: 'jobs.html', key: 'jobs', nav: 'Jobs', href: 'jobs.html', icon: 'jobs', group: true,
    title: 'Jobs: how many people are out of work? | The Public Purse',
    description: 'Australia\'s unemployment rate each month since 1978, unemployed people for every job vacancy, who is in the workforce, and how Australia compares with other countries.',
    ogTitle: 'How many people are out of work?',
    ogImage: 'og-jobs.png', ogAlt: 'The Public Purse: how many people are out of work?',
    script: 'js/page-jobs.js',
  },
  {
    file: 'productivity.html', key: 'productivity', nav: 'Productivity', href: 'productivity.html', icon: 'productivity', group: true,
    title: 'Productivity: are we producing more for each hour worked? | The Public Purse',
    description: 'How fast output per hour worked has grown in Australia, whether pay has kept up, and how Australia compares with other countries.',
    ogTitle: 'Are we producing more for each hour worked?',
    ogImage: 'og-productivity.png', ogAlt: 'The Public Purse: are we producing more for each hour worked?',
    script: 'js/page-productivity.js',
  },
  {
    file: 'rates.html', key: 'rates', nav: 'Interest rates', href: 'rates.html', icon: 'rates', group: true,
    title: 'Interest rates: what\'s happening to them? | The Public Purse',
    description: 'The cash rate, home loan rate and government bond yields in Australia, what is left after inflation, and how Australia\'s rates compare with other countries.',
    ogTitle: 'What\'s happening to interest rates?',
    ogImage: 'og-rates.png', ogAlt: 'The Public Purse: what\'s happening to interest rates?',
    script: 'js/page-rates.js',
  },
  {
    file: 'households.html', key: 'households', nav: 'Households', href: 'households.html', icon: 'households', group: true,
    title: 'Households: are they better off? | The Public Purse',
    description: 'Household income after inflation, growth for each person, saving, debt and home loan repayments in Australia, and how Australia compares with other countries.',
    ogTitle: 'Are households better off?',
    ogImage: 'og-households.png', ogAlt: 'The Public Purse: are households better off?',
    script: 'js/page-households.js',
  },
  {
    file: 'budget.html', key: 'budget', nav: 'Tax & spending', href: 'budget.html', icon: 'budget', group: true,
    title: 'Tax and spending: where does the money come from and go? | The Public Purse',
    description: 'Where Australia\'s federal government gets its money, what it spends it on, how tax has changed since 1970, and how tax and spending compare with other countries.',
    ogTitle: 'Where does the money come from, and where does it go?',
    ogImage: 'og-budget.png', ogAlt: 'The Public Purse: where does the money come from, and where does it go?',
    script: 'js/page-budget.js',
  },
  {
    file: 'trade.html', key: 'trade', nav: 'Trade & the dollar', href: 'trade.html', icon: 'trade', group: true,
    title: 'Trade and the dollar: are we selling more than we buy? | The Public Purse',
    description: 'Australia\'s exports and imports, the value of the Australian dollar, export and import prices, and the current account, compared with other countries.',
    ogTitle: 'Are we selling more to the world than we buy?',
    ogImage: 'og-trade.png', ogAlt: 'The Public Purse: are we selling more to the world than we buy?',
    script: 'js/page-trade.js',
  },
  {
    file: 'building.html', key: 'building', nav: 'Building & population', href: 'building.html', icon: 'building', group: true,
    title: 'Home building and population in Australia | The Public Purse',
    description: 'How many homes are being approved in Australia, whether homes are being built as fast as the population is growing, and how that compares with other countries.',
    ogTitle: 'Are homes being built as fast as the population is growing?',
    ogImage: 'og-building.png', ogAlt: 'The Public Purse: are homes being built as fast as the population is growing?',
    script: 'js/page-building.js',
  },
  {
    file: 'business.html', key: 'business', nav: 'Business', href: 'business.html', icon: 'business', group: true,
    title: 'Business investment and company insolvencies in Australia | The Public Purse',
    description: 'How much Australian businesses are investing, how many companies are becoming insolvent, and how that compares with other countries.',
    ogTitle: 'Are businesses investing and staying afloat?',
    ogImage: 'og-business.png', ogAlt: 'The Public Purse: are businesses investing and staying afloat?',
    script: 'js/page-business.js',
  },
  {
    file: 'life.html', key: 'life', nav: 'Quality of life', href: 'life.html', icon: 'life', group: true,
    title: 'Quality of life: how does Australia compare with the G7? | The Public Purse',
    description: 'Income, wealth, housing costs, work, health and more: how living standards in Australia compare with the G7 and other countries, using OECD figures.',
    ogTitle: 'How does life in Australia compare?',
    ogImage: 'og-life.png', ogAlt: 'The Public Purse: how does life in Australia compare?',
    script: 'js/page-life.js',
  },
  {
    file: 'explained.html', key: 'explained', nav: 'Explained', href: 'explained.html', icon: 'explained', phoneMore: true,
    title: 'Explained: what do these words mean? | The Public Purse',
    description: 'Plain-English explanations of gross debt, net debt, money supply, inflation and house prices, common questions, whether this level of debt is a problem, and every source and method.',
    ogTitle: 'Government debt and money, explained in plain English',
    ogImage: 'og-explained.png', ogAlt: 'The Public Purse: what do these words mean?',
    script: 'js/page-explained.js',
  },
];

// 24px line icons, drawn with currentColor so they follow the text colour.
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v11h5v-6h4v6h5V9"/>',
  debt: '<path d="M3 21h18"/><path d="M6 17V11"/><path d="M11 17V6"/><path d="M16 17v-8"/><path d="M21 17V4"/>',
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  money: '<ellipse cx="10" cy="6.5" rx="6.5" ry="3"/><path d="M3.5 6.5v4.5c0 1.7 2.9 3 6.5 3s6.5-1.3 6.5-3V6.5"/><path d="M3.5 11v4.5c0 1.7 2.9 3 6.5 3 1 0 2-.1 2.8-.3"/><circle cx="17" cy="16.5" r="4.5"/>',
  housing: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  jobs: '<rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2"/><path d="M3 12.5h18"/>',
  productivity: '<path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/>',
  rates: '<path d="M19 5 5 19"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  households: '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9.5" r="2.3"/><path d="M3 19.5v-1.2A4.3 4.3 0 0 1 7.3 14h2.4a4.3 4.3 0 0 1 4.3 4.3v1.2"/><path d="M16 14.5h1a4 4 0 0 1 4 4v1"/>',
  budget: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/><path d="M12 12H3"/>',
  trade: '<path d="M4 8h15"/><path d="m15 4 4 4-4 4"/><path d="M20 16H5"/><path d="m9 12-4 4 4 4"/>',
  building: '<path d="M4 20V9l6-5 6 5v11"/><path d="M8 20v-6h4v6"/><path d="M19 11v6"/><path d="M16 14h6"/><path d="M3 20h18"/>',
  business: '<path d="M4 20V8h10v12"/><path d="M14 12h6v8"/><path d="M7 12h1"/><path d="M10 12h1"/><path d="M7 16h1"/><path d="M10 16h1"/><path d="M3 20h18"/>',
  life: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M8 12h2l1.5-2.5L13.5 14l1-2H16"/>',
  links: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.2-1.2"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  explained: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20"/><path d="M9 8h7M9 11.5h5"/>',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/**
 * The menu. Wide screens: Home, Debt, World, Housing, Compare trends, an "Economy" list, Explained. Phones have
 * room for five tabs, so the same list is called "More" there and also holds Compare trends and Explained
 * (phoneMore). The list is a <details>, so it opens without JavaScript; js/menu.js only adds closing it.
 */
export function navHtml(current) {
  const icon = (k) => `<svg class="nav-icon" aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;
  const item = (p, cls = '') => `<li${cls ? ` class="${cls}"` : ''}><a href="${p.href}"${p.key === current ? ' aria-current="page"' : ''}>${icon(p.icon)}<span class="nav-label" data-text="${esc(p.nav)}">${esc(p.nav)}</span></a></li>`;
  const bar = (p) => `        ${item(p, p.phoneMore ? 'nav-wide' : '')}`;
  const group = PAGES.filter((p) => p.group);
  const more = PAGES.filter((p) => p.phoneMore);
  const here = (group.some((p) => p.key === current) ? ' is-here' : '') + (more.some((p) => p.key === current) ? ' is-here-phone' : '');
  const top = PAGES.filter((p) => !p.group);
  return [
    ...top.slice(0, -1).map(bar),
    `        <li class="nav-group"><details><summary class="nav-more${here}">${icon('more')}<span class="nav-label nav-wide" data-text="Economy">Economy</span><span class="nav-label nav-phone" data-text="More">More</span></summary>`,
    '          <ul>',
    ...group.map((p) => `            ${item(p)}`),
    ...more.map((p) => `            ${item(p, 'nav-phone')}`),
    '          </ul></details></li>',
    bar(top.at(-1)),
  ].join('\n');
}

export function headHtml(p) {
  const url = SITE + (p.file === 'index.html' ? '' : p.file);
  return [
    `<meta charset="UTF-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}">`,
    `<meta name="theme-color" content="#f8fafc" media="(prefers-color-scheme: light)">`,
    `<meta name="theme-color" content="#020617" media="(prefers-color-scheme: dark)">`,
    `<script>/* A stored theme choice, applied before the page is drawn (js/theme.js) */try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script>`,
    `<link rel="icon" href="favicon.svg" type="image/svg+xml">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="The Public Purse">`,
    `<meta property="og:title" content="${esc(p.ogTitle)}">`,
    `<meta property="og:description" content="${esc(p.description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE}${p.ogImage}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(p.ogAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="stylesheet" href="fonts/jetbrains-mono.css">`,
    `<link rel="stylesheet" href="css/site.css">`,
    `<script type="module" src="${p.script}"></script>`,
    `<script type="module" src="js/menu.js"></script>`,
    `<script type="module" src="js/theme.js"></script>`,
  ].map((l) => `  ${l}`).join('\n');
}

/** The Explained page's word list: one entry per explainer, grouped by topic. Text is filled in from explainers.json. */
export const GLOSSARY = [
  { id: 'words-debt', title: 'Debt', keys: ['gross-debt', 'net-debt', 'interest', 'pct-gdp', 'debt-per-person', 'debt-per-taxpayer', 'state-debt', 'debt-forecasts', 'debt-change', 'debt-maturing', 'unfunded-super', 'combined-debt'] },
  { id: 'words-money', title: 'Money supply in Australia', keys: ['au-currency', 'au-base', 'au-m1', 'au-m3', 'au-broad'] },
  { id: 'words-money-world', title: 'Money in other countries', keys: ['m2', 'm3', 'us-m2', 'ea-m3', 'gb-m4ex', 'jp-m3', 'cn-m2', 'ca-m2pp', 'nz-broad'] },
  { id: 'words-prices', title: 'Money and prices', keys: ['mp-inflation', 'mp-correlation', 'mp-why-up', 'mp-why-not', 'mp-delay', 'mp-pandemic', 'mp-research'] },
  { id: 'words-jobs', title: 'Jobs', keys: ['jb-unemployment', 'jb-youth', 'jb-under', 'jb-participation', 'jb-vacancies', 'jb-notcounted', 'jb-why'] },
  { id: 'words-productivity', title: 'Productivity', keys: ['pd-output', 'pd-unitcost', 'pd-ppp', 'pd-why', 'pd-slow'] },
  { id: 'words-rates', title: 'Interest rates', keys: ['rt-bond', 'rt-real', 'rt-why', 'rt-spread'] },
  { id: 'words-households', title: 'Households', keys: ['hh-income', 'hh-perperson', 'hh-saving', 'hh-debt', 'hh-repayments', 'hh-gap', 'hh-wealth', 'hh-energy', 'hh-feel', 'hh-risk'] },
  { id: 'words-budget', title: 'Tax and spending', keys: ['bg-balance', 'bg-receipts', 'bg-spending', 'bg-share', 'bg-headline', 'bg-deficit', 'bg-interest100', 'bg-rate', 'bg-ageing', 'bg-care'] },
  { id: 'words-trade', title: 'Trade and the dollar', keys: ['tr-balance', 'tr-dollar', 'tr-terms', 'tr-current', 'tr-falls', 'tr-why', 'tr-real'] },
  { id: 'words-building', title: 'Building and population', keys: ['bd-approvals', 'bd-homes', 'bd-spend', 'bd-built'] },
  { id: 'words-business', title: 'Business', keys: ['bz-invest', 'bz-insolvency', 'bz-why', 'bz-closed'] },
  { id: 'words-life', title: 'Quality of life', keys: ['li-income', 'li-wealth', 'li-housingLeft', 'li-housingStress', 'li-food', 'li-inequality', 'li-employment', 'li-youth', 'li-longHours', 'li-lifeExpectancy', 'li-deaths', 'li-score', 'li-old', 'li-space'] },
  { id: 'words-links', title: 'What moves together?', keys: ['xl-cause', 'xl-first', 'xl-allow', 'xl-delay', 'xl-changes'] },
  { id: 'words-housing', title: 'Housing', keys: ['hp-index', 'hp-average', 'hp-real', 'hp-nominal', 'hp-wages', 'hp-cpi', 'hp-why-up', 'hp-money', 'hp-cpi-why', 'hl-growth', 'hl-cash', 'hl-policy', 'hl-homeloan', 'hl-rates-why', 'hl-rates-whynot', 'hl-rates-reverse', 'hl-inflation-why', 'hl-inflation-whynot', 'hl-inflation-reverse', 'hl-money-why', 'hl-money-whynot', 'hl-money-reverse', 'hl-debt-why', 'hl-debt-whynot', 'hl-debt-reverse', 'hl-spending', 'hl-govdebt', 'hl-spending-why', 'hl-spending-whynot', 'hl-spending-reverse', 'hl-delay', 'hl-changes', 'hl-research'] },
];

export function glossaryHtml(explainers) {
  const out = [];
  for (const g of GLOSSARY) {
    out.push(`      <section class="words" id="${g.id}" aria-labelledby="${g.id}-h">`, `        <h3 id="${g.id}-h">${esc(g.title)}</h3>`, `        <div class="word-list">`);
    for (const k of g.keys) {
      const item = explainers.items[k];
      if (!item) throw new Error(`Glossary key ${k} is not in data/explainers.json`);
      out.push(`          <article class="word" id="term-${k}"><h4>${esc(item.title)}</h4><div data-explainer="${k}" data-mode="full"></div></article>`);
    }
    out.push(`        </div>`, `      </section>`);
  }
  return out.join('\n');
}

function replaceBlock(html, name, body, file) {
  const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
  if (!re.test(html)) throw new Error(`${file}: missing <!-- build:${name} --> block`);
  return html.replace(re, `$1\n${body}\n$2`);
}

/** Returns [{ file, before, after }] for every page. */
export function buildAll() {
  const header = read('partials/header.html').trimEnd();
  const footer = read('partials/footer.html').trimEnd();
  const explainers = JSON.parse(read('data/explainers.json'));
  return PAGES.map((p) => {
    const before = read(p.file);
    let after = replaceBlock(before, 'head', headHtml(p), p.file);
    after = replaceBlock(after, 'header', header.replace('{{nav}}', navHtml(p.key)), p.file);
    after = replaceBlock(after, 'footer', footer, p.file);
    if (p.key === 'explained') after = replaceBlock(after, 'glossary', glossaryHtml(explainers), p.file);
    return { file: p.file, before, after };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = buildAll();
  const changed = results.filter((r) => r.before !== r.after);
  if (process.argv.includes('--check')) {
    if (changed.length) {
      console.error(`Out of date: ${changed.map((r) => r.file).join(', ')}. Run: node scripts/build-pages.mjs`);
      process.exit(1);
    }
    console.log('All pages match the shared header, menu and footer.');
  } else {
    for (const r of changed) fs.writeFileSync(path.join(ROOT, r.file), r.after);
    console.log(changed.length ? `Updated ${changed.map((r) => r.file).join(', ')}` : 'No changes.');
  }
}
