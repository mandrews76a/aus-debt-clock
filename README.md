# The Public Purse

Australia's debt and money, explained. A static site showing live estimates of Australian government debt, money supply and prices, based only on official figures, with a fair international comparison.

The site was called the Australian Debt Clock until December 2026. The repository and web address keep the old `aus-debt-clock` name so existing links still work.

- `index.html` (Home), `debt.html`, `world.html`, `money.html`, `housing.html`, `links.html`, `jobs.html`, `productivity.html`, `rates.html`, `households.html`, `budget.html`, `trade.html`, `building.html`, `business.html`, `life.html`, `explained.html`, `css/`, `js/`, `fonts/`: the site (served by GitHub Pages as it is)
- `partials/` and `scripts/build-pages.mjs`: the shared header, menu, footer and head tags. Edit the partials or the page list, then run `node scripts/build-pages.mjs`; a test fails if a page is out of step
- `sources.html`: forwards old links to Explained > Sources and method
- `data/`: every figure, with its source, definition and date checked
- `scripts/fetch-imf.mjs`, `scripts/fetch-money.mjs`: monthly IMF and money supply downloads (run by GitHub Actions)
- `UPDATING.md`: what to update by hand, where and when
- `tests/`: `npm test` (unit tests) and `npm run test:browser` (Playwright layout/keyboard checks)

Local preview: `npm run serve`, then open http://127.0.0.1:8080/
