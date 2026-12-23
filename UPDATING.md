# Updating the figures

Every figure lives in `/data`. The page reads it at load time. Nothing in `index.html` or `js/` holds a figure.
After editing, run `npm test` (and `npm run test:browser` if you have Playwright), then check the page locally with `npm run serve`.

Each figure needs: `value`, `unit`, `asAt` (and `asAtTime` with an explicit `+10:00`/`+11:00` offset for clock end points), `definition`, `source`, `sourceUrl`, `lastChecked`.
**If a figure cannot be confirmed from the official source, set its `value` to `null`.** The page then shows "Data unavailable".

## Automated: IMF international data (`data/imf.json`)
- A GitHub Action (`.github/workflows/imf-monthly.yml`) runs `node scripts/fetch-imf.mjs` monthly and opens a pull request if the data changed.
- It fails, and changes nothing, if data is missing or a value moves implausibly (limits are in `scripts/lib/imf-build.mjs`).
- One-off setting: in GitHub, Settings → Actions → General, tick **"Allow GitHub Actions to create and approve pull requests"**.
- When the IMF publishes a new World Economic Outlook (April and October), the exact check values in the tests are skipped automatically. Look over the new numbers before merging, then update `CHECKED_RELEASE` and the values in `tests/imf.test.mjs`.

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
| Social preview image | `og-image.png` | Run `node scripts/make-og-image.mjs` after updating figures | After each update |

### When the clock stops
After a forecast's date passes, the clock holds at the forecast and shows "Data needs updating". To restart it, add the new latest actual and the next forecast.

### Still to verify (as at 23 Dec 2026)
- ACT and NT general government net debt for 30 June 2027 were supplied by the site owner from the budget papers on 23 Dec 2026 (`checkedBy` in `data/states.json`), because their Treasury sites block automated access. For NT, use the general government figure, not the non-financial public sector figure ($12.56b), which includes government-owned corporations.
