# Plan: Australian Debt Clock, phases 1 to 3

What's there now: index.html (12KB), the 407KB tailwind.js, local JetBrains Mono fonts, no data files, no tests, no CI. Every figure, rate and state bar is hard-coded in index.html. The $774/sec interest rate and the 0.011 people/sec population rate are fixed too.

Setup
- Create branch `improve/data-design-compare` from main. Commit after each phase. No push or merge until you approve.
- Once you say go, copy this plan into tasks/todo.md and tick items off as I finish them (your CLAUDE.md asks for that).

Phase 1: data
- Check every VERIFY figure against its official source: MYEFO 2026-27 PDF, AOFM (looking for a gross debt figure newer than 27 Nov), Final Budget Outcome 2025-26, all eight 2026-27 state and territory budgets, ABS population, ATO taxpayers per state. Anything I can't confirm will show "Data unavailable" and go on your list.
- Add data/federal.json, data/states.json and data/population.json. Each figure gets value, unit, asAt, definition, source, sourceUrl and lastChecked.
- New clock engine (js/clock.js): rate = (forecast − actual) / seconds between them. Dates get explicit +10:00/+11:00 offsets. The clock stops at the forecast and shows a "data needs updating" notice once the forecast date passes. Interest and population use the same engine.
- Labels: "Per person", "Live estimate based on official figures", a plain net debt explainer, and "Last updated / Next official update / Source" beside each figure.
- Taxpayer counts come from actual ATO numbers for each state, replacing the flat 52%.

Phase 2: design
- Replace tailwind.js with a small hand-written css/site.css. That's simpler than adding a Tailwind build step.
- Fix the font-family typo. Headline uses clamp() sizing plus a fit-to-width check, tested from 320px to 1920px.
- State chart toggle (Total / Per person / Per taxpayer / % of state economy). Bars, values, sort order and heading all follow the toggle. % of GSP needs ABS state accounts.
- Amber or neutral palette, checked for WCAG AA. Respect prefers-reduced-motion. Screen readers get a static label that updates about once a minute, not every tick.

Phase 3: international comparison
- scripts/fetch-imf.mjs (Node, no dependencies) downloads all six IMF indicators and /countries and /groups, then filters to what we need. It writes data/imf.json with the IMF release name.
- The script works out any group the IMF doesn't publish (G20 = 19 members, debt-weighted by GDP; plus any missing group and measure), lists members with no data, and builds AUD per-person figures using one dated RBA exchange rate.
- Validation: required codes are present, and the 2026 values match your check list (AU 52.6, US 126.8, UK 102.0, G7 123.9, EU 83.6, EA 88.0). Large year-on-year jumps fail the run. On failure the old file is left untouched.
- .github/workflows/imf-monthly.yml: runs the script monthly and opens a PR. Write UPDATING.md for the manual AOFM and budget figures, unless I find a reliable machine-readable feed.
- UI: preset buttons, searchable country picker (up to 5, Australia always pinned), measure selector, sorted bar chart, line chart from 2000 with forecasts dashed, "Show members" with Australia's rank, neutral one-line summary, state saved in the URL, and "Compare" links only where the measures match. Inline SVG, no chart library.
- Visible note explaining 52.6% general government vs about 33% federal gross.

Tests and checks
- node --test unit tests: clock endpoints, state sorting and labels, every group×measure pair, and G20 and per-person results checked against a hand-worked example.
- Playwright (dev only): no console errors, no overflow at 320/390/768/1440px, keyboard pass, screenshots at 390 and 1440.

Stop after phase 3 with screenshots, an old-vs-new figure table and a list of anything I couldn't verify.

Questions for you
- Is a dev-only package.json with Playwright OK for tests and screenshots? Nothing gets added to the live site.

