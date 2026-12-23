#!/usr/bin/env node
// Writes examples/emberwing/index.html from options.js, so the page and the scene always hold the same values.
import { writeFileSync } from 'node:fs';
import { OPTIONS, LOOP } from './options.js';
const n = (label, group, min, max, step, hint, unit) => ({ type: 'number', label, min, max, step, ...(unit ? { unit } : {}), group, hint });
const c = (label, group, hint) => ({ type: 'color', label, group, hint });
const pick = (label, group, o, hint) => ({ type: 'select', label, options: Object.entries(o).map(([value, label]) => ({ value, label })), group, hint });
const tokens = {
  element: pick('Made of', 'Creature', { fire: 'Fire', ice: 'Ice', void: 'Shadow' }, 'Fire, ice or shadow. Each has its own shape of bird and its own way in'),
  span: n('Size', 'Creature', .5, 1.2, .02, 'How big the bird is. At 1 its wings fill the picture', 'x'),
  feathers: n('Feathers', 'Creature', 20, 100, 5, 'How finely the wings and body are layered', '%'),
  tail: n('Tail length', 'Creature', .3, 1.4, .05, 'How far the long plumes stream behind it', 'x'),
  ragged: n('Raggedness', 'Creature', 0, 1, .05, 'How much the feathers break up toward the tips'),
  core: c('Hottest color', 'Fire', 'The heart, the feather shafts and the brightest sparks'),
  mid: c('Main color', 'Fire', 'Most of the feathers, and the light on the stone'),
  edge: c('Coolest color', 'Fire', 'Wing tips and the shaded parts'),
  embers: n('Sparks', 'Fire', 0, 30000, 500, 'How many sparks peel off the feathers'),
  drift: pick('Sparks go', 'Fire', { rise: 'Up', fall: 'Down, like snow', inward: 'Inward' }, 'Which way the sparks travel'),
  smoke: n('Smoke', 'Fire', 0, 1, .05, 'Smoke behind the bird and mist along the floor'),
  light: n('Light from the bird', 'Arena light', 0, 2, .05, 'How strongly it lights the columns, the floor and the warrior'),
  sky: c('Sky', 'Arena light', 'Color of the storm behind the ruins'),
  shafts: n('Light rays', 'Arena light', 0, 1, .05, 'Rays that fan out behind the bird'),
  shine: n('Wet floor', 'Arena light', 0, 1.5, .05, 'How clearly the floor mirrors the scene'),
  push: n('Move closer', 'Camera and feel', 0, 1.5, .05, 'How far the camera creeps in'),
  height: n('Camera height', 'Camera and feel', .8, 5, .1, 'Lower makes the bird tower over you', 'm'),
  shake: n('Shake', 'Camera and feel', 0, 1.5, .05, 'How hard the camera jolts on the strike, the wing beat and the blast'),
  slowmo: n('Slow motion', 'Camera and feel', .1, 1, .05, 'Speed of the flames and sparks while the wings are open. 1 is normal speed'),
  flash: n('Flash', 'Camera and feel', 0, 1.2, .05, 'Brightness of the flash at the blast'),
  beat: n('Wing beat', 'Camera and feel', .3, 1.5, .05, 'How hard the wings come down, and the wave they send over the floor'),
  volume: n('Volume', 'Sound', 0, 1, .05, 'How loud the summon is'),
  depth: n('Deep boom', 'Sound', 0, 1, .05, 'The low hit you feel in your chest'),
  choir: n('Choir', 'Sound', 0, 1, .05, 'The chord that swells as the bird rises'),
  whoosh: n('Wing sound', 'Sound', 0, 1, .05, 'The rush of air from the wings and the dive'),
};
const TEXT = {
  today: ['Today', 'What we have now: a smaller golden bird and a calm camera. Cheap to run and easy to read, but it could be any spell.'],
  ember: ['Emberwing', 'A giant phoenix that fills the sky with fire. The biggest crowd-pleaser, and the most sparks to pay for.'],
  frost: ['Frostwing', 'It rises out of the snow with blades of ice for feathers and a crown of shards. Eerie and slow, so the hit feels less violent.'],
  void: ['Voidwing', 'A torn black bird unfolds from a hole in the sky and drinks the light. The boldest look, but players see less of the arena.'],
};
const config = { review: 'emberwing', round: 1, title: 'Ultimate summon', question: 'Which summon should our ultimate ability have?', view: 'grid', loop: LOOP,
  moments: [{ t: .35, label: 'Impact' }, { t: 1.8, label: 'Wings open' }, { t: 3.2, label: 'Wing beat' }, { t: 4.8, label: 'Dive' }, { t: 5.4, label: 'Blast' }],
  stage: { width: 1920, height: 1080, backdrop: '#07090f' }, theme: { accent: '#ff8a3c', mode: 'dark', stage: '#07090f' }, tokens,
  options: Object.entries(OPTIONS).map(([id, t]) => ({ id, label: TEXT[id][0], template: 'summon', summary: TEXT[id][1], tokens: t })) };
