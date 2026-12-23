(function () {
  "use strict";
  var R = window.ROC;
  var NS = "http://www.w3.org/2000/svg";
  var XMIN = 0, XMAX = 20, NMAX = 5000, NSMIN = 20, NSMAX = 10000;

  var DEFAULTS = { mu0: 9.7, s0: 1.5, mu1: 12.25, s1: 1.5, prev: 0.2, thr: 10 };
  var PRESETS = {
    start: DEFAULTS,
    apart: { mu0: 9.7, s0: 1.5, mu1: 16, s1: 1.5, prev: 0.2, thr: 12.5 },
    close: { mu0: 9.7, s0: 1.5, mu1: 10.5, s1: 1.5, prev: 0.2, thr: 10 },
    same: { mu0: 9.7, s0: 1.5, mu1: 9.7, s1: 1.5, prev: 0.2, thr: 10 },
    rare: Object.assign({}, DEFAULTS, { prev: 0.01 })  // the Good predictor in a population where the disease is rare
  };
  // slider range (what the slider offers) and hard range (what a typed number may be)
  var SPEC = [
    { k: "thr", label: "Threshold", min: 0, max: 20, step: 0.05, lo: -50, hi: 100, dec: 2, group: "Decision" },
    { k: "prev", label: "Prevalence", min: 0.01, max: 0.99, step: 0.01, lo: 0.001, hi: 0.999, dec: 3, group: "How common" },
    { k: "mu1", label: "Disease mean", min: 0, max: 20, step: 0.05, lo: 0, hi: 20, dec: 2, group: "The two populations", cls: "dis" },
    { k: "s1", label: "Disease SD", min: 0.1, max: 8, step: 0.05, lo: 0.05, hi: 20, dec: 2, cls: "dis" },
    { k: "mu0", label: "Non-Disease mean", min: 0, max: 20, step: 0.05, lo: 0, hi: 20, dec: 2, cls: "non" },
    { k: "s0", label: "Non-Disease SD", min: 0.1, max: 8, step: 0.05, lo: 0.05, hi: 20, dec: 2, cls: "non" }
  ];

  var state = Object.assign({}, DEFAULTS);
  // ns: sample size (each person has the disease with probability prev); fixed: set n1 and n0 by hand instead
  var opts = { linkSd: true, weighted: true, N: 1000, mode: "exact", ns: 250, fixed: false, n1: 50, n0: 200, seed: 1, others: false };
  var inputs = {};

  // ---------- helpers ----------
  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var a in attrs) n.setAttribute(a, attrs[a]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function f3(x) { return x === null ? "n/a" : x.toFixed(3); }
  function pct(x) { return x === null ? "n/a" : (100 * x).toFixed(1) + "%"; }
  function spec(k) { return SPEC.filter(function (s) { return s.k === k; })[0]; }
  function snap(k, v) {
    var s = spec(k);
    return clamp(+v, s.lo, s.hi);
  }

  // ---------- URL hash ----------
  function readHash() {
    try {
      var q = new URLSearchParams(location.hash.slice(1));
      SPEC.forEach(function (s) {
        var v = parseFloat(q.get(s.k));
        if (isFinite(v)) state[s.k] = snap(s.k, v);
      });
      if (q.get("w") === "0") opts.weighted = false;
      var n = parseInt(q.get("n"), 10);
      if (n >= 10 && n <= 1e6) opts.N = n;
      if (q.get("mode") === "s") opts.mode = "sample";
      var n1 = parseInt(q.get("n1"), 10), n0 = parseInt(q.get("n0"), 10), seed = parseInt(q.get("seed"), 10), ns = parseInt(q.get("ns"), 10);
      if (n1 >= 1 && n1 <= NMAX) opts.n1 = n1;
      if (n0 >= 1 && n0 <= NMAX) opts.n0 = n0;
      if (ns >= NSMIN && ns <= NSMAX) opts.ns = ns;
      // links made before 5 Dec carry n1 and n0 but no ns: they keep their fixed group sizes
      if (q.get("fx") === "1" || (q.get("mode") === "s" && q.has("n1") && !q.has("ns"))) opts.fixed = true;
      if (seed >= 0 && seed < 4294967296) opts.seed = seed;
      if (q.get("k") === "1") opts.others = true;
    } catch (e) { /* hash is a convenience only */ }
    opts.linkSd = state.s0 === state.s1;
  }
  function writeHash() {
    try {
      var q = new URLSearchParams();
      SPEC.forEach(function (s) { q.set(s.k, +state[s.k].toFixed(4)); });
      if (!opts.weighted) q.set("w", "0");
      if (opts.N !== 1000) q.set("n", opts.N);
      if (opts.mode === "sample") {
        q.set("mode", "s");
        if (opts.fixed) { q.set("fx", "1"); q.set("n1", opts.n1); q.set("n0", opts.n0); } else q.set("ns", opts.ns);
        q.set("seed", opts.seed); if (opts.others) q.set("k", "1");
      }
      history.replaceState(null, "", "#" + q.toString());
    } catch (e) { /* file:// or sandbox */ }
  }

  // ---------- controls ----------
  function buildControls() {
    var box = document.getElementById("controls");
    var lastGroup = "";
    SPEC.forEach(function (s) {
      if (s.group && s.group !== lastGroup) {
        var h = document.createElement("h3");
        h.className = "group-h"; h.textContent = s.group; box.appendChild(h);
        lastGroup = s.group;
      }
      var wrap = document.createElement("div");
      wrap.className = "ctl " + (s.cls || "");
      var row = document.createElement("div"); row.className = "row";
      var lab = document.createElement("label"); lab.htmlFor = "n-" + s.k; lab.textContent = s.label;
      var num = document.createElement("input");
      num.type = "number"; num.id = "n-" + s.k; num.step = "any"; num.min = s.lo; num.max = s.hi;
      row.appendChild(lab); row.appendChild(num);
      var rng = document.createElement("input");
      rng.type = "range"; rng.min = s.min; rng.max = s.max; rng.step = s.step;
      rng.setAttribute("aria-label", s.label + " slider");
      wrap.appendChild(row); wrap.appendChild(rng); box.appendChild(wrap);
      inputs[s.k] = { num: num, rng: rng };

      rng.addEventListener("input", function () { set(s.k, +rng.value); });
      num.addEventListener("input", function () {
        var v = parseFloat(num.value);
        if (isFinite(v) && v >= s.lo && v <= s.hi) set(s.k, v, true);
      });
      num.addEventListener("change", function () {
        var v = parseFloat(num.value);
        set(s.k, isFinite(v) ? v : state[s.k]);
      });
    });
  }

  function set(k, v, fromNumber) {
    state[k] = snap(k, v);
    if (opts.linkSd && (k === "s0" || k === "s1")) state.s0 = state.s1 = state[k];
    render(fromNumber ? k : null);
  }

  function syncControls(skipKey) {
    SPEC.forEach(function (s) {
      var i = inputs[s.k], v = state[s.k];
      i.rng.value = v;
      // how far along the slider the value is; the stylesheet fills the track up to there (CSSOM, so no style attribute)
      i.rng.style.setProperty("--p", clamp((v - s.min) / (s.max - s.min), 0, 1).toFixed(4));
      if (s.k !== skipKey) i.num.value = +v.toFixed(s.dec);
    });
    // Mark the example whose distributions and prevalence are the ones on the page. The threshold is left out on
    // purpose: moving it changes the decision, not the predictor.
    document.querySelectorAll("[data-preset]").forEach(function (b) {
      var p = PRESETS[b.getAttribute("data-preset")];
      if (["mu0", "s0", "mu1", "s1", "prev"].every(function (k) { return Math.abs(p[k] - state[k]) < 1e-9; })) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
    document.getElementById("linkSd").checked = opts.linkSd;
    document.getElementById("weighted").checked = opts.weighted;
    document.getElementById("N").value = opts.N;
    var sampled = opts.mode === "sample";
    document.getElementById(sampled ? "modeSample" : "modeExact").checked = true;
    document.getElementById("sampleBox").hidden = !sampled;
    document.getElementById("Nrow").hidden = sampled;
    document.getElementById("ns").value = opts.ns;
    document.getElementById("fixed").checked = opts.fixed;
    document.getElementById("nsRow").hidden = opts.fixed;
    document.getElementById("fixedBox").hidden = !opts.fixed;
    document.getElementById("n1").value = opts.n1;
    document.getElementById("n0").value = opts.n0;
    var sh = opts.fixed
      ? "Fixed numbers from each population, as in a case-control study: PPV, NPV and precision use the prevalence above, so they do not depend on how many people you draw from each. The exact curves stay in the charts as dashed lines."
      : "Each person has the disease with the chance set by the prevalence, so the numbers of people with and without it change from draw to draw too. PPV, NPV and precision come straight from the sample’s counts. The exact curves stay in the charts as dashed lines.";
    var shEl = document.getElementById("sampleHint");
    if (shEl.textContent !== sh) shEl.textContent = sh;
    document.getElementById("others").checked = opts.others;
    var ab = R.binormalAB(state), note = document.getElementById("abNote");
    var txt = "Binormal form: a = " + ab.a.toFixed(2) + ", b = " + ab.b.toFixed(2) + ", AUROC = Phi(a / sqrt(1 + b²)).";
    var unequal = Math.abs(ab.b - 1) > 1e-9;
    if (unequal) {
      // a + b z = z at z = a / (1 - b): the curve meets the diagonal once, at this false positive rate
      var cross = R.normCdf(ab.a / (1 - ab.b));
      txt += " The two spreads differ (b is not 1), so the ROC curve is not symmetric and crosses the chance diagonal once, at a false positive rate of " + cross.toFixed(3) + ".";
    }
    if (note.textContent !== txt) note.textContent = txt;
    var cls = unequal ? "hint warn" : "hint";
    if (note.className !== cls) note.className = cls;
  }

  // ---------- charts ----------
  function Chart(svg, w, h, m) {
    this.svg = svg; this.w = w; this.h = h; this.m = m;
    this.fs = w > 500 ? 15 : 12;
    this.x0 = m.l; this.x1 = w - m.r; this.y0 = h - m.b; this.y1 = m.t;
  }
  Chart.prototype.clear = function () { while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild); };
  Chart.prototype.X = function (v, a, b) { return this.x0 + ((v - a) / (b - a)) * (this.x1 - this.x0); };
  Chart.prototype.Y = function (v, a, b) { return this.y0 - ((v - a) / (b - a)) * (this.y0 - this.y1); };
  Chart.prototype.text = function (x, y, s, attrs) {
    var t = el("text", Object.assign({ x: x, y: y, "font-size": this.fs }, attrs || {}), this.svg);
    t.textContent = s; return t;
  };
  Chart.prototype.axesUnit = function (xl, yl) {
    var self = this;
    [0, 0.25, 0.5, 0.75, 1].forEach(function (v) {
      el("line", { x1: self.X(v, 0, 1), x2: self.X(v, 0, 1), y1: self.y0, y2: self.y1, class: "gridline" }, self.svg);
      el("line", { x1: self.x0, x2: self.x1, y1: self.Y(v, 0, 1), y2: self.Y(v, 0, 1), class: "gridline" }, self.svg);
      self.text(self.X(v, 0, 1), self.y0 + 16, v.toFixed(2).replace(/0$/, ""), { "text-anchor": "middle" });
      self.text(self.x0 - 6, self.Y(v, 0, 1) + 4, v.toFixed(2).replace(/0$/, ""), { "text-anchor": "end" });
    });
    el("line", { x1: this.x0, x2: this.x0, y1: this.y1, y2: this.y0, class: "ax" }, this.svg);
    el("line", { x1: this.x0, x2: this.x1, y1: this.y0, y2: this.y0, class: "ax" }, this.svg);
    this.text((this.x0 + this.x1) / 2, this.h - 8, xl, { "text-anchor": "middle" });
    var yt = this.text(14, (this.y0 + this.y1) / 2, yl, { "text-anchor": "middle" });
    yt.setAttribute("transform", "rotate(-90 14 " + (this.y0 + this.y1) / 2 + ")");
  };

  var dist = new Chart(document.getElementById("dist"), 720, 320, { l: 14, r: 14, t: 30, b: 38 });
  // On a phone the 720-wide drawing would shrink its text to about 6 px, so the scores chart switches to a
  // narrower, taller drawing there (same maths, larger type). The Chart object is changed in place because
  // the drag handler keeps a reference to it.
  // Three drawings: wide (720 x 320), medium (560 x 300, beside the numbers on a laptop) and narrow
  // (420 x 380, phones), so the type stays about 12 px or more on screen.
  var distNarrow = false, distSize = "";
  function layoutDist() {
    var cw = dist.svg.parentNode.clientWidth;
    var size = cw < 400 ? "narrow" : cw < 640 ? "medium" : "wide";
    if (size === distSize) return false;
    distSize = size; distNarrow = size === "narrow";
    var w = { narrow: 420, medium: 560, wide: 720 }[size], h = { narrow: 380, medium: 300, wide: 320 }[size];
    dist.w = w; dist.h = h;
    dist.x0 = 14; dist.x1 = w - 14; dist.y0 = h - 38; dist.y1 = 30;
    dist.fs = distNarrow ? 13 : 15;
    dist.svg.setAttribute("viewBox", "0 0 " + w + " " + h);
    return true;
  }
  layoutDist();
  var roc = new Chart(document.getElementById("roc"), 400, 400, { l: 48, r: 14, t: 14, b: 44 });
  var pr = new Chart(document.getElementById("pr"), 400, 400, { l: 48, r: 14, t: 14, b: 44 });

  function areaPath(c, pts, ymax, from, to) {
    // pts: [{x, y}] sorted by x; keep the part between from and to, closed down to the axis
    var d = "", first = null, last = null;
    pts.forEach(function (p) {
      if (p.x < from || p.x > to) return;
      var X = c.X(p.x, XMIN, XMAX), Y = c.Y(p.y, 0, ymax);
      if (first === null) { first = X; d += "M" + X.toFixed(1) + "," + c.y0; }
      d += "L" + X.toFixed(1) + "," + Y.toFixed(1); last = X;
    });
    return first === null ? "" : d + "L" + last.toFixed(1) + "," + c.y0 + "Z";
  }

  function pointsFor(mu, s, weight) {
    var out = [], n = 400;
    for (var i = 0; i <= n; i++) {
      var x = XMIN + ((XMAX - XMIN) * i) / n;
      out.push({ x: x, y: weight * R.normPdf(x, mu, s) });
    }
    return out;
  }
  function withEdge(pts, t) {
    // add the exact threshold as a point so the shaded areas meet the line
    return pts.reduce(function (acc, p, i) {
      acc.push(p);
      var nx = pts[i + 1];
      if (nx && p.x < t && nx.x > t) { acc.push({ x: t, y: p.y + ((nx.y - p.y) * (t - p.x)) / (nx.x - p.x) }); }
      return acc;
    }, []);
  }

  // Outline histogram of a sample, scaled as a density (count / (n x bin width) x weight) so it sits
  // on the exact curve it was drawn from. Scores outside the axis are left out of the drawing only.
  function drawHist(c, xs, weight, ymax, cls) {
    var bw = clamp(Math.min(state.s0, state.s1) / 2, 0.05, 0.5);  // narrow groups need narrow bins
    var nb = Math.ceil((XMAX - XMIN) / bw), bins = new Array(nb).fill(0);
    xs.forEach(function (x) { var i = Math.floor((x - XMIN) / bw); if (i >= 0 && i < nb) bins[i]++; });
    var d = "M" + c.X(XMIN, XMIN, XMAX).toFixed(1) + "," + c.y0;
    bins.forEach(function (k, i) {
      var y = c.Y(Math.min(ymax, (k / (xs.length * bw)) * weight), 0, ymax).toFixed(1);
      d += "L" + c.X(XMIN + i * bw, XMIN, XMAX).toFixed(1) + "," + y + "L" + c.X(Math.min(XMAX, XMIN + (i + 1) * bw), XMIN, XMAX).toFixed(1) + "," + y;
    });
    el("path", { d: d + "L" + c.X(XMAX, XMIN, XMAX).toFixed(1) + "," + c.y0, class: cls }, c.svg);
  }

  function drawDist(m) {
    var c = dist; c.clear();
    var p = state, wDis = opts.weighted ? p.prev : 1, wNon = opts.weighted ? 1 - p.prev : 1;
    var peak = Math.max(wDis / p.s1, wNon / p.s0) / Math.sqrt(2 * Math.PI);
    var ymax = peak * 1.12;
    var dis = withEdge(pointsFor(p.mu1, p.s1, wDis), p.thr);
    var non = withEdge(pointsFor(p.mu0, p.s0, wNon), p.thr);
    var t = clamp(p.thr, XMIN, XMAX);

    for (var v = XMIN; v <= XMAX; v += 2) {
      el("line", { x1: c.X(v, XMIN, XMAX), x2: c.X(v, XMIN, XMAX), y1: c.y0, y2: c.y1, class: "gridline" }, c.svg);
      c.text(c.X(v, XMIN, XMAX), c.y0 + 16, String(v), { "text-anchor": "middle" });
    }
    c.text((c.x0 + c.x1) / 2, c.h - 4, "Test score", { "text-anchor": "middle" });

    // negative side first (light), then positive side (strong), so the strong areas stay on top
    el("path", { d: areaPath(c, non, ymax, XMIN, t), class: "area tn" }, c.svg);
    el("path", { d: areaPath(c, dis, ymax, XMIN, t), class: "area fn" }, c.svg);
    el("path", { d: areaPath(c, non, ymax, t, XMAX), class: "area fp" }, c.svg);
    el("path", { d: areaPath(c, dis, ymax, t, XMAX), class: "area tp" }, c.svg);

    if (opts.mode === "sample") {
      var s = sample();
      drawHist(c, s.dis, wDis, ymax, "hist dis");
      drawHist(c, s.non, wNon, ymax, "hist non");
    }

    var tx = c.X(t, XMIN, XMAX);
    el("line", { x1: tx, x2: tx, y1: c.y1 - 6, y2: c.y0, class: "thr-line" }, c.svg);
    el("circle", { cx: tx, cy: c.y1 - 6, r: 7, class: "marker" }, c.svg);
    var label = "threshold " + p.thr.toFixed(2);
    var right = tx > c.x1 - (distNarrow ? 130 : 150);
    c.text(right ? tx - 12 : tx + 12, c.y1 - 1, label, { "text-anchor": right ? "end" : "start", "font-size": distNarrow ? 15 : 17, class: "lbl" });
    // at the ends of the scale one side has no room for its word
    var room = distNarrow ? 58 : 68;
    if (tx - c.x0 > room) c.text(tx - 6, c.y1 + 18, "negative", { "text-anchor": "end", "font-size": distNarrow ? 12 : 14 });
    if (c.x1 - tx > room) c.text(tx + 6, c.y1 + 18, "positive", { "text-anchor": "start", "font-size": distNarrow ? 12 : 14 });
    c.svg.setAttribute("aria-valuenow", p.thr.toFixed(2));
    c.svg.setAttribute("aria-valuetext", "threshold " + p.thr.toFixed(2) + ", sensitivity " + f3(m.sens) + ", specificity " + f3(m.spec));
  }

  var curveCache = null, curveKey = "";
  function curves() {
    var key = [state.mu0, state.s0, state.mu1, state.s1, state.prev].join("|");  // ppv depends on prev
    if (key !== curveKey) { curveCache = R.curves(state, 801); curveKey = key; }
    return curveCache;
  }

  // The current sample and its empirical curve, redrawn only when an input they depend on changes.
  var sampleCache = null, sampleKey = "", empCache = null, empKey = "";
  // One sample for a seed. w is the prevalence its precision uses: the sample's own share of people with
  // the disease for a sample of ns people (so precision is the plain count ratio), the page's prevalence
  // for fixed group sizes.
  function drawSample(seed) {
    var s = opts.fixed ? R.draw(state, opts.n1, opts.n0, seed) : R.drawCohort(state, opts.ns, seed);
    s.w = opts.fixed ? state.prev : s.dis.length / (s.dis.length + s.non.length);
    return s;
  }
  function sampleKeyNow() {
    // a sample of ns people depends on the prevalence (the split); fixed sizes only through w
    return [state.mu0, state.s0, state.mu1, state.s1, opts.fixed, opts.fixed ? opts.n1 + "/" + opts.n0 : opts.ns, opts.seed, opts.fixed ? "" : state.prev].join("|");
  }
  function sample() {
    var key = sampleKeyNow();
    if (key !== sampleKey) { sampleCache = drawSample(opts.seed); sampleKey = key; }
    if (opts.fixed) sampleCache.w = state.prev;
    return sampleCache;
  }
  function empirical() {
    var s = sample(), key = sampleKey + "|" + s.w;
    if (key !== empKey) { empCache = R.empiricalCurve(s, s.w); empKey = key; }
    return empCache;
  }
  // 20 more samples of the same size (seeds derived from the current one), for the spread of the curves.
  var OTHERS = 20, othersCache = null, othersKey = "";
  function otherCurves() {
    empirical();  // refreshes empKey
    var key = empKey;
    if (key !== othersKey) {
      othersCache = [];
      for (var k = 1; k <= OTHERS; k++) {
        var seed = (opts.seed + Math.imul(k, 0x9E3779B9)) >>> 0;
        var o = drawSample(seed);
        othersCache.push(R.empiricalCurve(o, o.w));
      }
      othersKey = key;
    }
    return othersCache;
  }
  // Lowest and highest value of f over the current sample and the 20 others.
  function spread(f) {
    var vals = otherCurves().map(f).concat([f(empirical())]);
    return Math.min.apply(null, vals).toFixed(2) + " to " + Math.max.apply(null, vals).toFixed(2);
  }

  function sampleMetrics() {
    var s = sample(), m = R.empiricalMetricsAt(s, s.w, state.thr);
    m.accuracy = s.w * m.sens + (1 - s.w) * m.spec;
    m.lrPlus = m.fpr > 0 ? m.sens / m.fpr : null;
    m.lrMinus = m.spec > 0 ? (1 - m.sens) / m.spec : null;
    return m;
  }

  // Path strings are cached on the point array (each chart keeps a fixed drawing size), so moving the
  // threshold does not rebuild 21 long sample paths.
  function cachedPath(pts, name, make) {
    if (!pts._paths) pts._paths = {};
    if (!(name in pts._paths)) pts._paths[name] = make();
    return pts._paths[name];
  }
  function linePath(c, pts, xKey, yKey) {
    return cachedPath(pts, c.svg.id + xKey + yKey, function () { return linePathRaw(c, pts, xKey, yKey); });
  }
  function linePathRaw(c, pts, xKey, yKey) {
    var d = "", pen = false;
    pts.forEach(function (q) {
      if (q[yKey] === null) { pen = false; return; }
      d += (pen ? "L" : "M") + c.X(q[xKey], 0, 1).toFixed(1) + "," + c.Y(q[yKey], 0, 1).toFixed(1); pen = true;
    });
    return d;
  }
  // Empirical PR as steps: each rise in recall is drawn at the precision reached there, so the area
  // under the drawn line is exactly the step-sum average precision (no straight-line interpolation).
  function prSteps(c, pts) {
    return cachedPath(pts, "prsteps", function () { return prStepsRaw(c, pts); });
  }
  function prStepsRaw(c, pts) {
    var d = "", r0 = null;
    pts.forEach(function (q) {
      if (q.ppv === null) return;
      var y = c.Y(q.ppv, 0, 1).toFixed(1);
      if (r0 === null) d += "M" + c.X(0, 0, 1).toFixed(1) + "," + y;
      else d += "L" + c.X(r0, 0, 1).toFixed(1) + "," + y;
      d += "L" + c.X(q.tpr, 0, 1).toFixed(1) + "," + y;
      r0 = q.tpr;
    });
    return d;
  }

  // Dashed guides from the chosen point to both axes, so the dot reads off the numbers beside the chart.
  function guides(c, x, y) {
    el("line", { x1: x, x2: x, y1: y, y2: c.y0, class: "guide" }, c.svg);
    el("line", { x1: c.x0, x2: x, y1: y, y2: y, class: "guide" }, c.svg);
  }

  function drawROC(m, aucv) {
    var c = roc; c.clear();
    c.axesUnit("1 − specificity (false positive rate)", "Sensitivity (true positive rate)");
    var sampled = opts.mode === "sample";
    var exact = linePath(c, curves(), "fpr", "tpr");
    var d = sampled ? linePath(c, empirical(), "fpr", "tpr") : exact;
    el("path", { d: d + "L" + c.x1 + "," + c.y0 + "L" + c.x0 + "," + c.y0 + "Z", fill: "var(--ink)", "fill-opacity": 0.05 }, c.svg);
    el("line", { x1: c.x0, y1: c.y0, x2: c.x1, y2: c.y1, class: "base" }, c.svg);
    if (sampled && opts.others) otherCurves().forEach(function (pts) { el("path", { d: linePath(c, pts, "fpr", "tpr"), class: "curve faint" }, c.svg); });
    if (sampled) el("path", { d: exact, class: "curve ghost" }, c.svg);
    el("path", { d: d, class: "curve" }, c.svg);
    var label = sampled ? "AUROC " + R.empiricalAuc(empirical()).toFixed(3) + " (exact " + aucv.toFixed(3) + ")" : "AUROC " + aucv.toFixed(3);
    c.text(c.x1 - 8, c.y0 - 10, label, { "text-anchor": "end", "font-size": 14, class: "halo lbl" });
    guides(c, c.X(m.fpr, 0, 1), c.Y(m.sens, 0, 1));
    el("circle", { cx: c.X(m.fpr, 0, 1), cy: c.Y(m.sens, 0, 1), r: 7, class: "marker" }, c.svg);
    // a screen reader gets the numbers a sighted reader reads off the chart
    c.svg.setAttribute("aria-label", "ROC curve" + (sampled ? " of the random sample" : "") + ". " + label + ". At threshold " + state.thr.toFixed(2) +
      ": sensitivity " + f3(m.sens) + ", 1 minus specificity " + f3(m.fpr) + ". The threshold can also be set with the number boxes and sliders.");
  }

  function drawPR(m, ap) {
    var c = pr; c.clear();
    c.axesUnit("Recall (sensitivity)", "Precision (PPV)");
    var base = opts.mode === "sample" ? sample().w : state.prev;  // precision of a no-skill test
    var y = c.Y(base, 0, 1);
    el("line", { x1: c.x0, x2: c.x1, y1: y, y2: y, class: "base" }, c.svg);
    // when the guide of the chosen point runs just above the no-skill line, the words go above the guide
    var gap = m.ppv === null ? -1 : y - c.Y(m.ppv, 0, 1);
    c.text(c.x0 + 6, (gap > 0 && gap < 16 ? y - gap : y) - 5, "no skill = prevalence " + base.toFixed(2), { "font-size": 11, class: "halo" });
    var sampled = opts.mode === "sample";
    var exact = linePath(c, curves(), "tpr", "ppv");
    if (sampled && opts.others) otherCurves().forEach(function (pts) { el("path", { d: prSteps(c, pts), class: "curve faint" }, c.svg); });
    if (sampled) el("path", { d: exact, class: "curve ghost" }, c.svg);
    el("path", { d: sampled ? prSteps(c, empirical()) : exact, class: "curve" }, c.svg);
    var apText = ap === null ? null : sampled
      ? "AUPRC " + R.empiricalAp(empirical()).toFixed(3) + " (exact " + ap.toFixed(3) + ")"
      : "AUPRC " + ap.toFixed(3);
    // the label stands at the right-hand edge, at the first height that no drawn curve runs through
    var from = sampled ? 0.4 : 0.7, drawn = sampled ? [empirical(), curves()] : [curves()];
    var crossings = function (height) {
      return drawn.reduce(function (n, pts) {
        return n + pts.filter(function (q, i) {
          var p = pts[i - 1];
          return p && p.ppv !== null && q.ppv !== null && Math.max(p.tpr, q.tpr) >= from &&
            Math.min(p.ppv, q.ppv) <= height + 0.06 && Math.max(p.ppv, q.ppv) >= height - 0.06;
        }).length;
      }, 0);
    };
    var height = [0.045, 0.955, 0.5, 0.35, 0.65, 0.2, 0.8].reduce(function (best, h) { return crossings(h) < crossings(best) ? h : best; });
    if (apText) c.text(c.x1 - 8, c.Y(height, 0, 1) + 5, apText, { "text-anchor": "end", "font-size": 14, class: "halo lbl" });
    if (m.ppv !== null) {
      guides(c, c.X(m.sens, 0, 1), c.Y(m.ppv, 0, 1));
      el("circle", { cx: c.X(m.sens, 0, 1), cy: c.Y(m.ppv, 0, 1), r: 7, class: "marker" }, c.svg);
    }
    else c.text((c.x0 + c.x1) / 2, c.y1 + 40, "No positive results at this threshold: precision is undefined", { "text-anchor": "middle", class: "halo lbl" });
    c.svg.setAttribute("aria-label", "Precision-recall curve" + (sampled ? " of the random sample" : "") + (apText ? ". " + apText : "") + ". No-skill line at " + base.toFixed(2) +
      ". At threshold " + state.thr.toFixed(2) + ": recall " + f3(m.sens) + ", precision " + f3(m.ppv) + ". The threshold can also be set with the number boxes and sliders.");
  }

  // ---------- numbers ----------
  function lr(m) { return (m.lrPlus === null ? "n/a" : m.lrPlus.toFixed(2)) + " / " + (m.lrMinus === null ? "n/a" : m.lrMinus.toFixed(2)); }
  // m: exact metrics; sm: the sample's metrics in sample mode (shown first, the exact value below it).
  function drawMetrics(m, aucv, ap, sm) {
    var pts = sm ? empirical() : null;
    var v = function (key) { return f3(sm ? sm[key] : m[key]); };
    var items = [
      ["Sensitivity", v("sens"), "true positive rate", true, f3(m.sens)],
      ["Specificity", v("spec"), "true negative rate", true, f3(m.spec)],
      ["PPV (precision)", v("ppv"), "positives that are right", true, f3(m.ppv)],
      ["NPV", v("npv"), "negatives that are right", true, f3(m.npv)],
      ["AUROC", f3(sm ? R.empiricalAuc(pts) : aucv), "area under ROC curve", false, f3(aucv), R.empiricalAuc],
      ["AUPRC", f3(sm ? R.empiricalAp(pts) : ap), sm ? "as average precision (AP)" : "area under PR curve", false, f3(ap), R.empiricalAp],
      ["Accuracy", v("accuracy"), "results that are right", false, f3(m.accuracy)],
      ["LR+ / LR−", lr(sm || m), "likelihood ratios", false, lr(m)]
    ];
    var dl = document.getElementById("metricList");
    dl.replaceChildren();
    items.forEach(function (it) {
      var box = document.createElement("div"); box.className = "m" + (it[3] ? " key" : "");
      var dt = document.createElement("dt"); dt.textContent = it[0];
      var dd = document.createElement("dd"); dd.textContent = it[1];
      var note = document.createElement("small"); note.textContent = it[2];
      if (opts.mode === "sample") {
        var ex = document.createElement("span"); ex.className = "exact"; ex.textContent = "exact " + it[4]; dd.appendChild(ex);
        if (opts.others && it[5]) {
          var sp = document.createElement("span"); sp.className = "exact spread"; sp.textContent = "21 samples: " + spread(it[5]); dd.appendChild(sp);
        }
      }
      // in sample mode the exact value takes the note's line, except for AUPRC, whose note says it is AP
      if (opts.mode !== "sample" || it[0] === "AUPRC") dd.appendChild(note);
      box.appendChild(dt); box.appendChild(dd); dl.appendChild(box);
    });
  }

  // Whole-people counts that add up exactly: the disease and non-disease totals are rounded once, then split.
  function counts(m, sm) {
    if (sm) {
      var s = sample(), n1 = s.dis.length, n0 = s.non.length;
      return { N: n1 + n0, D: n1, H: n0, tp: sm.tpCount, fn: n1 - sm.tpCount, fp: sm.fpCount, tn: n0 - sm.fpCount };
    }
    var N = Math.round(opts.N), D = Math.round(state.prev * N), H = N - D;
    var tp = Math.round(m.sens * D), fp = Math.round(m.fpr * H);
    return { N: N, D: D, H: H, tp: tp, fn: D - tp, fp: fp, tn: H - fp };
  }

  function drawSummary(m, sm) {
    var c = counts(m, sm), n = function (x) { return x.toLocaleString("en-US"); };
    var v = function (x, one, many) { return " " + (x === 1 ? one : many) + " "; };  // "1 has", "2 have"
    if (sm) {
      document.getElementById("summary").textContent = (opts.fixed ? "In this sample, " : "In this sample of " + n(c.N) + " people, " + n(c.D) + v(c.D, "has", "have") + "the disease. ") +
        n(c.tp) + " of the " + n(c.D) + " people with the disease" + v(c.tp, "tests", "test") + "positive (sensitivity " + pct(sm.sens) + "), and " + n(c.tn) + " of the " + n(c.H) +
        " without it" + v(c.tn, "tests", "test") + "negative (specificity " + pct(sm.spec) + "). Draw again to see how much these move.";
      return;
    }
    var pos = c.tp + c.fp, neg = c.fn + c.tn;
    var s = "Out of " + n(c.N) + " people, " + n(c.D) + v(c.D, "has", "have") + "the disease. ";
    s += n(pos) + v(pos, "tests", "test") + "positive";
    s += pos && m.ppv !== null ? ", and " + pct(m.ppv) + " of those truly have it (PPV). " : ". ";
    s += n(neg) + v(neg, "tests", "test") + "negative";
    s += neg && m.npv !== null ? ", and " + pct(m.npv) + " of those truly do not have it (NPV)." : ".";
    document.getElementById("summary").textContent = s;
  }

  var OUTCOME = { tp: "true positive", fp: "false positive", fn: "false negative", tn: "true negative" };
  function drawTable(m, sm) {
    var c = counts(m, sm), body = document.querySelector("#counts tbody");
    function add(parent, tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      n.textContent = text; parent.appendChild(n);
      return n;
    }
    body.replaceChildren();
    body.parentNode.className = c.N >= 1e4 ? "long" : "";  // five digits and more need smaller type on a phone
    // a key of OUTCOME is one of the four coloured cells, a number is a total
    [["Test positive", "tp", "fp", c.tp + c.fp], ["Test negative", "fn", "tn", c.fn + c.tn], ["Total", c.D, c.H, c.N]].forEach(function (row, r) {
      var tr = add(body, "tr", r === 2 ? "sum" : "", "");
      add(tr, "th", "", row[0]).scope = "row";
      row.slice(1).forEach(function (v) {
        if (!(v in OUTCOME)) { add(tr, "td", "", v.toLocaleString("en-US")); return; }
        var td = add(tr, "td", "cell " + v, "");
        add(td, "span", "n", c[v].toLocaleString("en-US"));
        td.append(" ");  // the spaces keep the words apart in a screen reader and in copied text
        var what = add(td, "span", "what", "");
        add(what, "b", "", v.toUpperCase());
        what.append(" " + OUTCOME[v]);
      });
    });
    document.getElementById("tblHint").textContent = !sm ? "Expected counts, rounded to whole people."
      : opts.fixed ? "Counts in the sample you drew. PPV, NPV and accuracy above use the prevalence instead, so they match these counts only when the share of people with the disease equals the prevalence (50 of 250 is 0.2)."
      : "Counts in the sample you drew. PPV, NPV and accuracy above come from these counts.";
  }

  // One short spoken update after the last change, never while the threshold slider is being moved by its
  // arrow keys (that slider reads its own value, with sensitivity and specificity).
  var liveTimer = 0, rendered = false;
  function announce(m) {
    if (!rendered) { rendered = true; return; }
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      var live = document.getElementById("live");
      if (document.activeElement === dist.svg) return;
      live.textContent = "Threshold " + state.thr.toFixed(2) + ": sensitivity " + f3(m.sens) + ", specificity " + f3(m.spec) + ", PPV " + f3(m.ppv) + ", NPV " + f3(m.npv) + ".";
    }, 700);
  }

  var pending = false, skip = null;
  function render(skipKey) {
    skip = skipKey || null;
    if (pending) return;
    pending = true;
    Promise.resolve().then(function () {  // one redraw per burst of events
      pending = false;
      var m = R.metricsAt(state, state.thr);
      var aucv = R.auc(state);
      var ap = R.auprc(state);
      var sm = opts.mode === "sample" ? sampleMetrics() : null;
      syncControls(skip);
      drawDist(sm || m); drawROC(sm || m, aucv); drawPR(sm || m, ap);
      drawMetrics(m, aucv, ap, sm); drawSummary(m, sm); drawTable(m, sm);
      writeHash(); announce(sm || m);
    });
  }

  // ---------- dragging ----------
  function svgPoint(c, ev) {
    var r = c.svg.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * c.w, y: ((ev.clientY - r.top) / r.height) * c.h };
  }
  function drag(c, toThreshold) {
    // A finger moves the threshold only on a sideways drag or a tap. An up or down swipe scrolls the page (the
    // stylesheet's touch-action), and the browser then ends the gesture with pointercancel. The capture keeps the
    // finger's events on the chart: a redraw removes the area under the finger, which would otherwise get them.
    var down = false, x0 = 0, y0 = 0;
    function move(ev) {
      if (ev.pointerType === "touch" && !down) {
        var dx = Math.abs(ev.clientX - x0);
        if (dx > 6 && dx > Math.abs(ev.clientY - y0)) { down = true; c.svg.setPointerCapture(ev.pointerId); }
      }
      if (down) set("thr", toThreshold(svgPoint(c, ev)));
    }
    c.svg.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "touch") { down = false; x0 = ev.clientX; y0 = ev.clientY; return; }
      down = true; c.svg.setPointerCapture(ev.pointerId); move(ev); ev.preventDefault();
    });
    c.svg.addEventListener("pointermove", move);
    c.svg.addEventListener("pointerup", function (ev) {
      if (ev.pointerType === "touch" && !down) set("thr", toThreshold(svgPoint(c, ev)));
      down = false;
    });
    c.svg.addEventListener("pointercancel", function () { down = false; });
  }
  // The threshold of the curve point nearest the pointer. In sample mode the points are the sample's:
  // point i counts every score down to its own as positive, so the threshold goes halfway to the next
  // lower score (the test is "score above threshold").
  function nearest(c, pt, xKey, yKey) {
    var sampled = opts.mode === "sample", pts = sampled ? empirical() : curves(), best = -1, bd = Infinity;
    pts.forEach(function (q, i) {
      if (q[yKey] === null) return;
      var dx = c.X(q[xKey], 0, 1) - pt.x, dy = c.Y(q[yKey], 0, 1) - pt.y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return state.thr;
    if (!sampled) return pts[best].t;
    if (best === 0) return pts.length > 1 ? pts[1].t + 0.01 : state.thr;  // nobody positive
    var next = pts[best + 1];
    return next ? (pts[best].t + next.t) / 2 : pts[best].t - 0.01;       // last point: everyone positive
  }
  drag(dist, function (pt) { return clamp(XMIN + ((pt.x - dist.x0) / (dist.x1 - dist.x0)) * (XMAX - XMIN), XMIN, XMAX); });
  drag(roc, function (pt) { return nearest(roc, pt, "fpr", "tpr"); });
  drag(pr, function (pt) { return nearest(pr, pt, "tpr", "ppv"); });
  dist.svg.addEventListener("keydown", function (ev) {
    var step = ev.shiftKey ? 0.5 : 0.05, t = state.thr;
    if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") t -= step;
    else if (ev.key === "ArrowRight" || ev.key === "ArrowUp") t += step;
    else if (ev.key === "PageDown") t -= 1;
    else if (ev.key === "PageUp") t += 1;
    else if (ev.key === "Home") t = XMIN;
    else if (ev.key === "End") t = XMAX;
    else return;
    ev.preventDefault(); set("thr", clamp(t, XMIN, XMAX));
  });

  // ---------- wiring ----------
  document.querySelectorAll("[data-preset]").forEach(function (b) {
    b.addEventListener("click", function () {
      Object.assign(state, PRESETS[b.getAttribute("data-preset")]);
      opts.linkSd = state.s0 === state.s1;
      render();
    });
  });
  document.getElementById("linkSd").addEventListener("change", function (ev) {
    opts.linkSd = ev.target.checked;
    if (opts.linkSd) state.s0 = state.s1 = (state.s0 + state.s1) / 2;
    render();
  });
  document.getElementById("weighted").addEventListener("change", function (ev) { opts.weighted = ev.target.checked; render(); });
  document.getElementById("N").addEventListener("change", function (ev) {
    var n = parseInt(ev.target.value, 10);
    opts.N = isFinite(n) ? clamp(n, 10, 1e6) : 1000; render();
  });
  document.querySelectorAll("input[name=mode]").forEach(function (r) {
    r.addEventListener("change", function () { opts.mode = r.value; render(); });
  });
  document.getElementById("ns").addEventListener("change", function (ev) {
    var n = parseInt(ev.target.value, 10);
    opts.ns = isFinite(n) ? clamp(n, NSMIN, NSMAX) : opts.ns; render();
  });
  document.getElementById("fixed").addEventListener("change", function (ev) { opts.fixed = ev.target.checked; render(); });
  ["n1", "n0"].forEach(function (k) {
    document.getElementById(k).addEventListener("change", function (ev) {
      var n = parseInt(ev.target.value, 10);
      opts[k] = isFinite(n) ? clamp(n, 1, NMAX) : opts[k]; render();
    });
  });
  document.getElementById("others").addEventListener("change", function (ev) { opts.others = ev.target.checked; render(); });
  document.getElementById("redraw").addEventListener("click", function () {
    opts.seed = Math.floor(Math.random() * 4294967296); render();
  });
  document.getElementById("copyLink").addEventListener("click", function () {
    var note = document.getElementById("copyNote");
    writeHash();
    var done = function (msg) { note.textContent = msg; setTimeout(function () { note.textContent = ""; }, 2500); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(location.href).then(function () { done("Link copied"); }, function () { done("Copy the address bar instead"); });
    } else done("Copy the address bar instead");
  });

  // Theme: follows the system setting; the button overrides it for this visit only (nothing is stored).
  var themeBtn = document.getElementById("themeToggle"), dark = window.matchMedia("(prefers-color-scheme: dark)");
  function isDark() { var t = document.documentElement.dataset.theme; return t ? t === "dark" : dark.matches; }
  function syncTheme() { themeBtn.setAttribute("aria-label", isDark() ? "Switch to light theme" : "Switch to dark theme"); }
  themeBtn.addEventListener("click", function () { document.documentElement.dataset.theme = isDark() ? "light" : "dark"; syncTheme(); });
  dark.addEventListener("change", syncTheme);
  syncTheme();

  // The explanation: five topics that open under their names. A closed one is hidden "until found": out of the way for the
  // eye, the keyboard and a screen reader, but not for the search of the browser, which opens it.
  var topics = Array.prototype.slice.call(document.querySelectorAll(".topic")), allTopics = document.getElementById("allTopics"), wave = [];
  function openTopic(topic, open) {
    var fold = topic.querySelector(".fold");
    topic.querySelector(".topic-name").setAttribute("aria-expanded", String(open));
    fold.removeAttribute("hidden");
    fold.getBoundingClientRect();  // the browser has to see it closed once, or there is nothing to move from
    topic.classList.toggle("open", open);
    if (!open && !fold.offsetHeight) fold.setAttribute("hidden", "until-found");  // it was closed already: no movement will end
    allTopics.textContent = document.querySelector(".topic:not(.open)") ? "Open all" : "Close all";
  }
  topics.forEach(function (topic) {
    var fold = topic.querySelector(".fold");
    topic.querySelector(".topic-name").addEventListener("click", function () { openTopic(topic, !topic.classList.contains("open")); });
    fold.addEventListener("beforematch", function () { openTopic(topic, true); });
    fold.addEventListener("transitionend", function (ev) {
      if (ev.target === fold && !topic.classList.contains("open")) fold.setAttribute("hidden", "until-found");
    });
  });
  allTopics.addEventListener("click", function () {
    var open = !!document.querySelector(".topic:not(.open)");
    wave.forEach(clearTimeout);
    wave = topics.map(function (topic, i) { return setTimeout(function () { openTopic(topic, open); }, i * 55); });  // one after the other
  });

  buildControls();
  readHash();
  window.addEventListener("resize", function () { if (layoutDist()) render(); });
  // a link pasted into a tab that already shows the page only changes the part after #: open it like a new page
  window.addEventListener("hashchange", function () { location.reload(); });
  render();
  // Read-only test hooks: tests/browser/smoke.html looks at the state and options through these two names.
  window.__rocState = state;
  window.__rocOpts = opts;
})();
