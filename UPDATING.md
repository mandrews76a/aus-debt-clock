# Updating the figures

Every figure lives in `/data`. The page reads it at load time. Nothing in the pages (`index.html`, `debt.html`, `world.html`, `money.html`, `housing.html`, `explained.html`) or `js/` holds a figure.
After editing, run `npm test` (and `npm run test:browser` if you have Playwright), then check the page locally with `npm run serve`.

Each figure needs: `value`, `unit`, `asAt` (and `asAtTime` with an explicit `+10:00`/`+11:00` offset for clock end points), `definition`, `source`, `sourceUrl`, `lastChecked`.
**If a figure cannot be confirmed from the official source, set its `value` to `null`.** The page then shows "Data unavailable".

## Automated: IMF international data (`data/imf.json`)
- A GitHub Action (`.github/workflows/imf-monthly.yml`) runs `node scripts/fetch-imf.mjs` monthly and opens a pull request if the data changed.
- It fails, and changes nothing, if data is missing or a value moves implausibly (limits are in `scripts/lib/imf-build.mjs`).
- One-off setting: in GitHub, Settings → Actions → General, tick **"Allow GitHub Actions to create and approve pull requests"**.
- When the IMF publishes a new World Economic Outlook (April and October), the exact check values in the tests are skipped automatically. Look over the new numbers before merging, then update `CHECKED_RELEASE` and the values in `tests/imf.test.mjs`. Also re-check the wording about which levels of government are covered (`world.html`, `js/compare-ui.js`, `explained.html`) against the full Excel file: columns `FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION` and `METHODOLOGY_NOTES`. In October 2026, 100 of the 196 countries listed no state or local government. In the G20 that was Saudi Arabia and Mexico; the notes also say debt is central government only for Argentina and South Africa.

## Automated: money supply (`data/money.json`)
- The same monthly Action runs `node scripts/fetch-money.mjs` and puts any change in the same pull request as the IMF data.
- Every amount is stored in **millions of the country's own currency**. The script converts each source's unit and checks it (RBA publishes $ billion, the Fed $ billion, the Bank of Japan 100 million yen, the others millions).
- Each country is updated separately. If a source fails, or its numbers fail a check (unit error, implausible growth, a revision over 5%, data more than 6 months old), that country **keeps its last good figures**. They are marked stale and the page shows their month. The job then goes red so you notice. Limits are in `scripts/lib/money-build.mjs`.
- If Node cannot reach a server, the script tries `curl` once before giving up.

| Country | Measure | Money source (series) | GDP source |
|---|---|---|---|
| Australia | Currency, Money base, M1, M3, Broad money | RBA Table D3 (DMACS, DMAMMB, DMAM1S, DMAM3S, DMABMS); official growth for M3 and broad money from Table D1 (DGFAM312, DGFABM12) | RBA Table H1, GGDPECCPGDP ($ million per quarter: summed) |
| United States | M2 | Federal Reserve H.6 Data Download Program, H6/H6_M2/M2.M (the same data as FRED M2SL; FRED's terms do not allow storing its data, so the Fed's own download is used) | BEA NIPA flat file, A191RC (annual rate: averaged) |
| Euro area | M3 | ECB BSI.M.U2.Y.V.M30.X.1.U2.2300.Z01.E; official growth BSI.M.U2.Y.V.M30.X.I.U2.2300.Z01.A | Eurostat namq_10_gdp, EA21, current prices, seasonally adjusted (summed) |
| United Kingdom | M4ex | Bank of England RPMB53Q (level), RPMB56Q (official 12-month growth) | ONS YBHA (£ million per quarter: summed) |
| Japan | M3 | Bank of Japan API, MAM1XAM3M3MO (level), MAM1YAM3M3MO (official growth) | Cabinet Office (ESRI) latest quarterly release, nominal seasonally adjusted at annual rate (averaged); the script finds the newest release from the ESRI index page |
| Canada | M2++ (gross) | Bank of Canada Valet, V41552801 | Not available: Statistics Canada blocks automated downloads |
| China | M2 | Not available: the PBoC's English Money Supply table stops at October 2025 | – |
| New Zealand | Broad money | Not available: the RBNZ website blocks automated downloads | – |

Exchange rates for "per person in AUD" come from the BIS (end of each month; `scripts/lib/fx-build.mjs`). The BIS gives each currency for one US dollar, so one is divided by the other. **Do not go back to RBA Table F11.1:** its rates come from WM/Reuters (see "Trade and the dollar"). Population comes from the IMF data (`population` series in `data/imf.json`) and, for Australia, `data/population.json`.

