// Accessibility and policy run for the explorer page, in headless Chrome.
// usage: node axe_run.mjs <folder with node_modules> <base url> <path> [<path> ...]
// Checks, in light and dark: axe-core (WCAG 2.0, 2.1 and 2.2 A and AA tags plus best practice) must report no
// violation; the keyboard walk (tab stops, names, visible focus); the contrast of the text drawn inside the
// charts, measured on a rendered screenshot; and no console error, page error or Content-Security-Policy
// violation (the page's own meta policy is in force, including Trusted Types). On the path / also real touch input
// on a phone-sized screen (tests/browser/smoke.html can only send made-up events, which never scroll).
// Exit code 1 on any failure; JSON on stdout.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const [modDir, base, ...paths] = process.argv.slice(2);
const require = createRequire(modDir + '/');
const puppeteer = require('puppeteer-core');
const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const axeVersion = JSON.parse(fs.readFileSync(require.resolve('axe-core/package.json'), 'utf8')).version;
const CHROME = process.env.CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
].find((p) => fs.existsSync(p));
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const out = { axe: axeVersion, pages: {} };
let failed = false;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });

async function chartContrast(page) {
  const boxes = await page.evaluate(() => [...document.querySelectorAll('svg text')].map((t) => {
    const r = t.getBoundingClientRect(), cs = getComputedStyle(t);
    return { s: t.textContent, x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, fill: cs.fill, size: parseFloat(cs.fontSize) * r.width / (t.getComputedTextLength() || r.width) };
  }).filter((b) => b.w > 1 && b.h > 1));
  const png = (await page.screenshot({ fullPage: true, encoding: 'base64' }));
  return await page.evaluate(async (png, boxes) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const dpr = img.width / document.documentElement.scrollWidth || 1;
    const res = [];
    for (const b of boxes) {
      const m = b.fill.match(/\d+(\.\d+)?/g); if (!m) continue;
      const fg = m.slice(0, 3).map(Number);
      const d = cx.getImageData(Math.floor(b.x * dpr), Math.floor(b.y * dpr), Math.max(1, Math.ceil(b.w * dpr)), Math.max(1, Math.ceil(b.h * dpr))).data;
      const count = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2];
        count.set(k, (count.get(k) || 0) + 1);
      }
      // background = the most common colour that is not the text colour itself
      const far = [...count.entries()].filter(([k]) => { const c = k.split(',').map(Number); return Math.abs(c[0] - fg[0]) + Math.abs(c[1] - fg[1]) + Math.abs(c[2] - fg[2]) > 24; }).sort((p, q) => q[1] - p[1]);
      if (!far.length) continue;
      const bg = far[0][0].split(',').map(Number);
      res.push({ text: b.s, ratio: +ratio(fg, bg).toFixed(2), fg: fg.join(','), bg: bg.join(',') });
    }
    return res;
  }, png, boxes);
}

for (const p of paths) {
  const rec = {};
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1366, height: 900 });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(e.message));
    await page.evaluateOnNewDocument(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    });
    await page.goto(base + p, { waitUntil: 'networkidle0' });
    // the light run sees the explanation closed, as the page opens; the dark run sees all of it open
    if (scheme === 'dark' && await page.$('#allTopics')) { await page.click('#allTopics'); await new Promise((r) => setTimeout(r, 1000)); }
    // the page's drawing code runs under its own policy; axe is injected through the debugger, which the policy does not cover
    await page.evaluate(axeSrc);
    const r = await page.evaluate(async (tags) => await axe.run(document, { runOnly: { type: 'tag', values: tags } }), TAGS);
    const cspViolations = await page.evaluate(() => window.__csp);
    const s = { consoleErrors, cspViolations, violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 5) })), passes: r.passes.length, incomplete: r.incomplete.map((v) => v.id + ' x' + v.nodes.length) };
    if (s.violations.length || s.consoleErrors.length || s.cspViolations.length) failed = true;
    if (await page.$('svg#dist')) {
      const rows = await chartContrast(page);
      const worst = rows.reduce((a, b) => (a === null || b.ratio < a.ratio ? b : a), null);
      s.chartText = { checked: rows.length, minRatio: worst && worst.ratio, worst: worst && worst.text, below45: rows.filter((x) => x.ratio < 4.5).map((x) => x.text + ' ' + x.ratio) };
      if (s.chartText.below45.length || rows.length < 20) failed = true;
      if (scheme === 'light') {
        const tabs = [];
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press('Tab');
          const d = await page.evaluate(() => {
            const e = document.activeElement; if (!e || e === document.body) return null;
            const cs = getComputedStyle(e);
            return { el: e.tagName.toLowerCase() + (e.id ? '#' + e.id : ''), role: e.getAttribute('role') || e.type || '', name: (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].textContent) || e.textContent || '').trim().replace(/\s+/g, ' '), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 };
          });
          if (!d) break;
          tabs.push(d);
        }
        s.tabStops = tabs;
        if ((p === '/' && tabs.length !== 33) || tabs.some((t) => !t.name.trim() || !t.outline)) failed = true;
      }
    }
    rec[scheme] = s;
    await page.close();
  }
  out.pages[p] = rec;
}

