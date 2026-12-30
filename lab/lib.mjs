// Lab helpers. A lab script: `import { browser, site, open, page, log, OUT } from './lib.mjs'`. Runs on a GitHub runner, from the repo root.
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import * as pw from 'playwright-core';
export const root = process.cwd(), OUT = join(root, 'out');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const tmp = mkdtempSync(join(tmpdir(), 'labe-'));
const kitSrc = readFileSync(join(root, 'kit/review-kit.js'), 'utf8').replace(/<\/script/g, '<\\/script');
/** launch('chrome'|'firefox'|'webkit') -> Playwright browser */
export async function launch(name = 'chrome') {
  if (name !== 'chrome') return pw[name].launch({ headless: true });
  const exe = execFileSync('bash', ['-c', 'command -v google-chrome || command -v chromium']).toString().trim();
  return pw.chromium.launch({ headless: true, executablePath: exe, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
}
let siteDir;
/** Builds the gallery once; site('unity-hud') -> path of that example's built page. */
export function site(example) {
  if (!siteDir) { siteDir = join(tmp, 'site'); execFileSync(process.execPath, [join(root, 'tools/site.mjs'), siteDir], { stdio: 'pipe' }); }
  return example ? join(siteDir, 'examples', example, 'index.html') : siteDir;
}
let n = 0;
/** Writes a page from html (a <script src=".../review-kit.js"> is replaced with the kit inside) and returns its path. */
export function page(html, name = 'p' + ++n) {
  const f = join(tmp, name + '.html');
  writeFileSync(f, html.replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kitSrc + '</script>'));
  return f;
}
/** Builds a review.json object with tools/review.mjs and returns the page's path. */
export function review(json, name = 'r' + ++n) {
  const d = join(tmp, name); mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'review.json'), JSON.stringify(json));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(d, 'review.json'), join(d, 'out')], { stdio: 'pipe' });
  return join(d, 'out', 'index.html');
}
/** open(browser, pathOrUrl, {w,h,touch,dark,coach,init,ctx}) -> { p, ctx, errors }. Pass ctx to open a second window sharing storage. */
export async function open(b, path, o = {}) {
  const ctx = o.ctx || await b.newContext({ viewport: { width: o.w || 1280, height: o.h || 800 }, hasTouch: !!o.touch, isMobile: !!o.touch && b.browserType().name() !== 'firefox' ? true : undefined, colorScheme: o.dark ? 'dark' : 'light', reducedMotion: o.reduced ? 'reduce' : 'no-preference', acceptDownloads: true });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push('ERROR ' + e.message + ' ' + String(e.stack).split('\n').slice(1, 3).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console ' + m.text().slice(0, 300)); });
  if (!o.coach) await p.addInitScript(() => { try { localStorage.setItem('rk:coach:1', '1'); } catch {} });
  if (o.init) await p.addInitScript(o.init);
  await p.goto(/^(https?|file):/.test(path) ? path : pathToFileURL(path).href + (o.hash || ''), { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelector('.rk .rk-top, #ba-lock, #ba-pages'), null, { timeout: 15000 }).catch(() => errors.push('never drew its top bar'));
  await wait(o.settle ?? 400);
  return { p, ctx, errors };
}
export const log = (...a) => console.log(...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
export const ok = (c, what, extra = '') => log((c ? 'ok   ' : 'FAIL ') + what, c ? '' : extra);
export const shot = (p, name) => p.screenshot({ path: join(OUT, name + '.jpg'), type: 'jpeg', quality: 80 });
