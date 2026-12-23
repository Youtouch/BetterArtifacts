#!/usr/bin/env node
// Builds every example into one folder of plain files, with a gallery page that links them all:
//   node tools/site.mjs [out]          (out defaults to site/)
// Each page has the kit inside it, so the folder works opened from disk, on any static host, on GitHub Pages
// or inside a pod. Nothing in it calls a server. Feedback and reply files that go with an example are copied
// beside its page, so a visitor can try Open file with them.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { generatorTag } from './version.mjs';
import { lockHtml } from './lock.mjs';
import { sessionHtml, pageHtml } from './session.mjs';
import { connectPage } from './connect.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || join(root, 'site');
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// What to try on each page, and the order of the gallery: the newest features first. Examples not listed here
// still get a card, after these, with their own description.
const TRY = {
  'team-review': ['Several reviewers', 'Three colleagues already reviewed this boss bar. Open Feedback: their picks, stars, notes and marks (in their initials) sit beside yours, with the votes counted. The three files and what the merge command made of them are under Files. Print summary makes one sheet of it all; the issues files are what the agent would file in a tracker. Give a note a label and a priority with Label, and filter the notes by who wrote them. Put your name in Feedback: it goes across the pictures as a watermark. To review it together, open it on two computers (or two browsers), open More (the three dots) and Review together, live, and swap the two codes: each sees the other\'s marks, notes and pointer, and Present has the other follow your option, view and values. Two windows of one browser need two names.'],
  'boss-bar-rounds': ['Round 3: retest, closed notes and the decision log', 'Open Feedback: last round\'s notes come back as a checklist, each closed by the agent (done, a question for you, won\'t do). Retest the fixes one by one takes you to each spot: Fixed or Still wrong (Y or N). In History, compare round 1 with this round side by side, and see Sam\'s decision on each round. Under the pick, say whether this round is Approved, Approved with changes, or needs another.'],
  'jump-feel': ['Play it, record your play, onion skin', 'Press Play on an option and use the arrows and Space. Then drop a pin: it keeps your last seconds of input, and Replay your input runs it on all four options at once. Press N for an onion-skin trail of the jump arc. In Feedback, Save clip under that pin saves a video of those seconds with your keys, and Send my setup tells the agent your refresh rate and the pad you played on.'],
  'unity-hud': ['Overlay, differences, where parts live', 'Press L for the overlay view, drag the slider, then press Differences: everything that moved or changed color lights up, the rest goes black. Pin a note on a part: the page shows which prefab it lives in. Box (Q) and Text write on the picture itself. The TV safe areas are on: View > Guides also has aspect masks, thirds and a grid. Press the wave button in the note\'s box to say it out loud instead of typing.'],
  'coin-spin': ['A rendered image sequence', 'Numbered pictures straight from the renderer, played on one clock: two speeds, a held frame, and half the pictures. Pause, step with , and . or press a frame in the strip, and pin the one that reads worst.'],
  'color-grade': ['Color grades', 'The look-up tables an engine takes, on a real level: drag the wipe across the picture, or press 1 to 4. Strength in Tweak goes from none to the whole look, and the line under the picture says what it did to brightness and color.'],
  'pickup-sound': ['Recorded sounds', 'Four coin pickups as waveforms. Press 1 to 4 while it plays: the next one goes on from the same moment. Press Match loudness, or the loudest will seem best. Drop a pin on the waveform: it is a note on that moment, and dragging along it loops a stretch.'],
  'dash-clips': ['Recorded clips', 'Four takes of a dash in a real open-source platformer, in sync, with the press marked on the timeline. Step frames, slow to 1/10, and press N for an onion-skin trail.'],
  'post-look': ['A post-processing look', 'Four looks for one level: drag the wipe across the picture to compare golden hour, mist and storm with today, then change brightness, contrast, saturation, glow and fog. Each value is tied to the level\'s Godot Environment.'],
  'chest-model': ['A 3D model', 'Four treasure chests turning in sync, from .obj files built into the page. Drag one to turn them all, wheel to zoom, and compare the triangle counts under each. Try Wire in the tweaks to see the mesh.'],
  'hero-walk': ['A game character, animated', 'The hero of a real open-source platformer, from its own glTF file: its picture, its walk, four speeds in sync. Pause and step the frames, drag to turn it, and press C for clay, wireframe and a checker that shows where the picture is stretched. Drop a pin on a foot: it stays on the foot. Try Animation in Tweak for its jump and idle.'],
  'torch-vfx': ['Particles', 'A wall torch from three particle layers. Tweak any of 57 values; press N to see the ember paths as a trail. Circle the flame and paste a picture of a fire you like (Ctrl+V) into its note: it goes with your feedback.'],
  'weapon-balance': ['Numbers and a live table', 'Drag damage, fire rate, magazine and reload: damage per second and time to kill update in the table and the chart, with the change from today beside each number.'],
  'impact-fx': ['Effect and sound together', 'A sword hit with sparks, shake, hit-stop and a sound made in the page, replaying in sync on all four options. Press Play, then try the tweaks; M mutes.'],
  'menu-flow': ['Screens you click through', 'Click through the title, settings and pause screens. The tweaks cover type, colors, layout, the entrance animation and its easing curve, and the hover sounds.'],
  'sprite-palette': ['Readability checks', 'Press C for the readability checks: value, blur and color-blindness views show whether the hero still stands out from the world.'],
  'cutscene-timing': ['A timeline', 'A level intro shot in a real open-source platformer: each shot on one timeline, with crossfades and how long each subtitle stays up. Press Play to watch the cut, or drag along the timeline. Sam\'s notes each cover a stretch of the cut: loop one with the section button, then press J to write your own note on that stretch.'],
  'level-layout': ['Tile maps and a route', 'Four cave layouts with the shortest route drawn and the enemies, keys and secrets counted. Press Play to send a walker along the route.'],
  'health-bar': ['Health bar hits', 'Four health bars taking the same three hits and a heal. Drag the timeline to a hit to see what each one shows of the loss. In Tweak, Accept or reject each change goes through a proposal\'s changes one at a time.'],
  'damage-numbers': ['Damage numbers', 'Four styles of damage number at four hits a second. Every fifth hit is critical. Pause on the timeline to read them, or slow it to a quarter.'],
  'gamepad-controls': ['Gamepad layout', 'Four button layouts for the same game. Switch the pad between Xbox, PlayStation and Switch; red marks a button with two jobs, and the line under each pad names pairs that need the same thumb. Try moving Attack in Tweak.'],
  'camera-follow': ['Camera follow', 'Four cameras on the same run. Watch the jumps and the stop; the dashed box is the dead zone and the corner map shows what each one frames.'],
  'scene-transition': ['Scene transitions', 'Four ways into a level, with the sound on. Drag the timeline slowly through the change; the strip under each shows how long the screen is hidden.'],
  'hit-shake': ['Screen shake and hit stop', 'Four ways the screen reacts to a heavy hit, with the sound on. Drag the timeline to the hit to see the freeze and the flash frame by frame; the graph under each shows how long it takes to settle.'],
  'prompt-text': ['Text that reads anywhere', 'A button prompt in four looks over the places it shows. The badge on each color is its contrast: 4.5:1 reads for any text. Try Outline and Backing in Tweak.'],
  'item-icons': ['Item icons at every size', 'One potion icon four ways, at every size on every background the game puts it on. The marked column is the size the inventory uses; try Icon size and Slot color in Tweak.'],
  'slime-hop': ['Sprite animation', 'A slime hopping four ways at once. Click a frame on the strip under any of them to stop every hop on that moment, and turn on Onion skin in Tweak to see the frame before.'],
  'npc-dialogue': ['Dialogue and translations', 'A short scene typed into four dialogue boxes. Press EN, FR, DE or JA on any box to switch them all: a language with a red line under it has lines too long for that box, and the strip under each box flags them line by line.'],
  'music-loop': ['Music made in the page', 'A four-bar loop played by the page itself. Press 1 to 4 to hear each mood, then change the key, chords, tempo or layers.'],
  'jump-feel-round2': ['What changed since last round', 'A sample second round: the tabs mark what changed, each setting shows last round\'s value, and holding a button shows last round\'s jump in place.'],
  'unity-inventory': ['Values bound to a Unity asset', 'Screenshots from a Unity Game view, with each color and size tied to the UI theme asset, so a pick goes straight back into the project.'],
  'unreal-campfire': ['Values bound to an Unreal asset', 'Flame, sparks and smoke you can tune, each value tied to the effect\'s data asset in the Unreal project.'],
  'web-checkout': ['Not only for games', 'A web shop checkout at desktop and phone width, with the number of fields and the time to fill it worked out live.'],
};
const ORDER = Object.keys(TRY);

