import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const { version } = JSON.parse(read("package.json"));

// A host's visitors may hold an older app.js: the ?v= on the three addresses makes the browser fetch the new files.
test("package, lock file, footer, changelog and file addresses name one version", () => {
  assert.equal(JSON.parse(read("package-lock.json")).version, version);
  const html = read("site/index.html");
  assert.match(html, new RegExp(`version ${version.replaceAll(".", "\\.")}, \\d{1,2} [A-Z][a-z]+ \\d{4}\\.`));
  const tags = [...html.matchAll(/(?:href|src)="(?:style\.css|metrics\.js|app\.js)\?v=([\d.]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tags, [version, version, version]);
  assert.equal(read("CHANGELOG.md").match(/^## \[(\d+\.\d+\.\d+)\]/m)[1], version);
});
