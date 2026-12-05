import itertools
import math
import random
import statistics

import numpy as np
import pytest
from sklearn.metrics import (
    average_precision_score,
    precision_recall_curve,
    roc_auc_score,
    roc_curve,
)

from roc_calc.metrics import Params, auc, auprc, metrics_at
from roc_calc.sampling import (
    draw,
    draw_cohort,
    empirical_ap,
    empirical_auc,
    empirical_curve,
    empirical_metrics_at,
    mulberry32,
)

BASE = Params(mu0=9.7, s0=1.5, mu1=12.25, s1=1.5, prev=0.2, thr=10)


def _sk(dis, non, prev):
    y = np.r_[np.ones(len(dis)), np.zeros(len(non))]
    s = np.r_[dis, non]
    w = np.r_[np.full(len(dis), prev / len(dis)), np.full(len(non), (1 - prev) / len(non))]
    return y, s, w


def test_mulberry32_reference_values():
    # First outputs for seed 1, as JavaScript's mulberry32 prints them (tests/js checks the same).
    r = mulberry32(1)
    assert [round(r(), 10) for _ in range(3)] == [0.6270739406, 0.0027357212, 0.52744704]


def test_draws_follow_the_normal_distributions():
    dis, non = draw(BASE, 20_000, 20_000, seed=7)
    assert statistics.fmean(dis) == pytest.approx(BASE.mu1, abs=0.04)
    assert statistics.fmean(non) == pytest.approx(BASE.mu0, abs=0.04)
    assert statistics.stdev(dis) == pytest.approx(BASE.s1, abs=0.04)
    assert statistics.stdev(non) == pytest.approx(BASE.s0, abs=0.04)


@pytest.mark.parametrize("seed,n1,n0,prev", [(1, 50, 200, 0.2), (2, 30, 30, 0.1), (3, 7, 400, 0.5)])
def test_roc_points_and_auc_match_sklearn(seed, n1, n0, prev):
    dis, non = draw(BASE, n1, n0, seed)
    y, s, _ = _sk(dis, non, prev)
    fpr, tpr, _ = roc_curve(y, s, drop_intermediate=False)
    pts = empirical_curve(dis, non, prev)
    assert [c["fpr"] for c in pts] == pytest.approx(list(fpr))
    assert [c["tpr"] for c in pts] == pytest.approx(list(tpr))
    assert empirical_auc(dis, non) == pytest.approx(roc_auc_score(y, s))


@pytest.mark.parametrize("seed,n1,n0,prev", [(1, 50, 200, 0.2), (2, 30, 30, 0.1), (3, 7, 400, 0.5)])
def test_prevalence_weighted_precision_and_ap_match_sklearn(seed, n1, n0, prev):
    dis, non = draw(BASE, n1, n0, seed)
    y, s, w = _sk(dis, non, prev)
    prec, rec, _ = precision_recall_curve(y, s, sample_weight=w)
    # sklearn lists points from the lowest threshold up and ends at (recall 0, precision 1)
    # as a convention; ours runs from the highest threshold down and skips that end point.
    pts = empirical_curve(dis, non, prev)[1:]
    assert [c["tpr"] for c in pts] == pytest.approx(list(rec[:-1][::-1]))
    assert [c["ppv"] for c in pts] == pytest.approx(list(prec[:-1][::-1]))
    ap = empirical_ap(empirical_curve(dis, non, prev))
    assert ap == pytest.approx(average_precision_score(y, s, sample_weight=w))


def test_weights_change_nothing_when_the_sample_ratio_is_the_prevalence():
    dis, non = draw(BASE, 40, 160, seed=5)  # 40 / 200 = 0.2 = prevalence
    y, s, _ = _sk(dis, non, 0.2)
    assert empirical_ap(empirical_curve(dis, non, 0.2)) == pytest.approx(
        average_precision_score(y, s)
    )


def test_ties_enter_together_and_auc_counts_them_half():
    dis, non = [1.0, 2.0, 2.0], [0.0, 2.0]
    pts = empirical_curve(dis, non, 0.5)
    assert [(c["tpr"], c["fpr"]) for c in pts] == [(0, 0), (2 / 3, 1 / 2), (1, 1 / 2), (1, 1)]
    y, s, _ = _sk(dis, non, 0.5)
    assert empirical_auc(dis, non) == pytest.approx(roc_auc_score(y, s))


