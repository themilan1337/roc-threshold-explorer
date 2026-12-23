# Security policy

## Reporting a vulnerability

Please report it privately: open the repository's **Security** tab and choose **Report a vulnerability** (GitHub
private vulnerability reporting). Do not open a public issue for a vulnerability. A confirmed problem is fixed on `main` and
noted in [CHANGELOG.md](CHANGELOG.md).

## Threat model

The page is static and has no back end. It receives no user data, stores nothing and sends nothing. The inputs are six
numbers and a few switches; the only outside input is the URL hash, which is parsed with `parseFloat` and `parseInt`,
clamped to fixed ranges and compared as exact strings. Nothing from the hash reaches markup or attribute names. The
realistic risks are therefore:

- **Script injection (XSS).** The page has no HTML sink: every DOM write uses `createElement`, `createElementNS`,
  `textContent`, `setAttribute` with constant attribute names, or `append()` with plain text, which makes a text node,
  and the two list clears use `replaceChildren()`.
  There is no inline script that a browser would run (the one block in the head is JSON-LD, data for search engines), no
  inline style, no `style=` attribute and no event-handler attribute.
- **A compromised dependency or host.** The page loads no third-party code and no remote resource. The only external
  strings are the SVG namespace URI and the three links in the credits, which load nothing: the browser opens one only
  on a click, and the page's `no-referrer` policy applies. Build and test tools never run on the host.
- **Clickjacking and data leaks through headers.** Covered by the headers below.

## Content-Security-Policy

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'
```

- No `unsafe-inline`, no `unsafe-eval`, no `blob:`, no nonce or hash is needed.
- `connect-src 'none'`: the page cannot make a request, so it cannot send anything anywhere.
- `require-trusted-types-for 'script'`: any later change that adds a string-to-HTML sink fails loudly in the browser and
  in the tests.
- `img-src data:` is needed only because the icons are CSS masks stored as `data:` URLs in `site/style.css`.
- The policy is in a `<meta http-equiv>` tag in `site/index.html`, so it travels with the file to any host. Hosts that
  can send headers should also use `site/_headers`, which adds `frame-ancestors 'none'` (a `<meta>` policy cannot carry
  it), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that denies every
  sensor and payment API, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin` and
  `X-Frame-Options: DENY`. HSTS belongs to the host.

`tests/a11y/axe_run.mjs` loads the page under this policy, in light and dark, on the default view and on a sample-mode
view, and fails on any console error, page error or `securitypolicyviolation` event. `tests/browser/layout.html` feeds
hostile hash values (`NaN`, huge numbers, markup) and checks that the state stays inside its ranges.

## Debug globals

`site/app.js` exposes `window.__rocState` and `window.__rocOpts`, the current inputs, because the browser smoke test
uses them. They contain no secret and are reachable only from the same origin.

## Dependencies

- The page has no runtime dependencies. Everything in `package.json` and `pyproject.toml` is for building and testing.
- npm packages are pinned to exact versions (`.npmrc` sets `save-exact=true`) and locked in `package-lock.json`; Python
  packages are locked in `uv.lock`. Install with `npm ci --ignore-scripts` and `uv sync --locked`, so no install script
  runs and the versions are the reviewed ones.
- Dependabot opens weekly update pull requests for npm, uv and the GitHub Actions used by the workflow.
- CI runs `npm audit --audit-level=low` on every push, pull request and once a week, and scans the full git history
  with gitleaks.
- Every GitHub Action is pinned to a full commit SHA, and the workflow token is read-only.
