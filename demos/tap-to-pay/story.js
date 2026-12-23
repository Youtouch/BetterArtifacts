// What happens when, from the tokens alone. The picture, the caption and the sound all read this, so they cannot disagree.
import { clamp, smooth, lerp } from '../lib/util.js';
const REST = 4.35, LAST = 4.94; // when the wallet folds away for the next payment, and when that must be over
const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
/** A spring that starts at 0 and lands on 1, passing it by `o`. */
export const spring = (k, o) => { k = clamp(k); const e = 1 - (1 - k) ** 3; return e + Math.sin(k * Math.PI) * (1 - k) * o * .9; };
export function story(tk, t) {
  const A = n(tk.approve, .7), C = Math.max(.05, n(tk.celebrate, 1)), S = Math.max(.05, n(tk.settle, .3)), o = n(tk.overshoot, .3);
  const back = Math.min(LAST - .2, Math.max(REST, A + C + S + .05)), gone = Math.min(LAST, back + .42), end = Math.min(A + C, back - .1), ready = Math.min(A + C + S, back);
  const tau = t - A, k = clamp((t - A) / (end - A)), leave = smooth(back, gone, t);
  const rise = tk.payoff === 'card' ? [lerp(A, end, .5), lerp(A, end, .82)] : tk.payoff === 'receipt' ? [lerp(A, end, .66), lerp(A, end, .9)] : tk.payoff === 'bloom' ? [lerp(A, end, .9), ready] : [end, ready];
  const hold = clamp(t / A), again = t > back; // `lean` is how far the phone has gone toward the reader; it lets go when the answer comes
  return { A, C, S, end, ready, back, again, tau, k, o, leave, payoff: tk.payoff, live: t >= A && t < back, seconds: clamp(t - A, 0, ready - A), total: ready - A,
    hold: t < A ? hold : 0, lean: t < A ? smooth(0, .92, hold) : 1 - spring((t - A) / .55, .9 + o * .5),
    fill: again ? 0 : 1 - (1 - hold) ** 1.7, done: smooth(A - .02, A + .14, t) * (1 - smooth(back, back + .12, t)),
    sheet: spring((t - rise[0]) / Math.max(.05, rise[1] - rise[0]), o * .35) * (1 - leave), settle: clamp((t - end) / (ready - end)) };
}
/** Beats of each payoff, as a share of the celebration. Sound uses them too. */
export const BEATS = { flip: .16, land: .9, tear: .46, fold: .74, gather: .78 };
