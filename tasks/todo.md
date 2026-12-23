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