def test_metrics_at_threshold_match_sklearn_confusion_counts():
    dis, non = draw(BASE, 60, 240, seed=11)
    m = empirical_metrics_at(dis, non, 0.2, 10.0)
    assert m["sens"] == sum(x > 10 for x in dis) / 60
    assert m["spec"] == pytest.approx(sum(x <= 10 for x in non) / 240)
    se, sp = m["sens"], m["spec"]
    assert m["ppv"] == pytest.approx(se * 0.2 / (se * 0.2 + (1 - sp) * 0.8))
    assert m["npv"] == pytest.approx(sp * 0.8 / (sp * 0.8 + (1 - se) * 0.2))


def test_large_samples_converge_to_the_exact_values():
    dis, non = draw(BASE, 20_000, 20_000, seed=3)
    exact = metrics_at(BASE, 10)
    m = empirical_metrics_at(dis, non, 0.2, 10)
    for k in ("sens", "spec", "ppv", "npv"):
        assert m[k] == pytest.approx(exact[k], abs=0.01)
    pts = empirical_curve(dis, non, 0.2)
    area = sum(
        (b["fpr"] - a["fpr"]) * (a["tpr"] + b["tpr"]) / 2 for a, b in itertools.pairwise(pts)
    )
    assert area == pytest.approx(auc(BASE), abs=0.005)
    assert empirical_ap(pts) == pytest.approx(auprc(BASE), abs=0.01)


def test_sampling_spread_of_sensitivity_is_binomial():
    # Over many draws of n1 = 50, the sensitivity has sd sqrt(Se (1 - Se) / 50).
    se = metrics_at(BASE, 10)["sens"]
    vals = [empirical_metrics_at(*draw(BASE, 50, 50, seed), 0.2, 10)["sens"] for seed in range(400)]
    assert statistics.stdev(vals) == pytest.approx(math.sqrt(se * (1 - se) / 50), rel=0.15)


def test_identical_groups_give_ap_near_prevalence():
    p = Params(9.7, 1.5, 9.7, 1.5, 0.1)
    rng = random.Random(0)
    aps = [empirical_ap(empirical_curve(*draw(p, 200, 200, rng.randrange(1 << 31)), 0.1))]
    assert aps[0] == pytest.approx(0.1, abs=0.05)


def test_cohort_split_follows_the_prevalence():
    # The number with the disease in a sample of 250 is binomial(250, 0.2): mean 50, sd sqrt(40).
    ks = [len(draw_cohort(BASE, 250, seed)[0]) for seed in range(400)]
    assert statistics.fmean(ks) == pytest.approx(50, abs=1.0)
    assert statistics.stdev(ks) == pytest.approx(math.sqrt(250 * 0.2 * 0.8), rel=0.15)


def test_cohort_never_leaves_a_group_empty():
    rare = Params(9.7, 1.5, 13.5, 1.5, 0.001)
    for seed in range(50):
        dis, non = draw_cohort(rare, 20, seed)
        assert len(dis) >= 1 and len(non) >= 1 and len(dis) + len(non) == 20


def test_cohort_precision_is_the_plain_count_ratio():
    # With the sample's own share as the prevalence, precision and AP are sklearn's unweighted ones.
    dis, non = draw_cohort(BASE, 300, seed=9)
    share = len(dis) / 300
    y, s, _ = _sk(dis, non, share)
    pts = empirical_curve(dis, non, share)
    prec, _, _ = precision_recall_curve(y, s)
    assert [c["ppv"] for c in pts[1:]] == pytest.approx(list(prec[:-1][::-1]))
    assert empirical_ap(pts) == pytest.approx(average_precision_score(y, s))
    m = empirical_metrics_at(dis, non, share, 10.0)
    tp, fp = sum(x > 10 for x in dis), sum(x > 10 for x in non)
    assert m["ppv"] == pytest.approx(tp / (tp + fp))
