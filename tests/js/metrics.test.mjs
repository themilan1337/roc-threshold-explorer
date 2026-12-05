import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const R = createRequire(import.meta.url)(join(here, "../../site/metrics.js"));
const golden = JSON.parse(readFileSync(join(here, "../golden.json"), "utf8"));

const close = (a, b, tol, label) => {
  if (b === null) return assert.equal(a, null, label);
  assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
};

test("normal CDF matches known values", () => {
  close(R.normCdf(0), 0.5, 1e-15, "Phi(0)");
  close(R.normCdf(1.96), 0.9750021048517795, 1e-13, "Phi(1.96)");
  close(R.normSf(6), 9.865876450376946e-10, 1e-22, "tail at 6 sd");
  close(R.normSf(3), 0.0013498980316301, 1e-15, "continued-fraction branch edge");
});

test("every golden case matches the Python reference", () => {
  assert.ok(golden.length >= 50);
  for (const g of golden) {
    const m = R.metricsAt(g.p, g.p.thr);
    for (const key of ["sens", "spec", "ppv", "npv", "accuracy", "tp", "fn", "fp", "tn"]) {
      close(m[key], g.metrics[key], 1e-9, `${key} ${JSON.stringify(g.p)}`);
    }
    close(m.lrPlus, g.metrics.lr_plus, 1e-6 * Math.max(1, Math.abs(g.metrics.lr_plus ?? 0)), "lr+");
    close(m.lrMinus, g.metrics.lr_minus, 1e-6 * Math.max(1, Math.abs(g.metrics.lr_minus ?? 0)), "lr-");
    close(R.auc(g.p), g.auc, 1e-9, "auc");
    const ab = R.binormalAB(g.p);
    close(R.normCdf(ab.a / Math.sqrt(1 + ab.b * ab.b)), g.auc, 1e-9, "auc from a and b");
    close(R.auprc(g.p), g.auprc, 1e-9, `auprc ${JSON.stringify(g.p)}`);
  }
});

const goldenSampling = JSON.parse(readFileSync(join(here, "../golden_sampling.json"), "utf8"));

test("mulberry32 gives the reference stream", () => {
  const r = R.mulberry32(1);
  close(r(), 0.6270739405881613, 1e-15, "first");
  close(r(), 0.002735721180215478, 1e-15, "second");
});

test("sampling mode matches the Python reference draw for draw", () => {
  assert.ok(goldenSampling.length >= 24);
  assert.ok(goldenSampling.filter((g) => g.cohort).length >= 8);
  for (const g of goldenSampling) {
    const s = g.cohort ? R.drawCohort(g.p, g.n, g.seed) : R.draw(g.p, g.n1, g.n0, g.seed);
    const prev = g.cohort ? g.n1 / g.n : g.p.prev;
    assert.equal(s.dis.length, g.n1);
    assert.equal(s.non.length, g.n0);
    g.dis_head.forEach((x, i) => close(s.dis[i], x, 1e-12, `dis[${i}] seed ${g.seed}`));
    g.non_head.forEach((x, i) => close(s.non[i], x, 1e-12, `non[${i}] seed ${g.seed}`));
    const pts = R.empiricalCurve(s, prev);
    assert.equal(pts.length, g.points);
    close(R.empiricalAuc(pts), g.auc, 1e-12, `auc seed ${g.seed}`);
    close(R.empiricalAp(pts), g.ap, 1e-12, `ap seed ${g.seed}`);
    const m = R.empiricalMetricsAt(s, prev, g.thr);
    for (const key of ["sens", "spec", "ppv", "npv"]) close(m[key], g.metrics[key], 1e-12, `${key} seed ${g.seed}`);
  }
});
