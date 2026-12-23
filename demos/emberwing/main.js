// The page side of Emberwing: the scene on the shared clock, and its sounds.
import { stage } from '../lib/stage.js';
import { make } from './scene.js';
import { sound, BEATS } from './sound.js';
import still_today from './stills/today.webp';
import still_ember from './stills/ember.webp';
import still_frost from './stills/frost.webp';
import still_void from './stills/void.webp';
const stills = { today: still_today, ember: still_ember, frost: still_frost, void: still_void };

const HEAR = { volume: 'blast', depth: 'blast', choir: 'burst', whoosh: 'beat' };
stage('summon', make, (el, ctx, api) => {
  let prev = ctx.time(), old = api.tokens(), live = [], wait = 0; window.ReviewKit.audio(); // the first click or key turns sound on
  const hush = () => { const ac = window.ReviewKit.audio(); for (const e of live) { e.gain.setTargetAtTime(0, ac.currentTime, .05); setTimeout(() => e.disconnect(), 400); } live = []; };
  const play = (what) => { const ac = window.ReviewKit.audio(); if (!ac || ac.state !== 'running') return; const s = sound(ac, api.tokens()); s[what](); live.push(s.end); if (live.length > 7) { const e = live.shift(); setTimeout(() => e.disconnect(), 500); } };
  return {
    frame(t) {
      const on = ctx.sound() && ctx.playing; if (!on) { if (live.length) hush(); prev = t; return; }
      if (t < prev) prev = t < .5 ? 0 : t; // round the loop, or moved by hand
      if (t - prev > .45) { hush(); prev = t; return; }
      for (const [at, what] of BEATS) if (prev < at && t >= at) play(what);
      prev = t;
    },
    update(tk) { const k = Object.keys(HEAR).find((x) => tk[x] !== old[x]); old = tk; if (k && ctx.sound()) { clearTimeout(wait); wait = setTimeout(() => { hush(); play(HEAR[k]); }, 250); } },
    destroy() { clearTimeout(wait); if (live.length) hush(); },
  };
}, { stills });
