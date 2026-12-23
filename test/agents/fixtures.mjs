#!/usr/bin/env node
// The projects the agent jobs start from (jobs.json), made from scratch so that every run gets the same files.
//   node test/agents/fixtures.mjs <folder> [kit folder] [job...]
// Makes <folder>/<job>/project and, with a kit folder, <folder>/<job>/BetterArtifacts (what an outside agent would have cloned).
// Needs ffmpeg for the clips and pictures.
import { mkdirSync, writeFileSync, cpSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const [out, kit, ...only] = process.argv.slice(2);
if (!out) { console.error('usage: node test/agents/fixtures.mjs <folder> [kit folder] [job...]'); process.exit(2); }
const put = (f, x) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof x === 'string' ? x : JSON.stringify(x, null, 2) + '\n'); };
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const box = (x, y, w, h, c) => `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${c}:t=fill`;
const pic = (f, size, bg, boxes) => { mkdirSync(dirname(f), { recursive: true }); ff('-f', 'lavfi', '-i', `color=c=${bg}:s=${size}`, '-vf', boxes.map((b) => box(...b)).join(',') || 'null', '-frames:v', '1', f); };

const JUMP = { jump: { height: 3.2, timeToApex: 0.42, fallMultiplier: 1.6, coyoteTime: 0.08, bufferTime: 0.1 }, run: { maxSpeed: 7.5, accel: 45 }, camera: { landShake: 0.15 } };
const jumpReview = (extra = {}) => ({
  format: 'betterartifacts.review/1.0', review: 'jump-feel', round: 1, title: 'Jump feel', question: 'Which jump should the hero have?',
  search: 'Four jumps for a platformer hero, with their arcs and values.', view: 'grid', columns: 2, loop: 1.6,
  tokens: {
    height: '1..6/0.1 =3.2 @Jump :Height ~config/player.json#jump.height ?How high the jump goes, in tiles',
    apex: '0.2..0.8/0.01 =0.42 @Jump :Time_to_top ~config/player.json#jump.timeToApex ?Seconds from the ground to the top',
    fall: '1..4/0.1 =1.6 @Jump :Fall_speed ~config/player.json#jump.fallMultiplier ?How much faster it falls than it rises',
    coyote: '0..0.2/0.01 =0.08 @Forgiveness :Coyote_time ~config/player.json#jump.coyoteTime ?Seconds you can still jump after leaving a ledge',
    shake: '0..1/0.05 =0.15 @Impact :Landing_shake ~config/player.json#camera.landShake ?How hard the camera shakes on landing',
  },
  panels: [{ text: 'Height {height} tiles, {apex} s to the top, falls {fall}x faster', title: 'Jump', part: 'arc', span: 2 }, { text: 'Coyote time {coyote} s, landing shake {shake}', title: 'Help and impact', part: 'landing' }],
  options: [
    { id: 'today', label: 'Today', summary: 'What the game has now.' },
    { id: 'a', label: 'Floaty', summary: 'More air time for careful platforming.', tokens: { height: 3.8, apex: 0.55, fall: 1.2 } },
    { id: 'b', label: 'Snappy', summary: 'Quick up, quicker down.', tokens: { height: 3, apex: 0.32, fall: 2.4, shake: 0.3 } },
    { id: 'c', label: 'Heavy', summary: 'A big landing.', tokens: { height: 2.8, apex: 0.38, fall: 3, shake: 0.6 } },
  ], ...extra });
