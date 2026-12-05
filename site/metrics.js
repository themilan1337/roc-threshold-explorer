/* Binormal ROC calculator maths. Plain functions, no DOM, so Node can test them.
   Mirrors src/roc_calc/metrics.py (the reference implementation); tests/golden.json holds
   values from the Python side that tests/js/metrics.test.mjs checks against this file. */
(function (root) {
  "use strict";

  var SQRT2 = Math.SQRT2;
  var SQRT_PI = Math.sqrt(Math.PI);

  // erfc(x) for x >= 0: positive-term series for x < 3, continued fraction for x >= 3.
  function erfcPos(x) {
    if (x < 3) {
      var term = x, sum = x, k = 0;
      while (term > 1e-17 * sum || k < 5) {
        k += 1;
        term *= (2 * x * x) / (2 * k + 1);
        sum += term;
        if (k > 400) break;
      }
      var erf = (2 / SQRT_PI) * Math.exp(-x * x) * sum;
      return 1 - erf;
    }
    var t = x;
    for (var j = 60; j >= 1; j--) t = x + (j / 2) / t;
    return Math.exp(-x * x) / (SQRT_PI * t);
  }

  function erfc(x) {
    return x >= 0 ? erfcPos(x) : 2 - erfcPos(-x);
  }

  // Standard normal CDF and survival function (accurate in both tails).
  function normCdf(z) { return 0.5 * erfc(-z / SQRT2); }
  function normSf(z) { return 0.5 * erfc(z / SQRT2); }
  function normPdf(x, mu, s) {
    var z = (x - mu) / s;
    return Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI));
  }

  // p = {mu0, s0, mu1, s1, prev, thr}: mu0, s0 = no disease; mu1, s1 = disease.
  // A score above the threshold is a positive result.
  function tprAt(p, t) { return normSf((t - p.mu1) / p.s1); }
  function fprAt(p, t) { return normSf((t - p.mu0) / p.s0); }

  function ratio(num, den) { return den > 0 ? num / den : null; }

  function metricsAt(p, t) {
    var sens = tprAt(p, t);
    var fpr = fprAt(p, t);   // keep the tail itself: 1 - (1 - tail) would round it to 0
    var spec = 1 - fpr;
    var tp = p.prev * sens, fn = p.prev * (1 - sens);
    var fp = (1 - p.prev) * fpr, tn = (1 - p.prev) * spec;
    return {
      sens: sens, spec: spec, fpr: fpr, fnr: 1 - sens,
      ppv: ratio(tp, tp + fp), npv: ratio(tn, tn + fn),
      accuracy: tp + tn,
      lrPlus: ratio(sens, fpr), lrMinus: ratio(1 - sens, spec),
      tp: tp, fn: fn, fp: fp, tn: tn,
      positiveRate: tp + fp
    };
  }

  // Standard binormal parameters: ROC(f) = Phi(a + b Phi^-1(f)), AUC = Phi(a / sqrt(1 + b^2)).
  function binormalAB(p) { return { a: (p.mu1 - p.mu0) / p.s1, b: p.s0 / p.s1 }; }

  function auc(p) { return normCdf((p.mu1 - p.mu0) / Math.sqrt(p.s0 * p.s0 + p.s1 * p.s1)); }

  // Threshold grid shared by the curves and the average-precision integral.
  function grid(p, n) {
    var m = Math.max(p.s0, p.s1);
    var lo = Math.min(p.mu0, p.mu1) - 8 * m;
    var hi = Math.max(p.mu0, p.mu1) + 8 * m;
    var out = new Array(n);
    // Descending: high threshold (nothing positive) first, so recall rises along the curve.
    for (var i = 0; i < n; i++) out[i] = hi - ((hi - lo) * i) / (n - 1);
    return out;
  }

  function curves(p, n) {
    n = n || 801;
    return grid(p, n).map(function (t) {
      var m = metricsAt(p, t);
      return { t: t, fpr: m.fpr, tpr: m.sens, ppv: m.ppv };
    });
  }

  // Area under the exact precision-recall curve: the integral of precision over recall (Boyd, Eng and
  // Page 2013, eq. 1). Trapezoids in recall between thresholds at mean + sd * z, z = -10..10 in n steps,
  // for both groups, so a narrow group is resolved as well as a wide one; thresholds with undefined
  // precision are skipped and recall 0 is anchored at the first defined precision. Mirrors
  // metrics.py auprc (within 1e-4 of adaptive quadrature over the page's input range).
  function auprc(p, n) {
    n = n || 1001;
    var ts = [];
    for (var i = 0; i < n; i++) {
      var z = -10 + (20 * i) / (n - 1);
      ts.push(p.mu1 + p.s1 * z, p.mu0 + p.s0 * z);
    }
    ts.sort(function (x, y) { return y - x; });
    var area = 0, r0 = 0, p0 = null;
    ts.forEach(function (t) {
      var m = metricsAt(p, t);
      if (m.ppv === null) return;
      if (p0 === null) p0 = m.ppv;
      area += (m.sens - r0) * (m.ppv + p0) / 2;
      r0 = m.sens; p0 = m.ppv;
    });
    return p0 === null ? null : area;
  }

  // ---------- sampling-noise mode (mirrors src/roc_calc/sampling.py) ----------
  // mulberry32: a small seeded generator, so one seed gives the same draw in Python and here.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), a | 1);
      t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Box-Muller, both values of each pair used.
  function normalDraws(rand, n, mu, s) {
    var out = [];
    while (out.length < n) {
      var r = Math.sqrt(-2 * Math.log(1 - rand())), a = 2 * Math.PI * rand();
      out.push(mu + s * r * Math.cos(a));
      if (out.length < n) out.push(mu + s * r * Math.sin(a));
    }
    return out;
  }

  // Disease scores first, then no-disease scores, from one stream.
  function draw(p, n1, n0, seed) {
    var rand = mulberry32(seed);
    return { dis: normalDraws(rand, n1, p.mu1, p.s1), non: normalDraws(rand, n0, p.mu0, p.s0) };
  }

  // A sample of n people: each has the disease with probability prev (one uniform each, u < prev);
  // a round that leaves a group empty is drawn again, since the curves need both groups. Then the
  // disease scores, then the no-disease scores, from the same stream. Mirrors sampling.py draw_cohort.
  function drawCohort(p, n, seed) {
    var rand = mulberry32(seed), k = 0;
    for (var round = 0; round < 1000; round++) {
      k = 0;
      for (var i = 0; i < n; i++) if (rand() < p.prev) k++;
      if (k > 0 && k < n) break;
    }
    if (k === 0) k = 1; else if (k === n) k = n - 1;
    return { dis: normalDraws(rand, k, p.mu1, p.s1), non: normalDraws(rand, n - k, p.mu0, p.s0) };
  }

  // Precision at the given prevalence: the page's for fixed group sizes, the sample's own share n1 / n for a
  // sample of n people (then it is the plain count ratio TP / (TP + FP)).
  function ppvOf(prev, tpr, fpr) { return ratio(prev * tpr, prev * tpr + (1 - prev) * fpr); }

  // Points at every distinct score, highest first, from (0, 0) to (1, 1); ties enter together.
  function empiricalCurve(sample, prev) {
    var n1 = sample.dis.length, n0 = sample.non.length, all = [];
    sample.dis.forEach(function (x) { all.push([x, 1]); });
    sample.non.forEach(function (x) { all.push([x, 0]); });
    all.sort(function (a, b) { return b[0] - a[0]; });
    var pts = [{ t: Infinity, tpr: 0, fpr: 0, ppv: null }], k1 = 0, k0 = 0, i = 0;
    while (i < all.length) {
      var x = all[i][0];
      while (i < all.length && all[i][0] === x) { if (all[i][1]) k1++; else k0++; i++; }
      pts.push({ t: x, tpr: k1 / n1, fpr: k0 / n0, ppv: ppvOf(prev, k1 / n1, k0 / n0) });
    }
    return pts;
  }

  // Trapezoids under the empirical ROC: equal to the Mann-Whitney statistic, ties counted half.
  function empiricalAuc(pts) {
    var a = 0;
    for (var i = 1; i < pts.length; i++) a += (pts[i].fpr - pts[i - 1].fpr) * (pts[i].tpr + pts[i - 1].tpr) / 2;
    return a;
  }

  // Step sum AP = sum (R_n - R_{n-1}) P_n, as sklearn.metrics.average_precision_score.
  function empiricalAp(pts) {
    var area = 0, r0 = 0;
    pts.forEach(function (c) {
      if (c.ppv !== null && c.tpr > r0) { area += (c.tpr - r0) * c.ppv; r0 = c.tpr; }
    });
    return area;
  }

  function empiricalMetricsAt(sample, prev, t) {
    var above = function (xs) { return xs.filter(function (x) { return x > t; }).length; };
    var tp = above(sample.dis), fp = above(sample.non);
    var sens = tp / sample.dis.length, fpr = fp / sample.non.length, spec = 1 - fpr;
    return {
      sens: sens, spec: spec, fpr: fpr,
      ppv: ppvOf(prev, sens, fpr),
      npv: ratio(spec * (1 - prev), spec * (1 - prev) + (1 - sens) * prev),
      tpCount: tp, fpCount: fp
    };
  }

  var api = {
    erfc: erfc, normCdf: normCdf, normSf: normSf, normPdf: normPdf,
    tprAt: tprAt, fprAt: fprAt, metricsAt: metricsAt, auc: auc, binormalAB: binormalAB,
    curves: curves, auprc: auprc,
    mulberry32: mulberry32, draw: draw, drawCohort: drawCohort, empiricalCurve: empiricalCurve,
    empiricalAuc: empiricalAuc, empiricalAp: empiricalAp, empiricalMetricsAt: empiricalMetricsAt
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ROC = api;
})(typeof self !== "undefined" ? self : this);
