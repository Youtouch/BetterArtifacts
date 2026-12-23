#!/usr/bin/env node
// Writes examples/tap-to-pay/index.html from options.js, so the page and the picture share one set of values.   node demos/tap-to-pay/page.mjs
import { writeFileSync } from 'node:fs';
import { OPTIONS, LOOP } from './options.js';
const n = (label, group, min, max, step, hint, unit) => ({ type: 'number', label, group, min, max, step, ...(unit ? { unit } : {}), hint }), c = (label, group, hint) => ({ type: 'color', label, group, hint });
const tokens = {
  payoff: { type: 'select', label: 'What happens', group: 'Moment', options: [{ value: 'check', label: 'Green check' }, { value: 'card', label: 'Card flies out' }, { value: 'receipt', label: 'Receipt prints' }, { value: 'bloom', label: 'Fern and flower open' }], hint: 'What people see when the payment goes through' },
  approve: n('Time to approved', 'Timing', .4, 1, .1, 'How long they hold the phone at the reader before the bank says yes', 's'),
  celebrate: n('Celebration', 'Timing', .2, 3, .1, 'How long the moment lasts before the wallet comes back', 's'),
  settle: n('Back to the wallet', 'Timing', .1, .6, .05, 'How long the wallet takes to slide back in, ready for the next thing', 's'),
  travel: n('How far it leaves the screen', 'Motion', .4, 1.5, .05, 'How far the card, the leaves and the petals come out of the glass'),
  overshoot: n('Bounce', 'Motion', 0, 1.2, .05, 'How far things pass their resting place before they settle'),
  tilt: n('Phone angle', 'Motion', 0, 34, 1, 'How far the phone is turned away from us', 'deg'),
  rings: n('Ripples in the wall', 'Motion', 0, 1.5, .05, 'How strongly the wall ripples when the payment goes through'),
  backdrop: c('Backdrop', 'Look', 'The color of the studio wall'), accent: c('App color', 'Look', 'The ring, the check, the logo and the fern'),
  'card-a': c('Card, warm side', 'Look', 'The color on the left of the card'), 'card-b': c('Card, glow', 'Look', 'The light patch and the line across the card. It also tints the petals'), 'card-c': c('Card, deep side', 'Look', 'The color on the right of the card'),
  metal: c('Phone metal', 'Look', 'The color of the frame around the phone'), round: n('Roundness', 'Look', 2, 34, 1, 'How round the corners of the card, the buttons and the rows are', 'px'), ferns: n('Fern shadows', 'Look', 0, 1, .05, 'How dark the fern shadows on the wall are'),
  shake: n('Buzz', 'Feedback', 0, 2, .05, 'How hard the phone buzzes when the payment goes through'),
  volume: n('Volume', 'Feedback', 0, 1, .05, 'How loud the sounds are'), pitch: n('Pitch', 'Feedback', .6, 1.6, .05, 'Lower is warmer, higher is lighter'), ring: n('Ring-out', 'Feedback', 0, 1, .05, 'How long the notes keep ringing'), paper: n('Paper and air', 'Feedback', 0, 1, .05, 'How much you hear the paper, the card in the air and the leaves'),
};
const names = {
  today: ['Today', 'A ring turns, then a green check. Quick and clear, and nobody remembers it a minute later.'],
  a: ['Card flight', 'The card leaps out of the glass, turns to show what you paid, and drops back in with a stamp on it. It feels like handing over a real card, and takes twice as long as Today.'],
  b: ['Receipt', 'A paper receipt prints out of the phone, tears off and folds itself into your history. You see every item at once, but you wait for the printer.'],
  c: ['Bloom', 'The amount opens into a flower with ferns around the phone, then gathers into your new balance. Lovely the first time. The tenth time, it is over three seconds between you and the door.'],
};
const cfg = { review: 'tap-to-pay', round: 1, title: 'The second after you pay', question: 'What should people see the moment a payment goes through?', view: 'grid', loop: LOOP,
  moments: [{ t: OPTIONS.today.approve, label: 'Approved' }, { t: 1.5, label: 'The show' }, { t: 4.35, label: 'Next payment' }], theme: { accent: '#ff8f6e', mode: 'dark', stage: '#121417' }, stage: { width: 1920, height: 1080 }, tokens,
  options: Object.entries(OPTIONS).map(([id, tk]) => ({ id, label: names[id][0], template: 'phone', summary: names[id][1], tokens: id === 'today' ? tk : Object.fromEntries(Object.entries(tk).filter(([k, v]) => v !== OPTIONS.today[k])) })) };
