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

// What search engines are told (the data block in the head) must be what the reader sees: names, addresses, version, date.
test("the data for search engines repeats the credits and the footer", () => {
  const html = read("site/index.html"), plain = (x) => x.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const credits = html.match(/<section class="notes credits"[\s\S]*?<\/section>/)[0];
  const links = [...credits.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => m[2] + " " + m[1]);
  assert.deepEqual(data.author.map((a) => a.name + (a.honorificSuffix ? ", " + a.honorificSuffix : "") + " " + a.url), links);
  assert.equal(data.creditText, [...credits.matchAll(/<div>([\s\S]*?)<\/div>/g)].map((m) => plain(m[1])).join(". ") + ".");
  assert.equal(data.softwareVersion, version);
  assert.equal(data.dateModified, read("CHANGELOG.md").match(/^## \[[\d.]+\] - (\d{4}-\d\d-\d\d)$/m)[1]);
  const day = new Date(data.dateModified + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  assert.ok(html.includes(`${data.name}, version ${version}, ${day}.`), "name, version and date stand in the footer");
  const description = html.match(/<meta name="description" content="([^"]+)">/)[1].replace("&rsquo;", "\u2019");
  assert.equal(data.description, description);
  assert.ok(description.length <= 160, String(description.length));
  for (const a of data.author) assert.ok(description.includes(a.name), a.name);
});

// One file, several hosts: a fixed canonical address or a robots tag would take the other copies out of the search engines.
test("the page can be indexed on every host that carries it", () => {
  const html = read("site/index.html");
  assert.doesNotMatch(html, /rel="canonical"|name="robots"|nofollow|noindex/);
  assert.match(html, /<title>Interactive ROC and Precision-Recall Curves: Test Accuracy<\/title>/);
});
