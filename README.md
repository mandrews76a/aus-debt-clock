# Australian Debt Clock

A static site showing live estimates of Australian government debt, based only on official figures, with a fair international comparison.

- `index.html`, `css/`, `js/`, `fonts/`: the site (served by GitHub Pages, no build step)
- `data/`: every figure, with its source, definition and date checked
- `scripts/fetch-imf.mjs`, `scripts/fetch-money.mjs`: monthly IMF and money supply downloads (run by GitHub Actions)
- `UPDATING.md`: what to update by hand, where and when
- `tests/`: `npm test` (unit tests) and `npm run test:browser` (Playwright layout/keyboard checks)

Local preview: `npm run serve`, then open http://127.0.0.1:8080/
