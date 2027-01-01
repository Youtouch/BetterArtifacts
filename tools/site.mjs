#!/usr/bin/env node
// Builds every example into one folder of plain files, with a gallery page that links them all:
//   node tools/site.mjs [out]          (out defaults to site/)
// Each page has the kit inside it, so the folder works opened from disk, on any static host, on GitHub Pages
// or inside a pod. Nothing in it calls a server. Feedback and reply files that go with an example are copied
// beside its page, so a visitor can try Open file with them.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync, statSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { generatorTag } from './version.mjs';
import { lockHtml } from './lock.mjs';
import { sessionHtml, pageHtml } from './session.mjs';
import { makerHtml } from './maker.mjs';
import { deskHtml, vaultHtml } from './audio.mjs';
import { connectPage, pageTemplate } from './connect.mjs';
import { buildBlender } from './blender-addon.mjs';
import { buildArtAddons } from './art-addons.mjs';
import { buildEngines, buildEditorAddons } from './engines.mjs';
import { tryPage } from './unreal-try.mjs';
import { favicon } from './brand.mjs';
import { cardTags, frontPage, lostPage, siteBar } from './front.mjs';
import { SHORT, TRY } from './gallery.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || join(root, 'site');
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const ORDER = Object.keys(TRY);

const dirs = readdirSync(join(root, 'examples')).filter((d) => statSync(join(root, 'examples', d)).isDirectory())
  .sort((a, b) => (ORDER.includes(a) ? ORDER.indexOf(a) : 99) - (ORDER.includes(b) ? ORDER.indexOf(b) : 99) || a.localeCompare(b));
const cards = [];
mkdirSync(out, { recursive: true });
for (const d of dirs) {
  const src = join(root, 'examples', d), dest = join(out, 'examples', d);
  const page = existsSync(join(src, 'index.html')) ? join(src, 'index.html') : existsSync(join(src, 'review.json')) ? join(src, 'review.json') : null;
  const vault = d === 'vault-09';
  if (!page && !vault) continue;
  const tool = page?.endsWith('.html') ? 'build.mjs' : 'review.mjs';
  try {
    if (vault) {
      mkdirSync(dest, { recursive: true });
      writeFileSync(join(dest, 'index.html'), vaultHtml());
    } else execFileSync(process.execPath, [join(root, 'tools', tool), page, dest], { stdio: 'pipe' });
  } catch (e) {
    console.error(`error: ${d}: ${String(e.stdout || '') + String(e.stderr || '')}`.trim());
    process.exitCode = 1;
    continue;
  }
  // files that go with the example: feedback, merged and reply files a visitor can Open on the page
  const files = [];
  const take = (rel) => { mkdirSync(dirname(join(dest, rel)), { recursive: true }); copyFileSync(join(src, rel), join(dest, rel)); files.push(rel); };
  for (const f of readdirSync(src)) if (/(feedback|merged|reply|issues)[^/]*\.(json|md|csv)$/i.test(f)) take(f);
  if (existsSync(join(src, 'feedback'))) for (const f of readdirSync(join(src, 'feedback'))) if (f.endsWith('.json')) take(`feedback/${f}`);
  // a still picture of the page for its gallery card: a file next to the example, so the gallery needs no server
  const preview = ['preview.webp', 'preview.png', 'preview.jpg'].find((f) => existsSync(join(src, f)));
  if (preview) copyFileSync(join(src, preview), join(dest, preview));
  for (const f of ['share.jpg', 'show.mp4']) if (existsSync(join(src, f))) copyFileSync(join(src, f), join(dest, f)); // for its big card and for link previews
  let html = readFileSync(join(dest, 'index.html'), 'utf8');
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] || d;
  const about = unesc(/name="claude:search"\s+content="([^"]*)"/i.exec(html)?.[1] || '');
  const line = SHORT[d]?.[1] || about.slice(0, 160), share = existsSync(join(src, 'share.jpg')) ? 'share.jpg' : '';
  if (!/property="og:/.test(html)) { // a link to it shows what it is, wherever it is posted
    html = html.replace(/<\/title>/i, (x) => `${x}\n${cardTags({ title: unesc(title), line, hasIcon: vault, path: `examples/${d}/`, ...(share ? { picture: `examples/${d}/share.jpg` } : {}) })}`);
    writeFileSync(join(dest, 'index.html'), html);
  }
  cards.push({ d, title: unesc(title), about, files, share, clip: existsSync(join(src, 'show.mp4')) ? 'show.mp4' : '', preview, kb: Math.round(html.length / 1024) });
  console.log(`built ${relative(process.cwd(), join(dest, 'index.html'))} (${Math.round(html.length / 1024)} KB)${files.length ? ' + ' + files.join(', ') : ''}`);
}

// One page locked with a passphrase, to try the lock: the passphrase is on its card, since this is a demo.
const LOCK_DEMO = { from: 'health-bar', d: 'locked-health-bar', pass: 'open the health bar' };
if (cards.some((c) => c.d === LOCK_DEMO.from)) {
  const html = lockHtml(readFileSync(join(out, 'examples', LOCK_DEMO.from, 'index.html'), 'utf8'), LOCK_DEMO.pass).html;
  mkdirSync(join(out, 'examples', LOCK_DEMO.d), { recursive: true });
  writeFileSync(join(out, 'examples', LOCK_DEMO.d, 'index.html'), html.replace('</title>', '</title>' + favicon));
  TRY[LOCK_DEMO.d] = ['Locked with a passphrase', `The health bar page, encrypted with tools/lock.mjs. Type the passphrase "${LOCK_DEMO.pass}" to open it: it is decrypted in your browser and nothing is sent. With the file and not the passphrase, nothing of the page can be read.`];
  cards.unshift({ d: LOCK_DEMO.d, title: 'Health bar (locked)', about: '', files: [], preview: '', kb: Math.round(html.length / 1024) });
  console.log(`locked examples/${LOCK_DEMO.d}/index.html`);
}

