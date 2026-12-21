import itertools
import json
import math
import shutil
import subprocess
from pathlib import Path

import pytest

from roc_calc.metrics import Params, auc, auprc, curves, metrics_at

ROOT = Path(__file__).resolve().parent.parent
BASE = Params(mu0=9.7, s0=1.5, mu1=12.25, s1=1.5, prev=0.2, thr=10)


def test_hand_computed_sensitivity_specificity():
    # z = (10 - 12.25) / 1.5 = -1.5 for disease; z = (10 - 9.7) / 1.5 = 0.2 for no disease.
    m = metrics_at(BASE, 10)
    assert m["sens"] == pytest.approx(0.9331927987, abs=1e-9)  # Phi(1.5)
    assert m["spec"] == pytest.approx(0.5792597094, abs=1e-9)  # Phi(0.2)


def test_ppv_npv_are_bayes_rule():
    m = metrics_at(BASE, 11)
    se, sp, pr = m["sens"], m["spec"], BASE.prev
    assert m["ppv"] == pytest.approx(se * pr / (se * pr + (1 - sp) * (1 - pr)))
    assert m["npv"] == pytest.approx(sp * (1 - pr) / (sp * (1 - pr) + (1 - se) * pr))


def test_counts_add_up_to_one():
    m = metrics_at(BASE, 10.3)
    assert m["tp"] + m["fn"] == pytest.approx(BASE.prev)
    assert m["fp"] + m["tn"] == pytest.approx(1 - BASE.prev)
    assert m["accuracy"] == pytest.approx(m["tp"] + m["tn"])


def test_prevalence_changes_ppv_but_not_sens_spec():
    lo = metrics_at(Params(9.7, 1.5, 12.25, 1.5, 0.1, 11), 11)
    hi = metrics_at(Params(9.7, 1.5, 12.25, 1.5, 0.2, 11), 11)
    assert lo["sens"] == hi["sens"] and lo["spec"] == hi["spec"]
    assert lo["ppv"] < hi["ppv"]
    assert lo["npv"] > hi["npv"]


def test_analytic_values_match_hand_checked_values():
    # Hand-checked values: AUC 0.999 and 0.646, PPV 0.510 for these parameters.
    far = Params(9.7, 1.5, 16.0, 1.5, 0.2)
    near = Params(9.7, 1.5, 10.5, 1.5, 0.2)
    assert auc(far) == pytest.approx(0.999, abs=0.001)
    assert auc(near) == pytest.approx(0.646, abs=0.002)
    assert metrics_at(BASE, 11)["ppv"] == pytest.approx(0.510, abs=0.01)
    assert metrics_at(BASE, 11)["spec"] == pytest.approx(0.802, abs=0.01)


def test_identical_distributions_are_the_chance_case():
    p = Params(9.7, 1.5, 9.7, 1.5, 0.1)
    assert auc(p) == pytest.approx(0.5)
    for t in (7, 9.7, 12):
        m = metrics_at(p, t)
        assert m["sens"] == pytest.approx(1 - m["spec"])  # diagonal ROC
        assert m["ppv"] == pytest.approx(0.1)  # PPV equals prevalence
        assert m["npv"] == pytest.approx(0.9)  # NPV equals 1 - prevalence
    assert auprc(p) == pytest.approx(0.1, abs=1e-6)


def test_auc_matches_monte_carlo():
    import random

    rng = random.Random(1)
    p = Params(9.7, 1.0, 11.0, 2.0, 0.5)
    wins = sum(rng.gauss(p.mu1, p.s1) > rng.gauss(p.mu0, p.s0) for _ in range(200_000))
    assert auc(p) == pytest.approx(wins / 200_000, abs=0.004)


def test_auc_equals_area_under_roc_curve():
    p = Params(9.7, 1.5, 12.25, 2.0, 0.3)
    pts = curves(p, 4001)
    area = sum(
        (b["fpr"] - a["fpr"]) * (a["tpr"] + b["tpr"]) / 2 for a, b in itertools.pairwise(pts)
    )
    assert area == pytest.approx(auc(p), abs=1e-5)


def test_reversed_scores_give_auc_below_half():
    assert auc(Params(12, 1, 8, 1, 0.5)) < 0.01


def test_undefined_values_are_none_not_errors():
    far_above = metrics_at(BASE, 80)  # nobody is called positive
    assert far_above["ppv"] is None and far_above["lr_plus"] is None
    far_below = metrics_at(BASE, -80)  # everybody is called positive
    assert far_below["npv"] is None and far_below["lr_minus"] is None


def test_auprc_never_below_prevalence_for_informative_test():
    p = Params(9.7, 1.5, 12.25, 1.5, 0.2)
    assert auprc(p) > p.prev
    assert 0 < auprc(p) <= 1