// A finger on the charts: a swipe, straight or slanted, scrolls the page and leaves the threshold alone; a sideways
// drag and a tap set it. The strokes on the scores chart start on a coloured area, which every redraw replaces.
if (paths.includes('/')) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const now = () => page.evaluate(() => ({ y: scrollY, thr: window.__rocState.thr }));
  // one stroke from the point (fx, fy) of a chart, given as shares of its size, by dx and dy pixels
  const stroke = async (id, fx, fy, dx, dy) => {
    await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: 'center' }), id);
    await pause(200);
    const [x, y, on] = await page.evaluate((id, fx, fy) => {
      const r = document.getElementById(id).getBoundingClientRect(), x = r.left + r.width * fx, y = r.top + r.height * fy;
      return [x, y, document.elementFromPoint(x, y).getAttribute('class') || ''];
    }, id, fx, fy);
    const a = await now();
    await page.touchscreen.touchStart(x, y);
    for (let i = 1; i <= 20 && (dx || dy); i++) { await page.touchscreen.touchMove(x + (dx * i) / 20, y + (dy * i) / 20); await pause(16); }
    await page.touchscreen.touchEnd();
    await pause(400);
    const b = await now();
    return { on, scrolled: Math.round(b.y - a.y), from: a.thr, to: b.thr };
  };
  out.touch = [];
  const expect = (name, s, ok) => { out.touch.push({ name, ok, ...s }); if (!ok) failed = true; };
  const still = (s) => s.to === s.from && s.scrolled > 50;
  for (const id of ['dist', 'roc', 'pr']) {
    expect(id + ': slanted swipe scrolls', ...((s) => [s, still(s)])(await stroke(id, 0.4, 0.75, 90, -200)));
    expect(id + ': straight swipe scrolls', ...((s) => [s, still(s)])(await stroke(id, 0.4, 0.75, 0, -200)));
  }
  const area = (s) => s.on.startsWith('area');
  let s = await stroke('dist', 0.45, 0.8, 100, 10);
  // the chart is 420 units wide with 14 units of margin on each side, for scores 0 to 20
  const width = await page.evaluate(() => document.getElementById('dist').getBoundingClientRect().width);
  const want = (((0.45 + 100 / width) * 420 - 14) / 392) * 20;
  expect('dist: sideways drag follows the finger to its end', s, area(s) && Math.abs(s.to - want) < 0.1 && s.scrolled === 0);
  s = await stroke('dist', 0.45, 0.8, 0, -200);
  expect('dist: the swipe after a drag scrolls', s, area(s) && still(s));
  s = await stroke('dist', 0.3, 0.5, 0, 0);
  expect('dist: tap sets the threshold', s, Math.abs(s.to - ((0.3 * 420 - 14) / 392) * 20) < 0.1);
  await page.close();
}
// The explanation: each paragraph opens under its name, by pointer and by keyboard, one by one or all together. A closed one
// is found by the search of the browser. On paper, and where scripts are off, all of them stand open.
if (paths.includes('/')) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 900 });
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // one letter for each topic: o = open, c = closed and hidden until found, ? = anything between; then the word on the button
  const look = () => page.evaluate(() => [...document.querySelectorAll('.topic')].map((t) => {
    const told = t.querySelector('button').getAttribute('aria-expanded') === 'true', f = t.querySelector('.fold'), h = f.getBoundingClientRect().height;
    return told && !f.hidden && h > 60 ? 'o' : !told && f.getAttribute('hidden') === 'until-found' && h === 0 ? 'c' : '?';
  }).join('') + ' ' + document.getElementById('allTopics').textContent);
  out.topics = [];
  const expect = async (name, want) => { await pause(900); const got = await look(), ok = got === want; out.topics.push({ name, ok, got }); if (!ok) failed = true; };
  await expect('all closed at first', 'ccccc Open all');
  await page.click('.topic:nth-child(2) button'); await expect('a click on a name opens its paragraph', 'coccc Open all');
  await page.click('#allTopics'); await expect('Open all opens the rest', 'ooooo Close all');
  await page.click('.topic:nth-child(5) button'); await expect('one closes by itself', 'ooooc Open all');
  await page.click('#allTopics'); await expect('Open all opens the last one', 'ooooo Close all');
  await page.click('#allTopics'); await expect('Close all closes them', 'ccccc Open all');
  await page.focus('.topic:nth-child(3) button'); await page.keyboard.press('Enter'); await expect('the Enter key opens', 'ccocc Open all');
  await page.keyboard.press('Space'); await expect('the space bar closes', 'ccccc Open all');
  await page.evaluate(() => document.querySelectorAll('.fold')[3].dispatchEvent(new Event('beforematch'))); await expect('the search of the browser opens what it finds', 'cccoc Open all');
  const standing = () => page.evaluate(() => [...document.querySelectorAll('.inner')].filter((e) => e.checkVisibility({ contentVisibilityAuto: true, opacityProperty: true }) && e.getBoundingClientRect().height > 60).length);
  const open = async (name) => { const n = await standing(), ok = n === 5; out.topics.push({ name, ok, got: n + ' of 5' }); if (!ok) failed = true; };
  await page.emulateMediaType('print'); await open('on paper all five stand open');
  await page.emulateMediaType('screen'); await page.setJavaScriptEnabled(false); await page.reload({ waitUntil: 'networkidle0' });
  const bare = await page.$$eval('.inner', (all) => all.length).catch(() => 0); out.topics.push({ name: 'the page without scripts holds the five paragraphs', ok: bare === 5, got: String(bare) }); if (bare !== 5) failed = true;
  await page.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
process.exit(failed ? 1 : 0);