const dirs = readdirSync(join(root, 'examples')).filter((d) => statSync(join(root, 'examples', d)).isDirectory())
  .sort((a, b) => (ORDER.includes(a) ? ORDER.indexOf(a) : 99) - (ORDER.includes(b) ? ORDER.indexOf(b) : 99) || a.localeCompare(b));
const cards = [];
mkdirSync(out, { recursive: true });
for (const d of dirs) {
  const src = join(root, 'examples', d), dest = join(out, 'examples', d);
  const page = existsSync(join(src, 'index.html')) ? join(src, 'index.html') : existsSync(join(src, 'review.json')) ? join(src, 'review.json') : null;
  if (!page) continue;
  const tool = page.endsWith('.html') ? 'build.mjs' : 'review.mjs';
  try {
    execFileSync(process.execPath, [join(root, 'tools', tool), page, dest], { stdio: 'pipe' });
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
  const html = readFileSync(join(dest, 'index.html'), 'utf8');
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] || d;
  const about = unesc(/name="claude:search"\s+content="([^"]*)"/i.exec(html)?.[1] || '');
  cards.push({ d, title, about, files, preview, kb: Math.round(html.length / 1024) });
  console.log(`built ${relative(process.cwd(), join(dest, 'index.html'))} (${Math.round(html.length / 1024)} KB)${files.length ? ' + ' + files.join(', ') : ''}`);
}

