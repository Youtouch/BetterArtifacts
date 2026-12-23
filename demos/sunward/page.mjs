// Writes the review's settings into examples/sunward/index.html from the same values scene.js draws with.
//   node demos/sunward/page.mjs
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const src = await esbuild.build({ entryPoints: [here('scene.js')], bundle: true, format: 'esm', write: false, logLevel: 'error' });
const { OPTIONS, LOOP, HIT } = await import('data:text/javascript;base64,' + Buffer.from(src.outputFiles[0].text).toString('base64'));
const num = (label, group, min, max, step, hint, unit) => ({ type: 'number', label, ...(unit ? { unit } : {}), min, max, step, group, hint });
const tokens = {
  cruise: num('Cruising speed', 'Speed', 250, 700, 10, 'How fast you fly without the boost', 'km/h'),
  gain: num('Boost adds', 'Speed', 0, 120, 5, 'How much faster the boost makes you', '%'),
  rise: num('Time to top speed', 'Speed', .1, 1.6, .05, 'Short is a kick in the back, long is a swell', 's'),
  hold: num('Boost lasts', 'Speed', .8, 4.2, .1, 'How long one full boost burns', 's'),
  view: num('View width', 'Camera', 42, 80, 1, 'How wide the camera sees at normal speed', 'deg'),
  widen: num('Widens on boost', 'Camera', 0, 50, 1, 'A wider view makes the edges rush past faster', 'deg'),
  lag: num('Left behind', 'Camera', 0, 24, .5, 'How far the craft leaps ahead before the camera catches up', 'm'),
  'cam-height': num('Camera height', 'Camera', 1.2, 6, .1, 'Low puts you on the track, high shows the road ahead', 'm'),
  shake: num('Shake', 'Camera', 0, 1.2, .05, 'How hard the picture jolts when the boost hits'),
  blur: num('Blur', 'Camera', 0, 1, .05, 'Smears the world outward from the middle'),
  flame: num('Flame length', 'Engine', 1, 12, .1, 'How far the fire reaches behind the engines', 'm'),
  'flame-color': { type: 'color', label: 'Flame color', group: 'Engine', hint: 'The fire, the edge lights and the glow on the track' },
  diamonds: num('Bright knots', 'Engine', 0, 1, .05, 'The beads of light you see in a real jet flame'),
  heat: num('Heat shimmer', 'Engine', 0, 1, .05, 'Hot air bends the picture behind the engines'),
  sparks: num('Sparks', 'Engine', 0, 1, .05, 'Hot metal thrown off the sides during the boost'),
  streaks: num('Speed streaks', 'World', 0, 1, .05, 'Bright lines in the air that race past you'),
  threads: num('Threads of light', 'World', 0, 1, .05, 'Pulls the edges of the picture into long thin lines'),
  cool: num('Turns cold', 'World', 0, 1, .05, 'Drains the warm colors away while you boost'),
  sun: num('Sun height', 'World', 1, 16, .5, 'Low is a long golden road of light, high is flatter', 'deg'),
  haze: num('Haze', 'World', 0, 1, .05, 'How soon distant towers fade away'),
  volume: num('Volume', 'Sound', 0, 1, .05, 'Loudness of everything'),
  thump: num('Thump', 'Sound', 0, 1, .05, 'The low hit you feel when the boost starts'),
  rumble: num('Rumble', 'Sound', 0, 1, .05, 'A constant growl while boosting. It also makes the camera tremble'),
  wind: num('Wind', 'Sound', 0, 1, .05, 'Air rushing past, louder as you go faster'),
  tone: num('Engine pitch', 'Sound', 0, 1, .05, 'Low is a heavy machine, high is a light one'),
};
const say = {
  today: ['Today', 'You simply go 40% faster and the camera stays put. Clean and easy to read, but you see the number change more than you feel it.'],
  a: ['Slingshot', 'The craft leaps ahead, the camera hangs back for a beat, then snaps after it as the view opens wide. A real kick, but just when you go fastest, the thing you steer shrinks.'],
  b: ['Afterburner', 'All engine: long fire, shimmering air, sparks and a growl that never stops. Raw power, but it shakes and glows right where you are trying to look.'],
  c: ['Slipstream', 'The noise falls away, the colors turn cold and the world stretches into threads of light. Calm and very fast, but the track edges get harder to judge.'],
};
const base = OPTIONS.today, config = {
  review: 'sunward', round: 1, title: 'Sunward: the boost', question: 'How should the boost feel?', view: 'grid', loop: LOOP,
  moments: [{ t: HIT, label: 'Boost' }, { t: +(HIT + base.hold).toFixed(2), label: 'Release' }, { t: +(LOOP - .4).toFixed(2), label: 'Gate' }],
  theme: { accent: '#ff7a2f', mode: 'dark', stage: '#0a1013' }, stage: { width: 1280, height: 720, backdrop: '#0a1013' }, controls: { sound: true, move: true }, tokens,
  options: Object.entries(OPTIONS).map(([id, tk]) => ({ id, label: say[id][0], summary: say[id][1], template: 'race', tokens: id === 'today' ? tk : Object.fromEntries(Object.entries(tk).filter(([k, v]) => v !== base[k])) })),
};
for (const k in base) if (!tokens[k]) throw Error(`no slider for ${k}`);
const file = here('../../examples/sunward/index.html'), html = readFileSync(file, 'utf8');
writeFileSync(file, html.replace(/(<script type="application\/json" id="rk-config">)[\s\S]*?(<\/script>)/, (_, a, b) => `${a}\n${JSON.stringify(config, null, 2).replace(/\{\n\s+("(?:type|t)":[^[\]{}]*?)\n\s+\}/g, (m, x) => `{ ${x.replace(/\n\s+/g, ' ')} }`)}\n${b}`));
console.log('settings written');