def test_erfc_reference_values():
    from roc_calc.metrics import norm_cdf

    assert norm_cdf(0) == 0.5
    assert math.isclose(norm_cdf(1.96), 0.9750021048517795, rel_tol=1e-12)


def _close(a, b, rel=1e-12):
    """Equal up to the last few bits: libm on macOS and Linux can differ in the final digit."""
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(_close(a[k], b[k], rel) for k in a)
    if isinstance(a, float) and isinstance(b, (int, float)):
        return math.isclose(a, b, rel_tol=rel, abs_tol=0.0) or a == b
    return a == b


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_javascript_matches_python_golden_values():
    golden = ROOT / "tests" / "golden.json"
    data = json.loads(golden.read_text())
    for case in data:  # golden file is the Python side's own output: re-derive and compare
        p = Params(**case["p"])
        assert _close(metrics_at(p, p.thr), case["metrics"])
        assert _close(auc(p), case["auc"])
    result = subprocess.run(
        ["node", "--test", *sorted(str(f) for f in (ROOT / "tests" / "js").glob("*.test.mjs"))],
        capture_output=True,
        check=False,
        text=True,
        cwd=ROOT,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_binormal_form_and_auc_closed_form():
    # ROC(f) = Phi(a + b Phi^-1(f)) and AUC = Phi(a / sqrt(1 + b^2)) (pROC auc docs; easyROC).
    from statistics import NormalDist

    from roc_calc.metrics import binormal_ab

    nd = NormalDist()
    for p in (BASE, Params(9.7, 1.0, 12.25, 2.0, 0.3), Params(10, 2.5, 11, 0.8, 0.1)):
        a, b = binormal_ab(p)
        assert auc(p) == pytest.approx(nd.cdf(a / math.sqrt(1 + b * b)), abs=1e-12)
        for c in curves(p, 201):
            if 1e-12 < c["fpr"] < 1 - 1e-12:
                assert c["tpr"] == pytest.approx(nd.cdf(a + b * nd.inv_cdf(c["fpr"])), abs=1e-9)


def test_unequal_sds_make_the_roc_cross_the_diagonal():
    # a + b z = z at z = a / (1 - b): with b != 1 the curve meets the chance line there.
    from statistics import NormalDist

    from roc_calc.metrics import binormal_ab, fpr_at, tpr_at

    nd = NormalDist()
    p = Params(9.7, 3.0, 12.25, 1.5, 0.2)  # b = 2
    a, b = binormal_ab(p)
    f = nd.cdf(a / (1 - b))
    t = p.mu0 + p.s0 * nd.inv_cdf(1 - f)  # the threshold where FPR = f
    assert fpr_at(p, t) == pytest.approx(f)
    assert tpr_at(p, t) == pytest.approx(f, abs=1e-9)
    strict = p.mu0 + 5 * p.s0  # a very high threshold: the wider no-disease tail wins
    assert tpr_at(p, strict) < fpr_at(p, strict)


@pytest.mark.parametrize(
    "p",
    [
        Params(9.7, 1.5, 12.25, 1.5, 0.2),  # Good predictor (the default view)
        Params(9.7, 1.5, 12.25, 1.5, 0.01),  # Good predictor, low prevalence
        Params(9.7, 1.5, 13.5, 1.5, 0.01),  # means further apart, rare disease
        Params(9.0, 1.5, 12.0, 1.5, 0.25),  # a second reference parameter set
        Params(9.7, 4.0, 16.0, 0.3, 0.2),  # narrow disease group (old grid: 0.0015 off)
        Params(9.7, 0.05, 12.25, 20.0, 0.01),  # narrow no-disease group, very wide disease group
        Params(10.0, 2.0, 10.0, 0.5, 0.3),  # unequal spreads, same mean
        Params(12.0, 1.0, 8.0, 1.0, 0.5),  # reversed scores
    ],
)
def test_auprc_is_the_integral_of_precision_over_recall(p):
    # Boyd, Eng and Page 2013, eq. 1: AUPRC = integral of Prec(c) dP(Y <= c), Y = disease scores.
    from scipy import integrate, stats

    def f(c):
        tp = p.prev * stats.norm.sf(c, p.mu1, p.s1)
        fp = (1 - p.prev) * stats.norm.sf(c, p.mu0, p.s0)
        return (tp / (tp + fp) if tp + fp > 0 else 0.0) * stats.norm.pdf(c, p.mu1, p.s1)

    lo, hi = p.mu1 - 12 * p.s1, p.mu1 + 12 * p.s1
    cuts = sorted({lo, hi, *(x for x in (p.mu0, p.mu1) if lo < x < hi)})
    exact = sum(
        integrate.quad(f, a, b, limit=400, epsabs=1e-13)[0] for a, b in itertools.pairwise(cuts)
    )
    assert auprc(p) == pytest.approx(exact, abs=1e-4)