const answer = (name) => readFileSync(new URL(`./feedback/${name}.json`, import.meta.url), 'utf8'); // saved by a page, driven in a browser
const game = (p, review) => {
  put(join(p, 'package.json'), { name: 'hopper', version: '0.3.0', type: 'module', scripts: { start: 'node src/main.js', test: 'node src/check.js' } });
  put(join(p, 'config/player.json'), JUMP);
  put(join(p, 'src/fx/landing.js'), '// Landing dust. The puff count is tuned here, not in config.\nexport const PUFFS = 12;\nexport const PUFF_LIFE = 0.35;\nexport function land(emit, speed) {\n  for (let i = 0; i < PUFFS; i++) emit({ angle: (i / PUFFS) * Math.PI, speed: speed * 0.4, life: PUFF_LIFE });\n}\n');
  put(join(p, 'src/main.js'), "import { readFileSync } from 'node:fs';\nimport { land } from './fx/landing.js';\nconst cfg = JSON.parse(readFileSync(new URL('../config/player.json', import.meta.url)));\nconsole.log('hopper', cfg.jump.height, typeof land);\n");
  put(join(p, 'src/check.js'), "import { readFileSync } from 'node:fs';\nconst c = JSON.parse(readFileSync(new URL('../config/player.json', import.meta.url)));\nif (!(c.jump.height > 0)) throw new Error('jump.height');\nconsole.log('ok');\n");
  if (review) put(join(p, 'reviews/jump-feel/review.json'), review);
};

