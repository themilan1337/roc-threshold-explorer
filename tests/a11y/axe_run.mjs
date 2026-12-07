// Accessibility and policy run for the explorer page, in headless Chrome.
// usage: node axe_run.mjs <folder with node_modules> <base url> <path> [<path> ...]
// Checks, in light and dark: axe-core (WCAG 2.0, 2.1 and 2.2 A and AA tags plus best practice) must report no
// violation; the keyboard walk (tab stops, names, visible focus); the contrast of the text drawn inside the
// charts, measured on a rendered screenshot; and no console error, page error or Content-Security-Policy
// violation (the page's own meta policy is in force, including Trusted Types). Exit code 1 on any failure; JSON on stdout.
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
        if ((p === '/' && tabs.length !== 24) || tabs.some((t) => !t.name.trim() || !t.outline)) failed = true;
      }
    }
    rec[scheme] = s;
    await page.close();
  }
  out.pages[p] = rec;
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
process.exit(failed ? 1 : 0);
