// The four answers to one question. The page's config repeats these (node demos/tap-to-pay/page.mjs writes them there).
export const LOOP = 6;
const today = {
  payoff: 'check', approve: 1.2, celebrate: 0.6, settle: 0.3,
  travel: 1, overshoot: 0.15, tilt: 19, shake: 0.35,
  backdrop: '#f0dfc6', accent: '#12805f', 'card-a': '#ff5a36', 'card-b': '#ffc48a', 'card-c': '#5b2a86', metal: '#c9c2b8', round: 20, ferns: 0.45, rings: 0.25,
  volume: 0.5, pitch: 1, ring: 0.35, paper: 0.5,
};
export const OPTIONS = {
  today,
  a: { ...today, payoff: 'card', celebrate: 1.4, settle: 0.4, overshoot: 0.45, tilt: 23, shake: 0.6, backdrop: '#1f9d7a', metal: '#d8d2c6', round: 24, ferns: 0.6, rings: 0.6, volume: 0.6, ring: 0.55 },
  b: { ...today, payoff: 'receipt', celebrate: 2.1, settle: 0.4, overshoot: 0.3, tilt: 21, shake: 0.5, backdrop: '#ffb938', round: 14, ferns: 0.6, rings: 0.35, volume: 0.6, pitch: 0.9, ring: 0.3, paper: 0.8 },
  c: { ...today, payoff: 'bloom', celebrate: 2.9, settle: 0.4, overshoot: 0.6, tilt: 18, shake: 0.8, backdrop: '#ff8f7d', round: 30, ferns: 0.75, rings: 1, volume: 0.65, pitch: 1.15, ring: 0.8 },
};
