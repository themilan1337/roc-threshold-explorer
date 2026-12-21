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


def fills(block: str) -> dict[str, tuple[str, float]]:
    """--name: rgb(r g b / a) tokens as (hex, alpha)."""
    found = re.findall(r"--([a-z0-9-]+):\s*rgb\((\d+) (\d+) (\d+) / ([.\d]+)\)", block)
    return {n: (f"#{int(r):02x}{int(g):02x}{int(b):02x}", float(a)) for n, r, g, b, a in found}


def blend(over: str, alpha: float, under: str) -> str:
    """The solid colour seen when `over` is painted with this alpha on `under`."""
    o, u = ([int(h[i : i + 2], 16) for i in (1, 3, 5)] for h in (over, under))
    return "#" + "".join(f"{round(x * alpha + y * (1 - alpha)):02x}" for x, y in zip(o, u))


def seen(t: dict[str, str], block: str) -> dict[str, str]:
    """The tokens plus every translucent colour as it is seen on the sheet (the highlight, the four outcome fills)."""
    f = fills(block)
    for name, base in (("dis", "plum"), ("non", "moss")):
        for strength in ("strong", "soft"):
            assert f[f"{name}-{strength}"][0] == t[base], f"--{name}-{strength} is not {base}"
    return {**t, **{n: blend(c, a, t["sheet"]) for n, (c, a) in f.items()}}


def schemes() -> dict[str, dict[str, str]]:
    css = CSS.read_text()
    light = block_after(css, "/* LIGHT */")
    dark = block_after(css, "/* DARK-TOGGLE */")
    system = block_after(
        css, "/* DARK-SYSTEM */\n@media screen and (prefers-color-scheme: dark) {\n  :root:not"
    )
    # the system-dark block and the toggle block must carry the same tokens, translucent ones too
    assert (tokens(dark), fills(dark)) == (tokens(system), fills(system)), "the dark blocks differ"
    return {
        "light": seen(tokens(light), light),
        "dark": seen({**tokens(light), **tokens(dark)}, dark),
    }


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
    # the number and the words in the four cells of the confusion matrix: TP, FN, FP, TN
    ("ink", "dis-strong"),
    ("ink", "dis-soft"),
    ("ink", "non-strong"),
    ("ink", "non-soft"),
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
                    f"{name:5} {kind:8} {fg:9} on {bg:10} {r:5.2f}  need {need}  {'ok' if ok else 'FAIL'}"
                )
    print("CONTRAST FAILED" if bad else "CONTRAST OK")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
