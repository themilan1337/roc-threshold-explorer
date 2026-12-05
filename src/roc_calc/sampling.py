"""Sampling-noise mode: reference implementation for the sampling part of site/metrics.js.

Draw n1 disease and n0 no-disease scores from the two normal distributions with a seeded
generator, then compute the empirical ROC and precision-recall curves from those scores.

- Generator: mulberry32 (32-bit integer arithmetic, reproduced bit for bit in JavaScript) and
  the Box-Muller transform, so the page and this module draw the same numbers for one seed.
- Two designs. A sample of n people (draw_cohort, the page's default since 5 Dec): each person
  has the disease with probability prev, and precision is the plain count ratio TP / (TP + FP),
  which is the weighted form below with the sample's own share n1 / n. Fixed group sizes
  (draw, the page's override): precision uses the prevalence on the page, not the class ratio
  of the sample, so each disease case counts prev / n1 and each no-disease case
  (1 - prev) / n0. scikit-learn gives the same numbers when passed these weights as
  sample_weight (tests/test_sampling.py).
- A score above the threshold is positive. Curve points are taken at every distinct score,
  highest first, as in sklearn.metrics.roc_curve (drop_intermediate=False).
- Average precision is the step sum AP = sum_n (R_n - R_{n-1}) P_n, not a trapezoid: linear
  interpolation between PR points "can be too optimistic" (scikit-learn docs).
"""

from __future__ import annotations

import math

from roc_calc.metrics import Params

MASK = 0xFFFFFFFF


def _imul(a: int, b: int) -> int:
    """JavaScript Math.imul: low 32 bits of the product, as an unsigned int."""
    return (a * b) & MASK


def mulberry32(seed: int):
    state = seed & MASK

    def nxt() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & MASK
        t = state
        t = _imul(t ^ (t >> 15), t | 1)
        t ^= (t + _imul(t ^ (t >> 7), t | 61)) & MASK
        return ((t ^ (t >> 14)) & MASK) / 4294967296

    return nxt


def normal_draws(rand, n: int, mu: float, s: float) -> list[float]:
    """n draws from Normal(mu, s); Box-Muller, both values of each pair used."""
    out: list[float] = []
    while len(out) < n:
        u1 = 1.0 - rand()  # in (0, 1], so log(u1) is finite
        u2 = rand()
        r = math.sqrt(-2.0 * math.log(u1))
        out.append(mu + s * r * math.cos(2 * math.pi * u2))
        if len(out) < n:
            out.append(mu + s * r * math.sin(2 * math.pi * u2))
    return out


def draw(p: Params, n1: int, n0: int, seed: int) -> tuple[list[float], list[float]]:
    """Disease scores first, then no-disease scores, from one stream."""
    rand = mulberry32(seed)
    return normal_draws(rand, n1, p.mu1, p.s1), normal_draws(rand, n0, p.mu0, p.s0)


def cohort_split(rand, n: int, prev: float, rounds: int = 1000) -> int:
    """How many of n people have the disease: each one with probability prev (n uniforms per
    round, u < prev is disease). A round that leaves either group empty is drawn again, since
    the curves need both groups (the binomial conditioned on 1..n-1); after `rounds` empty
    rounds the empty group gets one person, which needs n and prev far outside the page's range."""
    for _ in range(rounds):
        k = sum(rand() < prev for _ in range(n))
        if 0 < k < n:
            return k
    return 1 if k == 0 else n - 1


def draw_cohort(p: Params, n: int, seed: int) -> tuple[list[float], list[float]]:
    """A sample of n people from the population: the split first (cohort_split), then the
    disease scores, then the no-disease scores, all from one stream."""
    rand = mulberry32(seed)
    n1 = cohort_split(rand, n, p.prev)
    return normal_draws(rand, n1, p.mu1, p.s1), normal_draws(rand, n - n1, p.mu0, p.s0)


def _ppv(prev: float, tpr: float, fpr: float) -> float | None:
    num = prev * tpr
    den = num + (1 - prev) * fpr
    return num / den if den > 0 else None


def empirical_curve(dis: list[float], non: list[float], prev: float) -> list[dict]:
    """Points from 'nobody positive' (0, 0) to 'everybody positive' (1, 1)."""
    n1, n0 = len(dis), len(non)
    scores = sorted([(x, 1) for x in dis] + [(x, 0) for x in non], key=lambda c: -c[0])
    pts = [{"t": math.inf, "tpr": 0.0, "fpr": 0.0, "ppv": None}]
    k1 = k0 = 0
    i = 0
    while i < len(scores):
        x = scores[i][0]
        while i < len(scores) and scores[i][0] == x:  # ties enter together
            if scores[i][1]:
                k1 += 1
            else:
                k0 += 1
            i += 1
        tpr, fpr = k1 / n1, k0 / n0
        pts.append({"t": x, "tpr": tpr, "fpr": fpr, "ppv": _ppv(prev, tpr, fpr)})
    return pts


def empirical_auc(dis: list[float], non: list[float]) -> float:
    """Mann-Whitney: share of (disease, no-disease) pairs ranked right, ties count half."""
    wins = 0.0
    for a in dis:
        for b in non:
            wins += 1.0 if a > b else 0.5 if a == b else 0.0
    return wins / (len(dis) * len(non))


def empirical_ap(pts: list[dict]) -> float:
    area, r0 = 0.0, 0.0
    for c in pts:
        if c["ppv"] is not None and c["tpr"] > r0:
            area += (c["tpr"] - r0) * c["ppv"]
            r0 = c["tpr"]
    return area


def empirical_metrics_at(dis: list[float], non: list[float], prev: float, t: float) -> dict:
    sens = sum(x > t for x in dis) / len(dis)
    fpr = sum(x > t for x in non) / len(non)
    spec = 1 - fpr
    npv_den = spec * (1 - prev) + (1 - sens) * prev
    return {
        "sens": sens,
        "spec": spec,
        "ppv": _ppv(prev, sens, fpr),
        "npv": spec * (1 - prev) / npv_den if npv_den > 0 else None,
    }
