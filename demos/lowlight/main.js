// Puts the four posters on the review page: one drawing context, the page's clock, and a sound loop for the one in focus.
import { stage } from '../lib/stage.js';
import { make } from './scene.js';
import { ready } from './type.js';
import { loop } from './sound.js';
stage('lowlight', make, (el, ctx, api) => {
  ready.then(api.redraw); const s = loop(ctx, api);
  return { frame: s.frame, destroy: s.destroy };
}, { maxWidth: 1080 });
window.ReviewKit.audio?.();