To add China, New Zealand or Canada's GDP later, add a builder in `scripts/fetch-money.mjs`, check the units against the source, and remove the entry from `UNAVAILABLE` (or the `gdpUnavailable` note).

Series breaks shown on charts are listed in `BREAKS` in `scripts/fetch-money.mjs`. Check each against the source's own notes before adding one.

## Automated: money and prices (`data/money-prices.json`)
- Built by the same script (`scripts/fetch-money.mjs`) in the same monthly run, from the downloads it already makes plus four more: the BIS consumer prices bulk file, RBA Table G1, Eurostat real GDP and ONS ABMI. Changes go in the same pull request.
- Everything is quarterly. Money: each country's official 12-month growth rate (calculated from totals for the US and Canada) in the last month of each quarter. Inflation: the change in the quarterly average price index from a year earlier. Real GDP: the change from the same quarter a year earlier.
- Each country is updated separately. If its money or inflation download fails, or a check fails (implausible values, fewer than 40 quarters, latest quarter more than a year old), it keeps its last good figures, marked stale, and the job goes red.
- The BIS API was returning errors in December 2026, so the bulk zip file is used (`https://data.bis.org/static/bulk/WS_LONG_CPI_csv_flat.zip`). If BIS moves it, update `URLS.bisCpi`.
- Cross-check: the file also stores annual average inflation from the BIS data and the IMF's PCPIPCH for eight economies. The tests check 2022 against the IMF.
- The calculations (correlation, delays, verdict wording) are in `js/money-prices.js`, and the method is explained on the Sources page.

