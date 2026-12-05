"""Binormal diagnostic-test maths: reference implementation for site/metrics.js.

Disease scores ~ Normal(mu1, s1), no-disease scores ~ Normal(mu0, s0); a score above the
threshold is a positive result. Everything is analytic (no random sampling).
"""

from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class Params:
    mu0: float  # no-disease mean
    s0: float  # no-disease standard deviation
    mu1: float  # disease mean
    s1: float  # disease standard deviation
    prev: float  # prevalence of disease, 0..1
    thr: float = 0.0  # threshold


def norm_cdf(z: float) -> float:
    return 0.5 * math.erfc(-z / math.sqrt(2))


def norm_sf(z: float) -> float:
    return 0.5 * math.erfc(z / math.sqrt(2))


def tpr_at(p: Params, t: float) -> float:
    return norm_sf((t - p.mu1) / p.s1)


def fpr_at(p: Params, t: float) -> float:
    return norm_sf((t - p.mu0) / p.s0)


def _ratio(num: float, den: float) -> float | None:
    return num / den if den > 0 else None


def metrics_at(p: Params, t: float) -> dict[str, float | None]:
    sens = tpr_at(p, t)
    fpr = fpr_at(p, t)
    spec = 1 - fpr
    tp, fn = p.prev * sens, p.prev * (1 - sens)
    fp, tn = (1 - p.prev) * fpr, (1 - p.prev) * spec
    return {
        "sens": sens,
        "spec": spec,
        "ppv": _ratio(tp, tp + fp),
        "npv": _ratio(tn, tn + fn),
        "accuracy": tp + tn,
        "lr_plus": _ratio(sens, fpr),
        "lr_minus": _ratio(1 - sens, spec),
        "tp": tp,
        "fn": fn,
        "fp": fp,
        "tn": tn,
    }


def auc(p: Params) -> float:
    """P(random disease score > random no-disease score) = Phi((mu1-mu0)/sqrt(s0^2+s1^2))."""
    return norm_cdf((p.mu1 - p.mu0) / math.sqrt(p.s0**2 + p.s1**2))


def grid(p: Params, n: int) -> list[float]:
    m = max(p.s0, p.s1)
    lo = min(p.mu0, p.mu1) - 8 * m
    hi = max(p.mu0, p.mu1) + 8 * m
    return [hi - (hi - lo) * i / (n - 1) for i in range(n)]


def curves(p: Params, n: int = 801) -> list[dict[str, float | None]]:
    out = []
    for t in grid(p, n):
        m = metrics_at(p, t)
        out.append({"t": t, "fpr": fpr_at(p, t), "tpr": m["sens"], "ppv": m["ppv"]})
    return out


def auprc(p: Params, n: int = 1001) -> float | None:
    """Area under the exact precision-recall curve: the integral of precision over recall
    (Boyd, Eng and Page 2013, eq. 1). Trapezoids in recall between thresholds placed at
    mean + sd * z, z = -10..10 in n steps, for both groups (so a narrow group is resolved
    as well as a wide one), skipping thresholds where precision is undefined; recall 0 is
    anchored at the first defined precision. Within 1e-4 of adaptive quadrature over the
    page's whole input range (README)."""
    zs = [-10 + 20 * i / (n - 1) for i in range(n)]
    ts = sorted([p.mu1 + p.s1 * z for z in zs] + [p.mu0 + p.s0 * z for z in zs], reverse=True)
    area, r0, p0 = 0.0, 0.0, None
    for t in ts:
        m = metrics_at(p, t)
        if m["ppv"] is None:
            continue
        if p0 is None:
            p0 = m["ppv"]
        area += (m["sens"] - r0) * (m["ppv"] + p0) / 2
        r0, p0 = m["sens"], m["ppv"]
    return None if p0 is None else area


def binormal_ab(p: Params) -> tuple[float, float]:
    """Standard binormal parameters: ROC(f) = Phi(a + b Phi^-1(f)), a = (mu1-mu0)/s1, b = s0/s1."""
    return (p.mu1 - p.mu0) / p.s1, p.s0 / p.s1