---
## Progress (23 Dec 2026)
- [x] Branch `improve/data-design-compare`
- [x] Phase 1: data in /data with full sourcing; clock = (forecast − actual) / seconds; stops + notice after forecast date; explicit offsets
- [x] Phase 1: federal figures verified against MYEFO 2026-27; six state budgets verified; ACT/NT "Data unavailable"
- [x] Phase 1: ABS population, ATO taxable individuals by state, ABS GSP, RBA rate verified
- [x] Phase 2: tailwind.js → css/site.css; font name fixed; headline fits 320–1920px; state toggle; amber not green; WCAG AA computed; reduced motion; no per-tick announcements
- [x] Phase 3: IMF pipeline + validation, monthly PR workflow, compare UI, URL state, members + rank, summary sentence, Compare links, UPDATING.md
- [x] Tests: 28 unit tests, 20 browser checks passing
- [x] Phase 4 approved (23 Dec 2026)
- [x] 4.1 What does this mean for me? (income share; nothing stored)
- [x] 4.2 Debt history chart 1970-71 to 2029-30 with GFC, COVID and changes of government
- [x] 4.3 Interest vs major spending areas (MYEFO Table B.1, same year/source)
- [x] 4.4 Explainers (figures from data/federal.json facts)
- [x] 4.5 Download image + Share (Save Snapshot was already removed in phase 2)
- [x] 4.6 Meta description, social image, favicon, sources.html
- [x] Shared line chart module (js/linechart.js) used by comparison and history

## Review
- Gross clock rate is now ~$952/s (was a fixed $2,790/s); it runs from $1,008.9b (4 Dec 2026) to $1,026b (30 Jun 2027).
- ACT and NT state net debt: supplied by the user from the budget papers on 23 Dec 2026 (sites block automated access), added on branch data/act-nt-net-debt. Not verified: AOFM figures newer than 4 Dec 2026 (site blocks automated access).
- IMF euro-area aggregate cannot be rebuilt from members (IMF basis differs); the page shows IMF's published value.
- Browser tests ran with locally extracted NSS/ALSA libraries (no root to install them).

---

# Money supply section (branch feature/money-supply, from main at 2d518fd)

## Plan
- [x] Check sources for keyless official downloads and reuse terms; confirm every VERIFY item
- [x] `data/money.json` built by `scripts/fetch-money.mjs` (+ `scripts/lib/money-build.mjs`), amounts in millions of local currency, per-country keep-last-good
- [x] IMF population series kept in `data/imf.json` for per-person figures (no second IMF download)
- [x] Extend the monthly workflow (same PR as IMF data; job goes red on any failed source)
- [x] Section below the debt sections: lead line, measure switch, headline (growth, % GDP, per person, total, month), nested diagram, growth chart since 2000 with breaks
- [x] Comparison: growth / % GDP / per person AUD, latest common month, local names, groups side by side with no total
- [x] Shared explainer component (`js/explainer.js`, `data/explainers.json`) for every money measure and every debt statistic; common questions
- [x] Sources page table, UPDATING.md, README
- [x] Tests: explainers complete and < 120 words, hand-worked AU and US, units, US M2 Oct 2026, parsers, validation; browser checks at 320/390/768/1440, keyboard, touch

## Review
- Unit tests 56/56, browser checks 39/39.
- VERIFY results: BoE LPMVWYW is NOT M4ex (it is the UK estimate of EMU M2); M4ex is RPMB53Q / RPMB56Q (Bankstats A2.2.3). BoJ M3: MAM1XAM3M3MO / MAM1YAM3M3MO via the BoJ API. Canada: M2++ (gross), the only broad measure on the Bank of Canada's key variables page. China: English PBoC table stops at Oct 2025, so unavailable. NZ: RBNZ blocks automated access, so unavailable. Australian M1 break is at April 2002 (redefined July 2019 and revised back to April 2002). China M1 break January 2025 confirmed from the PBoC table note.
- US M2 is taken from the Federal Reserve's own H.6 download, not FRED, because FRED's terms prohibit storing its data. October 2026 = $23,532.1b (spec said ~$23,532.8b; revised).

---

# Does more money mean higher prices? (branch feature/money-prices, from main at 8b71c76)