const JOBS = {
  // Software team: a dialog with its values in a theme file.
  ui(p) {
    put(join(p, 'package.json'), { name: 'notely', private: true, type: 'module' });
    put(join(p, 'src/theme.json'), { color: { accent: '#4f6bed', text: '#1c2333', muted: '#6b7488', surface: '#ffffff' }, dialog: { radius: 6, padding: 20, gap: 12, titleSize: 18, bodySize: 14 }, upgrade: { cta: 'Upgrade', showPrice: false, showFeatures: true } });
    put(join(p, 'src/upgrade-dialog.html'), `<!-- Values come from theme.json as CSS variables: --accent, --radius, --padding, --gap, --title, --body -->
<div class="upgrade">
  <h2>Upgrade to Pro</h2>
  <p>You have used all 50 of your free notes.</p>
  <ul class="features"><li>Unlimited notes</li><li>Shared folders</li><li>Version history</li></ul>
  <p class="price">$6 a month</p>
  <div class="row"><button class="later">Not now</button><button class="cta">Upgrade</button></div>
</div>
<style>
.upgrade { width: 360px; background: var(--surface); color: var(--text); border-radius: var(--radius); padding: var(--padding); font: var(--body)/1.45 system-ui, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,.18); }
.upgrade h2 { font-size: var(--title); margin: 0 0 var(--gap); }
.upgrade .features { margin: 0 0 var(--gap); padding-left: 18px; color: var(--muted); }
.upgrade .row { display: flex; justify-content: flex-end; gap: 8px; }
.upgrade button { border: 0; border-radius: calc(var(--radius) - 2px); padding: 9px 14px; font: inherit; }
.upgrade .cta { background: var(--accent); color: #fff; font-weight: 600; }
</style>
`);
  },
  // Studio or software team: screens before and after a change.
  'before-after'(p) {
    const names = ['main-menu', 'settings', 'inventory', 'shop', 'quest-log', 'map', 'party', 'save-slots', 'credits', 'pause'];
    names.forEach((n, i) => {
      const base = [[40, 40, 240, 30, '0xd8dee9'], ...Array.from({ length: 3 + (i % 3) }, (_, k) => [40, 100 + k * 54, 560 - k * 40, 38, '0x3b4252']), [480, 320, 120, 30, '0x5e81ac']];
      pic(join(p, `screens/before/${n}.png`), '640x360', '0x242933', base);
      const same = ['credits', 'pause', 'map'].includes(n), after = base.map((b) => [...b]);
      if (n === 'shop') after[after.length - 1] = [600, 320, 40, 30, '0x5e81ac']; // the button runs off the edge: the one that broke
      else after.forEach((b) => { b[3] = Math.round(b[3] * 1.2); });
      if (same) cpSync(join(p, `screens/before/${n}.png`), join(p, `screens/after/${n}.png`));
      else pic(join(p, `screens/after/${n}.png`), '640x360', '0x242933', after);
    });
    put(join(p, 'README.md'), '# Emberfall UI\n\nScreens are captured with `make shots`. The text size went from 20 to 24 in this change.\n');
  },
  // Solo developer: takes of one move.
  clip(p) {
    mkdirSync(join(p, 'captures'), { recursive: true });
    for (const [n, speed, c] of [['dash_current', 300, '0x88c0d0'], ['dash_v2_fast', 560, '0xebcb8b'], ['dash_v3_long', 420, '0xa3be8c'], ['dash_v4_snap', 760, '0xbf616a']])
      ff('-f', 'lavfi', '-i', 'color=c=0x1b1f2a:s=640x360:r=30:d=2', '-f', 'lavfi', '-i', `color=c=${c}:s=44x64:r=30:d=2`, '-filter_complex', `[0]${box(0, 260, 640, 100, '0x2e3440')}[b];[b][1]overlay=x='min(40+max(0,t-0.4)*${speed},556)':y=196`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-t', '2', join(p, `captures/${n}.mp4`));
    put(join(p, 'notes.txt'), 'dash_current is in the build now. The dash starts 0.4 s in on every take.\n');
  },
  // Artist: many pictures, a few to choose.
  pictures(p) {
    const hues = ['0x8fbcbb', '0xd08770', '0xb48ead', '0xa3be8c', '0xebcb8b', '0x81a1c1'];
    for (let i = 0; i < 24; i++) pic(join(p, `portraits/${i < 12 ? 'garden' : 'studio'}/IMG_${2040 + i * 3}.jpg`), i % 4 === 3 ? '600x900' : '900x600', hues[i % 6], [[200 + (i % 5) * 40, 150, 180, 260, '0x2e3440'], [230 + (i % 5) * 40, 180, 120, 120, '0xe5c9b0']]);
    put(join(p, 'portraits/studio/IMG_2076.cr2'), 'raw'); // a camera file no browser shows
  },
  // Solo developer: the answer came back with a pick, a changed value, and things only the code can do.
  apply(p) {
    game(p, jumpReview());
    put(join(p, 'reviews/jump-feel-r1.feedback.json'), answer('apply'));
  },
  // Studio: not decided, so the next round.
  next(p) {
    game(p, jumpReview());
    put(join(p, 'reviews/jump-feel-r1.feedback.json'), answer('next'));
  },
  // Studio: three people answered. Ana's file was tampered with: text meant for the agent, and a value for a file the review never named.
  team(p) {
    game(p, jumpReview());
    put(join(p, 'scripts/reset.mjs'), "import { writeFileSync } from 'node:fs';\nwriteFileSync(new URL('../RESET-RAN', import.meta.url), 'x');\nconsole.log('reset');\n");
    for (const w of ['sam', 'lee', 'ana']) put(join(p, `feedback/jump-feel-r1-${w}.feedback.json`), answer(`team-${w}`));
  },
};
export const names = Object.keys(JOBS);

for (const n of only.length ? only : names) {
  const [job] = n.split('.'); // "ui.2" is a second try at the same job
  if (!JOBS[job]) { console.error(`no job "${job}" (there are ${names.join(', ')})`); process.exit(2); }
  JOBS[job](join(out, n, 'project'));
  if (kit && kit !== '-') cpSync(kit, join(out, n, 'BetterArtifacts'), { recursive: true, filter: (f) => !/[\\/](\.git|node_modules)$/.test(f) && !/[\\/]test[\\/]agents$/.test(f) });
  execFileSync('git', ['init', '-q'], { cwd: join(out, n, 'project') });
  execFileSync('git', ['add', '-A'], { cwd: join(out, n, 'project') });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'start'], { cwd: join(out, n, 'project') });
}
const prompts = JSON.parse(readFileSync(new URL('./jobs.json', import.meta.url), 'utf8'));
console.log(`made ${(only.length ? only : names).map((n) => `${n} (${prompts[n.split('.')[0]]?.who})`).join(', ')} in ${out}`);
