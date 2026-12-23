#!/usr/bin/env node
// A look at a built page, for whoever made it from the command line: a picture of it, and the page's own list of text that is cut off or covered.
// It uses a browser that is on this computer already (Chrome, Edge, Chromium, Brave, or one that Playwright or Puppeteer keeps), in a window
// nobody sees and a profile of its own, and downloads nothing.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { ran } from './say.mjs';

export const USAGE = `usage: node tools/look.mjs <page.html | folder> [--out look.png] [--option b] [--phone] [--size 1440x900]
  Saves a picture of the built page (beside it: look.png) and lists text that is cut off or covered. Open the picture to see what the person will see.
  --option   that option alone, large; without it, the page as it opens
  --phone    the size of a phone
  BROWSER_EXE=<path> names a browser (Chrome or one like it) when none is found.`;

const here = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
/** The browsers on this computer that can do it, best first. */
export function browsers({ env = process.env, platform = process.platform, home = homedir() } = {}) {
  const out = [], add = (p) => { if (p && !out.includes(p) && here(p)) out.push(p); };
  add(env.BROWSER_EXE); add(env.CHROME_PATH); add(env.PUPPETEER_EXECUTABLE_PATH);
  const names = platform === 'win32' ? ['chrome.exe', 'msedge.exe'] : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser', 'chrome'];
  for (const n of names) for (const d of String(env.PATH || env.Path || '').split(platform === 'win32' ? ';' : delimiter)) if (d) add(join(d, n));
  if (platform === 'darwin') for (const r of ['/Applications', join(home, 'Applications')]) for (const a of ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser']) add(`${r}/${a}.app/Contents/MacOS/${a}`);
  if (platform === 'win32') for (const r of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]) if (r) for (const a of ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'Chromium\\Application\\chrome.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe']) add(join(r, a));
  // Playwright's and Puppeteer's own copies
  const list = (d) => { try { return readdirSync(d).sort().reverse(); } catch { return []; } };
  const inside = ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-win/headless_shell.exe', 'chrome-headless-shell-win64/chrome-headless-shell.exe', ...['chrome-mac', 'chrome-mac-arm64', 'chrome-mac-x64'].flatMap((d) => [`${d}/Chromium.app/Contents/MacOS/Chromium`, `${d}/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`, `${d}/headless_shell`]), ...['arm64', 'x64'].map((a) => `chrome-headless-shell-mac-${a}/chrome-headless-shell`)];
  for (const d of [env.PLAYWRIGHT_BROWSERS_PATH, join(home, '.cache/ms-playwright'), join(home, 'Library/Caches/ms-playwright'), env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ms-playwright')]) if (d) for (const v of list(d).filter((n) => /^chromium/.test(n))) for (const i of inside) add(join(d, v, i));
  for (const k of ['chrome', 'chrome-headless-shell']) for (const v of list(join(home, '.cache/puppeteer', k))) for (const i of [...inside, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing']) add(join(home, '.cache/puppeteer', k, v, i));
  return out;
}

const text = (h) => h.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** What the page says of itself once it has run: { ran, stopped, found: [line] }. */
export function reading(dom) {
  dom = dom.replace(/<script\b[\s\S]*?<\/script>/gi, ''); // the kit's own source is in the page, and it holds the same words
  const box = /<div class="rk-audit"[\s\S]*?<\/button>([\s\S]*?)<\/div>/.exec(dom), stopped = /<pre style="color:#b00[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
  return { ran: !!box, stopped: stopped ? text(stopped[1]) : '', found: box ? [...box[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])) : [] };
}

export async function look(page, { out, option = '', width = 1440, height = 900, exe } = {}) {
  const url = pathToFileURL(resolve(page)).href, state = option ? `rk=${Buffer.from(JSON.stringify({ v: 1, c: option, w: 'single', e: {}, m: [] })).toString('base64url')}` : '', dir = mkdtempSync(join(tmpdir(), 'look-'));
  // Chrome refuses its sandbox to root, as in most containers; the page is a file of our own making
  const base = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, '--virtual-time-budget=6000', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])];
  const go = (name, args, hash) => new Promise((ok) => execFile(exe, [...base, `--user-data-dir=${join(dir, name)}`, ...args, `${url}${hash ? `#${hash}` : ''}`], { timeout: 45000, maxBuffer: 2e8 }, (e, stdout, stderr) => ok({ e, stdout, stderr })));
  try {
    const [shot, dom] = await Promise.all([go('a', [`--screenshot=${resolve(out)}`], state), go('b', ['--dump-dom'], [state, 'rk-audit'].filter(Boolean).join('&'))]);
    return { picture: existsSync(out), ...reading(dom.stdout || ''), error: shot.e ? String(shot.stderr || shot.e.message).trim().split('\n').pop() : '' };
  } finally { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the browser may still be closing: it is the system's temporary folder */ } }
}

async function main(args) {
  const take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] || '' : ''; }, flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  if (flag('--help')) { console.log(USAGE); return 0; }
  if (!args.length) { console.error(USAGE); return 2; }
  const outSaid = take('--out'), option = take('--option'), phone = flag('--phone'), size = /^(\d+)x(\d+)$/.exec(take('--size') || (phone ? '500x900' : '1440x900')), odd = args.find((a) => a.startsWith('--'));
  if (odd || !size || args.length !== 1) { console.error(`${odd ? `no option ${odd}\n` : ''}${USAGE}`); return 2; }
  const page = statSync(args[0], { throwIfNoEntry: false })?.isDirectory() ? join(args[0], 'index.html') : args[0];
  if (!here(page)) { console.error(`error: no page ${page}`); return 1; }
  const html = readFileSync(page, 'utf8'), ids = [...(/"options":\s*\[([\s\S]*?)\n \]/.exec(html)?.[1] || '').matchAll(/\n {2,3}"id":\s*"([^"]+)"/g)].map((m) => m[1]);
  if (option && ids.length && !ids.includes(option)) { console.error(`error: no option "${option}" (it has ${ids.join(', ')})`); return 1; }
  const exe = browsers()[0];
  if (!exe) { console.log('No browser here that can do it (looked for Chrome, Edge, Chromium, Brave, Playwright\'s and Puppeteer\'s), so no picture, of this page or any other: no need to look further or try again. The build has checked the page. Say that you haven\'t seen it.'); return 0; }
  const out = outSaid || join(dirname(page), `look${option ? `-${option}` : ''}${phone ? '-phone' : ''}.png`), r = await look(page, { out, option, width: +size[1], height: +size[2], exe }), rel = (p) => relative(process.cwd(), p).split('\\').join('/');
  if (r.picture) console.log(`picture: ${rel(out)} (${size[1]}x${size[2]}). Open it: it is what they will see.`);
  if (r.stopped) console.log(`error: the page stops with: ${r.stopped}`);
  else if (!r.ran) console.log(`error: ${r.picture ? 'the page did not start' : `the browser did not run: ${r.error || exe}`}`);
  else console.log(r.found.length ? `${r.found.length} thing${r.found.length > 1 ? 's' : ''} to look at (what, where, the text):\n${r.found.slice(0, 20).map((x) => `  ${x}`).join('\n')}` : 'no text cut off or covered');
  return r.stopped || !r.ran ? 1 : 0;
}
if (ran(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(`error: ${e.message}`); process.exitCode = 1; });