## Plan
- [x] Check BIS consumer prices access and terms (API 503, bulk zip works; reuse allowed with citation)
- [x] Extend `scripts/fetch-money.mjs`: full money growth history, inflation (BIS; ABS quarterly CPI for Australia), real GDP, IMF PCPIPCH cross-check -> `data/money-prices.json`, per-country fallback
- [x] `js/money-prices.js`: quarterly pairs, delay, Pearson on growth rates, labels, 40-quarter minimum, all five delays, without 2020-23, compare-all over shared years, verdict wording
- [x] Section below money supply: picker, verdict + causation line, meter, one-axis two-line chart (dashed money), dots view, data tables + CSV, compare-all with mini charts and dots chart, URL state
- [x] Seven question explainers via the shared component (new `body` variant)
- [x] Sources page method section, UPDATING.md, workflow file list
- [x] Tests: hand-worked correlation and delay, direction, missing/too few/flat/negative, verdict matches number, IMF 2022, browser checks

## Review
- Unit tests 80/80, browser checks 50/50.
- 2022 inflation matches the IMF for all seven within 0.1 points (China 1.9 vs 2.0, rounding).
- The UK money series (M4ex) starts in 2010, so the compare-all shared years start in mid-2010.

---

# Plan: five pages (branch redesign/five-pages)

Stage 1: menu, pages, Home
- [x] Baseline: old page 24.9 screens at 390px, 15.0 at 1440px; 163 controls (incl. links and summaries); 29 explainer buttons. Old page kept at tests/fixtures/old-index.html for the inventory test.
- [x] Shared head, header, menu and footer from partials/ via scripts/build-pages.mjs (menu in the HTML; drift test)
- [x] Five pages; each section moved, nothing removed (inventory test: every old id is on a new page)
- [x] Phone menu: fixed bottom bar, five tabs; desktop: sticky top bar; current page bold, underlined, aria-current
- [x] "On this page" links on Debt, Money & prices, Explained
- [x] Home: clock + per person sentence + as-at line; four tiles labelled Federal only / All levels of government; calculator; three generated finding cards; small Share/Download
- [x] Split app.js into page-*.js; each page loads only its data (unit + browser test)
- [x] Old links: legacy.js (pure, tested) + Home guard; location.replace so Back isn't trapped; plain Home never redirects
- [x] Each page writes only its own settings to the URL
- [x] sources.html forwards to explained.html#sources (JS keeps sections; meta refresh without JS)
- [x] Per-page canonical, description, og tags and preview images
- [x] Browser checks pass (104), unit tests pass (103); every figure matches main (tests/tools/compare-main.mjs); Stage 1 screenshots sent
- Stage 1 result: Home 3.8 screens at 390px (limit 4), 2.1 at 1440px (target about 2). Debt 7.5/4.8, World 2.6/1.9, Money & prices 13.6/8.0, Explained 35.6/23.6 (mostly the "Every figure" tables; Stage 2 folds them into Details).

Stage 2 (after approval)
- [x] Section order: finding, chart/number, controls, closed "Details and sources"
- [x] Findings generated from data and updated with controls; every version tested
- [x] Info buttons (44px, "What is net debt?") replacing "What does this mean?"; link to Explained entry
- [x] Fewer choices: comparison presets + More options; inflation delay/growth under More options with delay always stated; money explainer for the selected measure only
- [x] Type scale, spacing, left alignment, colour roles, contrast check
- [x] Pandemic wording rule (compare numbers, < 0.1 = little difference; "most of this link" only if same direction and at least halves)
- [x] Money measure selector fits at 320px; even gaps

Stage 2 review
- Findings: js/findings.js (pure), every version in tests/findings.test.mjs; full list from tests/tools/findings-list.mjs.
- Pandemic rule: pandemicSentence() in js/money-prices.js. One case beyond the spec: if the correlation without 2020-23 drops below 0.2 (no label), it says "there is no clear link" rather than "reverses" for a tiny flip in sign (the old synthetic test case: 0.99 to -0.04).
- Content list: tests/tools/inventory.mjs (nothing missing); retired ids and reasons in tests/fixtures/moved.mjs.
- Checks: unit 113/113; browser suite (see final run); compare-main: every figure matches main; only the pandemic sentence differs, plus the money method note now sits in Details (same text).
- Page lengths (390 / 1440 screens): Home 3.8/2.1, Debt 6.8/4.8, World 2.4/2.0, Money & prices 8.1/5.6 (was 13.6/8.0), Explained 32.1/16.3 (every explainer open by design).


