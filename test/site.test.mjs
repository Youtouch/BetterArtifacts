// The examples gallery: every example builds into one folder of plain files, and every page boots with no
// script errors when opened from that folder as a file (no server), the way a colleague opens it after download.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { brandMark } from '../tools/brand.mjs';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const root = fileURLToPath(new URL('..', import.meta.url));

// Controls the kit should show, or keep out of the way, on each example: a tool that can't act on a page
// only gets in the way (move with nothing to move, sound on a silent page, picture tools on a music page).
const CONTROLS = { move: '[data-tool="move"]', sound: '[data-act="mute"]', backdrop: '[data-act="backdrop"]', checks: '[data-act="check"]', wipe: '[data-view="wipe"]', overlay: '[data-view="overlay"]', onion: '[data-act="onion"]', play: '.rk-media', history: '[data-panel="history"]' };
const EXPECT = {
  'music-loop': { shown: ['sound', 'play'], hidden: ['move', 'backdrop', 'checks', 'wipe', 'overlay', 'onion', 'history'] },
  'pickup-sound': { shown: ['sound', 'play'], hidden: ['move', 'backdrop', 'checks', 'wipe', 'overlay', 'onion', 'history'] },
  'coin-spin': { shown: ['play', 'onion'], hidden: ['move', 'sound'] },
  'color-grade': { shown: ['wipe'], hidden: ['move', 'sound', 'onion', 'play'] },
  'cutscene-timing': { shown: ['play', 'checks'], hidden: ['sound', 'move', 'backdrop', 'onion'] },
  'chest-model': { shown: ['play', 'onion'], hidden: ['sound', 'move', 'backdrop'] },
  'hero-walk': { shown: ['play', 'onion', 'checks'], hidden: ['sound', 'move', 'backdrop'] },
  'weapon-balance': { shown: ['move'], hidden: ['sound', 'play', 'onion', 'history'] },
  'web-checkout': { shown: ['checks'], hidden: ['move', 'backdrop', 'onion', 'play'] },
  'unity-hud': { shown: ['move', 'backdrop'], hidden: ['history', 'onion', 'play'] },
  'menu-flow': { shown: ['sound', 'move'], hidden: ['onion'] },
  'jump-feel': { shown: ['sound', 'move', 'onion', 'play'] },
  'bullet-trail': { shown: ['onion', 'play'], hidden: ['move', 'sound'] },
  'dash-clips': { shown: ['onion', 'play'], hidden: ['move', 'backdrop', 'sound'] },
  'boss-bar-rounds': { shown: ['move', 'history'], hidden: ['play'] },
};

