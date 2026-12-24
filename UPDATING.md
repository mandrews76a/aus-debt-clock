# Updating the figures

Every figure lives in `/data`. The page reads it at load time. Nothing in the pages (`index.html`, `debt.html`, `world.html`, `money.html`, `explained.html`) or `js/` holds a figure.
After editing, run `npm test` (and `npm run test:browser` if you have Playwright), then check the page locally with `npm run serve`.

Each figure needs: `value`, `unit`, `asAt` (and `asAtTime` with an explicit `+10:00`/`+11:00` offset for clock end points), `definition`, `source`, `sourceUrl`, `lastChecked`.
**If a figure cannot be confirmed from the official source, set its `value` to `null`.** The page then shows "Data unavailable".

## Automated: IMF international data (`data/imf.json`)
- A GitHub Action (`.github/workflows/imf-monthly.yml`) runs `node scripts/fetch-imf.mjs` monthly and opens a pull request if the data changed.
- It fails, and changes nothing, if data is missing or a value moves implausibly (limits are in `scripts/lib/imf-build.mjs`).
- One-off setting: in GitHub, Settings → Actions → General, tick **"Allow GitHub Actions to create and approve pull requests"**.
- When the IMF publishes a new World Economic Outlook (April and October), the exact check values in the tests are skipped automatically. Look over the new numbers before merging, then update `CHECKED_RELEASE` and the values in `tests/imf.test.mjs`.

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

Exchange rates for "per person in AUD" come from RBA Table F11.1 (last trading day of each month). Population comes from the IMF data (`population` series in `data/imf.json`) and, for Australia, `data/population.json`.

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

## Explainers (`data/explainers.json`)
Every figure on the page has a one-sentence explainer and an expanded one (under 120 words). The money-and-prices questions (`mp-…`) use short paragraphs (`body`) instead of the fixed headings. The tests fail if one is missing or too long. Debt explainers take their official definition from the data files (`officialFrom`), so update the definition there, not here. Keep the wording at about a reading age of 12, with no predictions, advice or opinion.

## Manual: AOFM and budget figures
No reliable machine-readable source is available. The AOFM website and the ACT and NT Treasury sites block automated downloads, and budget papers are PDFs. Update these by hand.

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
| AUD/USD rate | `data/fx.json` | RBA statistical table F11.1 (FXRUSD) | When the IMF data updates |
| Explainer facts | `data/federal.json` → `facts` | Budget/MYEFO Debt Statement (non-resident holdings, average term, interest % of GDP) | Each Budget and MYEFO |
| Debt history | `data/history.json` | Budget/MYEFO historical tables (MYEFO Appendix E, Tables E.4 and E.5) | Each Budget and MYEFO |
| Spending by function | `data/spending.json` | Budget Paper 1 / MYEFO expenses by function table (MYEFO Appendix B, Table B.1) | Each Budget and MYEFO |
| Taxable income by state | `data/population.json` → `taxableIncome`, `states.*.taxableIncome` | ATO Taxation statistics, Individuals Table 2A ("Taxable income or loss $") | Yearly (around June) |
| Social preview images | `og-image.png` (Home, shows figures); `og-debt.png`, `og-world.png`, `og-money.png`, `og-explained.png` (text only) | Run `node scripts/make-og-image.mjs` after updating figures | After each update |
| Header, menu, footer, page titles and descriptions | `partials/`, `scripts/build-pages.mjs` | Edit, then run `node scripts/build-pages.mjs` | When a page or its wording changes |

### When the clock stops
After a forecast's date passes, the clock holds at the forecast and shows "Data needs updating". To restart it, add the new latest actual and the next forecast.

### Still to verify (as at 23 Dec 2026)
- ACT and NT general government net debt for 30 June 2027 were supplied by the site owner from the budget papers on 23 Dec 2026 (`checkedBy` in `data/states.json`), because their Treasury sites block automated access. For NT, use the general government figure, not the non-financial public sector figure ($12.56b), which includes government-owned corporations.