---

# Housing: "Have house prices outrun everything else?" (branch feature/housing)

## Plan (approved 25 Dec 2026: separate Housing page; average home price shows "Data unavailable"; OECD income and rent measures left out until confirmed)
Placement: Money & prices is already 5.6 desktop screens with everything closed; this section adds about 3, so a separate Housing page (housing.html, sixth menu item).

Data, checked 25 Dec 2026:
| Series | Source / code | Real coverage | Quarterly conversion |
|---|---|---|---|
| House prices, before / after inflation | BIS WS_SPP Q.AU.N.628 / Q.AU.R.628 (index 2010=100; y/y is 771, not 368) | 1970-Q1 to 2026-Q3. Breaks: 1986-Q3, 2003-Q3, 2022-Q1. From 2022-Q1 all dwellings, whole country (not eight cities); 2003-Q3 to 2021-Q4 eight cities (ABS RPPI). Sources: CoreLogic, ABS, REIA | Already quarterly (BIS averages months) |
| Consumer prices | ABS CPI via RBA G1 GCPIAG | 1922-Q2 to 2026-Q3 | Quarterly |
| Wages | ABS Wage Price Index, total hourly rates excl. bonuses, SA (ABS index; fallback RBA H4 GWPIQP chained) | 1997-Q3 to 2026-Q3 | Quarterly |
| Money supply | RBA D1 DGFABMM (official monthly broad money growth), chained into an index; avoids the July 2019 break in the totals | Aug 1976 to Nov 2026 | Last month of each quarter |
| Average home price | ABS Total Value of Dwellings | Not verified: ABS site down 25 Dec 2026; reuse of CoreLogic-based figures unclear | Quarterly |
| Price to income / price to rent | OECD Analytical house price indicators HPI_YDH / HPI_RPI | AUS income 1970-Q1 to 2026-Q3; rent 1972-Q3 to 2025-Q3. Ends vary by country (US rent 2024-Q4) | Quarterly |
Earliest quarter all four main lines share: 1997-Q3 (wages start).
Groups: no BIS or OECD figure for G7, G20 or EU, so members side by side with Australia's rank. BIS has all G7 and all 27 EU members; G20 lacks Argentina and Saudi Arabia.

Steps
- [x] scripts/fetch-housing.mjs (+ lib/housing-build.mjs) → data/housing.json; keep last good per series; record source, code, units, coverage, latest quarter, retrieved; add to monthly Action and UPDATING.md
- [x] js/housing.js (pure: rebase, growth, compound growth, common end quarter, rank) + findings in js/findings.js
- [x] Section: finding → main chart (four lines, toggles, direct labels, start-year choice, start date, cautions) → average price + states → country comparison → Details and sources
- [x] Explainers (7 measures + 3 questions) in data/explainers.json, shown on Explained
- [x] URL settings; tests (unit + browser); screenshots and review lists for approval

## Review (housing)
- Full review for approval: tasks/housing-review.md (findings per start year, G7 and New Zealand tables, every sentence and explainer, sources and terms, what could not be verified).
- Reused: page builder and menu, line chart (new optional endLabel), info-button explainers, Details and sources, findings module, update downloader (moved to scripts/lib/download.mjs), monthly Action, UPDATING.md. The World page's country search moved to js/combo.js and is shared.
- Phone menu: six tabs fit at 320px. Tablets (720 to 1023px) now show the short "Money" label, as phones do, so the bar does not scroll sideways at 768px.
- Checks: unit 146/146 (33 new in tests/housing.test.mjs); browser 129/129 (housing: start year and toggles by keyboard, shared link, groups, search by keyboard, touch, no overflow at 320/390/768/1440/1920); every figure on the other pages matches main (tests/tools/compare-main.mjs, now works with the multi-page main); build --check passes.
- Page lengths (390 / 1440 screens): Housing 6.8 / 4.8; Money & prices unchanged at 8.1 / 5.6.
- For the owner to check later: UPDATING.md, "Still to verify" → "Housing".


---

# "What moves with house prices?" (branch feature/house-links)

