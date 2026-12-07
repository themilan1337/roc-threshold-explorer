"""Colour contrast of the design tokens in site/style.css (light and dark), WCAG relative luminance.

Text pairs must reach 4.5:1 (WCAG 2.0 AA 1.4.3, which is the usual target); the borders that mark an input or a
button, and the curve and threshold colours, must reach 3:1 (WCAG 2.1 non-text contrast 1.4.11).
The rendered chart text is checked on screenshots by tests/a11y/axe_run.mjs.
Run: python3 tests/a11y/contrast.py   (exit code 1 on any failing pair; prints every pair)
"""

import re
import sys
from pathlib import Path

CSS = Path(__file__).resolve().parents[2] / "site" / "style.css"


def tokens(block: str) -> dict[str, str]:
    return dict(re.findall(r"--([a-z-]+):\s*(#[0-9a-fA-F]{6})\b", block))


def lum(h: str) -> float:
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = (v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a: str, b: str) -> float:
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def schemes() -> dict[str, dict[str, str]]:
    css = CSS.read_text()
    light = tokens(css.split("@media")[0])
    dark_block = re.search(
        r"@media \(prefers-color-scheme: dark\) \{(.*?)\n\}", css, re.DOTALL
    ).group(1)
    return {"light": light, "dark": {**light, **tokens(dark_block)}}


TEXT = [
    ("ink", "bg"),
    ("ink", "card"),
    ("muted", "bg"),
    ("muted", "card"),
    ("accent", "bg"),
    ("accent", "card"),
    ("dis", "card"),
    ("non", "card"),
    ("dis", "bg"),
    ("non", "bg"),
]
NONTEXT = [
    ("ctl", "card"),
    ("ctl", "bg"),
    ("accent", "card"),
    ("thr", "card"),
    ("dis", "card"),
    ("non", "card"),
]


def main() -> int:
    bad = 0
    for name, t in schemes().items():
        for pairs, need, kind in ((TEXT, 4.5, "text"), (NONTEXT, 3.0, "non-text")):
            for fg, bg in pairs:
                r = ratio(t[fg], t[bg])
                ok = r >= need
                bad += not ok
                print(
                    f"{name:5} {kind:8} {fg:6} on {bg:5} {r:5.2f}  need {need}  {'ok' if ok else 'FAIL'}"
                )
    print("CONTRAST FAILED" if bad else "CONTRAST OK")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
