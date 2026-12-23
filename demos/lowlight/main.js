// Puts the four posters on the review page: one drawing context, the page's clock, and a sound loop for the one in focus.
import { stage } from '../lib/stage.js';
import { make } from './scene.js';
import { ready } from './type.js';
import { loop } from './sound.js';
import still_today from './stills/today.webp';
import still_a from './stills/a.webp';
import still_b from './stills/b.webp';
import still_c from './stills/c.webp';
const stills = { today: still_today, a: still_a, b: still_b, c: still_c };
stage('lowlight', make, (el, ctx, api) => {
  ready.then(api.redraw); const s = loop(ctx, api);
  return { frame: s.frame, destroy: s.destroy };
}, { maxWidth: 1080, minRatio: 1.5, hintTop: '46%', stills });
window.ReviewKit.audio?.();