| Country | Money growth (series) | Inflation (series) | Real GDP (series) |
|---|---|---|---|
| Australia | RBA D1 DGFABM12 (official, from 1977) | ABS CPI, quarterly, from RBA Table G1 (GCPIAG). Used instead of the BIS monthly series, which the BIS interpolates from quarterly data | RBA H1 GGDPCVGDP |
| United States | Calculated from Fed H.6 M2 | BIS WS_LONG_CPI M.US.628 (BLS CPI) | BEA A191RX |
| Euro area | ECB official M3 growth | BIS WS_LONG_CPI M.XM.628 (Eurostat HICP, checked against Eurostat's own figures) | Eurostat namq_10_gdp EA21 CLV20_MEUR SCA |
| United Kingdom | Bank of England RPMB56Q (from 2010) | BIS WS_LONG_CPI M.GB.628 (ONS CPI) | ONS ABMI |
| Japan | Bank of Japan MAM1YAM3M3MO | BIS WS_LONG_CPI M.JP.628 | ESRI gaku-jk (real, seasonally adjusted) |
| Canada | Calculated from Bank of Canada V41552801 | BIS WS_LONG_CPI M.CA.628 | Not available: Statistics Canada blocks automated downloads |
| China, New Zealand | Not available (see above) | BIS data exists, but there is no money data to compare | – |

Credit: "Sources: National sources; BIS long consumer prices database, www.bis.org/statistics/cp.htm." (the BIS's requested citation; reuse is allowed if the BIS is cited, under https://data.bis.org/help/legal).

## Automated: housing (`data/housing.json`)
- The same monthly Action runs `node scripts/fetch-housing.mjs` and puts any change in the same pull request. The BIS usually refreshes house prices in the last week of each month, so the run on the 3rd picks them up; the ABS and RBA figures are quarterly.
- Everything is quarterly. Each Australian line and each country is checked separately (implausible moves, revisions over 10% after rescaling, latest quarter more than a year old). One that fails **keeps its last good figures**, marked stale with the date, and the job goes red. Limits are in `scripts/lib/housing-build.mjs`.
- Each Australian line records its source, series code, units, coverage, method, latest quarter and download date. Countries are stored from 1970 onwards.
- The calculations (rebasing, growth, compound growth, common end quarter, rank) are in `js/housing.js`; the generated sentences are in `js/findings.js`.

| Line | Source (series) | Coverage | How it is made quarterly |
|---|---|---|---|
| House prices, Australia | BIS WS_SPP Q:AU:N:628 (before inflation, 2010 = 100) | 1970 onwards. Breaks: 1986-Q3, 2003-Q3, 2022-Q1 (`AU_BREAKS` in the script). From 2022 the whole country; 2003 to 2021 the eight capital cities | Quarterly as published |
| Consumer prices | ABS CPI, RBA Table G1 GCPIAG | 1922 onwards | Quarterly as published |
| Wages | ABS Wage Price Index quarterly change, RBA Table H4 GWPIQP, linked into an index | September quarter 1997 onwards | Quarterly; linked from official % changes |
| Money supply | RBA Table D1 DGFABMM (official monthly broad money growth), linked into an index | August 1976 onwards | Value in the last month of each quarter |
| Other countries | BIS WS_SPP Q:XX:R:628 (after inflation) and Q:XX:N:628 (before inflation) | 57 economies plus the euro area | Quarterly as published |

- BIS bulk file: `https://data.bis.org/static/bulk/WS_SPP_csv_flat.zip` (the BIS API was returning errors in December 2026). The 12-month change series end in 771, not 368; they are not used.
- Groups (G7, G20, EU) take their members from the IMF groups in `data/imf.json`, the same lists the World page uses. Neither the BIS nor the OECD publishes a figure for these groups, so members are shown side by side. Never add a calculated average.
- What each country's series covers is in `data/housing-coverage.json`, copied by hand from the BIS documentation (`https://www.bis.org/statistics/pp_selected_documentation.pdf`, last updated 31 July 2026). Re-check it when the BIS updates that document.
- The average home price (`dwellings` in `data/housing.json`) is not filled in: see "Still to verify". When it is, set `status` to `ok` and add `quarter`, `mean`, `changeQuarter`, `changeYear`, `preliminary`, `states` (`[{ name, mean }]`), `source` and `sourceUrl`; the page then shows it.
- Credit: "Source: Bank for International Settlements (BIS), Selected residential property prices; national sources." Reuse is allowed if the BIS is cited, the use does not imply endorsement, and the data adds no extra charge to users (https://data.bis.org/help/legal).

## Automated: what moves with house prices (`data/house-links.json`)
- `node scripts/fetch-house-links.mjs` runs in the monthly Action (after the housing step, because it reads the list of economies from `data/housing.json`) and also **every week** in `.github/workflows/cash-rate-weekly.yml`, so a new cash rate decision reaches a pull request within a week of each Reserve Bank meeting.
- Each series is checked on its own: rates outside −2% to 150% from 2000 (Brazil, Croatia and Russia had genuine official rates far above that in the hyperinflation years, so earlier years are only checked against the last good file), revisions over 0.25 points, inflation revisions over 1 point. One that fails **keeps its last good figures**, marked stale, and the job goes red. Helpers are in `scripts/lib/house-links-build.mjs`; calculations and wording in `js/house-links.js`; shared correlation code in `js/link.js`.
- House prices come from `data/housing.json` and money supply from `data/money-prices.json`; neither is downloaded again.
- **Government debt and spending (country comparison)** also come from this script: IMF Public Finances in Modern History, indicators `d` (gross public debt) and `exp` (government expenditure), % of GDP, from the DataMapper API (`https://www.imf.org/external/datamapper/api/v1/d` and `/exp`). Stored from 1960 as yearly series. 53 of the 58 economies; missing: Lithuania, Malta, Serbia, Singapore (no figures in the database) and the euro area (no aggregate). The database holds actual figures only (no projections). Which years cover central government only, and which countries' years are not calendar years, is in `data/imf-coverage.json` (updated by hand, see the manual table): no change is calculated across a switch from central government to all levels, and each year is matched with house price growth to the quarter it ends in (December for most). Checks: values 0 to 400, revisions over 5 points. The IMF updates it about once a year (last: December 2025); the monthly run picks up a new release.
- **Australia's own debt and spending view** is federal only: debt from `data/history.json` (gross debt, % of GDP, actual rows only) and payments from `data/federal-payments.json`. Both are financial years, matched with house price growth to the June quarter. Estimates are drawn dashed and never used in a result.

| Series | Source | Coverage | How it is made quarterly |
|---|---|---|---|
| Cash rate target | RBA Table F1.1 FIRMMCRT | December quarter 1990 onwards (the target began in August 1990) | Average of the three monthly averages |
| Today's cash rate and decisions | RBA Table A2 ARBAMPCNCRT | Every decision since January 1990; before August 1990 a target range, whose middle is used | Not averaged: shown on its own |
| Advertised home loan rate | Hidden | None | See "Still to verify", point 6 |
| Consumer prices, Australia | ABS CPI, RBA Table G1 GCPIAG | 1970 onwards | 12-month change in the quarterly index (same as Money & prices) |
| Central bank rates, other countries | BIS WS_CBPOL, daily (bulk file `https://data.bis.org/static/bulk/WS_CBPOL_csv_flat.zip`, about 480 MB unzipped, read line by line) | 55 of the 57 other economies on the Housing page. Missing: Bulgaria (joined the euro in 2026; no BIS rate before), Singapore (no BIS policy rate) | Average over every calendar day; a rate holds until it changes; a gap over 7 days drops the quarter |
| Consumer prices, other countries | BIS WS_LONG_CPI M.XX.628 | All 57 | 12-month change in the quarterly average (same as Money & prices) |

- **Breaks in central bank rates.** The BIS compilation note lists when a series switches to a different rate. A switch is a break unless the description differs only in the level (Japan's note starts a new entry at every rate change). The euro area's 2000 and 2008 entries are not breaks: the ECB changed how it ran its main refinancing operations, and the main refinancing rate stayed the main rate (`NOT_BREAKS` in the build library). The 2024 switch to the deposit facility rate is a break. No change over 12 months is calculated across a break.
- **Euro members** use their own central bank's BIS rate before joining and the ECB rate from 1 January of the year they joined (`EURO_JOIN`, from the ECB's "Joining the euro area" page); joining is a break. For money supply they use the euro area M3 from the year they joined.
- **Rate periods table (Australia).** Written rule, applied to every case: a period is a run of cash rate moves in the same direction; a move the other way, or 12 months or more without a move, starts a new one. The latest period is "still under way" until 12 months pass without a move or the rate moves the other way. The rule is `RATE_PERIOD_RULE` in `js/house-links.js`.
- Credit the BIS for central bank rates: "Source: Bank for International Settlements (BIS), Central bank policy rates; national sources." Same BIS terms as house prices.

## Automated: jobs, productivity, growth and bond yields (`data/economy.json`)
- `node scripts/fetch-economy.mjs` (or `npm run update:economy`). The Action `.github/workflows/economy-monthly.yml` runs it on the 20th of each month, after the ABS labour force release, and opens a pull request if anything changed.
- **Australia:** ABS figures republished by the RBA. H5: unemployment, participation, job vacancies. H4: output per hour outside farming, labour costs, earnings, wages. H1: real GDP.
- **Other countries (OECD Data API, `sdmx.oecd.org`):** unemployment (quarterly), GDP per person employed (quarterly index), GDP per hour worked (yearly, US dollars at purchasing power parity), real GDP growth over the year (quarterly), long-term government bond yields (monthly, averaged by quarter). The bond series also supplies Australia, from 1969: RBA Table F2.1 starts in 2013. On 30 Dec 2026 the two matched to within 0.02 points in every shared month except the first, May 2013 (0.1).
- G7, EU and OECD figures are the OECD's own. Never add a calculated average.
- Productivity is measured differently in the two sets: Australia's own series is output **per hour outside farming**; the quarterly country series is GDP **per person employed**. Never put them on one chart.
- Each series is checked on its own (range, one-quarter jumps, revisions, end date; limits in `scripts/lib/economy-build.mjs`). One that fails keeps its last good figures, marked `stale`, and the script exits with an error. Australia's OECD unemployment rate must match the RBA's copy.
- `breaks`: quarters the OECD marks as a new way of measuring. No change may be calculated across one. `ended`: the series has stopped (for example the euro area's GDP per person employed, 2024-Q1).
- Terms: OECD figures may be reused with credit (see the OECD terms under "Still to verify", point 5); RBA and ABS as for the other tables.

## Automated: household income, saving and debt (`data/households.json`)
- `node scripts/fetch-households.mjs` (or `npm run update:households`). The Action `.github/workflows/households-monthly.yml` runs it on the 22nd of each month and opens a pull request if anything changed. The shared parts are in `scripts/lib/update-file.mjs`.
- **Australia:** RBA H1 (growth, growth per person), H2 (saving ratio), E2 (debt compared with income and assets), E13 (home loan repayments and interest compared with income, from 2009).
- **Income per person** for every country, Australia included, and saving and debt for other countries: OECD household dashboard, from 2007. Output per person: OECD yearly GDP per person at purchasing power parity.
- **The OECD and RBA figures for Australia differ and must never share a chart.** Saving in the September quarter 2025 was 5.6% (RBA, net) and 16.0% (OECD, gross, with pension changes counted as income). Debt was 175% and 191% of income.
- The RBA's code for growth per person, `GGDPCVGDPFY`, looks like a farm series. Its title and description say per capita, and a test checks it against the OECD's figure.
- Chile's income jumped 46% in the September quarter 2020 because people could withdraw pension savings early. The jump limit allows for it.

### Youth unemployment and underemployment (`more` in the same file)
- `more.youth`: OECD monthly rate for Australians aged 15 to 24, seasonally adjusted. On 2 Jan 2027 the OECD's server answered the request for the full history with a check for human visitors, so only August to November 2026 are stored. The page shows a table until there are 24 months, then a chart. Do not try to get around the check.
- `more.underemployment`: unavailable until the ABS site is back (4 January 2027). Check the ABS terms and definition before adding it.

## Automated: federal borrowing (`data/borrowing.json`)
- `node scripts/fetch-borrowing.mjs` (or `npm run update:borrowing`). The Action `.github/workflows/borrowing-monthly.yml` runs it on the 12th of each month and opens a pull request if anything changed.
- **Bonds by maturity date and the average interest rate:** AOFM data hub. File addresses change, so they are read from the hub page. The bonds in each spreadsheet must add up to its own total.
- **Growth in the economy:** RBA Table H1, nominal GDP, whole financial years. For 2025-26 this gives 5.5%; MYEFO 2026-27 says 5.4%. The gap comes from using the seasonally adjusted quarters.

## Manual: federal debt in detail (`data/debt-detail.json`)
- **After each Budget and MYEFO:** add an entry to `forecasts.updates` with gross debt at the end of each year, from the Debt Statement table "Estimates of AGS on issue subject to the Treasurer's Direction" (face value, end of year). Then update `years.rows` from Table E.5, `newBorrowing` and `rating` (quote the document exactly; the agencies' own pages may not be copied).
- **After each Final Budget Outcome (September):** update the last actual year, and `super.liability` (Note 17).
- When a new Budget comes out, the previous one moves from `budget.gov.au` to `archive.budget.gov.au`. Update the old links.
- The 2022 PEFO did not print a figure for 30 June 2027. The one shown is quoted in MYEFO 2026-27, Part 4.

## Manual: ageing (`data/ageing.json`)
From the chart data of the 2026 Intergenerational Report (charts 4.3, 12.9, 12.15 and 12.17). Replace it when Treasury publishes the next report.

## Tax and spending (`data/budget.json`, `data/tax-spending.json`)
- **Federal figures, by hand, after each Budget and MYEFO:** save the pages holding the cash receipts table (MYEFO Table 3.6) and Tables E.1, E.2 and E.3 as text, with their titles, then run `node scripts/update-budget.mjs <tables.txt> "MYEFO 2026-27" <pdf url>`. It stops if the tables do not add up, disagree, or change a past year by more than 1% of GDP. Update `data/spending.json` and `data/federal-payments.json` from the same document: the tests check they show the same year. Then change the document name in the "Tax and spending" sources on `explained.html`.
- Money in and out is on a cash basis. Spending by area (Appendix B) is on an accrual basis, so the totals differ a little.
- **Other countries:** `node scripts/fetch-tax-spending.mjs` (OECD, all levels of government).

## Trade and the dollar (`data/trade.json`)
- `node scripts/fetch-trade.mjs`. The Action `.github/workflows/trade-tax-monthly.yml` runs this and the OECD tax and spending update on the 24th of each month.
- RBA I1 and H1 (ABS figures); BIS US dollar rates and effective exchange rates; OECD current accounts.
- **Do not use the RBA's US dollar rate anywhere on the site.** It comes from WM/Reuters, and the RBA's copyright page says others' material needs their permission. The BIS publishes its own dataset, which may be reused with credit.
- Ireland's current account moved by 74 points in one quarter of 2020 and Serbia's currency index fell by two thirds in early 2001. Both are in the source; the jump limits allow for Ireland, and currency figures start in the June quarter 2001.

## Building, business, income gaps and energy prices (`data/building.json`, `data/business.json`, `data/living.json`)
- `node scripts/fetch-building.mjs`, `fetch-business.mjs` and `fetch-living.mjs`. The Action `.github/workflows/building-business-monthly.yml` runs all three on the 26th of each month.
- **Building:** RBA H3 (private home approvals), E1 (number of homes), H2 (spending on homes); OECD population, spending on homes and home approvals for other countries.
- **Business:** RBA H2; OECD business bankruptcies. ASIC publishes Australia's insolvency figures but blocks automated downloads. The OECD collects and republishes them, a few months later. The insolvency agency (AFSA) covers people, not companies, and its copyright page does not allow reuse, so it is not used.
- Some countries report insolvencies late (the UK's stopped at September 2025 on 31 Dec 2026), so the comparison waits only one quarter for them. Otherwise they would hold Australia's figure back too.
- **Income and wealth gaps:** OECD, every few years. The latest figures for Australia are for 2020 (checked December 2026). The page says so and compares other countries in the same year, or for wealth within two years.
- **Energy prices:** the OECD's energy index (home energy and motor fuel together). The electricity and gas index alone stopped in September 2025 for Australia.
- **The OECD limits how often it can be asked.** `scripts/lib/download.mjs` fetches its files one at a time, and waits and retries if told to slow down. Do not run several OECD updates at once.
- Migration waits for the ABS site.

## Quality of life (`data/life.json`)
- `node scripts/fetch-life.mjs`. The Action `.github/workflows/life-monthly.yml` runs it on the 28th of each month.
- Everything is from the OECD: the How's Life? well-being database, income distribution database, purchasing power parities, household spending, employment rates and avoidable mortality. Middle income and food's share of spending are calculated from OECD figures.
- **Put OECD filters in the address, not after the "?"** On 1 Jan 2027 the server answered a request for one measure with a stored copy of another. The script checks every row against what it asked for. The household spending address must also name the sector (`S14`), or the server can return an error.
- The OECD limits how many files it sends. If the script reports "HTTP 429", wait about an hour before trying again.
- The newest version of the well-being dataset (1.2) had no data on 1 Jan 2027, so the script asks for the latest version that does ("+").
- Measures, wording, and which end counts as better are in `LIFE` in `js/life.js`. There is no overall score on purpose.
- Japan has no figure for long working hours: the OECD's Japanese figure counts all workers, not only employees.
- Not used: UBS figures for wealth (a private bank), and estimates of home sizes (no official Australian figure covers all homes).

## What moves together? (`links.html`)
- In the menu this page is called "Compare trends". The address stays `links.html`, so old links work.
- Nothing to download: it uses the files above. After a big data change, run `node tests/tools/links-review.mjs` and read `tasks/links-review.md`.
- `data/link-reasons.json` holds the reasons in "Clues about cause", one entry for each way an official source says one measure may affect another. Add an entry only after reading the source, in plain English, with its link. A pair with no entry says that no official source was found.
- Measures built from the same figure (the size of the economy) are never compared: see `blocked()` in `js/links.js`.

## Colours, themes and the Home charts
Nothing here needs updating with new figures.

- **Colours** are set once, at the top of `css/site.css`: dark first, then the light theme twice (device setting, and the reader's own choice). Change both light copies together. `tests/theme.test.mjs` checks that they match and that text has enough contrast.
- **Fixed meanings in charts:** `--debt` is debt (`--debt-2` is net debt, or part of a debt), and `--au` is Australia beside other countries. Use `--s1` to `--s5` for everything else. Pages never write a colour directly, because it would not change with the theme. The downloaded picture (`js/snapshot.js`) is always dark.
- **The theme** follows the device until the reader presses the button in the header (`js/theme.js`). The choice is stored only in their browser.
- **The chart under the Home clock** comes from `data/history.json`. **The small charts on the Home cards** (`js/sparks.js`) use files Home already loads, so they add no downloads of data and update by themselves.

## Crediting the Reserve Bank
Its copyright notice asks for "Source: RBA [year]". The download scripts write the year into `sources.rba.credit`, and `rbaYear` in `js/format.js` adds it to table names shown on the pages. Check the source row of any new RBA table: the notice does not allow figures with another organisation's name on them unless that organisation's own terms do.

## Explainers (`data/explainers.json`)
Every figure on the page has a one-sentence explainer and an expanded one (under 120 words). The money-and-prices questions (`mp-…`) use short paragraphs (`body`) instead of the fixed headings. The tests fail if one is missing or too long. Debt explainers take their official definition from the data files (`officialFrom`), so update the definition there, not here. Keep the wording at about a reading age of 12, with no predictions, advice or opinion.

## Manual: AOFM and budget figures
The ACT and NT Treasury sites block automated downloads, and budget papers are PDFs, so these are updated by hand. The AOFM's bond tables are downloaded automatically (see "Federal borrowing"), but they count a little more than the gross debt figure, so that stays a manual entry.

| What | File / key | Where to find it | When |
|---|---|---|---|
| Gross debt, latest actual | `data/federal.json` → `grossDebtActual` | AOFM home page or data hub ("AGS on issue", face value, subject to the Treasurer's Direction), or the latest Debt Statement in MYEFO / Budget Paper 1 | Weekly if you like; at least monthly |
| Gross and net debt forecasts | `grossDebtForecast`, `netDebtForecast` | Federal Budget (May) and MYEFO (December): Budget aggregates table and Debt Statement | Each Budget and MYEFO |
| Net debt, latest actual | `netDebtActual` | Final Budget Outcome (September), or MYEFO Appendix E historical table | Each September |
| Interest on government securities | `interestAgs` (and `interestYearStart`) | Budget/MYEFO Debt Statement, "Interest payments on AGS" table | Each Budget and MYEFO; roll the financial year on 1 July |
| Next official update text | `nextOfficialUpdate` | Budget date announcement | Each update |
| State net debt (30 June of the year ahead) | `data/states.json` | Each state/territory budget: general government sector balance sheet, "Net debt" line. **Not** total public sector, not borrowings | Each state budget (May–June) |
| Population | `data/population.json` → `population` | ABS National, state and territory population (Table 4, 310104.xlsx) | Quarterly (next: 18 Mar 2027) |
| Taxpayers by state | `data/population.json` → `taxpayers`, `states.*.taxpayers` | ATO Taxation statistics, Individuals Table 2A (taxable individuals by state) on data.gov.au | Yearly (around June) |
| Gross state product | `data/population.json` → `states.*.gsp` | ABS State Accounts, Table 1 (current prices) | Yearly (November) |
| AUD/USD rate | `data/fx.json` | BIS daily US dollar rate. Run `node scripts/fetch-fx.mjs` (the BIS is about a week or two behind) | When the IMF data updates |
| Explainer facts | `data/federal.json` → `facts` | Budget/MYEFO Debt Statement (non-resident holdings, average term, interest % of GDP) | Each Budget and MYEFO |
| Debt history | `data/history.json` | Budget/MYEFO historical tables (MYEFO Appendix E, Tables E.4 and E.5) | Each Budget and MYEFO |
| Federal payments as % of GDP (house price links) | `data/federal-payments.json` | Budget, MYEFO or Final Budget Outcome, Appendix E, Table E.1 ('Payments', 'Per cent of GDP'). Save the table's two pages as text (`pdftotext -layout -f <page> -l <page+1> file.pdf table.txt`), then run `node scripts/update-federal-payments.mjs table.txt "MYEFO 2026-27" <pdf url>`. It refuses implausible values and revisions over 1 point | Each Budget, MYEFO and Final Budget Outcome |
| Which levels of government IMF debt and spending cover, and reporting years (house price links) | `data/imf-coverage.json` | Download the full Excel file from https://www.imf.org/external/datamapper/datasets/FPP, save its sheet as CSV, then run `node scripts/update-imf-coverage.mjs file.csv "December 2025"`. Reporting years, and South Africa's central-government debt, are typed into that script from the country notes in the World Economic Outlook file: check them against the latest edition | When the IMF releases a new file (about once a year, December) |
| Spending by function | `data/spending.json` | Budget Paper 1 / MYEFO expenses by function table (MYEFO Appendix B, Table B.1) | Each Budget and MYEFO |
| Income tax rules for "What does this mean for me?" | `data/personal-tax.json` | The Budget's tax calculator (rates, low income tax offset, Medicare levy thresholds; the formulas are in the page's `budget_cal.js`), checked against Moneysmart. The ATO site blocks automated reading. `year` must match the estimate year in `data/budget.json`, or the calculator shows "Data unavailable". From 2027-28, add the Working Australians Tax Offset | 1 July, and each Budget and MYEFO |
| Social preview images | `og-image.png` (Home, shows figures); `og-debt.png`, `og-world.png`, `og-money.png`, `og-explained.png` (text only) | Run `node scripts/make-og-image.mjs` after updating figures | After each update |
| Header, menu, footer, page titles and descriptions | `partials/`, `scripts/build-pages.mjs` | Edit, then run `node scripts/build-pages.mjs` | When a page or its wording changes |

### When the clock stops
After a forecast's date passes, the clock holds at the forecast and shows "Data needs updating". To restart it, add the new latest actual and the next forecast.

### Still to verify
- ACT and NT general government net debt for 30 June 2027 were supplied by the site owner from the budget papers on 23 Dec 2026 (`checkedBy` in `data/states.json`), because their Treasury sites block automated access. For NT, use the general government figure, not the non-financial public sector figure ($12.56b), which includes government-owned corporations.

#### Housing (added 25 Dec 2026, for the site owner to check)
1. **Average home price (ABS Total Value of Dwellings).** Read the ABS copyright notice and the CoreLogic notice on the release, and decide whether this site may republish the figures. Until then the section and its link on the Housing page stay hidden; they appear by themselves once `dwellings.status` is `ok`. The figures to check if allowed (researched 24 Dec 2026, not yet verified): September quarter 2026 mean price $1,050,200, down $39,400 in the quarter; Northern Territory lowest at $610,200. The latest figures are preliminary and get revised.
2. **OECD "Compared with incomes" and "Compared with rents".** Confirm the OECD's reuse licence and attribution wording for the Analytical house price indicators (dataflow `OECD.ECO.MPD,DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES`, measures HPI_YDH and HPI_RPI). The OECD website blocks automated access, so it could not be read. These two measures are left out until confirmed. Note that the last quarter varies by country (for example, the US price-to-rent series ends in 2024-Q4).

3. **Advertised home loan rate: official definition. Done 28 Dec 2026.** The definition is not in the CSV file but in the Notes sheet of the RBA's Excel version of Table F5 (`https://www.rba.gov.au/statistics/tables/xls/f05hist.xlsx`), and is now in the explainer. The monthly figures are dated the last day of each month (the notes do not say whether they are end-of-month readings). The F5 breaks file lists no breaks for this series.

4. **IMF year basis and government coverage. Answered 29 Dec 2026** from two files the site owner downloaded: the full Public Finances in Modern History file (December 2025) and the World Economic Outlook file (October 2026). See `data/imf-coverage.json`. 50 of the 53 economies report calendar years (Australia and New Zealand are converted by averaging two financial years); India, Hong Kong and Thailand do not. Still assumed, because the IMF does not say:
   - Hong Kong's year is named after the year it starts in, and Thailand's after the year it ends in.
   - The outlook file's notes also hold for this database (the figures match closely for 2005 to 2024 except Japan's debt, Hong Kong's debt and Korea) and for earlier decades.

5. **CoreLogic data in Australian house prices (checked 26 Dec 2026; waiting on CoreLogic).** The BIS documentation (https://www.bis.org/pages/statistics/pp-documentation.pdf, Australia entry) lists the sources of Australia's series from Q1 2022 as "CoreLogic, Australian Bureau of Statistics, Real Estate Institute of Australia". The OECD Analytical house prices indicators use the same index for Australia (matches the BIS series to within seasonal adjustment; the OECD publishes no country notes for it). So Australian house prices since 2022, already shown on the Housing page, partly come from CoreLogic, as would the OECD price-to-income and price-to-rent measures (item 2) and the ABS average price (item 1). Decision (26 Dec 2026): keep the site as it is, relying on the BIS terms, and ask CoreLogic whether republishing the BIS/OECD index with credit is fine. If CoreLogic says no, show "Data unavailable" for Australia from 2022-Q1.
   - OECD terms (read 26 Dec 2026): reuse for any purpose, including commercial, with the OECD's citation, or "OECD (year), (dataset name), (data source) DOI or URL (accessed on (date))"; data owned by third parties may carry extra restrictions, which the user must check. The dataset-level notes name no restrictions. The OECD data API (sdmx.oecd.org) accepts automated requests.

6. **Advertised home loan rate hidden (2 Jan 2027; waiting on Canstar).** RBA Table F5 gives the source of FILRHLBVS as "CANSTAR data; RBA". Section 2 of the RBA's copyright notice, supplied by the site owner on 2 Jan 2027, says material published as having both an RBA and a third-party source may not be reproduced or published without the third party's consent. The figures were removed from `data/house-links.json`, and the download no longer reads Table F5. Old links (`lr=homeLoan`, `xa=homeLoan`) show "Data unavailable". If Canstar agrees, restore the series in `scripts/fetch-house-links.mjs` and the tests from commit 3d4ca36, and add the credit Canstar asks for. If not, RBA Table F6 (source: APRA and RBA; rates people actually pay, from 2019) is an alternative; APRA's figures are CC BY 4.0.

Also not verifiable on 25 Dec 2026 because the ABS website was down:
- The ABS's own explanation of why buying an existing home is not in the CPI, to link from the "Why aren't house prices fully counted in inflation?" explainer (it links to the ABS price indexes page for now).
- Official ABS definitions for the wages index, consumer prices and average home price explainers (shown as "Not available" until added).
- Whether to use the ABS Wage Price Index level directly instead of linking the RBA's quarterly changes (the linked index matches the official yearly changes to within 0.2 percentage points).
- Official definitions for three explainers on the Jobs and Productivity pages (shown as "Not available" until added): job vacancies (ABS, site down on 30 Dec 2026), unit labour costs and purchasing power parities (OECD, which blocks automated reading).
- Official definitions for three more explainers (shown as "Not available" until added): home approvals (ABS), company insolvencies (ASIC, which blocks automated reading) and the energy price index (OECD, which blocks automated reading).
- The exact citation text the BIS Data Portal shows when exporting the selected property prices.

