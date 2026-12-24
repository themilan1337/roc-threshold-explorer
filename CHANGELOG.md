# Changelog

The version counts what a course handout or a saved link can rely on. **Major:** a heading, button, label or example
that a handout may name has changed. **Minor:** something was added. **Patch:** a fix that changes no name and no
setting. Links saved from any earlier version keep working in every version.

## [6.1.1] - 2026-12-24

### Fixed

- In the confusion matrix, "Disease", "Non-Disease" and "Total" above the columns now have the size, weight and color of
  "Test Positive" and "Test Negative" beside the rows.

## [6.1.0] - 2026-12-23

### Added

- The explanation is five topics that open under their names, one by one or all together. Its words are the same. The
  search of the browser finds and opens a closed one, and on paper all of them are open.
- A description of the page and its authors for search engines, and one sentence in the footer that says what the page is.

### Changed

- The credits are larger.
- The title in the browser tab starts with "Interactive ROC and Precision-Recall Curves". The heading of the page is the same.

## [6.0.0] - 2026-12-22

### Changed

- New title and introduction, and new headings for the scores chart and the confusion matrix.
- The example buttons are now Good, Great, Marginal and Useless predictor, and Good predictor, low prevalence. The
  current one is marked.
- Useless predictor uses prevalence 0.2 (it was 0.1). Good predictor, low prevalence uses the means and the threshold of
  Good predictor (it had disease mean 13.5 and threshold 12).
- The four cells of the confusion matrix have the colours of the four areas in the scores chart, and each names its
  outcome. The light and the strong tints are a little stronger, so that all four can be told apart.
- The two sides are called the disease and non-disease populations everywhere.
- The summary sentence no longer calls people without the disease healthy. For a sample it gives the true negatives
  beside the specificity.
- The explanation below the tool is rewritten.

### Added

- Credits.
- Home, End, Page Up and Page Down move the threshold on the scores chart.

### Fixed

- A page that is 320 pixels wide no longer scrolls sideways, for any number of people.
- On a touch screen, an up or down swipe that starts on a chart scrolls the page and no longer moves the threshold. A
  sideways drag or a tap moves it.
- At a low prevalence the AUPRC label no longer covers the precision-recall curve, and the dashed guide no longer runs
  through the no-skill label.
- At the ends of the scale no word of the scores chart is cut off, and the note about no positive results is readable
  where it crosses the curve.
- A link pasted into a tab that already shows the page opens it.
- Printing after switching to the dark theme, and high-contrast (forced colours) mode.
- The browser tests now fail when a check fails.

### Unchanged

- The calculations, and every link saved from an earlier version.

## [5.0.0] - 2026-12-08

- First public release.
