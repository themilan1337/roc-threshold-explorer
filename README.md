# ROC Threshold Explorer

A single static page for seeing what a test threshold does. Two groups of people (with and without a disease) get
bell-shaped scores; you drag the threshold and watch sensitivity, specificity, PPV, NPV, the confusion matrix, the
ROC curve and the precision-recall curve move together. Change the prevalence and see why a good test can still give
a poor PPV for a rare disease. Switch to sample mode to see how much a real sample of people wobbles around the exact
curves.

It is plain HTML, CSS and JavaScript. There is no server, no framework and no build step needed to host it, and the
page makes no network request: everything you enter stays in your browser.

## What the page shows

- **Inputs:** threshold, prevalence, and the mean and standard deviation of each group, with five presets (starting
  values, well separated, barely separated, identical groups, rare disease).
- **Scores in the two groups:** the two bell curves with the threshold line, so the overlap is visible.
- **At this threshold:** sensitivity, specificity, PPV, NPV, accuracy, LR+ and LR-.
- **ROC and precision-recall curves,** each with a marker at the current threshold, dashed guides to both axes, the
  no-skill line, and AUROC and AUPRC.
- **Confusion matrix** as expected counts for a group of people.
- **Sample mode:** draw a sample of n people with a seeded generator, see the empirical curves, overlay 20 more
  samples, and compare AUPRC with the exact value.
- **Binormal view:** the `a` and `b` parameters and a warning when unequal spreads make the ROC curve cross the diagonal.

Every setting lives in the URL hash, so the **Copy link to these settings** button gives a link that reproduces the exact view.
Example: `index.html#mode=s&seed=3&k=1&thr=12`. Values from the hash are parsed as numbers and clamped to fixed
ranges; nothing from the address is ever written into the page as markup.

## Run it

Open `site/index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
# then open http://127.0.0.1:8000/
```

(From a `file://` address the page works, but Chrome prints a CORS warning for the font preload. Serving over HTTP is
clean.)

## Verify it

You need Node 22 or newer and [uv](https://docs.astral.sh/uv/). Tests need Chrome for the browser checks only.

```sh
npm ci --ignore-scripts      # exact, locked build and test tools
npm run css:check            # rebuilds the CSS and fails if site/style.css differs from the committed file
npm run test:js              # JavaScript maths against the Python reference values
npm run contrast             # colour contrast of every design token, light and dark (WCAG AA)
uv sync --locked
uv run pytest                # the reference maths and the Python-to-JavaScript cross-checks
uv run ruff check . && uv run ruff format --check .
npm audit --audit-level=low
CHROME=/path/to/chrome npm run smoke   # headless browser: numbers, layout, hostile URL hashes
CHROME=/path/to/chrome npm run a11y    # axe-core, keyboard walk, chart text contrast, CSP violations
```

`npm run check` runs the build check, the JavaScript tests, the contrast check, pytest and ruff in one go.

### How the maths is checked

`src/roc_calc/` is a small Python reference implementation of the same maths as `site/metrics.js`: the binormal model
(everything analytic, no sampling), the exact AUROC and AUPRC, and the sampling mode with a seeded generator.
`scripts/make_golden.py` writes `tests/golden.json` and `tests/golden_sampling.json`; the JavaScript tests must match
them draw for draw. The Python tests compare the reference maths with Bayes' rule, Monte Carlo, numerical integration
and scikit-learn (`roc_curve`, `roc_auc_score`, `precision_recall_curve`, `average_precision_score`).
The exact AUPRC is the integral of precision over recall and stays within 1e-4 of adaptive quadrature over the page's
whole input range.

## Build the CSS

The page styles are Tailwind CSS v4, compiled to one static file that is committed (`site/style.css`). The source is
`src/app.css`. Icons are Hugeicons, inlined into that file as CSS masks at build time, and the two typefaces are
self-hosted in `site/fonts/`.

```sh
npm run css          # writes site/style.css
npm run css:watch    # rebuild on every change
```

## Host it

Copy the contents of `site/` to any static host. No other file is needed.

The page ships a strict Content-Security-Policy in a `<meta>` tag, so it is protected on any host:

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'
```

A `<meta>` policy cannot carry `frame-ancestors`, so where your host lets you set response headers, use the full set in
`site/_headers` (Cloudflare Pages and Workers assets, Netlify read it as is; GitHub Pages and plain object storage ignore
it, so copy the values into the host's own settings). It adds `frame-ancestors 'none'`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that denies every sensor and payment API, and
`Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` and `X-Frame-Options`. Turn on HSTS at the host.

The page needs no `unsafe-inline`, no `unsafe-eval` and no `blob:`. See [SECURITY.md](SECURITY.md).

## Privacy

No cookies, no `localStorage` or `sessionStorage`, no analytics, no third-party request, no `fetch` or WebSocket. The
light/dark switch is not remembered between visits. The only thing that leaves the page is what you choose to copy:
the **Copy link to these settings** button writes the page's own address to your clipboard.

## Layout

```
site/            the page: index.html, app.js, metrics.js, style.css (built), fonts/, _headers
src/app.css      Tailwind source for site/style.css
src/roc_calc/    Python reference maths
tests/           Python tests, JavaScript tests, golden files, browser, accessibility and contrast checks
scripts/         make_golden.py
```

## Licence and references

MIT, see [LICENSE](LICENSE). Fonts are under the SIL Open Font License; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The papers and documentation behind the formulas are in
[REFERENCES.md](REFERENCES.md).
