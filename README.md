# ROC Threshold Explorer

**Understanding the Accuracy of Predictive Tests, Algorithms, and ML Models:** a single static page that shows how a
predictor's discriminatory power and threshold values influence standard accuracy metrics. A disease and a non-disease
population get bell-shaped scores; you drag the threshold and watch sensitivity, specificity, PPV, NPV, the confusion matrix, the
ROC curve and the precision-recall curve move together. Change the prevalence and see why a good test can still give
a poor PPV for a rare disease. Switch to sample mode to see how much a random sample of people varies around the exact
curves.

It is plain HTML, CSS and JavaScript. There is no server, no framework and no build step needed to host it, and the
page makes no network request: everything you enter stays in your browser.

## What the page shows

- **Inputs:** threshold, prevalence, and the mean and standard deviation of each population, with five examples (Good
  predictor, Great predictor, Marginal predictor, Useless predictor, and Good predictor, low prevalence).
- **Distributions of the disease and non-disease populations:** the two bell curves with the threshold line, so the overlap is visible.
- **At this threshold:** sensitivity, specificity, PPV, NPV, accuracy, LR+ and LR-.
- **ROC and precision-recall curves,** each with a marker at the current threshold, dashed guides to both axes, the
  no-skill line, and AUROC and AUPRC.
- **Confusion matrix** for a specific test population, its four cells in the colours of the four areas under the bell
  curves.
- **Sample mode:** draw a sample of n people with a seeded generator, see the empirical curves, overlay 20 more
  samples, and compare AUPRC with the exact value.
- **Binormal view:** the `a` and `b` parameters and a warning when unequal spreads make the ROC curve cross the diagonal.
- **Reading the graphs and numbers:** five short explanations that open under their names.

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
CHROME=/path/to/chrome npm run a11y    # axe-core, keyboard walk, touch, chart text contrast, CSP violations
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

## Hosting this page

Everything a web server needs is in the folder `site/`: static files, about 200 KB. There is no server code, no build
step, no database, no cookie and no request to another site. All paths are relative, so any address works, for example
`https://example.edu/tools/roc/`.

**First time.** Keep the clone outside the web folder and publish only `site/`. The target must be a folder of its own,
because `--delete` removes everything in it that is not in `site/`:

```sh
git clone https://github.com/themilan1337/roc-threshold-explorer.git
rsync -a --delete --exclude=_headers roc-threshold-explorer/site/ /var/www/html/tools/roc/
```

(or point the server's alias or document root at `roc-threshold-explorer/site`).

**Update.** Choose one of two routes, and run the same two commands each time.

*Always the latest release.* `main` holds it, and its history is never rewritten:

```sh
git -C roc-threshold-explorer pull --ff-only
rsync -a --delete --exclude=_headers roc-threshold-explorer/site/ /var/www/html/tools/roc/
```

*Approve each version first.* Every release has a tag; put the approved one in place of `v6.1.0`:

```sh
git -C roc-threshold-explorer fetch --tags && git -C roc-threshold-explorer checkout v6.1.0
rsync -a --delete --exclude=_headers roc-threshold-explorer/site/ /var/www/html/tools/roc/
```

To go back to the first route, run `git -C roc-threshold-explorer checkout main` once.

What changed is in [CHANGELOG.md](CHANGELOG.md). The page's footer shows the version that is running. Please do not
edit files in the clone; open an issue instead, so that updates stay simple.

**Headers.** The page carries its own Content-Security-Policy, so it is safe without any setting. These headers add
protection against framing and make browsers pick up a new version at once. `site/_headers` has the security headers for
Cloudflare and Netlify. For Apache 2.4 with `mod_headers`:

```apache
<Directory "/var/www/html/tools/roc">
  Options -Indexes
  Header always set Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'"
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "no-referrer"
  Header always set X-Frame-Options "DENY"
  Header always set Permissions-Policy "accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()"
  Header always set Cross-Origin-Opener-Policy "same-origin"
  Header always set Cross-Origin-Resource-Policy "same-origin"
  Header set Cache-Control "no-cache"
  <FilesMatch "\.woff2$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
</Directory>
```

For nginx, put the same names and values in one `location` block as `add_header NAME "VALUE" always;`. A block that has
its own `add_header` lines does not take over those of the level above.

For Amazon S3, upload with `Cache-Control: no-cache` as object metadata and add the security headers with a CloudFront
response headers policy.

**Search engines.** The page may be indexed wherever it is hosted: it has no robots tag, and it names no main address,
because the same file is served from several places. To keep a test copy out of the search results, send
`X-Robots-Tag: noindex` from that copy only.

**To show the page inside another page** (a course site), replace `frame-ancestors 'none'` with the address of that
site and remove `X-Frame-Options`.

**Check.** Open the page, press "Useless predictor": AUROC must read 0.500 and PPV 0.200.

The page needs no `unsafe-inline`, no `unsafe-eval` and no `blob:`. See [SECURITY.md](SECURITY.md).

## Privacy

No cookies, no `localStorage` or `sessionStorage`, no analytics, no third-party request, no `fetch` or WebSocket. The
light/dark switch is not remembered between visits. The only thing that leaves the page is what you choose to copy:
the **Copy link to these settings** button writes the page's own address to your clipboard. The three names in the
credits are ordinary links: nothing is sent until you click one, and the page sends no referrer.

## Layout

```
site/            the page: index.html, app.js, metrics.js, style.css (built), fonts/, _headers
src/app.css      Tailwind source for site/style.css
src/roc_calc/    Python reference maths
tests/           Python tests, JavaScript tests, golden files, browser, accessibility and contrast checks
scripts/         make_golden.py
CHANGELOG.md     what changed in each version
```

## Credits

Concept by Walter Sujansky, MD, PhD. Design and implementation by Milan Gorislavets and Kamilya Mukh.

## Licence and references

MIT, see [LICENSE](LICENSE). Fonts are under the SIL Open Font License; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The papers and documentation behind the formulas are in
[REFERENCES.md](REFERENCES.md).
