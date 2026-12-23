// Writes examples/lowlight/index.html from options.js, so the page and the pictures share their values.   node demos/lowlight/page.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { LOOP, MOMENTS, TOKENS, OPTIONS, TEXTS } from './options.js';
const one = (o) => JSON.stringify(o).replace(/":/g, '": ').replace(/,"/g, ', "');
const config = `{
  "review": "festival-posters", "round": 1, "title": "LOWLIGHT festival poster",
  "question": "Which poster should go up across the city?",
  "loop": ${LOOP}, "moments": ${one(MOMENTS)}, "view": "grid",
  "stage": { "width": 1080, "height": 1350, "backdrop": "#08080a" },
  "theme": { "accent": "#ff6a3d", "mode": "dark", "stage": "#0b0b0e" },
  "tokens": {
${Object.entries(TOKENS).map(([k, v]) => `    "${k}": ${one(v)}`).join(',\n')}
  },
  "options": [
${Object.entries(OPTIONS).map(([id, t]) => `    { "id": "${id}", "label": ${JSON.stringify(TEXTS[id].label)}, "template": "${id}",\n      "summary": ${JSON.stringify(TEXTS[id].summary)},\n      "tokens": ${one(Object.fromEntries(Object.entries(t).filter(([k, v]) => id === 'today' || v !== OPTIONS.today[k])))} }`).join(',\n')}
  ]
}`;
const box = (name, x, y, w, h, round) => `    <i data-part="${name}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px${round ? ';border-radius:50%' : ''}"></i>`;
const head = box('dates and place', 48, 36, 984, 100), acts = (y = 1160) => box('line-up', 48, y, 984, 1330 - y);
const parts = {
  today: [head, box('title', 48, 184, 984, 956), acts(1152)],
  a: [head, box('title', 40, 150, 1000, 990), acts()],
  b: [head, box('moon', 150, 142, 796, 620, 1), box('title', 40, 220, 1000, 900), box('eye', 312, 216, 472, 472, 1), acts()],
  c: [head, box('floor', 0, 940, 1080, 410), box('title', 48, 160, 984, 780), acts()],
};
mkdirSync(new URL('../../examples/lowlight/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../examples/lowlight/index.html', import.meta.url), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LOWLIGHT festival poster review</title>
<meta name="claude:search" content="Four moving posters for an invented festival of light and sound, side by side on one clock: last year's flat type, letters of liquid chrome, a three-ink risograph with an eye for an O, and a lamp swinging behind letters cut through a wall. Type, colors, motion, light, print texture and sound can all be changed.">
<style>
/* The posters are drawn by scene.js. These see-through boxes only give names to what a mark is on. */
.poster{position:absolute;inset:0;overflow:hidden;background:#08080a}
.poster i{position:absolute;display:block}
/* Tall posters on an ordinary laptop: keep all four in sight, two by two or in a row, never three and one. */
@media (min-width:1100px) and (max-width:1559px) and (min-height:800px) and (max-height:960px){.rk-v-grid{--cols:2!important;--picw:calc((50vh - 123px)*.8)!important}}
@media (min-width:1100px) and (max-width:1700px) and (max-height:799px),(min-width:1560px) and (max-width:1700px) and (max-height:960px){.rk-v-grid{--cols:4!important;--picw:1fr!important}}
</style>
</head>
<body>

<!-- Made by demos/lowlight/page.mjs from demos/lowlight/options.js: change those, not this file. -->
<script type="application/json" id="rk-config">
${config}
</script>

${Object.entries(parts).map(([id, p]) => `<template data-template="${id}">\n  <div class="poster" data-part="poster" data-mount="lowlight">\n${p.join('\n')}\n  </div>\n</template>`).join('\n')}

<script src="../../kit/review-kit.js"></script>
<script src="scene.js"></script>
<script>
/* scene.js (built from demos/lowlight) calls ReviewKit.mount('lowlight', …). It reads these tokens:
   ${Object.keys(TOKENS).map((k) => `'${k}'`).join(', ')} */
</script>
</body>
</html>
`);
