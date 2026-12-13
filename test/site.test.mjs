// The examples gallery: every example builds into one folder of plain files, and every page boots with no
// script errors when opened from that folder as a file (no server), the way a colleague opens it after download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const root = fileURLToPath(new URL('..', import.meta.url));

test('site.mjs builds every example and a gallery; each page boots from disk with no errors', { skip: !JSDOM && 'jsdom not installed', timeout: 120000 }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'ba-site-'));
  execFileSync(process.execPath, [join(root, 'tools/site.mjs'), out], { stdio: 'pipe' });
  const examples = readdirSync(join(root, 'examples')).filter((d) => existsSync(join(root, 'examples', d, 'index.html')) || existsSync(join(root, 'examples', d, 'review.json')));
  const gallery = readFileSync(join(out, 'index.html'), 'utf8');
  for (const d of examples) assert.ok(gallery.includes(`href="examples/${d}/index.html"`), `gallery links ${d}`);
  assert.ok(existsSync(join(out, '.nojekyll')));
  assert.ok(existsSync(join(out, 'examples/team-review/feedback/boss-bar-team-r1-sam.feedback.json')), 'files that go with an example are copied');
  assert.ok(existsSync(join(out, 'examples/dash-clips/clips/a.mp4')), 'clips are copied');
  for (const d of examples) {
    const file = join(out, 'examples', d, 'index.html');
    const html = readFileSync(file, 'utf8');
    assert.ok(!/<script[^>]+src=[^>]*review-kit/.test(html), `${d}: the kit is inside the page`);
    const errs = [];
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: pathToFileURL(file).href,
      beforeParse(w) {
        w.ResizeObserver = class { observe() {} disconnect() {} };
        w.Element.prototype.setPointerCapture = () => {};
        // jsdom has no canvas; a do-nothing 2D context lets the canvas games run their loops.
        const ctx = new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'getImageData' || k === 'createImageData' ? (x, y, cw = 1, ch = 1) => ({ data: new Uint8ClampedArray(Math.abs(cw * ch * 4) || 4), width: cw, height: ch }) : k === 'measureText' ? () => ({ width: 0 }) : /^create/.test(k) ? () => ({ addColorStop() {} }) : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
        w.HTMLCanvasElement.prototype.getContext = () => ctx;
        w.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
        w.HTMLMediaElement.prototype.play = () => Promise.resolve();
        w.HTMLMediaElement.prototype.pause = () => {};
        w.HTMLMediaElement.prototype.load = () => {};
        if (!w.CSS) w.CSS = {};
        w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
        w.addEventListener('error', (e) => errs.push(e.message));
        w.console.error = (...a) => errs.push(a.join(' '));
      },
    });
    await new Promise((r) => setTimeout(r, 80));
    const d0 = dom.window.document;
    assert.deepEqual(errs, [], `${d}: no script errors`);
    assert.ok(d0.querySelectorAll('.rk-tabs [role="tab"], .rk-tabs button').length >= 2, `${d}: options are on the page`);
    assert.equal(d0.querySelector('pre')?.textContent.startsWith('Review kit:') ? d0.querySelector('pre').textContent : '', '', `${d}: no kit error`);
    dom.window.close();
  }
});
