"""Write tests/golden.json and tests/golden_sampling.json: Python reference values that the
JavaScript tests must match.

Run: uv run python scripts/make_golden.py
"""

import json
import random
from pathlib import Path

from roc_calc.metrics import Params, auc, auprc, metrics_at
from roc_calc.sampling import (
    draw,
    draw_cohort,
    empirical_ap,
    empirical_auc,
    empirical_curve,
    empirical_metrics_at,
)

OUT = Path(__file__).resolve().parent.parent / "tests" / "golden.json"
OUT_SAMPLING = OUT.with_name("golden_sampling.json")


def cases() -> list[Params]:
    fixed = [
        Params(9.7, 1.5, 12.25, 1.5, 0.2, 10),  # starting values seen on the 17 Nov call
        Params(9.7, 1.5, 13.5, 1.5, 0.2, 12),
        Params(9.7, 1.5, 16.0, 1.5, 0.2, 12),
        Params(9.7, 1.5, 10.5, 1.5, 0.2, 10),
        Params(9.7, 1.5, 9.7, 1.5, 0.1, 9.7),  # identical distributions
        Params(10, 2.0, 10, 0.5, 0.3, 11),  # unequal spread
        Params(12, 1.0, 8, 1.0, 0.5, 10),  # reversed: disease scores lower
        Params(5, 0.0001, 6, 0.0001, 0.5, 5.5),  # extremely narrow
        Params(2, 3.0, 18, 3.0, 0.01, 10),  # rare disease, far apart
        Params(9.7, 1.5, 12.25, 1.5, 0.2, 80),  # threshold far above: no positive calls
        Params(9.7, 1.5, 12.25, 1.5, 0.2, -80),  # threshold far below: everyone positive
        Params(9.7, 1.5, 12.25, 1.5, 0.2, 25),  # 8 sd out: tails tiny but not zero
    ]
    rng = random.Random(210)
    for _ in range(40):
        fixed.append(
            Params(
                mu0=rng.uniform(0, 20),
                s0=rng.uniform(0.2, 6),
                mu1=rng.uniform(0, 20),
                s1=rng.uniform(0.2, 6),
                prev=rng.uniform(0.01, 0.99),
                thr=rng.uniform(0, 20),
            )
        )
    return fixed


def main() -> None:
    out = []
    for p in cases():
        out.append(
            {
                "p": {
                    "mu0": p.mu0,
                    "s0": p.s0,
                    "mu1": p.mu1,
                    "s1": p.s1,
                    "prev": p.prev,
                    "thr": p.thr,
                },
                "metrics": metrics_at(p, p.thr),
                "auc": auc(p),
                "auprc": auprc(p),
            }
        )
    OUT.write_text(json.dumps(out, indent=1))
    print(f"wrote {len(out)} cases to {OUT}")

    sampled = []
    rng = random.Random(2026)
    for p in cases()[:8] + cases()[12:20]:
        n1, n0, seed = rng.randint(1, 300), rng.randint(1, 300), rng.randrange(1 << 32)
        dis, non = draw(p, n1, n0, seed)
        pts = empirical_curve(dis, non, p.prev)
        sampled.append(
            {
                "p": {"mu0": p.mu0, "s0": p.s0, "mu1": p.mu1, "s1": p.s1, "prev": p.prev},
                "thr": p.thr,
                "n1": n1,
                "n0": n0,
                "seed": seed,
                "dis_head": dis[:5],
                "non_head": non[:5],
                "points": len(pts),
                "auc": empirical_auc(dis, non),
                "ap": empirical_ap(pts),
                "metrics": empirical_metrics_at(dis, non, p.prev, p.thr),
            }
        )
    # A sample of n people (the page's default): the split, then the scores; precision uses the
    # sample's own share n1 / n.
    for p in cases()[:8]:
        n, seed = rng.randint(20, 400), rng.randrange(1 << 32)
        dis, non = draw_cohort(p, n, seed)
        share = len(dis) / n
        pts = empirical_curve(dis, non, share)
        sampled.append(
            {
                "cohort": True,
                "p": {"mu0": p.mu0, "s0": p.s0, "mu1": p.mu1, "s1": p.s1, "prev": p.prev},
                "thr": p.thr,
                "n": n,
                "n1": len(dis),
                "n0": len(non),
                "seed": seed,
                "dis_head": dis[:5],
                "non_head": non[:5],
                "points": len(pts),
                "auc": empirical_auc(dis, non),
                "ap": empirical_ap(pts),
                "metrics": empirical_metrics_at(dis, non, share, p.thr),
            }
        )
    OUT_SAMPLING.write_text(json.dumps(sampled, indent=1))
    print(f"wrote {len(sampled)} sampling cases to {OUT_SAMPLING}")


if __name__ == "__main__":
    main()
