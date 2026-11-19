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

  // Average precision: trapezoid area under precision vs recall over the grid, skipping
  // points where precision is undefined; recall 0 is anchored at the first defined precision.
  function averagePrecision(p, n) {
    var pts = curves(p, n || 2001).filter(function (c) { return c.ppv !== null; });
    if (pts.length < 2) return null;
    var area = 0, r0 = 0, p0 = pts[0].ppv;
    for (var i = 0; i < pts.length; i++) {
      var c = pts[i];
      area += (c.tpr - r0) * (c.ppv + p0) / 2;
      r0 = c.tpr; p0 = c.ppv;
    }
    return area;
  }

  var api = {
    erfc: erfc, normCdf: normCdf, normSf: normSf, normPdf: normPdf,
    tprAt: tprAt, fprAt: fprAt, metricsAt: metricsAt, auc: auc,
    curves: curves, averagePrecision: averagePrecision
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ROC = api;
})(typeof self !== "undefined" ? self : this);
