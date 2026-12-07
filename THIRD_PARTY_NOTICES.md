# Third-party notices

The page itself loads no third-party code and makes no request to any other host. The files below are copied into
`site/` at build time, so they ship with the page.

| Component | What it is used for | Licence | Where |
|---|---|---|---|
| Inter (variable, Latin subset), https://github.com/rsms/inter | Text typeface, self-hosted | SIL Open Font License 1.1 | `site/fonts/inter-latin-opsz-normal.woff2`, licence text in `site/fonts/OFL-inter.txt` |
| Plus Jakarta Sans (variable, Latin subset), https://github.com/tokotype/PlusJakartaSans | Display typeface, self-hosted | SIL Open Font License 1.1 | `site/fonts/plus-jakarta-sans-latin-wght-normal.woff2`, licence text in `site/fonts/OFL-plus-jakarta-sans.txt` |
| Hugeicons free set, through `@iconify-json/hugeicons` | Five small icons, inlined into `site/style.css` as CSS masks at build time | MIT | `site/style.css` |
| Tailwind CSS 4, https://tailwindcss.com | Compiled to `site/style.css`; the licence banner stays at the top of that file | MIT | `site/style.css` |

The fonts come from the `@fontsource-variable` packages, which repackage the upstream files unchanged.
Build and test tools (Tailwind CLI, axe-core, puppeteer-core, pytest, ruff, numpy, scikit-learn) are development
dependencies only; none of them is part of the page. The exact versions are in `package-lock.json` and `uv.lock`.
