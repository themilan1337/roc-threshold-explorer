# References

What the formulas and the choices on the page rest on. Each entry says what it is used for.

## Papers

- Saito T, Rehmsmeier M. "The Precision-Recall Plot Is More Informative than the ROC Plot When Evaluating Binary
  Classifiers on Imbalanced Datasets." PLOS ONE 2015;10(3):e0118432. https://doi.org/10.1371/journal.pone.0118432
  Why the page draws the precision-recall curve next to the ROC curve, and why the no-skill precision-recall line is
  the prevalence.
- Boyd K, Eng KH, Page CD. "Area under the Precision-Recall Curve: Point Estimates and Confidence Intervals." Machine
  Learning and Knowledge Discovery in Databases (ECML PKDD 2013), Lecture Notes in Computer Science 8190, pp. 451-466.
  https://doi.org/10.1007/978-3-642-40994-3_29
  The definition of AUPRC used on the page: the integral of precision over recall (equation 1), computed with
  trapezoids in recall at thresholds placed on both groups' scores. Section 4.1 is also the source for the note that
  average precision can overstate the area: its estimators tend to be too high when there are few positives.
- McDermott MBA et al. "A Closer Look at AUROC and AUPRC under Class Imbalance." Advances in Neural Information
  Processing Systems 37 (NeurIPS 2024).
  https://proceedings.neurips.cc/paper_files/paper/2024/hash/4df3510ad02a86d69dc32388d91606f8-Abstract-Conference.html
  Background reading: the counter-view that AUPRC is not always the better summary under class imbalance.

## Documentation and background

- scikit-learn, `average_precision_score`.
  https://scikit-learn.org/stable/modules/generated/sklearn.metrics.average_precision_score.html
  The step-sum definition of average precision, AP = sum over n of (R_n - R_(n-1)) P_n, used in sample mode, and the
  note that the trapezoid rule can be too optimistic. The Python tests compare the reference maths with scikit-learn
  (`roc_curve`, `roc_auc_score`, `precision_recall_curve`, `average_precision_score`).
- pROC, `auc` documentation. https://rdrr.io/cran/pROC/man/auc.html
  The binormal parameters a and b and the closed form AUC = Phi(a / sqrt(1 + b^2)).
- "Receiver operating characteristic", Wikipedia. https://en.wikipedia.org/wiki/Receiver_operating_characteristic
  AUC as the probability that a random positive scores above a random negative; for two normal groups,
  AUC = Phi((mean1 - mean0) / sqrt(sd0^2 + sd1^2)).

## Maths implemented here

- PPV = sens x prev / (sens x prev + (1 - spec) x (1 - prev)) and NPV = spec x (1 - prev) /
  (spec x (1 - prev) + (1 - sens) x prev), which is Bayes' rule; checked by hand and by test.
- Sampling mode uses the mulberry32 seeded generator and the Box-Muller transform, written once in Python
  (`src/roc_calc/sampling.py`) and once in JavaScript (`site/metrics.js`); the tests check that both give the same
  numbers for the same seed.