test('site.mjs builds every example and a gallery; each page boots from disk with no errors', { skip: !JSDOM && 'jsdom not installed', timeout: 120000 }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'ba-site-'));
  execFileSync(process.execPath, [join(root, 'tools/site.mjs'), basename(out)], { cwd: dirname(out), stdio: 'pipe' }); // a relative name, as the gallery's workflow gives it
  const examples = readdirSync(join(root, 'examples')).filter((d) => existsSync(join(root, 'examples', d, 'index.html')) || existsSync(join(root, 'examples', d, 'review.json')));
  const gallery = readFileSync(join(out, 'index.html'), 'utf8');
  // A downloaded gallery has no web server to turn a directory link into index.html.
  const front = new JSDOM(gallery).window.document;
  for (const link of front.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (href.startsWith('#')) assert.ok(front.getElementById(href.slice(1)), href);
    else if (!href.startsWith('https://')) assert.ok(statSync(join(out, href.split('#')[0])).isFile(), href);
  }
  assert.equal(front.querySelector('a[href]').hash, '#main');
  assert.equal(front.querySelector('main').id, 'main');
  for (const door of front.querySelectorAll('.door')) {
    assert.ok(door.querySelector('.go a:last-child').getAttribute('aria-label')?.includes(door.querySelector('h3').textContent));
  }
  const mark = readFileSync(join(root, 'tools/front/mark.svg'), 'utf8').trim();
  for (const folder of ['', 'make', 'connect', 'audio', 'examples/vault-09', 'examples/locked-health-bar', 'examples/review-session']) {
    const page = readFileSync(join(out, folder, 'index.html'), 'utf8');
    const icons = [...page.matchAll(/<link rel="icon" href="data:image\/svg\+xml,([^"]+)"/g)];
    assert.equal(icons.length, 1, `${folder} has one inline favicon`);
    assert.equal(decodeURIComponent(icons[0][1]), mark);
    if (!folder.startsWith('examples/') || folder === 'examples/vault-09') assert.ok(page.includes(brandMark), `${folder} embeds the logo`);
  }
  assert.ok(gallery.includes('href="audio/index.html"'));
  assert.ok(gallery.includes('href="examples/vault-09/index.html"'));
  assert.ok(existsSync(join(out,'examples/vault-09/preview.webp')));
  assert.match(readFileSync(join(out,'examples/vault-09/index.html'),'utf8'),/<title>Vault 09<\/title>/);
  assert.match(readFileSync(join(out,'audio/index.html'),'utf8'),/Open spatial mixer/);
  for (const d of examples) assert.ok(gallery.includes(`href="examples/${d}/index.html"`), `gallery links ${d}`);
  assert.ok(existsSync(join(out, '.nojekyll')));
  assert.ok(existsSync(join(out, 'examples/team-review/feedback/boss-bar-team-r1-sam.feedback.json')), 'files that go with an example are copied');
  assert.ok(existsSync(join(out, 'examples/dash-clips/clips/a.mp4')), 'clips are copied');
  for (const d of ['unity-hud', 'menu-flow', 'torch-vfx']) {
    const page = readFileSync(join(out, 'examples', d, 'index.html'), 'utf8');
    assert.ok(page.includes('data:image/webp;base64,'), d + ' embeds its artwork');
    assert.ok(!/(?:src=|href=|url\()["'][\w./-]+\.webp["']/i.test(page), d + ' needs no separate pictures');
  }
  // every gallery card shows a still picture of its page, kept next to the example so the gallery needs no server
  for (const d of examples) {
    assert.ok(existsSync(join(root, 'examples', d, 'preview.webp')), `${d} has a preview.webp for its gallery card`);
    assert.ok(existsSync(join(out, 'examples', d, 'preview.webp')), `${d}: the preview is copied`);
    assert.ok(gallery.includes(`src="examples/${d}/preview.webp"`), `${d}: the gallery card shows its preview`);
  }
  // a page left open keeps its animation loop running, so a failed check would hang the whole run; close it either way
  const open = [];
  try {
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
    open.push(dom);
    await new Promise((r) => setTimeout(r, 80));
    const d0 = dom.window.document;
    assert.deepEqual(errs, [], `${d}: no script errors`);
    assert.ok(d0.querySelector('.rk-doc h1') || d0.querySelectorAll('.rk-tabs [role="tab"], .rk-tabs button').length >= 2, `${d}: options are on the page`);
    assert.equal(d0.querySelector('pre')?.textContent.startsWith('Review kit:') ? d0.querySelector('pre').textContent : '', '', `${d}: no kit error`);
    // a row of a closed menu counts: it is there for whoever opens the menu
    const visible = (el) => !!el && !el.closest('[hidden]:not(.rk-fly)') && dom.window.getComputedStyle(el).display !== 'none';
    for (const c of EXPECT[d]?.shown || []) assert.ok(visible(d0.querySelector(CONTROLS[c])), `${d}: shows ${c}`);
    for (const c of EXPECT[d]?.hidden || []) assert.ok(!visible(d0.querySelector(CONTROLS[c])), `${d}: keeps ${c} out of the way`);
    if (d === 'boss-bar-rounds') {
      const tab = [...d0.querySelectorAll('.rk-tabs button')].find((b) => b.textContent.includes('Phases'));
      assert.match(tab.title, /^Phases, some bosses/, 'the tab tooltip keeps the full name when the tab shortens it');
    }
    if (d === 'unity-inventory') {
      const sw = [...d0.querySelector('template[data-template="panels"]').content.querySelectorAll('.rk-p-sw b')].map((b) => b.textContent);
      assert.deepEqual(sw, ['Accent', 'Panel', 'Frame'], 'swatches read as their token labels, not raw keys');
    }
    if (d === 'music-loop') {
      assert.equal(d0.querySelector('.rk-stage').style.width, '1280px', 'panel pages default to a 1280 stage so their text stays readable');
      d0.querySelector('[data-panel="tweak"]')?.click();
      const row = d0.querySelector('[data-k="theme-tempo"]').closest('.rk-row');
      assert.equal(row.querySelector('span').textContent, 'Tempo');
      assert.equal(row.querySelector('.rk-unit').textContent, 'BPM');
    }
    if (d === 'menu-flow') {
      assert.ok(visible(d0.querySelector('.rk-screens')), 'the screen picker gets a row of its own');
      d0.querySelector('[data-panel="tweak"]')?.click();
      assert.ok(d0.querySelector('[data-k="hover-pitch"]'), 'the tweaks are open');
      assert.ok(!d0.querySelector('[data-k="hover-at"]'), 'no "Plays at" row for sounds that only play on hover or click');
      assert.match(d0.querySelector('input.rk-num-in[data-k="hover-filter"]').closest('.rk-nbox').getAttribute('style') || '', /width:calc\(5ch/, 'a box for values up to 12000 is wide enough for them');
      const box = (k) => d0.querySelector(`input.rk-num-in[data-k="${k}"]`).closest('.rk-nbox').getAttribute('style');
      assert.equal(box('hover-attack'), box('hover-filter'), 'number boxes in one group share a width so the sliders line up');
      assert.equal(box('pad'), box('hover-filter'), 'and every number box in the panel shares it, so the columns line up between groups');
      assert.ok(d0.querySelector('[data-k="gap"]').closest('.rk-row').querySelector('.rk-unit'), 'rows in other groups keep the unit slot too');
      assert.ok(d0.querySelector('[data-k="hover-volume"]').closest('.rk-row').querySelector('.rk-unit'), 'a row with no unit keeps the unit slot when its group has units');
      assert.deepEqual([...d0.querySelector('select[data-k="align"]').options].map((o) => [o.value, o.textContent]), [['flex-start', 'Left'], ['center', 'Center'], ['flex-end', 'Right']], 'named choices show their names and keep their values');
    }
    // Every setting explains itself on hover, and no tooltip or choice shows a raw key.
    if (!d0.querySelector('.rk-pbody .rk-tok')) d0.querySelector('[data-panel="tweak"]')?.click();
    for (const row of d0.querySelectorAll('.rk-pbody .rk-tok')) {
      const k = row.querySelector('[data-k]')?.dataset.k;
      assert.ok(row.title && row.title !== k && !/^[a-z0-9-]+$/.test(row.title), `${d}: ${k} has a hint`);
    }
    for (const o of d0.querySelectorAll('.rk-pbody .rk-tok select option')) assert.ok(!/^[a-z]{2,}([-_][a-z]{2,})*$/.test(o.textContent), `${d}: choice ${o.value} reads as words, not "${o.textContent}"`);
    // Everything a reviewer can press or type in has a tooltip, in every panel.
    for (const p of ['tweak', 'feedback', 'history', 'tweak']) {
      const tab = d0.querySelector(`[data-panel="${p}"]`);
      if (!tab || tab.hidden) continue;
      tab.click();
      await new Promise((r) => setTimeout(r, 10));
      for (const c of d0.querySelectorAll('.rk button, .rk select, .rk input:not([type=hidden]), .rk textarea, .rk summary')) {
        if (c.hidden || c.closest('[hidden]')) continue;
        assert.ok(c.closest('[title]')?.title, `${d}: ${c.outerHTML.slice(0, 90)} has a tooltip`);
      }
    }
    dom.window.close();
  }
  } finally { for (const dom of open) dom.window.close(); }
});
