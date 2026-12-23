// What happens when, from the tokens alone. The picture, the caption and the sound all read this, so they cannot disagree.
import { clamp, smooth, lerp } from '../lib/util.js';
export const BACK = 5.4, DONE = 5.92; // the wallet folds away and the next payment is ready to start
const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
/** A spring that starts at 0 and lands on 1, passing it by `o`. */
export const spring = (k, o) => { k = clamp(k); const e = 1 - (1 - k) ** 3; return e + Math.sin(k * Math.PI) * (1 - k) * o * .9; };
export function story(tk, t) {
  const A = n(tk.approve, 1.2), C = Math.max(.05, n(tk.celebrate, 1)), S = Math.max(.05, n(tk.settle, .3)), o = n(tk.overshoot, .3);
  const end = Math.min(A + C, BACK - .1), ready = Math.min(A + C + S, BACK);
  const tau = t - A, k = clamp((t - A) / (end - A)), leave = smooth(BACK, DONE, t);
  const rise = tk.payoff === 'card' ? [lerp(A, end, .5), lerp(A, end, .82)] : tk.payoff === 'receipt' ? [lerp(A, end, .66), lerp(A, end, .9)] : tk.payoff === 'bloom' ? [lerp(A, end, .9), ready] : [end, ready];
  return { A, C, S, end, ready, wait: C + S, tau, k, o, leave, payoff: tk.payoff, live: t >= A && t < BACK,
    fill: clamp(t / A), done: smooth(A - .02, A + .14, t) * (t < BACK + .25 ? 1 : 0),
    sheet: spring((t - rise[0]) / Math.max(.05, rise[1] - rise[0]), o * .35) * (1 - leave), settle: clamp((t - end) / (ready - end)) };
}
/** Beats of each payoff, as a share of the celebration. Sound uses them too. */
export const BEATS = { flip: .16, land: .9, tear: .46, fold: .74, gather: .78 };