## Plan (awaiting approval)
Placement: the Housing page and six-tab menu already exist (PR #7, merged). The tool goes on housing.html below the country comparison; existing housing links and settings (hs, hl, hy, hm, hc) are untouched. New settings get their own keys.

Shared code: correlation, strength labels, delay pairing, pandemic rule and quarter helpers move from js/money-prices.js to js/link.js; money-prices.js uses them. A snapshot of every money-and-prices result (all countries x periods x delays x switches) is taken before the move and must match exactly after it.

Data checked 25 Dec 2026 (house price growth: BIS, 12-month growth from 1971-Q1 for Australia):
| Measure | Australia | Other countries |
|---|---|---|
| Interest rates | Cash rate target, RBA F1.1 FIRMMCRT, monthly averages -> quarterly average, from 1990-Q4 (target began Aug 1990). Today's rate from RBA A2: 4.85% since 4 Nov 2026 (unchanged 8 Dec). Advertised home loan rate: RBA F5 FILRHLBVS, from 1959 | BIS WS_CBPOL daily -> quarterly average. 48 economies. US = midpoint of the target range (BIS). Euro members use the ECB rate from 1999 (national rates before; no change calculated across 1999). Missing: Bulgaria. Argentina ends Jun 2025, India Sep 2026 |
| Inflation | ABS CPI (RBA G1), 12-month | BIS WS_LONG_CPI (already downloaded monthly); proposed: all economies, not only the 8 now stored |
| Money supply | RBA D1 broad money growth, from 1977-Q3 | data/money-prices.json: US 1960, euro area 1981, UK 2010-Q2, Japan 1998, Canada 1969. Euro members share euro area M3. Missing: China, NZ and every other country (no source on the site) |
| Government debt (stage 2) | Federal gross % GDP, data/history.json, 1970-71 to 2025-26 actual | IMF, all levels of government (see decision) |
| Government spending (stage 2) | Federal payments % GDP, MYEFO 2026-27 Table E.1, 1970-71 to 2025-26 actual (estimates from 2026-27 excluded) | IMF Public Finances in Modern History "exp", to 2024 (Australia 38.9% in 2024, matches) |

Stage 1: shared code; data/house-links.json via scripts/fetch-house-links.mjs (monthly Action; RBA A2 also checked so the cash rate updates after each meeting); measure picker (3 quarterly measures), two linked charts, finding, controls, More options, delays table, pandemic check, rate periods table, country comparison; explainers; tests. Stop and show.
Stage 2: debt and spending (yearly), five-at-a-glance, links from other pages. Stop and show.

## Stage 1 (done, 25 Dec 2026; awaiting review)
- [x] Snapshot of money-and-prices results; shared code moved to js/link.js; results identical
- [x] data/house-links.json and scripts/fetch-house-links.mjs (monthly Action + weekly cash rate check)
- [x] Measure picker, two linked charts, finding, controls, More options, every-delay table, 2020 to 2023 check
- [x] Rate periods table (Australia) with a written rule
- [x] Country comparison (shared picker with the house price comparison)
- [x] Explainers (16 new), Explained page, sources, UPDATING.md
- [x] Tests: 170 unit, all browser checks; every figure on other pages matches main
- Review: tasks/house-links-review.md

## Stage 2 (done, 25 Dec 2026; awaiting review)
- [x] Government debt and spending (yearly): federal for Australia (history.json; MYEFO 2026-27 Table E.1 -> data/federal-payments.json), IMF "d" and "exp" (all levels) for the comparison
- [x] Yearly delays (same year / 1 / 2 years), 25-year minimum, financial years matched to the June quarter, estimates dashed and never used
- [x] All five at a glance (fixed order, same years, 1-year delay, chance note, small charts without labels when too few years)
- [x] "Compare with house prices" links on Money (money supply, inflation), Debt (history, interest vs spending) and World (debt, with the countries chosen)
- [x] Explainers (8 new), Explained page, sources, UPDATING.md
- [x] Tests: 179 unit, 153 browser checks; every figure on other pages matches main
- Review: tasks/house-links-review-stage2.md

# IMF coverage and reporting years (29 Dec 2026, branch feature/imf-coverage)

- [x] `data/imf-coverage.json` from the full IMF file (`scripts/update-imf-coverage.mjs`), with reporting years from the World Economic Outlook notes
- [x] Label central-government-only figures; replace the note that said "all levels of government for every country"
- [x] No yearly change calculated across a switch from central government to all levels
- [x] India and Hong Kong matched to the March quarter, Thailand to the September quarter
- [x] Fix: Australia's small charts in the debt and spending comparison were drawn from the federal figures, not the IMF ones
- [x] UPDATING.md: point 4 answered, manual update steps, remaining assumptions
- [x] Browser checks can run in parts (`--part=`)

## Review
- The full IMF file's figures match the site's for every country and year.
- 277 of 1,272 results change; every one is listed in `tasks/imf-coverage-review.md`. Colombia, Peru, Thailand and South Africa now show "Too little data" since 2000 with a 1-year delay (24 usable years, 25 needed).
- Not changed: the World page also says its figures cover all levels of government "for every country". The World Economic Outlook notes say Hong Kong, Morocco and South Africa's debt are central government only.

# World page coverage wording (30 Dec 2026, branch docs/world-coverage-wording)

- [x] Check every country's coverage in the IMF's October 2026 file
- [x] Correct the World page (note, basis text, house-link note, page description), its share image and the Explained page
- [x] UPDATING.md: re-check with each new World Economic Outlook

## Review
- The earlier note above named only Hong Kong, Morocco and South Africa. The full check found 100 of 196 countries with no state or local government listed. Australia and all G7 countries are fully covered.
- Wording only: no figure changes.

# Jobs, productivity, interest rates and "What moves together?" (approved 30 Dec 2026)

Decisions: phone menu is Home, Debt, Housing, Links and More, with an "Economy" group on wide screens; the link tool covers other countries as well as Australia; stage 4 includes every suggested feature. Each stage is its own branch and pull request; approval before every push and merge. The site never says one thing causes another.

## Stage 1: data (branch feature/economy-data)
- [x] `scripts/fetch-economy.mjs` and `scripts/lib/economy-build.mjs` -> `data/economy.json`
- [x] Checks on range, jumps, revisions and end dates; bad downloads keep the last good figures
- [x] Monthly update on the 20th (`economy-monthly.yml`)
- [x] Tests, UPDATING.md
- Review: 29,788 stored figures compared with the raw downloads by a separate script, no differences. No page uses the file yet, so nothing visible changes.

## Stage 2: pages
- [x] Jobs, Productivity and Interest rates pages
- [x] New menu (phone: five items with More; wide: Economy group). World keeps its phone tab until the Links page exists in stage 3
- [x] Explainers, sources, Home cards, share images

## Stage 3: "What moves together?"
- [x] Pair view for Australia and other countries, on the shared maths in `js/link.js` (house price pairs give exactly the Housing page's results)
- [x] Overview grid; pairs linked by arithmetic blocked with a reason
- [x] "Clues about cause" panel: which moved first, does it hold up, could something else explain it, reasons with official sources
- [x] List of every result for review before it goes live: `tasks/links-review.md` (written by `tests/tools/links-review.mjs`); reviewed by the site owner on 30 Dec 2026

## Stage 4: all suggested features
- [x] Living standards (Households page)
- [x] Household debt (Households page)
- [x] Tax and spending (`budget.html`)
- [x] Trade and the dollar (`trade.html`)
- [x] Home building and population (`building.html`; migration waits for the ABS site)
- [x] Business investment (`business.html`)
- [x] Inequality and energy prices (Households page), business insolvencies (`business.html`): all from the OECD

## Exchange rates from the BIS (31 Dec 2026)
- [x] World and Money & prices: per-person amounts converted at BIS rates, not RBA Table F11.1 (WM/Reuters)
- [x] `scripts/fetch-fx.mjs` for the World page rate; the monthly update uses month-end rates
- [x] Review: 182 rates rechecked independently; no other figure changed

## Quality of life page (1 Jan 2027)
- [x] Data script with checks, and a monthly update (`scripts/fetch-life.mjs`, `life-monthly.yml`)
- [x] Page `life.html`: table of 11 measures for Australia and the G7, and each measure in detail
- [x] Menu, Home card, explainers, sources and share image
- [x] Separate recheck of every stored figure against the OECD files: 11,577 checked, no differences
- [x] All tests, then screenshots for approval

## Improvements, stage 1: data fixes (2 Jan 2027)
- [x] Headline cash balance beside the underlying one on `budget.html`, from MYEFO Table E.2
- [x] Calculator: federal share from income tax and levy, state share per person, no combined total
- [x] Debt headline reports the peak; interest clocks labelled as estimates
- [x] State chart opens on per person; "Everything else" added to the spending chart on `debt.html`
- [x] All tests, then screenshots for approval

### Review
- MYEFO Table E.2 reread separately: 300 figures, no differences. Tax checked against a second version at 2,190 incomes.
- Against `main`, only the spending chart, the calculator and its assumptions differ, as intended (plus the default state view and the new wording).
- The browser checks found a broken MYEFO link in the calculator's assumptions. Fixed, with a check added.

## Improvements, stage 2: navigation and usability (2 Jan 2027)
- [x] Phones: World in the bottom menu; "Compare trends" (was Links) under More, same address
- [x] World: country, measure and year above the chart
- [x] Home cards grouped: Government, Households, Economy
- [x] Average home price section and its link hidden while there are no figures
- [x] Headlines shortened; detail moved to the line below (`node tests/tools/headline-words.mjs 15` lists the long ones)
- [x] All tests, then screenshots for approval

### Review
- 247 unit tests and 340 browser checks pass; every existing figure compared with `main` matches.
- The checks found the longer "Compare trends" label pushed the menu 9px past the edge at 720px wide. Fixed.
- Two headlines stay above 16 words (`hl-finding`, `lk-finding`): their hedging ("only slightly", "on average") is part of the meaning.

## Improvements, stage 3: visual design (2 Jan 2027)
- [x] Federal gross debt chart under the Home clock, forecasts dashed
- [x] Small charts on eight Home cards, using data Home already loads
- [x] Separate colours for debt and for Australia on every chart, checked for contrast and colour blindness
- [x] Light theme that follows the device, with a switch in the header
- [x] All tests, then screenshots for approval

### Review
- 258 unit tests and 394 browser checks pass; every existing figure compared with `main` matches.
- A new check reads every visible word on all 16 pages in both themes: all have at least 4.5:1 contrast.
- Found and fixed along the way: the header button made the page 21px too wide at 768px; "United Kingdom" was cut off on the World chart; "Brighter means closer" was wrong in the light theme.
- No extra data is downloaded. Home loads about 8 KB more script before compression (`js/sparks.js`, `js/theme.js`).

## Improvements, stage 4: new metrics (2 Jan 2027)
- [x] Debt: past forecasts by Budget and MYEFO; what changed debt; bonds maturing; public service super; federal and state debt together; credit rating sentence
- [x] Tax and spending: interest per $100 received; average rate and growth; ageing; health, aged care and NDIS
- [x] Jobs: youth unemployment; underemployment marked unavailable
- [x] Monthly borrowing download, explainers, sources, tests, `UPDATING.md`
- [x] All tests, then screenshots for approval
- [ ] Youth unemployment history before August 2026: the OECD's server refused the download on 2 Jan 2027
- [ ] Underemployment: add once the ABS site is back (4 January 2027); check its terms first

### Review
- 268 unit tests and 416 browser checks pass; every existing figure compared with `main` matches.
- Every stored forecast was found again in the text of its source document, and bond totals by year matched a second way of reading the AOFM files.
- Removed before approval: two explainer sentences that stated a cause or a fact with no official source.

## Advertised home loan rate hidden (2 Jan 2027)
- [x] Figures removed from the pages, `data/house-links.json` and the monthly download; old links say "Data unavailable"
- [x] Reserve Bank credits give the year, as its copyright notice asks
- [x] All tests, then screenshots for approval
- [ ] Canstar's answer (site owner to email); restore or replace the rate after that (see `UPDATING.md`, "Still to verify", point 6)