const json = JSON.stringify(cfg, null, 1).replace(/\{\s+("(?:type|value|id|t|width|accent)"[^{}[\]]*?)\s+\}/g, (m, a) => `{ ${a.replace(/\n\s+/g, ' ')} }`);
writeFileSync(new URL('../../examples/tap-to-pay/index.html', import.meta.url), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The second after you pay</title>
<meta name="claude:search" content="A review page for an invented payments app, Pocketfern: what people see the moment a payment goes through. Four phones filmed like a product play Today's green check, a card that flies out of the screen, a paper receipt that prints and folds, and a flower with ferns that opens round the phone. A stopwatch beside each counts how long until people can go on with their day. Timing, motion, colors and sounds can be changed.">
<style>
.shot{position:absolute;inset:0;overflow:hidden;background:var(--backdrop)}
.shot [data-part]:not(.time){position:absolute}
.phone{left:905px;top:30px;width:700px;height:1050px}
.card{left:80px;top:180px;width:570px;height:410px}
.amount{left:120px;top:650px;width:400px;height:390px}
.time{position:absolute;left:92px;bottom:84px;width:640px;color:#17211c;font-family:Figtree,"Avenir Next","Segoe UI",system-ui,sans-serif;--run:0;--all:.3;--pop:0;visibility:hidden}
.time.live{visibility:visible}
.time.light{color:#fdf8ec}
.time p{margin:0;font-weight:600;font-size:46px;line-height:1.14;letter-spacing:-.012em;text-wrap:balance}
.time div{font-weight:700;font-size:236px;line-height:.92;letter-spacing:-.055em;margin:14px 0 34px -10px;font-variant-numeric:tabular-nums;white-space:nowrap}
.time div{transform:scale(calc(1 + var(--pop)*.11));transform-origin:0 78%;transition:opacity .15s}
.time.early div{opacity:.4}
.time div b{font-weight:700}
.time div small{font-size:92px;letter-spacing:-.02em;margin-left:22px}
.time i{display:block;position:relative;height:14px;border-radius:7px;background:color-mix(in srgb,currentColor 16%,transparent);overflow:hidden}
.time i::after{content:"";position:absolute;left:0;top:0;bottom:0;border-radius:7px;background:currentColor}
.time i::after{width:calc(var(--all)*var(--run)*100%)}
.tall .phone{left:180px;top:50px;width:730px;bottom:240px;height:auto}
.tall .card{left:70px;top:190px;width:590px;height:400px}
.tall .amount{left:150px;top:640px;width:400px;height:390px}
.tall .time{left:64px;right:64px;bottom:58px;width:auto;display:grid;grid-template-columns:1fr auto;column-gap:38px;align-items:center}
.tall .time div{grid-area:1/2;font-size:176px;margin:0 0 22px}
.tall .time div small{font-size:72px;margin-left:14px}
.tall .time p{grid-area:1/1;font-size:54px;max-width:470px;margin-bottom:20px}
.tall .time i{grid-area:2/1/3/3}
</style>
</head>
<body>

<script type="application/json" id="rk-config">
${json}
</script>

<template data-template="phone">
  <div class="shot" data-part="picture" data-mount="pocketfern">
    <div class="phone" data-part="phone"><div class="card" data-part="card"></div><div class="amount" data-part="amount"></div></div>
    <div class="time" data-part="stopwatch"><p>Back to your day in</p><div><b>0.0</b><small>s</small></div><i></i></div>
  </div>
</template>

<script>
/* scene.js (built from demos/tap-to-pay) calls ReviewKit.mount('pocketfern', ...). It reads these settings:
   ${Object.keys(tokens).map((k) => `'${k}'`).join(' ')} */
// A phone gets an upright picture, as tall as its screen has room for
if (innerWidth < 700) { const s = document.getElementById('rk-config'), c = JSON.parse(s.textContent); c.stage = { width: 1080, height: Math.round(Math.min(1560, Math.max(1350, (innerHeight - 316) / (innerWidth - 14) * 1080)) / 10) * 10 }; s.textContent = JSON.stringify(c); document.documentElement.classList.add('tall'); }
</script>
<script src="../../kit/review-kit.js"></script>
<script src="scene.js"></script>
</body>
</html>
`);