// One page locked with a passphrase, to try the lock: the passphrase is on its card, since this is a demo.
const LOCK_DEMO = { from: 'health-bar', d: 'locked-health-bar', pass: 'open the health bar' };
if (cards.some((c) => c.d === LOCK_DEMO.from)) {
  const html = lockHtml(readFileSync(join(out, 'examples', LOCK_DEMO.from, 'index.html'), 'utf8'), LOCK_DEMO.pass).html;
  mkdirSync(join(out, 'examples', LOCK_DEMO.d), { recursive: true });
  writeFileSync(join(out, 'examples', LOCK_DEMO.d, 'index.html'), html);
  TRY[LOCK_DEMO.d] = ['Locked with a passphrase', `The health bar page, encrypted with tools/lock.mjs. Type the passphrase "${LOCK_DEMO.pass}" to open it: it is decrypted in your browser and nothing is sent. With the file and not the passphrase, nothing of the page can be read.`];
  cards.unshift({ d: LOCK_DEMO.d, title: 'Health bar (locked)', about: '', files: [], preview: '', kb: Math.round(html.length / 1024) });
  console.log(`locked examples/${LOCK_DEMO.d}/index.html`);
}

// Three pages in one sitting, to try a review session.
const SESSION_DEMO = { d: 'review-session', pages: ['health-bar', 'damage-numbers', 'hit-shake'], title: 'Thursday combat reviews' };
if (SESSION_DEMO.pages.every((p) => existsSync(join(root, 'examples', p, 'review.json')))) {
  const html = sessionHtml(SESSION_DEMO.pages.map((p) => ({ html: pageHtml(join(root, 'examples', p, 'review.json')) })), { title: SESSION_DEMO.title });
  mkdirSync(join(out, 'examples', SESSION_DEMO.d), { recursive: true });
  writeFileSync(join(out, 'examples', SESSION_DEMO.d, 'index.html'), html);
  TRY[SESSION_DEMO.d] = ['Several pages in one sitting', 'Three review pages in one file: go through the health bar, the damage numbers and the screen shake with Next page, pick and note on each, then Send all saves one file with everything (and copies it to paste). Made with tools/session.mjs.'];
  cards.unshift({ d: SESSION_DEMO.d, title: SESSION_DEMO.title, about: '', files: [], preview: '', kb: Math.round(html.length / 1024) });
  console.log(`session examples/${SESSION_DEMO.d}/index.html`);
}