const json = JSON.stringify(config, (k, v) => v, 1).replace(/\{[^{}[\]]*\}/g, (m) => m.replace(/\s*\n\s*/g, ' '));
writeFileSync(new URL('../../examples/emberwing/index.html', import.meta.url), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Emberwing: which summon should our ultimate have?</title>
<meta name="claude:search" content="A review page for an action game's ultimate ability: a lone warrior drives a blade into a ruined temple floor and a colossal bird rises, opens its wings, beats them once and dives in a blast. Today's version next to three proposals (Emberwing in fire, Frostwing in ice, Voidwing in shadow), live in 3D on one shared clock, with creature, fire, light, camera, feel and sound to adjust.">
<style>
/* The picture is one 3D scene (scene.js). These invisible boxes give its parts names, so a mark says what it is on. */
.summon{position:absolute;inset:0;overflow:hidden;background:#07090f}
.summon i{position:absolute;display:block}
.p-sky{inset:0 0 45% 0}.p-ruins-l{left:0;top:0;width:12%;height:86%}.p-ruins-r{right:0;top:12%;width:12%;height:74%}.p-floor{left:0;right:0;bottom:0;height:20%}
.p-wing-l{left:12%;top:4%;width:33%;height:44%}.p-wing-r{right:12%;top:4%;width:33%;height:44%}.p-body{left:44%;top:26%;width:13%;height:28%}.p-head{left:43%;top:5%;width:15%;height:21%}.p-tail{left:20%;top:54%;width:60%;height:28%}
.p-hero{left:42.5%;bottom:3%;width:15%;height:22%}
.tall .p-ruins-l,.tall .p-ruins-r{width:5%}.tall .p-wing-l{left:2%;top:14%;width:43%;height:36%}.tall .p-wing-r{right:2%;top:14%;width:43%;height:36%}.tall .p-body{left:43%;top:36%;width:16%;height:21%}.tall .p-head{left:40%;top:23%;width:20%;height:13%}.tall .p-tail{left:6%;top:56%;width:88%;height:22%}.tall .p-hero{left:39%;bottom:9%;width:21%;height:18%}
</style>
</head>
<body>

<script type="application/json" id="rk-config">
${json}
</script>

<template data-template="summon">
  <div class="summon" data-part="scene" data-mount="summon">
    <i class="p-sky" data-part="sky"></i><i class="p-floor" data-part="floor"></i><i class="p-ruins-l" data-part="left column"></i><i class="p-ruins-r" data-part="right column"></i>
    <i class="p-tail" data-part="tail"></i><i class="p-wing-l" data-part="left wing"></i><i class="p-wing-r" data-part="right wing"></i><i class="p-body" data-part="body"></i><i class="p-head" data-part="head"></i><i class="p-hero" data-part="warrior"></i>
  </div>
</template>

<script>
/* scene.js (built from demos/emberwing) calls ReviewKit.mount('summon', ...). It reads these settings:
   ${Object.keys(tokens).map((k) => `'${k}'`).join(' ')} */
// On a phone the picture is taller, so the bird is as big as the screen allows
if (innerWidth < 700) { const s = document.getElementById('rk-config'), c = JSON.parse(s.textContent); c.stage = { ...c.stage, width: 1080, height: 1350 }; s.textContent = JSON.stringify(c); document.documentElement.classList.add('tall'); }
</script>
<script src="../../kit/review-kit.js"></script>
<script src="scene.js"></script>
</body>
</html>
`);
console.log('examples/emberwing/index.html');