// Three pages in one sitting, to try a review session.
const SESSION_DEMO = { d: 'review-session', pages: ['health-bar', 'damage-numbers', 'hit-shake'], title: 'Thursday combat reviews' };
if (SESSION_DEMO.pages.every((p) => existsSync(join(root, 'examples', p, 'review.json')))) {
  const html = sessionHtml(SESSION_DEMO.pages.map((p) => ({ html: pageHtml(join(root, 'examples', p, 'review.json')) })), { title: SESSION_DEMO.title });
  mkdirSync(join(out, 'examples', SESSION_DEMO.d), { recursive: true });
  writeFileSync(join(out, 'examples', SESSION_DEMO.d, 'index.html'), html.replace('</title>', '</title>' + favicon));
  TRY[SESSION_DEMO.d] = ['Several pages in one sitting', 'Three review pages in one file: go through the health bar, the damage numbers and the screen shake with Next page, pick and note on each, then Send all saves one file with everything (and copies it to paste). Made with tools/session.mjs.'];
  cards.unshift({ d: SESSION_DEMO.d, title: SESSION_DEMO.title, about: '', files: [], preview: '', kb: Math.round(html.length / 1024) });
  console.log(`session examples/${SESSION_DEMO.d}/index.html`);
}

writeFileSync(join(out, 'index.html'), generatorTag(frontPage(cards)));
writeFileSync(join(out, '404.html'), lostPage());
for (const f of ['fire.webp', 'frost.webp', 'share.jpg', 'icon.png']) copyFileSync(join(root, 'tools', 'front', f), join(out, f));
mkdirSync(join(out, 'audio'), { recursive: true });
writeFileSync(join(out, 'audio', 'index.html'), deskHtml().replace('</title>', () => `</title>\n${cardTags({ title: 'Audio Desk · BetterArtifacts', line: 'Compare mixes, adjust stems and collect timed notes in one offline review.', path: 'audio/', hasIcon: true })}`));
// The page maker: drop files, get a review page (maker/)
mkdirSync(join(out, 'make'), { recursive: true });
writeFileSync(join(out, 'make', 'index.html'), (await makerHtml()).replace('</title>', () => `</title>\n${cardTags({ title: 'Make a review page in your browser', line: 'Drop your pictures, clips, sounds, 3D models or web pages and get one file to send. People draw on it, pick one and send exact notes back. Nothing is uploaded.', path: 'make/', hasIcon: true })}`));
// Notes to and from other apps, with nothing to install (connect/)
mkdirSync(join(out, 'connect'), { recursive: true });
writeFileSync(join(out, 'connect', 'index.html'), connectPage().replace('</title>', () => `</title>\n${cardTags({ title: 'Take your review notes to the app you work in', line: 'Notes as markers in Premiere, Resolve or Final Cut, layers in Photoshop or Krita, tickets in Jira or GitHub, and more. In your browser, nothing is uploaded.', path: 'connect/' })}`).replace('<body>', () => `<body>${siteBar()}`));
// The add-ons for art apps and game engines, under names that stay the same from version to version, for the guides to link to
try {
  const to = { out: join(out, 'add-ons') }, godot = buildEngines({ ...to, unreal: [] }).filter((f) => f.endsWith('.zip'));
  for (const file of [buildBlender(to), ...buildArtAddons(to), ...godot, ...buildEditorAddons(to)]) renameSync(file, file.replace(/-\d+\.\d+\.\d+(?=\.)/, ''));
} catch (e) { if (e.code !== 'ENOENT') throw e; console.log('note: no zip program here, so the add-ons are left out'); }
// The review window for Unreal, to try without Unreal (tools/unreal-try/)
try {
  mkdirSync(join(out, 'unreal'), { recursive: true });
  writeFileSync(join(out, 'unreal', 'index.html'), tryPage().replace('</title>', () => `</title>\n${cardTags({ title: 'Try the Unreal review window', line: 'Click anything and press Review: a model, an animation, an effect, a sound, a screen. Change its values, step its frames and leave notes, in your browser', path: 'unreal/' })}`));
} catch (e) { if (e.code !== 'NO_PYTHON') throw e; console.log('note: no Python here, so the page to try the Unreal review window is left out'); }
mkdirSync(join(out, 'add-ons'), { recursive: true });
writeFileSync(join(out, 'add-ons', 'template.html'), pageTemplate()); // for the Unity package installed from git, which can't have it
for (const dir of ['blender', 'engines']) rmSync(join(out, 'add-ons', dir), { recursive: true, force: true });
writeFileSync(join(out, '.nojekyll'), '');
// The Review Format schemas, at the address their $id names (https://youtouch.github.io/BetterArtifacts/schemas/1.0/...)
mkdirSync(join(out, 'schemas', '1.0'), { recursive: true });
for (const f of readdirSync(join(root, 'schemas')).filter((f) => f.endsWith('.schema.json'))) copyFileSync(join(root, 'schemas', f), join(out, 'schemas', '1.0', f));
console.log(`gallery ${relative(process.cwd(), join(out, 'index.html'))}: ${cards.length} examples`);