const card = (c) => {
  const [what, hint] = TRY[c.d] || ['', ''];
  const pic = c.preview ? `<img class="pic" src="examples/${esc(c.d)}/${esc(c.preview)}" alt="" width="480" height="300" loading="lazy" decoding="async">` : '';
  return `<li class="card"><a class="open" href="examples/${esc(c.d)}/index.html" title="Open ${esc(c.title)}">${pic}<h2>${esc(c.title)}</h2>${what ? `<b class="tag">${esc(what)}</b>` : ''}</a>
  <p>${esc(hint || c.about)}</p>${hint && c.about ? `<details><summary>About this page</summary><p>${esc(c.about)}</p></details>` : ''}
  ${c.files.length ? `<details><summary>Files (${c.files.length})</summary><ul class="files">${c.files.map((f) => `<li><a href="examples/${esc(c.d)}/${esc(f)}" download>${esc(f)}</a></li>`).join('')}</ul></details>` : ''}
  <small>examples/${esc(c.d)} · ${c.kb} KB, one file</small></li>`;
};
const index = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BetterArtifacts examples</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f5f7,#101216);--card:light-dark(#fff,#1a1d23);--ink:light-dark(#14171c,#e9ecf1);--mute:light-dark(#5d6573,#9aa3b2);--line:light-dark(#dde1e7,#2b3039);--acc:#5b5bf0}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1080px;margin:0 auto;padding:32px 20px 60px}h1{margin:0 0 6px;font-size:28px}
.lead{color:var(--mute);max-width:760px;margin:0 0 8px}.how{max-width:760px;margin:0 0 24px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
.how ol{margin:6px 0 0;padding-left:20px}
ul.grid{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
.card h2{font-size:17px;margin:0}.pic{display:block;width:calc(100% + 32px);height:auto;aspect-ratio:8/5;object-fit:cover;object-position:top left;margin:-14px -16px 8px;border-radius:14px 14px 0 0;border-bottom:1px solid var(--line);background:var(--line)}.open:hover .pic{filter:brightness(1.05)}.open{color:inherit;text-decoration:none}.open:hover h2{color:var(--acc)}
.tag{display:inline-block;margin-top:4px;font-size:12px;padding:2px 8px;border-radius:999px;background:var(--acc);color:#fff}
.card p{margin:0}.card small{color:var(--mute);margin-top:auto}details summary{cursor:pointer;color:var(--mute);font-size:13px}
details p{font-size:13px;color:var(--mute)}.files{margin:4px 0 0;padding-left:18px;font-size:13px}a{color:var(--acc)}
</style></head><body><main>
<h1>BetterArtifacts examples</h1>
<p class="lead">Review pages for game work: Today next to a few proposals. Tweak values, draw on the picture, pick one, and send your feedback to the agent that made the page.</p>
<div class="how"><b>How to look at one</b><ol>
<li>Open a page. It runs in your browser; nothing is uploaded.</li>
<li>Compare with the tabs at the top, point at things with Note and Draw on the left, and open <b>Feedback</b> to rate and pick.</li>
<li><b>Send</b> copies your feedback and saves it as a file (put your name in first). That file is what you'd hand back.</li>
</ol></div>
<ul class="grid">
${cards.map(card).join('\n')}
</ul>
<p class="lead" style="margin-top:28px">Reviewed something? <a href="connect.html">Take your notes to another app</a>: markers in a video editor, tickets in a tracker, and more.</p>
<p class="lead">Made with <a href="https://github.com/Youtouch/BetterArtifacts">BetterArtifacts</a>. Every page is one self-contained HTML file: it works opened from disk, on a static host or in a Claude Artifact.</p>
</main></body></html>
`;
writeFileSync(join(out, 'index.html'), generatorTag(index));
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(join(out, 'connect.html'), connectPage()); // notes to and from other apps, with nothing to install
// The Review Format schemas, at the address their $id names (https://youtouch.github.io/BetterArtifacts/schemas/1.0/...)
mkdirSync(join(out, 'schemas', '1.0'), { recursive: true });
for (const f of readdirSync(join(root, 'schemas')).filter((f) => f.endsWith('.schema.json'))) copyFileSync(join(root, 'schemas', f), join(out, 'schemas', '1.0', f));
console.log(`gallery ${relative(process.cwd(), join(out, 'index.html'))}: ${cards.length} examples`);
