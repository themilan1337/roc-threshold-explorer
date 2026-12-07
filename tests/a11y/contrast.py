"""Colour contrast of the design tokens in src/app.css (light and dark), WCAG relative luminance.

Text pairs must reach 4.5:1 (WCAG 1.4.3, level AA); the edges that mark an input or a slider track, the icon, and the
curve, marker and data colours must reach 3:1 (WCAG 2.1 non-text contrast 1.4.11).
The rendered chart text is checked on screenshots by tests/a11y/axe_run.mjs.
Run: python3 tests/a11y/contrast.py   (exit code 1 on any failing pair; prints every pair)
"""

import re
import sys
from pathlib import Path

CSS = Path(__file__).resolve().parents[2] / "src" / "app.css"


def tokens(block: str) -> dict[str, str]:
    return dict(re.findall(r"--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b", block))


def block_after(css: str, marker: str) -> str:
    """The text of the first { ... } block after a marker comment (the blocks here do not nest)."""
    start = css.index(marker)
    return css[css.index("{", start) :].split("}")[0]


def lum(h: str) -> float:
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = (v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a: str, b: str) -> float:
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def schemes() -> dict[str, dict[str, str]]:
    css = CSS.read_text()
    light = tokens(block_after(css, "/* LIGHT */"))
    # the system-dark block and the toggle block must carry the same tokens
    dark = tokens(block_after(css, "/* DARK-TOGGLE */"))
    system = tokens(
        block_after(css, "/* DARK-SYSTEM */\n@media (prefers-color-scheme: dark) {\n  :root:not")
    )
    assert dark == system, "the two dark blocks differ"
    dark = {**light, **dark}
    # the dark highlight is a translucent colour: blend it over the sheet
    m = re.search(
        r"--mark:\s*rgb\((\d+) (\d+) (\d+) / ([.\d]+)\)", block_after(css, "/* DARK-TOGGLE */")
    )
    if m:
        a = float(m.group(4))
        under = [int(dark["sheet"][i : i + 2], 16) for i in (1, 3, 5)]
        mix = [round(int(m.group(k + 1)) * a + under[k] * (1 - a)) for k in range(3)]
        dark["mark"] = "#" + "".join(f"{v:02x}" for v in mix)
    return {"light": light, "dark": dark}


TEXT = [
    ("ink", "paper"),
    ("ink", "sheet"),
    ("ink", "tray"),
    ("ink", "band"),
    ("ink", "btn"),
    ("ink", "field"),
    ("ink", "mark"),
    ("ink", "warn-bg"),
    ("ink-2", "paper"),
    ("ink-2", "sheet"),
    ("ink-2", "tray"),
    ("ink-2", "band"),
    ("ink-3", "sheet"),
    ("ink-3", "tray"),
    ("ink-3", "band"),
]
NONTEXT = [
    ("ink-3", "field"),  # the underline of a number box
    ("ink-3", "tray"),
    ("track", "tray"),  # slider track
    ("ink", "tray"),  # slider thumb and filled track
    ("ink", "sheet"),  # curves, threshold line, marker
    ("plum", "sheet"),
    ("moss", "sheet"),
    ("plum", "tray"),
    ("moss", "tray"),
    ("warn-icon", "warn-bg"),
    ("axis", "sheet"),
]


def main() -> int:
    bad = 0
    for name, t in schemes().items():
        for pairs, need, kind in ((TEXT, 4.5, "text"), (NONTEXT, 3.0, "non-text")):
            for fg, bg in pairs:
                if bg not in t or fg not in t:
                    continue
                r = ratio(t[fg], t[bg])
                ok = r >= need
                bad += not ok
                print(
                    f"{name:5} {kind:8} {fg:9} on {bg:7} {r:5.2f}  need {need}  {'ok' if ok else 'FAIL'}"
                )
    print("CONTRAST FAILED" if bad else "CONTRAST OK")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
