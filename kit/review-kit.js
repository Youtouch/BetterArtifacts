/*! BetterArtifacts review kit | Copyright the BetterArtifacts authors | Apache-2.0 (keep this notice and NOTICE)
 *  Official source and signed releases: https://github.com/Youtouch/BetterArtifacts (renamed forks: TRADEMARKS.md)
 *
 * A review page for game dev questions. The agent writes only:
 *   1. <script type="application/json" id="rk-config"> with tokens and options
 *   2. one <template data-template="..."> per option (or media files)
 *   3. optional ReviewKit.mount("name", fn) for live canvas, VFX or audio
 * The kit adds: option tabs, side by side and grid compare, hold Space to flash
 * the baseline, a token tweak panel, layout edits (move, scale, hide, reorder),
 * pins, pen, circle, arrow and cross marks, ratings, a pick, notes with dictation,
 * "my version" duplicates, Claude-made variants, and feedback that goes back to
 * the agent through the artifact database and as a copyable text digest.
 * Works with mouse, keyboard and touch. See skills/game-review-page for the format.
 */
(() => {
'use strict';
const VERSION = '0.27.5';
const FORMAT = '1.3'; // Review Format version this kit writes and reads (spec/)
const mounts = {};
const RK = (window.ReviewKit = {
  version: VERSION,
  mount(name, factory) { mounts[name] = factory; },
  // Seconds into the review loop: the kit's shared clock. Mounts that draw from it stay in step,
  // and follow play, pause, restart, scrubbing, frame steps and slow motion with no extra code.
  time: () => loopTime(),
  playing: () => S.playing,
  // One shared AudioContext for mounts. It starts suspended and resumes on the first click or key.
  audio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
      if (!need.sound && forced('sound') === null) { need.sound = true; if (els.root) applyNeeds(); } // a page that makes sound gets the Sound button
      const wake = () => audioCtx.state === 'suspended' && audioCtx.resume().catch(() => {});
      addEventListener('pointerdown', wake, true);
      addEventListener('keydown', wake, true);
    }
    return audioCtx;
  },
});
let audioCtx = null;
const clock = { base: 0, t0: performance.now(), pausedAt: 0, rate: 1 };
const clockNow = () => clock.base + ((clock.pausedAt || performance.now()) - clock.t0) / 1000 * clock.rate;
function clockSet(t) { clock.base = S.speed < 0 ? t : Math.max(0, t); clock.t0 = clock.pausedAt || performance.now(); }
function clockPause() { if (!clock.pausedAt) clock.pausedAt = performance.now(); }
function clockPlay() { if (clock.pausedAt) { const t = clockNow(); clock.pausedAt = 0; clockSet(t); } }
function clockRate(r) { const t = clockNow(); clock.rate = r; clockSet(t); }
function mediaDuration() {
  for (const m of document.querySelectorAll('.rk-stages video,.rk-stages audio')) if (Number.isFinite(m.duration) && m.duration > 0) return m.duration;
  return 0;
}
// "loop": "auto" takes the longest sequence, map walk or music loop among the options
const autoLen = {};
let autoMoments = [];
const loopLen = () => (cfg && +cfg.loop) || mediaDuration() || (Object.keys(autoLen).length ? r2(Math.max(...Object.values(autoLen)) + 0.5) : 0);
// An option can list its own moments (its dash ends sooner); they show while it is the option in focus.
const moments = (id = S.cur) => (S.opts && opt(id)?.moments) || (Array.isArray(cfg.moments) ? cfg.moments : autoMoments);
function loopTime() {
  const L = loopLen(), r = rtNow();
  if (!L) return clockNow();
  const sc = S.timing ? null : S.sect; // while you try the timing, the section is the stretch to change, and all of it plays
  return r ? r.game(loopAt(r.len, sc && { a: r.play(sc.a), b: r.play(sc.b) })) : loopAt(L, sc);
}
/* Try the timing (SyncSketch users' "Retiming" and "skip/hide frames", FrameSide's holds and cuts): edits on an option
   that cut a stretch, hold a moment, or play a stretch faster or slower. The page keeps showing the game's own time
   everywhere (the bar, moments, marks); only how fast the clock goes through it changes. retimeMap turns the time you
   watch (play) into the game's time and back.
   An edit is { do: 'cut', from, to }, { do: 'hold', at, seconds } or { do: 'speed', from, to, rate }. */
function retimeMap(edits, L) {
  const cut = (t) => edits.some((e) => e.do === 'cut' && t > e.from && t < e.to), holds = edits.filter((e) => e.do === 'hold' && e.at < L && !cut(e.at));
  const ts = [...new Set([0, L, ...holds.map((e) => e.at), ...edits.flatMap((e) => (e.do === 'hold' ? [] : [e.from, e.to]))])].filter((t) => t >= 0 && t <= L).sort((a, b) => a - b), segs = [];
  let p = 0;
  const add = (g, to, rate, len) => { if (len > 1e-6) { segs.push({ p, g, to, rate, len }); p += len; } };
  ts.forEach((a, i) => {
    for (const h of holds) if (h.at === a) add(a, a, 0, h.seconds);
    const b = ts[i + 1];
    if (b == null) return;
    const e = edits.find((x) => x.do !== 'hold' && x.from <= a && x.to >= b);
    if (e?.do !== 'cut') { const rate = e?.rate || 1; add(a, b, rate, (b - a) / rate); }
  });
  if (!segs.length) return null; // everything cut: nothing to play
  const at = (t) => { let s = segs[0]; for (const x of segs) if (x.p <= t + 1e-9) s = x; return s; };
  return {
    len: p, edits,
    game: (t) => { const s = at(t); return s.rate ? Math.min(s.to, s.g + Math.max(0, t - s.p) * s.rate) : s.g; },
    rate: (t) => at(t).rate,
    play: (g) => { for (const s of segs) { if (g < s.g) return s.p; if (g <= s.to && (s.rate || g === s.g)) return s.rate ? (g === s.to && s !== segs[segs.length - 1] ? s.p + s.len : s.p + (g - s.g) / s.rate) : s.p; } return p; },
  };
}
const RT = { key: '', map: null, last: null };
const retimeOf = (id) => (S.retime?.[id]?.length ? S.retime[id] : null);
function rtNow() { // the timing on trial for the option in focus; the clock stays at the same moment when it changes
  const L = cfg ? loopLen() : 0, pres = liveTiming(), e = L ? (pres !== undefined ? pres : S.rtOff ? null : retimeOf(S.cur)) : null, key = e ? L + JSON.stringify(e) : '';
  if (key !== RT.key) { RT.key = key; RT.map = e ? retimeMap(e, L) : null; }
  if (RT.map !== RT.last) {
    const was = RT.last, p = clockNow(), n = was ? was.len : L, q = n ? (S.loop ? wrap(p, n) : clamp(p, 0, n)) : p, g = was ? was.game(q) : q;
    RT.last = RT.map;
    clockSet(RT.map ? RT.map.play(g) : g);
  }
  return RT.map;
}
const playPos = () => { const r = rtNow(), t = clockNow(), n = r ? r.len : loopLen(); return n ? (S.loop ? wrap(t, n) : clamp(t, 0, n)) : t; };
const wrap = (t, n) => ((t % n) + n) % n; // backwards, the clock goes below zero
function loopAt(L, sc) {
  const t = clockNow();
  if (S.speed < 0) { // playing backwards: from the end to the start, again and again while it loops
    if (sc && S.playing && sc.b > sc.a) {
      if (t > sc.b + 0.001) { clockSet(sc.b); return sc.b; }
      return S.loop ? sc.a + wrap(t - sc.a, sc.b - sc.a) : Math.max(t, sc.a);
    }
    return S.loop ? wrap(t, L) : clamp(t, 0, L);
  }
  // a section (S.sect, set with [ and ]) loops just that stretch while playing; paused, the bar still reaches anywhere
  if (sc && S.playing && sc.b > sc.a) {
    if (t < sc.a - 0.001 || t > (S.loop ? Infinity : sc.b + 0.001)) { clockSet(sc.a); return sc.a; }
    return S.loop ? sc.a + ((t - sc.a) % (sc.b - sc.a)) : Math.min(t, sc.b);
  }
  return S.loop ? t % L : Math.min(t, L);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else setTimeout(boot);

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
// The first n units of a text, never ending inside a letter: an emoji, a Thai or Hindi syllable, an e with its accent.
function cutAt(s, n) {
  s = String(s ?? '');
  if (s.length <= n) return s;
  if (typeof Intl === 'object' && Intl.Segmenter) { const i = (cutAt.seg ||= new Intl.Segmenter()).segment(s.slice(0, n + 64)).containing(n)?.index; if (i) return s.slice(0, i); }
  return s.slice(0, n - /^[\udc00-\udfff]/.test(s.slice(n)));
}
const firstLetter = (s) => { const x = [...String(s)]; let i = 1; while (i < x.length && (/^[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/u.test(x[i]) || x[i - 1] === '\u200d')) i++; return x.slice(0, i).join(''); };
// Words drawn on a picture get no dir="auto" from the browser: Arabic and Hebrew sentences are wrapped so their
// numbers, brackets and full stops stay in place. In the page itself, CSS does it (unicode-bidi: plaintext).
const RTL = '[\\u0590-\\u08ff\\ufb1d-\\ufdff\\ufe70-\\ufefc]', RTL_ANY = new RegExp(RTL), RTL_FIRST = new RegExp(`^(?:(?!${RTL})\\P{L})*${RTL}`, 'u');
const bidi = (s, by = s) => (RTL_FIRST.test(by) ? `\u2067${s}\u2069` : RTL_ANY.test(s) ? `\u2066${s}\u2069` : s);
const quoted = (s) => esc(s).replace(/&quot;(.*?)&quot;/g, (m, x) => (RTL_ANY.test(x) ? `&quot;<bdi>${x}</bdi>&quot;` : m)); // the text the agent gets, as it shows on the page
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (n) => Math.round(n * 100) / 100;
const humanize = (k) => k.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const cssEsc = (v) => (window.CSS && CSS.escape ? CSS.escape(String(v)) : String(v).replace(/["\\\]]/g, '\\$&'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const listOf = (x) => (Array.isArray(x) ? x : []);
const oneOf = (table, k) => typeof k === 'string' && k in table; // the tables have no prototype, so "constructor" isn't in them
// letters an SVG or a web address can't carry: control codes, and half of an emoji where a text was cut
const plain = (s) => String(s).replace(/[\p{Surrogate}\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/gu, '');
const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plain(svg));
const tryLS = (f) => { try { return f(); } catch { return null; } };

/*<normalize>*/
// Short token syntax, built-in token sets and safe expressions. tools/check.mjs runs this same code.
//   "accent": "color"                       a color
//   "gap": "px 0..40 =12 @Layout"           px from 0 to 40, default 12, in the Layout group
//   "fade": "ms 0..800/10 =250 :Fade time"  a number in ms (step 10), with a label
//   "mode": "slide|fade|pop =fade"          a choice; "flex-start=Left|center|flex-end=Right" names a value (_ for spaces)
//   "gap": "px 0..40 =12 ?Space between items"   ? starts a hint, the tooltip on the row; it runs to the end
//   "labels": "bool =true", "title": "text =Play"
//   "spark": "particles @Sparks"            expands to spark-rate, spark-speed, ... (see BLOCK_TOKENS)
//   "rate": "0..400 =40 ~Assets/FX/Torch.asset#flame.rate"   ~ says where the value lives in the game, for writing it back
const UNIT_WORDS = { px: 'px', ms: 'ms', s: 's', deg: 'deg', 'deg/s': '°/s', '%': '%', hz: 'Hz', x: '×', db: 'dB', bpm: 'BPM', m: 'm' };
const unitText = (u) => (u === 'deg' ? '°' : u || ''); // how a unit reads beside a value
const TYPE_WORDS = ['color', 'bool', 'text', 'number', 'select', 'image', 'page']; // page: an .html file, kept like a picture
const BLOCK_TOKENS = {
  particles: {
    rate: '0..400 =40 :Per second ?New particles each second while it emits', burst: '0..400 =0 :Burst at start ?Particles all at once when it starts',
    life: 's 0.05..5/0.05 =1.2 :Lifetime ?How long each particle lives',
    speed: 'px 0..1200 =180 ?Starting speed, in pixels per second', spread: 'deg 0..360 =40 ?How wide the cone of directions is',
    angle: 'deg -180..180 =-90 :Direction ?Where the cone points. -90 is straight up', gravity: 'px -1500..1500/10 =200 ?Pull down per second. Below 0 it rises',
    drag: '0..8/0.1 =0.8 ?How fast particles slow down', jitter: 'px 0..300 =12 :Emitter size ?Width of the area particles start from',
    size: 'px 0..200/0.5 =8 :Start size ?Size when a particle is born', 'size-end': 'px 0..200/0.5 =1 :End size ?Size when it dies',
    color: 'color =#ffd166 :Start color ?Color when a particle is born', 'color-end': 'color =#ef476f :End color ?Color it fades to over its life',
    fade: '0..1/0.05 =1 :Fade out ?How much it turns see-through by the end of its life',
    shape: 'dot|square|streak|spark =dot ?What each particle looks like. Streaks stretch along their motion', glow: 'bool =true :Additive glow ?Overlapping particles add up to a brighter glow',
    start: 's 0..10/0.05 =0 :Starts at ?Seconds into the loop before it starts', 'emit-for': 's 0..10/0.05 =0 :Emits for ?Seconds it keeps emitting. 0 never stops',
  },
  motion: {
    duration: 's 0.05..2/0.01 =0.35 ?How long the animation takes', delay: 's 0..2/0.01 =0.1 ?Wait before it starts', stagger: 's 0..0.4/0.01 =0.05 :Stagger ?Extra wait for each next item',
    ease: 'linear|ease-out|ease-in-out|back-out=Overshoot|elastic-out=Elastic|bounce-out=Bounce|snap =ease-out ?How the speed changes along the way', from: 'up|down|left|right|scale|fade =up ?Where items come in from',
    distance: 'px 0..800 =60 ?How far items travel', fade: 'bool =true :Fade in ?Items also fade in as they move',
  },
  sfx: {
    wave: 'square|sine|triangle|saw|noise =square ?The basic tone: sine is soft, square and saw buzz, noise hisses', pitch: 'hz 40..3000/10 =660 ?How high it starts', 'pitch-end': 'hz 40..3000/10 =990 :Pitch at end ?How high it ends; the sound slides between the two',
    attack: 'ms 0..300 =5 ?Time to reach full volume', decay: 'ms 10..2000/10 =160 ?Time to fade out', filter: 'hz 200..12000/100 =8000 :Brightness ?Lower sounds duller',
    volume: '0..1/0.05 =0.5 ?Loudness of this sound', at: 's -1..10/0.01 =-1 :Plays at ?Seconds into the loop. -1 plays it only on click',
  },
  model: {
    mesh: 'text :Model ?Which mesh to show', clip: 'text :Animation ?Which of the model\'s animations plays', 'clip-speed': '0.1..3/0.05 =1 :Animation speed ?1 plays it as it was made, 2 twice as fast', color: 'color =#b98a52 :Color 1 ?Color of the first material', 'color-2': 'color =#6d7480 :Color 2 ?Color of the second material', 'color-3': 'color =#e2b23c :Color 3 ?Color of the third material',
    light: 'deg -180..180 =35 :Light direction ?Where the main light comes from, around the model', height: 'deg -30..90 =40 :Light height ?How high the main light sits', ambient: '0..1/0.05 =0.35 :Fill light ?Light on the shadow side',
    shine: '0..1/0.05 =0.25 ?Strength of the highlights', spin: 'deg/s 0..180 =30 :Turn speed ?How fast the model turns', tilt: 'deg -45..70 =18 :Camera tilt ?How far the camera looks down', zoom: '0.4..2/0.05 =1 ?How close the camera is',
    flat: 'bool =true :Flat shading ?Shade each face in one tone, showing the polygons', wire: 'bool =false :Wireframe ?Draw the edges of every triangle', bg: 'color =#22262e :Background ?Color behind the model',
  },
  lut: {
    lut: 'text =none :Look ?Which color look-up table is laid over the picture', amount: '0..1/0.01 =1 :Strength ?0 leaves the picture as it is, 1 is the whole look',
  },
  sound: {
    sound: 'text :Sound ?Which recording plays', gain: 'db -24..12/0.5 =0 :Volume ?Louder or quieter than the file', rate: '0.25..3/0.01 =1 :Pitch and speed ?Below 1 lower and slower, above 1 higher and faster',
  },
  dialogue: {
    cps: '0..120/1 =40 :Text speed ?Letters typed a second. 0 shows each line whole at once', hold: 's 0..6/0.1 =1.2 :Hold ?How long a finished line or page stays before the next',
    width: 'px 240..1280 =720 :Box width ?Width of the dialogue box', lines: '1..6/1 =3 :Lines ?Lines of text the box holds', size: 'px 10..48 =24 :Text size ?Height of the letters',
    pad: 'px 0..60 =20 :Padding ?Space inside the box, around the text', page: 'bool =true :Next page ?A line too long for the box goes on to a next page; off, it is cut',
    portrait: 'none|left|right =left ?Where the speaker\'s picture goes', name: 'bool =true :Speaker name ?Show who speaks above the line',
    bg: 'color =#141821 :Box color ?Color behind the text', color: 'color =#f4f1ea :Text color ?Color of the words', opacity: '0..1/0.05 =0.92 :Box opacity ?How solid the box is. 0 is see-through', radius: 'px 0..40 =10 :Corners ?How round the box corners are',
  },
  sprite: {
    sheet: 'image :Sprite sheet ?The picture holding every frame, side by side', fps: '1..60/1 =12 :Frame rate ?Frames shown a second',
    order: 'text = :Frame order ?Frame numbers in play order, starting at 0. Repeat a number to hold that frame, like 0 1 1 1 2. Empty plays every frame once',
    scale: '1..12/1 =4 :Size ?Screen pixels for each sprite pixel', onion: '0..1/0.05 =0 :Onion skin ?Shows the frame before, faded, to judge the spacing',
    pixel: 'bool =true :Sharp pixels ?Off smooths the pixels when scaled', flip: 'bool =false :Face left ?Mirror the sprite so it faces left', ground: 'bool =true :Ground line ?Draw a line where the feet should land', bg: 'color =#20242c :Background ?Color behind the sprite',
  },
  shake: {
    amp: 'px 0..60 =12 :Strength ?How far the screen moves at the hit', rot: 'deg 0..10/0.1 =1 :Roll ?How far the screen turns at the hit',
    freq: 'hz 2..60 =22 :Speed ?How fast it shakes', decay: 's 0.05..2/0.01 =0.35 :Length ?How long the shake takes to settle',
    fade: 'linear|squared=Fades_fast|smooth=Holds_then_fades =squared ?How the shake dies down',
    hitstop: 'ms 0..300/5 =0 :Hit stop ?The picture freezes this long at the hit, before the shake', flash: '0..1/0.05 =0 ?A white flash at the hit',
    zoom: '% 0..20/0.5 =0 :Punch zoom ?Zooms in at the hit and eases back as it settles', at: 's 0..10/0.05 =0.5 :Hit at ?Seconds into the loop',
  },
  meter: {
    width: 'px 60..600 =280 :Length ?How long the bar is', height: 'px 4..40 =12 :Thickness ?How tall the bar is', radius: 'px 0..20 =3 :Corners ?How round the bar ends are', segments: '0..20 =0 ?Tick marks that split the bar; 0 for none',
    color: 'color =#4cc38a :Bar color ?Color of the health left', low: '% 0..60 =30 :Low at ?Below this the bar turns the low color', 'low-color': 'color =#e55353 :Low color ?Color of the bar when health is low',
    pulse: 'bool =false ?The bar pulses while low', trail: 's 0..2/0.05 =0 :Trail ?The part just lost stays visible this long before it drains', 'trail-color': 'color =#f2c94c :Trail color ?Color of the part a hit takes, while it drains',
    drain: 's 0..2/0.05 =0.3 ?Seconds the trail takes to catch up', flash: '0..1/0.05 =0 ?A white flash on the bar at each hit', bg: 'color =#1b1f27 :Empty color ?Color of the empty part of the bar', border: 'px 0..4/0.5 =1 :Border ?Width of the line around the bar',
  },
  popup: {
    rate: '0.5..12/0.5 =3 :Hits a second ?How often a number appears', size: 'px 10..64 =20 :Text size ?Height of the numbers', rise: 'px 0..160 =40 ?How far a number floats up',
    life: 's 0.2..2.5/0.05 =0.8 :Stays ?Seconds each number stays', pop: '% 100..250/5 =130 ?How big a number starts, before it shrinks to size',
    spread: 'px 0..120 =12 ?How far apart numbers land, side to side', arc: 'bool =false :Arc ?Numbers fly out to the side and fall, instead of floating up',
    color: 'color =#ffffff :Number color ?Color of normal hits', crit: 'color =#ffd24a :Critical color ?Color of critical hits', 'crit-size': 'x 1..3/0.1 =1.5 :Critical size ?How much bigger a critical hit is (every fifth hit)',
    outline: 'px 0..4/0.5 =2 ?A dark edge around each number',
  },
  camera: {
    zoom: 'x 0.5..3/0.1 =1 ?Higher shows less of the level, bigger', dead: '% 0..60 =10 :Dead zone ?Width of the middle of the screen where the hero moves without the camera following',
    vdead: '% 0..80 =30 :Vertical dead zone ?Height of the middle area for jumps', ahead: '% 0..40 =0 :Look ahead ?How far the camera leads where the hero faces, in screen widths',
    smooth: 's 0..1/0.01 =0.12 :Smoothing ?Time the camera takes to catch up; 0 sticks to the hero', height: '% -40..40 =0 :Framing ?Moves the hero up (minus) or down on screen',
    zone: 'bool =true :Show dead zone ?Draw the box the hero can move in before the camera follows',
  },
  transition: {
    style: 'dip=Dip_to_color|fade=Cross-fade|wipe|iris=Circle|slide=Push =dip :Style ?How one scene gives way to the next',
    out: 's 0..2/0.05 =0.35 :Cover ?Seconds to hide the old scene (for a cross-fade or push, the whole change)',
    hold: 's 0..2/0.05 =0.1 :Hold ?Seconds the screen stays covered while the new scene loads (dip, wipe and circle)',
    in: 's 0..2/0.05 =0.35 :Reveal ?Seconds to show the new scene', ease: 'linear|in=Speeds_up|out=Slows_down|inout=Both =inout :Easing ?How the speed changes through the transition',
    color: 'color =#000000 :Cover color ?Color that covers the screen between scenes', dir: 'right|left|down|up =right :Direction ?Where a wipe or push travels',
    soft: 'px 0..200 =0 :Soft edge ?Blurs the edge of a wipe or circle', at: 's 0..10/0.05 =0.5 :Starts at ?Seconds into the loop',
  },
  label: {
    font: 'sans-serif|serif|monospace|system-ui =sans-serif :Font ?Typeface of the text', size: 'px 8..72 =22 :Text size ?Height of the letters', weight: '300..900/100 =600 :Weight ?How bold the letters are',
    color: 'color =#ffffff :Text color ?Color of the letters', outline: 'px 0..6/0.5 =0 ?A dark edge around each letter', 'outline-color': 'color =#000000 :Outline color ?Color of the edge around each letter',
    shadow: 'px 0..16 =0 ?A soft shadow under the text', plate: '0..1/0.05 =0 :Backing ?A dark band behind the text, from none to solid',
    spacing: 'px -2..8/0.5 =0 :Letter spacing ?Extra space between letters', case: 'none=As_written|uppercase=Capitals =none :Capitals ?Show the text as written or in capitals',
  },
  music: {
    tempo: 'bpm 50..200 =100 :Tempo ?Beats per minute', key: 'C|C#|D|D#|E|F|F#|G|G#|A|A#|B =A ?The note the music is built on', scale: 'minor|major|dorian|phrygian|lydian|pentatonic =minor ?The set of notes the melody uses, which sets the mood',
    chords: 'i-VI-III-VII|i-iv-v-i|i-iv-VI-v|i-i-iv-iv|I-V-vi-IV|I-IV-V-IV|I-vi-IV-V =i-VI-III-VII ?The four chords of the loop, one per bar', seed: '1..64 =7 :Melody ?Picks a different tune with the same settings',
    density: '0..1/0.05 =0.45 :Melody notes ?How busy the melody is', drums: 'off|soft|groove|driving =groove ?Drum pattern', bass: 'bool =true ?Play the bass line', pad: 'bool =true ?Play the held chords', lead: 'bool =true ?Play the melody',
    swing: '% 0..60 =0 ?Delays every second note for a shuffled feel', bright: 'hz 300..8000/100 =2200 :Brightness ?Lower sounds warmer and duller', volume: '0..1/0.05 =0.6 ?Overall loudness',
  },
};
const hum = (k) => k.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
// A choice's value and the words shown for it. Plain lowercase words read as words ("ease-out" → "Ease out");
// codes like C#, i-VI-III-VII or #fff stay as written.
const optVal = (x) => (x && typeof x === 'object' ? x.value : x);
const optLabel = (x) => (x && typeof x === 'object' ? String(x.label ?? x.value) : /^[a-z]{2,}([-_][a-z]{2,})*$/.test(String(x)) ? hum(String(x)) : String(x));
function parseSpec(spec) {
  if (spec && typeof spec === 'object') return { ...spec };
  let src = '';
  let s = String(spec ?? ''), hint = '', label = '';
  s = s.replace(/(^|\s)~(\S+)/, (m, a, path) => { src = path; return a; }).trim();
  const hi = s.startsWith('?') ? 0 : s.indexOf(' ?');
  if (hi >= 0) { hint = s.slice(hi + (s.startsWith('?') ? 1 : 2)).trim(); s = s.slice(0, hi).trim(); }
  const li = s.startsWith(':') ? 0 : s.indexOf(' :');
  if (li >= 0) { label = s.slice(li + (s.startsWith(':') ? 1 : 2)).trim(); s = s.slice(0, li).trim(); }
  const d = {}; let def;
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const lw = w.toLowerCase();
    if (w.startsWith('@')) d.group = w.slice(1).replace(/_/g, ' ');

    else if (w.startsWith('=')) def = w.slice(1);
    else if (/^-?[\d.]+\.\.-?[\d.]+(\/[\d.]+)?$/.test(w)) {
      const [range, step] = w.split('/'); const [a, b] = range.split('..');
      d.min = +a; d.max = +b; if (step) d.step = +step;
    } else if (w.includes('|')) { d.type = 'select'; d.options = w.split('|').map((x) => { const i = x.indexOf('='); return i > 0 ? { value: x.slice(0, i), label: x.slice(i + 1).replace(/_/g, ' ') } : x; }); }
    else if (TYPE_WORDS.includes(lw)) d.type = lw === 'page' ? 'image' : lw;
    else if (lw in UNIT_WORDS) { d.type = lw === 'px' ? 'px' : 'number'; if (lw !== 'px') d.unit = UNIT_WORDS[lw]; }
  }
  if (label) d.label = label.replace(/_/g, ' '); // ':Corner_radius' and ':Corner radius' read the same
  if (src) d.src = src;
  if (hint) d.hint = hint;
  if (!d.type) d.type = d.min != null ? 'number' : /^#/.test(def || '') ? 'color' : /^(true|false)$/.test(def || '') ? 'bool' : 'text';
  if (def !== undefined) d.default = d.type === 'number' || d.type === 'px' ? +def : d.type === 'bool' ? def === 'true' : d.type === 'image' ? def : def.replace(/_/g, ' ');
  if (d.type === 'select' && d.default === undefined) d.default = optVal(d.options[0]);
  if ((d.type === 'number' || d.type === 'px') && d.default === undefined) d.default = d.min ?? 0;
  if ((d.type === 'number' || d.type === 'px') && d.step == null && d.min != null) {
    const span = d.max - d.min; d.step = span <= 2 ? 0.01 : span <= 20 ? 0.1 : 1;
  }
  return d;
}
// Returns { tokens: {name: def}, uses: {prefix: block} }.
function normalizeTokens(raw) {
  const out = {}, uses = {};
  for (const [k, spec] of Object.entries(raw || {})) {
    const first = typeof spec === 'string' ? spec.trim().split(/\s+/)[0] : spec && spec.block;
    if (first && BLOCK_TOKENS[first]) {
      const extra = typeof spec === 'string' ? parseSpec(spec.trim().slice(first.length)) : {};
      const group = (typeof spec === 'object' && spec.group) || extra.group || hum(k), defaults = (typeof spec === 'object' && spec.defaults) || {};
      uses[k] = first;
      for (const [sub, sspec] of Object.entries(BLOCK_TOKENS[first])) {
        const d = parseSpec(sspec);
        d.group = group; d.label = d.label || hum(sub);
        if (extra.src) d.src = `${extra.src}.${sub.replace(/-(\w)/g, (m, c) => c.toUpperCase())}`; // ~Assets/FX/Torch.asset#flame → #flame.sizeEnd
        if (sub in defaults) d.default = defaults[sub];
        out[`${k}-${sub}`] = d;
      }
    } else out[k] = parseSpec(spec);
  }
  return { tokens: out, uses };
}
// Expressions in templates and tables: token names (with their dashes), row fields, numbers, + - * / % ( ) ? : < > = ! & |,
// and min max round floor ceil abs sqrt pow clamp lerp fixed contrast. Anything else is refused.
const EXPR_FNS = { min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, abs: Math.abs, sqrt: Math.sqrt, pow: Math.pow,
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)), lerp: (a, b, t) => a + (b - a) * t, fixed: (v, n) => Number(v).toFixed(n ?? 1),
  // contrast("#fff", "#336") → the WCAG contrast ratio of two colors, 1 to 21 (4.5 is enough for body text, 3 for large text)
  contrast: (a, b) => { const L = (c) => { let h = String(c).trim().replace('#', ''); if (h.length === 3) h = [...h].map((x) => x + x).join(''); if (!/^[\da-f]{6}/i.test(h)) return NaN; const [r, g, bl] = [0, 2, 4].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; }; const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); } };
// Panels: a whole page from config, with no HTML. Each panel is one object; the kit lays them out in a grid.
//   { "image": "{shot}" }  { "video": "{clip}", "rate": "speed" }  { "particles": ["smoke", "flame"], "origin": "0.5,0.9" }
//   { "motion": "enter", "items": ["Play", "Settings"] }  { "curve": "enter" }  { "sfx": ["hover", "confirm"] }
//   { "dialogue": "box", "script": "{scene}", "lang": "{lang}", "scene": "camp.webp" }
//   { "sprite": "slime", "frame": "48x48", "count": 8 }  { "shake": "hit", "image": "{shot}" }
//   { "label": "prompt", "say": "Press E to open", "on": ["Sky=#9fd0ff", "Cave={cave}", "stills/wide.webp"] }
//   { "icons": "{icon}", "sizes": [16, 32, 64], "on": ["Light=#f4f1ea", "Slot={slot}"], "at": "icon-px", "pixel": false }
//   { "table": "weapons" }  { "sequence": "intro" }  { "map": "{layout}", "speed": 6 }  { "music": "score" }  { "model": "chest" }  { "text": "{dmg * rate} damage per second" }  { "swatches": ["accent", "panel"] }  { "html": "<div>...</div>" }
// Any panel can add "title", "part" (its name in feedback), "span" (columns), "rows", "bg", "color", "size", "show" (an expression).
// Pictures built into the page (review.mjs writes them as { "stills/a.webp": "data:…" } in #rk-files), so index.html
// sent on by itself still shows them. The config, the values and the feedback keep the file's own name.
let filesIn = null;
const fileOf = (u) => {
  if (!filesIn) { filesIn = {}; try { filesIn = JSON.parse(document.getElementById('rk-files')?.textContent || '{}') || {}; } catch {} }
  if (!Object.prototype.hasOwnProperty.call(filesIn, u)) return u;
  // a clip inside the page plays from memory: Safari does not play one straight from a data: address
  const f = filesIn[u];
  if (typeof f === 'string' && /^data:(video|audio)\//.test(f)) try { const b = atob(f.slice(f.indexOf(',') + 1)), n = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) n[i] = b.charCodeAt(i); filesIn[u] = URL.createObjectURL(new Blob([n], { type: /^data:([^;,]+)/.exec(f)[1] })); } catch {}
  return filesIn[u];
};
const filesInCss = (css) => String(css).replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, u) => { const f = fileOf(u.trim()); return f === u.trim() ? all : `url("${f}")`; });
const pAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const pList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
function panelsHtml(c) {
  // these take "image" for the picture they work on, so they are looked for first
  const kinds = ['shake', 'lut', 'popup', 'meter', 'transition', 'camera', 'controls', 'icons', 'label', 'image', 'video', 'particles', 'motion', 'curve', 'sfx', 'sound', 'table', 'sequence', 'map', 'music', 'model', 'dialogue', 'sprite', 'page', 'text', 'swatches', 'html'];
  const cols = c.columns || Math.min(3, Math.ceil(Math.sqrt(c.panels.length)));
  const used = new Set();
  const cells = c.panels.map((p, i) => {
    const kind = kinds.find((k) => k in p) || 'html';
    let part = String(p.part || p.title || (kind === 'html' ? 'panel' : `${kind}-${pList(p[kind])[0] ?? i + 1}`)).toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '');
    part ||= String(p.part || p.title).toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || `panel-${i + 1}`; // a title in Japanese or Arabic names its part too
    while (used.has(part)) part += '-' + (i + 1);
    used.add(part);
    const st = [p.span && `grid-column:span ${p.span}`, p.rows && `grid-row:span ${p.rows}`, p.bg && `background:${p.bg}`, p.color && `color:${p.color}`, p.size && `font-size:${p.size}px`].filter(Boolean).join(';');
    let body = '';
    if (kind === 'image') body = `<img class="rk-p-img" data-src="${pAttr(p.image)}" alt="" style="object-fit:${p.fit === 'cover' ? 'cover' : 'contain'}">`;
    else if (kind === 'video') body = `<video class="rk-p-img" data-src="${pAttr(p.video)}"${p.rate ? ` data-rk-rate="${pAttr(p.rate)}"` : ''} ${p.sound ? ' data-rk-sound' : ''} muted playsinline loop autoplay></video>`;
    else if (kind === 'page') body = `<div class="rk-p-fill" data-block="page" data-page="${pAttr(p.page)}" data-width="${Math.max(200, Math.min(4000, +p.width || 1280))}"></div>`;
    else if (kind === 'particles') body = pList(p.particles).map((u) => `<div class="rk-p-fill" data-block="particles" data-use="${pAttr(u)}" data-origin="${pAttr(p.origin || '0.5,0.5')}"></div>`).join('');
    else if (kind === 'motion') body = `<div class="rk-p-list" data-block="motion" data-use="${pAttr(p.motion)}">${pList(p.items || ['One', 'Two', 'Three']).map((t) => `<div class="rk-p-item" data-motion>${pAttr(t)}</div>`).join('')}</div>`;
    else if (kind === 'curve') body = `<div class="rk-p-fill" data-block="curve" data-use="${pAttr(p.curve)}"></div>`;
    else if (kind === 'sfx') body = `<div class="rk-p-row">${pList(p.sfx).map((u) => `<div data-block="sfx" data-use="${pAttr(u)}"></div>`).join('')}</div>`;
    else if (kind === 'table') body = `<div data-block="table" data-table="${pAttr(p.table)}"></div>`;
    else if (kind === 'sequence') body = `<div class="rk-p-fill" data-block="sequence" data-seq="${pAttr(p.sequence)}"></div>`;
    else if (kind === 'map') body = `<div class="rk-p-fill" data-block="map" data-map="${pAttr(p.map)}"${p.near != null ? ` data-near="${pAttr(p.near)}"` : ''}${p.speed != null ? ` data-speed="${pAttr(p.speed)}"` : ''}${p.route === false ? ' data-route="false"' : ''}></div>`;
    else if (kind === 'music') body = `<div class="rk-p-fill" data-block="music" data-use="${pAttr(p.music)}"></div>`;
    else if (kind === 'lut') body = `<div class="rk-p-fill" data-block="lut" data-use="${pAttr(p.lut)}" data-image="${pAttr(p.image || '')}"></div>`;
    else if (kind === 'sound') body = `<div class="rk-p-fill" data-block="sound" data-use="${pAttr(p.sound)}"></div>`;
    else if (kind === 'model') body = `<div class="rk-p-fill" data-block="model" data-use="${pAttr(p.model)}"></div>`;
    else if (kind === 'dialogue') body = `<div class="rk-p-fill" data-block="dialogue" data-use="${pAttr(p.dialogue)}" data-script="${pAttr(p.script || p.dialogue)}"${p.lang ? ` data-lang="${pAttr(p.lang)}"` : ''}${p.scene ? ` data-scene="${pAttr(p.scene)}"` : ''}></div>`;
    else if (kind === 'sprite') body = `<div class="rk-p-fill" data-block="sprite" data-use="${pAttr(p.sprite)}" data-frame="${pAttr(p.frame || '32x32')}"${p.count != null ? ` data-count="${pAttr(p.count)}"` : ''}></div>`;
    else if (kind === 'controls') body = `<div class="rk-p-fill" data-block="controls" data-acts="${pAttr(pList(p.controls).join(' '))}"${p.pad ? ` data-pad="${pAttr(p.pad)}"` : ''}${p.together ? ` data-together="${pAttr(pList(p.together).join(' '))}"` : ''}></div>`;
    else if (kind === 'camera') body = `<div class="rk-p-fill" data-block="camera" data-use="${pAttr(p.camera)}"></div>`;
    else if (kind === 'meter') body = `<div class="rk-p-fill" data-block="meter" data-use="${pAttr(p.meter)}"${p.image ? ` data-image="${pAttr(p.image)}"` : ''}></div>`;
    else if (kind === 'popup') body = `<div class="rk-p-fill" data-block="popup" data-use="${pAttr(p.popup)}"${p.image ? ` data-image="${pAttr(p.image)}"` : ''}></div>`;
    else if (kind === 'transition') body = `<div class="rk-p-fill" data-block="transition" data-use="${pAttr(p.transition)}"${p.from ? ` data-from="${pAttr(p.from)}"` : ''}${p.to ? ` data-to="${pAttr(p.to)}"` : ''}></div>`;
    else if (kind === 'shake') body = `<div class="rk-p-fill" data-block="shake" data-use="${pAttr(p.shake)}"${p.image ? ` data-image="${pAttr(p.image)}"` : ''}></div>`;
    else if (kind === 'icons') {
      // one picture at every size it is used, on every background it sits on ("Name=color" or a color, tokens allowed);
      // "at" names the size used in the game (a token or expression), whose column is marked
      const sizes = (Array.isArray(p.sizes) ? p.sizes : String(p.sizes ?? '16 24 32 48 64').split(/[\s,]+/)).map((x) => Math.max(4, Math.min(256, Math.round(+x) || 32))), on = pList(p.on || ['#f4f1ea', '#11141a']);
      const head = (z) => (p.at ? `<b data-text="{(${pAttr(p.at)}) == ${z} ? '▸ ${z} px' : '${z} px'}">${z} px</b>` : `<b>${z} px</b>`);
      const ring = (z) => (p.at ? `;box-shadow:{(${pAttr(p.at)}) == ${z} ? 'inset 0 0 0 2px #e8b64c' : 'none'}` : '');
      body = `<div class="rk-ico"${p.pixel ? ' data-pixel' : ''} style="grid-template-columns:auto repeat(${sizes.length},auto)"><i></i>${sizes.map(head).join('')}${on.map((b) => {
        const i = String(b).indexOf('='), name = i > 0 ? String(b).slice(0, i) : '', col = i > 0 ? String(b).slice(i + 1) : String(b);
        return `<span${name ? '' : ` data-text="${pAttr(col)}"`}>${pAttr(name || col)}</span>${sizes.map((z) => `<div class="rk-ico-cell" data-style="background:${pAttr(col)}${ring(z)}"><img data-src="${pAttr(p.icons)}" alt="" width="${z}" height="${z}"></div>`).join('')}`;
      }).join('')}</div>`;
    }
    else if (kind === 'label') {
      // a line of game text in a label set's look, on every background it sits on: a color ("Name=#123" or a token),
      // with its contrast ratio, or a picture
      const u = String(p.label), v = (k) => `${u}-${k}`, on = pList(p.on || ['#f4f1ea', '#11141a']);
      const look = `font-family:{${v('font')}};font-size:{${v('size')}}px;font-weight:{${v('weight')}};color:{${v('color')}};-webkit-text-stroke:{${v('outline')} * 2}px {${v('outline-color')}};text-shadow:0 {${v('shadow')} / 3}px {${v('shadow')}}px #000d;letter-spacing:{${v('spacing')}}px;text-transform:{${v('case')}};background:rgb(0 0 0 / {${v('plate')} * 0.8})`;
      body = `<div class="rk-lbl">${on.map((b) => {
        const i = String(b).indexOf('='), name = i > 0 ? String(b).slice(0, i) : '', bg = i > 0 ? String(b).slice(i + 1) : String(b), solid = /^(#|\{|rgb|hsl)/.test(bg.trim());
        // the edge the eye reads: text on the background, or the outline on it, or the text on its backing band
        const B = /^\{[^{}]+\}$/.test(bg.trim()) ? bg.trim().slice(1, -1) : `'${bg.trim().replace(/'/g, '')}'`;
        const c = `max(contrast(${v('color')}, ${B}), ${v('outline')} >= 1 ? contrast(${v('outline-color')}, ${B}) : 1, ${v('plate')} >= 0.5 ? contrast(${v('color')}, '#202020') : 1)`;
        const badge = solid && !/^(rgb|hsl)/.test(bg.trim()) ? `<b data-text="{${c} >= 4.5 ? '✓' : ${c} >= 3 ? '~' : '✗'} {fixed(${c}, 1)}:1" title="Contrast where the letters meet what is behind them (the text, its outline or its backing band, whichever is best): 4.5:1 reads for any text, 3:1 for large text"></b>` : '';
        const fill = `background:${solid ? pAttr(bg) : `center/cover url(${pAttr(bg.includes('{') ? bg : fileOf(bg.trim()))})`}`;
        return `<div class="rk-lbl-row" ${bg.includes('{') ? 'data-style' : 'style'}="${fill}">${name ? `<small>${pAttr(name)}</small>` : ''}<span data-style="${pAttr(look)}">${pAttr(p.say ?? 'Press E to open')}</span>${badge}</div>`;
      }).join('')}</div>`;
    }
    else if (kind === 'text') body = `<p class="rk-p-text" data-text="${pAttr(p.text)}"></p>`;
    else if (kind === 'swatches') body = `<div class="rk-p-row">${pList(p.swatches).map((k) => `<div class="rk-p-sw" data-part="${pAttr(k)}"><i style="background:var(--${pAttr(k)})"></i><b>${pAttr(c.tokens?.[k]?.label || hum(k))}</b></div>`).join('')}</div>`;
    else body = String(p.html || '');
    return `<section class="rk-p rk-p-${kind}" data-part="${part}"${st ? ` style="${pAttr(st)}"` : ''}${p.show ? ` data-show="${pAttr(p.show)}"` : ''}>${p.title ? `<h3>${pAttr(p.title)}</h3>` : ''}<div class="rk-p-body">${body}</div></section>`;
  });
  return `<div class="rk-panels${c.print && c.panels.length === 1 ? ' rk-prpage' : ''}" data-part="page" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${cells.join('')}</div>`;
}
/* A set: many pictures in one review (review.json "set"), gone through one by one. Each item is one picture, or one per
   option (before and after a change, or a page in several versions). Read the same way by the page and by check.mjs. */
const SET_ASKS = ['choose', 'changes', 'pages'];
function setOf(c) {
  const s = Array.isArray(c.set) ? { items: c.set } : c.set && typeof c.set === 'object' ? c.set : {}, used = new Set();
  const items = (Array.isArray(s.items) ? s.items : []).map((x) => {
    const it = typeof x === 'string' ? { image: x } : { ...x }, images = { ...(it.images || {}) };
    if (it.before) images.today = it.before;
    if (it.after) images.a = it.after;
    const main = it.image || images.a || Object.values(images)[0] || '', file = String(it.file || (/^data:/.test(main) ? '' : main).split(/[\\/]/).pop() || it.id || 'picture');
    let id = String(it.id || file.replace(/\.\w+$/, '')).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'picture';
    for (let n = 2, base = id; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { id, file, label: String(it.label || file.replace(/\.\w+$/, '')), group: it.group ? String(it.group) : '', note: it.note ? String(it.note) : '', image: it.image || '', images, size: it.size, sizes: it.sizes || {}, ...(Array.isArray(it.changed?.places) ? { changed: { ...it.changed, share: +it.changed.share || 0, moved: it.changed.moved ? { from: +it.changed.moved.from, by: +it.changed.moved.by } : null } } : {}), ...(it.print ? { print: it.print } : {}) };
  });
  const paired = items.some((x) => x.images.today || x.images.a);
  const options = Array.isArray(c.options) && c.options.length ? c.options
    : paired ? [{ id: 'today', label: 'Before', summary: 'As it was.' }, { id: 'a', label: 'After', summary: 'As it is now.' }] : [{ id: 'set', label: String(s.label || 'The pictures') }];
  const ask = SET_ASKS.includes(s.ask) ? s.ask : options.length < 2 ? 'choose' : paired && !(c.options || []).length ? 'changes' : 'pages';
  return { set: { items, ask, limit: Number.isInteger(s.limit) && s.limit > 0 ? s.limit : 0, same: Number.isInteger(s.same) && s.same > 0 ? s.same : 0 }, options };
}
/* A printed piece (review.json "print"): its size once cut, and what a picture of it is at that size. The page and check.mjs
   read it the same way. A picture normally holds the bleed too; one in the shape of the cut page has none. */
const PRINT_UNITS = { mm: 25.4, in: 1 }; // how many to an inch
function printOf(c, it) {
  const p = { ...(c.print || {}), ...(it?.print || {}) }, n = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0), width = n(p.width), height = n(p.height);
  if (!width || !height) return null;
  const unit = PRINT_UNITS[p.unit] ? p.unit : 'mm', fold = (Array.isArray(p.fold) ? p.fold : p.fold != null ? [p.fold] : []).map((f) => (f && typeof f === 'object' ? { y: n(f.y) } : { x: n(f) })).filter((f) => (f.x ? f.x < width : f.y && f.y < height));
  // 300 dpi is what printers ask for; a poster from A2 up is looked at from further away, and they take 150 there
  return { width, height, unit, bleed: n(p.bleed), safe: n(p.safe), fold, dpi: n(p.dpi) || (Math.max(width, height) / PRINT_UNITS[unit] >= 23 ? 150 : 300) };
}
function printFit(p, px) { // px: the picture's own pixels
  const full = [p.width + 2 * p.bleed, p.height + 2 * p.bleed], cut = [p.width, p.height], off = (a) => Math.abs(px[0] / px[1] / (a[0] / a[1]) - 1);
  const noBleed = !!p.bleed && off(cut) < off(full) - 1e-4, size = noBleed ? cut : full;
  return { size, bleed: noBleed ? 0 : p.bleed, noBleed, fits: off(size) < 0.015, dpi: Math.round(Math.min(px[0] / size[0], px[1] / size[1]) * PRINT_UNITS[p.unit]) };
}
const printSize = (p) => `${p.width} × ${p.height} ${p.unit}`;
/* Checks to go through before the decision (review.json "checklist"). Read the same way by the page and by check.mjs. */
function checklistOf(c) {
  const l = c.checklist, s = Array.isArray(l) ? { items: l } : l && typeof l === 'object' ? l : {}, used = new Set(), str = (v) => (v == null ? '' : String(v).trim());
  return (Array.isArray(s.items) ? s.items : []).map((x) => (typeof x === 'string' ? { text: x } : x || {})).filter((x) => str(x.text)).map((x) => {
    let id = str(x.id) || str(x.text).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !/^(the|a|an|is|are|has|have|in|on|of|to|and|it|with)$/.test(w)).slice(0, 4).join('-').slice(0, 40) || 'check';
    for (let n = 2, base = id; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return { id, text: str(x.text), help: str(x.help), group: str(x.group), for: (Array.isArray(x.for) ? x.for : [x.for]).map(str).filter(Boolean), required: !!(x.required ?? s.required),
      option: str(x.option), screen: str(x.screen), part: str(x.part), ...(Number.isFinite(x.t) ? { t: x.t } : {}), ...(x.was && typeof x.was === 'object' ? { was: x.was } : {}) };
  });
}
const exprCache = new Map();
function compileExpr(src, names) {
  const key = src + '\u0000' + names.join(',');
  if (exprCache.has(key)) return exprCache.get(key);
  // token names become $v["name"], outside quoted text only ("{details ? ', with details' : ''}")
  const parts = String(src).split(/("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/);
  // longest names first so "fire-rate" wins over "fire"
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(?<![\\w$-])${n.replace(/[-]/g, '\\-')}(?![\\w$-])`, 'g');
    for (let i = 0; i < parts.length; i += 2) parts[i] = parts[i].replace(re, `$v[${JSON.stringify(n)}]`);
  }
  const js = parts.join('');
  const bare = parts.filter((_, i) => i % 2 === 0).join(' ').replace(/\$v\["[^"]*"\]/g, '');
  const idents = bare.match(/[A-Za-z_][\w]*/g) || [];
  let fn;
  if (/[;{}\[\]`\\]|=>|\bnew\b|(^|[^=!<>])=($|[^=])/.test(bare) || idents.some((w) => !(w in EXPR_FNS) && w !== 'true' && w !== 'false')) fn = () => NaN;
  else try { fn = new Function('$v', '$f', `with ($f) { return (${js}); }`).bind(null); } catch { fn = () => NaN; }
  const run = (env) => { try { return fn(env, EXPR_FNS); } catch { return NaN; } };
  exprCache.set(key, run);
  return run;
}
const evalExpr = (src, env) => compileExpr(src, Object.keys(env))(env);
// "HP {hp} of {max-hp}" → text with each {expression} filled in
const fillText = (tpl, env, fmt = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)) : String(v))) =>
  String(tpl).replace(/\{([^{}]+)\}/g, (_, e) => fmt(evalExpr(e, env)));
// Sequences (cutscenes, combos, tutorials): beats with durations that can follow tokens.
// "data": { "intro": { "fade": "xfade", "beats": [ { "label": "Wide: the valley", "dur": "wide", "say": "We made it.", "bg": "#223", "image": "{board}" } ] } }
// dur is seconds: a number, a token name or an expression. label, say, bg and image can hold {expressions}.
const seqNum = (v, env) => (typeof v === 'number' ? v : evalExpr(String(v ?? 0), env));
function seqBeats(spec, env) {
  let at = 0;
  const wps = +spec?.wps || 3; // words a player can read per second
  const beats = (spec?.beats || []).map((b, i) => {
    const dur = Math.max(0, +seqNum(b.dur ?? 1, env) || 0);
    const say = b.say != null ? fillText(b.say, env) : '';
    const words = say.trim() ? say.trim().split(/\s+/).length : 0;
    const beat = { i, start: at, dur, label: fillText(b.label ?? `Beat ${i + 1}`, env), say, bg: b.bg != null ? fillText(b.bg, env) : '',
      image: b.image != null ? fillText(b.image, env) : '', words, fast: words > 0 && dur > 0 && words / dur > wps };
    at += dur;
    return beat;
  }).filter((b) => b.dur > 0); // a beat at 0 s is cut from this option
  const fade = Math.max(0, +seqNum(spec?.fade ?? 0, env) || 0);
  return { beats, total: at, fade, wps };
}
// Dialogue (writing and localization): lines with a speaker and their words in each language, typed into a text box.
//   "data": { "camp": { "speakers": { "mira": { "name": "Mira", "color": "#e8b64c", "image": "mira.webp" } },
//     "lines": [ { "who": "mira", "say": { "en": "Wake up.", "fr": "Réveille-toi." } } ] } }
// "say" is one string (one language) or one per language, and can hold {expressions}. "read" is how many letters a
// player reads a second (17, the usual subtitle pace; a Chinese, Japanese or Korean character counts as three): a
// line that moves on by itself before that is flagged.
const DLG_WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/;
// About how wide a run of text is, in px, for a check without a browser; the page measures the real thing.
function dlgWidth(text, size) {
  let w = 0;
  for (const ch of String(text)) w += size * (DLG_WIDE.test(ch) ? 1 : /[ilj.,;:'!|ftrI\s]/.test(ch) ? 0.3 : /[A-Z@%MWmw]/.test(ch) ? 0.68 : 0.52);
  return w;
}
// How many lines a text takes in a box this wide: wrapped at spaces, or between any two characters in CJK.
function dlgCount(text, width, size) {
  if (!String(text).trim()) return 0;
  let lines = 0;
  for (const para of String(text).split('\n')) {
    lines++;
    let x = 0;
    for (const w of DLG_WIDE.test(para) ? [...para] : para.split(/(?<=\s)/)) {
      if (x > 0 && x + dlgWidth(w.trimEnd(), size) > width) { lines++; x = 0; }
      x += dlgWidth(w, size);
    }
  }
  return lines;
}
// box: { lang, cps, hold, lines, page, textWidth, size }. count(text) says how many lines a text takes (the page
// measures; the check estimates). Returns every line with its time on the clock, and where it does not fit the box.
function dlgScript(spec, env, box, count) {
  const raw = Array.isArray(spec?.lines) ? spec.lines : [];
  const langs = Array.isArray(spec?.langs) ? spec.langs.map(String) : [...new Set(raw.flatMap((l) => (l?.say && typeof l.say === 'object' ? Object.keys(l.say) : [])))];
  const lang = langs.includes(box.lang) ? box.lang : langs[0] || '';
  const read = +spec?.read || 17, cps = Math.max(0, +box.cps || 0), hold = Math.max(0, +box.hold || 0), fit = Math.max(1, Math.round(+box.lines || 1));
  count = count || ((s) => dlgCount(s, box.textWidth, box.size));
  let at = 0;
  const lines = raw.map((l, i) => {
    const texts = {};
    if (l?.say && typeof l.say === 'object') for (const [k, v] of Object.entries(l.say)) texts[k] = fillText(v, env);
    else texts[lang] = fillText(l?.say ?? '', env);
    const text = texts[lang] ?? '', who = String(l?.who ?? ''), sp = spec?.speakers?.[who] || {};
    const need = count(text), pages = box.page ? Math.max(1, Math.ceil(need / fit)) : 1;
    const chars = [...text].length, dur = (cps > 0 ? chars / cps : 0) + hold * pages;
    const over = Object.keys(texts).filter((k) => count(texts[k]) > fit);
    const line = { i, who, name: fillText(sp.name ?? who, env), color: sp.color != null ? fillText(sp.color, env) : '', image: sp.image != null ? fillText(sp.image, env) : '',
      text, texts, missing: lang && !(lang in texts), start: at, dur, chars, need, pages, cut: !box.page && need > fit, over, fast: chars > 0 && dur < [...text].reduce((n, ch) => n + (DLG_WIDE.test(ch) ? 3 : 1), 0) / read };
    at += dur;
    return line;
  });
  return { lines, total: at, lang, langs, read, fit };
}
// Screen shake: where the picture is t seconds into the loop, from a shake set's values. Smooth and the same on
// every play, so options line up on the shared clock. Returns {x, y, rot (deg), zoom (scale), flash (0..1),
// frozen (in hit stop), settle (s after the hit), e (strength left, 0..1)}.
function shakeAt(v, t) {
  const at = +v.at || 0, hs = (+v.hitstop || 0) / 1000, dec = Math.max(0.01, +v.decay || 0.35), dt = t - at;
  const out = { x: 0, y: 0, rot: 0, zoom: 1, flash: 0, frozen: false, settle: hs + dec, e: 0 };
  if (dt < 0) return out;
  out.flash = (+v.flash || 0) * Math.max(0, 1 - dt / 0.15);
  if (dt < hs) { out.frozen = true; out.zoom = 1 + (+v.zoom || 0) / 100; return out; }
  const k = Math.max(0, 1 - (dt - hs) / dec), e = v.fade === 'linear' ? k : v.fade === 'smooth' ? k * k * (3 - 2 * k) : k * k;
  const u = (dt - hs) * (+v.freq || 20), n = (s) => 0.62 * Math.sin(6.2832 * u + s) + 0.38 * Math.sin(6.2832 * u * 2.31 + s * 2.7);
  return { ...out, e, x: (+v.amp || 0) * e * n(0.3), y: (+v.amp || 0) * e * n(1.9), rot: (+v.rot || 0) * e * n(4.1), zoom: 1 + ((+v.zoom || 0) / 100) * k };
}
// Scene transitions: how far a transition from one scene to the next is at t seconds into the loop. Returns
// {cover (0..1, how much of the screen the cover hides), mix (0..1, the cross-fade or push), to (the new scene shows),
// len (s from start to end), dark (s the screen is at least 95% hidden)}.
function transAt(v, t) {
  const ease = (p) => (p = Math.min(1, Math.max(0, p)), v.ease === 'linear' ? p : v.ease === 'in' ? p * p : v.ease === 'out' ? 1 - (1 - p) * (1 - p) : p * p * (3 - 2 * p));
  const o = Math.max(0.01, +v.out || 0), h = Math.max(0, +v.hold || 0), i = Math.max(0.01, +v.in || 0), dt = t - (+v.at || 0);
  if (v.style === 'fade' || v.style === 'slide') {
    const len = o + i, m = ease(dt / len);
    return { cover: 0, mix: m, to: dt >= len / 2, len, dark: 0, phase: dt < 0 ? 0 : dt < len ? 1 : 3 };
  }
  const len = o + h + i, cover = dt < 0 ? 0 : dt < o ? ease(dt / o) : dt < o + h ? 1 : dt < len ? 1 - ease((dt - o - h) / i) : 0;
  const inv = (q) => { let lo = 0, hi = 1; for (let n = 0; n < 30; n++) { const m = (lo + hi) / 2; if (ease(m) < q) lo = m; else hi = m; } return lo; };
  const dark = h + o * (1 - inv(0.95)) + i * inv(0.05);
  return { cover, mix: 0, to: dt >= o + h / 2, len, dark, phase: dt < 0 ? 0 : dt < o ? 1 : dt < o + h ? 2 : dt < len ? 3 : 4 };
}
// Camera follow: a side-scrolling camera chasing a hero along a set run (right, two jumps, a stop, a turn back),
// stepped at 60 Hz from the start of the loop so every play is the same. Level units: 3000 wide, ground at 800.
const CAM_PATH = [[0, 200, 800], [1, 600, 800], [1.6, 840, 800, 190], [2.4, 1160, 800], [3, 1420, 650, 170], [3.6, 1660, 650], [4.4, 1660, 650], [5.4, 1400, 650], [6, 1240, 800, 90]];
const CAM_LEVEL = { w: 3000, h: 1000, ground: 800, plats: [[1340, 650, 560], [2050, 560, 320], [2500, 700, 260]] };
function camHero(t) {
  const P = CAM_PATH, last = P[P.length - 1];
  if (t >= last[0]) return { x: last[1], y: last[2], face: -1 };
  let i = 0;
  while (i < P.length - 2 && t >= P[i + 1][0]) i++;
  const [t0, x0, y0] = P[i], [t1, x1, y1, jh = 0] = P[i + 1], u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  let face = Math.sign(x1 - x0);
  for (let k = i; !face && k > 0; k--) face = Math.sign(P[k][1] - P[k - 1][1]);
  return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u - 4 * jh * u * (1 - u), face: face || 1 };
}
// The camera at t: {x, y (view centre), vw, vh (view size), hx, hy (hero), face, off (hero's farthest from the middle so
// far, in % of half the screen), drift (s the camera kept moving after the hero stopped at 3.6 s)}.
function camAt(v, t, aspect = 9 / 16) {
  const vw = 1200 / Math.max(0.1, +v.zoom || 1), vh = vw * aspect, dz = (+v.dead || 0) / 100 * vw / 2, dzy = (+v.vdead || 0) / 100 * vh / 2;
  const sm = Math.max(0, +v.smooth || 0), dt = 1 / 60, lead = (+v.ahead || 0) / 100 * vw, fy = (+v.height || 0) / 100 * vh;
  const clamp = (c, half, max) => Math.max(half, Math.min(max - half, c));
  let h = camHero(0), x = clamp(h.x, vw / 2, CAM_LEVEL.w), y = clamp(h.y - fy, vh / 2, CAM_LEVEL.h), off = 0, drift = 0, lx = x;
  for (let s = dt; s <= t + 1e-9; s += dt) {
    h = camHero(s);
    const want = h.x + h.face * lead, ty = h.y - fy;
    let tx = x, tY = y;
    if (want - x > dz) tx = want - dz; else if (x - want > dz) tx = want + dz;
    if (ty - y > dzy) tY = ty - dzy; else if (y - ty > dzy) tY = ty + dzy;
    const k = sm ? 1 - Math.exp(-dt / sm) : 1;
    x = clamp(x + (tx - x) * k, vw / 2, CAM_LEVEL.w); y = clamp(y + (tY - y) * k, vh / 2, CAM_LEVEL.h);
    // at the level's edge the camera cannot centre, so only count the hero's distance where it is free to
    if (x > vw / 2 + 1 && x < CAM_LEVEL.w - vw / 2 - 1) off = Math.max(off, Math.abs(h.x - x) / (vw / 2) * 100);
    if (s > 3.6 && s < 4.4 && Math.abs(x - lx) / dt > vw * 0.005) drift = s - 3.6;
    lx = x;
  }
  return { x, y, vw, vh, hx: h.x, hy: h.y, face: h.face, off, drift };
}
// Gamepad controls: which buttons clash and which actions pressed together need the same thumb. Buttons are named
// as on an Xbox pad (A B X Y LB RB LT RT LS RS Up Down Left Right Start Select); "none" leaves an action unbound.
const PAD_THUMB = { A: 'right', B: 'right', X: 'right', Y: 'right', RS: 'right', Up: 'left', Down: 'left', Left: 'left', Right: 'left', LS: 'left' };
function padInfo(binds, together = []) {
  const on = {};
  for (const [a, b] of Object.entries(binds)) if (b && b !== 'none') (on[b] = on[b] || []).push(a);
  const clash = Object.entries(on).filter(([, a]) => a.length > 1);
  const thumb = together.filter(([a, b]) => binds[a] && binds[b] && binds[a] !== binds[b] && PAD_THUMB[binds[a]] && PAD_THUMB[binds[a]] === PAD_THUMB[binds[b]]);
  return { on, clash, thumb };
}
// Health bar: a set run of hits and a heal ([seconds, change in %]); the bar, its trail and the flash at t.
const METER_RUN = [[0.5, -30], [1.3, -20], [2.0, -28], [3.1, 45]];
function meterAt(v, t) {
  let hp = 100, flash = 0, trail = 0;
  const tr = Math.max(0, +v.trail || 0), dr = Math.max(0.01, v.drain == null || v.drain === '' ? 0.3 : +v.drain || 0);
  for (const [te, d] of METER_RUN) {
    if (t < te) break;
    const before = hp, after = Math.max(0, Math.min(100, hp + d));
    if (d > 0) hp = before + (after - before) * Math.min(1, (t - te) / 0.4);
    else {
      hp = after;
      flash = Math.max(flash, (+v.flash || 0) * Math.max(0, 1 - (t - te) / 0.18));
      const dt = t - te;
      if (dt < tr) trail = Math.max(trail, before);
      else if (dt < tr + dr) trail = Math.max(trail, before - (before - after) * ((dt - tr) / dr));
    }
  }
  return { hp, trail: Math.max(hp, trail), flash, low: hp < (+v.low || 0) };
}
// Damage numbers: the numbers on screen at t, hit k landing at k / rate seconds. Each {k, x, y (px from the target),
// s (scale), a (opacity), crit, n (the damage)}. The same on every play; every fifth hit is critical.
function popupsAt(v, t) {
  const rate = Math.max(0.1, +v.rate || 3), life = Math.max(0.05, +v.life || 0.8), out = [];
  for (let k = Math.max(0, Math.floor((t - life) * rate)); k / rate <= t; k++) {
    const age = t - k / rate;
    if (age < 0 || age > life) continue;
    const u = age / life, h = Math.sin(k * 12.9898) * 43758.5453, r = h - Math.floor(h), crit = k % 5 === 4;
    const side = (r - 0.5) * 2 * (+v.spread || 0), pop = (+v.pop || 100) / 100, grow = u < 0.12 ? pop - (pop - 1) * (u / 0.12) : 1;
    const x = (v.arc === true || v.arc === 'true') ? side + Math.sign(r - 0.5 || 1) * 60 * u : side;
    const y = (v.arc === true || v.arc === 'true') ? -(+v.rise || 0) * (4 * u * (1 - u)) + 30 * u * u : -(+v.rise || 0) * (1 - (1 - u) * (1 - u));
    out.push({ k, x, y, s: grow * (crit ? +v['crit-size'] || 1.5 : 1), a: u > 0.7 ? (1 - u) / 0.3 : 1, crit, n: crit ? 2 * (24 + Math.floor(r * 30)) : 24 + Math.floor(r * 30) });
  }
  return out;
}
// Maps (level layout): rows of characters and a legend. The route is the shortest walk from S to E.
//   "data": { "maps": { "loop": ["#######", "#S..e.#", "#..#..#", "#....E#", "#######"] }, "legend": { "e": { "label": "Enemy", "color": "#e55" } } }
const MAP_LEGEND = {
  '#': { label: 'Wall', color: '#3a4152', solid: true }, '.': { label: 'Floor', color: '#1b2029' }, ' ': { label: 'Floor', color: '#1b2029' },
  S: { label: 'Start', color: '#4cc38a' }, E: { label: 'Goal', color: '#f2c94c' }, e: { label: 'Enemy', color: '#eb5757' },
  k: { label: 'Key', color: '#56ccf2' }, h: { label: 'Health', color: '#6fcf97' }, c: { label: 'Cover', color: '#6b6f7a' },
  d: { label: 'Door', color: '#b07a4b' }, '~': { label: 'Water', color: '#2d6cdf', solid: true }, '^': { label: 'Hazard', color: '#d35400' },
  s: { label: 'Secret', color: '#bb6bd9' },
};
function mapInfo(rows, legend = {}, near = 2) {
  const L = { ...MAP_LEGEND, ...legend }, grid = (rows || []).map((r) => String(r)), H = grid.length, W = Math.max(0, ...grid.map((r) => r.length));
  const at = (x, y) => (grid[y] || '')[x] ?? '#', solid = (x, y) => !!(L[at(x, y)] || {}).solid;
  let S = null, E = null;
  const counts = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = at(x, y);
    if (c === 'S') S = [x, y]; else if (c === 'E') E = [x, y];
    if (c !== '#' && c !== '.' && c !== ' ') counts[c] = (counts[c] || 0) + 1;
  }
  let route = null;
  if (S && E) {
    const prev = new Map(), key = (x, y) => y * W + x, q = [S];
    prev.set(key(...S), null);
    for (let qi = 0; qi < q.length; qi++) {
      const [x, y] = q[qi];
      if (x === E[0] && y === E[1]) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || solid(nx, ny) || prev.has(key(nx, ny))) continue;
        prev.set(key(nx, ny), [x, y]); q.push([nx, ny]);
      }
    }
    if (prev.has(key(...E))) { route = []; for (let p = E; p; p = prev.get(key(...p))) route.unshift(p); }
  }
  // enemies (e) within `near` tiles of the route: what the player has to face on the way
  const onRoute = route ? grid.flatMap((r, y) => [...r].map((c, x) => [c, x, y])).filter(([c, x, y]) => c === 'e' && route.some(([rx, ry]) => Math.abs(rx - x) + Math.abs(ry - y) <= near)).length : 0;
  return { grid, W, H, legend: L, start: S, goal: E, route, steps: route ? route.length - 1 : null, counts, onRoute };
}
/*</normalize>*/
/*<diff>*/
/* What changed between two pictures, the way Argos and Percy outline it. tools/diff.mjs runs this same code.
   rows(0 before | 1 after, y, n) gives n fresh rows of RGBA, w wide, transparent where that picture has none. A generator: it
   stops between strips, so a page stays quick. exact: false for .jpg and the like, whose noise is no change. */
function* diffPictures({ w, ha, hb, rows, exact = true }) {
  const C = 8, N = Math.max(64, Math.round(1e6 / w / C) * C), row = w * 4, tol = exact ? 10 : 28, H = [ha, hb];
  /* Something put in near the top pushes the rest down, and what only moved is no change (Argos: "outlined instead"). So the rows
     are lined up first: line[0][v] and line[1][v] are the rows before and after that belong together, -1 where one side has none. */
  const line = [[], []], both = (p, q, n) => { for (let i = 0; i < n; i++) { line[0].push(p + i); line[1].push(q + i); } }, one = (k, y, n) => { for (let i = 0; i < n; i++) { line[k].push(y + i); line[1 - k].push(-1); } };
  const gap = (p0, p1, q0, q1) => { const n = Math.min(p1 - p0, q1 - q0); both(p0, q0, n); one(0, p0 + n, p1 - p0 - n); one(1, q0 + n, q1 - q0 - n); };
  let moved = null;
  if (exact) {
    const sum = [new Uint32Array(ha), new Uint32Array(hb)], flat = [new Uint8Array(ha), new Uint8Array(hb)], seen = new Map(); // a number for every row; how often each comes up on each side
    for (const k of [0, 1]) for (let y0 = 0; y0 < H[k]; y0 += N, yield) {
      const n = Math.min(N, H[k] - y0), d = rows(k, y0, n), px = new Uint32Array(d.buffer, d.byteOffset, n * w);
      for (let y = 0; y < n; y++) {
        let s = 2166136261, plain = true;
        for (let i = y * w, e = i + w; i < e; i++) { s = Math.imul(s ^ px[i], 16777619); s ^= s >>> 15; if (px[i] !== px[y * w]) plain = false; }
        sum[k][y0 + y] = s;
        if (plain) { flat[k][y0 + y] = 1; continue; } // an empty row fits anywhere
        const x = seen.get(s >>> 0) || seen.set(s >>> 0, [0, 0, 0, 0]).get(s >>> 0);
        x[k]++; x[2 + k] = y0 + y;
      }
    }
    const [A, B] = sum;
    let top = 0, end = 0;
    while (top < Math.min(ha, hb) && A[top] === B[top]) top++;
    while (end < Math.min(ha, hb) - top && A[ha - 1 - end] === B[hb - 1 - end]) end++;
    // rows found once on each side, in the same order on both: the longest such list (patience diff), each grown to its neighbors
    const pins = [...seen.values()].filter((x) => x[0] === 1 && x[1] === 1 && x[2] >= top && x[2] < ha - end && x[3] >= top && x[3] < hb - end).sort((x, y) => x[2] - y[2]), piles = [], from = [];
    pins.forEach((x, i) => { let lo = 0, hi = piles.length; while (lo < hi) { const m = (lo + hi) >> 1; if (pins[piles[m]][3] < x[3]) lo = m + 1; else hi = m; } from[i] = lo ? piles[lo - 1] : -1; piles[lo] = i; });
    const runs = [];
    for (let i = piles.length ? piles[piles.length - 1] : -1; i >= 0; i = from[i]) runs.unshift([pins[i][2], pins[i][3]]);
    both(0, 0, top);
    let p = top, q = top;
    for (const [a, b] of runs) {
      if (a < p || b < q) continue; // inside the last run
      let up = 0, dn = 1;
      while (a - up > p && b - up > q && A[a - up - 1] === B[b - up - 1]) up++;
      while (a + dn < ha - end && b + dn < hb - end && A[a + dn] === B[b + dn]) dn++;
      if (up + dn < 6) continue;
      gap(p, a - up, q, b - up); both(a - up, b - up, up + dn);
      p = a + dn; q = b + dn;
    }
    gap(p, ha - end, q, hb - end); both(ha - end, hb - end, end);
    const by = new Map();
    line[0].forEach((y, v) => { const z = line[1][v], d = z - y; if (y >= 0 && z >= 0 && d && A[y] === B[z]) { const m = by.get(d) || by.set(d, { from: y, by: d, n: 0 }).get(d); m.n++; } });
    moved = [...by.values()].sort((x, y) => y.n - x.n)[0];
    if (moved && moved.n < 24) moved = null;
    // no change either: what was pushed out of a picture that is one screen high, and empty rows more or less at the end
    for (let v = line[0].length - 1; v >= 0; v = line[0].length - 1) {
      const k = line[0][v] < 0 ? 1 : 0;
      if (!flat[k][line[k][v]] && (line[1 - k][v] >= 0 || !moved || ha !== hb)) break;
      line[0].pop(); line[1].pop();
    }
  } else gap(0, ha, 0, hb);
  const end = line[0].length, gw = Math.ceil(w / C), gh = Math.ceil(end / C) || 1, cell = new Int32Array(gw * gh * 4).fill(-1); // a cell: left, top, right, bottom of what changed in it
  const get = (k, v0, n) => { // rows v0 to v0 + n, lined up
    const out = new Uint8ClampedArray(n * row), L = line[k];
    for (let v = v0; v < v0 + n;) {
      let m = 1;
      if (L[v] < 0) { v++; continue; }
      while (v + m < v0 + n && L[v + m] === L[v] + m) m++;
      out.set(rows(k, L[v], m), (v - v0) * row);
      v += m;
    }
    return out;
  };
  const off = (a, b, i) => { const p = a[i + 3] / 255, q = b[i + 3] / 255; return Math.max(Math.abs(a[i] * p - b[i] * q), Math.abs(a[i + 1] * p - b[i + 1] * q), Math.abs(a[i + 2] * p - b[i + 2] * q), Math.abs(a[i + 3] - b[i + 3])); };
  // The softened edge of a letter or a curve, between a darker and a lighter neighbour: drawn a little differently each time.
  const lum = (d, i) => ((d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10) * (d[i + 3] / 255);
  const soft = (d, x, y, m) => {
    const i = (y * w + x) * 4, c = lum(d, i);
    let lo = false, hi = false, same = 0;
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if ((u || v) && x + u >= 0 && x + u < w && y + v >= 0 && y + v < m) { const e = lum(d, i + v * row + u * 4) - c; if (e > tol) hi = true; else if (e < -tol) lo = true; else if (++same > 2) return false; }
    return lo && hi;
  };
  let changed = 0, tiny = 0;
  for (let y0 = 0; y0 < end; y0 += N, yield) {
    const up = y0 ? 1 : 0, m = Math.min(end, y0 + N + 1) - y0 + up, a = get(0, y0 - up, m), b = get(1, y0 - up, m), last = Math.min(end, y0 + N) - y0 + up;
    for (let y = up; y < last; y++) for (let x = 0, i = y * row; x < w; x++, i += 4) {
      if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) continue;
      if (off(a, b, i) <= tol) { tiny++; continue; }
      const py = y0 + y - up, c = (Math.floor(py / C) * gw + (x >> 3)) * 4;
      if (cell[c] < 0 && (soft(a, x, y, m) || soft(b, x, y, m))) { tiny++; continue; }
      changed++;
      if (cell[c] < 0) { cell[c] = cell[c + 2] = x; cell[c + 1] = cell[c + 3] = py; } else { cell[c] = Math.min(cell[c], x); cell[c + 2] = Math.max(cell[c + 2], x); cell[c + 3] = py; }
    }
  }
  // Cells that touch are one place; when that leaves too many to look at, a coarser grid joins what is near.
  let boxes = [];
  for (let g = 2; ; g *= 2) {
    const W2 = Math.ceil(gw / g), H2 = Math.ceil(gh / g), big = new Int32Array(W2 * H2 * 4).fill(-1), seen = new Uint8Array(W2 * H2);
    for (let c = 0; c < cell.length; c += 4) if (cell[c] >= 0) {
      const q = c / 4, d = (Math.floor(Math.floor(q / gw) / g) * W2 + Math.floor((q % gw) / g)) * 4;
      if (big[d] < 0) for (let k = 0; k < 4; k++) big[d + k] = cell[c + k];
      else { big[d] = Math.min(big[d], cell[c]); big[d + 1] = Math.min(big[d + 1], cell[c + 1]); big[d + 2] = Math.max(big[d + 2], cell[c + 2]); big[d + 3] = Math.max(big[d + 3], cell[c + 3]); }
    }
    boxes = [];
    for (let s = 0; s < seen.length; s++) if (!seen[s] && big[s * 4] >= 0) {
      const b = [Infinity, Infinity, -1, -1], todo = [s];
      seen[s] = 1;
      while (todo.length) {
        const q = todo.pop(), x = q % W2, y = Math.floor(q / W2), i = q * 4;
        b[0] = Math.min(b[0], big[i]); b[1] = Math.min(b[1], big[i + 1]); b[2] = Math.max(b[2], big[i + 2]); b[3] = Math.max(b[3], big[i + 3]);
        for (let v = Math.max(0, y - 1); v <= Math.min(H2 - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W2 - 1, x + 1); u++) { const z = v * W2 + u; if (!seen[z] && big[z * 4] >= 0) { seen[z] = 1; todo.push(z); } }
      }
      boxes.push(b);
    }
    if (boxes.length <= 60) { // near ones, and ones inside each other, are one
      const near = Math.max(12, 8 * g);
      for (let again = true; again;) {
        again = false;
        for (let i = 0; i < boxes.length; i++) for (let j = boxes.length - 1; j > i; j--) {
          const p = boxes[i], q = boxes[j];
          if (p[0] - near > q[2] || q[0] - near > p[2] || p[1] - near > q[3] || q[1] - near > p[3]) continue;
          boxes[i] = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]; boxes.splice(j, 1); again = true;
        }
      }
      if (boxes.length <= 24) break;
    }
  }
  boxes = boxes.map(([x, y, r, b]) => [x, y, r - x + 1, b - y + 1]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  /* The same change on other pictures (Percy: "same size, regardless of coordinates", "identical underlying pixels"): each
     place says its size and either the one color that became another, or a sum of every pixel that differs. */
  let same = '';
  if (exact && boxes.length) {
    const says = [];
    for (const [x, y, bw, bh] of boxes) {
      const pairs = new Map(); let sum = 2166136261, count = 0;
      for (let y0 = y; y0 < y + bh; y0 += N, yield) {
        const m = Math.min(N, y + bh - y0), a = get(0, y0, m), b = get(1, y0, m);
        for (let v = 0; v < m; v++) for (let u = 0, i = v * row + x * 4; u < bw; u++, i += 4) {
          if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2] && a[i + 3] === b[i + 3]) continue;
          const p = (a[i] << 16) | (a[i + 1] << 8) | a[i + 2], q = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2], key = p * 16777216 + q;
          count++;
          sum = Math.imul(sum ^ (y0 - y + v), 16777619); sum = Math.imul(sum ^ u, 16777619); sum = Math.imul(sum ^ p, 16777619); sum = Math.imul(sum ^ q ^ ((a[i + 3] ^ b[i + 3]) << 24), 16777619);
          if (pairs.size < 4096 || pairs.has(key)) pairs.set(key, (pairs.get(key) || 0) + 1);
        }
      }
      let top = 0, most = 0;
      for (const [k, c] of pairs) if (c > most) { most = c; top = k; }
      says.push(`${bw}x${bh}${most >= count * 0.8 ? `:${top.toString(36)}` : `#${(sum >>> 0).toString(36)}`}`);
    }
    same = says.sort().join(' ');
  }
  const side = (k, [x, y, bw, bh]) => { const l = line[k].slice(y, y + bh).filter((v) => v >= 0); return l.length ? [x, l[0], bw, l[l.length - 1] - l[0] + 1] : null; };
  const places = boxes.map((b) => { const before = side(0, b), after = side(1, b); return { ...(before ? { before } : {}), ...(after ? { after } : {}) }; });
  return { places, share: Math.min(1, changed / (w * Math.max(ha, hb))), ...(moved ? { moved: { from: moved.from, by: moved.by } } : {}), ...(same ? { same } : {}), ...(!boxes.length && tiny ? { tiny: true } : {}) };
}
/*</diff>*/

/* ---------- built-in blocks: canvas particles, motion timing, easing curves, synth sounds, balance tables ---------- */
// A block is a mount that ships with the kit: <div data-block="particles" data-use="spark"></div> reads spark-rate, spark-speed...
const EASE = {
  linear: (p) => p,
  'ease-out': (p) => 1 - (1 - p) ** 3,
  'ease-in-out': (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2),
  'back-out': (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  'elastic-out': (p) => (p === 0 || p === 1 ? p : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  'bounce-out': (p) => { const n = 7.5625, d = 2.75; if (p < 1 / d) return n * p * p; if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75; if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375; return n * (p -= 2.625 / d) * p + 0.984375; },
  snap: (p) => (p === 1 ? 1 : 1 - 2 ** (-10 * p)),
};
const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const hexRgb = (h) => { const n = parseInt(String(h).slice(1, 7), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
// 3D models: OBJ text (v, f, usemtl; faces of any size; negative indices), centred and scaled to a radius of 1.
const MODEL_VIEW = { yaw: 0, pitch: 0, zoom: 1 }; // what the developer dragged, shared by every model on the page
// While someone turns or zooms a model, the models stop turning by themselves, and pick up where they stopped
// MODEL_HOLD seconds after the last drag or wheel. The turning runs on its own clock: the page clock minus the time held.
const MODEL_HOLD = 3, MODEL_SPIN = { lag: 0, at: null, until: 0, dragging: false };
const modelHeld = () => MODEL_SPIN.dragging || !!popMark?.model || performance.now() < MODEL_SPIN.until;
function modelSpinTime() {
  if (modelHeld()) { if (MODEL_SPIN.at === null) MODEL_SPIN.at = loopTime() - MODEL_SPIN.lag; return MODEL_SPIN.at; }
  if (MODEL_SPIN.at !== null) { MODEL_SPIN.lag = loopTime() - MODEL_SPIN.at; MODEL_SPIN.at = null; }
  return loopTime() - MODEL_SPIN.lag;
}
function modelHold(dragging) {
  modelSpinTime(); // fixes the angle it stops at
  MODEL_SPIN.dragging = dragging;
  if (!dragging) MODEL_SPIN.until = performance.now() + MODEL_HOLD * 1000;
  if (MODEL_SPIN.at === null) MODEL_SPIN.at = loopTime() - MODEL_SPIN.lag;
}
// OBJ text -> vertices and triangles, with each triangle's material by name.
const objs = new Map(); // read once, for the page's config, the materials and every option that shows it
function objParse(src) {
  if (!objs.has(src)) objs.set(src, objRead(src));
  return objs.get(src);
}
function objRead(src) {
  const v = [], raw = [];
  let cur = '';
  for (const line of String(src).split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') v.push([+p[1] || 0, +p[2] || 0, +p[3] || 0]);
    else if (p[0] === 'usemtl') cur = p[1] || 'material';
    else if (p[0] === 'f') {
      const ids = p.slice(1).map((x) => { const n = parseInt(x, 10); return n < 0 ? v.length + n : n - 1; });
      for (let i = 1; i + 1 < ids.length; i++) raw.push([ids[0], ids[i], ids[i + 1], cur]);
    }
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of v) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const c = lo.map((x, k) => (x + hi[k]) / 2);
  let r = 1e-6;
  for (const p of v) r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]));
  return { v, tris: raw.filter((f) => f.slice(0, 3).every((i) => i >= 0 && i < v.length)), c, r };
}
// What every model on the page shares: one material order (color 1, 2, 3 mean the same material on every option)
// and one scale (a bigger model looks bigger).
let modelSet = null;
function modelsShared() {
  const src = cfg.data?.models || {};
  const key = Object.keys(src).join('|');
  if (modelSet?.key === key) return modelSet;
  const mats = [];
  let r = 1e-6;
  for (const s of Object.values(src)) {
    if (typeof s !== 'string') continue;
    if (isGlb(s)) { const g = glbOf(s); r = Math.max(r, g.r || 0); for (const m of g.mats) if (!mats.includes(m.name)) mats.push(m.name); continue; }
    const m = objParse(s);
    r = Math.max(r, m.r);
    for (const f of m.tris) if (f[3] && !mats.includes(f[3])) mats.push(f[3]);
  }
  return (modelSet = { key, mats, r });
}
function objMesh(src, shared = { mats: [], r: 0 }) {
  const o = objParse(src), { v, c } = o, r = shared.r || o.r;
  const mats = [], slot = (name) => { const g = shared.mats.indexOf(name); return Math.min(2, g >= 0 ? g : Math.max(0, mats.indexOf(name))); };
  const tris = o.tris.map(([a, b, d, name]) => {
    if (name && !mats.includes(name)) mats.push(name);
    return [a, b, d, slot(name)];
  });
  const n = tris.length, pos = new Float32Array(n * 9), flatN = new Float32Array(n * 9), smoothN = new Float32Array(n * 9), mat = new Float32Array(n * 3);
  const acc = v.map(() => [0, 0, 0]), edges = new Map();
  tris.forEach(([a, b, d, m], f) => {
    const A = v[a], B = v[b], C = v[d];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...nn) || 1;
    [a, b, d].forEach((i, k) => {
      for (let q = 0; q < 3; q++) { pos[f * 9 + k * 3 + q] = (v[i][q] - c[q]) / r; flatN[f * 9 + k * 3 + q] = nn[q] / len; acc[i][q] += nn[q]; }
      mat[f * 3 + k] = m;
    });
    for (const [x, y] of [[a, b], [b, d], [d, a]]) edges.set(x < y ? x * v.length + y : y * v.length + x, [x, y]);
  });
  tris.forEach(([a, b, d], f) => [a, b, d].forEach((i, k) => { const s = acc[i], l = Math.hypot(...s) || 1; for (let q = 0; q < 3; q++) smoothN[f * 9 + k * 3 + q] = s[q] / l; }));
  const lines = new Float32Array(edges.size * 6);
  let e = 0;
  for (const [x, y] of edges.values()) for (const i of [x, y]) for (let q = 0; q < 3; q++) lines[e++] = (v[i][q] - c[q]) / r;
  return { pos, flatN, smoothN, mat, lines, tris: n, verts: v.length, mats: mats.map((m) => [m, slot(m)]), names: o.tris.map((f) => f[3]), scale: r, centre: c };
}
/* glTF models (a .glb, packed by tools/gltf.mjs into config data.models as a data: URL): nodes, skins, morph targets,
   base color pictures, vertex colors and animation clips. Posed here in plain JavaScript, so the picture, the wireframe,
   the preview without WebGL and the spot under a mark all use the same shape. */
const isGlb = (s) => typeof s === 'string' && s.startsWith('data:model/gltf-binary;base64,');
const glbs = new Map();
function glbOf(src) {
  if (!glbs.has(src)) { let g; try { g = glbParse(src); } catch (e) { g = { error: e.message, clips: [], mats: [], prims: [] }; } glbs.set(src, g); }
  return glbs.get(src);
}
const M4 = {
  mul(a, b) { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  trs([x, y, z], [i, j, k, w], [a, b, c]) {
    return Float64Array.of((1 - 2 * (j * j + k * k)) * a, 2 * (i * j + k * w) * a, 2 * (i * k - j * w) * a, 0, 2 * (i * j - k * w) * b, (1 - 2 * (i * i + k * k)) * b, 2 * (j * k + i * w) * b, 0,
      2 * (i * k + j * w) * c, 2 * (j * k - i * w) * c, (1 - 2 * (i * i + j * j)) * c, 0, x, y, z, 1);
  },
  id: Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1),
};
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * clamp(x, 0, 1) ** (1 / 2.4) - 0.055)); // glTF factors are linear
function glbParse(src) {
  const s = atob(src.slice(src.indexOf(',') + 1)), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  const dv = new DataView(u8.buffer);
  if (u8.length < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
  let j = null, at = 0;
  for (let o = 12; o + 8 <= u8.length;) {
    const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true);
    if (type === 0x4e4f534a) { let t = ''; for (let i = 0; i < len; i++) t += String.fromCharCode(u8[o + 8 + i]); j = JSON.parse(decodeURIComponent(escape(t))); }
    else if (type === 0x004e4942 && !at) at = o + 8;
    o += 8 + len;
  }
  const bad = (j?.extensionsRequired || []).find((x) => /draco|meshopt/i.test(x));
  if (!j || !at || bad) throw new Error(bad ? `it needs ${bad}: build the page with review.mjs, or export it uncompressed` : 'it has no data');
  const CT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const read = (i, unit) => {
    if (i == null) return null;
    const a = j.accessors[i], n = NC[a.type], [get, size, max] = CT[a.componentType], v = j.bufferViews[a.bufferView] || {}, o = at + (v.byteOffset || 0) + (a.byteOffset || 0), step = v.byteStride || n * size;
    const out = new Float32Array(a.count * n), k = a.normalized || (unit && size < 4) ? 1 / max : 1;
    for (let r = 0; r < a.count; r++) for (let c = 0; c < n; c++) out[r * n + c] = dv[get](o + r * step + c * size, true) * k;
    out.n = n;
    return out;
  };
  const pics = (j.images || []).map((im) => {
    if (im.uri) return /^data:image\//.test(im.uri) ? im.uri : null;
    const v = j.bufferViews[im.bufferView], o = at + (v.byteOffset || 0);
    let t = '';
    for (let i = 0; i < v.byteLength; i += 8192) t += String.fromCharCode.apply(null, u8.subarray(o + i, o + Math.min(v.byteLength, i + 8192)));
    return `data:${im.mimeType || 'image/png'};base64,${btoa(t)}`;
  });
  const mats = (j.materials || []).map((m, i) => {
    const p = m.pbrMetallicRoughness || {}, f = p.baseColorFactor || [1, 1, 1, 1], tx = p.baseColorTexture, T = tx && j.textures?.[tx.index], x = tx?.extensions?.KHR_texture_transform, sm = j.samplers?.[T?.sampler] || {};
    return { name: m.name || `material ${i + 1}`, color: '#' + f.slice(0, 3).map((c) => srgb(c).toString(16).padStart(2, '0')).join(''), alpha: m.alphaMode === 'BLEND' ? f[3] ?? 1 : 1, blend: m.alphaMode === 'BLEND', cut: m.alphaMode === 'MASK' ? m.alphaCutoff ?? 0.5 : 0,
      pic: T && pics[T.source] ? pics[T.source] : null, set: x?.texCoord ?? tx?.texCoord ?? 0, tf: x || null, near: sm.magFilter === 9728, clampS: sm.wrapS === 33071, clampT: sm.wrapT === 33071 };
  });
  const plain = { name: '', color: '#cccccc', alpha: 1, blend: false, cut: 0, pic: null, set: 0, tf: null };
  const nodes = (j.nodes || []).map((n, i) => ({ name: n.name || `node ${i + 1}`, kids: n.children || [], m: n.matrix || null, T: n.translation || [0, 0, 0], R: n.rotation || [0, 0, 0, 1], S: n.scale || [1, 1, 1], mesh: n.mesh, skin: n.skin, w: n.weights || j.meshes?.[n.mesh]?.weights || null }));
  const held = new Set(nodes.flatMap((n) => n.kids)), roots = j.scenes?.[j.scene ?? 0]?.nodes || nodes.map((n, i) => i).filter((i) => !held.has(i));
  const prims = [];
  nodes.forEach((n, ni) => (j.meshes?.[n.mesh]?.primitives || []).forEach((p) => {
    if ((p.mode ?? 4) !== 4) return;
    const A = p.attributes, mat = mats[p.material] || plain, pos = read(A.POSITION), idx = p.indices != null ? read(p.indices) : Float32Array.from({ length: pos.length / 3 }, (_, i) => i);
    let uv = read(A[`TEXCOORD_${mat.set}`], true);
    if (uv && mat.tf) {
      const { offset: [ox, oy] = [0, 0], scale: [sx, sy] = [1, 1], rotation: r = 0 } = mat.tf, c = Math.cos(r), q = Math.sin(r);
      for (let i = 0; i < uv.length; i += 2) { const u = uv[i] * sx, v = uv[i + 1] * sy; uv[i] = c * u + q * v + ox; uv[i + 1] = c * v - q * u + oy; }
    }
    prims.push({ node: ni, name: n.name, mat, pos, nrm: read(A.NORMAL), uv, col: read(A.COLOR_0, true), jn: read(A.JOINTS_0), wt: read(A.WEIGHTS_0, true), idx, tg: (p.targets || []).map((t) => ({ p: read(t.POSITION), n: read(t.NORMAL) })) });
  }));
  if (!prims.length) throw new Error('it has no triangles');
  const clips = (j.animations || []).map((a, i) => {
    const ch = a.channels.filter((c) => c.target?.node != null).map((c) => { const q = a.samplers[c.sampler]; return { node: c.target.node, path: c.target.path, t: read(q.input), v: read(q.output), how: q.interpolation || 'LINEAR' }; });
    return { name: a.name || `clip ${i + 1}`, ch, len: Math.max(0, ...ch.map((c) => c.t[c.t.length - 1] || 0)) };
  });
  const g = { nodes, roots, prims, mats: mats.filter((m) => prims.some((p) => p.mat === m)), clips, skins: (j.skins || []).map((k) => ({ joints: k.joints, inv: read(k.inverseBindMatrices) })) };
  // centre and size, standing still
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], rest = glbPose(g, null, 0);
  for (const { P } of rest) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  g.c = lo.map((x, k) => (x + hi[k]) / 2);
  g.r = 1e-6;
  for (const { P } of rest) for (let i = 0; i < P.length; i += 3) g.r = Math.max(g.r, Math.hypot(P[i] - g.c[0], P[i + 1] - g.c[1], P[i + 2] - g.c[2]));
  g.verts = prims.reduce((a, p) => a + p.pos.length / 3, 0);
  return g;
}
// a channel's value at time t
function glbAt(c, t, n) {
  const T = c.t, last = T.length - 1, cubic = c.how === 'CUBICSPLINE', get = (i, part = 1) => { const o = (cubic ? i * 3 + part : i) * n; return Array.prototype.slice.call(c.v, o, o + n); };
  if (t <= T[0] || last < 1) return get(0);
  if (t >= T[last]) return get(last);
  let i = 0, h = last;
  while (h - i > 1) { const m = (i + h) >> 1; if (T[m] <= t) i = m; else h = m; }
  const dt = T[i + 1] - T[i] || 1, f = (t - T[i]) / dt, a = get(i), b = get(i + 1);
  if (c.how === 'STEP') return a;
  if (cubic) {
    const f2 = f * f, f3 = f2 * f, m0 = get(i, 2), m1 = get(i + 1, 0);
    return a.map((x, k) => (2 * f3 - 3 * f2 + 1) * x + dt * (f3 - 2 * f2 + f) * m0[k] + (3 * f2 - 2 * f3) * b[k] + dt * (f3 - f2) * m1[k]);
  }
  if (c.path !== 'rotation') return a.map((x, k) => x + (b[k] - x) * f);
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sg = d < 0 ? -1 : 1;
  d *= sg;
  const th = Math.acos(Math.min(1, d)), sn = Math.sin(th), wa = sn < 1e-4 ? 1 - f : Math.sin((1 - f) * th) / sn, wb = (sn < 1e-4 ? f : Math.sin(f * th) / sn) * sg;
  return a.map((x, k) => x * wa + b[k] * wb);
}
// every part's points and normals with a clip at time t (no clip: standing still)
function glbPose(g, clip, t) {
  const now = new Map();
  for (const c of clip?.ch || []) {
    const n = g.nodes[c.node], o = now.get(c.node) || now.set(c.node, {}).get(c.node);
    if (c.path === 'weights') o.w = glbAt(c, t, n.w?.length || c.v.length / c.t.length / (c.how === 'CUBICSPLINE' ? 3 : 1));
    else o[{ translation: 'T', rotation: 'R', scale: 'S' }[c.path]] = glbAt(c, t, c.path === 'rotation' ? 4 : 3);
  }
  const world = [];
  const walk = (i, up, deep) => {
    const n = g.nodes[i], o = now.get(i);
    if (!n || world[i] || deep > 200) return;
    let R = o?.R || n.R;
    const l = Math.hypot(...R) || 1;
    R = R.map((x) => x / l);
    world[i] = M4.mul(up, n.m && !o ? n.m : M4.trs(o?.T || n.T, R, o?.S || n.S));
    for (const k of n.kids) walk(k, world[i], deep + 1);
  };
  for (const r of g.roots) walk(r, M4.id, 0);
  return g.prims.map((p) => {
    let pos = p.pos, nrm = p.nrm;
    const w = now.get(p.node)?.w || g.nodes[p.node].w;
    if (p.tg.length && w?.some((x) => x)) {
      pos = Float32Array.from(pos); nrm = nrm && Float32Array.from(nrm);
      p.tg.forEach((q, k) => { if (!w[k]) return; if (q.p) for (let i = 0; i < pos.length; i++) pos[i] += q.p[i] * w[k]; if (q.n && nrm) for (let i = 0; i < nrm.length; i++) nrm[i] += q.n[i] * w[k]; });
    }
    const P = new Float32Array(pos.length), N = nrm && new Float32Array(pos.length), skin = p.jn && p.wt && g.skins[g.nodes[p.node].skin];
    const jm = skin && skin.joints.map((k, i) => M4.mul(world[k] || M4.id, skin.inv ? skin.inv.subarray(i * 16, i * 16 + 16) : M4.id)), M = new Float64Array(16), one = world[p.node] || M4.id;
    for (let i = 0, v = 0; i < pos.length; i += 3, v += 4) {
      let m = one;
      if (jm) { M.fill(0); for (let k = 0; k < 4; k++) { const q = p.wt[v + k], J = q && jm[p.jn[v + k]]; if (J) for (let e = 0; e < 16; e++) M[e] += J[e] * q; } m = M; }
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      P[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (N) {
        // normals turn with the part; a part stretched more one way than another needs the cofactors
        const a = nrm[i], b = nrm[i + 1], c = nrm[i + 2];
        const nx = (m[5] * m[10] - m[6] * m[9]) * a + (m[6] * m[8] - m[4] * m[10]) * b + (m[4] * m[9] - m[5] * m[8]) * c, ny = (m[2] * m[9] - m[1] * m[10]) * a + (m[0] * m[10] - m[2] * m[8]) * b + (m[1] * m[8] - m[0] * m[9]) * c, nz = (m[1] * m[6] - m[2] * m[5]) * a + (m[2] * m[4] - m[0] * m[6]) * b + (m[0] * m[5] - m[1] * m[4]) * c;
        const l = Math.hypot(nx, ny, nz) || 1;
        N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
      }
    }
    return { P, N };
  });
}
/* Notes on a 3D model (SyncSketch keeps a drawing with the camera it was made from, Maxon Review pins a comment to the
   surface). A mark made on a model keeps the triangle under it and the angle it was seen from. A pin follows that spot as
   the model turns and moves, faint when the spot is on the far side. A drawing shows only from the angle it was drawn at,
   and is its number on the spot the rest of the time. */
const deg = (x) => ((x % 360) + 540) % 360 - 180;
const sameView = (a, b) => Math.abs(deg(a.yaw - b.yaw)) < 3 && Math.abs(a.pitch - b.pitch) < 3 && Math.abs(a.zoom / b.zoom - 1) < 0.05;
const modelEls = (st) => $$('.rk-screen .rk-model', st).map((el) => el._m).filter(Boolean);
function markOnModel(st, m) { // the model under a new mark, and the spot on it
  const list = modelEls(st);
  if (!list.length || m.kind === 'span' || mirrored()) return;
  const [x, y] = m.kind === 'arrow' ? [m.x2, m.y2] : m.kind === 'pen' && m.pts.length < 3 ? m.pts[0] : markCenter(m) || [NaN];
  for (const M of list) {
    const b = M.box(st);
    if (!(x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h)) continue;
    let hit = M.pick(x - b.x, y - b.y), at = [x, y];
    if (!hit && m.kind !== 'pin' && m.kind !== 'text') for (const p of m.pts || [[m.x1, m.y1], [m.x, m.y], [m.x + m.w, m.y + m.h]]) if (!hit && Number.isFinite(p[0])) { hit = M.pick(p[0] - b.x, p[1] - b.y); at = p; }
    m.model = { ...M.what(), view: M.view(), ...(hit || {}) };
    if (hit) m.spot = at.map(Math.round);
    return;
  }
}
const cleanModel = (x) => {
  if (!x || typeof x !== 'object' || !x.view || !['yaw', 'pitch', 'zoom'].every((k) => Number.isFinite(x.view[k]))) return undefined;
  const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite) ? [...a] : undefined, str = (v) => (typeof v === 'string' ? v.slice(0, 80) : undefined);
  return { mesh: str(x.mesh), clip: str(x.clip), part: str(x.part), material: str(x.material), point: nums(x.point, 3), tri: nums(x.tri, 3), view: { yaw: +x.view.yaw, pitch: +x.view.pitch, zoom: Math.max(0.05, +x.view.zoom) } };
};
// a mark's drawing, wrapped so it can follow the model: its number on the spot, shown while the drawing isn't
function onModel(m, k, n, svg) {
  if (m.web) return onWeb(m, svg);
  if (!m.model) return svg;
  const c = markCenter(m) || [0, 0], [x0, y] = m.spot || (m.kind === 'arrow' ? [m.x2, m.y2] : c), x = mirrored() ? W - x0 : x0;
  return `<g class="rk-m3" data-x="${x}" data-y="${y}" data-flat="${m.kind === 'pin' || m.kind === 'text' ? 1 : ''}" data-m3="${esc(JSON.stringify(m.model))}"><g class="rk-m3dot"><title>${esc(m.label || 'Drawn from another angle')}</title><circle cx="${x}" cy="${y}" r="${11 * k}" fill="${esc(m.color)}" stroke="#fff" stroke-width="${1.5 * k}"/><text x="${x}" y="${y}" font-size="${12 * k}" dy=".36em" class="rk-num">${esc(n)}</text></g>${svg}</g>`;
}
function modelMarks(st) { // every frame: move the marks to where their spots are now
  const gs = $$('.rk-marks .rk-m3', st);
  if (!gs.length) return;
  const list = modelEls(st), boxes = new Map();
  for (const g of gs) {
    const a = (g._a ||= JSON.parse(g.dataset.m3)), M = list.find((x) => x.what().mesh === a.mesh) || list[0];
    if (!M) continue;
    const now = M.view(), same = sameView(now, a.view), flat = !!g.dataset.flat;
    let dx = 0, dy = 0, behind = false;
    if (a.point) {
      const b = boxes.get(M) || boxes.set(M, M.box(st)).get(M), p = M.where(a);
      if (p) { dx = (mirrored() ? b.w - p.x : p.x) + b.x - g.dataset.x; dy = p.y + b.y - g.dataset.y; behind = p.behind; }
      if (same && Math.hypot(dx, dy) < 1.5) dx = dy = 0;
    }
    const cls = `rk-m3${behind && !(same && !flat) ? ' rk-behind' : ''}${!flat && !same ? ' rk-away' : ''}`;
    if (g.getAttribute('class') !== cls) g.setAttribute('class', cls);
    g._d = [mirrored() ? -dx : dx, dy];
    g.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`);
  }
}
const modelLink = (who, m) => `<button class="rk-link" data-m3go="${esc(noteKey(who, m))}" title="Turn the model to where this was drawn${m.t != null ? `, at ${m.t} s` : ''}: ${esc(viewWords(m.model.view))}${modelWords(m.model) ? ` (${esc(modelWords(m.model))})` : ''}">${m.t != null ? `${m.t}s ` : ''}⟲</button>`;
const modelWords = (a) => [a.part || a.mesh, a.material && a.material !== a.part ? a.material : ''].filter(Boolean).join(', ');
const viewWords = (v) => `turned ${Math.round(deg(v.yaw))}°, tilted ${Math.round(v.pitch)}°`;
// turn the models to the angle a note was made from, at its moment, and leave them there a while
function modelGo(m, el) {
  if (!m?.model) return;
  const st = $(`.rk-frame[data-opt="${cssEsc(m.opt)}"] .rk-stage:not(.rk-under)`, els.stages) || $('.rk-stage:not(.rk-under)', els.stages), M = st && (modelEls(st).find((x) => x.what().mesh === m.model.mesh) || modelEls(st)[0]);
  M?.turnTo(m.model.view);
}
/* ---------- web pages as options ----------
   A mockup or a prototype runs in a frame that can't reach the review: no shared storage, no way out by a link. A few
   lines go in first, so notes stay on the spot they were made at while the page scrolls, the options scroll together,
   and a note says which element it points at. */
function webInside() {
  const say = (m) => parent.postMessage({ rk: 1, ...m }, '*'), mem = () => { const o = new Map(); return { getItem: (k) => (o.has(String(k)) ? o.get(String(k)) : null), setItem: (k, v) => { o.set(String(k), String(v)); }, removeItem: (k) => { o.delete(String(k)); }, clear: () => o.clear(), key: (i) => [...o.keys()][i] ?? null, get length() { return o.size; } }; };
  for (const k of ['localStorage', 'sessionStorage']) try { window[k].length; } catch { try { Object.defineProperty(window, k, { value: mem(), configurable: true }); } catch {} }
  for (const k of ['pushState', 'replaceState']) { const was = history[k]; history[k] = function (...a) { try { return was.apply(history, a); } catch { return undefined; } }; }
  // files packed with the page, for what its scripts load by themselves: a game's levels, pictures and sounds
  let files; const made = {};
  const here = (u) => {
    if (u == null || (typeof u !== 'string' && !(u instanceof URL))) return null;
    if (!files) { const el = document.getElementById('rk-beside'); if (!el) return null; files = JSON.parse(el.textContent); }
    let p = String(u).replace(/[?#].*$/, '');
    for (const b of ['https://beside.invalid/', document.baseURI.replace(/[^/]*$/, '')]) if (b && p.startsWith(b)) { p = p.slice(b.length); break; }
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(p)) return null;
    const out = []; try { p = decodeURIComponent(p); } catch {} for (const x of p.split('/')) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }
    p = out.join('/'); if (!Object.hasOwn(files, p)) return null;
    if (!made[p]) { const m = /^data:([^;,]*);base64,(.*)$/s.exec(files[p]), b = atob(m[2]), n = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) n[i] = b.charCodeAt(i); made[p] = URL.createObjectURL(new Blob([n], { type: m[1] })); files[p] = ''; }
    return made[p];
  };
  const get = window.fetch; if (get) window.fetch = function (u, o) { const h = here(u instanceof Request ? u.url : u); return h ? get.call(window, h) : get.call(window, u, o); };
  const xhr = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (how, u, ...a) { return xhr.call(this, how, here(u) || u, ...a); };
  for (const [C, k] of [['HTMLImageElement', 'src'], ['HTMLMediaElement', 'src'], ['HTMLScriptElement', 'src'], ['HTMLSourceElement', 'src'], ['HTMLLinkElement', 'href']]) try { const at = window[C].prototype, d = Object.getOwnPropertyDescriptor(at, k); Object.defineProperty(at, k, { ...d, set(v) { d.set.call(this, here(v) || v); } }); } catch {}
  const attr = Element.prototype.setAttribute; Element.prototype.setAttribute = function (k, v) { return attr.call(this, k, (/^(src|href)$/i.test(k) && !/^(a|area|base)$/i.test(this.localName) && here(v)) || v); };
  for (const k of ['Worker', 'FontFace']) if (window[k]) { const Was = window[k]; window[k] = class extends Was { constructor(a, b, c) { if (k === 'Worker') super(here(a) || a, b); else super(a, typeof b === 'string' ? b.replace(/url\((["']?)([^"')]+)\1\)/g, (all, q, u) => { const h = here(u); return h ? `url(${h})` : all; }) : b, c); } }; }
  if (window.Audio) { const A = window.Audio; window.Audio = function (u) { const a = new A(); if (u != null) a.src = u; return a; }; window.Audio.prototype = A.prototype; }
  if (window.AudioWorklet) { const add = AudioWorklet.prototype.addModule; AudioWorklet.prototype.addModule = function (u, o) { return add.call(this, here(u) || u, o); }; }
  let told = null, wait = 0, inner = null;
  const doc = () => document.scrollingElement || document.documentElement;
  const root = () => { // what scrolls: the page, or the biggest box in it that does
    const d = doc(); if (d.scrollHeight > innerHeight + 2) return d;
    if (inner?.isConnected && inner.scrollHeight > inner.clientHeight + 2) return inner;
    inner = null; let most = innerWidth * innerHeight * 0.2;
    for (const el of document.querySelectorAll('body *')) if (el.scrollHeight > el.clientHeight + 2 && el.clientWidth * el.clientHeight > most && /auto|scroll/.test(getComputedStyle(el).overflowY)) { inner = el; most = el.clientWidth * el.clientHeight; }
    return inner || d;
  };
  const tell = () => { wait = 0; const r = root(), y = r.scrollTop; say({ is: 'scroll', y, h: r.scrollHeight, told: told != null && Math.abs(y - told) < 2 }); };
  addEventListener('scroll', (e) => { const r = root(); if (e.target === document || e.target === r) wait ||= requestAnimationFrame(tell); }, true);
  const name = (el) => {
    const one = (e) => { if (e.id && !/\d{3,}|[:.]/.test(e.id)) return '#' + CSS.escape(e.id); const t = e.dataset?.testid; if (t) return `[data-testid="${t}"]`; const tag = e.localName, c = [...e.classList].filter((x) => /^[a-z][a-z]+([-_][a-z]+)*$/i.test(x)).slice(0, 2).map((x) => '.' + x).join(''), same = e.parentElement ? [...e.parentElement.children].filter((x) => x.localName === tag) : [e]; return tag + c + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''); };
    const out = []; for (let e = el; e && e !== document.body && e !== document.documentElement && out.length < 4; e = e.parentElement) { out.unshift(one(e)); if (/^[#[]/.test(out[0])) break; }
    return out.join(' > ') || 'body';
  };
  addEventListener('message', (e) => {
    const d = e.data; if (e.source !== parent || !d || d.rk !== 1) return;
    if (Number.isFinite(d.to)) { const r = root(); told = Math.min(d.to, r.scrollHeight - r.clientHeight); r.scrollTo({ top: d.to, behavior: 'instant' }); }
    if (Number.isFinite(d.by)) { told = null; root().scrollBy({ top: d.by, behavior: 'instant' }); }
    if (Array.isArray(d.at)) { const el = document.elementFromPoint(d.at[0], d.at[1]), text = (el?.innerText || el?.getAttribute?.('aria-label') || el?.alt || el?.placeholder || '').trim().replace(/\s+/g, ' '); say({ is: 'at', n: d.n, selector: el ? name(el) : '', text: text.length > 80 ? text.slice(0, 77) + '…' : text }); }
  });
  for (const k of ['wheel', 'pointerdown', 'keydown', 'touchstart']) addEventListener(k, () => { told = null; }, { capture: true, passive: true });
  addEventListener('click', (e) => {
    const a = !e.defaultPrevented && e.target?.closest?.('a[href], area[href]'); if (!a) return;
    const h = a.getAttribute('href') || '';
    if (/^javascript:/i.test(h)) return;
    e.preventDefault();
    if (h[0] === '#') { try { location.hash = h; } catch {} const el = h.length > 1 && document.getElementById(decodeURIComponent(h.slice(1))); if (el) el.scrollIntoView(); else if (h === '#') doc().scrollTo({ top: 0 }); } else say({ is: 'link', href: h });
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) say({ is: 'esc' }); });
  addEventListener('submit', (e) => { if (!e.defaultPrevented) e.preventDefault(); });
  addEventListener('error', (e) => { if (e.message) say({ is: 'error', text: e.message }); });
  addEventListener('load', () => { const r = root(); say({ is: 'ready', h: r.scrollHeight }); });
}
const webDoc = (html) => { const at = /^(?:\s|<!-{2}[\s\S]*?-{2}>)*(?:<!doctype[^>]*>)?\s*(?:<html[^>]*>)?\s*(?:<head[^>]*>)?/i.exec(html)[0].length; return `${html.slice(0, at)}<${'script'}>(${webInside})()</${'script'}>${html.slice(at)}`; };
const webAt = new Map(); // how far down each panel's page is, kept while the options are drawn again
const webEls = (st) => $$('.rk-screen [data-block="page"]', st || els.stages).map((el) => el._w).filter(Boolean);
const webOf = (st, part) => { const l = webEls(st); return l.find((w) => w.part === part) || l[0]; };
function markOnWeb(st, m) { // the page under a new mark: how far down it was, and the element there
  const c = m.kind === 'arrow' ? [m.x2, m.y2] : markCenter(m);
  if (!c || m.kind === 'span') return;
  for (const w of webEls(st)) {
    const b = w.box(st);
    if (!(c[0] >= b.x && c[1] >= b.y && c[0] <= b.x + b.w && c[1] <= b.y + b.h)) continue;
    const web = m.web = { y: Math.round(w.y), ...(w.part ? { panel: w.part } : {}) };
    w.ask((c[0] - b.x) / w.f, (c[1] - b.y) / w.f).then((x) => { if (!x || m.web !== web) return; Object.assign(web, x.selector ? { selector: x.selector } : {}, x.text ? { text: x.text } : {}); changed(); if (S.panel === 'feedback' && !els.pbody.contains(document.activeElement)) renderPanel(); });
    return;
  }
}
const cleanWeb = (x) => (x && typeof x === 'object' && Number.isFinite(x.y) ? { y: Math.max(0, Math.round(x.y)), ...Object.fromEntries(['panel', 'selector', 'text'].filter((k) => typeof x[k] === 'string' && x[k]).map((k) => [k, x[k].slice(0, 200)])) } : undefined);
const webWords = (w) => [w.text ? `“${w.text}”` : w.selector, w.y ? `${w.y} px down` : 'at the top'].filter(Boolean).join(', ');
const onWeb = (m, svg) => `<g class="rk-onweb" data-y="${m.web.y}" data-panel="${esc(m.web.panel || '')}">${svg}</g>`;
function webMarks(st) { // the marks move with the page they are on, and wait out of sight when their spot is scrolled away
  for (const g of $$('.rk-marks .rk-onweb', st)) {
    const w = webOf(st, g.dataset.panel); if (!w) continue;
    const dy = (g.dataset.y - w.y) * w.f, b = w.box(st), q = tryLS(() => g.firstElementChild.getBBox());
    g._d = [0, dy];
    g.setAttribute('transform', `translate(0 ${dy.toFixed(1)})`);
    g.style.display = q && dy && (q.y + q.height + dy < b.y || q.y + dy > b.y + b.h) ? 'none' : '';
  }
}
function webGo(m) { // to where on the page a note was made
  if (!m?.web) return;
  webAt.set(m.web.panel || '', m.web.y);
  for (const w of webEls()) if (w.part === (m.web.panel || '') || webEls().length === 1) w.to(m.web.y);
}
const webLink = (who, m) => `<button class="rk-link rk-weblink" data-webgo="${esc(noteKey(who, m))}" title="${esc(`Go to it on the page: ${m.web.selector || webWords(m.web)}`)}">${esc(m.web.text ? `“${m.web.text.slice(0, 28)}${m.web.text.length > 28 ? '…' : ''}”` : `${m.web.y} px down`)}</button>`;
// The same shape of mesh as objMesh gives, for a glTF model: pose(clip name, seconds) moves it.
function glbMesh(src, shared = { mats: [], r: 0 }) {
  const g = glbOf(src);
  if (g.error) return { error: g.error };
  const n = g.prims.reduce((a, p) => a + Math.floor(p.idx.length / 3), 0), r = shared.r || g.r, slot = (m) => { const i = shared.mats.indexOf(m.name); return i >= 0 && i < 3 ? i : 3; };
  const m = { pos: new Float32Array(n * 9), flatN: new Float32Array(n * 9), smoothN: new Float32Array(n * 9), mat: new Float32Array(n * 3), uv: new Float32Array(n * 6), vc: new Float32Array(n * 12).fill(1), tris: n, verts: g.verts,
    mats: g.mats.map((x) => [x.name, slot(x)]).filter(([, i]) => i < 3), clips: g.clips, batches: [], tri: new Uint16Array(n), prims: g.prims, scale: r, centre: g.c };
  const pairs = [], seen = new Set();
  let f = 0;
  const order = g.prims.map((p, i) => [p, i]).sort((a, b) => a[0].mat.blend - b[0].mat.blend); // see-through parts last
  for (const [p, pi] of order) {
    const from = f, k = Math.floor(p.idx.length / 3), sl = slot(p.mat);
    for (let q = 0; q < k; q++, f++) {
      m.tri[f] = pi;
      for (let c = 0; c < 3; c++) {
        const v = p.idx[q * 3 + c], o = f * 3 + c;
        m.mat[o] = sl;
        if (p.uv) { m.uv[o * 2] = p.uv[v * 2]; m.uv[o * 2 + 1] = p.uv[v * 2 + 1]; }
        if (p.col) for (let e = 0; e < p.col.n; e++) m.vc[o * 4 + e] = p.col[v * p.col.n + e];
        const w = p.idx[q * 3 + ((c + 1) % 3)], key = `${pi},${Math.min(v, w)},${Math.max(v, w)}`;
        if (!seen.has(key)) { seen.add(key); pairs.push(o, f * 3 + ((c + 1) % 3)); }
      }
    }
    m.batches.push({ first: from * 3, count: k * 3, mat: p.mat, slot: sl, uv: !!p.uv });
  }
  m.lines = new Float32Array(pairs.length * 3);
  m.pose = (name, t) => {
    const clip = g.clips.find((c) => c.name === name), ps = glbPose(g, clip, clip?.len ? ((t % clip.len) + clip.len) % clip.len : 0), [cx, cy, cz] = g.c, { pos, flatN, smoothN } = m;
    let o = 0;
    for (const [p, pi] of order) {
      const { P, N } = ps[pi];
      for (let q = 0; q + 2 < p.idx.length; q += 3, o += 9) {
        for (let c = 0; c < 3; c++) { const v = p.idx[q + c] * 3, e = o + c * 3; pos[e] = (P[v] - cx) / r; pos[e + 1] = (P[v + 1] - cy) / r; pos[e + 2] = (P[v + 2] - cz) / r; if (N) { smoothN[e] = N[v]; smoothN[e + 1] = N[v + 1]; smoothN[e + 2] = N[v + 2]; } }
        const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2], wx = pos[o + 6] - pos[o], wy = pos[o + 7] - pos[o + 1], wz = pos[o + 8] - pos[o + 2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
        for (let c = 0; c < 9; c += 3) { flatN[o + c] = nx / l; flatN[o + c + 1] = ny / l; flatN[o + c + 2] = nz / l; if (!N) { smoothN[o + c] = nx / l; smoothN[o + c + 1] = ny / l; smoothN[o + c + 2] = nz / l; } }
      }
    }
    for (let i = 0; i < pairs.length; i++) for (let c = 0; c < 3; c++) m.lines[i * 3 + c] = pos[pairs[i] * 3 + c];
  };
  m.pose('', 0);
  return m;
}
const meshes = new Map(); // an OBJ's shape never changes, so options share it; a glTF one is posed, so each option has its own
const meshOf = (src) => {
  if (typeof src !== 'string') return null;
  if (isGlb(src)) return glbMesh(src, modelsShared());
  if (!meshes.has(src)) meshes.set(src, objMesh(src, modelsShared()));
  return meshes.get(src);
};
/* Recorded sounds (config data.sounds, read into the page at build): decoded once, with their loudness (LUFS, ITU-R
   BS.1770 with its two gates), peak and the outline drawn as a waveform. */
const sounds = new Map();
let soundMatch = false; // play every option as loud as the quietest one
function soundOf(name) {
  if (sounds.has(name)) return sounds.get(name);
  const src = cfg.data?.sounds?.[name], s = { name, buf: null, error: '' };
  sounds.set(name, s);
  const ac = typeof src === 'string' && /^data:/.test(src) ? RK.audio() : null;
  if (!ac?.decodeAudioData) { s.error = src == null ? `No sound "${name}" in config data.sounds` : /^data:/.test(src) ? 'This browser can\'t play sounds here' : `${name}: build the page with review.mjs, which reads the file in`; return s; }
  const b = atob(src.slice(src.indexOf(',') + 1)), u8 = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i);
  const done = (buf) => { if (s.buf) return; poke(); Object.assign(s, { buf }, soundStats(buf)); for (const l of live) l.inst.heard?.(); renderTop(); }, no = () => { s.error = `This browser can't read ${name}: .wav, .mp3 and .m4a play everywhere`; for (const l of live) l.inst.heard?.(); };
  try { ac.decodeAudioData(u8.buffer, done, no)?.then?.(done, no); } catch { no(); }
  return s;
}
function soundStats(buf) {
  const fs = buf.sampleRate, n = buf.length, ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  let peak = 0;
  for (const d of ch) for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  // K-weighting: a shelf that lifts the highs, then a high pass
  const K1 = Math.tan(Math.PI * 1681.974450955533 / fs), Q1 = 0.7071752369554196, Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416, a0 = 1 + K1 / Q1 + K1 * K1;
  const K2 = Math.tan(Math.PI * 38.13547087602444 / fs), Q2 = 0.5003270373238773, c0 = 1 + K2 / Q2 + K2 * K2;
  const S1 = [(Vh + Vb * K1 / Q1 + K1 * K1) / a0, 2 * (K1 * K1 - Vh) / a0, (Vh - Vb * K1 / Q1 + K1 * K1) / a0, 2 * (K1 * K1 - 1) / a0, (1 - K1 / Q1 + K1 * K1) / a0], S2 = [1, -2, 1, 2 * (K2 * K2 - 1) / c0, (1 - K2 / Q2 + K2 * K2) / c0];
  const hop = Math.max(1, Math.round(fs * 0.1)), sums = new Float64Array(Math.ceil(n / hop)); // energy in 0.1 s steps, all channels
  for (const d of ch) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0;
    for (let i = 0; i < n; i++) {
      const x = d[i], y = S1[0] * x + S1[1] * x1 + S1[2] * x2 - S1[3] * y1 - S1[4] * y2, z = y - 2 * y1 + y2 - S2[3] * u1 - S2[4] * u2;
      x2 = x1; x1 = x; y2 = y1; y1 = y; u2 = u1; u1 = z;
      sums[(i / hop) | 0] += z * z;
    }
  }
  const lk = (e) => -0.691 + 10 * Math.log10(e || 1e-12), blocks = [];
  if (n < hop * 4) blocks.push(sums.reduce((a, b) => a + b, 0) / Math.max(1, n)); // shorter than one block: all of it
  else for (let i = 0; i + 4 <= sums.length; i++) blocks.push((sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]) / (hop * 4));
  const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1), loud = blocks.filter((e) => lk(e) > -70), gate = lk(mean(loud)) - 10;
  const lufs = loud.length ? lk(mean(loud.filter((e) => lk(e) > gate))) : -70;
  const cols = 1200, lo = new Float32Array(cols), hi = new Float32Array(cols);
  for (let c = 0; c < cols; c++) { const a = Math.floor(c * n / cols), z = Math.max(a + 1, Math.floor((c + 1) * n / cols)); for (const d of ch) for (let i = a; i < z && i < n; i++) { if (d[i] < lo[c]) lo[c] = d[i]; if (d[i] > hi[c]) hi[c] = d[i]; } }
  return { lufs, peak: 20 * Math.log10(peak || 1e-6), len: n / fs, lo, hi, channels: ch.length };
}
const signed = (n, d = 1) => `${n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`;
// how loud an option's sound plays: its own loudness and the gain set on it
const soundLoud = (tokens, use) => { const s = soundOf(String(tokens[`${use}-sound`] ?? '')); return s.buf ? s.lufs + (+tokens[`${use}-gain`] || 0) : null; };
// A mark made on a waveform is about the moment under it, not the moment that was playing: a pin says when, a box or a
// circle says from when to when.
function markOnSound(st, m) {
  const c = markCenter(m);
  if (!c || m.kind === 'span') return;
  for (const M of $$('.rk-screen .rk-sound', st).map((el) => el._s).filter(Boolean)) {
    const b = M.box(st), x = m.kind === 'arrow' ? m.x2 : c[0], y = m.kind === 'arrow' ? m.y2 : c[1], at = (q) => r2(clamp((q - b.x) / b.w, 0, 1) * M.len());
    if (!M.len() || x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
    delete m.span;
    m.t = at(x);
    if (m.w > 16 && ['box', 'circle', 'cross'].includes(m.kind)) { m.span = [at(m.x), at(m.x + m.w)]; m.t = m.span[0]; }
    if (soundMatch && !m.check) m.check = 'matched';
    return;
  }
}
/* Color look-up tables (config data.luts): a .cube file packed at build (tools/lut.mjs), or the strip a game engine uses, a
   picture of N slices of NxN (Unreal 256x16, Unity 1024x32). Red goes along a slice, blue from slice to slice; green runs
   down in one engine and up in another, so the way it runs is read from the picture. */
const luts = new Map();
function lutOf(name, ready) {
  if (luts.has(name)) { const l = luts.get(name); if (!l.n && !l.error) l.wait.push(ready); return l; }
  const src = cfg.data?.luts?.[name], l = { n: 0, t: null, error: '', wait: [ready] };
  luts.set(name, l);
  const done = () => { const w = l.wait; l.wait = []; w.forEach((f) => f?.()); };
  const m = /^data:application\/x-lut;size=(\d+);base64,(.*)$/s.exec(src || '');
  if (m) {
    const s = atob(m[2]), n = +m[1], t = new Float32Array(n * n * n * 3);
    for (let i = 0; i < t.length; i++) t[i] = (s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8)) / 65535;
    Object.assign(l, { n, t });
  } else if (typeof src !== 'string') l.error = `No table "${name}" in config data.luts`;
  else {
    const im = new Image();
    im.onload = () => {
      const n = im.naturalHeight, bad = n < 2 || n > 64 || im.naturalWidth !== n * n;
      if (bad) l.error = `${name} is ${im.naturalWidth}×${n}: a strip is as wide as its height times itself, like 256×16 or 1024×32`;
      else try {
        const c = document.createElement('canvas'); c.width = n * n; c.height = n;
        const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        const p = g.getImageData(0, 0, n * n, n).data, t = new Float32Array(n * n * n * 3);
        let top = 0, bottom = 0;
        for (let x = 0; x < n * n; x++) { top += p[x * 4 + 1]; bottom += p[((n - 1) * n * n + x) * 4 + 1]; }
        for (let b = 0; b < n; b++) for (let y = 0; y < n; y++) for (let r = 0; r < n; r++) { const q = ((top > bottom ? n - 1 - y : y) * n * n + b * n + r) * 4, o = ((b * n + y) * n + r) * 3; for (let k = 0; k < 3; k++) t[o + k] = p[q + k] / 255; }
        Object.assign(l, { n, t });
      } catch { l.error = `This browser keeps ${name} to itself: build the page with review.mjs, which puts it inside`; }
      done();
    };
    im.onerror = () => { l.error = `Could not read ${name}`; done(); };
    im.src = fileOf(src);
  }
  return l;
}
// the picture's pixels through the table, between its colors as the engine does (trilinear)
function throughLut(px, { n, t }, amount) {
  const out = new Uint8ClampedArray(px.length), k = (n - 1) / 255, n3 = n * 3, nn3 = n * n * 3;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] * k, g = px[i + 1] * k, b = px[i + 2] * k, r0 = Math.min(n - 2, r | 0), g0 = Math.min(n - 2, g | 0), b0 = Math.min(n - 2, b | 0), x = r - r0, y = g - g0, z = b - b0, o = b0 * nn3 + g0 * n3 + r0 * 3;
    for (let c = 0; c < 3; c++) {
      const q = o + c, a = t[q] + (t[q + 3] - t[q]) * x, e = t[q + n3] + (t[q + n3 + 3] - t[q + n3]) * x, f = t[q + nn3] + (t[q + nn3 + 3] - t[q + nn3]) * x, h = t[q + nn3 + n3] + (t[q + nn3 + n3 + 3] - t[q + nn3 + n3]) * x;
      const lo = a + (e - a) * y, hi = f + (h - f) * y;
      out[i + c] = px[i + c] + ((lo + (hi - lo) * z) * 255 - px[i + c]) * amount;
    }
    out[i + 3] = px[i + 3];
  }
  return out;
}
// what a look does to the picture, in numbers: brightness, color strength, and how much is lost to pure black or white
function lookStats(px) {
  let l = 0, s = 0, black = 0, white = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    l += 0.2126 * r + 0.7152 * g + 0.0722 * b; s += hi ? (hi - lo) / hi : 0;
    if (hi <= 2) black++; if (lo >= 253) white++;
  }
  return { light: l / n / 2.55, color: (s / n) * 100, black: (black / n) * 100, white: (white / n) * 100 };
}
// the language every dialogue box shows, once the reviewer picks one with a box's language buttons
let dlgLang = '';
const dlgLive = new Set();
/* One loop draws everything that moves by itself: the play bar and the built-in panels. It runs while the page plays, and
   for a moment after something changed (poke), and stops when nothing moves: a paused page costs no battery. A panel out
   of sight waits until it is scrolled to, unless it makes sound or is the option in focus. */
const beat = { raf: 0, until: 0, list: new Map() };
function poke(ms = 700) {
  beat.until = Math.max(beat.until, performance.now() + ms);
  if (!beat.raf) beat.raf = requestAnimationFrame(pump);
}
function nextFrame(fn, el, heard) {
  const x = beat.list.get(fn);
  if (x) x.due = true; else { beat.list.set(fn, { el, heard, due: true }); poke(); }
}
const stopFrame = (fn) => beat.list.delete(fn);
function pump(t) {
  beat.raf = 0;
  tick(); clipTick();
  for (const [fn, x] of [...beat.list]) {
    x.box ??= x.el.closest('.rk-frame');
    if (x.box?._off && !x.heard && x.box.dataset.opt !== S.cur) continue;
    x.due = false;
    try { fn(t); } catch (e) { console.error(e); }
    if (!x.due) beat.list.delete(fn);
  }
  if (S.playing) setupSeen.step?.(t);
  if (!beat.raf && (performance.now() < beat.until || (S.playing && (!els.media.hidden || beat.list.size)))) beat.raf = requestAnimationFrame(pump);
}
const blockTok = (el, t) => { const p = el.dataset.use || el.dataset.block; return (k) => t[`${p}-${k}`]; };
const BLOCKS = {
  // Particles: deterministic, so every option shows the same moment and scrubbing works.
  particles(el, tokens, ctx) {
    let t = tokens;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const cv = document.createElement('canvas');
    cv.className = 'rk-block-canvas';
    el.append(cv);
    const g = cv.getContext('2d');
    const [ox, oy] = (el.dataset.origin || '0.5,0.5').split(',').map(Number);
    const frame = () => {
      nextFrame(frame, el);
      if (!g) return;
      const w = el.clientWidth || 300, h = el.clientHeight || 300;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h);
      const T = blockTok(el, t), time = ctx.time();
      const life = Math.max(0.05, +T('life')), rate = +T('rate'), burst = Math.round(+T('burst')), k = +T('drag'), grav = +T('gravity');
      const c0 = hexRgb(T('color')), c1 = hexRgb(T('color-end')), shape = T('shape');
      g.globalCompositeOperation = T('glow') ? 'lighter' : 'source-over';
      const [angle, spread, speed, jit, size, size1, fade] = ['angle', 'spread', 'speed', 'jitter', 'size', 'size-end', 'fade'].map((q) => +T(q));
      const draw = (i, age) => {
        if (age < 0 || age > life) return;
        const a = (angle + (rnd(i, 1) - 0.5) * spread) * Math.PI / 180, v = speed * (0.6 + 0.8 * rnd(i, 2));
        const vx = Math.cos(a) * v, vy = Math.sin(a) * v, j = jit * Math.sqrt(rnd(i, 3)), ja = rnd(i, 4) * Math.PI * 2;
        const e = k > 0 ? (1 - Math.exp(-k * age)) / k : age;
        const x = ox * w + Math.cos(ja) * j + vx * e, y = oy * h + Math.sin(ja) * j + vy * e + grav * (k > 0 ? (age - e) / k : 0.5 * age * age);
        const p = age / life, sz = Math.max(0, size + (size1 - size) * p);
        const col = c0.map((c, n) => Math.round(c + (c1[n] - c) * p));
        g.globalAlpha = Math.max(0, 1 - fade * p);
        g.fillStyle = g.strokeStyle = `rgb(${col})`;
        if (shape === 'square') g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        else if (shape === 'streak') {
          const sp = k > 0 ? Math.exp(-k * age) : 1, gx = vx * sp, gy = vy * sp + grav * (k > 0 ? (1 - sp) / k : age), len = Math.hypot(gx, gy) || 1;
          g.lineWidth = Math.max(0.5, sz / 3); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - (gx / len) * sz * 3, y - (gy / len) * sz * 3); g.stroke();
        } else if (shape === 'spark') {
          g.beginPath(); g.moveTo(x, y - sz); g.lineTo(x + sz * 0.3, y); g.lineTo(x, y + sz); g.lineTo(x - sz * 0.3, y); g.closePath(); g.fill();
          g.beginPath(); g.moveTo(x - sz, y); g.lineTo(x, y + sz * 0.3); g.lineTo(x + sz, y); g.lineTo(x, y - sz * 0.3); g.closePath(); g.fill();
        } else { g.beginPath(); g.arc(x, y, sz / 2, 0, Math.PI * 2); g.fill(); }
      };
      const start = +T('start'), dur = +T('emit-for');
      if (rate > 0) { // a stream; one that starts at 0 and never stops is already running when the loop begins
        const from = start > 0 || dur > 0 ? Math.ceil(start * rate) : -Infinity, to = dur > 0 ? Math.floor((start + dur) * rate) : Infinity;
        const i1 = Math.min(to, Math.floor(time * rate)), i0 = Math.max(from, i1 - 4000, Math.floor((time - life) * rate));
        for (let i = i0; i <= i1; i++) draw(i, time - i / rate);
      }
      for (let i = 0; i < Math.min(burst, 2000); i++) draw(100000 + i, time - start);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    };
    nextFrame(frame, el);
    return { update(n) { t = n; }, destroy() { stopFrame(frame); cv.remove(); } };
  },
  // Motion: children with data-motion (or all children) enter on the shared clock with the chosen easing.
  motion(el, tokens, ctx) {
    let t = tokens;
    const items = () => { const m = [...el.querySelectorAll('[data-motion]')]; return m.length ? m : [...el.children]; };
    const frame = () => {
      nextFrame(frame, el);
      const T = blockTok(el, t), time = ctx.time(), ease = EASE[T('ease')] || EASE.linear, dist = +T('distance');
      items().forEach((it, i) => {
        const p = Math.min(1, Math.max(0, (time - +T('delay') - i * +T('stagger')) / Math.max(0.01, +T('duration')))), e = ease(p), r = 1 - e;
        const from = T('from');
        it.style.transform = from === 'left' ? `translateX(${-r * dist}px)` : from === 'right' ? `translateX(${r * dist}px)`
          : from === 'up' ? `translateY(${r * dist}px)` : from === 'down' ? `translateY(${-r * dist}px)` : from === 'scale' ? `scale(${1 - r * Math.min(0.95, dist / 200)})` : '';
        it.style.opacity = T('fade') || from === 'fade' ? String(Math.min(1, Math.max(0, p < 1 ? Math.min(1, p * 1.6) : 1))) : '';
      });
    };
    nextFrame(frame, el);
    return { update(n) { t = n; }, destroy() { stopFrame(frame); for (const it of items()) { it.style.transform = ''; it.style.opacity = ''; } } };
  },
  // Curve: draws the easing of a motion set (data-use) and a dot riding it on the clock.
  curve(el, tokens, ctx) {
    let t = tokens;
    el.innerHTML = '<svg class="rk-curve" viewBox="-6 -26 112 132" preserveAspectRatio="xMidYMid meet"><rect x="0" y="0" width="100" height="80"/><path class="rk-cpath"/><line class="rk-cnow" y1="-20" y2="100"/><circle r="3.5"/><text x="0" y="98"></text></svg>';
    const path = el.querySelector('.rk-cpath'), dot = el.querySelector('circle'), now = el.querySelector('.rk-cnow'), label = el.querySelector('text');
    let key = '';
    const frame = () => {
      nextFrame(frame, el);
      const T = blockTok(el, t), ease = EASE[T('ease')] || EASE.linear, dur = Math.max(0.01, +T('duration'));
      if (key !== T('ease')) {
        key = T('ease');
        path.setAttribute('d', Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${(i / 60) * 100} ${80 - ease(i / 60) * 80}`).join(''));
        label.textContent = `${T('ease')} · ${Math.round(dur * 1000)} ms`;
      }
      const p = Math.min(1, Math.max(0, (ctx.time() - +T('delay')) / dur));
      dot.setAttribute('cx', p * 100); dot.setAttribute('cy', 80 - ease(p) * 80);
      now.setAttribute('x1', p * 100); now.setAttribute('x2', p * 100);
      label.textContent = `${T('ease')} · ${Math.round(dur * 1000)} ms`;
    };
    nextFrame(frame, el);
    return { update(n) { t = n; key = ''; }, destroy() { stopFrame(frame); } };
  },
  // Sfx: a small synth sound that plays when the clock passes its time, on the option in focus. A button auditions it.
  sfx(el, tokens, ctx) {
    let t = tokens, prev = ctx.time();
    const name = el.dataset.label || hum(el.dataset.use || 'sound');
    el.innerHTML = `<button class="rk-sfx" data-control="play" type="button" title="Play this sound"><svg viewBox="0 0 100 40" preserveAspectRatio="none"><path/></svg><b></b><small></small></button>`;
    const btn = el.querySelector('button'), path = el.querySelector('path');
    const draw = () => {
      const T = blockTok(el, t), atk = +T('attack') / 1000, dec = +T('decay') / 1000, tot = atk + dec || 1;
      const x1 = (atk / tot) * 100, wave = T('wave');
      let d = `M0 40 L${x1} ${40 - 36 * T('volume')}`;
      for (let i = 1; i <= 20; i++) d += ` L${x1 + ((100 - x1) * i) / 20} ${40 - 36 * T('volume') * Math.exp((-4 * i) / 20)}`;
      path.setAttribute('d', d);
      btn.querySelector('b').textContent = name;
      btn.querySelector('small').textContent = `${wave} ${Math.round(T('pitch'))}→${Math.round(T('pitch-end'))} Hz · ${Math.round(tot * 1000)} ms`;
    };
    let last = -1e9;
    const play = () => {
      const ac = RK.audio(), nowMs = performance.now();
      if (nowMs - last < 120) return;
      last = nowMs;
      if (!ac || ac.state === 'closed') return;
      if (ac.state === 'suspended') ac.resume?.().catch(() => {});
      const T = blockTok(el, t), now = ac.currentTime + 0.01, atk = Math.max(0.001, +T('attack') / 1000), dec = Math.max(0.01, +T('decay') / 1000);
      const gain = ac.createGain(), filt = ac.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = +T('filter');
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.4 * +T('volume')), now + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + atk + dec);
      filt.connect(gain); gain.connect(ac.destination);
      let src;
      if (T('wave') === 'noise') {
        const len = Math.ceil(ac.sampleRate * (atk + dec)), buf = ac.createBuffer(1, len, ac.sampleRate), data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = rnd(i, 7) * 2 - 1;
        src = ac.createBufferSource(); src.buffer = buf;
        filt.frequency.setValueAtTime(+T('pitch') * 4, now); filt.frequency.exponentialRampToValueAtTime(Math.max(40, +T('pitch-end') * 4), now + atk + dec);
      } else {
        src = ac.createOscillator(); src.type = T('wave') === 'saw' ? 'sawtooth' : T('wave');
        src.frequency.setValueAtTime(+T('pitch'), now); src.frequency.exponentialRampToValueAtTime(Math.max(20, +T('pitch-end')), now + atk + dec);
      }
      src.connect(filt); src.start(now); src.stop(now + atk + dec + 0.05);
      el.classList.add('rk-on'); setTimeout(() => el.classList.remove('rk-on'), (atk + dec) * 1000);
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); ctx.focus?.(); play(); });
    const frame = () => {
      nextFrame(frame, el, true);
      const time = ctx.time(), at = +blockTok(el, t)('at');
      if (at >= 0 && ctx.sound() && ((prev < at && time >= at) || (time < prev && at <= time))) play();
      prev = time;
    };
    draw();
    nextFrame(frame, el, true);
    return { update(n) { t = n; draw(); if (ctx.active() && !ctx.playing) play(); }, destroy() { stopFrame(frame); }, audition: play };
  },
  // Sequence: a cutscene (or any run of timed beats) on the shared clock: the shot on screen, its line, and a strip of
  // every beat sized by its duration. Lines too fast to read are flagged. Click a beat to jump to it.
  sequence(el, tokens, ctx) {
    const spec = cfg.data?.[el.dataset.seq];
    if (!spec) { el.textContent = `No data "${el.dataset.seq}" in config`; return {}; }
    let t = tokens, seq = null, base = null, key = '';
    el.innerHTML = `<div class="rk-seq"><div class="rk-seq-screen"><div class="rk-seq-layer"></div><div class="rk-seq-layer"></div><p class="rk-seq-say"></p><span class="rk-seq-tag"></span></div><div class="rk-seq-strip"></div><div class="rk-seq-info"></div></div>`;
    const [la, lb] = $$('.rk-seq-layer', el), say = $('.rk-seq-say', el), tag = $('.rk-seq-tag', el), strip = $('.rk-seq-strip', el), info = $('.rk-seq-info', el);
    const paint = (layer, b) => {
      if (layer._beat === b) return;
      layer._beat = b;
      layer.style.background = b ? (b.bg || '#11151c') : '#000';
      layer.style.backgroundImage = b?.image ? `url("${fileOf(b.image.replace(/["\\]/g, ''))}")` : '';
      layer.innerHTML = b && !b.image ? `<b>${esc(b.label)}</b>` : '';
    };
    const build = () => {
      seq = seqBeats(spec, t);
      base = ctx.option === ctx.baseline().id ? null : seqBeats(spec, ctx.baseline().tokens);
      autoLen[ctx.option] = seq.total;
      if (!base && !Array.isArray(cfg.moments)) { autoMoments = seq.beats.map((b) => ({ t: r2(b.start), label: b.label.split(':')[0] })); renderMoments(); }
      const k = JSON.stringify(seq);
      if (k === key) return;
      key = k;
      strip.innerHTML = seq.beats.map((b) => `<button type="button" class="rk-seq-beat${b.fast ? ' rk-seq-fast' : ''}" data-control="seek" style="flex:${Math.max(0.05, b.dur)} 1 0" title="${esc(`${b.label}: ${b.dur.toFixed(2)} s${b.words ? `, ${b.words} words${b.fast ? ', too fast to read' : ''}` : ''}`)}"><b>${esc(b.label.split(':')[0])}</b><small>${b.dur.toFixed(1)} s${b.fast ? ' · fast' : ''}</small></button>`).join('') + '<i class="rk-seq-head"></i>';
      $$('.rk-seq-beat', strip).forEach((btn, i) => btn.addEventListener('click', (e) => { e.stopPropagation(); ctx.focus?.(); ctx.seek?.(seq.beats[i].start + 0.001); }));
      const fast = seq.beats.filter((b) => b.fast).length;
      const d = base ? seq.total - base.total : 0;
      info.textContent = `${seq.total.toFixed(1)} s, ${seq.beats.length} beats${base && Math.abs(d) > 0.005 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s against ${ctx.baseline().label})` : ''}${fast ? ` · ${fast} line${fast > 1 ? 's' : ''} too fast to read` : ''}`;
    };
    const frame = () => {
      nextFrame(frame, el);
      const time = ctx.time(), bs = seq.beats;
      let i = bs.findIndex((b) => time >= b.start && time < b.start + b.dur);
      const cur = i < 0 ? null : bs[i], next = cur ? bs[i + 1] : null;
      paint(la, cur);
      const left = cur ? cur.start + cur.dur - time : 0, p = next && seq.fade > 0 && left < seq.fade ? 1 - left / seq.fade : 0;
      paint(lb, p > 0 ? next : null);
      lb.style.opacity = String(p);
      say.textContent = cur?.say || '';
      say.hidden = !cur?.say;
      tag.textContent = cur ? `${i + 1}/${bs.length} · ${(time - cur.start).toFixed(1)} of ${cur.dur.toFixed(1)} s` : time >= seq.total ? 'End' : '';
      const head = $('.rk-seq-head', strip);
      if (head) head.style.left = `${Math.min(100, (time / Math.max(0.01, seq.total)) * 100)}%`;
      strip.querySelectorAll('.rk-seq-beat').forEach((b, n) => b.classList.toggle('rk-on', n === i));
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Dialogue: the lines of a scene typed into a text box on the shared clock, in the language the page shows, with a
  // strip of every line sized by its time. Lines too long for the box (cut, or taking more pages) are flagged for the
  // shown language and named for the others; lines on screen too briefly to read are flagged too. Click one to jump to it.
  dialogue(el, tokens, ctx) {
    let t = tokens, sc = null, key = '', plan = [];
    const relang = () => build();
    dlgLive.add(relang);
    const T = (k) => blockTok(el, t)(k);
    el.innerHTML = `<div class="rk-dlg"><div class="rk-dlg-scene"><span class="rk-seq-tag"></span><div class="rk-dlg-langs" role="group" aria-label="Language"></div><div class="rk-dlg-fit"><div class="rk-dlg-box"><i class="rk-dlg-face"></i><div class="rk-dlg-body"><b class="rk-dlg-who"></b><p class="rk-dlg-say"></p><span class="rk-dlg-more">▼</span><span class="rk-dlg-cutb"></span></div></div></div><p class="rk-dlg-probe" aria-hidden="true"></p></div><div class="rk-seq-strip"></div><div class="rk-seq-info"></div></div>`;
    const scene = $('.rk-dlg-scene', el), fitEl = $('.rk-dlg-fit', el), boxEl = $('.rk-dlg-box', el), face = $('.rk-dlg-face', el), who = $('.rk-dlg-who', el),
      say = $('.rk-dlg-say', el), more = $('.rk-dlg-more', el), cutb = $('.rk-dlg-cutb', el), probe = $('.rk-dlg-probe', el), tag = $('.rk-seq-tag', el),
      strip = $('.rk-seq-strip', el), info = $('.rk-seq-info', el), langs = $('.rk-dlg-langs', el);
    const boxOf = (tk) => {
      const B = (k) => tk[`${el.dataset.use || 'dialogue'}-${k}`], size = +B('size') || 24, pad = +B('pad') || 0, portrait = B('portrait') || 'none';
      return { lang: dlgLang || fillText(el.dataset.lang || '', tk), cps: +B('cps'), hold: +B('hold'), lines: +B('lines') || 3, page: B('page') !== false, size, pad, portrait,
        width: +B('width') || 720, textWidth: Math.max(40, (+B('width') || 720) - 2 * pad - (portrait === 'none' ? 0 : size * 3 + pad)) };
    };
    // the page measures with the real font: the probe has the box's text width and size, and counts its lines
    // until the panel is on screen (not yet in the page, or a hidden frame) the probe has no height: estimate, and
    // measure again once it shows
    let guessed = false, tick = 0;
    const count = (b) => (s) => {
      if (!String(s).trim()) return 0;
      probe.style.width = `${b.textWidth}px`; probe.style.fontSize = `${b.size}px`; probe.textContent = s;
      const h = probe.scrollHeight;
      if (!h) { guessed = true; return dlgCount(s, b.textWidth, b.size); }
      return Math.max(1, Math.round(h / (b.size * 1.35)));
    };
    // a line longer than the box, split into pages at word breaks (or anywhere in CJK)
    const pagesOf = (s, b, n) => {
      if (n <= b.lines) return [s];
      const out = [], cnt = count(b), parts = DLG_WIDE.test(s) ? [...s] : s.split(/(?<=\s)/);
      let cur = '';
      for (const w of parts) { if (cur && cnt(cur + w) > b.lines) { out.push(cur); cur = ''; } cur += w; }
      if (cur) out.push(cur);
      return out;
    };
    const build = () => {
      guessed = false;
      const spec = cfg.data?.dialogues?.[fillText(el.dataset.script || '', t)] ?? cfg.data?.[fillText(el.dataset.script || '', t)];
      if (!spec) { info.textContent = `No dialogue "${fillText(el.dataset.script || '', t)}" in config data`; sc = null; return; }
      const b = boxOf(t);
      sc = dlgScript(spec, t, b, count(b));
      sc.box = b;
      const bt = ctx.option === ctx.baseline().id ? null : boxOf(ctx.baseline().tokens), base = bt ? dlgScript(spec, ctx.baseline().tokens, bt, count(bt)) : null;
      autoLen[ctx.option] = sc.total + 0.5;
      plan = sc.lines.map((l) => {
        const pages = b.page ? pagesOf(l.text, b, l.need) : [l.text];
        let at = l.start;
        return pages.map((p) => { const typed = b.cps > 0 ? [...p].length / b.cps : 0, pg = { text: p, start: at, typed }; at += typed + b.hold; return pg; });
      });
      const s = scene.style, bg = el.dataset.scene ? fillText(el.dataset.scene, t) : spec.scene != null ? fillText(spec.scene, t) : '';
      s.backgroundColor = /^(#|rgb|hsl)/.test(bg) ? bg : '#0d1016';
      s.backgroundImage = bg && !/^(#|rgb|hsl)/.test(bg) ? `url("${fileOf(bg.replace(/["\\]/g, ''))}")` : '';
      Object.assign(boxEl.style, { width: `${b.width}px`, padding: `${b.pad}px`, gap: `${b.pad}px`, fontSize: `${b.size}px`, borderRadius: `${+T('radius') || 0}px`,
        color: T('color') || '#fff', background: `color-mix(in srgb, ${T('bg') || '#141821'} ${Math.round((T('opacity') ?? 1) * 100)}%, transparent)`, flexDirection: b.portrait === 'right' ? 'row-reverse' : 'row' });
      say.style.maxHeight = b.page ? '' : `${b.lines * 1.35}em`;
      say.style.minHeight = `${b.lines * 1.35}em`;
      face.hidden = b.portrait === 'none';
      who.hidden = T('name') === false;
      const k = JSON.stringify([sc.lines.map((l) => [l.dur, l.cut, l.pages, l.over, l.fast, l.name]), sc.lang]);
      if (k === key) return;
      key = k;
      const lang = (x) => x.toUpperCase();
      langs.innerHTML = sc.langs.length > 1 ? sc.langs.map((x) => `<button type="button" data-control="lang" aria-pressed="${x === sc.lang}" title="Show every dialogue box in ${esc(lang(x))}${sc.lines.some((l) => l.over.includes(x)) ? ': some lines are longer than this box' : ''}"${sc.lines.some((l) => l.over.includes(x)) ? ' class="rk-dlg-over"' : ''}>${esc(lang(x))}</button>`).join('') : '';
      $$('button', langs).forEach((btn, n) => btn.addEventListener('click', (e) => { e.stopPropagation(); dlgLang = sc.langs[n]; for (const f of dlgLive) f(); }));
      strip.innerHTML = sc.lines.map((l) => `<button type="button" class="rk-seq-beat${l.cut ? ' rk-dlg-cutl' : ''}${l.pages > 1 ? ' rk-dlg-paged' : ''}${l.fast ? ' rk-seq-fast' : ''}${l.over.length && !l.cut && l.pages < 2 ? ' rk-dlg-elsewhere' : ''}" data-control="seek" style="flex:${Math.max(0.05, l.dur)} 1 0" title="${esc(`${l.i + 1}. ${l.name}: ${l.text}\n${l.dur.toFixed(1)} s${l.cut ? `, cut: needs ${l.need} lines, the box holds ${sc.fit}` : l.pages > 1 ? `, ${l.pages} pages` : ''}${l.fast ? ', too fast to read' : ''}${l.over.length ? `\nLonger than the box in ${l.over.map(lang).join(', ')}` : ''}${l.missing ? `\nNo ${lang(sc.lang)} text yet` : ''}`)}"><b>${esc(l.name || `Line ${l.i + 1}`)}</b><small>${l.dur.toFixed(1)} s${l.cut ? ' · cut' : l.pages > 1 ? ` · ${l.pages} pages` : ''}${l.fast ? ' · fast' : ''}</small></button>`).join('') + '<i class="rk-seq-head"></i>';
      $$('.rk-seq-beat', strip).forEach((btn, i) => btn.addEventListener('click', (e) => { e.stopPropagation(); ctx.focus?.(); ctx.seek?.(sc.lines[i].start + 0.001); }));
      const per = {};
      for (const l of sc.lines) for (const x of l.over) per[x] = (per[x] || 0) + 1;
      const d = base ? sc.total - base.total : 0, cut = sc.lines.filter((l) => l.cut).length, paged = sc.lines.filter((l) => l.pages > 1).length, fast = sc.lines.filter((l) => l.fast).length;
      const parts = [`${sc.lines.length} lines, ${sc.total.toFixed(1)} s${sc.lang ? ` in ${lang(sc.lang)}` : ''}${base && Math.abs(d) > 0.05 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s against ${ctx.baseline().label})` : ''}`];
      if (cut) parts.push(`${cut} cut off`);
      if (paged) parts.push(`${paged} on more than one page`);
      if (fast) parts.push(`${fast} too fast to read`);
      const longer = Object.entries(per).map(([x, n]) => `${lang(x)} ${n}`);
      if (longer.length) parts.push(`longer than the box: ${longer.join(', ')}`);
      info.textContent = parts.join(' · ');
    };
    const frame = () => {
      nextFrame(frame, el);
      if (!sc) return;
      if (guessed && ++tick % 20 === 1) { probe.textContent = 'x'; if (probe.scrollHeight) { key = ''; build(); } }
      const w = scene.clientWidth || 600, k = Math.min(1, (w - 16) / sc.box.width);
      fitEl.style.transform = `scale(${k})`;
      const time = ctx.time(), i = sc.lines.findIndex((l) => time >= l.start && time < l.start + l.dur), l = sc.lines[i];
      boxEl.hidden = !l;
      if (!l) { tag.textContent = time >= sc.total ? 'End' : ''; return; }
      const pages = plan[i], p = Math.max(0, pages.findLastIndex((pg) => time >= pg.start)), pg = pages[p];
      const shown = sc.box.cps > 0 ? Math.floor((time - pg.start) * sc.box.cps) : Infinity, chars = [...pg.text];
      say.textContent = chars.slice(0, shown).join('');
      who.textContent = l.name;
      who.style.color = l.color || '';
      face.style.background = l.image ? `center/cover url("${fileOf(l.image.replace(/["\\]/g, ''))}")` : l.color || '#666';
      face.textContent = l.image ? '' : firstLetter(l.name || '?');
      more.hidden = !(shown >= chars.length && p < pages.length - 1);
      cutb.hidden = !l.cut;
      cutb.textContent = l.cut ? `Cut: needs ${l.need} lines` : '';
      tag.textContent = `${sc.lang ? sc.lang.toUpperCase() + ' · ' : ''}${i + 1}/${sc.lines.length}${pages.length > 1 ? ` · page ${p + 1}/${pages.length}` : ''}`;
      const head = $('.rk-seq-head', strip);
      if (head) head.style.left = `${Math.min(100, (time / Math.max(0.01, sc.total)) * 100)}%`;
      strip.querySelectorAll('.rk-seq-beat').forEach((b, n) => b.classList.toggle('rk-on', n === i));
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); dlgLive.delete(relang); delete autoLen[ctx.option]; } };
  },
  // Sprite: a frame-by-frame animation from a sprite sheet, played on the shared clock at the option's frame rate and
  // frame order (a repeated number holds that frame), with a strip of the frames in play order (each with its picture;
  // click one to jump to it) and the loop's length against the baseline. Onion skin shows the frame before, faded.
  sprite(el, tokens, ctx) {
    // a sheet with every frame on it, or numbered pictures ("frames/coin_##.webp", listed at build in data.frames)
    let t = tokens, img = null, src = '', seq = [], key = '', g = null, list = null;
    const T = (k) => blockTok(el, t)(k);
    el.innerHTML = '<div class="rk-spr"><canvas></canvas><div class="rk-spr-strip"></div><div class="rk-seq-info"></div></div>';
    const cv = $('canvas', el), strip = $('.rk-spr-strip', el), info = $('.rk-seq-info', el);
    try { g = cv.getContext('2d'); } catch { g = null; }
    let [fw, fh] = String(el.dataset.frame || '32x32').split(/[x×,]/).map((n) => Math.max(1, +n || 32));
    const per = () => (list ? 1 : img?.naturalWidth ? Math.max(1, Math.floor(img.naturalWidth / fw)) : 1);
    const frames = () => (list ? list.length : 0) || +el.dataset.count || (img?.naturalWidth ? per() * Math.max(1, Math.floor(img.naturalHeight / fh)) : 0);
    const orderOf = (tk, n) => {
      const list = String(tk[`${el.dataset.use}-order`] ?? '').split(/[\s,_]+/).filter(Boolean).map(Number).filter((x) => Number.isInteger(x) && x >= 0);
      return list.length ? list : Array.from({ length: Math.max(1, n) }, (_, i) => i);
    };
    const fpsOf = (tk) => Math.max(1, +tk[`${el.dataset.use}-fps`] || 12);
    const build = () => {
      const s = fillText(String(T('sheet') ?? ''), t);
      if (s !== src) {
        src = s; img = null;
        list = Array.isArray(cfg.data?.frames?.[s]) ? cfg.data.frames[s].map((f) => { const im = new Image(); im.onload = () => { if (src !== s) return; poke(); if (!img) { img = im; fw = im.naturalWidth || fw; fh = im.naturalHeight || fh; key = ''; build(); } }; im.src = fileOf(f); return { im, f }; }) : null;
        if (s && !list) { const im = new Image(); im.onload = () => { if (src === s) { poke(); img = im; key = ''; build(); } }; im.src = fileOf(s); }
      }
      const n = frames(), fps = fpsOf(t);
      seq = orderOf(t, n);
      const bt = ctx.option === ctx.baseline().id ? null : ctx.baseline().tokens, base = bt ? orderOf(bt, n).length / fpsOf(bt) : null;
      const len = seq.length / fps;
      autoLen[ctx.option] = len;
      const k = JSON.stringify([seq, fps, n, src, !!img]);
      if (k === key) return;
      key = k;
      // the strip: one cell for each run of a frame in play order, as wide as the run; a held frame shows ×n
      const runs = [], th = 28 / fh, pr = per();
      for (const f of seq) { const r = runs[runs.length - 1]; if (r && r.f === f) r.n++; else runs.push({ f, n: 1 }); }
      // a long run of pictures gets one cell for every few frames, so each stays wide enough to press
      if (list && runs.length > 16) { const every = Math.ceil(seq.length / 16); runs.length = 0; for (let i = 0; i < seq.length; i += every) runs.push({ f: seq[i], n: Math.min(every, seq.length - i), some: true }); }
      let at = 0;
      if (!list) strip.style.setProperty('--sheet', `url("${fileOf(src.replace(/["\\]/g, ''))}")`);
      strip.innerHTML = runs.map((r) => {
        const pic = list ? (list[r.f] ? ` style="background:center/contain no-repeat url(&quot;${esc(fileOf(list[r.f].f))}&quot;)"` : '') : img ? ` style="background-image:var(--sheet);background-size:${img.naturalWidth * th}px ${img.naturalHeight * th}px;background-position:-${(r.f % pr) * fw * th}px -${Math.floor(r.f / pr) * fh * th}px"` : '';
        const c = `<button type="button" class="rk-spr-cell${n && r.f >= n ? ' rk-spr-bad' : ''}" data-control="seek" data-at="${at}" data-run="${r.n}" style="flex:${r.n} 1 0" title="${esc(`Frame ${r.f}${r.some ? ` and the ${r.n - 1} after it` : r.n > 1 ? `, held ${r.n} frames (${(r.n / fps).toFixed(2)} s)` : ''}${n && r.f >= n ? `: the sheet has only ${n} frames` : ''}`)}"><i${pic}></i>${r.f}${r.n > 1 && !r.some ? `<small>×${r.n}</small>` : ''}</button>`;
        at += r.n;
        return c;
      }).join('');
      $$('.rk-spr-cell', strip).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); ctx.focus?.(); ctx.pause?.(); ctx.seek?.((+b.dataset.at + 0.001) / fps); }));
      const d = base == null ? 0 : len - base, held = runs.filter((r) => r.n > 1 && !r.some).length, bad = runs.filter((r) => n && r.f >= n).length;
      info.textContent = `${seq.length} frames, ${len.toFixed(2)} s a loop at ${fps} fps${base != null && Math.abs(d) > 0.005 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} s against ${ctx.baseline().label})` : ''}${held ? ` · ${held} held` : ''}${n ? ` · ${list ? `${n} pictures` : `the sheet has ${n}`}` : ''}${bad ? ` · ${bad} ${list ? 'missing' : 'not in the sheet'}` : ''}`;
    };
    const draw = (f, x, y, dw, dh, flip) => {
      const pr = per();
      g.save();
      if (flip) { g.translate(x * 2 + dw, 0); g.scale(-1, 1); }
      if (list) { const im = list[f]?.im; if (im?.naturalWidth) g.drawImage(im, x, y, dw, dh); } else g.drawImage(img, (f % pr) * fw, Math.floor(f / pr) * fh, fw, fh, x, y, dw, dh);
      g.restore();
    };
    const frame = () => {
      nextFrame(frame, el);
      const fps = fpsOf(t), L = Math.max(1, seq.length), i = Math.floor(ctx.time() * fps + 1e-6) % L, f = seq[i] ?? 0;
      strip.querySelectorAll('.rk-spr-cell').forEach((b) => { const a = +b.dataset.at; b.classList.toggle('rk-on', i >= a && i < a + +b.dataset.run); });
      if (!g) return;
      const w = cv.clientWidth || 300, h = cv.clientHeight || 200;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.fillStyle = T('bg') || '#20242c';
      g.fillRect(0, 0, w, h);
      const sc = Math.max(list ? 0.02 : 0.25, Math.min(+T('scale') || 4, (h - 8) / fh, (w - 8) / fw)), dw = Math.round(fw * sc), dh = Math.round(fh * sc), x = Math.round((w - dw) / 2), y = Math.round((h - dh) / 2);
      cv._grid = { x, y, k: sc }; // for measuring in the sprite's own pixels
      if (T('ground') !== false && !list) { g.fillStyle = '#ffffff30'; g.fillRect(0, Math.round(y + dh - sc), w, Math.max(1, Math.round(sc / 2))); }
      if (img) {
        g.imageSmoothingEnabled = !!list || T('pixel') === false;
        const on = +T('onion') || 0, prev = seq[(i - 1 + L) % L];
        if (on > 0 && prev !== f) { g.globalAlpha = on * 0.6; draw(prev, x, y, dw, dh, T('flip')); g.globalAlpha = 1; }
        draw(f, x, y, dw, dh, T('flip'));
      }
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Shake: a screen shake at a hit on the shared clock, on a picture (or a stand-in scene): strength, roll, speed,
  // how it dies down, hit stop, flash and punch zoom, with a graph of the shake over the loop and how long it takes
  // to settle against the baseline.
  shake(el, tokens, ctx) {
    let t = tokens, v = {}, graphL = 0;
    el.innerHTML = '<div class="rk-shk"><div class="rk-shk-scene"><div class="rk-shk-pic"></div><i class="rk-shk-ring"></i><i class="rk-shk-flash"></i></div><div class="rk-shk-graph"><svg viewBox="0 0 400 40" preserveAspectRatio="none"><path></path></svg><i class="rk-seq-head"></i></div><div class="rk-seq-info"></div></div>';
    const pic = $('.rk-shk-pic', el), ring = $('.rk-shk-ring', el), flash = $('.rk-shk-flash', el), path = $('.rk-shk-graph path', el), head = $('.rk-shk-graph .rk-seq-head', el), info = $('.rk-seq-info', el);
    const valsOf = (tk) => Object.fromEntries(Object.keys(BLOCK_TOKENS.shake).map((k) => [k, tk[`${el.dataset.use}-${k}`]]));
    const len = (x) => (+x.at || 0) + (+x.hitstop || 0) / 1000 + (+x.decay || 0.35) + 0.6;
    const build = () => {
      v = valsOf(t);
      const img = el.dataset.image ? fillText(el.dataset.image, t) : '';
      pic.style.backgroundImage = img ? `url("${fileOf(img.replace(/["\\]/g, ''))}")` : '';
      pic.classList.toggle('rk-shk-stand', !img);
      autoLen[ctx.option] = len(v);
      // the graph: how far the picture is from rest over the loop, the hit stop shaded
      const L = graphL = Math.max(0.1, loopLen() || len(v)), pts = [];
      let peak = 0;
      for (let i = 0; i <= 200; i++) { const s = shakeAt(v, (i / 200) * L), m = Math.hypot(s.x, s.y); peak = Math.max(peak, m); pts.push([i * 2, m]); }
      const top = Math.max(peak, 1);
      path.setAttribute('d', 'M' + pts.map(([x, m]) => `${x},${(38 - (m / top) * 34).toFixed(1)}`).join('L'));
      const b = ctx.option === ctx.baseline().id ? null : valsOf(ctx.baseline().tokens), settle = (+v.hitstop || 0) / 1000 + (+v.decay || 0.35);
      const d = b ? settle - ((+b.hitstop || 0) / 1000 + (+b.decay || 0.35)) : 0;
      info.textContent = `Settles ${settle.toFixed(2)} s after the hit${b && Math.abs(d) > 0.005 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} s against ${ctx.baseline().label})` : ''} · up to ${Math.round(peak)} px${+v.rot ? ` and ${(+v.rot).toFixed(1)}°` : ''}${+v.hitstop ? ` · freezes ${Math.round(+v.hitstop)} ms` : ''}${+v.flash ? ' · flash' : ''}${+v.zoom ? ` · ${+v.zoom}% zoom` : ''}`;
    };
    const frame = () => {
      nextFrame(frame, el);
      const time = ctx.time(), s = shakeAt(v, time), w = pic.parentElement.clientWidth || 400, k = w / 640;
      pic.style.transform = `translate(${(s.x * k).toFixed(2)}px,${(s.y * k).toFixed(2)}px) rotate(${s.rot.toFixed(3)}deg) scale(${(s.zoom * 1.08).toFixed(4)})`;
      flash.style.opacity = s.flash.toFixed(3);
      // the hit: a ring that grows from the hit, held still during the hit stop
      const dt = time - (+v.at || 0) - (s.frozen ? Infinity : (+v.hitstop || 0) / 1000), r = s.frozen ? 0.05 : dt >= 0 && dt < 0.3 ? dt / 0.3 : -1;
      ring.style.opacity = r < 0 ? '0' : String(1 - r);
      ring.style.transform = `translate(-50%,-50%) scale(${0.2 + Math.max(0, r) * 1.6})`;
      const L = Math.max(0.1, loopLen() || len(v));
      if (Math.abs(L - graphL) > 0.001) build();
      head.style.left = `${Math.min(100, ((time % L) / L) * 100)}%`;
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Controls: a gamepad drawn with each action at its button (as Xbox, PlayStation or Switch), with the buttons that
  // carry two actions and the actions pressed together that need the same thumb.
  controls(el, tokens, ctx) {
    let t = tokens, pad = ['xbox', 'playstation', 'switch'].includes(el.dataset.pad) ? el.dataset.pad : 'xbox';
    const acts = (el.dataset.acts || '').split(/[\s,]+/).filter(Boolean), together = (el.dataset.together || '').split(/\s+/).filter(Boolean).map((x) => x.split('+'));
    const name = (a) => cfg.tokens?.[a]?.label || hum(a);
    const POS = { LT: [205, 52, 'l'], LB: [212, 88, 'l'], LS: [252, 168, 'l'], Select: [292, 150, 'l'], Up: [278, 214, 'l'], Left: [258, 234, 'l'], Down: [278, 254, 'l'], Right: [298, 234, 'l'],
      RT: [435, 52, 'r'], RB: [428, 88, 'r'], Y: [412, 140, 'r'], X: [388, 164, 'r'], B: [436, 164, 'r'], A: [412, 188, 'r'], Start: [348, 150, 'r'], RS: [388, 234, 'r'] };
    const GLYPH = { playstation: { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', LS: 'L3', RS: 'R3', Select: 'Share', Start: 'Options' },
      switch: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', LS: 'L', RS: 'R', Select: '−', Start: '+' } };
    const glyph = (b) => GLYPH[pad]?.[b] ?? ({ Up: '▲', Down: '▼', Left: '◀', Right: '▶', Select: 'View', Start: 'Menu' }[b] || b);
    el.innerHTML = '<div class="rk-pad"><svg viewBox="0 0 640 300"></svg><div class="rk-pad-bar"><span class="rk-pad-kind"></span><span class="rk-seq-info"></span></div></div>';
    const svg = $('svg', el), bar = $('.rk-pad-kind', el), info = $('.rk-seq-info', el);
    bar.innerHTML = ['xbox', 'playstation', 'switch'].map((k) => `<button type="button" data-pad="${k}">${{ xbox: 'Xbox', playstation: 'PlayStation', switch: 'Switch' }[k]}</button>`).join('');
    bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-pad]'); if (b) { pad = b.dataset.pad; build(); } });
    const build = () => {
      const binds = Object.fromEntries(acts.map((a) => [a, String(t[a] ?? 'none')])), r = padInfo(binds, together);
      const bad = new Set(r.clash.map(([b]) => b)), tight = new Set(r.thumb.flat());
      bar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pad === pad)));
      // labels down each side, in button order, spaced so they never overlap
      const side = (lr) => Object.entries(r.on).filter(([b]) => POS[b]?.[2] === lr).sort((p, q) => POS[p[0]][1] - POS[q[0]][1]);
      let out = '<path class="rk-pad-body" d="M200 110 C200 70 250 66 320 76 C390 66 440 70 440 110 L470 230 C480 280 430 290 400 250 L370 215 L270 215 L240 250 C210 290 160 280 170 230 Z"/>';
      for (const [b, [x, y]] of Object.entries(POS)) {
        const used = r.on[b], round = !/^(LT|RT|LB|RB|Select|Start)$/.test(b);
        out += round ? `<circle cx="${x}" cy="${y}" r="${/^(LS|RS)$/.test(b) ? 17 : 11}" class="rk-pad-btn${used ? ' rk-pad-used' : ''}${bad.has(b) ? ' rk-pad-bad' : ''}"/>` : `<rect x="${x - 18}" y="${y - 8}" width="36" height="16" rx="6" class="rk-pad-btn${used ? ' rk-pad-used' : ''}${bad.has(b) ? ' rk-pad-bad' : ''}"/>`;
        out += `<text x="${x}" y="${y + 4}" class="rk-pad-glyph">${esc(glyph(b))}</text>`;
      }
      for (const lr of ['l', 'r']) {
        let lastY = -99;
        for (const [b, as] of side(lr)) {
          const [x, y] = POS[b], ly = Math.max(y, lastY + 24), lx = lr === 'l' ? 150 : 490;
          lastY = ly;
          const warn = bad.has(b) || as.some((a) => tight.has(a));
          out += `<path class="rk-pad-lead" d="M${x + (lr === 'l' ? -14 : 14)} ${y} L${lx + (lr === 'l' ? 6 : -6)} ${ly}"/>`;
          out += `<text x="${lx}" y="${ly + 4}" text-anchor="${lr === 'l' ? 'end' : 'start'}" class="rk-pad-lbl${warn ? ' rk-pad-warn' : ''}">${esc(as.map(name).join(' + '))}</text>`;
        }
      }
      svg.innerHTML = out;
      const unbound = acts.filter((a) => binds[a] === 'none');
      const lines = [...r.clash.map(([b, as]) => `${as.map(name).join(' and ')} share ${glyph(b)}`), ...r.thumb.map(([a, b]) => `${name(a)} and ${name(b)} need the same thumb`), ...(unbound.length ? [`${unbound.map(name).join(', ')} unbound`] : [])];
      info.textContent = lines.length ? lines.join(' · ') : 'No button does two things, and every pair played together splits across both hands';
    };
    build();
    return { update(n) { t = n; build(); } };
  },
  // Camera: a side-scrolling camera following a hero on a set run through a drawn level, with the dead zone, a map of
  // the whole level with the view on it, and how far the hero gets from the middle and how long the camera drifts.
  camera(el, tokens, ctx) {
    let t = tokens, v = {};
    el.innerHTML = '<div class="rk-shk"><div class="rk-shk-scene"><canvas class="rk-cam"></canvas></div><div class="rk-seq-info"></div></div>';
    const cv = $('canvas', el), info = $('.rk-seq-info', el);
    let g = null;
    try { g = cv.getContext('2d'); } catch { g = null; }
    const valsOf = (tk) => Object.fromEntries(Object.keys(BLOCK_TOKENS.camera).map((k) => [k, tk[`${el.dataset.use}-${k}`]]));
    const L = CAM_LEVEL, endT = CAM_PATH[CAM_PATH.length - 1][0];
    const build = () => {
      v = valsOf(t);
      autoLen[ctx.option] = endT + 0.8;
      const s = camAt(v, endT), b = ctx.option === ctx.baseline().id ? null : camAt(valsOf(ctx.baseline().tokens), endT), d = b ? s.drift - b.drift : 0;
      info.textContent = `The hero gets ${Math.round(s.off)}% of the way to the edge${b && Math.abs(s.off - b.off) >= 1 ? ` (${Math.round(b.off)}% in ${ctx.baseline().label})` : ''} · ${s.drift > 0.78 ? 'the camera is still moving when the hero turns back' : s.drift > 0.02 ? `the camera keeps moving ${s.drift.toFixed(2)} s after the hero stops` : 'the camera stops with the hero'}${b && Math.abs(d) > 0.02 && s.drift <= 0.78 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} s against ${ctx.baseline().label})` : ''}`;
    };
    const draw = (c, k, ox, oy) => {
      // sky, far hills (slower), ground, platforms, coins
      c.fillStyle = '#9fc6ea'; c.fillRect(0, 0, cv.width, cv.height);
      c.fillStyle = '#7fae9a';
      for (let i = -1; i < 12; i++) { const hx = i * 420 - (ox * 0.5) % 420; c.beginPath(); c.ellipse((hx) * k + 0, (L.ground - oy) * k, 260 * k, 220 * k, 0, Math.PI, 0); c.fill(); }
      const X = (x) => (x - ox) * k, Y = (y) => (y - oy) * k;
      c.fillStyle = '#6b4a2f'; c.fillRect(X(0), Y(L.ground), L.w * k, (L.h - L.ground) * k);
      c.fillStyle = '#58b05a'; c.fillRect(X(0), Y(L.ground), L.w * k, 18 * k);
      for (const [px, py, pw] of L.plats) { c.fillStyle = '#7a5a3a'; c.fillRect(X(px), Y(py), pw * k, 34 * k); c.fillStyle = '#58b05a'; c.fillRect(X(px), Y(py), pw * k, 10 * k); }
      c.fillStyle = '#f2c94c';
      for (let i = 0; i < 14; i++) { c.beginPath(); c.arc(X(500 + i * 180), Y(i % 3 ? 720 : 560), 12 * k, 0, 6.29); c.fill(); }
      c.fillStyle = '#4a3a2a'; c.fillRect(X(2850), Y(560), 8 * k, 240 * k); c.fillStyle = '#e55'; c.fillRect(X(2858), Y(560), 60 * k, 40 * k);
    };
    const frame = () => {
      nextFrame(frame, el);
      if (!g) return;
      const w = Math.max(1, Math.round(cv.clientWidth || 400)), h = Math.max(1, Math.round(cv.clientHeight || 225));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const s = camAt(v, Math.min(ctx.time(), endT + 0.8), h / w), k = w / s.vw, ox = s.x - s.vw / 2, oy = s.y - s.vh / 2;
      draw(g, k, ox, oy);
      // the hero: a block with eyes on the side it faces
      const hx = (s.hx - ox) * k, hy = (s.hy - oy) * k;
      g.fillStyle = '#6c5ce7'; g.fillRect(hx - 22 * k, hy - 64 * k, 44 * k, 64 * k);
      g.fillStyle = '#fff'; g.fillRect(hx + (s.face > 0 ? 4 : -16) * k, hy - 52 * k, 10 * k, 12 * k);
      if (v.zone !== false && v.zone !== 'false') {
        g.strokeStyle = '#ffffffaa'; g.setLineDash([6, 5]); g.lineWidth = 1.5;
        const dw = (+v.dead || 0) / 100 * w, dh = (+v.vdead || 0) / 100 * h, fy = (+v.height || 0) / 100 * h;
        g.strokeRect(w / 2 - dw / 2, h / 2 - dh / 2 - fy, Math.max(1, dw), Math.max(1, dh)); g.setLineDash([]);
      }
      // the whole level, with the view on it
      const mw = Math.min(150, w * 0.3), mk = mw / L.w, mh = L.h * mk, mx = w - mw - 8, my = h - mh - 8;
      g.fillStyle = '#0b0d12cc'; g.fillRect(mx, my, mw, mh);
      g.fillStyle = '#58b05a'; g.fillRect(mx, my + L.ground * mk, mw, 2);
      for (const [px, py, pw] of L.plats) g.fillRect(mx + px * mk, my + py * mk, pw * mk, 2);
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(mx + ox * mk, my + oy * mk, s.vw * mk, s.vh * mk);
      g.fillStyle = '#b8a9ff'; g.fillRect(mx + s.hx * mk - 2, my + s.hy * mk - 5, 4, 5);
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Meter: a health bar taking a run of hits and a heal on the shared clock: the trail of what was lost, the flash, the
  // low color and pulse, with how long the trail shows after a hit.
  meter(el, tokens, ctx) {
    let t = tokens, v = {};
    el.innerHTML = '<div class="rk-shk"><div class="rk-shk-scene"><div class="rk-shk-pic"></div><div class="rk-mtr"><div class="rk-mtr-bar"><i class="rk-mtr-trail"></i><i class="rk-mtr-fill"></i><i class="rk-mtr-ticks"></i><i class="rk-mtr-flash"></i></div><b class="rk-mtr-num"></b></div></div><div class="rk-seq-info"></div></div>';
    const pic = $('.rk-shk-pic', el), bar = $('.rk-mtr-bar', el), fill = $('.rk-mtr-fill', el), trail = $('.rk-mtr-trail', el), ticks = $('.rk-mtr-ticks', el), flash = $('.rk-mtr-flash', el), num = $('.rk-mtr-num', el), info = $('.rk-seq-info', el);
    const valsOf = (tk) => Object.fromEntries(Object.keys(BLOCK_TOKENS.meter).map((k) => [k, tk[`${el.dataset.use}-${k}`]]));
    const shows = (x) => (+x.trail || 0) + (+x.drain || 0);
    const build = () => {
      v = valsOf(t);
      const img = el.dataset.image ? fillText(el.dataset.image, t) : '';
      pic.style.backgroundImage = img ? `url("${fileOf(img.replace(/["\\]/g, ''))}")` : '';
      pic.classList.toggle('rk-shk-stand', !img);
      autoLen[ctx.option] = 4;
      const k = Math.max(0.5, (el.clientWidth || 640) / 640), seg = Math.round(+v.segments || 0), col = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : d);
      Object.assign(bar.style, { width: `${(+v.width || 280) * k}px`, height: `${(+v.height || 12) * k}px`, borderRadius: `${(+v.radius || 0) * k}px`, background: col(v.bg, '#1b1f27'), border: `${(+v.border || 0) * k}px solid #0008` });
      trail.style.background = col(v['trail-color'], '#f2c94c');
      ticks.style.background = seg > 1 ? `repeating-linear-gradient(90deg, transparent 0 calc(${100 / seg}% - 2px), #000a calc(${100 / seg}% - 2px) ${100 / seg}%)` : 'none';
      const s = shows(v), b = ctx.option === ctx.baseline().id ? null : shows(valsOf(ctx.baseline().tokens));
      info.textContent = `${s > 0 ? `What a hit takes stays in view ${s.toFixed(2)} s` : 'What a hit takes vanishes at once'}${b != null && Math.abs(s - b) > 0.005 ? ` (${b > 0 ? `${b.toFixed(2)} s` : 'at once'} in ${ctx.baseline().label})` : ''} · low below ${Math.round(+v.low || 0)}%${v.pulse === true || v.pulse === 'true' ? ', pulsing' : ''}${+v.flash ? ' · flash' : ''}`;
    };
    const frame = () => {
      nextFrame(frame, el);
      const time = ctx.time(), m = meterAt(v, time), col = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : d);
      fill.style.width = `${m.hp.toFixed(2)}%`; trail.style.width = `${m.trail.toFixed(2)}%`;
      fill.style.background = m.low ? col(v['low-color'], '#e55353') : col(v.color, '#4cc38a');
      fill.style.opacity = m.low && (v.pulse === true || v.pulse === 'true') ? (0.65 + 0.35 * Math.cos(time * 9)).toFixed(3) : '1';
      flash.style.opacity = m.flash.toFixed(3);
      num.textContent = `${Math.round(m.hp)} / 100`;
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Popup: damage numbers popping over a target on the shared clock, with how many are on screen at once.
  popup(el, tokens, ctx) {
    let t = tokens, v = {};
    el.innerHTML = '<div class="rk-shk"><div class="rk-shk-scene rk-dmg"><div class="rk-shk-pic"></div><i class="rk-dmg-at"></i><div class="rk-dmg-layer"></div></div><div class="rk-seq-info"></div></div>';
    const pic = $('.rk-shk-pic', el), layer = $('.rk-dmg-layer', el), info = $('.rk-seq-info', el), spans = [];
    const valsOf = (tk) => Object.fromEntries(Object.keys(BLOCK_TOKENS.popup).map((k) => [k, tk[`${el.dataset.use}-${k}`]]));
    const most = (x) => Math.ceil(Math.max(0.1, +x.rate || 3) * Math.max(0.05, +x.life || 0.8));
    const build = () => {
      v = valsOf(t);
      const img = el.dataset.image ? fillText(el.dataset.image, t) : '';
      pic.style.backgroundImage = img ? `url("${fileOf(img.replace(/["\\]/g, ''))}")` : '';
      pic.classList.toggle('rk-shk-stand', !img);
      autoLen[ctx.option] = 3;
      const n = most(v), b = ctx.option === ctx.baseline().id ? null : most(valsOf(ctx.baseline().tokens));
      info.textContent = `Up to ${n} number${n === 1 ? '' : 's'} on screen at once${b != null && b !== n ? ` (${b} in ${ctx.baseline().label})` : ''} · each stays ${(+v.life || 0.8).toFixed(2)} s · ${(+v.rate || 3)} hits a second`;
    };
    const frame = () => {
      nextFrame(frame, el);
      const now = popupsAt(v, ctx.time()), w = layer.parentElement.clientWidth || 400, k = Math.max(0.4, w / 640);
      while (spans.length < now.length) { const sp = document.createElement('b'); layer.appendChild(sp); spans.push(sp); }
      spans.forEach((sp, i) => {
        const p = now[i];
        if (!p) { sp.style.display = 'none'; return; }
        const col = p.crit ? v.crit || '#ffd24a' : v.color || '#fff', o = +v.outline || 0;
        sp.style.cssText = `display:block;transform:translate(-50%,-50%) translate(${(p.x * k).toFixed(1)}px,${(p.y * k).toFixed(1)}px) scale(${p.s.toFixed(3)});opacity:${p.a.toFixed(3)};font-size:${((+v.size || 20) * k).toFixed(1)}px;color:${col};-webkit-text-stroke:${(o * 2 * k).toFixed(1)}px #14161c;paint-order:stroke fill`;
        sp.textContent = String(p.n) + (p.crit ? '!' : '');
      });
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Transition: one scene giving way to the next on the shared clock (dip to a color, cross-fade, wipe, closing
  // circle or push), with a strip of how hidden the screen is over the loop and how long the player sees nothing.
  transition(el, tokens, ctx) {
    let t = tokens, v = {}, graphL = 0;
    el.innerHTML = '<div class="rk-shk"><div class="rk-shk-scene rk-trn"><div class="rk-trn-a"><b>A</b></div><div class="rk-trn-b"><b>B</b></div><i class="rk-trn-cover"></i></div><div class="rk-shk-graph"><svg viewBox="0 0 400 40" preserveAspectRatio="none"><path></path></svg><i class="rk-seq-head"></i></div><div class="rk-seq-info"></div></div>';
    const A = $('.rk-trn-a', el), B = $('.rk-trn-b', el), cover = $('.rk-trn-cover', el), path = $('.rk-shk-graph path', el), head = $('.rk-shk-graph .rk-seq-head', el), info = $('.rk-seq-info', el);
    const valsOf = (tk) => Object.fromEntries(Object.keys(BLOCK_TOKENS.transition).map((k) => [k, tk[`${el.dataset.use}-${k}`]]));
    const pic = (n, key) => { const img = el.dataset[key] ? fillText(el.dataset[key], t) : ''; n.style.backgroundImage = img ? `url("${fileOf(img.replace(/["\\]/g, ''))}")` : ''; n.classList.toggle('rk-trn-stand', !img); };
    const build = () => {
      v = valsOf(t);
      pic(A, 'from'); pic(B, 'to');
      const s0 = transAt(v, 0);
      autoLen[ctx.option] = (+v.at || 0) + s0.len + 0.8;
      const L = graphL = Math.max(0.1, loopLen() || autoLen[ctx.option]), pts = [];
      for (let i = 0; i <= 200; i++) { const s = transAt(v, (i / 200) * L); pts.push([i * 2, v.style === 'fade' || v.style === 'slide' ? 1 - Math.abs(1 - 2 * s.mix) : s.cover]); }
      path.setAttribute('d', 'M' + pts.map(([x, m]) => `${x},${(38 - m * 34).toFixed(1)}`).join('L'));
      const b = ctx.option === ctx.baseline().id ? null : transAt(valsOf(ctx.baseline().tokens), 0), d = b ? s0.len - b.len : 0;
      info.textContent = `The change takes ${s0.len.toFixed(2)} s${b && Math.abs(d) > 0.005 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} s against ${ctx.baseline().label})` : ''} · ${s0.dark > 0.005 ? `the screen is hidden for ${s0.dark.toFixed(2)} s` : 'both scenes stay in view'}`;
    };
    const frame = () => {
      nextFrame(frame, el);
      const time = ctx.time(), s = transAt(v, time), sc = A.parentElement, w = sc.clientWidth || 400, h = sc.clientHeight || 225;
      const col = /^#[0-9a-f]{3,8}$/i.test(v.color || '') ? v.color : '#000000', soft = Math.max(0, +v.soft || 0), dir = v.dir || 'right';
      A.style.opacity = '1'; B.style.opacity = '1'; A.style.transform = B.style.transform = ''; cover.style.background = 'none';
      if (v.style === 'fade') { B.style.opacity = s.mix.toFixed(3); B.style.visibility = 'visible'; }
      else if (v.style === 'slide') {
        const ax = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }[dir] || [1, 0], k = (n) => `translate(${ax[0] * n * 100}%,${ax[1] * n * 100}%)`;
        B.style.visibility = 'visible'; A.style.transform = k(s.mix); B.style.transform = k(s.mix - 1);
      } else {
        B.style.visibility = s.to ? 'visible' : 'hidden';
        if (v.style === 'iris') {
          const R = Math.hypot(w, h) / 2 + soft, r = (1 - s.cover) * R;
          cover.style.background = s.cover <= 0 ? 'none' : `radial-gradient(circle at 50% 50%, transparent ${Math.max(0, r - soft).toFixed(1)}px, ${col} ${r.toFixed(1)}px)`;
        } else if (v.style === 'wipe') {
          const D = (dir === 'down' || dir === 'up' ? h : w) + soft, to = { right: 'to right', left: 'to left', down: 'to bottom', up: 'to top' }[dir] || 'to right';
          if (s.cover <= 0) cover.style.background = 'none';
          else if (s.phase <= 1) { const e = s.cover * D; cover.style.background = `linear-gradient(${to}, ${col} ${(e - soft).toFixed(1)}px, transparent ${e.toFixed(1)}px)`; }
          else if (s.phase === 2) cover.style.background = col;
          else { const e = (1 - s.cover) * D; cover.style.background = `linear-gradient(${to}, transparent ${(e - soft).toFixed(1)}px, ${col} ${e.toFixed(1)}px)`; }
        } else { cover.style.background = col; cover.style.opacity = s.cover.toFixed(3); }
        if (v.style !== 'dip') cover.style.opacity = '1';
      }
      if (v.style === 'fade' || v.style === 'slide') cover.style.opacity = '0';
      const L = Math.max(0.1, loopLen() || autoLen[ctx.option]);
      if (Math.abs(L - graphL) > 0.001) build();
      head.style.left = `${Math.min(100, ((time % L) / L) * 100)}%`;
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Map: a level layout from rows of characters, with the shortest route from S to E, what lies near it, and a walker
  // that takes the route at the panel's speed (tiles per second) on the shared clock.
  map(el, tokens, ctx) {
    let t = tokens, info = null, base = null;
    el.innerHTML = '<div class="rk-map"><canvas></canvas><div class="rk-map-info"></div><div class="rk-map-legend"></div></div>';
    const cv = $('canvas', el), g = cv.getContext('2d'), out = $('.rk-map-info', el), leg = $('.rk-map-legend', el);
    const near = +el.dataset.near || 2, speed = +el.dataset.speed || 0, showRoute = el.dataset.route !== 'false';
    const load = (tk) => {
      const name = fillText(el.dataset.map || '', tk), entry = cfg.data?.maps?.[name] ?? cfg.data?.[name];
      if (!entry) return null;
      const rows = Array.isArray(entry) ? entry : entry.rows, lg = { ...(cfg.data?.legend || {}), ...(entry.legend || {}) };
      for (const [c, v] of Object.entries(lg)) if (v && typeof v.color === 'string') lg[c] = { ...v, color: fillText(v.color, tk) };
      return { name, ...mapInfo(rows, lg, near) };
    };
    const build = () => {
      info = load(t);
      base = ctx.option === ctx.baseline().id ? null : load(ctx.baseline().tokens);
      if (!info) { out.textContent = `No map "${fillText(el.dataset.map || '', t)}" in config data`; leg.innerHTML = ''; return; }
      if (speed > 0 && info.steps) autoLen[ctx.option] = info.steps / speed + 1;
      const cmp = (a, b, unit) => (base && b != null && a !== b ? ` (${a > b ? '+' : '−'}${Math.abs(a - b)}${unit} against ${ctx.baseline().label})` : '');
      const parts = [info.steps == null ? 'No route from S to E' : `Route ${info.steps} tiles${cmp(info.steps, base?.steps, '')}`];
      if (info.steps != null && speed > 0) parts.push(`about ${(info.steps / speed).toFixed(1)} s to walk`);
      if (info.counts.e) parts.push(`${info.onRoute} of ${info.counts.e} enemies near the route${cmp(info.onRoute, base?.onRoute, '')}`);
      out.textContent = parts.join(' · ');
      const shown = Object.keys(info.counts).filter((c) => info.legend[c]);
      leg.innerHTML = ['#', ...shown].map((c) => `<span><i style="background:${esc(info.legend[c].color)}"></i>${esc(info.legend[c].label || c)}${info.counts[c] ? ` ${info.counts[c]}` : ''}</span>`).join('');
    };
    const frame = () => {
      nextFrame(frame, el);
      if (!g || !info) return;
      const w = cv.clientWidth || 300, h = cv.clientHeight || 200;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const s = Math.max(2, Math.floor(Math.min(w / info.W, h / info.H))), ox = Math.floor((w - s * info.W) / 2), oy = Math.floor((h - s * info.H) / 2);
      const floor = info.legend['.'].color;
      g.clearRect(0, 0, w, h);
      info.grid.forEach((row, y) => [...row.padEnd(info.W, '#')].forEach((c, x) => {
        const d = info.legend[c] || info.legend['.'];
        g.fillStyle = d.solid || c === '.' || c === ' ' || c === '#' ? d.color : floor;
        g.fillRect(ox + x * s, oy + y * s, s, s);
        if (!d.solid && c !== '.' && c !== ' ') { g.fillStyle = d.color; g.beginPath(); g.arc(ox + (x + 0.5) * s, oy + (y + 0.5) * s, s * 0.32, 0, Math.PI * 2); g.fill(); }
      }));
      if (info.route && showRoute) {
        g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1.5, s * 0.14); g.lineJoin = g.lineCap = 'round'; g.setLineDash([s * 0.3, s * 0.25]);
        g.beginPath(); info.route.forEach(([x, y], n) => g[n ? 'lineTo' : 'moveTo'](ox + (x + 0.5) * s, oy + (y + 0.5) * s)); g.stroke(); g.setLineDash([]);
        if (speed > 0) {
          const f = Math.min(info.route.length - 1, ctx.time() * speed), n = Math.floor(f), a = info.route[n], b = info.route[Math.min(n + 1, info.route.length - 1)], k = f - n;
          g.fillStyle = '#fff'; g.beginPath(); g.arc(ox + (a[0] + (b[0] - a[0]) * k + 0.5) * s, oy + (a[1] + (b[1] - a[1]) * k + 0.5) * s, s * 0.28, 0, Math.PI * 2); g.fill();
        }
      }
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Music: a four-bar loop written from the tokens (key, scale, chords, tempo, layers), played in step with the shared
  // clock on the option in focus, and drawn as a step grid of the bar that is playing.
  // Model: a 3D model built into the page (OBJ text in config data.models), on a turntable in step with the shared
  // clock, or a glTF model with its pictures, playing one of its animations. Drag to turn it (every option turns
  // together), wheel to zoom. WebGL, with a flat-shaded 2D fallback.
  model(el, tokens, ctx) {
    let t = tokens, mesh = null, baseMesh = null, gl = null, prog = null, bufs = null, wireBuf = null, g2 = null, soft = null;
    el.innerHTML = '<div class="rk-model"><canvas></canvas><div class="rk-model-info"></div></div>';
    const cv = $('canvas', el), out = $('.rk-model-info', el);
    const tok = (k) => blockTok(el, t)(k);
    const loadMesh = (name) => meshOf(cfg.data?.models?.[name]);
    const places = {}; // where the shader's inputs are: asking the card each time makes it wait
    let clip = null, posed = -1, loaded = '', baseLoaded = '', infoSize = 13, texs = new Map(); // the animation, the time the shape stands at, and the pictures on the card
    try { gl = cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: true }) || null; } catch { gl = null; }
    if (gl) {
      try {
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader'); return s; };
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec3 p;attribute vec3 n;attribute float m;attribute vec2 uv;attribute vec4 vc;uniform mat4 mvp;uniform mat3 rot;varying vec3 vn;varying float vm;varying vec2 vu;varying vec4 vk;void main(){vn=rot*n;vm=m;vu=uv;vk=vc;gl_Position=mvp*vec4(p,1.0);}'));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 vn;varying float vm;uniform vec3 c0;uniform vec3 c1;uniform vec3 c2;uniform vec3 L;uniform float amb;uniform float shine;uniform float wire;varying highp vec2 vu;varying vec4 vk;uniform sampler2D tx;uniform float pic;uniform float cut;uniform float alpha;uniform float two;uniform float look;void main(){vec3 c=vm<0.5?c0:vm<1.5?c1:c2;if(wire>0.5){gl_FragColor=vec4(0.05,0.05,0.07,1.0);return;}float a=alpha*vk.a;c*=vk.rgb;if(pic>0.5){vec4 t=texture2D(tx,vu);c*=t.rgb;a*=t.a;}if(cut>0.0&&a<cut)discard;if(cut>=0.0)a=1.0;if(look>1.5){vec2 g=floor(vu*8.0);float k=mod(g.x+g.y,2.0);c=mix(vec3(0.20,0.46,0.74),vec3(0.94,0.74,0.32),k);a=1.0;}else if(look>0.5){c=vec3(0.74);a=1.0;}vec3 N=normalize(vn);if(two>0.5&&N.z<0.0)N=-N;float d=max(dot(N,L),0.0);vec3 H=normalize(L+vec3(0.0,0.0,1.0));float s=pow(max(dot(N,H),0.0),8.0+shine*80.0)*shine;gl_FragColor=vec4(c*(amb+(1.0-amb)*d)+vec3(s),a);}'));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      } catch { gl = null; }
    }
    if (!gl) try { g2 = cv.getContext('2d'); } catch { g2 = null; }
    const upload = () => {
      if (!gl && g2) for (const b of mesh?.batches || []) if (b.mat.pic && !texs.has(b.mat)) picture(b.mat);
      if (!gl || !mesh) return;
      const flat = tok('flat') !== false && tok('flat') !== 'false';
      const mk = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); return b; };
      if (bufs) for (const b of Object.values(bufs)) gl.deleteBuffer(b);
      bufs = { p: mk(mesh.pos), n: mk(flat ? mesh.flatN : mesh.smoothN), m: mk(mesh.mat), ...(mesh.uv ? { uv: mk(mesh.uv), vc: mk(mesh.vc) } : {}) };
      if (wireBuf) gl.deleteBuffer(wireBuf);
      wireBuf = mk(mesh.lines);
      for (const b of mesh.batches || []) if (b.mat.pic && !texs.has(b.mat)) picture(b.mat);
    };
    // a material's picture, on the graphics card once it has loaded (a repeating one needs sides that are powers of two)
    const picture = (m) => {
      texs.set(m, null);
      const im = new Image();
      im.onload = () => {
        poke();
        if (!gl) { // the preview without WebGL reads the picture's pixels
          try { const c = document.createElement('canvas'), w = Math.min(512, im.width), h = Math.min(512, im.height); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h); texs.set(m, { w, h, data: g.getImageData(0, 0, w, h).data }); } catch {}
          return;
        }
        if (gl.isContextLost?.()) return;
        const p2 = (n) => Math.min(2048, 2 ** Math.ceil(Math.log2(n))), w = m.clampS && m.clampT ? Math.min(2048, im.width) : p2(im.width), h = m.clampS && m.clampT ? Math.min(2048, im.height) : p2(im.height);
        let from = im;
        if (w !== im.width || h !== im.height) { from = document.createElement('canvas'); from.width = w; from.height = h; const g = from.getContext('2d'); g.imageSmoothingEnabled = !m.near; g.drawImage(im, 0, 0, w, h); }
        const tx = gl.createTexture(), pot = p2(w) === w && p2(h) === h;
        gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
        if (pot && !m.near) gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, m.near ? gl.NEAREST : pot ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, m.near ? gl.NEAREST : gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, m.clampS ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, m.clampT ? gl.CLAMP_TO_EDGE : gl.REPEAT);
        texs.set(m, tx);
      };
      im.src = m.pic;
    };
    // where the animation is now, and the shape moved there
    const clipTime = () => (clip ? loopTime() * Math.max(0.01, +tok('clip-speed') || 1) : 0);
    const move = () => {
      if (!clip) return;
      const at = clipTime();
      if (Math.abs(at - posed) < 1e-4) return;
      posed = at;
      mesh.pose(clip.name, at);
      if (!gl || !bufs) return;
      const put = (b, arr) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW); };
      put(bufs.p, mesh.pos); put(bufs.n, tok('flat') !== false && tok('flat') !== 'false' ? mesh.flatN : mesh.smoothN);
      if (wired()) put(wireBuf, mesh.lines);
    };
    const wired = () => tok('wire') === true || tok('wire') === 'true' || S.check === 'wire';
    const build = () => {
      const name = String(tok('mesh') || Object.keys(cfg.data?.models || {})[0] || '');
      const bt = ctx.baseline().tokens, bk = el.dataset.use;
      if (loaded !== name || !mesh) { mesh = loadMesh(name); loaded = name; }
      const bn = String(bt[`${bk}-mesh`] || '');
      if (ctx.option === ctx.baseline().id) baseMesh = null; else if (baseLoaded !== bn) { baseMesh = loadMesh(bn); baseLoaded = bn; }
      if (mesh?.error) { out.textContent = `The model "${name}" can't be shown: ${mesh.error}`; mesh = null; return; }
      const want = String(tok('clip') || 'none'), spin = +tok('spin'), speed = Math.max(0.01, +tok('clip-speed') || 1);
      clip = want === 'none' ? null : mesh?.clips?.find((x) => x.name === want && x.len > 0) || null;
      posed = -1;
      if (mesh?.pose && !clip) mesh.pose(mesh.clips.some((x) => x.name === want) ? want : '', 0);
      // the page's loop: a whole turn, and as many whole steps of the animation as fit in four seconds or more
      const one = clip ? clip.len / speed : 0, turn = spin > 0 ? 360 / spin : 0;
      if (one || turn) autoLen[ctx.option] = Math.max(turn ? Math.max(1.5, turn) : 0, one ? one * Math.ceil(4 / one) : 0) - 0.5; else delete autoLen[ctx.option];
      if (!mesh) { out.textContent = `No model "${name}" in config data.models`; return; }
      const cmp = (a, b) => (baseMesh && a !== b ? ` (${a > b ? '+' : '−'}${Math.abs(a - b).toLocaleString('en-US')} against ${ctx.baseline().label})` : '');
      const slotLabel = (i) => cfg.tokens[`${el.dataset.use}-${['color', 'color-2', 'color-3'][i]}`]?.label || `color ${i + 1}`;
      // the color rows are named after the materials; say which row a material uses only where the name doesn't already
      const mats = mesh.mats.filter(([m, i]) => !slotLabel(i).toLowerCase().startsWith(hum(m).toLowerCase())).map(([m, i]) => `${m} uses ${slotLabel(i)}`).join(', ');
      let steps = '';
      if (tok('clip') != null) {
        const bc = baseMesh?.clips?.find((x) => x.name === String(bt[`${bk}-clip`])), was = bc ? bc.len / Math.max(0.01, +bt[`${bk}-clip-speed`] || 1) : 0, by = clip && was ? one - was : 0;
        steps = clip ? ` · ${clip.name}, ${one.toFixed(2)} s a loop${Math.abs(by) >= 0.005 ? ` (${by > 0 ? '+' : '−'}${Math.abs(by).toFixed(2)} s against ${ctx.baseline().label})` : ''}` : want === 'none' ? ' · no animation' : mesh.clips?.some((x) => x.name === want) ? ` · ${want}` : ` · this model has no "${want}" animation`;
      }
      out.textContent = `${mesh.tris.toLocaleString('en-US')} triangles${cmp(mesh.tris, baseMesh?.tris)} · ${mesh.verts.toLocaleString('en-US')} vertices${cmp(mesh.verts, baseMesh?.verts)}${mats ? ` · ${mats}` : ''}${steps}${gl || !g2 ? '' : ' · flat preview (no WebGL here)'}`;
      upload();
    };
    // the camera: turned by the clock, plus what the developer dragged (shared by every model on the page)
    const view = () => {
      const yaw = (modelSpinTime() * +tok('spin') + MODEL_VIEW.yaw) * Math.PI / 180, pitch = (+tok('tilt') + MODEL_VIEW.pitch) * Math.PI / 180;
      return { yaw, pitch, zoom: +tok('zoom') * MODEL_VIEW.zoom };
    };
    const rotM = (yaw, pitch) => { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      return [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]; }; // column-major 3x3: pitch(x) * yaw(y)
    const lightDir = () => { const a = +tok('light') * Math.PI / 180, h = +tok('height') * Math.PI / 180; return [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)]; };
    const frame = () => {
      nextFrame(frame, el);
      const stg = el.closest('.rk-stage');
      if (stg && mesh) { move(); modelMarks(stg); }
      const shown = cv.getBoundingClientRect().width / (cv.clientWidth || 1), fs = Math.round(13 * clamp(1 / (shown || 1), 1, 2.8)); // the line under it stays readable when the picture is small
      if (fs !== infoSize) { infoSize = fs; out.style.fontSize = `${fs}px`; }
      const w = cv.clientWidth || 300, h = cv.clientHeight || 200, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const bg = hexRgb(tok('bg') || '#20242c').map((c) => c / 255), cols = [tok('color'), tok('color-2'), tok('color-3')].map((c) => hexRgb(c || '#999').map((x) => x / 255));
      move();
      const { yaw, pitch, zoom } = view(), R = rotM(yaw, pitch), asp = cv.width / cv.height, s = 0.8 * zoom, look = S.check === 'uv' ? 2 : S.check === 'clay' || S.check === 'wire' ? 1 : 0;
      if (gl && mesh && bufs) {
        gl.viewport(0, 0, cv.width, cv.height);
        gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(prog);
        const sx = asp >= 1 ? s / asp : s, sy = asp >= 1 ? s : s * asp;
        // orthographic-ish with a little depth for the depth test; z flipped so +z faces the camera
        const mvp = [R[0] * sx, R[1] * sy, -R[2] * 0.5, 0, R[3] * sx, R[4] * sy, -R[5] * 0.5, 0, R[6] * sx, R[7] * sy, -R[8] * 0.5, 0, 0, 0, 0, 1];
        const U = (n) => (n in places ? places[n] : (places[n] = gl.getUniformLocation(prog, n))), A = (n) => places['a:' + n] ?? (places['a:' + n] = gl.getAttribLocation(prog, n));
        gl.uniformMatrix4fv(U('mvp'), false, mvp); gl.uniformMatrix3fv(U('rot'), false, R);
        gl.uniform3fv(U('c0'), cols[0]); gl.uniform3fv(U('c1'), cols[1]); gl.uniform3fv(U('c2'), cols[2]);
        gl.uniform3fv(U('L'), lightDir()); gl.uniform1f(U('amb'), +tok('ambient')); gl.uniform1f(U('shine'), +tok('shine'));
        const attr = (n, b, size) => { const a = A(n); if (a < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 0, 0); };
        attr('p', bufs.p, 3); attr('n', bufs.n, 3); attr('m', bufs.m, 1);
        gl.uniform1f(U('wire'), 0); gl.uniform1f(U('two'), mesh.batches ? 1 : 0); gl.uniform1f(U('look'), look);
        gl.uniform1f(U('pic'), 0); gl.uniform1f(U('cut'), 0); gl.uniform1f(U('alpha'), 1); gl.uniform1i(U('tx'), 0);
        const fixed = (n, v) => { const a = A(n); if (a >= 0) { gl.disableVertexAttribArray(a); gl.vertexAttrib4fv(a, v); } };
        if (!mesh.batches) { fixed('uv', [0, 0, 0, 1]); fixed('vc', [1, 1, 1, 1]); gl.drawArrays(gl.TRIANGLES, 0, mesh.tris * 3); }
        else {
          attr('uv', bufs.uv, 2); attr('vc', bufs.vc, 4);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          for (const b of mesh.batches) {
            const m = b.mat, c = b.slot < 3 ? cols[b.slot] : hexRgb(m.color).map((x) => x / 255), t = b.uv && texs.get(m), see = m.blend && !look;
            for (const u of ['c0', 'c1', 'c2']) gl.uniform3fv(U(u), c);
            gl.uniform1f(U('look'), look === 2 && !b.uv ? 1 : look);
            gl.uniform1f(U('cut'), m.blend ? -1 : m.cut); gl.uniform1f(U('alpha'), m.alpha); gl.uniform1f(U('pic'), t ? 1 : 0);
            if (t) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); }
            if (see) { gl.enable(gl.BLEND); gl.depthMask(false); }
            gl.drawArrays(gl.TRIANGLES, b.first, b.count);
            if (see) { gl.disable(gl.BLEND); gl.depthMask(true); }
          }
        }
        if (wired()) {
          gl.uniform1f(U('wire'), 1);
          attr('p', wireBuf, 3);
          const a = A('n'); if (a >= 0) gl.disableVertexAttribArray(a);
          for (const x of ['m', 'uv', 'vc']) { const b = A(x); if (b >= 0) gl.disableVertexAttribArray(b); }
          gl.depthFunc(gl.LEQUAL);
          gl.drawArrays(gl.LINES, 0, mesh.lines.length / 3);
          gl.depthFunc(gl.LESS);
        }
      } else if (g2 && mesh) {
        // No WebGL: a small software renderer with a depth buffer, so bands and studs on a surface stay in front of it.
        const W2 = cv.width, H2 = cv.height, k = Math.min(W2, H2) / 2 * s, L = lightDir(), amb = +tok('ambient');
        if (!soft || soft.w !== W2 || soft.h !== H2) {
          soft = { w: W2, h: H2, z: new Float32Array(W2 * H2) };
          try { soft.img = g2.createImageData(W2, H2); } catch { soft.img = null; }
        }
        const img = soft.img;
        if (!img) return;
        const px = img.data, zb = soft.z, B = bg.map((c) => Math.round(c * 255));
        for (let p = 0, q = 0; p < zb.length; p++, q += 4) { zb[p] = -Infinity; px[q] = B[0]; px[q + 1] = B[1]; px[q + 2] = B[2]; px[q + 3] = 255; }
        const P = mesh.pos, N = mesh.flatN, wire = wired(), batchAt = (f) => mesh.batches?.find((b) => f * 3 < b.first + b.count);
        let bt = null;
        const tr = (i) => [W2 / 2 + (R[0] * P[i] + R[3] * P[i + 1] + R[6] * P[i + 2]) * k, H2 / 2 - (R[1] * P[i] + R[4] * P[i + 1] + R[7] * P[i + 2]) * k, R[2] * P[i] + R[5] * P[i + 1] + R[8] * P[i + 2]];
        for (let f = 0; f < mesh.tris; f++) {
          const i = f * 9, nz = R[2] * N[i] + R[5] * N[i + 1] + R[8] * N[i + 2];
          if (nz < 0 && !mesh.batches) continue;
          const sg = nz < 0 ? -1 : 1; // a part seen from behind is lit as if it faced you
          if (mesh.batches && (!bt || i / 3 >= bt.first + bt.count)) bt = batchAt(f);
          const a = tr(i), b = tr(i + 3), c = tr(i + 6);
          const nx = R[0] * N[i] + R[3] * N[i + 1] + R[6] * N[i + 2], ny = R[1] * N[i] + R[4] * N[i + 1] + R[7] * N[i + 2];
          const d = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) * sg), lit = amb + (1 - amb) * d, col = look ? [0.74, 0.74, 0.74] : bt && bt.slot > 2 ? hexRgb(bt.mat.color).map((x) => x / 255) : cols[Math.min(2, mesh.mat[f * 3])];
          const cr = Math.round(255 * Math.min(1, col[0] * lit)), cg = Math.round(255 * Math.min(1, col[1] * lit)), cb = Math.round(255 * Math.min(1, col[2] * lit));
          const U2 = mesh.uv, tex = !bt?.uv ? null : look === 2 ? {} : look ? null : texs.get(bt.mat) || null, cutAt = bt?.mat.cut ? bt.mat.cut * 255 : 0;
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
          if (Math.abs(area) < 1e-9) continue;
          const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W2 - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
          const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H2 - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const X = x + 0.5, Y = y + 0.5;
            const w0 = ((b[0] - X) * (c[1] - Y) - (b[1] - Y) * (c[0] - X)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X)) / area, w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            const z = w0 * a[2] + w1 * b[2] + w2 * c[2], p = y * W2 + x;
            if (z <= zb[p]) continue;
            const zWas = zb[p];
            zb[p] = z;
            let tr0 = cr, tg0 = cg, tb0 = cb;
            if (tex) { // the picture under this pixel, or the checker
              const o = f * 6, u = w0 * U2[o] + w1 * U2[o + 2] + w2 * U2[o + 4], v = w0 * U2[o + 1] + w1 * U2[o + 3] + w2 * U2[o + 5];
              if (tex.data) { const at = (Math.floor((v - Math.floor(v)) * tex.h) * tex.w + Math.floor((u - Math.floor(u)) * tex.w)) * 4; if (cutAt && tex.data[at + 3] < cutAt) { zb[p] = zWas; continue; } tr0 = cr * tex.data[at] / 255; tg0 = cg * tex.data[at + 1] / 255; tb0 = cb * tex.data[at + 2] / 255; }
              else { const k2 = (Math.floor(u * 8) + Math.floor(v * 8)) & 1; tr0 = 255 * lit * (k2 ? 0.94 : 0.2); tg0 = 255 * lit * (k2 ? 0.74 : 0.46); tb0 = 255 * lit * (k2 ? 0.32 : 0.74); }
            }
            const edge = wire && Math.min(w0, w1, w2) * Math.abs(area) / Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])) < 0.6;
            const q = p * 4;
            px[q] = edge ? 13 : tr0; px[q + 1] = edge ? 13 : tg0; px[q + 2] = edge ? 18 : tb0;
          }
        }
        g2.putImageData(img, 0, 0);
      }
    };
    // drag to turn, wheel to zoom: in the Look tool, and on every model at once so the options stay comparable
    let drag = null;
    // the models stop turning by themselves while you do, and start again a few seconds after you let go
    cv.addEventListener('pointerdown', (e) => { modelHold(true); drag = { x: e.clientX, y: e.clientY, yaw: MODEL_VIEW.yaw, pitch: MODEL_VIEW.pitch }; try { cv.setPointerCapture(e.pointerId); } catch {} });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; poke(); MODEL_VIEW.yaw = drag.yaw + (e.clientX - drag.x) * 0.5; MODEL_VIEW.pitch = Math.max(-80, Math.min(80, drag.pitch + (e.clientY - drag.y) * 0.4)); });
    const end = () => { if (drag) modelHold(false); drag = null; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); poke(); modelHold(false); MODEL_VIEW.zoom = Math.max(0.3, Math.min(4, MODEL_VIEW.zoom * Math.exp(-e.deltaY * 0.001))); }, { passive: false });
    // for notes on the model: what is under a point of the picture, where a spot is now, and turning to an angle
    const flatView = () => { const { yaw, pitch, zoom } = view(); return { R: rotM(yaw, pitch), k: Math.min(cv.clientWidth || 300, cv.clientHeight || 200) / 2 * 0.8 * zoom, w: cv.clientWidth || 300, h: cv.clientHeight || 200 }; };
    const cast = (x, y) => { // the nearest triangle under a point in turned model units
      const { R } = flatView(), P = mesh.pos, X = new Float32Array(9);
      let best = null;
      for (let f = 0; f < mesh.tris; f++) {
        for (let c = 0; c < 3; c++) { const i = f * 9 + c * 3; X[c * 3] = R[0] * P[i] + R[3] * P[i + 1] + R[6] * P[i + 2]; X[c * 3 + 1] = R[1] * P[i] + R[4] * P[i + 1] + R[7] * P[i + 2]; X[c * 3 + 2] = R[2] * P[i] + R[5] * P[i + 1] + R[8] * P[i + 2]; }
        const ar = (X[3] - X[0]) * (X[7] - X[1]) - (X[4] - X[1]) * (X[6] - X[0]);
        if (Math.abs(ar) < 1e-12) continue;
        const v = ((x - X[0]) * (X[7] - X[1]) - (y - X[1]) * (X[6] - X[0])) / ar, w = ((X[3] - X[0]) * (y - X[1]) - (X[4] - X[1]) * (x - X[0])) / ar;
        if (v < -1e-4 || w < -1e-4 || v + w > 1.0001) continue;
        const z = (1 - v - w) * X[2] + v * X[5] + w * X[8];
        if (!best || z > best.z) best = { f, v, w, z };
      }
      return best;
    };
    const spotOf = (a) => { // where a kept spot is in the model now: on its triangle when the mesh is the same, else where it was
      const P = mesh.pos, [f, v, w] = a.tri || [], i = f * 9;
      if (a.tri && a.mesh === loaded && f < mesh.tris) return [0, 1, 2].map((c) => (1 - v - w) * P[i + c] + v * P[i + 3 + c] + w * P[i + 6 + c]);
      return a.point.map((x, c) => (x - mesh.centre[c]) / mesh.scale);
    };
    let seen = { key: '', at: new Map() };
    el.firstChild._m = {
      what: () => ({ mesh: loaded, ...(clip ? { clip: clip.name } : {}) }),
      view: () => { const v = view(); return { yaw: r2(deg(v.yaw * 180 / Math.PI)), pitch: r2(v.pitch * 180 / Math.PI), zoom: r2(v.zoom) }; },
      box: (st) => { const r = cv.getBoundingClientRect(), b = st.getBoundingClientRect(), s = +st.dataset.scale || 1; return { x: (r.left - b.left) / s, y: (r.top - b.top) / s, w: r.width / s, h: r.height / s }; },
      pick: (x, y) => {
        if (!mesh) return null;
        const { k, w, h } = flatView(), hit = cast((x - w / 2) / k, (h / 2 - y) / k);
        if (!hit) return null;
        const p = mesh.prims?.[mesh.tri[hit.f]], name = p ? p.mat.name : mesh.names?.[hit.f], tri = [hit.f, Math.round(hit.v * 1e4) / 1e4, Math.round(hit.w * 1e4) / 1e4];
        return { ...(p ? { part: p.name } : {}), ...(name ? { material: name } : {}), point: spotOf({ tri, mesh: loaded }).map((q, c) => Math.round((q * mesh.scale + mesh.centre[c]) * 1e4) / 1e4), tri };
      },
      where: (a) => {
        if (!mesh) return null;
        const { R, k, w, h } = flatView(), q = spotOf(a), x = R[0] * q[0] + R[3] * q[1] + R[6] * q[2], y = R[1] * q[0] + R[4] * q[1] + R[7] * q[2], z = R[2] * q[0] + R[5] * q[1] + R[8] * q[2];
        // whether something is in front of it: worked out again only when the model has turned or moved
        const key = [...R.map((n) => n.toFixed(2)), posed.toFixed(1)].join(), id = `${a.tri || a.point}`;
        if (seen.key !== key) seen = { key, at: new Map() };
        if (!seen.at.has(id)) { const c = cast(x, y); seen.at.set(id, !!c && c.z > z + 0.02); }
        return { x: w / 2 + x * k, y: h / 2 - y * k, behind: seen.at.get(id) };
      },
      turnTo: (v) => { poke(); modelHold(false); MODEL_VIEW.yaw = v.yaw - modelSpinTime() * +tok('spin'); MODEL_VIEW.pitch = v.pitch - +tok('tilt'); MODEL_VIEW.zoom = v.zoom / +tok('zoom'); MODEL_SPIN.until = performance.now() + 20000; },
    };
    build();
    nextFrame(frame, el);
    return { update(n) { t = n; build(); }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; gl?.getExtension('WEBGL_lose_context')?.loseContext(); } };
  },
  // Sound: a recording drawn as a waveform on the page's clock. Only the option in focus is heard, so switching options
  // goes on from the same moment. Press the waveform to go there, drag along it to loop a stretch.
  sound(el, tokens, ctx) {
    let t = tokens, src = null, amp = null, from = 0, at0 = 0, rate = 1, sig = '', fs = 0, drag = null;
    const use = el.dataset.use, name = el.dataset.label || hum(use || 'sound'), tok = (k) => t[`${use}-${k}`];
    el.innerHTML = `<div class="rk-sound"><div class="rk-sound-head"><b>${esc(name)}</b><button type="button" class="rk-sound-match" data-control="match" title="Play every option as loud as the quietest one, since a louder sound tends to seem better">Match loudness</button></div><canvas data-control="wave" aria-label="Waveform: press to go there, drag to loop a stretch"></canvas><div class="rk-sound-info"></div></div>`;
    const box = el.firstChild, cv = $('canvas', el), out = $('.rk-sound-info', el), mb = $('.rk-sound-match', el);
    const mine = () => soundOf(String(tok('sound') ?? '')), speed = () => clamp(+tok('rate') || 1, 0.1, 8), secs = () => { const s = mine(); return s.buf ? s.len / speed() : 0; };
    const matchBy = (tk = t) => { if (!soundMatch) return 0; const all = S.opts.map((o) => soundLoud(o.tokens, use)).filter((x) => x != null && x > -70), me = soundLoud(tk, use); return all.length && me != null ? Math.min(0, Math.min(...all) - me) : 0; };
    // quiet sounds are drawn taller, every option by the same amount, so a louder one still looks louder
    const tall = () => clamp(10 ** (-Math.max(...S.opts.map((o) => { const q = soundOf(String(o.tokens[`${use}-sound`] ?? '')); return q.buf ? q.peak + (+o.tokens[`${use}-gain`] || 0) + matchBy(o.tokens) : -60; })) / 20), 1, 12);
    const stop = () => { if (!src) return; try { const ac = RK.audio(); amp.gain.setTargetAtTime(0, ac.currentTime, 0.004); src.stop(ac.currentTime + 0.03); } catch {} src = null; };
    const build = () => {
      const s = mine();
      if (s.buf) autoLen[ctx.option] = Math.max(0.5, secs() - 0.1); // the longest one and a breath before it starts again
      else delete autoLen[ctx.option];
      sig = '';
      if (!s.buf) { out.textContent = s.error || 'Reading the sound…'; return; }
      const base = ctx.option === ctx.baseline().id ? null : ctx.baseline().tokens, bs = base && soundOf(String(base[`${use}-sound`] ?? '')), bl = bs?.buf ? bs.len / clamp(+base[`${use}-rate`] || 1, 0.1, 8) : 0;
      const g = +tok('gain') || 0, cmp = (d, unit, n, min) => (bs?.buf && Math.abs(d) >= min ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(n)}${unit} against ${ctx.baseline().label})` : ''), pk = s.peak + g;
      out.innerHTML = `${secs().toFixed(2)} s${esc(cmp(secs() - bl, ' s', 2, 0.005))} · ${signed(s.lufs + g)} LUFS${esc(cmp(s.lufs + g - (bs?.buf ? soundLoud(base, use) : 0), '', 1, 0.05))} · peak ${signed(pk)} dB${pk > 0.05 ? ' <em>too loud: it will distort</em>' : ''}`;
    };
    const draw = (now, L) => {
      const w = Math.max(1, Math.round((cv.clientWidth || 600) * Math.min(2, devicePixelRatio || 1))), h = Math.max(1, Math.round((cv.clientHeight || 160) * Math.min(2, devicePixelRatio || 1)));
      const up = tall(), key = [w, h, L, now === null ? '' : Math.round(now / (L || 1) * w), S.sect ? `${S.sect.a},${S.sect.b}` : '', ctx.active?.(), soundMatch, drag?.b, up].join();
      if (key === sig) return;
      sig = key;
      const g = cv.getContext?.('2d');
      if (!g) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const s = mine(), acc = getComputedStyle(els.root).getPropertyValue('--rk-acc').trim() || '#5b5bf0', X = (q) => (q / (L || 1)) * w, mid = h / 2, k = up * 10 ** (((+tok('gain') || 0) + matchBy()) / 20);
      g.clearRect(0, 0, w, h);
      const sel = drag?.b != null ? { a: Math.min(drag.a, drag.b), b: Math.max(drag.a, drag.b) } : S.sect;
      if (sel) { g.fillStyle = '#ffffff1c'; g.fillRect(X(sel.a), 0, X(sel.b) - X(sel.a), h); }
      g.fillStyle = '#ffffff26'; g.fillRect(0, Math.round(mid), w, 1);
      // seconds, at a step that leaves room for the numbers
      const step = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60].find((q) => X(q) > w / 12) || 120, px = Math.round(12 * h / (cv.clientHeight || 160) * (fs || 1));
      g.font = `${px}px system-ui, sans-serif`;
      for (let q = 0; q < L - 1e-6; q += step) { g.fillStyle = '#ffffff18'; g.fillRect(Math.round(X(q)), 0, 1, h); g.fillStyle = '#ffffffa0'; g.fillText(`${r2(q)} s`, X(q) + 4, h - 5); }
      if (s.buf) {
        const end = X(secs()), n = s.lo.length;
        for (let x = 0; x < end; x++) {
          const i = Math.min(n - 1, Math.floor((x / end) * n)), a = Math.min(1, s.hi[i] * k), b = Math.max(-1, s.lo[i] * k);
          g.fillStyle = now !== null && x <= X(now) ? acc : '#aab2c5';
          g.fillRect(x, mid - a * mid * 0.92, 1, Math.max(1, (a - b) * mid * 0.92));
        }
      }
      if (now !== null) { g.fillStyle = '#fff'; g.fillRect(Math.round(X(now)) - 1, 0, 2, h); }
    };
    const frame = () => {
      nextFrame(frame, el, true);
      const shown = cv.getBoundingClientRect().width / (cv.clientWidth || 1), z = clamp(1 / (shown || 1), 1, 2.6);
      if (Math.abs(z - fs) > 0.02) { fs = z; box.style.setProperty('--z', z.toFixed(2)); sig = ''; }
      if (mb.getAttribute('aria-pressed') !== String(soundMatch)) mb.setAttribute('aria-pressed', soundMatch);
      const s = mine(), now = ctx.time(), L = loopLen(), ac = s.buf && RK.audio();
      draw(now, L);
      const want = ac && ac.state === 'running' && ctx.sound() && now < secs() - 0.005, sp = S.speed || 1, need2 = speed() * sp;
      if (!want) return stop();
      const pos = now * speed(), is = src ? at0 + (ac.currentTime - from) * rate : -1;
      if (!src || src.buffer !== s.buf || rate !== need2 || Math.abs(is - pos) > 0.06 * Math.max(1, sp)) {
        stop();
        src = ac.createBufferSource(); amp = ac.createGain();
        src.buffer = s.buf; src.playbackRate.value = rate = need2;
        src.connect(amp); amp.connect(ac.destination);
        from = ac.currentTime; at0 = pos;
        amp.gain.value = 10 ** (((+tok('gain') || 0) + matchBy()) / 20);
        src.start(0, Math.min(pos, s.buf.duration - 0.001));
      } else amp.gain.setTargetAtTime(10 ** (((+tok('gain') || 0) + matchBy()) / 20), ac.currentTime, 0.01);
    };
    const timeAt = (e) => { const r = cv.getBoundingClientRect(); return clamp((e.clientX - r.left) / (r.width || 1), 0, 1) * loopLen(); };
    cv.addEventListener('pointerdown', (e) => { if (e.button) return; RK.audio(); drag = { x: e.clientX, a: timeAt(e), b: null }; try { cv.setPointerCapture(e.pointerId); } catch {} });
    cv.addEventListener('pointermove', (e) => { if (drag && (drag.b != null || Math.abs(e.clientX - drag.x) > 6)) { drag.b = timeAt(e); poke(); } });
    cv.addEventListener('pointercancel', () => { drag = null; });
    cv.addEventListener('pointerup', (e) => {
      const d = drag; drag = null; sig = '';
      if (!d) return;
      ctx.focus?.();
      const a = Math.min(d.a, d.b ?? d.a), b = Math.max(d.a, d.b ?? d.a);
      if (d.b != null && b - a > 0.02) { S.sect = { a: r2(a), b: r2(b) }; seek(a); if (!S.playing) setPlaying(true); toast(`Looping ${spanText([a, b])}. J writes a note on this stretch`, 2500); }
      else { if (S.sect && (a < S.sect.a || a > S.sect.b)) S.sect = null; seek(a); if (!S.playing) setPlaying(true); }
      renderTop(); tick(true);
    });
    cv.addEventListener('click', (e) => e.stopPropagation());
    mb.addEventListener('click', (e) => { e.stopPropagation(); soundMatch = !soundMatch; toast(soundMatch ? 'Every option plays as loud as the quietest one. Marks you make now say so' : 'Every option plays at its own loudness', 3000); });
    box._s = { len: loopLen, box: (st) => { const r = cv.getBoundingClientRect(), b = st.getBoundingClientRect(), k = +st.dataset.scale || 1; return { x: (r.left - b.left) / k, y: (r.top - b.top) / k, w: r.width / k, h: r.height / k }; } };
    build();
    nextFrame(frame, el, true);
    return { update(n) { t = n; build(); }, heard: build, destroy() { stopFrame(frame); stop(); delete autoLen[ctx.option]; } };
  },
  // Page: a web page or a prototype (one .html file) as it is, in a sealed frame of its own width, made to fit the panel.
  page(el, tokens, ctx) {
    let t = tokens, src = null, dead = false, f = 1, y = 0, high = 0, ready = false, n = 0;
    let width = +el.dataset.width || 1280; const part = el.closest('[data-part]')?.dataset.part || '', asks = new Map();
    el.innerHTML = '<div class="rk-web"><iframe sandbox="allow-scripts allow-forms allow-pointer-lock" referrerpolicy="no-referrer" title=""></iframe><p class="rk-web-info" hidden></p></div>';
    const box = $('.rk-web', el), fr = $('iframe', el), info = $('.rk-web-info', el);
    fr.title = `${ctx.label}, live`;
    const tell = (m) => { try { fr.contentWindow?.postMessage({ rk: 1, ...m }, '*'); } catch {} };
    const load = () => {
      const now = fillText(el.dataset.page || '', t).trim();
      if (now === src) return;
      src = now; ready = false; info.hidden = !!now;
      if (!now) { fr.removeAttribute('srcdoc'); info.textContent = 'This panel needs "page": the .html file to show'; return; }
      const data = fileOf(now), m = /^data:text\/html[^,]*;base64,(.*)$/s.exec(data);
      if (!m) { fr.removeAttribute('srcdoc'); fr.src = data; return; } // beside the page: shown, but notes on it can't follow its scrolling
      let html = ''; try { html = new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0))); } catch {}
      fr.srcdoc = webDoc(html);
    };
    const size = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      if (cfg.widths) width = w; // the page has the whole stage, and its own rules answer to that
      f = Math.min(1, w / width);
      box.style.width = `${Math.round(width * f)}px`;
      Object.assign(fr.style, { width: `${width}px`, height: `${h / f}px`, transform: `scale(${f})` });
    };
    const heard = (e) => {
      if (dead || e.source !== fr.contentWindow || !e.data || e.data.rk !== 1) return;
      const d = e.data;
      if (d.is === 'ready') { ready = true; high = +d.h || 0; const at = webAt.get(part); if (at) { y = at; tell({ to: at }); } moved(); }
      else if (d.is === 'scroll' && Number.isFinite(d.y)) { y = Math.max(0, d.y); high = +d.h || high; if (!d.told) { webAt.set(part, y); for (const w of webEls()) if (w !== me && w.part === part) w.to(y); } moved(); }
      else if (d.is === 'at' && asks.has(d.n)) { asks.get(d.n)({ selector: String(d.selector || '').slice(0, 200), text: String(d.text || '').slice(0, 80) }); asks.delete(d.n); }
      else if (d.is === 'esc') { fr.blur(); window.focus(); } // back to the review's own keys
      else if (d.is === 'link') toast(`That link goes to ${String(d.href || '').slice(0, 80)}. Links that leave are off on a review page`, 3000);
      else if (d.is === 'error') el.dataset.webError = String(d.text || '').slice(0, 200);
    };
    const moved = () => { const st = el.closest('.rk-stage'); if (st) webMarks(st); };
    const me = el._w = {
      part, el, get y() { return y; }, get f() { return f; }, get ready() { return ready; },
      box: (st) => { const a = box.getBoundingClientRect(), b = $('.rk-screen', st).getBoundingClientRect(), k = +st.dataset.scale || 1; return { x: (mirrored() ? b.right - a.right : a.left - b.left) / k, y: (a.top - b.top) / k, w: a.width / k, h: a.height / k }; },
      to: (v) => { y = Math.max(0, v); tell({ to: y }); moved(); }, by: (v) => tell({ by: v }),
      ask: (x, yy) => new Promise((ok) => { if (!ready) return ok(null); const k = ++n; asks.set(k, ok); tell({ at: [x, yy], n: k }); setTimeout(() => { if (asks.delete(k)) ok(null); }, 1500); }),
    };
    addEventListener('message', heard);
    const ro2 = window.ResizeObserver ? new ResizeObserver(size) : null; ro2?.observe(el);
    size(); load(); requestAnimationFrame(size);
    return { update(nt) { t = nt; load(); }, destroy() { dead = true; removeEventListener('message', heard); ro2?.disconnect(); } };
  },
  // Lut: a still with a color look-up table over it, the file the engine's color grading takes.
  lut(el, tokens, ctx) {
    let t = tokens, src = '', im = null, dead = false, key = '';
    const use = el.dataset.use, tok = (k) => t[`${use}-${k}`];
    el.innerHTML = '<div class="rk-lut"><canvas></canvas><div class="rk-lut-info"></div></div>';
    const cv = $('canvas', el), out = $('.rk-lut-info', el);
    const pic = () => fileOf(el.dataset.image ? fillText(el.dataset.image, t) : '');
    const graded = (px, tk) => { const name = String(tk[`${use}-lut`] ?? 'none'), a = clamp(+(tk[`${use}-amount`] ?? 1), 0, 1); if (name === 'none' || !a) return { px }; const l = lutOf(name, () => { if (!dead) { key = ''; build(); } }); return l.error ? { px, error: l.error } : l.n ? { px: throughLut(px, l, a), name } : { px, wait: true }; };
    const build = () => {
      const p = pic();
      if (p !== src) { src = p; im = null; if (p) { const i = new Image(); i.onload = () => { if (!dead && src === p) { im = i; key = ''; build(); } }; i.onerror = () => { out.textContent = 'The picture could not be read'; }; i.src = p; } }
      if (!im) { if (!p) out.textContent = 'This panel needs "image": the still the table is tried on'; return; }
      const k = `${tok('lut')}|${tok('amount')}|${p.length}|${p.slice(-40)}`;
      if (k === key) return;
      const w = Math.min(1280, im.naturalWidth || 960), h = Math.round((im.naturalHeight || 540) * (w / (im.naturalWidth || 960))), g = cv.getContext?.('2d', { willReadFrequently: true });
      if (!g) return;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.drawImage(im, 0, 0, w, h);
      let data;
      try { data = g.getImageData(0, 0, w, h); } catch { out.textContent = 'This browser keeps the picture to itself: build the page with review.mjs, which puts it inside'; return; }
      const before = data.data, r = graded(before, t);
      if (r.wait) return;
      key = k;
      const now = lookStats(r.px), base = ctx.option === ctx.baseline().id ? null : graded(before, ctx.baseline().tokens), was = base && !base.wait ? lookStats(base.px) : null;
      if (base?.wait) key = '';
      data.data.set(r.px); g.putImageData(data, 0, 0);
      const cmp = (a) => { const d = was ? now[a] - was[a] : 0; return Math.abs(d) >= 0.5 ? ` (${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(0)})` : ''; };
      const lost = [['black', now.black], ['white', now.white]].filter(([, x]) => x >= 1).map(([n, x]) => `${x.toFixed(0)}% pure ${n}${cmp(n)}`).join(', ');
      out.textContent = r.error || `Brightness ${now.light.toFixed(0)}%${cmp('light')} · color ${now.color.toFixed(0)}%${cmp('color')}${lost ? ` · ${lost}` : ''}${was ? ` · against ${ctx.baseline().label}` : ''}`;
    };
    const size = () => { const k = cv.getBoundingClientRect().width / (cv.offsetWidth || 1); out.style.fontSize = `${Math.round(13 * clamp(1 / (k || 1), 1, 2.6))}px`; };
    const ro2 = window.ResizeObserver ? new ResizeObserver(size) : null; ro2?.observe(els.stages);
    requestAnimationFrame(size);
    build();
    return { update(n) { t = n; build(); }, destroy() { dead = true; ro2?.disconnect(); } };
  },
  music(el, tokens, ctx) {
    let t = tokens, prevStep = -1, song = null;
    const name = el.dataset.label || hum(el.dataset.use || 'music');
    el.innerHTML = `<div class="rk-music"><button type="button" class="rk-music-head" data-control="play" title="Play or stop this music"><b>${esc(name)}</b><small></small></button><div class="rk-music-grid"></div></div>`;
    const small = $('small', el), grid = $('.rk-music-grid', el);
    const build = () => {
      song = musicSong(blockTok(el, t));
      autoLen[ctx.option] = (64 * 15) / song.tempo;
      grid.innerHTML = ['lead', 'pad', 'bass', 'drums'].map((r) => `<div class="rk-music-row" data-row="${r}"><span>${hum(r)}</span>${Array.from({ length: 16 }, () => '<i></i>').join('')}</div>`).join('');
    };
    const draw = (step) => {
      const bar = Math.floor(step / 16) % 4, s = ((step % 16) + 16) % 16;
      small.textContent = `${song.key} ${song.scale} · ${Math.round(song.tempo)} BPM · ${song.chords.join('–')} · bar ${bar + 1}, ${song.chords[bar]}`;
      for (const row of $$('.rk-music-row', grid)) {
        const r = row.dataset.row, cells = $$('i', row);
        cells.forEach((c, n) => { c.className = (song.on[r] && song.steps(bar, n)[r]?.length ? 'rk-hit' : '') + (n === s ? ' rk-now' : ''); });
        row.classList.toggle('rk-off', !song.on[r]);
      }
    };
    $('.rk-music-head', el).addEventListener('click', (e) => { e.stopPropagation(); ctx.focus?.(); RK.audio(); });
    const frame = () => {
      nextFrame(frame, el, true);
      const step = Math.floor((ctx.time() * song.tempo) / 15);
      if (step === prevStep) return;
      if (ctx.sound() && step > prevStep && step - prevStep <= 2) try { musicPlay(song, step, blockTok(el, t)); } catch (e) { console.warn(e); }
      prevStep = step;
      draw(step);
    };
    build(); draw(0);
    nextFrame(frame, el, true);
    return { update(n) { t = n; build(); prevStep = -1; }, destroy() { stopFrame(frame); delete autoLen[ctx.option]; } };
  },
  // Table: rows and computed columns from config data, with bars and the change against the baseline.
  table(el, tokens, ctx) {
    const spec = cfg.data?.[el.dataset.table];
    if (!spec) { el.textContent = `No data "${el.dataset.table}" in config`; return {}; }
    const cols = spec.columns || Object.keys(spec.rows?.[0] || {}).map((key) => ({ key }));
    const compute = (tk) => (spec.rows || []).map((row) => {
      const env = { ...tk }, out = {};
      // a cell written "=rifle-dmg * 2" is worked out from the tokens, so a row can follow the sliders
      for (const [k, v] of Object.entries(row)) env[k] = typeof v === 'string' && v.startsWith('=') ? evalExpr(v.slice(1), tk) : v;
      for (const c of cols) { out[c.key] = c.expr ? evalExpr(c.expr, env) : env[c.key]; env[c.key] = out[c.key]; }
      return out;
    });
    const fmt = (v, f) => (typeof v !== 'number' || !Number.isFinite(v) ? String(v ?? '') : f === '%' ? Math.round(v * 100) + '%' : f ? v.toFixed(+f) : String(Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100));
    const render = (tk) => {
      const rows = compute(tk), base = ctx.option === ctx.baseline().id ? null : compute(ctx.baseline().tokens);
      const max = {};
      for (const c of cols) if (c.bar) max[c.key] = c.max || Math.max(1e-9, ...rows.map((r) => +r[c.key] || 0), ...(base || []).map((r) => +r[c.key] || 0));
      el.innerHTML = `<table class="rk-table"><thead><tr>${cols.map((c) => `<th>${esc(c.label || hum(c.key))}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr>${cols.map((c) => {
        const v = r[c.key], b = base?.[i]?.[c.key], delta = typeof v === 'number' && typeof b === 'number' && Math.abs(v - b) > 1e-9 ? v - b : 0;
        const bar = c.bar ? `<span class="rk-btrack" aria-hidden="true"><i class="rk-bar" style="width:${Math.max(0, Math.min(100, ((+v || 0) / max[c.key]) * 100))}%"></i>${b != null && delta ? `<i class="rk-bar0" style="left:${Math.max(0, Math.min(100, ((+b || 0) / max[c.key]) * 100))}%"></i>` : ''}</span>` : '';
        const d = delta ? `<small class="${(delta > 0) === !c.lowerIsBetter ? 'rk-up' : 'rk-down'}">${delta > 0 ? '▲' : '▼'}${fmt(Math.abs(delta), c.fmt)}</small>` : '';
        return c.bar ? `<td class="rk-barcell"><div class="rk-bcell">${bar}<span class="rk-bval">${esc(fmt(v, c.fmt))}</span>${d}</div></td>`
          : `<td${typeof v === 'number' ? ' dy=".36em" class="rk-num"' : ''}><span>${esc(fmt(v, c.fmt))}</span>${d}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table>`;
    };
    render(tokens);
    return { update: render };
  },
};

/* ---------- music: a small deterministic four-bar loop from a few tokens ---------- */
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], pentatonic: [0, 2, 3, 5, 7, 8, 10] };
const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];
const DRUMS = {
  off: {}, soft: { kick: 'x.......x.......', hat: 'x...x...x...x...' },
  groove: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
  driving: { kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx' },
};
function musicSong(T) {
  const scale = SCALES[T('scale')] ? T('scale') : 'minor', iv = SCALES[scale], key = KEYS.includes(T('key')) ? T('key') : 'A';
  const root = 48 + KEYS.indexOf(key), tempo = clamp(+T('tempo') || 100, 30, 300), seed = Math.round(+T('seed') || 1), density = clamp(+T('density') || 0, 0, 1);
  const chords = String(T('chords') || 'i-VI-III-VII').split('-').slice(0, 4);
  while (chords.length < 4) chords.push(chords[chords.length - 1] || 'i');
  const degs = chords.map((c) => Math.max(0, ROMAN.indexOf(c.toLowerCase())));
  const note = (deg, oct) => root + iv[((deg % 7) + 7) % 7] + 12 * (oct + Math.floor(deg / 7));
  const penta = scale === 'pentatonic' ? [0, 2, 3, 4, 6] : null; // melody from the five-note subset
  const drums = DRUMS[T('drums')] || DRUMS.groove;
  const steps = (bar, s) => {
    const d = degs[bar], out = {};
    if (s === 0) out.pad = [note(d, 0), note(d + 2, 0), note(d + 4, 0)];
    if ('x.....x.x.....x.'[s] === 'x') out.bass = [note(d, -1)];
    const r = rnd(seed * 131 + (bar % 2) * 16 + s, 3);
    if (r < density * 0.7 && (s % 2 === 0 || r < density * 0.2)) {
      const pick = rnd(seed * 17 + (bar % 2) * 16 + s, 5);
      let deg = pick < 0.6 ? d + [0, 2, 4][Math.floor(pick / 0.2)] : d + Math.floor(pick * 7);
      if (penta) deg = penta[((deg % 5) + 5) % 5] + 7 * Math.floor(deg / 5);
      out.lead = [note(deg, 1)];
    }
    const dr = Object.keys(drums).filter((k) => drums[k][s] === 'x');
    if (dr.length) out.drums = dr;
    return out;
  };
  return { key, scale, tempo, chords, steps, on: { lead: !!T('lead'), pad: !!T('pad'), bass: !!T('bass'), drums: Object.keys(drums).length > 0 } };
}
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
function musicPlay(song, step, T) {
  const ac = RK.audio();
  if (!ac || ac.state === 'closed') return;
  if (ac.state === 'suspended') ac.resume?.().catch(() => {});
  const bar = Math.floor(step / 16) % 4, s = step % 16, ev = song.steps(bar, s), sd = 15 / song.tempo;
  const now = ac.currentTime + 0.02 + (s % 2 ? (clamp(+T('swing') || 0, 0, 60) / 100) * sd * 0.66 : 0), vol = 0.35 * clamp(+T('volume') || 0, 0, 1);
  const out = ac.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = clamp(+T('bright') || 2200, 100, 16000);
  const master = ac.createGain(); master.gain.value = vol; out.connect(master); master.connect(ac.destination);
  const tone = (hz, type, len, level, at = now) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, at);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(level, at + Math.min(0.04, len / 4)); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.05);
  };
  const noise = (len, hp, level) => {
    const n = Math.ceil(ac.sampleRate * len), buf = ac.createBuffer(1, n, ac.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = rnd(i, 9) * 2 - 1;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = hp;
    g.gain.setValueAtTime(level, now); g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    src.connect(f); f.connect(g); g.connect(master); src.start(now); src.stop(now + len + 0.02);
  };
  if (song.on.pad && ev.pad) for (const m of ev.pad) tone(midiHz(m), 'sawtooth', sd * 16, 0.08);
  if (song.on.bass && ev.bass) for (const m of ev.bass) tone(midiHz(m), 'triangle', sd * 2.5, 0.5);
  if (song.on.lead && ev.lead) for (const m of ev.lead) tone(midiHz(m), 'square', sd * 1.8, 0.12);
  for (const d of ev.drums || []) {
    if (d === 'kick') { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, now); o.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      g.gain.setValueAtTime(0.9, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.25); o.connect(g); g.connect(master); o.start(now); o.stop(now + 0.3); }
    else if (d === 'snare') noise(0.16, 1200, 0.45);
    else noise(0.04, 7000, 0.18);
  }
}

const ICONS = {
  look: 'M5 3l13 8-6 1.5L9.5 19z',
  move: 'M12 3v18M3 12h18M12 3 9.5 5.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5',
  select: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M9 8.5l8 3.5-3.5 1.2-1.3 3.6z',
  pin: 'M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21zM12 8.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 6l3 3',
  circle: 'M12 4.5c5 0 9 3.4 9 7.5s-4 7.5-9 7.5-9-3.4-9-7.5 4-7.5 9-7.5z',
  arrow: 'M5 19 19 5M19 5h-8M19 5v8',
  cross: 'M6 6l12 12M18 6 6 18',
  box: 'M4 6h16v12H4z',
  ruler: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v3',
  measure: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v3',
  guides: 'M3 5h18v14H3zM9 5v14M15 5v14M3 10h18M3 14h18',
  text: 'M5 7V4h14v3M12 4v16M9 20h6',
  erase: 'M15 4l5 5-10 10H6l-3-3zM9 10l5 5',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  check: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18M12 3v18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  dropper: 'M14.5 4.5l5 5M17 2l5 5-3 3-5-5zM14 8L5 17l-1 4 4-1 9-9',
  reply: 'M4 5h16v10H9l-5 4z',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 8.5h.01',
  play: 'M7 5l12 7-12 7z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  restart: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16 9l5 6M21 9l-5 6',
  loop: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4',
  sect: 'M8 4H5v16h3M16 4h3v16h-3M10 12h4',
  timing: 'M5 4h14M5 20h14M7 4c0 5 5 5 5 8s-5 3-5 8M17 4c0 5-5 5-5 8s5 3 5 8',
  spannote: 'M3 5h18v10H10l-5 4v-4H3zM7 9h10M7 12h6',
  tick: 'M5 12.5l4.5 4.5L19 7',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
  wave: 'M3 11v2M7 8v8M11 4v16M15 7v10M19 10v4',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  screen: 'M3 4h18v12H3zM8 20h8M12 16v4M10 8l4 2-4 2z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  send: 'M3 11 21 3l-8 18-2-8z',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  live: 'M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
  single: 'M3 5h18v14H3z',
  wipe: 'M3 5h18v14H3zM12 3v18M9.5 12H7m10 0h-2.5',
  overlay: 'M3 8h12v12H3zM9 4h12v12H9z',
  onion: 'M3 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  stepb: 'M17 6v12l-8-6zM7 6v12',
  stepf: 'M7 6v12l8-6zM17 6v12',
  hold: 'M4 12h16M4 12l4-4M4 12l4 4M20 12l-4-4M20 12l-4 4',
  side: 'M3 5h8v14H3zM13 5h8v14h-8z',
  grid: 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z',
  table: 'M3 5h18v14H3zM3 10h18M3 14.5h18M9 5v14M15 5v14',
  duel: 'M4 6h6v12H4zM14 6h6v12h-6zM12 3v18',
  vary: 'M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  save: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  sliders: 'M4 7h9M17 7h3M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 17h3M11 17h9M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  back: 'M14 6l-6 6 6 6',
  down: 'M7 10l5 5 5-5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5',
  people: 'M9 5a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 0 0 9 5zM3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M15.5 5.4a3 3 0 0 1 0 5.6M17.5 14.4c2.2.6 3.5 2.5 3.5 5.1',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.5h.01',
  open: 'M3 6h6l2 2h10v11H3zM12 17v-6M9 14l3-3 3 3',
  print: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  fold: 'M3 4h18v16H3zM15 4v16M8 9l3 3-3 3',
};
const ico = (n) => `<svg class="rk-i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const MARK_COLORS = [
  { c: '#ff3b30', word: 'dislike', name: 'Problem', ask: 'What’s wrong here?', label: 'Red: problem or dislike' },
  { c: '#ffb020', word: 'change', name: 'Change', ask: 'What should change?', label: 'Amber: change this' },
  { c: '#34c759', word: 'like', name: 'Keep', ask: 'What works here?', label: 'Green: keep or like' },
  { c: '#2d9cff', word: 'idea', name: 'Idea', ask: 'What’s the idea?', label: 'Blue: idea' },
];
const colorWord = (c) => MARK_COLORS.find((m) => m.c === c)?.word || c;
const TOOLS = [
  ['look', 'Look and play (H)', 'h'],
  ['move', 'Move, scale or hide parts (V)', 'v'],
  ['select', 'Adjust your marks: drag to move, corners to resize, the round handle to turn (Z)', 'z'],
  ['pin', 'Pin a comment (P)', 'p'],
  ['pen', 'Draw freehand (D)', 'd'],
  ['circle', 'Circle something (O)', 'o'],
  ['arrow', 'Draw an arrow (A)', 'a'],
  ['cross', 'Cross something out (X)', 'x'],
  ['box', 'Draw a box (Q)', 'q'],
  ['text', 'Write text on the picture', ''],
  ['erase', 'Erase: click a mark to take it off, or rub out part of a pen line (E)', 'e'],
];

// Ways to look at every option at once, for readability: values, blur, three kinds of color blindness, silhouettes.
const CHECKS = [
  ['', 'Normal colors'],
  ['values', 'Values (greyscale): is it readable without color?'],
  ['squint', 'Squint (blur): what stands out first?'],
  ['protan', 'Red-blind (protanopia)'],
  ['deutan', 'Green-blind (deuteranopia), the most common'],
  ['tritan', 'Blue-blind (tritanopia)'],
  ['mirror', 'Mirrored left to right: is the picture balanced?'],
  ['silhouette', 'Silhouettes: can you tell the shapes apart?'],
  ['clay', 'Clay: the shape alone, with no colors or pictures'],
  ['wire', 'Wireframe: every triangle\'s edges'],
  ['uv', 'Checker: is the picture stretched anywhere?'],
];
const checkName = (c) => ({ __proto__: null, values: 'values', squint: 'squint', protan: 'red-blind', deutan: 'green-blind', tritan: 'blue-blind', mirror: 'mirrored', silhouette: 'silhouette', clay: 'clay', wire: 'wireframe', uv: 'checker', matched: 'matched loudness' }[c] || '');
const hasSilhouettes = () => !!document.querySelector('template') && [...document.querySelectorAll('template')].some((t) => t.content.querySelector('[data-silhouette]'));

/* ---------- state ---------- */
let cfg, W, H, KEY;
const S = {
  nstep: 1, opts: [], cur: null, cmp: null, view: 'single', tool: 'look', color: MARK_COLORS[0].c,
  marks: [], ratings: Object.create(null), pick: null, notes: Object.create(null), overall: '', sel: null, panel: 'feedback',
  retime: Object.create(null), setv: {}, checks: {}, setf: '', showMarks: true, showDiff: true, flash: false, loop: true, playing: true, muted: false, backdrop: null, seq: 0,
  wipe: 0.5, z: { k: 1, x: 0, y: 0 }, sheet: 'fit', fold: false, speed: 1, verdicts: {}, team: {}, showLast: true, showOthers: true, blend: 0.5, diff: false, onion: false,
};
// On a page with a set, the screen is the picture being looked at, and the stage takes that picture's own size.
let screenNow = '';
Object.defineProperty(S, 'screen', { enumerable: true, get: () => screenNow, set(v) { screenNow = v; if (cfg?.set) [W, H] = itemStage(setItem(v)); } });
const undoStack = [], redoStack = [];
const live = []; // mounted instances {opt, inst}
const els = {};
const caps = { db: null, user: null, dictation: null, sample: null, downloads: null, uid: null };
// What the agent wrote back on agent/<review>: a message, replies on marks ("a#2") and notes per option.
const agentMsg = { message: '', replies: {}, notes: {} };
let picking = null; // token name while the developer is taking a color from the picture
let dbRev = 0, dbClosed = -1, dbTimer = 0, dbBusy = null, dbSeen = null, dbWas = null, dbAt = '', dbTrail = [], lastSent = null; // dbRev: the change the db has; dbSeen: the session last read from or written to it, dbWas the one before, dbTrail the ones read, which this one has in it

const opt = (id) => S.opts.find((o) => o.id === id);
const DRAWS = ['pen', 'circle', 'arrow', 'cross', 'box', 'text'];
const MARKING = ['pin', ...DRAWS, 'select', 'erase']; // the tools that put notes on the picture or change them: they show the marking bar
const narrow = () => !!window.matchMedia?.('(max-width: 760px)').matches;
const coarse = () => !!window.matchMedia?.('(pointer: coarse)').matches;
const baseline = () => opt(S.baseId) || S.opts[0];
// Blind compare: names, summaries and what changed stay hidden, in a shuffled order, until the developer picks.
const blinded = () => !!cfg.blind && !S.revealed;
const realLabel = (o) => (o ? o.real?.label ?? o.label : '');
const seenLabel = (o) => (blinded() ? o?.label || '' : realLabel(o)); // for what the reviewer reads, not the agent
const prevRound = () => Math.max(1, (+cfg.round || 1) - 1);
const hasChanges = (o) => !!(o.was || o.changes?.length);
const tokDefs = () => Object.entries(cfg.tokens);

/* ---------- what this page has, so controls that can't do anything here stay out of the way ---------- */
// need.move: parts smaller than a whole panel to move about; need.sound: anything that can make a sound;
// need.audioOnly: every panel is music or sound, so picture tools (backdrop, checks, wipe, overlay) have nothing to act on;
// need.backdrop: the options are drawn over the stage, not on opaque panels; need.onion: a clock and a moving canvas or clip.
// "controls": { "move": true, "sound": false, "backdrop": true, "onion": true } in the config forces any of them.
const need = { move: true, sound: true, audioOnly: false, backdrop: true, onion: true };
const forced = (k) => (cfg.controls && typeof cfg.controls === 'object' && typeof cfg.controls[k] === 'boolean' ? cfg.controls[k] : null);
function pageNeeds() {
  const tpls = [...new Set(S.opts.map((o) => o.template))].map(findTemplate).filter(Boolean);
  const html = tpls.map((t) => t.innerHTML).join('\n');
  const panelPage = tpls.length > 0 && tpls.every((t) => t.content.querySelector('.rk-panels'));
  const kinds = [...html.matchAll(/\brk-p rk-p-(\w+)/g)].map((m) => m[1]);
  const media = S.opts.map((o) => o.media?.type).filter(Boolean);
  const scripts = $$('script').map((x) => x.textContent).filter((t) => !t.includes('function buildShell(')).join('\n');
  const soundRe = /data-block="(?:sfx|music|sound)"|data-sfx|<audio|rk-p-(?:sfx|music)\b|ReviewKit\.audio\(|\bRK\.audio\(|AudioContext|new Audio\(/;
  need.move = tpls.flatMap((t) => $$('[data-part]', t.content)).some((el) => !el.matches('.rk-panels, .rk-p') && !el.closest('.rk-p:not(.rk-p-html)'));
  const clips = /<video[^>]* data-rk-sound/.test(html), other = media.includes('audio') || soundRe.test(html) || soundRe.test(scripts) || Object.values(cfg.tokens).some((d) => d.type === 'sfx');
  need.sound = clips || other;
  // clips start silent, as people expect of a page that plays by itself; the page says there is something to hear
  if (clips && !other && !need.told) { need.told = S.muted = true; setTimeout(() => toast(`These clips have sound. Press ${coarse() ? 'the speaker' : 'M'} to hear the one in front.`, 6000), 900); }
  need.audioOnly = kinds.length > 0 && kinds.every((k) => k === 'music' || k === 'sfx' || k === 'sound') && !media.some((m) => m !== 'audio');
  need.backdrop = !panelPage && !need.audioOnly;
  need.panels = panelPage;
  if (cfg.set) { need.backdrop = need.move = need.sound = false; if (!tokDefs().length) S.panel = 'feedback'; }
  for (const k of ['move', 'sound', 'backdrop']) if (forced(k) !== null) need[k] = forced(k);
  if (!need.move && S.tool === 'move') S.tool = 'look';
  if (need.audioOnly && (S.view === 'wipe' || S.view === 'overlay')) S.view = 'single';
  if (need.audioOnly) S.check = '';
}
function applyNeeds() {
  const hide = (sel, h) => { for (const b of $$(sel, els.root)) b.hidden = h; };
  hide('[data-tool="move"]', !need.move);
  hide('[data-act="mute"]', !need.sound);
  hide('[data-act="backdrop"]', !need.backdrop);
  hide('[data-act="check"]', need.audioOnly);
  hide('[data-act="guides"], [data-tool="measure"]', need.audioOnly);
  hide('[data-act="real"]', !hasPrint());
  hide('[data-act="timing"]', need.audioOnly);
  hide('[data-view="wipe"], [data-view="overlay"]', need.audioOnly);
  hide('[data-act="onion"]', !need.onion);
  hide('[data-act="diffs"]', !diffVers());
  if (cfg.set) {
    hide('.rk-tabs, .rk-views', S.opts.length < 2); // one version of each: the bar over the pictures goes between one and all
    els.root.classList.toggle('rk-lone', S.opts.length < 2);
  }
  hide('[data-panel="tweak"]', !tweakable());
  if (S.opts.length < 2 && !cfg.set) hide('[data-view]', true);
  els.root.classList.toggle('rk-alone', S.opts.length < 2 && !cfg.set);
}
// Something to change on this page: a value, or a part to move. Pictures alone have neither, so there is no Tweak.
const tweakable = () => need.move || tokDefs().some(([, d]) => d.type !== 'image');

function boot() {
  try { cfg = loadConfig(); } catch (e) { return fatal(e.message); }
  W = cfg.stage.width; H = cfg.stage.height;
  KEY = `rk:${cfg.review}:r${cfg.round}`;
  S.opts = cfg.options.map((o) => ({
    id: String(o.id), label: o.label || String(o.id), summary: o.summary || '', template: o.template || String(o.id),
    media: o.media || null, base: fullTokens(o.tokens), tokens: fullTokens(o.tokens), layout: {}, from: null, mine: false,
    // what the agent changed since the last round: was = previous values of changed tokens, changes = its own words
    was: o.was && typeof o.was === 'object' ? Object.fromEntries(Object.entries(o.was).filter(([k]) => k in cfg.tokens)) : null,
    changes: Array.isArray(o.changes) ? o.changes.map(String) : [], isNew: !!o.new,
    moments: Array.isArray(o.moments) ? o.moments.filter((m) => typeof m?.t === 'number' && m.label) : null,
  }));
  for (const o of S.opts) if (o.was && !Object.keys(o.was).length) o.was = null;
  S.baseId = S.opts[0].id;
  S.screens = cfg.set ? cfg.set.items.map((x) => x.id) : screensOf(); S.screenHist = [];
  S.screen = S.screens[0] || '';
  S.cur = S.opts[Math.min(1, S.opts.length - 1)].id;
  S.cmp = S.opts[0].id;
  S.view = ['single', 'side', 'wipe', 'overlay', 'grid'].includes(cfg.view) ? cfg.view : S.opts.length <= 4 && !narrow() ? 'grid' : 'single';
  if (cfg.set && !cfg.view) S.view = 'grid'; // a set opens on its sheet: every picture, small
  else if (narrow() && S.view === 'grid') S.view = 'single'; // on a phone one big option at a time, swipe to change
  DR.key = draftKey(); DR.text = tryLS(() => localStorage.getItem(DR.key)) || '';
  const saved = parse(DR.text);
  if (cfg.widths) { widthStyles(); S.width = (narrow() ? cfg.widths.reduce((a, b) => (b.width < a.width ? b : a)) : cfg.widths[0]).width; W = S.width; H = widthHigh(W); S.z = { k: 1, x: 0, y: 1e9 }; }
  if (saved) { try { restore(saved, true); } catch (e) { console.warn('review kit: the draft could not be read', e); } DR.base = parse(DR.text); DR.id = DR.saw = DR.base?.id; }
  const gone = S.away?.marks.length;
  const linked = openLink();
  if (blinded()) hideNames(saved);
  pageNeeds();
  injectCSS();
  applyTheme(cfg.theme);
  // panels fill the picture with the page's own background, so the space around them matches it, not the light stage
  if (need.panels && !/^#[0-9a-f]{6}$/i.test(String(cfg.theme?.stage || ''))) {
    const bg = S.opts[0].tokens['page-bg'];
    document.documentElement.style.setProperty('--rk-stage', typeof bg === 'string' && /^#[0-9a-f]{6}$/i.test(bg) ? bg : '#14171d');
  }
  for (const x of cfg.set?.items || []) if (x.changed) diffs.set(x.id, x.changed); // worked out when the page was built
  buildShell();
  applyNeeds();
  renderAll();
  bindKeys();
  coach();
  const ar = tryLS(() => JSON.parse(localStorage.getItem(KEY + ':agent')));
  if (ar) { showAgent(ar); showBanner(ar); }
  const ot = tryLS(() => JSON.parse(localStorage.getItem(draftKey() + ':others')));
  others.push(...listOf(ot).map(cleanReviewer).filter(Boolean));
  for (const d of listOf(cfg.others)) if (isObj(d) && !others.some((r) => sameName(r.name, cleanText(d.reviewer).trim().slice(0, 40)))) addReviewer(d, 'page', true);
  if (others.length) renderAll();
  printScan();
  const toNote = noteFromLink();
  bindKeeping();
  bringDraft();
  connect();
  setupWatch();
  sessionAnswer();
  liveBind();
  if (cfg.set?.ask === 'changes') setTimeout(diffWork, 1200); // while they look at the sheet
  if (linked || toNote || gone) toast([linked, toNote, gone && `${gone === 1 ? 'One of your notes is' : `${gone} of your notes are`} on an option this page no longer has. Kept here, and back when it is.`].filter(Boolean).join(' '), 7000);
  if (S.playing && hasClock() && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
    setPlaying(false); renderTop(); tick(true);
    toast('Paused, since your system asks for less motion. Press Play below the pictures to watch', 6000);
  }
  RK.state = S;
  RK.link = () => linkUrl();
  RK.config = cfg; // the parsed tokens and options, read-only by convention
  RK.digest = () => digest();
  RK.feedback = () => feedback('draft');
  RK.agentReply = (m) => showAgent(m || {}); // preview what agent/<review> would show, without a database
  RK.open = (doc) => { const said = openDoc(typeof doc === 'string' ? JSON.parse(doc) : doc); renderAll(); return said; }; // what Open file does
  RK.noteLink = (who, ref) => { const m = findNote(who || '', ref); return m ? noteLink(noteKey(isMe(who) ? '' : who, m)) || null : null; };
  RK.goNote = (who, ref) => goLinked(who || '', ref);
  RK.saveFile = () => saveFile();
  RK.summary = () => summaryHTML(); // what Print summary prints
  window.addEventListener('beforeprint', () => { try { if (!printing) fillPrint(); } catch {} });
  window.addEventListener('afterprint', () => { const box = $('.rk-print', document.body); if (box) document.body.append(box); }); // the page's own drawings come first again
  RK.recording = () => (rec ? JSON.parse(JSON.stringify(rec)) : null);
  RK.live = () => ({ on: liveOn(), host: LV.host, with: liveWho(), presenter: LV.presenter, following: LV.follow });
  RK.others = () => others.map((r) => ({ name: r.name, pick: r.pick, marks: r.marks.length, labels: r.marks.map((m) => m.label), notes: { ...r.notes }, ratings: { ...r.ratings }, approval: r.approval, live: !!r.live }));
  RK.votes = () => votes();
  RK.answered = () => [...(els.pbody?.querySelectorAll('.rk-alist li') || [])].map((li) => li.textContent);
  RK.thread = (who, ref) => { const m = findNote(who || '', ref); return m ? JSON.parse(JSON.stringify(thread(who || '', m))) : null; };
  RK.pictures = () => notePictures(); // { files: [{ name, blob }], lost, failed }: a picture of each marked moment, notes drawn in
  RK.modelSpin = () => ({ at: modelSpinTime(), held: modelHeld() }); // where the models' own turning is, in seconds
  RK.changed = (id = S.screen) => diffOf(id); // what differs on a picture of a set: { places, share, moved, same }
  RK.audit = () => audit();
  if (/(^|[#&])rk-audit\b/.test(location.hash)) setTimeout(showAudit, 600);
}

/* ---------- layout audit: words cut off, words on top of each other, controls hidden under the coach card ---------- */
// ReviewKit.audit() lists what it finds; open the page with #rk-audit at the end of its address to see the list
// on the page and the problems outlined. Needs a real browser (it measures the layout).
function audit() {
  const found = [], seen = new Set();
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]') && (el.closest('summary') || !el.closest('details:not([open])'));
  const name = (el) => {
    const t = ((el.matches('input, select, textarea') ? el.value : el.textContent) ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
    const where = el.closest('.rk-top') ? 'header' : el.closest('.rk-tools') ? 'tools' : el.closest('.rk-vbar') ? 'view bar' : el.closest('.rk-fly') ? 'menu' : el.closest('.rk-media') ? 'play bar' : el.closest('.rk-panel') ? 'side panel' : el.closest('.rk-fhead') ? 'option name' : el.closest('.rk-p') ? 'panel ' + (el.closest('.rk-p').dataset.part || '') : 'page';
    return { where, text: t };
  };
  const add = (kind, el, extra = '') => {
    const key = kind + ':' + (el.dataset.rkAudit ||= Math.random().toString(36).slice(2, 8));
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ kind, ...name(el), ...(extra ? { detail: extra } : {}), el });
  };
  const chrome = $$('.rk-top, .rk-vbar, .rk-fly, .rk-tools, .rk-media, .rk-panel, .rk-fhead, .rk-coach', els.root).filter(shown);
  const textEls = [];
  for (const box of chrome) for (const el of $$('*', box)) {
    if (!shown(el) || el.closest('svg')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own) textEls.push(el);
    const cs = getComputedStyle(el);
    // cut off: more text than room, where the page didn't ask for an ellipsis or a line limit
    if (own && cs.overflow !== 'visible' && cs.textOverflow !== 'ellipsis' && cs.webkitLineClamp === 'none'
      && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)) add('cut off', el);
    // an ellipsis is asked for, but so little room is left that only a letter or two shows ("Hold for r…")
    if (own && cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth < 3 * parseFloat(cs.fontSize)) add('cut off', el, 'only a few letters show');
    // a value wider than its box: the browser scrolls the text inside the box, so it can be measured without a canvas
    if (el.matches('input[type=text], input[type=number], input:not([type])') && el.value && el.scrollWidth > el.clientWidth + 1) add('cut off', el, 'value wider than its box');
  }
  // a control row that broke onto two lines: the slider, the number and ×3 belong side by side
  for (const ctl of $$('.rk-panel .rk-ctl', els.root).filter(shown)) {
    const kids = [...ctl.children].filter(shown).map((k) => k.getBoundingClientRect()).filter((r) => r.height);
    if (kids.length > 1 && Math.max(...kids.map((r) => r.top)) > Math.min(...kids.map((r) => r.bottom)) - 2) add('wrapped', ctl.closest('.rk-row') || ctl, 'control row on two lines');
  }
  // a tick box its row squeezed to nothing: the words are there and nothing to tick
  for (const box of $$('.rk-panel input[type="checkbox"]', els.root)) { const r = box.getBoundingClientRect(), row = box.parentElement.getBoundingClientRect(); if (row.width && row.height && r.width < 8 && getComputedStyle(box).opacity !== '0' && getComputedStyle(box).position !== 'absolute') add('squeezed', box.parentElement, 'its tick box has no width'); }
  // on top of each other: two pieces of text in the kit's own controls whose boxes cross
  // only the part a reader can see counts: text scrolled out of a scrolling area sits under its neighbours without overlapping anything
  const clipTo = (el, r) => {
    let { left, top, right, bottom } = r;
    for (let a = el; a && a !== els.root; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = a.getBoundingClientRect();
      left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
    }
    return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  };
  const boxes = textEls.map((el) => {
    const r = document.createRange(); r.selectNodeContents(el);
    return { el, r: clipTo(el, r.getBoundingClientRect ? r.getBoundingClientRect() : el.getBoundingClientRect()) };
  }).filter((b) => b.r.width && b.r.height);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 2 && h > 2 && !a.el.closest('.rk-fly') === !b.el.closest('.rk-fly')) add('overlaps', a.el, `with “${name(b.el).text}”`);
  }
  // the coach card or a message covering a control
  for (const cover of $$('.rk-banner', els.root).filter(shown)) {
    const c = cover.getBoundingClientRect();
    for (const btn of $$('button, input, select', els.root).filter((x) => shown(x) && !cover.contains(x))) {
      const r = btn.getBoundingClientRect();
      if (r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom) { add('covered', btn, 'under the message'); }
    }
  }
  // an option's picture taller than its frame: its bottom is hidden, and nothing says so
  for (const vp of $$('.rk-frame .rk-vp', els.root).filter(shown)) {
    const a = vp.getBoundingClientRect(), f = vp.closest('.rk-frame').getBoundingClientRect();
    if (a.bottom > f.bottom + 2) add('cut off', vp, `the frame hides the bottom ${Math.round(a.bottom - f.bottom)} px of the picture`);
  }
  // panels: content taller or wider than the panel, so part of it can't be seen
  for (const p of $$('.rk-stages .rk-p', els.root).filter(shown)) {
    if (p.scrollHeight > p.clientHeight + 4 || p.scrollWidth > p.clientWidth + 4) add('cut off', p, `panel shows ${p.clientHeight} of ${p.scrollHeight} px`);
  }
  return found;
}
function showAudit() {
  const list = audit();
  for (const f of list) f.el.style.outline = '2px solid #e5534b';
  let box = $('.rk-audit', els.root);
  if (!box) { box = document.createElement('div'); box.className = 'rk-audit'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Layout audit'); els.root.append(box); }
  box.innerHTML = `<b>Layout audit: ${list.length ? list.length + ' problem' + (list.length > 1 ? 's' : '') : 'nothing found'}</b> <button class="rk-x" aria-label="Close" title="Close">×</button>`
    + (list.length ? `<ol>${list.map((f) => `<li>${esc(f.kind)} · ${esc(f.where)} · “${esc(f.text)}”${f.detail ? ' · ' + esc(f.detail) : ''}</li>`).join('')}</ol>` : '');
  $('.rk-x', box).onclick = () => box.remove();
  return list;
}

function fatal(msg) {
  document.body.insertAdjacentHTML('afterbegin', `<pre style="color:#b00;padding:16px;white-space:pre-wrap">Review kit: ${esc(msg)}</pre>`);
}

function loadConfig() {
  const el = document.getElementById('rk-config');
  if (!el) throw new Error('missing <script type="application/json" id="rk-config">');
  let c;
  try { c = JSON.parse(el.textContent); } catch (e) { throw new Error('rk-config is not valid JSON: ' + e.message); }
  c.review = String(c.review || 'review').replace(/[^\w-]/g, /[a-z\d]/i.test(c.review || 'review') ? '-' : (x) => x.codePointAt(0).toString(36)); // a name with no such letter still gets an id of its own
  c.round = c.round || 1;
  c.title = c.title || document.title || 'Review';
  const pr = !c.set && !c.stage && printOf(c), prk = pr && 1600 / (Math.max(pr.width, pr.height) + 2 * pr.bleed); // a printed page is its own stage, bleed and all
  c.stage = Object.assign(pr ? { width: Math.round((pr.width + 2 * pr.bleed) * prk), height: Math.round((pr.height + 2 * pr.bleed) * prk) } : Array.isArray(c.panels) && c.panels.length ? { width: 1280, height: 720 } : { width: 1920, height: 1080 }, c.stage);
  const nt = normalizeTokens(c.tokens || {});
  c.tokens = nt.tokens; c.uses = nt.uses;
  const models = Object.keys(c.data?.models || {});
  for (const [k, b] of Object.entries(c.uses)) if (b === 'model' && models.length && c.tokens[`${k}-mesh`]) {
    const d = c.tokens[`${k}-mesh`];
    Object.assign(d, { type: 'select', options: models, default: models.includes(d.default) ? d.default : models[0] });
    // Name the color rows after the models' materials ("Wood color"), and drop the rows no material uses.
    const mats = [];
    const list = Object.values(c.data.models).filter((s) => typeof s === 'string'), gl = list.filter(isGlb).map(glbOf);
    for (const s of list) for (const m of isGlb(s) ? glbOf(s).mats.map((x) => x.name) : objParse(s).tris.map((f) => f[3])) if (m && !mats.includes(m)) mats.push(m);
    // A model's own animations are the choices of the Animation row; with none, there is no row.
    const clips = [...new Set(gl.flatMap((g) => g.clips.map((x) => x.name)))], cd = c.tokens[`${k}-clip`];
    if (!clips.length) { delete c.tokens[`${k}-clip`]; delete c.tokens[`${k}-clip-speed`]; }
    else if (cd) {
      Object.assign(cd, { type: 'select', options: [...clips, 'none'], default: clips.includes(cd.default) || cd.default === 'none' ? cd.default : clips.find((x) => !/^(static|rest|reset|bind|[at][-_ ]?pose)$/i.test(x)) || clips[0] });
      const sp = c.tokens[`${k}-spin`]; // a moving model stands still to be watched; the reviewer turns it
      if (sp && sp.default === 30) sp.default = 0;
    }
    if (gl.length && c.tokens[`${k}-flat`]) c.tokens[`${k}-flat`].default = false; // its own normals
    const own = (mesh, name) => { const s = c.data.models[mesh]; return isGlb(s) ? glbOf(s).mats.find((x) => x.name === name) : null; };
    ['color', 'color-2', 'color-3'].forEach((sub, i) => {
      const t = c.tokens[`${k}-${sub}`];
      if (!t) return;
      if (i && i >= Math.max(1, mats.length)) { delete c.tokens[`${k}-${sub}`]; return; }
      const pic = gl.some((g) => g.mats.some((m) => m.name === mats[i] && m.pic));
      if (mats[i] && /^Color \d$/.test(t.label || '')) { t.label = `${hum(mats[i])} ${pic ? 'tint' : 'color'}`; t.hint = pic ? `Laid over the ${mats[i].replace(/[-_]+/g, ' ').toLowerCase()} picture: white leaves it as it is` : `Color of the ${mats[i].replace(/[-_]+/g, ' ').toLowerCase()} parts`; }
      // a glTF material brings its own color: Today's is the default, and an option with another model starts from that model's
      if (!gl.length) return;
      const key = `${k}-${sub}`, meshKey = `${k}-mesh`, set = {}, opts = c.options || [], up = (o, x) => o?.tokens?.[x] ?? (o === opts[0] || !o ? undefined : up(o.extends != null ? opts.find((y) => String(y.id) === String(o.extends)) : opts[0], x));
      const base = own(up(opts[0], meshKey) ?? d.default, mats[i]);
      opts.forEach((o) => { const m = own(up(o, meshKey) ?? d.default, mats[i]); if (m && up(o, key) == null) set[o.id] = m.color; });
      if (base) t.default = base.color;
      for (const o of opts) if (set[o.id] && set[o.id] !== t.default) o.tokens = { ...(o.tokens || {}), [key]: set[o.id] };
    });
  }
  // numbered pictures are drawn smooth and without a ground line, so those two switches would do nothing
  if (c.data?.frames) for (const [k, u] of Object.entries(c.uses)) if (u === 'sprite') {
    const sheets = [c.tokens[`${k}-sheet`]?.default, ...(c.options || []).map((o) => o.tokens?.[`${k}-sheet`])].filter(Boolean);
    if (sheets.length && sheets.every((s) => c.data.frames[s])) { delete c.tokens[`${k}-pixel`]; delete c.tokens[`${k}-ground`]; }
  }
  const tabs = Object.keys(c.data?.luts || {});
  for (const [k, b] of Object.entries(c.uses)) if (b === 'lut' && c.tokens[`${k}-lut`]) {
    const d = c.tokens[`${k}-lut`];
    Object.assign(d, { type: 'select', options: ['none', ...tabs], default: tabs.includes(d.default) ? d.default : 'none' });
  }
  const recs = Object.keys(c.data?.sounds || {});
  for (const [k, b] of Object.entries(c.uses)) if (b === 'sound' && recs.length && c.tokens[`${k}-sound`]) {
    const d = c.tokens[`${k}-sound`];
    Object.assign(d, { type: 'select', options: recs, default: recs.includes(d.default) ? d.default : recs[0] });
  }
  // A sound's "Plays at" row only where an option plays it on the clock; otherwise it plays on click and the row means nothing
  for (const [k, b] of Object.entries(c.uses)) if (b === 'sfx' && c.tokens[`${k}-at`]) {
    const timed = [c.tokens[`${k}-at`].default, ...(c.options || []).map((o) => o.tokens?.[`${k}-at`])].some((v) => v != null && +v >= 0);
    if (!timed) delete c.tokens[`${k}-at`];
  }
  for (const [k, d] of Object.entries(c.tokens)) {
    d.type = d.type || (/^#/.test(d.default) ? 'color' : typeof d.default === 'number' ? 'number' : 'text');
    d.label = d.label || humanize(k);
    d.group = d.group || ({ color: 'Colors', px: 'Sizes', number: 'Values' }[d.type] || 'Other');
  }
  c.widths = c.set ? null : widthsOf(c.widths);
  if (c.set) {
    Object.assign(c, setOf(c));
    if (!c.set.items.length) throw new Error('"set" has no pictures in it');
  }
  if (!Array.isArray(c.options) || !c.options.length) throw new Error('rk-config needs an options array');
  c.checklist = checklistOf(c);
  // Options inherit: each starts from the option named in "extends", else from the first option, and lists only what differs.
  const resolved = {};
  c.options.forEach((o, i) => {
    const from = o.extends != null ? resolved[String(o.extends)] : i ? resolved[String(c.options[0].id)] : null;
    o.tokens = { ...(from || {}), ...(o.tokens || {}) };
    resolved[String(o.id)] = o.tokens;
  });
  // No HTML at all: "panels" builds the page's one template.
  if (Array.isArray(c.panels) && c.panels.length && !document.querySelector('template[data-template="panels"]')) {
    const t = document.createElement('template');
    t.dataset.template = 'panels';
    t.innerHTML = panelsHtml(c);
    document.body.append(t);
    c.template = c.template || 'panels';
  }
  // One template can serve every option: an option with no template of its own uses the first one on the page.
  const first = document.querySelector('template[data-template]');
  for (const o of c.options) if (!o.template && !o.media && !findTemplate(String(o.id)) && first) o.template = c.template || first.dataset.template;
  return c;
}

function fullTokens(t) {
  const out = {};
  for (const [k, d] of tokDefsOf()) out[k] = t && k in t ? t[k] : d.default ?? (d.type === 'color' ? '#888888' : d.type === 'bool' ? false : d.min ?? 0);
  return out;
}
const tokDefsOf = () => Object.entries(cfg.tokens);

/* ---------- persistence ---------- */
function snapshot() {
  return {
    v: 1, id: DR.id, cur: S.cur, cmp: S.cmp, view: S.view, marks: S.marks, verdicts: S.verdicts, ratings: S.ratings, pick: S.pick, approval: S.approval, voice: S.voice, recordings: S.recordings, images: S.images, labels: S.labels, sendSetup: S.sendSetup, guides: S.guides, duelLog: S.duelLog, retime: S.retime, setv: S.setv, checks: S.checks, screen: cfg.set ? S.screen : undefined, width: S.width, team: S.team, notes: S.notes, overall: S.overall, seq: S.seq, revealed: S.revealed, blindPick: S.blindPick, away: S.away,
    opts: S.opts.filter((o) => !o.guest).map((o) => (o.mine ? { ...o } : { id: o.id, ...optTokens(o), layout: o.layout })),
    at: Date.now(),
  };
}
// A picture written into the page itself stays out of the draft unless you changed it: the page has it, and a few of them
// would be more than a browser keeps.
const inPage = (o, k, v) => typeof v === 'string' && v.length > 2000 && v === o.base[k];
// Every value of an option, and which ones the reviewer changed: a page rebuilt with new values keeps its own for the rest.
function optTokens(o) {
  const mine = Object.keys(o.tokens).filter((k) => !same(o.tokens[k], o.base[k]));
  return { tokens: Object.fromEntries(Object.entries(o.tokens).filter(([k, v]) => mine.includes(k) || (cfg.tokens[k]?.type !== 'image' && !inPage(o, k, v)))), own: mine };
}
function hideNames(saved) {
  const own = S.opts.filter((o) => !o.mine), mine = S.opts.filter((o) => o.mine);
  let order = tryLS(() => JSON.parse(localStorage.getItem(KEY + ':order')));
  if (!Array.isArray(order) || order.length !== own.length || !own.every((o) => order.includes(o.id))) {
    order = own.map((o) => o.id);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    tryLS(() => localStorage.setItem(KEY + ':order', JSON.stringify(order)));
  }
  S.opts = [...order.map((id) => own.find((o) => o.id === id)), ...mine];
  S.opts.forEach((o, i) => {
    if (o.mine) return;
    o.real = { label: o.label, summary: o.summary, was: o.was, changes: o.changes, isNew: o.isNew };
    Object.assign(o, { label: `Option ${i + 1}`, summary: '', was: null, changes: [], isNew: false });
  });
  if (!saved || !opt(saved.cur)) S.cur = S.opts[0].id;
  if (!saved || !opt(saved.cmp)) S.cmp = S.opts[1]?.id || S.opts[0].id;
}
function showNames() {
  if (!blinded()) return;
  const names = S.opts.filter((o) => o.real).map((o) => `${o.label} is ${o.real.label}`);
  realNames();
  S.revealed = true;
  renderAll(); changed();
  toast(names.join(' · '), 8000);
}
/* ---------- what comes from outside ----------
   A feedback file, an agent's reply, a link, a colleague's live page and an old draft can hold anything: another program
   wrote them, or someone who means harm. All of it passes through here once, so the rest of the page can trust it: a text
   is a text, a number a number, a color a color, and a picture or a sound is inside the file, never an address this page
   would call. What makes no sense is left out and the rest is kept. */
const MAX_THEIRS = 1000; // notes of one colleague: a page with more would crawl
const cleanText = (v, n = 20000) => (typeof v === 'string' || typeof v === 'number' ? cutAt(plain(v), n) : '');
const cleanNum = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? +v : NaN; return Number.isFinite(n) ? clamp(n, -1e7, 1e7) : undefined; };
const cleanMap = (o, f) => { const out = Object.create(null); for (const [k, v] of Object.entries(isObj(o) ? o : {}).slice(0, 20000)) { const x = f(v, k); if (x !== undefined) out[k] = x; } return out; };
const cleanStars = (v) => { const n = Math.round(cleanNum(v)); return n >= 1 && n <= 5 ? n : undefined; };
const cleanNote = (v) => cleanText(v) || undefined;
const cleanColor = (c) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/-]{1,60}\))$/i.test(c) ? c : '#8e8e93');
const cleanSpan = (a) => (Array.isArray(a) && a.length === 2 && a.every((v) => Number.isFinite(v)) ? a.map(cleanNum) : undefined);
const cleanImages = (l) => listOf(l).filter((x) => isObj(x) && /^data:image\//i.test(x.data)).slice(0, 40)
  .map((x) => ({ name: cleanText(x.name, 80), type: cleanText(x.type, 40), width: cleanNum(x.width) || 0, height: cleanNum(x.height) || 0, data: String(x.data) }));
const cleanVoice = (v) => (isObj(v) && /^data:(audio|video)\//i.test(v.audio) ? { audio: String(v.audio), seconds: clamp(cleanNum(v.seconds) || 0, 0, 3600) } : undefined);
const cleanPlay = (p) => {
  const presses = listOf(p?.presses).filter((x) => x && typeof x.key === 'string' && cleanNum(x.at) >= 0 && cleanNum(x.held) >= 0).slice(0, 1000).map((x) => ({ key: cleanText(x.key, 80), at: +x.at, held: +x.held }));
  return presses.length ? { seconds: clamp(cleanNum(p.seconds) || 0, 0, 3600), speed: cleanNum(p.speed) || 1, presses } : undefined;
};
// A mark with what its kind needs to be drawn, or null. A new field of a mark is read here too, or it is lost on a reload.
const cleanWidth = (w) => (Number.isInteger(w) && w >= 200 && w <= 4000 ? w : undefined);
function cleanMark(m) {
  if (!isObj(m) || typeof m.kind !== 'string' || !m.kind || !['string', 'number'].includes(typeof m.opt)) return null;
  const kind = cleanText(m.kind, 20), out = { opt: String(m.opt), kind };
  for (const k of kind === 'arrow' || kind === 'measure' ? ['x1', 'y1', 'x2', 'y2'] : kind === 'pen' || kind === 'span' ? [] : kind === 'pin' || kind === 'text' ? ['x', 'y'] : ['x', 'y', 'w', 'h'])
    if ((out[k] = cleanNum(m[k])) === undefined) return null;
  if (out.w < 0) { out.x += out.w; out.w = -out.w; }
  if (out.h < 0) { out.y += out.h; out.h = -out.h; }
  if (kind === 'pen') {
    out.pts = listOf(m.pts).slice(0, 20000).filter((p) => Array.isArray(p) && cleanNum(p[0]) !== undefined && cleanNum(p[1]) !== undefined).map((p) => [cleanNum(p[0]), cleanNum(p[1])]);
    if (!out.pts.length) return null;
    if (Array.isArray(m.cuts) && m.cuts.length <= out.pts.length && m.cuts.every((c) => Number.isInteger(c) && c >= 0 && c <= out.pts.length)) out.cuts = [...m.cuts];
  }
  const span = cleanSpan(m.span), size = cleanNum(m.size), t = cleanNum(m.t), id = cleanText(m.id, 80), tags = listOf(m.tags).map(labelName).filter(Boolean).slice(0, 20);
  if (kind === 'span' && !span) return null;
  const more = {
    id: id || undefined, color: cleanColor(m.color), label: cleanText(m.label, 5000), span, t: m.t === null ? null : t, size: size === undefined ? undefined : clamp(size, 0.5, 6),
    tags: tags.length ? tags : undefined, priority: oneOf(PRIORITY, m.priority) ? m.priority : undefined, model: cleanModel(m.model), web: cleanWeb(m.web), spot: cleanSpan(m.spot), also: cleanAlso(m.also),
    screen: cleanText(m.screen, 300) || undefined, part: cleanText(m.part, 300) || undefined, check: typeof m.check === 'string' && checkName(m.check) ? m.check : undefined, clipFile: cleanText(m.clipFile, 300) || undefined,
    play: cleanPlay(m.play), width: cleanWidth(m.width), measure: cleanMeasure(m.measure), voice: cleanVoice(m.voice), images: Array.isArray(m.images) ? cleanImages(m.images) : undefined, private: m.private === true || undefined,
  };
  for (const [k, v] of Object.entries(more)) if (v !== undefined) out[k] = v;
  return out;
}
const cleanLayoutIn = (l) => cleanMap(l, (v) => {
  if (!isObj(v)) return undefined;
  const x = { dx: cleanNum(v.dx), dy: cleanNum(v.dy), s: cleanNum(v.s), hide: v.hide ? true : undefined, idx: Number.isInteger(v.idx) && v.idx >= 0 ? v.idx : undefined };
  return Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined));
});
// Only this page's values, each one fitting its row. A text from someone else can't be an address or a CSS url(): a page may
// show that value as a picture, and the browser would call the address. `here`: from this browser's own draft.
function cleanTokens(t, here) {
  const out = {};
  for (const [k, d] of tokDefs()) if (own(t, k)) {
    const known = S.opts.some((o) => !o.guest && o.base[k] === t[k]), v = known ? t[k] : fitToken(k, t[k]);
    if (v !== undefined && (known || here || d.type !== 'text' || !callsOut(v))) out[k] = v;
  }
  return out;
}
const callsOut = (v) => /(url|image|image-set|src)\s*\(|\\[^]*\(|^\s*(https?|ftp|wss?|javascript|data|blob|file):|^\s*[\\/]{2}/i.test(v.replace(/[\t\n\r]/g, ''));
// A version of their own: its picture (template or clip) is always one of this page's.
function cleanMine(so, here) {
  const from = cleanText(so.from, 200), src = S.opts.find((o) => o.id === from && !o.mine && !o.guest) || S.opts[0], tokens = cleanTokens(so.tokens, here);
  const keys = (l) => listOf(l).filter((k) => own(cfg.tokens, k)), rv = isObj(so.reviewed) && Array.isArray(so.reviewed.keys) ? so.reviewed : null;
  return {
    ...src, id: cleanText(so.id, 200), label: cleanText(so.label, 200) || 'My version', summary: cleanText(so.summary, 2000), mine: true, fam: cleanText(so.fam, 40) || undefined, guest: undefined, real: undefined, from: from || src.id,
    was: isObj(so.was) ? cleanTokens(so.was, here) : null, changes: listOf(so.changes).map((c) => cleanText(c, 1000)), isNew: !!so.isNew,
    tokens: { ...fullTokens(), ...tokens }, base: { ...fullTokens(), ...cleanTokens(so.base, here) }, layout: cleanLayoutIn(so.layout),
    ...(so.byClaude ? { byClaude: cleanText(so.byClaude, 500) } : {}), ...(rv ? { reviewed: { from: cleanText(rv.from, 200), keys: keys(rv.keys), acc: keys(rv.acc), rej: keys(rv.rej) } } : {}),
  };
}
// A page's session: from this browser's draft (`here`), the database or a file. Fields that aren't there stay as the page has them.
function cleanSession(s, here) {
  const str = (v) => cleanText(v, 200) || null, obj = (f) => (v) => (isObj(v) ? f(v) : {}), seen = new Set();
  const fields = {
    marks: (v) => listOf(v).map(cleanMark).filter(Boolean).slice(0, 5000).map((m) => { while (!m.id || seen.has(m.id)) m.id = 'm' + Math.random().toString(36).slice(2, 11); seen.add(m.id); return m; }),
    ratings: (v) => cleanMap(v, cleanStars), notes: (v) => cleanMap(v, cleanNote), overall: (v) => cleanText(v), pick: str, blindPick: str,
    approval: (v) => (oneOf(APPROVAL, v) ? v : null), voice: (v) => cleanVoice(v) || null, images: cleanImages,
    recordings: (v) => listOf(v).filter((x) => isObj(x) && x.file).slice(0, 50).map((x) => ({ file: cleanText(x.file, 300), seconds: cleanNum(x.seconds) || 0 })),
    labels: (v) => listOf(v).map(labelName).filter(Boolean).slice(0, 100), sendSetup: (v) => v !== false, revealed: (v) => !!v,
    guides: (v) => (isObj(v) ? cleanGuides(v) : undefined), duelLog: (v) => (isObj(v) ? { win: str(v.win), beat: listOf(v.beat).map(str).filter(Boolean), ties: cleanNum(v.ties) || 0 } : null),
    retime: obj((v) => cleanMap(v, cleanEdits)), team: obj((v) => cleanMap(v, (e, k) => (k.includes('|') && isObj(e) ? teamBits(e) : undefined))),
    verdicts: obj((v) => cleanMap(v, (x) => (isObj(x) ? { ...(typeof x.ok === 'boolean' ? { ok: x.ok } : {}), ...(x.text ? { text: cleanText(x.text, 1000) } : {}), ...(x.seen ? { seen: true } : {}) } : undefined))),
    view: (v) => (['single', 'side', 'wipe', 'overlay', 'grid', 'widths'].includes(v) ? v : undefined), seq: (v) => (Number.isInteger(v) && v >= 0 && v < 1e9 ? v : undefined),
  };
  const out = {};
  for (const [k, f] of Object.entries(fields)) if (s[k] !== undefined) { const v = f(s[k]); if (v !== undefined) out[k] = v; }
  return out;
}
function realNames() {
  if (!S.opts.some((o) => o.real)) return;
  for (const o of S.opts) if (o.real) { Object.assign(o, o.real); delete o.real; }
  const own = cfg.options.map((c) => opt(String(c.id))).filter(Boolean);
  S.opts = [...own, ...S.opts.filter((o) => !own.includes(o))];
}
// Your own session back, from a file or a database: private notes and what you said on them never leave this page, so they
// are not in it. They stay, and a note that is private here stays private.
function restoreOwn(s, here = false) {
  const priv = S.marks.filter((m) => m.private), ids = new Set(priv.map((m) => m.id)), said = Object.entries(S.team).filter(([k]) => k[0] === '|' && ids.has(k.slice(1)));
  restore(s, here);
  if (!priv.length || !isObj(s) || s.v !== 1) return;
  S.marks = [...S.marks.filter((m) => !ids.has(m.id)), ...priv.filter((m) => opt(m.opt))];
  for (const [k, e] of said) S.team[k] = e;
}
/* A page rebuilt without an option, or a set without a picture: what you said about it stays in the draft (S.away), out of
   the feedback, and is back when the option is. */
function restore(s, here = false) {
  if (!isObj(s) || s.v !== 1) return;
  const was = isObj(s.away) ? s.away : {}, away = { marks: [], opts: [], setv: {} };
  for (const so of [...listOf(s.opts), ...listOf(was.opts)].slice(0, 500)) {
    if (!isObj(so)) continue;
    const o = opt(so.id);
    if (o && so.mine) Object.assign(o, cleanMine(so, here)); // all of it: here the same id may be another version
    else if (o) {
      const t = cleanTokens(so.tokens, here), its = Array.isArray(so.own) ? so.own : null; // with its own list, the page's values stand for the rest
      o.tokens = its ? { ...o.base, ...Object.fromEntries(Object.entries(t).filter(([k]) => its.includes(k))) } : { ...o.tokens, ...t };
      o.layout = cleanLayoutIn(so.layout);
    } else if (so.mine && cleanText(so.id)) S.opts.push(cleanMine(so, here));
    else if (cleanText(so.id) && (listOf(so.own).length || (isObj(so.layout) && Object.keys(so.layout).length))) away.opts.push(so);
  }
  Object.assign(S, cleanSession(s, here));
  S.checks = cleanChecks(s.checks);
  if (!blinded()) realNames(); // picked elsewhere: the names show here too
  S.seq = Math.max(S.seq || 0, ...S.opts.map((o) => +/^mine-(\d{1,9})$/.exec(o.id)?.[1] || 0));
  if (cfg.widths && s.width >= 200 && s.width <= 4000) S.width = Math.round(s.width);
  if (S.view === 'widths' && !cfg.widths) S.view = 'single';
  if (cfg.set) {
    const all = { ...was.setv, ...s.setv };
    S.setv = cleanSetv(all);
    away.setv = Object.fromEntries(Object.entries(all).filter(([k]) => !(k in S.setv)));
    if (S.screens.includes(s.screen)) S.screen = s.screen;
  }
  const had = cleanSession({ marks: was.marks, pick: was.pick }, here);
  const ids = new Set(), marks = [...(S.marks || []), ...(had.marks || [])].filter((m) => m && (!m.id || (!ids.has(m.id) && ids.add(m.id))));
  S.marks = marks.filter((m) => opt(m.opt));
  away.marks = marks.filter((m) => !opt(m.opt));
  const pick = S.pick || had.pick || null;
  S.pick = pick && opt(pick) ? pick : null;
  if (pick && !S.pick) away.pick = pick;
  S.away = away.pick || away.marks.length || away.opts.length || Object.keys(away.setv).length ? away : undefined;
  if (opt(s.cur)) S.cur = s.cur;
  if (opt(s.cmp)) S.cmp = s.cmp;
}
// The page exactly as a snapshot has it. Marks still here stay the same objects, so one being written or dragged goes on.
const KEPT = ['marks', 'ratings', 'pick', 'approval', 'voice', 'recordings', 'images', 'labels', 'sendSetup', 'guides', 'duelLog', 'retime', 'team', 'notes', 'overall', 'view', 'seq', 'revealed', 'blindPick', 'verdicts'];
function become(s) {
  const old = new Map(S.marks.map((m) => [m.id, m])), guests = S.opts.filter((o) => o.guest);
  if (S.revealed) s = { ...s, revealed: true }; // names once seen stay seen
  S.opts = S.opts.filter((o) => !o.mine && !o.guest);
  for (const o of S.opts) { o.tokens = { ...o.base }; o.layout = {}; }
  for (const k of KEPT) S[k] = s[k];
  for (const k of ['ratings', 'notes', 'verdicts', 'team', 'retime']) S[k] ||= {};
  S.marks ||= []; S.pick ??= null; S.overall ||= ''; S.setv = {}; S.seq ||= 0;
  restore(clone(s), true);
  S.opts.push(...guests);
  S.marks = S.marks.map((m) => { const o = old.get(m.id); if (!o) return m; for (const k of Object.keys(o)) delete o[k]; return Object.assign(o, m); });
  if (!opt(S.cur)) S.cur = S.opts[0].id;
  if (!opt(S.cmp)) S.cmp = S.opts[0].id;
}

/* The draft is kept in this browser on every change (localStorage). When there is no room (pictures and voice notes fill it),
   the words and marks stay there and each picture or sound goes to IndexedDB under its own fingerprint ("rk-media:…" in the
   draft); where that fails too, the page says so. Another tab, or another device through the db, can write the same draft:
   what they changed and what you changed since you last had the same are both kept. */
const DR = { id: undefined, saw: undefined, key: '', text: '', base: null, light: false, full: 0, kept: new Set(), busy: 0, bad: '', told: '', noDb: false, wait: false };
let rev = 0, savedRev = 0; // changes made, and the last one that is in a file or the db
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const parse = (t) => tryLS(() => JSON.parse(t));
const refs = new Map(), datas = new Map(); // a picture's or sound's data <-> its short name
function refOf(d) {
  let r = refs.get(d);
  if (!r) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < d.length; i++) { const c = d.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    r = `rk-media:${d.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
    refs.set(d, r); datas.set(r, d);
  }
  return r;
}
const lighter = (o) => JSON.stringify(o, (k, v) => (typeof v === 'string' && v.length > 2000 && v.startsWith('data:') ? refOf(v) : v));
const REF = /rk-media:[\w-]+/g;
const isRef = (v) => typeof v === 'string' && v.startsWith('rk-media:');
function fillRefs(o, lost) { // puts the data back, in place; lost gets the names nobody has
  for (const [k, v] of Object.entries(o || {})) {
    if (isRef(v)) { if (datas.has(v)) o[k] = datas.get(v); else lost?.add(v); } else if (v && typeof v === 'object') fillRefs(v, lost);
  }
  return o;
}
let idbP = null;
const idb = (mode, f) => (idbP ||= new Promise((ok, no) => {
  const r = indexedDB.open('betterartifacts', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kept');
  r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error);
})).then((db) => new Promise((ok, no) => {
  const t = db.transaction('kept', mode), q = f(t.objectStore('kept'));
  t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error);
})).catch((e) => { idbP = null; throw e; });

function keepDraft() {
  const key = draftKey(), there = tryLS(() => localStorage.getItem(key));
  if (there && there !== DR.text) { const t = parse(there); if (t?.v === 1 && takeDraft(t, key)) queueMicrotask(showTaken); }
  DR.id = newId();
  const snap = { ...snapshot(), after: DR.saw }, put = (t) => { try { localStorage.setItem(key, t); DR.text = t; return true; } catch { return false; } };
  DR.key = key;
  // while the pictures are kept apart, everything together is tried again only once it got clearly smaller
  let light = DR.light ? lighter(snap) : '', size = light.length;
  if (light) for (const r of light.match(REF) || []) size += (datas.get(r) || '').length;
  if (!light || size < DR.full * 0.9) {
    const text = JSON.stringify(snap);
    if (put(text)) { if (DR.light) { DR.light = false; DR.kept.clear(); } DR.bad = ''; return; }
    DR.light = true; DR.full = text.length; // no room, or no storage at all
    light ||= lighter(snap);
  }
  const inLS = put(light), need = [...new Set(light.match(REF) || [])].filter((r) => datas.has(r) && !DR.kept.has(r));
  if (inLS && !need.length) { if (!DR.busy) DR.bad = ''; return; }
  DR.busy++;
  idb('readwrite', (st) => {
    for (const r of need) st.put(datas.get(r), `${KEY}|${r}`);
    return inLS ? null : st.put(light, `draft|${key}`);
  }).then(() => { need.forEach((r) => DR.kept.add(r)); return ''; }, () => (inLS ? 'media' : 'all'))
    .then((bad) => { DR.busy--; DR.bad = bad; tellKept(); });
}
const hasWork = () => saidAnything() || S.marks.length > 0;
// Said once when the browser can't keep the feedback, and once when it can again. A db that has it is as good.
const notKept = () => (DR.bad && !(caps.db && !DR.noDb && !S.marks.some((m) => m.private)) ? DR.bad : '');
function tellKept() {
  const bad = notKept();
  if (DR.wait || bad === DR.told || (bad && !hasWork())) return;
  DR.told = bad;
  livePanel();
  toast(bad ? KEPT_NOTE[bad] : 'This browser keeps your feedback again', bad ? 12000 : 4000);
}
const KEPT_NOTE = {
  all: 'This browser can\'t keep your feedback: closing the page loses it. Save my feedback as a file (in More) before you close it.',
  media: 'This browser has no room left for your pictures and voice notes. Your words and marks are kept. Save my feedback as a file (in More) before you close the page.',
};
const keptNote = () => (notKept() ? `<div class="rk-sec rk-unkept"><p class="rk-hint"><b>Not kept.</b> ${KEPT_NOTE[notKept()].replace(/ Save my feedback as a file .*/, '')} <button class="rk-link" data-act="save-file">Save my feedback as a file</button></p></div>` : '');

/* Two versions of one session made into one: base is the last they had in common. What only one of them changed is taken
   from that one; where both changed the same thing yours stays, and two texts are both kept. */
const J = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [c]) => (a < c ? -1 : 1))) : v)); // the same whatever order the keys came in
function merge3(b, m, t, path = '') {
  if (J(m) === J(t) || J(t) === J(b)) return m;
  if (J(m) === J(b)) return t;
  if (m == null) return t;
  if (t == null) return m;
  const list = Array.isArray(m) && Array.isArray(t);
  if (list && [...m, ...t].every((x) => x && typeof x === 'object' && x.id)) {
    const by = (a) => new Map((Array.isArray(a) ? a : []).map((x) => [x.id, x])), B = by(b), M = by(m), T = by(t);
    return [...new Set([...T.keys(), ...M.keys()])].map((id) => merge3(B.get(id), M.get(id), T.get(id), path)).filter((x) => x != null);
  }
  if (list) {
    if (!/\/(images|recordings|labels|replies|reactions|tags)$/.test(path)) return m;
    const has = (a, x) => (Array.isArray(a) ? a : []).some((y) => J(y) === J(x));
    return [...t.filter((x) => has(m, x) || !has(b, x)), ...m.filter((x) => !has(t, x) && !has(b, x))];
  }
  if (typeof m === 'object' && typeof t === 'object' && !Array.isArray(m) && !Array.isArray(t)) {
    const out = {};
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = merge3(b?.[k], m[k], t[k], `${path}/${k}`); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (typeof m === 'string' && typeof t === 'string' && /^\/(overall$|notes\/)/.test(path)) return m.includes(t) ? m : t.includes(m) ? t : `${t}\n${m}`;
  return m;
}
// A snapshot to compare: only the values the reviewer changed, pictures by name, no word of when it was made.
function plainSnap(s) {
  s = parse(lighter(s || {})) || {};
  const a = s.away;
  if (a) { s.marks = [...(s.marks || []), ...(a.marks || [])]; s.opts = [...(s.opts || []), ...(a.opts || [])]; if (a.setv) s.setv = { ...a.setv, ...s.setv }; s.pick ||= a.pick; }
  for (const k of ['v', 'id', 'after', 'at', 'away', 'trail']) delete s[k];
  for (const o of Array.isArray(s.opts) ? s.opts : []) {
    const w = opt(o.id);
    if (o.mine || !o.tokens) continue;
    o.tokens = Object.fromEntries(Object.entries(o.tokens).filter(([k, v]) => (o.own ? o.own.includes(k) : w && !same(v, w.base[k]))));
    delete o.own;
  }
  return s;
}
// Their version of this session, made into one with what is on this page. Which option you look at stays yours.
function takeIn(theirs, base) {
  const m = plainSnap(snapshot()), t = plainSnap(theirs), b = plainSnap(base);
  // the same name for two versions of your own, made apart: both stay
  for (const o of t.opts || []) {
    const mine = o.mine && (m.opts || []).find((x) => x.id === o.id);
    if (!mine || (b.opts || []).some((x) => x.id === o.id) || J([mine.tokens, mine.label]) === J([o.tokens, o.label])) continue;
    const from = o.id, to = `mine-${(m.seq = t.seq = Math.max(m.seq || 0, t.seq || 0) + 1)}`;
    o.id = to;
    for (const x of t.marks || []) if (x.opt === from) x.opt = to;
    for (const k of ['notes', 'ratings', 'retime']) if (t[k] && from in t[k]) { t[k][to] = t[k][from]; delete t[k][from]; }
    if (t.pick === from) t.pick = to;
  }
  const out = merge3(b, m, t);
  for (const k of ['cur', 'cmp', 'view', 'screen']) out[k] = m[k];
  out.seq = Math.max(m.seq || 0, t.seq || 0);
  out.v = 1;
  for (const o of out.opts || []) if (!o.mine) o.own = Object.keys(o.tokens || {});
  const same3 = J({ ...out, cur: 0 }) === J({ ...m, v: 1, cur: 0, opts: (m.opts || []).map((o) => (o.mine ? o : { ...o, own: Object.keys(o.tokens || {}) })) });
  if (same3) return false;
  undoStack.length = redoStack.length = 0; // an undo from before would take theirs away
  become(fillRefs(out));
  bringMedia();
  return true;
}
// The draft another tab wrote. When they had all of mine, what is gone from theirs was deleted there; else it is only not there yet.
function takeDraft(t, key) {
  const here = DR.key === key, base = !here ? null : t.after && t.after === DR.id ? parse(DR.text) : DR.base;
  const news = takeIn(t, base);
  DR.key = key; DR.base = t; DR.saw = t.id;
  return news;
}
// Another tab of this browser changed the draft: take it in, so neither writes over the other.
function takeTab() {
  const key = draftKey(), there = tryLS(() => localStorage.getItem(key));
  if (!there || there === DR.text) return;
  const t = parse(there);
  if (t?.v !== 1) return;
  const news = takeDraft(t, key), said = (x) => { const { marks, notes, ratings, pick, overall, team, setv } = plainSnap(x); return J([marks, notes, ratings, pick, overall, team, setv]); };
  DR.text = there; DR.id = t.id;
  if (news) showTaken();
  if (said(snapshot()) !== said(t)) setTimeout(() => { if (DR.text === there) changed(); }, 100 + Math.random() * 300); // both wrote at once: now one has both
}
function showTaken() {
  const a = document.activeElement;
  renderTop(); renderScreens(); renderStages(); renderSendState();
  if (a?.dataset?.note != null || !document.hasFocus()) renderPanel(); else livePanel();
}
// Pictures and sounds kept apart come back a moment after the draft; also any draft that didn't fit beside the others.
async function bringMedia() {
  const need = new Set();
  fillRefs({ marks: S.marks, images: S.images, voice: S.voice, away: S.away, opts: S.opts }, need);
  if (!need.size || DR.bringing) return;
  DR.bringing = true;
  let lost = new Set(need);
  for (let n = 0; n < 4 && lost.size; n++) { // another tab may still be writing them
    if (n) await new Promise((r) => setTimeout(r, 400 * n));
    for (const r of lost) { const d = await idb('readonly', (st) => st.get(`${KEY}|${r}`)).catch(() => null); if (typeof d === 'string') { datas.set(r, d); refs.set(d, r); DR.kept.add(r); } }
    lost = new Set();
    fillRefs({ marks: S.marks, images: S.images, voice: S.voice, away: S.away, opts: S.opts }, lost);
  }
  if (lost.size) {
    for (const o of [S, ...S.marks]) { if (isRef(o.voice?.audio)) o.voice = null; if (o.images) o.images = o.images.filter((x) => !isRef(x.data)); }
    toast(`${lost.size === 1 ? 'A picture or voice note' : `${lost.size} pictures or voice notes`} could not be read back from this browser`, 7000);
  }
  DR.bringing = false;
  DR.light = true; DR.full = 5e6; // about what a browser gives
  showTaken();
}
async function bringDraft() {
  bringMedia();
  const key = draftKey(), at = `draft|${key}`, start = clone(snapshot());
  const text = await idb('readonly', (st) => st.get(at)).catch(() => null), t = text && parse(text);
  if (t?.v === 1 && (!DR.text || (t.at || 0) > (parse(DR.text)?.at || 0))) { if (takeIn(t, start)) { showTaken(); changed(); } }
  else if (t && !DR.light) idb('readwrite', (st) => st.delete(at)).catch(() => {});
  // nothing here uses the pictures kept apart any more
  const used = tryLS(() => Object.keys(localStorage).some((k) => (k === KEY || k.startsWith(KEY + '@')) && localStorage.getItem(k).includes('rk-media:')));
  if (used === false && !t && !DR.light) idb('readwrite', (st) => st.delete(IDBKeyRange.bound(`${KEY}|`, `${KEY}|\uffff`))).catch(() => {});
}
// The words still in the note box, and what the db doesn't have yet.
function flushDraft(closing) {
  flushNote();
  draftNow();
  if (caps.db && rev !== dbRev) { clearTimeout(dbTimer); saveDb('draft', null, closing); if (closing) dbTimer = setTimeout(() => saveDb('draft'), 4000); } // still here after all: the rest too
}
function flushNote() {
  if (popMark) { const v = $('input', els.pop).value.trim(); if (v && v !== popMark.label) { popMark.label = v; changed(); } }
}
function bindKeeping() {
  addEventListener('storage', (e) => {
    if (e.key === 'rk:reviewer' && reviewerName() && !sameName(reviewerName(), e.newValue)) { // the name was changed in another window: this one keeps its own, and its own draft
      tryLS(() => sessionStorage.setItem('rk:reviewer', reviewerName()));
      if (DR.text && draftKey() !== DR.key) keepDraft();
    } else if (e.key === draftKey()) takeTab();
  });
  addEventListener('pageshow', (e) => { if (e.persisted) takeTab(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return flushDraft(!DR.bad);
    takeTab();
    if (caps.db && rev !== dbRev) { clearTimeout(dbTimer); dbTimer = setTimeout(() => saveDb('draft'), 1000); }
  });
  addEventListener('pagehide', () => flushDraft(!DR.bad));
  addEventListener('focus', takeTab);
  // asked only while closing would lose something: a recording still running, or feedback this browser could not keep
  addEventListener('beforeunload', (e) => {
    flushNote();
    draftNow();
    if (voiceRec || screenRec || (rev !== savedRev && (notKept() || DR.busy) && hasWork())) { e.preventDefault(); e.returnValue = ''; }
  });
}
// A draft with voice notes or pictures in it takes a while to write, so a big one is written once a second at most, and
// at once when the page is hidden or left. A small one is written with every change.
let draftTimer = 0, draftBig = false;
function writeDraft() {
  clearTimeout(draftTimer); draftTimer = 0;
  keepDraft();
  draftBig = DR.text.length > 2e5 || (DR.light && DR.full > 2e5);
}
const draftNow = () => { if (draftTimer) writeDraft(); };
function changed() {
  rev++;
  if (draftBig) draftTimer ||= setTimeout(writeDraft, 1000); else writeDraft();
  clearTimeout(dbTimer);
  dbTimer = setTimeout(() => saveDb('draft'), 4000);
  tellKept();
  renderSendState();
  liveSoon();
  sessionSaid();
}
function pushUndo(all) { // all: the whole session, for a step that replaces it
  undoStack.push(copyOf(all ? { all: snapshot() } : editable()));
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
}
const editable = () => ({ opts: S.opts.filter((o) => !o.guest).map((o) => ({ ...o })), marks: S.marks, retime: S.retime, setv: S.setv, pick: S.pick, images: S.images, voice: S.voice, checks: S.checks });
// A copy for undo. Text is shared with the original, so 80 steps back don't hold 80 copies of every picture and voice note;
// so are the points of pen lines, which are never changed in place, only replaced.
const copyOf = (x, k) => (Array.isArray(x) ? (k === 'pts' ? x : x.map((y) => copyOf(y))) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([q, v]) => [q, copyOf(v, q)])) : x);
function applyEditable(e) { // a presenter's version lent to you stays as it is
  if (e.all) { become(e.all); return optsGone(); }
  const back = e.pick && !opt(e.pick) ? e.pick : null; // your pick comes back with the version it was on
  S.opts = [...e.opts, ...S.opts.filter((o) => o.guest)]; S.marks = e.marks; S.retime = e.retime || {}; S.setv = e.setv || {}; S.images = e.images; S.voice = e.voice;
  if (!blinded()) realNames(); // from before the names were shown
  if (back && !S.pick) S.pick = back;
  optsGone(); S.checks = e.checks || {};
}
// A version went (deleted, or undone): nothing on the page may still point at it.
function optsGone() {
  if (S.pick && !opt(S.pick)) S.pick = null;
  if (!opt(S.cur)) S.cur = S.opts[0].id;
  if (!opt(S.cmp)) S.cmp = S.opts[0].id;
  if (S.sel && !opt(S.sel.opt)) S.sel = null;
  if (S.duel && [S.duel.champ, ...S.duel.queue].some((id) => !opt(id))) duelEnd(false);
  if (S.accept && !opt(S.accept.id)) acceptEnd();
}
function undo(redo) {
  popClose(); // words being typed on a mark go with it, and come back with it
  const from = redo ? redoStack : undoStack, to = redo ? undoStack : redoStack;
  if (!from.length) return toast(redo ? 'Nothing to redo' : 'Nothing to undo');
  const e = from.pop(), setv = S.setv, marks = S.marks;
  to.push(copyOf(e.all ? { all: snapshot() } : editable()));
  applyEditable(e);
  if (cfg.set && S.view !== 'grid') { // show the picture it changed
    const lone = (a, b) => a.filter((m) => !b.some((x) => x.id === m.id)).map((m) => m.screen);
    const ids = [...new Set([...S.screens.filter((id) => setv[id] !== S.setv[id]), ...lone(marks, S.marks), ...lone(S.marks, marks)])];
    if (ids.length === 1 && S.screens.includes(ids[0])) S.screen = ids[0];
  }
  renderAll(); changed();
}

/* ---------- shell ----------
   Where a control goes, so the page stays quiet as features are added:
   the rail holds the few tools everyone needs, with their names; the bar above the pictures holds how they are laid
   out, and while marking, the shapes and what a mark means; anything that changes how you look at the pictures is a row
   in the View menu, anything that takes feedback in or out is a row in the More menu. Only Send is in solid color. */
const toolButton = ([t, tip]) => `<button data-tool="${t}" title="${tip}" aria-label="${tip}">${ico(t)}</button>`;
const railTool = (t, name) => { const tip = TOOLS.find((x) => x[0] === t)[1]; return `<button data-tool="${t}" title="${tip}" aria-label="${name}: ${tip}">${ico(t)}<span>${name}</span></button>`; };
const flyRow = (attrs, icon, name, key, tip, end = '') => `<button ${attrs} title="${esc(tip)}">${ico(icon)}<span>${esc(name)}</span>${end}${key ? `<kbd>${key}</kbd>` : ''}</button>`;
const flyOf = (name) => $(`.rk-fly[data-name="${name}"]`, els.root);
function flyClose(focus) {
  for (const f of $$('.rk-fly', els.root)) if (!f.hidden) { f.hidden = true; if (focus) f._by?.focus(); }
  for (const b of $$('[data-fly]', els.root)) b.setAttribute('aria-expanded', 'false');
}
function flyToggle(name, btn, byKey) {
  const f = flyOf(name), show = f.hidden;
  flyClose(); els.menu.hidden = true;
  if (!show) return;
  // opened from a button that is itself in a menu (Back): hang it from the button on the page
  const by = btn && btn.getClientRects().length && !btn.closest('.rk-menu') ? btn : $$(`[data-fly="${name}"]`, els.root).find((b) => b.getClientRects().length && !b.closest('.rk-menu')) || btn;
  f.hidden = false; f._by = by;
  by.setAttribute('aria-expanded', 'true');
  hang(f, by);
  if (byKey) stops(f)[0]?.focus({ preventScroll: true });
}
// a menu under its button, kept on the screen; on a phone, over the bar at the bottom or under the top row
function hang(f, by) {
  const r = by.getBoundingClientRect(), w = f.offsetWidth, h = f.offsetHeight;
  const under = r.bottom + 6 + h <= innerHeight - 8;
  Object.assign(f.style, { bottom: '', left: Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px', top: (under ? r.bottom + 6 : Math.max(8, Math.min(r.top - 6 - h, innerHeight - h - 8))) + 'px' });
}
// a list opened from the View menu (guides, checks) takes the menu's place, with a way back
const viewButton = () => { const all = $$('[data-fly="view"]', els.root).filter((b) => !b.closest('.rk-menu')); return all.find((b) => b.getClientRects().length) || all[0]; };
function menuFromView(html, name) {
  const first = els.menu.hidden, by = viewButton();
  flyClose();
  els.menu.setAttribute('aria-label', name);
  keepPlace(els.menu, () => { els.menu.innerHTML = `<button class="rk-menuback" role="menuitem" data-fly="view" title="Back to the View menu">${ico('back')}<span>View</span></button>` + html; });
  els.menu.hidden = false;
  if (by) hang(els.menu, by);
  if (first && byKey) ($('[aria-checked="true"]', els.menu) || $('button', els.menu)).focus({ preventScroll: true });
}
function menuClose(focus) { if (els.menu.hidden) return; els.menu.hidden = true; if (focus) viewButton()?.focus({ preventScroll: true }); }
// on a phone the layout of the options is in the View menu; elsewhere it sits above the pictures
function placeViews() {
  const views = $('.rk-views', els.root), cmp = els.cmpWrap, home = $('.rk-vbar', els.root), fly = $('.rk-flyviews', els.root);
  const to = narrow() ? fly : home;
  if (views.parentElement === to) return;
  if (to === fly) fly.append(views, cmp); else { home.insertBefore(cmp, $('.rk-viewb', home)); home.insertBefore(views, $('.rk-viewb', home)); }
}
/* Light, dark, or as the system is set. The reviewer's own choice wins over the page's, and holds for every review page. */
function setTheme(v) {
  tryLS(() => (v ? localStorage.setItem('rk:theme', v) : localStorage.removeItem('rk:theme')));
  themeApply();
}
function themeApply() {
  const el = document.documentElement, own = tryLS(() => localStorage.getItem('rk:theme'));
  els.hostTheme ??= el.dataset.theme || ''; // what the place this page is shown in asked for
  const v = [own, cfg.theme?.mode, els.hostTheme].find((x) => x === 'light' || x === 'dark');
  if (v) el.dataset.theme = v; else delete el.dataset.theme;
  $$('[data-theme]', els.root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === (own || '')));
}
function buildShell() {
  const root = document.createElement('div');
  root.className = 'rk';
  root.innerHTML = `
  <claude-header class="rk-top" role="banner">
    <div class="rk-title"><b role="heading" aria-level="1"></b><span></span></div>
    <div class="rk-tabs" role="tablist" aria-label="Options"></div>
    <button class="rk-btn rk-livepill" data-act="live-now" title="Who is here, and who presents" hidden><i></i>Live<b class="rk-lcount"></b></button>
    <button class="rk-icon rk-moreb" data-fly="more" aria-expanded="false" title="More: review together, open or save a file, print, help" aria-label="More">${ico('more')}</button>
    <button class="rk-btn rk-primary rk-send" data-act="send" title="Send your pick, stars, notes and marks">${ico('send')}<span class="rk-long">Send feedback</span><span class="rk-short">Send</span></button>
  </claude-header>
  <div class="rk-body">
    <div class="rk-tools" role="group" aria-label="Tools">
      ${railTool('look', 'Look')}${railTool('pin', 'Note')}
      <button data-act="draw" title="Draw on the picture: pen (D), circle (O), arrow (A), cross (X), box (Q) or text" aria-label="Draw on the picture">${ico('pen')}<span>Draw</span></button>
      ${railTool('move', 'Move')}
      <hr>
      <button data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${ico('undo')}<span>Undo</span></button>
      <button data-act="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${ico('redo')}<span>Redo</span></button>
      <button class="rk-railview" data-fly="view" aria-expanded="false" title="How the options are laid out, and aids like guides" aria-label="View">${ico('sliders')}<span>View</span></button>
    </div>
    <main class="rk-main">
      <div class="rk-vbar">
        <p class="rk-ask-q"></p>
        <div class="rk-marking" role="group" aria-label="Marking" hidden>
          <div class="rk-shapes" role="group" aria-label="Shape">${TOOLS.filter(([t]) => DRAWS.includes(t)).map(toolButton).join('')}</div>
          <div class="rk-means" role="group" aria-label="What the mark means">${MARK_COLORS.map((m) => `<button class="rk-sw" data-color="${m.c}" title="${m.label}" aria-label="${m.label}" style="--c:${m.c}"><i></i><span>${m.name}</span></button>`).join('')}</div>
          <div class="rk-edits" role="group" aria-label="Your marks">${TOOLS.filter(([t]) => ['select', 'erase'].includes(t)).map(toolButton).join('')}</div>
          <div class="rk-meas" role="group" aria-label="Measure">
            <div class="rk-seg"><button data-measmode="length" title="Sizes and distances">Length</button><button data-measmode="color" title="Read a color, or the contrast between two">Color</button></div>
            <output class="rk-mread" aria-live="polite"></output>
            <button class="rk-btn" data-act="meas-dropper" title="Take that color with the browser's own dropper" hidden>${ico('dropper')}<span>Use the dropper</span></button>
            <button class="rk-btn" data-act="meas-keep" title="Keep this as a note with its numbers (Enter)" disabled>${ico('pin')}<span>Keep as a note</span></button>
            <button class="rk-icon" data-act="meas-done" title="Stop measuring (Esc)" aria-label="Stop measuring">×</button>
          </div>
        </div>
        <label class="rk-cmp" title="Compare with"><span>with</span><select aria-label="Compare with"></select></label>
        <div class="rk-seg rk-views" role="group" aria-label="View">
          <button data-view="single" title="One at a time (hold Space, or the Hold button, to see ${esc(baseline().label)})" aria-label="One at a time">${ico('single')}<span>One</span></button>
          <button data-view="side" title="Side by side (S)" aria-label="Side by side">${ico('side')}<span>Side by side</span></button>
          <button data-view="wipe" title="Wipe: one over the other, drag the line (W)" aria-label="Wipe compare">${ico('wipe')}<span>Wipe</span></button>
          <button data-view="overlay" title="Overlay: one on top of the other, see-through, or only the differences (L)" aria-label="Overlay compare">${ico('overlay')}<span>Overlay</span></button>
          <button data-view="grid" title="${cfg.set ? 'Every picture (G)' : 'All options (G)'}" aria-label="${cfg.set ? 'All: every picture' : 'All options'}">${ico('grid')}<span>All</span></button>
        </div>
        <button class="rk-icon rk-viewb" data-fly="view" aria-expanded="false" title="View aids: marks, guides, readability checks, your own backdrop" aria-label="View aids">${ico('sliders')}</button>
      </div>
      <nav class="rk-screens" aria-label="${cfg.set ? 'Pictures' : 'Screens'}" hidden></nav>
      <nav class="rk-screens rk-widths" aria-label="Width of the layout" hidden></nav>
      <div class="rk-stages"></div>
      <div class="rk-duel" role="group" aria-label="Pick by elimination" hidden></div>
      <div class="rk-duel rk-walk" role="group" aria-label="One at a time" hidden></div>
      <div class="rk-transport rk-media" hidden>
        <button class="rk-icon rk-playb" data-act="play" title="Play or pause everything (K)" aria-label="Play or pause">${ico('play')}</button>
        <div class="rk-seg rk-frames"><button data-act="step-" title="Back one frame (,)" aria-label="Back one frame">${ico('stepb')}</button><button data-act="step+" title="Forward one frame (.)" aria-label="Forward one frame">${ico('stepf')}</button></div>
        <div class="rk-scrub"><div class="rk-rt" aria-hidden="true"></div><div class="rk-spans" aria-hidden="true"></div><div class="rk-sect" hidden><b data-sect="a" title="Start of the section: drag, or press [ to set it here"></b><b data-sect="b" title="End of the section: drag, or press ] to set it here"></b></div><input type="range" class="rk-seek" min="0" max="1" step="0.001" value="0" aria-label="Time in the loop" title="Drag to move through the loop"><div class="rk-moments"></div></div>
        <output class="rk-time" aria-live="off">0.00 s</output>
        <button class="rk-icon rk-speed" data-act="speed" title="Playback speed: slow motion, then backwards" aria-label="Playback speed">1×</button>
        <button class="rk-icon" data-act="mute" title="Sound on or off (only the option in focus plays sound)" aria-label="Sound">${ico('sound')}</button>
        <button class="rk-btn rk-timeb" data-fly="time" aria-expanded="false" title="Speed, loop, one stretch, notes on a stretch, and trying another timing" aria-label="Timing">${ico('timing')}<span>Timing</span></button>
      </div>
    </main>
    <aside class="rk-panel" aria-label="Your review">
      <button class="rk-grip" data-act="sheet" aria-label="Show or hide the panel" title="Show or hide the panel"><i></i></button>
      <div class="rk-phead"><div class="rk-seg rk-ptabs" role="tablist" aria-label="Panel">
        <button role="tab" id="rk-t-feedback" aria-controls="rk-pbody" data-panel="feedback" title="Pick an option, rate them and write notes">Feedback<span class="rk-count"></span></button><button role="tab" id="rk-t-tweak" aria-controls="rk-pbody" data-panel="tweak" title="Change the values of the option you see">Tweak</button><button role="tab" id="rk-t-history" aria-controls="rk-pbody" data-panel="history" title="Earlier rounds and what came of each note" hidden>History</button>
      </div><button class="rk-icon rk-fold" data-act="fold" aria-pressed="false" title="Hide the panel so the pictures get the whole width (F)" aria-label="Hide the panel">${ico('fold')}</button></div>
      <div class="rk-coach" hidden></div>
      <div class="rk-pbody" id="rk-pbody" role="tabpanel"></div>
      <div class="rk-edbar" role="group" aria-label="Your changes" hidden></div>
    </aside>
  </div>
  <input type="file" accept="image/*,video/*" hidden class="rk-file">
  <input type="file" accept="application/json,.json" multiple hidden class="rk-jsonfile">
  <div class="rk-fly" data-name="view" role="group" aria-label="View" hidden>
    <div class="rk-flyviews"></div>
    ${flyRow('data-act="marks"', 'eye', 'Notes and marks', 'M', 'Show or hide marks (M)')}
    ${flyRow('data-tool="measure"', 'measure', 'Measure and colors', '-', 'Measure sizes and distances, read colors and check contrast (-)')}
    ${flyRow('data-act="diffs"', 'box', 'Outline what changed', 'B', 'A dashed line around each place that is not the same in both versions (B). Shift and → goes to the next one')}
    ${flyRow('data-act="real"', 'ruler', 'Real size', '', 'Show it as large as it will be on paper, on this screen')}
    ${flyRow('data-act="guides"', 'guides', 'Guides…', '', 'Guides: aspect masks, safe areas, thirds and a grid over every option')}
    ${flyRow('data-act="check"', 'check', 'Readability checks…', 'C', 'Check readability: values, blur, color blindness (C)')}
    ${flyRow('data-act="onion"', 'onion', 'Onion skin', 'N', 'Onion skin: a fading trail of the last frames, for anything that moves (N)')}
    ${flyRow('data-act="backdrop"', 'image', 'Your own backdrop…', '', 'Put your own screenshot behind the options')}
  </div>
  <div class="rk-fly" data-name="time" role="group" aria-label="Timing" hidden>
    <p>Speed</p><div class="rk-speeds">${SPEEDS.map((v) => `<button data-speed="${v}" title="${v === 1 ? 'Normal speed' : v < 0 ? `Backwards at ${-v}×, without sound` : `Slow motion at ${v}×`}">${v < 0 ? '◀ ' : ''}${Math.abs(v)}×</button>`).join('')}</div>
    <div class="rk-speeds rk-frames2"><button data-act="step-" title="Back one frame">${ico('stepb')}Back a frame</button><button data-act="step+" title="Forward one frame">Next frame${ico('stepf')}</button></div>
    <hr>
    ${flyRow('data-act="restart"', 'restart', 'Start again', 'R', 'Restart everything together (R)')}
    ${flyRow('data-act="loop"', 'loop', 'Loop', '', 'Play over and over')}
    ${flyRow('data-act="sect"', 'sect', 'Loop one stretch', '[ ]', 'Loop one section: the stretch between the key moments around now. [ and ] set its ends here, and you can drag them')}
    <hr>
    ${flyRow('data-act="spannote"', 'spannote', 'Note on this stretch…', 'J', 'A note on a stretch of time, like "the whole dash feels floaty": it covers the looped section, or the stretch between the key moments around now (J). Marks you draw while a section loops cover it too')}
    ${flyRow('data-act="timing"', 'timing', 'Try another timing…', 'Y', 'Cut a stretch, hold a moment, or play a stretch faster or slower, and send that as your note (Y)')}
  </div>
  <div class="rk-fly" data-name="ways" role="group" aria-label="Ways to explore" hidden></div>
  <div class="rk-fly" data-name="more" role="group" aria-label="More" hidden>
    ${flyRow('data-act="live" class="rk-liveb"', 'people', 'Review together, live', '', 'Review together live: see each other’s marks and pointer, follow one presenter', '<b class="rk-lcount"></b>')}
    <hr>
    ${flyRow('data-act="open-file"', 'open', 'Open a feedback file…', '', 'Open a feedback file or a reply (or drop it on the page)')}
    ${flyRow('data-act="save-file"', 'save', 'Save my feedback as a file', '', 'Download your feedback as a file')}
    ${flyRow('data-act="copy"', 'copy', 'Copy my feedback as text', '', 'Copy the feedback as text to paste anywhere')}
    ${canLink() ? flyRow('data-act="copy-link"', 'link', 'Copy a link to what I see', '', 'A link that opens this page with your versions and changes, the option you look at and your pick') : ''}
    <hr>
    ${flyRow('data-act="print"', 'print', 'Print or save a PDF', '', "One summary to print or keep as a PDF: every option's picture with your marks, the pick, stars and notes")}
    ${flyRow('data-act="save-summary"', 'save', 'Save the summary as a page', '', 'Download the same summary as a page that opens anywhere, for someone who doesn’t review')}
    ${flyRow('data-act="pictures"', 'image', 'Save pictures with the notes', '', 'Save a picture of each moment you marked, with the notes drawn in and written under it')}
    <hr>
    <div class="rk-flytheme" role="group" aria-label="Colors of this page"><span>Colors</span>${[['', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-theme="${v}" title="${v ? l + ' page' : 'As your system is set'}">${l}</button>`).join('')}</div>
    ${flyRow('data-act="help" class="rk-helpb"', 'help', 'Help and shortcuts', '?', 'Tools, gestures and shortcuts (?)')}
  </div>
  <div class="rk-banner" hidden></div>
  <div class="rk-toast" aria-hidden="true"></div>
  <div class="rk-sr" data-say role="status" aria-live="polite"></div><div class="rk-sr" data-alert role="alert"></div>
  <form class="rk-pop" aria-label="Say what the mark means" hidden><input maxlength="300" aria-label="What do you mean?" placeholder="What do you mean? Enter to save"><button type="button" class="rk-mic" aria-label="Dictate" title="Dictate" hidden>${ico('mic')}</button><button type="button" class="rk-voicepop" data-voicepop hidden title="Record a voice note on this mark (up to a minute)" aria-label="Record a voice note">${ico('wave')}</button><button type="button" class="rk-voicepop" data-imgpop title="Add a reference picture (or paste one with Ctrl+V)" aria-label="Add a reference picture">${ico('image')}</button><button class="rk-btn">Add</button></form>
  <div class="rk-measure" aria-hidden="true"></div>
  <div class="rk-help" role="dialog" aria-modal="true" aria-label="How to review" hidden></div>
  <div class="rk-help rk-vals" role="dialog" aria-modal="true" aria-label="Every value side by side" hidden></div>
  <div class="rk-help rk-sent" role="dialog" aria-modal="true" aria-label="Your feedback" hidden></div>
  <div class="rk-menu" role="menu" hidden></div>
  <div class="rk-livebox" role="dialog" aria-label="Review together live" hidden></div>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="rk-protan" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="0.152286 1.052583 -0.204868 0 0 0.114503 0.786281 0.099216 0 0 -0.003882 -0.048116 1.051998 0 0 0 0 0 1 0"/></filter>
    <filter id="rk-deutan" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="0.367322 0.860646 -0.227968 0 0 0.280085 0.672501 0.047413 0 0 -0.011820 0.042940 0.968881 0 0 0 0 0 1 0"/></filter>
    <filter id="rk-tritan" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="1.255528 -0.076749 -0.178779 0 0 -0.078411 0.930809 0.147602 0 0 0.004733 0.691367 0.303900 0 0 0 0 0 1 0"/></filter>
  </defs></svg>`;
  document.body.append(root);
  Object.assign(els, {
    root, title: $('.rk-title b', root), q: $('.rk-title span', root), ask: $('.rk-ask-q', root), marking: $('.rk-marking', root), tabs: $('.rk-tabs', root), cmp: $('.rk-cmp select', root),
    cmpWrap: $('.rk-cmp', root), media: $('.rk-media', root), stages: $('.rk-stages', root), duel: $('.rk-duel:not(.rk-walk)', root), walk: $('.rk-walk', root), tools: $('.rk-tools', root),
    pbody: $('.rk-pbody', root), panel: $('.rk-panel', root), toast: $('.rk-toast', root), say: $('[data-say]', root), alert: $('[data-alert]', root), pop: $('.rk-pop', root),
    measure: $('.rk-measure', root), banner: $('.rk-banner', root), send: $('.rk-send', root), file: $('.rk-file', root),
    scrub: $('.rk-scrub input', root), time: $('.rk-time', root), moments: $('.rk-moments', root), help: $('.rk-help:not(.rk-vals):not(.rk-sent)', root), sent: $('.rk-sent', root), vals: $('.rk-vals', root),
    coach: $('.rk-coach', root), edbar: $('.rk-edbar', root), main: $('.rk-main', root), menu: $('.rk-menu', root), screens: $('.rk-screens', root), widths: $('.rk-widths', root),
    jsonfile: $('.rk-jsonfile', root), live: $('.rk-livebox', root),
  });
  root.classList.toggle('rk-atwidths', !!cfg.widths);
  els.widths.addEventListener('change', (e) => { if (e.target.matches('[data-widthpx]')) setWidth(+e.target.value); });
  els.jsonfile.addEventListener('change', () => { openFiles([...els.jsonfile.files]); els.jsonfile.value = ''; });
  S.fold = tryLS(() => localStorage.getItem('rk:fold')) === '1';
  foldApply();
  // Every control explains itself on hover: a control with no tooltip of its own, or from its row, takes its
  // spoken name or its placeholder, so nothing a reviewer can press or type in is left without one.
  const TIPS = 'button, select, input:not([type=hidden]), textarea, summary, [role=button], [role=tab]';
  const tipAll = (list) => {
    for (const c of list) {
      if (c.closest('[title]')) continue;
      const t = c.getAttribute('aria-label') || c.getAttribute('placeholder') || (c.tagName === 'BUTTON' || c.tagName === 'SUMMARY' ? c.textContent.trim() : '');
      if (t) c.title = t;
    }
  };
  if (typeof MutationObserver === 'function') new MutationObserver((recs) => { // only what was just added: the clock's text changes sixty times a second
    for (const r of recs) for (const x of r.addedNodes) tipAll(x.nodeType === 1 ? [...(x.matches(TIPS) ? [x] : []), ...$$(TIPS, x)] : r.target.matches(TIPS) ? [r.target] : []);
  }).observe(root, { childList: true, subtree: true });
  tipAll($$(TIPS, root));
  // Drop feedback or reply files anywhere on the page to open them.
  root.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  root.addEventListener('drop', (e) => {
    const imgs = [...(e.dataTransfer?.files || [])].filter((f) => /^image\//.test(f.type));
    const row = e.target.closest?.('[data-imgtarget]');
    if (imgs.length && (row || popMark)) { e.preventDefault(); return attachImages(row ? row.dataset.imgtarget : popMark.id, imgs); }
    const fs = [...(e.dataTransfer?.files || [])].filter((f) => /json/.test(f.type) || /\.json$/i.test(f.name));
    if (!fs.length) return;
    e.preventDefault();
    openFiles(fs);
  });
  els.title.textContent = cfg.title;
  els.q.textContent = cfg.question || '';
  els.q.title = cfg.question || '';
  els.ask.innerHTML = askHtml(); els.ask.title = cfg.question || '';
  placeViews(); themeApply();
  els.title.title = cfg.title || '';
  root.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; }, true);
  // A picture pasted while a mark's comment box or note is in use goes onto that mark as a reference.
  document.addEventListener('paste', (e) => {
    const imgs = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
    if (!imgs.length) return;
    const a = document.activeElement, t = popMark ? popMark.id : a?.dataset?.mlabel || (a?.dataset?.note === '*' ? '*' : null);
    if (!t) return;
    e.preventDefault();
    attachImages(t, imgs);
  });
  root.addEventListener('click', onClick);
  root.addEventListener('click', (e) => { if (e.target === els.help) toggleHelp(false); if (e.target === els.vals) toggleVals(false); if (e.target === els.sent) dialog(els.sent, false); });
  els.cmp.addEventListener('change', () => { S.cmp = els.cmp.value; renderStages(); changed(); });
  els.pbody.addEventListener('input', onPanelInput);
  els.walk.addEventListener('input', (e) => { // Retest: what is still wrong
    const k = e.target.dataset?.retestwhy; if (!k) return;
    const v = (S.verdicts[k] ||= {}); v.text = cutAt(e.target.value, 300); changed();
  });
  els.walk.addEventListener('keydown', (e) => {
    if (!e.target.dataset?.retestwhy) return;
    if (e.key === 'Enter') { e.preventDefault(); retestNext(); } else if (e.key === 'Escape') { e.preventDefault(); retestEnd(); }
  });
  els.pbody.addEventListener('keydown', (e) => {
    if (!('find' in (e.target.dataset || {}))) return;
    if (e.key === 'Enter') { e.preventDefault(); $('.rk-tok:not([hidden]) [data-k]', els.pbody)?.focus(); }
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ''; S.find = ''; applyFind(); }
  });
  els.pbody.addEventListener('keydown', (e) => { // "12,5": many browsers drop the comma and take 125; all of them read 12.5
    if (e.key !== ',' || e.target.type !== 'number' || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); document.execCommand?.('insertText', false, '.');
  });
  els.pbody.addEventListener('change', onPanelChange);
  els.pbody.addEventListener('click', (e) => { const x = e.target.closest?.('summary')?.closest('[data-foldbox]'); if (x) (S.folds ||= {})[x.dataset.foldbox] = !x.open; }); // before it folds or opens
  els.pbody.addEventListener('keydown', onPanelKey);
  els.file.addEventListener('change', () => {
    const f = els.file.files[0];
    if (!f) return;
    if (S.backdrop) URL.revokeObjectURL(S.backdrop.url);
    S.backdrop = { url: URL.createObjectURL(f), video: f.type.startsWith('video') };
    els.file.value = '';
    renderStages();
    toast('Backdrop set for this visit. View > Your own backdrop takes it away again.');
  });
  els.pop.addEventListener('submit', (e) => { e.preventDefault(); popCommit(); });
  els.pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); popClose(true); } else if (e.key === 'Tab') within(els.pop, e); });
  window.addEventListener('resize', () => { flyClose(); placeViews(); tabsRoom(); askRoom(); fitAll(); sheetApply(); foldApply(); transportRoom(); fitMoments(); });
  document.fonts?.ready?.then(() => { tabsRoom(); askRoom(); for (const x of $$('.rk-marks', els.stages)) x._drawn = null; fitAll(); });
  bindTransport();
  bindSheet();
  bindHold();
  bindPopViewport();
  bindPick();
}

function renderAll() {
  renderTop();
  renderScreens();
  renderTools();
  renderStages();
  renderPanel();
  renderSendState();
}

const hasClock = () => S.opts.some((o) => o.media && o.media.type !== 'image') || Object.keys(mounts).length > 0 || !!S.backdrop?.video || !!cfg.loop;
function renderTop() {
  keepPlace(els.tabs, () => { els.tabs.innerHTML = S.opts.map((o, i) => {
    const r = S.ratings[o.id];
    return `<button role="tab" data-opt="${esc(o.id)}" aria-selected="${o.id === S.cur}" tabindex="${o.id === S.cur ? 0 : -1}" title="${esc(o.label)}${o.summary && o.summary !== o.label ? ': ' + esc(o.summary) : ''} (${i + 1})">
      <kbd>${i + 1}</kbd><span>${esc(o.label)}</span>${o.isNew ? `<em class="rk-badge" title="New this round">new</em>` : hasChanges(o) ? `<em class="rk-badge" title="Changed since round ${prevRound()}">changed</em>` : ''}${S.pick === o.id ? '<i class="rk-pickdot" role="img" aria-label="Your pick" title="Your pick"></i>' : ''}${r ? `<small role="img" aria-label="${r} star${r > 1 ? 's' : ''}">${'★'.repeat(r)}</small>` : ''}</button>`;
  }).join(''); });
  $$('[data-view]', els.root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === S.view));
  els.cmpWrap.hidden = S.view !== 'side' || !!S.rounds;
  els.cmp.innerHTML = S.opts.filter((o) => o.id !== S.cur).map((o) => `<option value="${esc(o.id)}" ${o.id === S.cmp ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  if (S.cmp === S.cur) { S.cmp = els.cmp.value; }
  const hasMedia = hasClock();
  const was = els.media.hidden;
  els.media.hidden = !hasMedia; poke();
  if (was && hasMedia) requestAnimationFrame(fitAll);
  tabsRoom();
  transportRoom();
  const sp = $('[data-act="speed"]', els.media);
  if (sp) { sp.textContent = S.speed < 0 ? `◀ ${pace()}×` : S.speed + '×'; sp.setAttribute('aria-label', `Playback speed ${sp.textContent}${S.speed < 0 ? ' backwards' : ''}`); sp.setAttribute('aria-pressed', S.speed !== 1); }
  $$('[data-speed]', els.root).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.speed === S.speed));
  renderMoments();
  const play = $('[data-act="play"]', els.media);
  if (play) { play.innerHTML = ico(S.playing ? 'pause' : 'play'); play.setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); }
  $('[data-act="loop"]', els.root)?.setAttribute('aria-pressed', S.loop);
  $('[data-act="sect"]', els.root)?.setAttribute('aria-pressed', !!S.sect);
  $('.rk-timeb', els.media)?.classList.toggle('rk-on', !!S.sect || !!S.timing || !S.loop); // one stretch loops, or a timing is being tried
  renderSect(); renderTiming();
  const mute = $('[data-act="mute"]', els.media);
  if (mute) { mute.innerHTML = ico(S.muted ? 'mute' : 'sound'); mute.setAttribute('aria-pressed', !S.muted); }
  clipSound();
}

// Things pinned to the bottom of the window (coach card, toast) sit above the play bar, not on it.
// The question first, in bold, and what to do about it after: "Which dash should the player get? Scrub to the press…"
function askHtml() {
  const q = (cfg.question || '').trim(), at = q.search(/[?.!](?=\s)/);
  return at < 0 ? `<b>${esc(q)}</b>` : `<b>${esc(q.slice(0, at + 1))}</b> ${esc(q.slice(at + 1).trim())}`;
}
// A question too long for the space beside the views gets the line above them, so it is read whole.
function askRoom() {
  const c = els.root.classList;
  c.remove('rk-longask');
  if (els.ask.clientHeight && els.ask.scrollHeight > els.ask.clientHeight + 2) c.add('rk-longask');
}
// option tabs that don't fit beside the title move to a row of their own, so no name is cut to a stub
function tabsRoom() {
  const top = els.tabs.parentElement;
  if (!top) return;
  top.classList.remove('rk-tabrow', 'rk-tabdots');
  if (innerWidth <= 760 || !top.clientWidth) return;
  const width = () => { top.classList.add('rk-tabmeasure'); const x = els.tabs.scrollWidth; top.classList.remove('rk-tabmeasure'); return x; };
  const need = width();
  const cs = getComputedStyle(top), gap = parseFloat(cs.columnGap) || 10;
  let room = top.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 170 - gap;
  for (const c of top.children) if (c !== els.tabs && !c.classList.contains('rk-title') && c.getClientRects().length) room -= c.getBoundingClientRect().width + gap;
  if (need <= room) return;
  // "changed" and "new" shrink to a dot before the tabs take a row of their own
  top.classList.add('rk-tabdots');
  if (width() > room) { top.classList.remove('rk-tabdots'); top.classList.add('rk-tabrow'); if (width() > els.tabs.clientWidth) top.classList.add('rk-tabdots'); }
}
function transportRoom() {
  els.root.style.setProperty('--rk-tp', els.media.hidden ? '0px' : Math.round(els.media.getBoundingClientRect().height || 44) + 'px');
}

function renderTools() {
  const meas = measuring(), on = MARKING.includes(S.tool) || meas, press = (sel, v) => $$(sel, els.root).forEach((b) => b.setAttribute('aria-pressed', !!v));
  els.root.dataset.tool = S.tool; poke();
  pictureNames();
  els.root.classList.toggle('rk-ismarking', on);
  els.marking.hidden = !on;
  els.marking.dataset.kind = meas ? 'measure' : S.tool === 'pin' ? 'pin' : 'draw';
  $$('[data-tool]', els.root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === S.tool));
  $$('[data-color]', els.marking).forEach((b) => b.setAttribute('aria-pressed', b.dataset.color === S.color));
  press('[data-act="draw"]', on && !meas && S.tool !== 'pin');
  if (meas) measRead();
  press('[data-act="marks"]', S.showMarks);
  press('[data-act="backdrop"]', S.backdrop);
  press('[data-act="check"]', S.check);
  press('[data-act="guides"]', guidesOn());
  press('[data-act="onion"]', S.onion);
  press('[data-act="diffs"]', S.showDiff);
  // something that changes the pictures is on: the button to its menu says so, or it would be easy to forget
  els.root.classList.toggle('rk-aided', !S.showMarks || !!S.backdrop || !!S.check || !!S.onion || guidesOn());
}

function renderSendState() {
  const n = S.marks.length + Object.values(S.notes).filter(Boolean).length + (S.overall ? 1 : 0) + Object.keys(S.ratings).length + (S.pick ? 1 : 0) + Object.keys(S.verdicts || {}).length + Object.keys(S.setv).length + Object.values(S.checks).filter((x) => x.v || x.note).length;
  const c = $('.rk-count', els.root);
  if (c) c.textContent = n ? ` ${n}` : '';
  els.send.classList.toggle('rk-ready', n > 0 || S.opts.some(isEdited));
}

/* ---------- stages ---------- */
function shownIds() {
  if (S.rounds) return ['@a', '@b']; // two rounds side by side
  if (S.view === 'single') return [S.flash ? baseline().id : S.cur];
  if (S.view === 'side') {
    const ids = [S.cmp && S.cmp !== S.cur ? S.cmp : S.opts.find((o) => o.id !== S.cur)?.id, S.cur].filter(Boolean);
    return S.flash ? ids.map((id) => (id === S.cur ? baseline().id : id)) : ids;
  }
  if (S.view === 'wipe' || S.view === 'overlay') return [S.cur];
  return S.opts.map((o) => o.id);
}

/* All options: as many columns as makes each picture largest with all of them in sight, so four options are two by two
   and not three and one. When that would make them too small to read, they go to a readable size and the area scrolls. */
function gridFit() {
  const el = els.stages;
  if (S.view !== 'grid' || S.rounds || !el || !$(':scope > .rk-frame', el)) return;
  const cs = getComputedStyle(el), gap = parseFloat(cs.columnGap) || 10, n = el.children.length;
  const w = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0), h = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
  if (!(w > 0 && h > 0) || !n) return;
  const head = 36, least = Math.min(w, narrow() ? w : 300);
  let best = null;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c), cw = (w - gap * (c - 1)) / c, ch = (h - gap * (rows - 1)) / rows - head;
    const pic = Math.min(cw, ch * W / H);
    if (!best || pic > best.pic + 1) best = { c, pic, cw };
  }
  if (best.pic < least) { const c = Math.max(1, Math.min(n, Math.floor((w + gap) / (least + gap)))); best = { c, pic: (w - gap * (c - 1)) / c }; }
  el.style.setProperty('--cols', best.c);
  el.style.setProperty('--picw', Math.floor(best.pic) + 'px');
}

/* ---------- widths: a live layout at phone, tablet and desktop size ----------
   Pastel's responsive view, BugHerd and Chromatic's modes: the same markup laid out at each width, and a note that keeps
   the width it was made at. review.json "widths": [390, 768, 1280], or { name, width, height } each. The stage takes the
   width, so the markup is really laid out in that many pixels. A page's @media rules look at the browser window, which stays
   as it is, so its width rules are turned into container rules on the stage (widthCss), and vw and vh into the stage's own. */
const widthName = (w) => (w <= 600 ? 'Phone' : w <= 1024 ? 'Tablet' : 'Desktop');
const windowHigh = (w) => (w <= 600 ? 844 : w <= 1024 ? 1024 : 800); // how much of the page such a screen shows at once: what 100vh is
function widthsOf(list) {
  const out = [], all = (Array.isArray(list) ? list : []).map((x) => (typeof x === 'number' ? { width: x } : x && typeof x === 'object' ? x : {}));
  for (const x of all) {
    const width = Math.round(+x.width), height = Math.round(+x.height) || 0;
    if (!(width >= 200 && width <= 4000) || out.some((y) => y.width === width)) continue;
    const name = String(x.name || '').trim().slice(0, 24) || widthName(width);
    out.push({ width, height: height >= 200 ? height : 0, name });
  }
  for (const x of out) if (out.filter((y) => y.name === x.name).length > 1) x.name = `${x.name} ${x.width}`;
  return out.length ? out : null;
}
// The nearest named width tells how high the window is; the stage is at least that, and as high as the page is at that width.
const widthNear = (w) => cfg.widths.reduce((a, b) => (Math.abs(b.width - w) < Math.abs(a.width - w) ? b : a));
const widthHigh = (w) => { const x = widthNear(w); return x.height && widthName(x.width) === widthName(w) ? x.height : windowHigh(w); };
const widthLabel = (w) => { const x = cfg.widths?.find((y) => y.width === w); return `${w} px${x && x.name !== `${w} px` ? `, ${x.name}` : ''}`; };
let highs = { key: '' };
function heightAt(w) {
  const key = JSON.stringify([S.opts.map((o) => [o.id, o.tokens, o.layout]), S.screen]);
  if (highs.key !== key) highs = { key };
  if (highs[w]) return highs[w];
  const was = [W, H], min = widthHigh(w);
  let h = min;
  [W, H] = [w, min];
  try {
    for (const o of S.opts) {
      const st = buildStage(o, true);
      st.classList.add('rk-tall'); st.style.height = 'auto'; st.style.minHeight = min + 'px';
      els.measure.append(st);
      h = Math.max(h, Math.min(20000, Math.ceil(st.scrollHeight || 0)));
      st.remove();
    }
  } finally { [W, H] = was; }
  return (highs[w] = h);
}
function onWidth(w, f) { // what is worked out in stage pixels, at another width than the one shown
  if (!cfg.widths || !w || w === S.width) return f();
  const was = [W, H, S.width];
  S.width = w; [W, H] = [w, heightAt(w)];
  try { return f(); } finally { [W, H, S.width] = was; }
}
const onMark = (m, f) => onItem(m.screen, () => onWidth(m.width, f));
// Whether a mark belongs on what is shown: its screen (or picture of a set) and its width.
const onShow = (m) => (!m.screen || m.screen === S.screen) && (!m.width || !cfg.widths || m.width === S.width);
function setWidth(w, more = {}) {
  if (!cfg.widths) return;
  w = clamp(Math.round(w) || S.width, 200, 4000);
  if (S.view === 'widths') S.view = S.widthsWas || 'single';
  if (w !== S.width) S.z = { k: 1, x: 0, y: 1e9 };
  S.width = w; S.meas = S.mhov = null; popClose();
  if (!more.quiet) { renderTop(); renderStages(); renderPanel(); changed(); }
}
function allWidths() {
  S.widthsWas = S.view === 'widths' ? S.widthsWas : S.view;
  S.view = S.view === 'widths' ? S.widthsWas || 'single' : 'widths';
  renderTop(); renderStages(); changed();
}
function sizeStage() { // before anything is drawn: the height of the page at this width
  if (!cfg.widths) return;
  H = heightAt(W = S.width);
}
function renderWidthBar() {
  const el = els.widths; if (!el) return;
  el.hidden = !cfg.widths; if (!cfg.widths) return;
  if (el.contains(document.activeElement) && document.activeElement.matches('input') && S.edge) return;
  const n = (w) => S.marks.filter((m) => m.width === w).length;
  el.innerHTML = `<span>Width</span>${cfg.widths.map((x) => `<button data-width="${x.width}" aria-pressed="${S.view !== 'widths' && x.width === S.width}" title="Lay it out ${x.width} px wide${n(x.width) ? `. ${n(x.width)} of your notes ${n(x.width) > 1 ? 'are' : 'is'} at this width` : ''}">${esc(x.name)}${/\d/.test(x.name) ? '' : ` <small>${x.width}</small>`}${n(x.width) ? `<em>${n(x.width)}</em>` : ''}</button>`).join('')}${cfg.widths.length > 1 ? `<button data-act="all-widths" aria-pressed="${S.view === 'widths'}" title="${esc(opt(S.cur)?.label || 'This option')} at every width, beside each other">All widths</button>` : ''}<label title="Any width: type it, or drag the edge of the picture"><input type="number" data-widthpx min="200" max="4000" value="${S.width}" aria-label="Width in pixels"><span>px</span></label>`;
}
/* The edge: drag it and the page lays itself out again as it goes. The picture keeps its scale while it is held, so the
   edge stays under the pointer. */
function bindEdge(vp) {
  const e0 = $('.rk-edge', vp); if (!e0) return;
  const to = (w) => {
    S.width = clamp(Math.round(w), 200, 4000); sizeStage(); S.meas = null; S.z = { k: 1, x: 0, y: 1e9 };
    for (const st of $$('.rk-stage', els.stages)) sizeOf(st);
    fitAll(); renderWidthBar(); $$('.rk-edge', els.stages).forEach((x) => { x.setAttribute('aria-valuenow', S.width); $('span', x).textContent = `${S.width} px`; });
  };
  e0.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); popClose();
    const r = vp.getBoundingClientRect(), s = +$('.rk-stage', vp).dataset.scale || 1, off = e.clientX - (r.left + r.width / 2 + (S.width * s) / 2);
    S.z = { k: 1, x: 0, y: 1e9 };
    S.edge = { s }; els.root.classList.add('rk-edging'); e0.setPointerCapture(e.pointerId);
    let raf = 0, x = 0;
    const move = (ev) => { x = ev.clientX; raf ||= requestAnimationFrame(() => { raf = 0; if (S.edge) to(Math.min((2 * (x - off - r.left - r.width / 2)) / s, (r.width - 24) / s)); }); };
    const up = () => { cancelAnimationFrame(raf); e0.removeEventListener('pointermove', move); S.edge = null; els.root.classList.remove('rk-edging'); renderTop(); renderStages(); renderPanel(); changed(); };
    e0.addEventListener('pointermove', move);
    e0.addEventListener('pointerup', up, { once: true }); e0.addEventListener('pointercancel', up, { once: true });
  });
  e0.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
    e.preventDefault(); e.stopPropagation();
    setWidth(S.width + d * (e.shiftKey ? 50 : 10)); $('.rk-edge', els.stages)?.focus();
  });
}
function sizeOf(st) { // a stage takes the width and height in force
  st.style.width = W + 'px'; st.style.height = H + 'px';
  if (cfg.widths) { st.classList.add('rk-atw'); st.style.setProperty('--rk-vw', W / 100 + 'px'); st.style.setProperty('--rk-vh', widthHigh(W) / 100 + 'px'); }
  for (const g of $$(':scope > .rk-marks, :scope > .rk-guides', st)) g.setAttribute('viewBox', `0 0 ${W} ${H}`);
}
function renderAllWidths() { // one option at every width, all at one scale; press one to go there
  const o = opt(S.cur) || S.opts[0];
  els.stages.style.gridTemplateColumns = narrow() ? '' : cfg.widths.map((x) => `minmax(0,${x.width}fr)`).join(' ');
  for (const x of cfg.widths) onWidth(x.width, () => {
    const f = document.createElement('section');
    f.className = 'rk-frame'; f.dataset.opt = o.id; f.dataset.width = x.width;
    f.innerHTML = `<header class="rk-fhead"><b>${esc(x.name)}</b><span>${x.width} px</span></header><div class="rk-vp"></div>`;
    const vp = $('.rk-vp', f), st = buildStage(o, false);
    st._w = x.width; vp.style.aspectRatio = `${W}/${H}`; vp.append(st);
    if (watermarkOn()) vp.insertAdjacentHTML('beforeend', watermarkHtml());
    els.stages.append(f); ro.observe(vp);
  });
}
/* A page's own rules for the width of the screen, made to look at the stage. @media (max-width: 600px) becomes
   @container rk-page (max-width: 600px); parts of a query that aren't about width stay in @media; em are the browser's 16 px.
   A query mixing width with "or" or "not" and something else is left as it is, and so is height. */
function widthCss(css) {
  let out = '', i = 0;
  const parts = (t, re) => { const l = ['']; let d = 0; for (const x of t.split(re)) { if (d === 0 && re.test(x) && x) { l.push(''); re.lastIndex = 0; continue; } d += (x.match(/\(/g) || []).length - (x.match(/\)/g) || []).length; l[l.length - 1] += x; } return l.map((x) => x.trim()).filter(Boolean); };
  const isWidth = (x) => /^\(.*\bwidth\b/i.test(x) && !/device-width|height|ratio/i.test(x), px = (x) => x.replace(/(\d*\.?\d+)r?em\b/gi, (a, n) => `${+n * 16}px`);
  const wrap = (q, body) => {
    const qs = parts(q, /(,)/), bits = qs.map((x) => parts(x, /(\sand\s)/i));
    if (/\b(or|not)\b/i.test(q)) return /\bwidth\b/i.test(q) && !/height|ratio|device|prefers|hover|pointer|orientation|resolution|screen|print|all\b/i.test(q) && qs.length === 1 ? `@container rk-page ${px(q)}{${body}}` : `@media ${q}{${body}}`;
    if (bits.every((b) => b.length && b.every(isWidth))) return `@container rk-page ${bits.length > 1 ? bits.map((b) => `(${px(b.join(' and '))})`).join(' or ') : px(bits[0].join(' and '))}{${body}}`;
    return bits.map((b, k) => { const own = b.filter(isWidth), rest = b.filter((x) => !isWidth(x)); return own.length ? `${rest.length ? `@media ${rest.join(' and ')}{` : ''}@container rk-page ${px(own.join(' and '))}{${body}}${rest.length ? '}' : ''}` : `@media ${qs[k]}{${body}}`; }).join('\n');
  };
  const skip = (k) => { // past a comment or a quoted text
    if (css.startsWith('/*', k)) { const e = css.indexOf('*/', k + 2); return e < 0 ? css.length : e + 2; }
    if (css[k] === '"' || css[k] === "'") { let e = k + 1; while (e < css.length && css[e] !== css[k]) e += css[e] === '\\' ? 2 : 1; return e + 1; }
    return k;
  };
  while (i < css.length) {
    const j = skip(i);
    if (j > i) { out += css.slice(i, j); i = j; continue; }
    if (/^@media\b/i.test(css.slice(i, i + 7))) {
      const a = css.indexOf('{', i); if (a < 0) break;
      let d = 1, e = a + 1;
      while (e < css.length && d) { const n = skip(e); if (n > e) { e = n; continue; } if (css[e] === '{') d++; else if (css[e] === '}') d--; e++; }
      out += wrap(css.slice(i + 6, a).trim(), widthCss(css.slice(a + 1, d ? e : e - 1))); i = e; continue;
    }
    out += css[i++];
  }
  return out + css.slice(i);
}
const widthUnits = (t) => t.replace(/(url\([^)]*\)|"[^"]*"|'[^']*')|(^|[\s:,(+*/])(-?\d*\.?\d+)[dsl]?v(w|h|min|max)\b/gi, (all, q, pre, n, u) => (q ? all : `${pre}calc(${n}*${{ w: 'var(--rk-vw)', h: 'var(--rk-vh)', min: 'min(var(--rk-vw),var(--rk-vh))', max: 'max(var(--rk-vw),var(--rk-vh))' }[u.toLowerCase()]})`));
function widthStyles() { // once, as the page starts: its own styles, and the ones written on its markup
  const tpls = $$('template');
  for (const el of [...$$('style'), ...tpls.flatMap((t) => $$('style', t.content))]) if (el.id !== 'rk-css') { const t = widthUnits(widthCss(el.textContent)); if (t !== el.textContent) el.textContent = t; }
  for (const el of tpls.flatMap((t) => $$('[style],[data-style]', t.content))) for (const a of ['style', 'data-style']) { const v = el.getAttribute(a); if (v && /\dv(w|h|min|max)\b/i.test(v)) el.setAttribute(a, widthUnits(v)); }
}

/* Two at a time: next to each other, unless the pictures are wide and one above the other makes them clearly bigger. */
function sideFit() {
  const el = els.stages;
  if (S.view !== 'side' || !el) return;
  const cs = getComputedStyle(el), gap = parseFloat(cs.columnGap) || 10, head = 36;
  const w = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0), h = el.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
  if (!(w > 0 && h > 0)) return;
  const beside = Math.min((w - gap) / 2, (h - head) * W / H), above = Math.min(w, ((h - gap) / 2 - head) * W / H);
  el.classList.toggle('rk-above', above > beside * 1.25);
}

let ro, sight;
function renderStages() { keepPlace(els.stages, drawStages); }
function drawStages() {
  const media = captureMedia();
  destroyMounts();
  sizeStage(); renderWidthBar();
  els.stages.style.gridTemplateColumns = '';
  els.stages.className = `rk-stages rk-v-${S.view}`;
  if (S.sheet === 'fit' && els.root.dataset.sheet) requestAnimationFrame(() => sheetApply()); // a stacked view takes the room back
  els.stages.dataset.check = S.check || '';
  els.stages.style.setProperty('--rk-squint', `${Math.max(2, W / 240)}px`);
  els.stages.style.setProperty('--n', S.opts.length);
  if (cfg.widths) els.stages.style.setProperty('--ar', `${W}/${H}`);
  els.stages.innerHTML = '';
  ro?.disconnect(); sight?.disconnect();
  if (cfg.set) {
    if (S.view === 'grid' && !S.rounds) return renderSheet();
    S.itemView = S.view;
    // another picture starts whole (a long one at its top), unless they are zoomed in: then the same spot of the next one
    if (S.zFor !== S.screen && (S.zAuto || S.z.k <= 1.001 || S.zShape !== `${W}x${H}`)) { S.z = homeZoom(); S.zAuto = false; }
    diffWork();
    S.zFor = S.screen; S.zShape = `${W}x${H}`;
  }
  ro = new ResizeObserver((ents) => ents.forEach((e) => fit(e.target)));
  sight = window.IntersectionObserver ? new IntersectionObserver((ents) => { for (const e of ents) { if (e.target._off && e.isIntersecting) poke(); e.target._off = !e.isIntersecting; } }, { root: els.stages, rootMargin: '200px' }) : null;
  if (S.view === 'widths' && !S.rounds) { renderAllWidths(); restoreMedia(media); return requestAnimationFrame(() => fitAll()); }
  const ids = shownIds();
  for (const [i, id] of ids.entries()) {
    const o = opt(id) || ghostOf(id);
    if (!o) continue;
    const f = document.createElement('section');
    f.className = 'rk-frame' + (id === S.cur ? ' rk-on' : '');
    f.dataset.opt = id;
    const note = (S.view === 'single' || S.view === 'wipe' || S.view === 'overlay') && o.summary ? `<span title="${esc(o.summary)}">${esc(o.summary)}</span>` : '';
    const base = baseline(), canHold = !o.ghost && !blinded() && (S.view === 'single' || (S.view === 'side' && i === ids.length - 1)) && (id !== base.id || S.flash);
    const under = S.view === 'wipe' || S.view === 'overlay' ? opt(S.cmp && S.cmp !== S.cur ? S.cmp : S.opts.find((x) => x.id !== S.cur)?.id) : null;
    const name = under ? `<b class="rk-wname">${esc(under.label)}</b><i>vs</i><b>${esc(o.label)}</b>` : `<b role="heading" aria-level="2">${esc(o.label)}</b>`;
    f.innerHTML = `<header class="rk-fhead">${name}${o.from ? `<em>from ${esc(opt(o.from)?.label || o.from)}</em>` : ''}${S.flash ? `<em class="rk-flash">showing ${esc(base.label)}</em>` : ''}${S.wasHold === id ? `<em class="rk-flash">showing round ${prevRound()}</em>` : ''}${S.ownHold === id ? `<em class="rk-flash">before your changes</em>` : presenterShown(id) ? `<em class="rk-flash" title="You follow ${esc(LV.presenter)}: the picture shows their values here. Yours stay in your panel and in what you send.">${esc(LV.presenter)}’s values</em>` : ''}${S.check ? `<em class="rk-flash">${esc(checkName(S.check))} check</em>` : ''}${note}`
      + `${canHold ? `<button class="rk-hold" data-hold="${esc(id)}" title="Hold to see ${esc(base.label)} in its place (or hold Space)">${ico('hold')}<span>Hold for </span><i class="rk-hn">${esc(base.label)}</i></button>` : ''}`
      + `${o.was && !S.flash && (S.view !== 'side' || i === ids.length - 1) ? `<button class="rk-hold" data-holdwas="${esc(id)}" title="Hold to see round ${prevRound()}'s values (or hold B)">${ico('hold')}<span>Hold for </span><i class="rk-hn">round ${prevRound()}</i></button>` : ''}</header><div class="rk-vp" tabindex="0"></div>`;
    const vp = $('.rk-vp', f);
    if (under) {
      const bottom = buildStage(under, false);
      bottom.classList.add('rk-under');
      vp.append(bottom);
      const top = buildStage(o, false);
      top.classList.add('rk-over');
      vp.append(top);
      if (S.view === 'overlay') {
        vp.insertAdjacentHTML('beforeend', `<div class="rk-olay"><span>${esc(under.label)}</span><input type="range" min="0" max="100" value="${Math.round(S.blend * 100)}" data-blend aria-label="How much of ${esc(o.label)} shows over ${esc(under.label)}" title="How much of ${esc(o.label)} shows over ${esc(under.label)}"><span>${esc(o.label)}</span><button class="rk-chip" data-diff aria-pressed="${S.diff}" title="Black where both are the same: only the differences light up">Differences</button></div>`);
        bindOverlay(vp);
      } else {
        vp.insertAdjacentHTML('beforeend', `<div class="rk-wipe" role="slider" aria-label="Wipe position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(S.wipe * 100)}" tabindex="0"><i></i></div><span class="rk-wtag rk-wl">${esc(under.label)}</span><span class="rk-wtag rk-wr">${esc(o.label)}</span>`);
        bindWipe(vp);
      }
    } else vp.append(buildStage(o, false));
    if (watermarkOn()) vp.insertAdjacentHTML('beforeend', watermarkHtml());
    if (cfg.widths && i === ids.length - 1 && zoomable()) { vp.insertAdjacentHTML('beforeend', `<div class="rk-edge" role="slider" tabindex="0" aria-label="Width of the layout" aria-valuemin="200" aria-valuemax="4000" aria-valuenow="${S.width}" title="Drag to lay it out narrower or wider"><i></i><span>${S.width} px</span></div>`); bindEdge(vp); }
    bindVp(vp);
    els.stages.append(f);
    ro.observe(vp);
    if (sight) { f._off = S.view === 'grid' && i > 5; sight.observe(f); } // until it is known, the first ones are in sight
  }
  pictureNames();
  restoreMedia(media);
  if (!need.stageSet) stageFromPage();
  const onionOk = forced('onion') ?? (hasClock() && $$('.rk-screen', els.stages).some((sc) => onionSources(sc).length > 0));
  if (onionOk !== need.onion) { need.onion = onionOk; if (!onionOk && S.onion) setOnion(false); applyNeeds(); }
  requestAnimationFrame(() => { askRoom(); fitAll(); });
}

// A page drawn edge to edge in one solid color gets that color around it too, so letterboxing doesn't frame it in grey.
function stageFromPage() {
  need.stageSet = true;
  if (/^#[0-9a-f]{6}$/i.test(String(cfg.theme?.stage || '')) || need.panels) return;
  const top = $('.rk-screen > *', els.stages);
  const bg = top && getComputedStyle(top).backgroundColor;
  const m = bg && bg.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
  if (!m || (m[4] != null && +m[4] < 1)) return;
  const r = top.getBoundingClientRect(), sc = top.parentElement.getBoundingClientRect();
  if (r.width < sc.width * 0.95 || r.height < sc.height * 0.95) return;
  document.documentElement.style.setProperty('--rk-stage', `rgb(${m[1]}, ${m[2]}, ${m[3]})`);
}

function buildStage(o, measuring) {
  if (!measuring && S.wasHold === o.id && o.was) o = { ...o, tokens: { ...o.tokens, ...o.was } };
  if (!measuring && S.ownHold === o.id) o = { ...o, tokens: { ...o.tokens, ...o.base }, layout: {} }; // as it was before your changes
  const pt = !measuring && S.ownHold !== o.id ? presenterTokens(o.id) : null;
  if (pt) o = { ...o, tokens: { ...o.tokens, ...pt.tokens }, layout: pt.layout };
  const st = document.createElement('div');
  st.className = 'rk-stage';
  sizeOf(st);
  const bd = document.createElement('div');
  bd.className = 'rk-backdrop';
  if (S.backdrop && !measuring) {
    if (S.backdrop.video) bd.innerHTML = `<video src="${S.backdrop.url}" muted playsinline ${S.loop ? 'loop' : ''}></video>`;
    else bd.style.backgroundImage = `url("${S.backdrop.url}")`;
  } else if (cfg.stage.backdrop) {
    const t = findTemplate(cfg.stage.backdrop);
    if (t) bd.append(t.content.cloneNode(true));
    else bd.style.background = filesInCss(cfg.stage.backdrop);
  }
  const sc = document.createElement('div');
  sc.className = 'rk-screen';
  sc.dataset.option = o.id;
  sc.dataset.template = o.template;
  const t = findTemplate(o.template);
  if (o.media) sc.append(mediaEl(o.media, measuring, [o.label, o.summary].filter(Boolean).join(': '))); // a template, if any, sits on top of the media
  if (t) sc.append(t.content.cloneNode(true));
  else if (cfg.set) sc.append(setPicture(o));
  else if (!o.media) sc.innerHTML = `<p class="rk-missing">No template "${esc(o.template)}" for option ${esc(o.id)}</p>`;
  for (const im of $$('img.rk-p-img[alt=""]', sc)) im.alt = [o.label, o.summary].filter(Boolean).join(': '); // the picture under review, in the maker's words
  applyTokens(sc, o);
  applyLayout(sc, o);
  st.append(bd, sc);
  if (!measuring) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'rk-marks');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const gd = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    gd.setAttribute('class', 'rk-guides');
    gd.setAttribute('viewBox', `0 0 ${W} ${H}`);
    gd.setAttribute('aria-hidden', 'true');
    gd.innerHTML = guidesSvg(o.id);
    st.append(gd, svg);
    if (diffVers()) { const df = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); df.setAttribute('class', 'rk-diffs'); df.setAttribute('viewBox', `0 0 ${W} ${H}`); df.setAttribute('aria-hidden', 'true'); gd.after(df); }
    bindStage(st, o);
    for (const m of $$('[data-mount],[data-block]', sc)) {
      const name = m.dataset.mount || m.dataset.block, fn = m.dataset.mount ? mounts[name] : BLOCKS[name];
      if (!fn) { m.textContent = `No ${m.dataset.mount ? 'mount' : 'block'} "${name}"`; continue; }
      try {
        const ctx = {
          option: o.id, label: o.label, stage: { width: W, height: H }, loopLength: loopLen(),
          get loop() { return S.loop; }, get playing() { return S.playing; }, get speed() { return pace(); },
          time: () => loopTime(), active: () => S.cur === o.id, sound: () => S.cur === o.id && !S.muted && S.speed > 0 && S.playing && !scrubbing,
          // a playable option: bring it into focus, and take the keyboard from the review shortcuts while playing
          // focus(state) returns false when bringing the option into focus re-drew it: the new mount gets state as ctx.resumed
          focus: (state) => {
            if (S.cur === o.id) return true;
            S.resume = { opt: o.id, state };
            selectOpt(o.id);
            S.resume = null;
            return m.isConnected;
          },
          resumed: S.resume && S.resume.opt === o.id ? S.resume.state : undefined,
          takeKeys: (on) => { if (on) { S.keysTaken = o.id; recStart(o.id); } else if (S.keysTaken === o.id) { S.keysTaken = null; recStop(); } },
          get coarse() { return coarse(); },
          baseline: () => baseline(), // the option every other one is compared with: { id, label, tokens }
          seek: (t) => seek(t), // move the shared clock
          pause: () => { if (S.playing) { setPlaying(false); renderTop(); } }, // stop the shared clock where it is
          screen: () => S.screen,
        };
        const inst = fn(m, { ...o.tokens }, ctx) || {};
        live.push({ opt: o.id, inst, el: m });
      } catch (e) { m.textContent = 'Mount failed: ' + e.message; console.error(e); }
    }
  }
  return st;
}

function findTemplate(id) {
  return document.querySelector(`template[data-template="${cssEsc(String(id))}"]`)
    || document.querySelector(`template[data-option="${cssEsc(String(id))}"]`);
}

/* ---------- screens: one template can hold a whole flow (menu, settings, pause), shown one screen at a time ---------- */
function screensOf() {
  const seen = [];
  for (const t of $$('template')) for (const el of t.content.querySelectorAll('[data-screen]')) if (!seen.includes(el.dataset.screen)) seen.push(el.dataset.screen);
  return seen;
}
function showScreen(sc) {
  for (const el of $$('[data-screen]', sc)) el.classList.toggle('rk-off', el.dataset.screen !== S.screen);
  for (const el of $$('[data-go]', sc)) el.classList.toggle('rk-here', el.dataset.go === S.screen);
}
function goScreen(name) {
  if (cfg.set) return goItem(name);
  if (name === 'back') name = S.screenHist.pop() || S.screens[0];
  else if (name !== S.screen) S.screenHist.push(S.screen);
  if (!S.screens.includes(name)) return;
  S.screen = name;
  $$('.rk-screen', els.stages).forEach(showScreen);
  if (cfg.loop) { seek(0); if (!S.playing) setPlaying(true); }
  renderScreens();
  $$('.rk-stage', els.stages).forEach((st) => drawMarks(st));
}
// UI sounds: data-sfx="confirm" plays the sfx block that uses "confirm" on click, data-sfx-hover="hover" on pointer over.
function playSfx(el, name) {
  const optId = el.closest('.rk-screen')?.dataset.option;
  const l = live.find((x) => x.opt === optId && x.el.dataset.block === 'sfx' && x.el.dataset.use === name);
  if (l && !S.muted) l.inst.audition?.();
}
function renderScreens() {
  if (!els.screens) return;
  if (cfg.set) return renderSetBar();
  els.screens.hidden = S.screens.length < 2;
  keepPlace(els.screens, () => { els.screens.innerHTML = `<span>Screen</span>` + S.screens.map((n) => `<button data-screenpick="${esc(n)}" title="Show the ${esc(humanize(n).toLowerCase())} screen" aria-pressed="${n === S.screen}">${esc(humanize(n))}</button>`).join(''); });
}

/* ---------- a set: many pictures in one review ----------
   Photographers' proofing galleries (Pixieset, PhotoShelter, Pixpa: pick your favorites, up to so many), and the pages
   web teams go through after a change (Chromatic, Percy, Argos, Sauce Labs: accept or reject each screen that differs).
   A sheet of every picture, then one at a time with a verdict on each. The picture being looked at is the "screen", so a
   mark belongs to its picture the way it belongs to a screen of a menu. */
const SET_WORDS = {
  choose: [['keep', 'Keep', 'y', '#34c759', '✓', 'kept'], ['maybe', 'Maybe', 'j', '#ffb020', '?', 'maybe'], ['no', 'No', 'n', '#ff3b30', '×', 'no']],
  changes: [['accept', 'Accept', 'y', '#34c759', '✓', 'accepted'], ['reject', 'Reject', 'n', '#ff3b30', '×', 'rejected']],
  pages: [],
};
const setWords = () => SET_WORDS[cfg.set.ask];
const setItem = (id) => cfg.set.items.find((x) => x.id === id) || cfg.set.items[0];
const cleanSetv = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, x]) => cfg.set?.items.some((i) => i.id === k) && setWords().some((w) => w[0] === x)));
const setNote = (id) => String(S.notes[`item:${id}`] || '').trim();
const setCount = (v) => cfg.set.items.filter((x) => (v ? S.setv[x.id] === v : !S.setv[x.id])).length;
const okSize = (z) => Array.isArray(z) && z.length === 2 && z.every((n) => Number.isFinite(n) && n > 0);
// The picture's own size, over all its versions; the stage it is drawn on is that shape, 800 to 1600 wide, so marks and
// their words are the same size on a 64 px icon and a 6000 px photo.
function itemSize(it) {
  const all = [it?.size, ...Object.values(it?.sizes || {})].filter(okSize);
  return all.length ? [Math.max(...all.map((z) => z[0])), Math.max(...all.map((z) => z[1]))] : null;
}
function itemStage(it) {
  const z = itemSize(it);
  if (!z) return [cfg.stage.width, cfg.stage.height];
  const w = clamp(z[0], 800, 1600);
  return [Math.round(w), Math.max(1, Math.round((z[1] * w) / z[0]))];
}
function onItem(id, f) { // what is worked out in stage pixels, for a mark on another picture than the one shown
  if (!cfg.set || !id) return f();
  const was = [W, H];
  [W, H] = itemStage(setItem(id));
  try { return f(); } finally { [W, H] = was; }
}
const itemPx = (id, at) => { const z = itemSize(setItem(id)); return z && Array.isArray(at) ? [Math.round(at[0] * z[0]), Math.round(at[1] * z[1])] : null; };
const longPicture = () => (!!cfg.set && H / W > 2.3) || (!!cfg.widths && S.view !== 'grid' && S.view !== 'widths'); // a whole web page: fit its width and scroll it, rather than a sliver
const itemSrc = (it, o) => it.images[o.id] || (o.from && it.images[o.from]) || it.image || '';
function setPicture(o) {
  const it = setItem(S.screen), src = itemSrc(it, o), all = itemSize(it), own = okSize(it.sizes[o.id]) ? it.sizes[o.id] : okSize(it.size) ? it.size : null;
  if (!src) { const p = document.createElement('p'); p.className = 'rk-setnone'; p.textContent = `${it.label} is not in ${o.label}`; return p; }
  const img = document.createElement('img');
  img.className = 'rk-setpic';
  img.alt = it.label;
  if (all && all[0] <= 160) img.style.imageRendering = 'pixelated';
  if (all && own) { img.style.width = `${(own[0] / all[0]) * 100}%`; img.style.height = `${(own[1] / all[1]) * 100}%`; } // versions of different sizes line up at the top left
  else if (!all) img.addEventListener('load', () => { if (!img.naturalWidth || itemSize(it)) return; it.size = [img.naturalWidth, img.naturalHeight]; if (setItem(S.screen) === it) { S.screen = it.id; if (S.view !== 'grid') renderStages(); } }, { once: true });
  img.onerror = () => { const p = document.createElement('p'); p.className = 'rk-setnone'; p.textContent = `${it.label} didn't load`; img.replaceWith(p); };
  img.src = fileOf(src);
  return img;
}
// Which pictures a filter shows; the one being looked at stays in, so going on from it works.
const SET_FILTERS = () => [['', 'All', cfg.set.items.length], ...setWords().map((w) => [w[0], w[1], setCount(w[0])]), ...(setWords().length ? [['open', 'Not decided', setCount('')]] : []),
  ['notes', 'With notes', cfg.set.items.filter((x) => setHasNote(x.id)).length]];
const setHasNote = (id) => !!setNote(id) || S.marks.some((m) => m.screen === id) || others.some((r) => r.marks.some((m) => m.screen === id));
const inFilter = (id, f = S.setf) => !f || (f === 'open' ? !S.setv[id] : f === 'notes' ? setHasNote(id) : S.setv[id] === f);
const setShown = () => cfg.set.items.filter((x) => inFilter(x.id));
function goItem(id) {
  if (!S.screens.includes(id)) return;
  popClose();
  S.screen = id;
  S.msel = [];
  if (S.view === 'grid') { const v = S.itemView; S.view = S.opts.length < 2 ? 'single' : v || (cfg.set.ask === 'changes' && !narrow() ? 'side' : 'single'); }
  renderTop(); renderScreens(); renderStages(); renderPanel(); changed();
  const next = cfg.set.items[S.screens.indexOf(id) + 1]; // ready before they press the arrow
  if (next) for (const o of S.opts) { const u = itemSrc(next, o); if (u) new Image().src = fileOf(u); }
}
function stepItem(d) {
  const all = cfg.set.items, i = S.screens.indexOf(S.screen);
  for (let j = i + d; j >= 0 && j < all.length; j += d) if (inFilter(all[j].id)) return S.view === 'grid' ? focusCell(all[j].id) : goItem(all[j].id);
  toast(d > 0 ? `That was the last one${S.setf ? ' this filter shows' : ''}. G shows them all` : 'This is the first one', 2200);
}
function focusCell(id) {
  S.screen = id;
  for (const c of $$('.rk-cell', els.stages)) { const on = c.dataset.cell === id; c.toggleAttribute('data-on', on); if (on) { c.scrollIntoView?.({ block: 'nearest' }); $('.rk-cpic', c)?.focus({ preventScroll: true }); } }
  renderPanel();
}
function setSay(id, v, on = true) { // a verdict; pressing the same one again takes it back
  const w = setWords().find((x) => x[0] === v);
  if (!w) return;
  pushUndo();
  const off = S.setv[id] === v;
  if (off) delete S.setv[id]; else S.setv[id] = v;
  refreshCell(id); renderScreens(); renderPanel(); changed();
  const n = setCount('keep'), lim = cfg.set.limit;
  if (!off && v === 'keep' && lim && n > lim) toast(`${n} kept, and ${lim} are asked for: take ${n - lim} back. Keep, in the row above, shows only those`, 4500);
  if (off || !on) return;
  setOn(id);
  offerSame(id, v);
}
function setOn(id) { // on to the next one not decided
  const all = cfg.set.items, i = S.screens.indexOf(id), next = [...all.slice(i + 1), ...all.slice(0, i)].find((x) => !S.setv[x.id]);
  if (next && (!S.setf || S.setf === 'open')) return S.view === 'grid' ? focusCell(next.id) : goItem(next.id);
  if (S.view === 'grid') return;
  if (S.setf) return stepItem(1);
  S.view = 'grid'; renderTop(); renderScreens(); renderStages();
  toast(`All ${all.length} decided. Send, when you are ready`, 4000);
}
function setRest(v) { // Accept the rest (Sauce Labs' and Percy's Accept all)
  const open = cfg.set.items.filter((x) => !S.setv[x.id]);
  if (!open.length) return;
  pushUndo();
  for (const x of open) S.setv[x.id] = v;
  renderAll(); changed();
  toast(`${open.length} accepted. Undo takes it back`, 3000);
}
const othersSaid = (id) => others.filter((r) => r.setv?.[id]).map((r) => [r.name, setWords().find((w) => w[0] === r.setv[id])]).filter(([, w]) => w);
function cellHtml(it) {
  const v = setWords().find((w) => w[0] === S.setv[it.id]), last = S.opts[S.opts.length - 1], src = itemSrc(it, last) || S.opts.map((o) => itemSrc(it, o)).find(Boolean);
  const n = S.marks.filter((m) => m.screen === it.id).length + (setNote(it.id) ? 1 : 0), z = itemSize(it), said = blinded() ? [] : othersSaid(it.id);
  const only = S.opts.length > 1 && S.opts.filter((o) => itemSrc(it, o)).length === 1 ? S.opts.find((o) => itemSrc(it, o)) : null;
  return `<button class="rk-cpic" data-item="${esc(it.id)}" title="Look at ${esc(it.label)}${it.note ? `: ${esc(it.note)}` : ''}"><img loading="lazy" decoding="async" alt="" src="${esc(fileOf(src || ''))}"${z && z[1] / z[0] > 1.6 ? ' data-long' : ''}>${v ? `<i class="rk-cv" style="--c:${v[3]}">${v[4]}</i>` : ''}${n ? `<b class="rk-cn" title="Your notes on it">${n}</b>` : ''}</button>
    <div class="rk-cname"><span title="${esc(it.file)}">${esc(it.label)}</span>${only ? `<small>only in ${esc(only.label)}</small>` : ''}${cellPrint(it)}${said.map(([who, w]) => `<i class="rk-csaid" style="--c:${w[3]}" title="${esc(who)}: ${esc(w[1])}">${esc(initial(who))}</i>`).join('')}</div>${setWords().length ? `<div class="rk-cbar">${setWords().map((w) => `<button data-setv="${w[0]}" data-it="${esc(it.id)}" aria-pressed="${v === w}" title="${w[1]} (${w[2].toUpperCase()})" aria-label="${w[1]} ${esc(it.label)}" style="--c:${w[3]}">${w[4]}</button>`).join('')}</div>` : ''}`;
}
function refreshCell(id) {
  const c = $(`.rk-cell[data-cell="${cssEsc(id)}"]`, els.stages);
  if (!c) return;
  const img = $('img', c); // the picture stays: only what is said about it is drawn again
  keepPlace(c, () => { c.innerHTML = cellHtml(setItem(id)); });
  if (img) $('img', c).replaceWith(img);
}
function renderSheet() {
  els.stages.className = 'rk-stages rk-sheet';
  const list = setShown(), groups = [...new Set(list.map((x) => x.group))], top = els.stages.scrollTop;
  els.stages.innerHTML = (list.length ? groups.map((g) => `${g ? `<h3>${esc(g)}</h3>` : ''}${list.filter((x) => x.group === g).map((it) => `<div class="rk-cell" data-cell="${esc(it.id)}"${it.id === S.screen ? ' data-on' : ''}>${cellHtml(it)}</div>`).join('')}`).join('')
    : `<p class="rk-setempty">None here. <button class="rk-link" data-setf="">Show them all</button></p>`)
    + (cfg.set.same && !S.setf ? `<p class="rk-setempty">${cfg.set.same} more ${cfg.set.same === 1 ? 'is' : 'are'} the same before and after, so ${cfg.set.same === 1 ? 'it is' : 'they are'} not here.</p>` : '');
  els.stages.scrollTop = top;
}
function setTally() { // "12 of 15 kept"
  const w = setWords();
  if (!w.length) return '';
  if (cfg.set.limit) { const n = setCount('keep'); return `<b class="rk-setn"${n > cfg.set.limit ? ' data-over' : ''}>${n} of ${cfg.set.limit} kept</b>`; }
  const n = cfg.set.items.length - setCount('');
  return `<b class="rk-setn">${n} of ${cfg.set.items.length} decided</b>`;
}
function renderSetBar() { keepPlace(els.screens, drawSetBar); }
function drawSetBar() {
  const el = els.screens, it = setItem(S.screen), n = cfg.set.items.length, i = S.screens.indexOf(S.screen);
  el.hidden = false;
  el.classList.add('rk-setbar');
  els.main?.classList.add('rk-with-screens');
  if (S.view === 'grid') {
    el.innerHTML = SET_FILTERS().filter(([k, , c]) => !k || c || k === S.setf).map(([k, word, c]) => `<button data-setf="${k}" aria-pressed="${S.setf === k}" title="Show ${k === 'open' ? 'what you have not decided on' : k === 'notes' ? 'the ones with notes' : k ? `only ${word}` : 'every picture'}">${esc(word)} ${c}</button>`).join('') + setTally();
    return;
  }
  const v = S.setv[it.id];
  el.innerHTML = `<button data-act="set-all" title="Back to every picture (G)">${ico('grid')}All ${n}</button><button data-setgo="-1" title="The one before (←)" aria-label="The one before" ${i ? '' : 'disabled'}>‹</button><button data-setgo="1" title="The next one (→)" aria-label="The next one" ${i < n - 1 ? '' : 'disabled'}>›</button>
    <span class="rk-setname" title="${esc(it.file)}${itemSize(it) ? `, ${itemSize(it).join(' × ')} px` : ''}"><b>${esc(it.label)}</b> <small>${i + 1} of ${n}${it.group ? ` · ${esc(it.group)}` : ''}${setSizes(it)}</small></span>
    ${diffChip(it)}${setWords().map((w) => `<button class="rk-setv" data-setv="${w[0]}" data-it="${esc(it.id)}" aria-pressed="${v === w[0]}" title="${w[1]} (${w[2].toUpperCase()})" style="--c:${w[3]}">${w[4]} ${w[1]}</button>`).join('')}${setTally()}`;
}
const setSizes = (it) => { const a = it.sizes[S.opts[0].id], b = it.sizes[S.opts[1]?.id]; return okSize(a) && okSize(b) && String(a) !== String(b) ? ` · ${a.join('×')} → ${b.join('×')} px` : ''; };
// In Feedback: what is chosen so far, the note on the picture in front, and the file names to take away.
function setSection() {
  const s = cfg.set, w = setWords(), it = setItem(S.screen), names = (v) => s.items.filter((x) => S.setv[x.id] === v);
  let h = '';
  if (w.length) {
    const open = setCount(''), main = names(w[0][0]), over = s.limit && main.length > s.limit;
    h += `<div class="rk-sec rk-setsec"><h4>${s.ask === 'choose' ? 'Which ones do you keep?' : 'Which changes are right?'}</h4><p class="rk-setsum">${w.map((x) => `<span style="--c:${x[3]}"><i></i>${names(x[0]).length} ${x[5]}</span>`).join('')}<span>${open} not decided</span></p>`;
    if (s.limit) h += `<p class="rk-hint"${over ? ' data-over' : ''}>${over ? `${s.limit} are asked for: ${main.length - s.limit} too many.` : main.length === s.limit ? `That is the ${s.limit} asked for.` : `Up to ${s.limit} are asked for.`}</p>`;
    if (main.length && s.ask === 'choose') h += `<ul class="rk-setlist">${main.map((x) => `<li><button class="rk-link" data-item="${esc(x.id)}" title="Look at it">${esc(x.label)}</button></li>`).join('')}</ul><button class="rk-btn" data-act="set-copy" title="Copy the file names of the ones you keep, one on each line, to find them in Lightroom, a folder or a chat">${ico('copy')}${main.length > 1 ? `Copy the ${main.length} file names` : 'Copy the file name'}</button>`;
    const no = names('reject');
    if (no.length) h += `<ul class="rk-setlist">${no.map((x) => `<li><button class="rk-link" data-item="${esc(x.id)}" title="Look at it">${esc(x.label)}</button> rejected</li>`).join('')}</ul>`;
    if (s.ask === 'changes' && open) h += `<button class="rk-btn" data-act="set-rest" title="Accept every change you have not decided on">${ico('tick')}${open === s.items.length ? `Accept all ${open}` : open === 1 ? 'Accept the other one' : `Accept the other ${open}`}</button>`;
    h += `</div>`;
  }
  const said = othersSaid(it.id);
  h += `<div class="rk-sec"><h4>Note on ${esc(it.label)}</h4>${it.note ? `<p class="rk-hint">${esc(it.note)}</p>` : ''}${diffHint(it)}${said.length && !blinded() ? `<p class="rk-hint">${said.map(([who, x]) => `${esc(who)}: ${esc(x[1])}`).join(' · ')}</p>` : ''}<div class="rk-ta"><textarea data-note="item:${esc(it.id)}" rows="2" aria-label="Note on ${esc(it.label)}" title="Note on ${esc(it.label)}" placeholder="About this one ${s.ask === 'pages' ? 'page' : 'picture'}">${esc(S.notes[`item:${it.id}`] || '')}</textarea></div></div>`;
  return h;
}
const setNames = () => cfg.set.items.filter((x) => S.setv[x.id] === setWords()[0]?.[0]).map((x) => x.file);
function setKeys(e, k) { // true when the key was for the set
  const sheet = S.view === 'grid', cell = sheet && document.activeElement?.closest?.('.rk-cell')?.dataset.cell, id = cell || S.screen;
  if (cell && cell !== S.screen) S.screen = cell;
  const w = setWords().find((x) => x[2] === k);
  if (w && !S.retest && !S.accept) { setSay(id, w[0]); if (e.shiftKey && S.setv[id] === w[0]) saySame(id); return true; }
  if (k === 'b' && diffVers()) { diffToggle(); return true; }
  if (k === 'g') { if (sheet) goItem(id); else setAll(); return true; }
  if (S.duel || (S.tool === 'select' && S.msel?.length)) return false;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey && !sheet && diffVers()) diffGo(e.key === 'ArrowRight' ? 1 : -1); else stepItem(e.key === 'ArrowRight' ? 1 : -1); return true; }
  if (sheet && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const cells = $$('.rk-cell', els.stages), at = cells.findIndex((c) => c.dataset.cell === S.screen), r = cells[at]?.getBoundingClientRect(), dir = e.key === 'ArrowDown' ? 1 : -1;
    if (!r) return true;
    const far = cells.map((c) => [c, c.getBoundingClientRect()]).filter(([, q]) => (q.top - r.top) * dir > 4).sort((a, b) => Math.abs(a[1].top - r.top) - Math.abs(b[1].top - r.top) || Math.abs(a[1].left - r.left) - Math.abs(b[1].left - r.left))[0];
    if (far) focusCell(far[0].dataset.cell);
    return true;
  }
  if (sheet && e.key === 'Enter' && !cell) { goItem(id); return true; }
  return false;
}
function setAll() { S.view = 'grid'; renderTop(); renderScreens(); renderStages(); renderPanel(); $(`.rk-cell[data-cell="${cssEsc(S.screen)}"]`, els.stages)?.scrollIntoView?.({ block: 'nearest' }); changed(); }
function setClick(d) { // true when the press was for the set
  if (d.setv) { setSay(d.it, d.setv, S.view !== 'grid'); return true; }
  if (d.item) { goItem(d.item); return true; }
  if (d.setgo) { stepItem(+d.setgo); return true; }
  if (d.setdiff) { diffGo(+d.setdiff); return true; }
  if (d.setsame) { saySame(d.setsame); return true; }
  if (d.act === 'diffs') { diffToggle(); return true; }
  if (d.setf != null) { S.setf = d.setf; renderScreens(); renderStages(); return true; }
  if (d.act === 'set-all') { setAll(); return true; }
  if (d.act === 'set-rest') { setRest('accept'); return true; }
  if (d.act === 'set-copy') { const l = setNames(); copyText(l.join('\n')).then((ok) => (ok ? toast(`${l.length} file name${l.length > 1 ? 's' : ''} copied`, 2000) : showDigestSelected(l.join('\n')))); return true; }
  return false;
}
function setDoc() { // what goes in the feedback: only pictures something was said about
  const items = cfg.set.items.map((x) => ({ id: x.id, file: x.file, ...(S.setv[x.id] ? { verdict: S.setv[x.id] } : {}), ...(setNote(x.id) ? { note: setNote(x.id) } : {}), ...(S.setv[x.id] === 'reject' ? changedDoc(x.id) : {}) })).filter((x) => x.verdict || x.note);
  return { ask: cfg.set.ask, total: cfg.set.items.length, ...(cfg.set.limit ? { limit: cfg.set.limit } : {}), items };
}
function setDigest(x) {
  const by = (v) => x.items.filter((i) => i.verdict === v), said = x.items.filter((i) => i.verdict).length, w = SET_WORDS[x.ask] || [], L = [];
  if (w.length && said) {
    L.push(`SET ${x.total} ${x.ask === 'changes' ? 'changed pictures' : 'pictures'}: ${w.map((y) => `${by(y[0]).length} ${y[5]}`).join(', ')}, ${x.total - said} not decided${x.limit ? `; up to ${x.limit} asked for${by('keep').length > x.limit ? ' (they kept more: ask which to drop)' : ''}` : ''}`);
    for (const y of w) if (by(y[0]).length && y[0] !== 'no') L.push(`  ${y[5].toUpperCase()} ${by(y[0]).map((i) => i.file).join(', ')}`);
    if (x.ask === 'changes' && said < x.total) L.push(`  NOT DECIDED ${cfg.set.items.filter((i) => !S.setv[i.id]).map((i) => i.file).join(', ')}`);
  }
  const alike = new Map(); // one line for all that changed in the same places
  for (const i of x.items) if (i.changed) { const k = JSON.stringify([i.changed.places, i.changed.moved]); (alike.get(k) || alike.set(k, []).get(k)).push(i); }
  for (const l of [...alike.values()].slice(0, 12)) L.push(`  what changed on ${l.map((i) => i.file).join(', ')}: ${changedLine(l[0].changed)}`);
  for (const i of x.items) if (i.note) L.push(`  note on ${i.file}: "${oneLine(i.note)}"`);
  return L;
}

/* ---------- what changed on a picture of a set ----------
   Argos outlines the places that differ and goes from one to the next; Percy does too, and puts pictures whose change is the
   same together, to accept in one go. Worked out here, picture by picture while nothing else is going on, by
   diffPictures; pictures the browser won't let the page read (opened from disk, too large to be in the page) come with it from the build. */
const diffs = new Map(); // item id: { places, share, moved, same, tiny }, or { no } when it can't be told
let diffBusy = false;
const diffVers = () => (cfg.set && cfg.options.length === 2 ? cfg.options.map((o) => String(o.id)) : null); // before and after, or two versions
const diffSrc = (it) => { const v = diffVers(), u = v && v.map((id) => it.images[id]); return u && u[0] && u[1] && u[0] !== u[1] ? u.map(fileOf) : null; };
const diffOf = (id) => diffs.get(id) || null;
async function diffWork() {
  if (diffBusy || !diffVers()) return;
  diffBusy = true;
  let late = null;
  const panel = () => { if (!els.pbody.contains(document.activeElement)) renderPanel(); }; // not under their fingers
  const open = (it) => it && !diffs.has(it.id), here = () => (S.view !== 'grid' && open(setItem(S.screen)) ? setItem(S.screen) : null);
  const next = () => here() || (cfg.set.ask === 'changes' ? cfg.set.items.find(open) : null); // for changes all of them, to know which are the same
  const rest = () => new Promise((ok) => (here() || !window.requestIdleCallback ? setTimeout(ok) : requestIdleCallback(ok, { timeout: 400 })));
  try {
    for (let it = next(); it; it = next()) {
      const src = diffSrc(it);
      let d = { no: 'one' };
      if (src) try { d = await diffItem(it, src, rest); } catch (e) {
        d = { no: e?.name === 'SecurityError' ? 'read' : 'load' };
        if (d.no === 'read') for (const x of cfg.set.items) if (open(x) && diffSrc(x)?.some((u) => !/^data:/.test(u))) diffs.set(x.id, d); // the others beside the page can't be read either
      }
      diffs.set(it.id, d); late = S.lastSay;
      if (it.id === S.screen && S.view !== 'grid') { redrawAll(); renderScreens(); panel(); }
      else if (S.view !== 'grid' && d.same && d.same === diffOf(S.screen)?.same) panel(); // one more with the same change
      await rest();
    }
    if (late && S.setv[late[0]] === late[1]) offerSame(...late); // decided before all were looked at
  } finally { diffBusy = false; }
}
async function diffItem(it, src, rest) {
  const im = await Promise.all(src.map(loadImage)), own = im.map((x, i) => [it.sizes[diffVers()[i]], [x.naturalWidth, x.naturalHeight]].find(okSize) || [1, 1]);
  const w0 = Math.max(own[0][0], own[1][0]), h0 = Math.max(own[0][1], own[1][1]), k = Math.min(1, Math.sqrt((coarse() ? 4e6 : 12e6) / (w0 * h0))), px = (n) => Math.max(1, Math.round(n * k));
  const w = px(w0), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const rows = (i, y, n) => {
    if (c.width !== w || c.height !== n) { c.width = w; c.height = n; } else g.clearRect(0, 0, w, n);
    g.drawImage(im[i], 0, -y, px(own[i][0]), px(own[i][1]));
    return g.getImageData(0, 0, w, n).data;
  };
  const run = diffPictures({ w, ha: px(own[0][1]), hb: px(own[1][1]), rows, exact: !src.some((u) => /^data:image\/(?!png|gif|svg)/i.test(u) || /^(?!data:).*\.(jpe?g|webp|avif)$/i.test(u)) });
  let s = run.next();
  while (!s.done) { await rest(); s = run.next(); }
  const d = s.value, big = (b) => b && b.map((n) => Math.round(n / k));
  if (k < 1) { d.places = d.places.map((p) => Object.fromEntries(Object.entries(p).map(([a, b]) => [a, big(b)]))); if (d.moved) d.moved = { from: Math.round(d.moved.from / k), by: Math.round(d.moved.by / k) }; }
  return d;
}
const pct = (x) => (x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const diffAll = (it, d) => { const z = itemSize(it); return !!z && d.places.some((p) => { const b = p.after || p.before; return b[2] * b[3] > z[0] * z[1] * 0.85; }); }; // an outline around everything says nothing
const diffSay = (it, d) => (!d.places.length ? (setSizes(it) ? 'Only the size changed' : d.tiny ? 'Only tiny differences' : 'No difference to see') : diffAll(it, d) ? 'Most of it changed' : `${d.places.length} place${d.places.length === 1 ? '' : 's'} changed`);
const movedSay = (d) => (d.moved ? `What is below ${d.moved.from} px moved ${d.moved.by > 0 ? 'down' : 'up'} by ${Math.abs(d.moved.by)} px` : '');
function diffChip(it) {
  const d = diffOf(it.id);
  if (!d || d.no) return '';
  if (!d.places.length || diffAll(it, d)) return `<span class="rk-setdiff">${diffSay(it, d)}</span>`;
  const n = d.places.length, at = S.dnow?.id === it.id ? S.dnow.i + 1 : 0;
  return `<button class="rk-setdiff" data-setdiff="1" title="${n > 1 ? 'Go to the next place that changed (Shift and →)' : 'Go to the place that changed (Shift and →)'}">${at && n > 1 ? `Change ${at} of ${n}` : diffSay(it, d)}${ico('down')}</button>`;
}
function diffHint(it) { // in the panel: the same in full, and the pictures with the same change
  const d = diffOf(it.id), v = S.setv[it.id], like = sameAs(it.id), left = like.filter((x) => !S.setv[x.id]), w = setWords().find((x) => x[0] === v);
  if (!d || d.no) return '';
  return `<p class="rk-hint">${diffSay(it, d)}${d.places.length ? `, ${pct(d.share)} of the picture` : ''}.${d.moved ? ` ${movedSay(d)}.` : ''}${like.length ? ` The same change is on ${like.length} more.` : ''}</p>`
    + (w && left.length ? `<button class="rk-btn" data-setsame="${esc(it.id)}" title="${esc(left.map((x) => x.label).join(', '))}">${ico(v === 'accept' ? 'tick' : 'cross')}${w[1]} ${left.length === 1 ? 'the other one' : `the other ${left.length}`} with this change</button>` : '');
}
function drawDiffs(st, optId, k) {
  const svg = $('.rk-diffs', st), v = diffVers();
  if (!svg) return;
  const it = setItem(S.screen), d = S.showDiff ? diffOf(it.id) : null, z = itemSize(it), i = v.indexOf(optId), now = S.dnow?.id === it.id ? S.dnow : null;
  const list = d && !d.no && z && i >= 0 && !diffAll(it, d) ? d.places : [], key = `${it.id}|${list.length}|${k}|${now?.at || ''}`;
  if (svg._key === key) return; // moving the picture about doesn't draw them again
  svg._key = key;
  svg.innerHTML = list.map((p, j) => {
    const b = i ? p.after : p.before;
    if (!b) return '';
    const m = W / z[0], pad = 5 * k, on = now?.i === j, x = Math.max(2 * k, b[0] * m - pad), y = Math.max(2 * k, b[1] * m - pad); // at the edge of the picture, inside it
    const at = `x="${x}" y="${y}" width="${Math.max(2 * k, Math.min(W - 2 * k, (b[0] + b[2]) * m + pad) - x)}" height="${Math.max(2 * k, Math.min(H - 2 * k, (b[1] + b[3]) * m + pad) - y)}" rx="${5 * k}"`;
    return `${on && performance.now() - now.at < 1200 ? `<rect class="rk-dflash" ${at}/>` : ''}<rect class="rk-dh" ${at} stroke-width="${(on ? 5 : 4) * k}"/><rect class="rk-dl" ${at} stroke-width="${(on ? 3 : 2) * k}"${on ? '' : ` stroke-dasharray="${6 * k} ${4 * k}"`}/>`;
  }).join('');
}
function diffToggle() {
  S.showDiff = !S.showDiff;
  renderTools(); redrawAll();
  const d = S.view !== 'grid' && diffOf(S.screen);
  if (S.showDiff && d?.no) toast(d.no === 'read' ? 'This browser doesn’t let a page opened from disk read the pictures beside it, so what changed can’t be outlined here' : 'There is nothing to compare this one with', 5000);
}
function diffGo(step) { // the next place that changed, in the middle and large enough to see
  const it = setItem(S.screen), d = diffOf(it.id), vp = $('.rk-vp', els.stages), z = itemSize(it);
  if (!d || d.no || !d.places.length || diffAll(it, d) || !vp || !z) return toast(d && !d.no ? diffSay(it, d) : d?.no === 'one' ? 'There is nothing to compare this one with' : 'What changed on this one can’t be told here', 2500);
  const n = d.places.length, i = S.dnow?.id === it.id ? (S.dnow.i + step + n) % n : step > 0 ? 0 : n - 1, m = W / z[0], [x, y, w, h] = (d.places[i].after || d.places[i].before).map((v) => v * m);
  S.dnow = { id: it.id, i, at: performance.now() };
  if (!S.showDiff) { S.showDiff = true; renderTools(); }
  const vw = vp.clientWidth, vh = vp.clientHeight, s0 = +vp.dataset.fit || 1, most = Math.min((vw * 0.85) / w, (vh * 0.8) / h), s = Math.max(s0, Math.min(Math.max(s0 * S.z.k, 48 / Math.max(w, h)), Math.max(most, longPicture() ? (vw * 0.95) / w : 0), s0 * 8));
  realOff();
  if (s > s0 * S.z.k + 0.001) S.zAuto = true;
  S.z = s <= s0 * 1.001 && !longPicture() ? { k: 1, x: 0, y: 0 } : { k: s / s0, x: (W / 2 - x - w / 2) * s, y: h * s > vh * 0.8 ? 40 - vh / 2 + (H / 2 - y) * s : (H / 2 - y - h / 2) * s };
  clampPan(vp); fitAll(); renderScreens();
}
// The pictures whose change is the same as on this one, and saying the same about all of them in one go.
const sameAs = (id) => { const s = cfg.set?.ask === 'changes' && diffOf(id)?.same; return s ? cfg.set.items.filter((x) => x.id !== id && diffOf(x.id)?.same === s) : []; };
function offerSame(id, v) {
  const n = sameAs(id).filter((x) => !S.setv[x.id]).length, w = setWords().find((x) => x[0] === v);
  S.lastSay = [id, v];
  if (n) toast(`The change on ${setItem(id).label.slice(0, 30)} is also on ${n} more`, 15000, [n === 1 ? `${w[1]} it too` : `${w[1]} them too`, () => saySame(id)]);
}
function saySame(id) {
  const v = S.setv[id], list = sameAs(id).filter((x) => !S.setv[x.id]), w = setWords().find((x) => x[0] === v);
  if (!w || !list.length) return;
  pushUndo();
  for (const x of list) S.setv[x.id] = v;
  renderScreens(); if (S.view === 'grid') renderStages(); renderPanel(); changed();
  if (S.setv[S.screen]) setOn(S.screen);
  toast(`${list.length} more ${w[5]}: ${list.slice(0, 3).map((x) => x.label).join(', ')}${list.length > 3 ? ' …' : ''}. Undo takes it back`, 4000);
}
// For the agent, on the ones turned down: where the picture differs, in its own pixels.
function changedDoc(id) {
  const d = diffOf(id);
  return d?.places?.length ? { changed: { places: d.places.slice(0, 24), share: Math.round(d.share * 1e4) / 1e4, ...(d.moved ? { moved: d.moved } : {}) } } : {};
}
function changedLine(c) {
  const at = (b) => `${b[0]},${b[1]} ${b[2]}x${b[3]}`, say = ({ before: p, after: q }) => (!p ? `new ${at(q)}` : !q ? `gone ${at(p)}` : String(p) === String(q) ? at(q) : `${at(q)} (was ${at(p)})`), n = c.places.length;
  return `${n} place${n === 1 ? '' : 's'}, ${pct(c.share)} of the picture, in px: ${c.places.slice(0, 5).map(say).join('; ')}${n > 5 ? `; and ${n - 5} more` : ''}${c.moved ? `; ${movedSay(c).replace(/^What/, 'what')}` : ''}`;
}

function mediaEl(m, measuring, label) {
  const wrap = document.createElement('div');
  wrap.className = 'rk-media-wrap rk-media-' + m.type;
  if (m.type === 'image') wrap.innerHTML = `<img src="${esc(fileOf(m.src))}" alt="${esc(m.alt || label || '')}">`;
  else if (m.type === 'video') wrap.innerHTML = measuring ? '' : `<video src="${esc(m.src)}" playsinline muted ${S.loop ? 'loop' : ''} preload="auto"></video>`;
  else if (m.type === 'audio') wrap.innerHTML = `<div class="rk-audio"><b>${esc(m.title || '')}</b>${measuring ? '' : `<audio src="${esc(m.src)}" controls preload="auto" ${S.loop ? 'loop' : ''}></audio>`}</div>`;
  return wrap;
}

function tokenCss(d, v) {
  if (d.type === 'px') return v + 'px';
  if (d.type === 'bool') return v ? '1' : '0';
  if (d.type === 'text') return JSON.stringify(String(v));
  if (d.type === 'image') return `url(${JSON.stringify(fileOf(String(v)))})`;
  if (d.unit && /^(ms|s|deg|%)$/.test(d.unit)) return v + d.unit; // so var(--fade) works in transition-duration, rotate()...
  return String(v);
}
function applyTokens(sc, o) {
  const set = (sc._set ||= {}); // what is there already stays: setting a picture again reads all of it again
  for (const [k, d] of tokDefs()) if (!(k in set) || set[k] !== o.tokens[k]) { set[k] = o.tokens[k]; sc.style.setProperty('--' + k, tokenCss(d, o.tokens[k])); }
  for (const [k, d] of tokDefs()) if (d.type === 'bool') sc.classList.toggle('is-' + k, !!o.tokens[k]);
  // bindings with no script: data-text="HP {hp} of {max-hp}", data-show="labels && size > 12", data-style="width: {hp / max-hp * 100}%"
  const env = o.tokens;
  for (const el of $$('[data-text]', sc)) el.textContent = fillText(el.dataset.text, env);
  for (const el of $$('[data-show]', sc)) el.classList.toggle('rk-off', !evalExpr(el.dataset.show, env));
  for (const el of $$('[data-src]', sc)) {
    const f = fillText(el.dataset.src, env), u = fileOf(f);
    if (el.getAttribute('src') === u) continue;
    if (el.matches('.rk-p-img')) { // says which file is missing, in place of an empty panel
      const box = el.parentElement, say = (t) => { if (t) box.dataset.nopic = t; else delete box.dataset.nopic; };
      say(); el.onerror = () => say(f && `${el.tagName === 'VIDEO' ? 'This clip' : 'This picture'} didn't load: ${/^data:/.test(f) ? 'its file is damaged' : f}`);
      if (el.tagName === 'IMG') el.onload = () => { if (el.naturalWidth <= 64) el.style.imageRendering = 'pixelated'; }; // pixel art stays sharp
    }
    el.setAttribute('src', u);
  }
  for (const el of $$('[data-style]', sc)) for (const decl of el.dataset.style.split(';')) {
    const i = decl.indexOf(':');
    if (i > 0) el.style.setProperty(decl.slice(0, i).trim(), filesInCss(fillText(decl.slice(i + 1).trim(), env)));
  }
  showScreen(sc);
  // media bindings: data-rk-rate / data-rk-volume name a number token
  for (const el of $$('video,audio', sc)) {
    const rate = el.dataset.rkRate || o.media?.rate, vol = el.dataset.rkVolume || o.media?.volume;
    el.dataset.rkBase = rate && rate in o.tokens ? clamp(+o.tokens[rate], 0.1, 4) : 1;
    el.playbackRate = clamp(+el.dataset.rkBase * pace(), 0.0625, 16);
    if (vol && vol in o.tokens) el.volume = clamp(+o.tokens[vol], 0, 1);
  }
}
function applyLayout(sc, o) {
  const L = o.layout || {};
  const order = Object.entries(L).filter(([, v]) => v.idx != null);
  for (const [part, v] of order) {
    const el = partEl(sc, part);
    if (!el?.parentElement) continue;
    const sibs = [...el.parentElement.children].filter((c) => c.dataset.part && c !== el);
    const at = clamp(v.idx, 0, sibs.length);
    if (at >= sibs.length) sibs[sibs.length - 1]?.after(el);
    else sibs[at].before(el);
  }
  for (const [part, v] of Object.entries(L)) {
    const el = partEl(sc, part);
    if (el) styleLayout(el, v);
  }
}
// Moves compose with the part's own translate and scale (e.g. translate:-50% for centering).
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && !depth) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function styleLayout(el, v) {
  if (el.dataset.rkT0 === undefined) {
    const cs = getComputedStyle(el);
    el.dataset.rkT0 = cs.translate && cs.translate !== 'none' ? cs.translate : '';
    el.dataset.rkS0 = cs.scale && cs.scale !== 'none' ? cs.scale : '';
  }
  const t0 = splitTop(el.dataset.rkT0), x0 = t0[0] || '0px', y0 = t0[1] || '0px';
  el.style.translate = v.dx || v.dy ? `calc(${x0} + ${v.dx || 0}px) calc(${y0} + ${v.dy || 0}px)` : el.dataset.rkT0;
  const s0 = parseFloat(el.dataset.rkS0) || 1;
  el.style.scale = v.s && v.s !== 1 ? String(r2(s0 * v.s)) : el.dataset.rkS0;
  el.classList.toggle('rk-hide', !!v.hide);
}
const partEl = (sc, part) => sc.querySelector(`[data-part="${cssEsc(part)}"]`);

function fitAll() { gridFit(); sideFit(); $$('.rk-vp', els.stages).forEach(fit); }
const zoomable = () => S.view !== 'grid' && S.view !== 'widths';
function styleOverlay(vp) {
  const over = $(':scope > .rk-over', vp);
  if (!over || S.view !== 'overlay') return;
  for (const el of $$(':scope > .rk-backdrop, :scope > .rk-screen', over)) {
    el.style.clipPath = '';
    el.style.opacity = S.diff ? 1 : S.blend;
    el.style.mixBlendMode = S.diff ? 'difference' : '';
  }
}
function fit(vp) {
  const one = $(':scope > .rk-stage', vp);
  if (one?._w) return onWidth(one._w, () => fitAt(vp));
  return fitAt(vp);
}
function fitAt(vp) {
  styleOverlay(vp);
  const sts = $$(':scope > .rk-stage', vp);
  if (!sts.length) return;
  const w = vp.clientWidth, h = vp.clientHeight;
  if (!w || !h) return;
  const s0 = S.edge ? Math.min(S.edge.s, (w - 20) / W) : longPicture() ? Math.min(1, (w - (cfg.widths ? 28 : 0)) / W) : Math.min(w / W, h / H);
  if (+vp.dataset.fit !== s0) poke();
  vp.dataset.fit = s0;
  if (S.z.y > 1e8 || (S.z.top && longPicture())) { S.z.y = 1e9; clampPan(vp); } // the top of a long picture, also when the room around it changes
  if (S.real && zoomable()) S.z.k = (realScale() || s0) / s0;
  const z = zoomable() ? S.z : { k: 1, x: 0, y: 0 }, s = s0 * z.k;
  const x = (w - W * s) / 2 + z.x, y = (h - H * s) / 2 + z.y;
  for (const st of sts) {
    st.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    st.dataset.scale = s;
    st.dataset.ox = x; st.dataset.oy = y;
    if (hasPrint()) st.style.setProperty('--rk-k', 1 / s);
  }
  const over = $(':scope > .rk-over', vp);
  if (over && S.view !== 'overlay') {
    const cut = `inset(0 0 0 ${S.wipe * 100}%)`;
    for (const el of $$(':scope > .rk-backdrop, :scope > .rk-screen', over)) el.style.clipPath = cut;
    const line = $('.rk-wipe', vp);
    line.style.left = `${x + W * s * S.wipe}px`;
    line.setAttribute('aria-valuenow', Math.round(S.wipe * 100));
  }
  const edge = $(':scope > .rk-edge', vp);
  if (edge) edge.style.left = `${Math.min(w - 14, x + W * s)}px`;
  vp.classList.toggle('rk-zoomed', z.k > 1.001);
  for (const st of sts) if (!st.classList.contains('rk-under')) drawMarks(st);
}

/* ---------- media and mounts ---------- */
function captureMedia() {
  const m = $('video,audio', els.stages);
  return m ? { t: m.currentTime, playing: !m.paused } : null;
}
/* A clip panel with "sound": true plays its own sound, only on the option in front, so two takes never talk over each
   other. Browsers let a page make sound after the first click or key, so until then the clips play silent. */
let handled = false;
const clipHeard = (m) => handled && !S.muted && S.speed > 0 && m.hasAttribute('data-rk-sound') && m.closest('.rk-screen')?.dataset.option === S.cur && !m.closest('.rk-under');
const clipSound = () => { for (const m of $$('video[data-rk-sound]', els.stages)) { const quiet = !clipHeard(m); if (m.muted !== quiet) { m.muted = quiet; if (S.playing && m.paused) m.play().catch(() => { m.muted = true; m.play().catch(() => {}); }); } } };
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (!handled) { handled = true; if (els.stages) clipSound(); } }, true);
function restoreMedia(state) {
  for (const m of $$('video,audio', els.stages)) {
    m.loop = S.loop;
    m.muted = m.tagName === 'VIDEO' ? !clipHeard(m) : S.muted;
    const go = () => {
      if (state) try { m.currentTime = Math.min(state.t, (m.duration || state.t + 1) - 0.01); } catch {}
      if (state ? state.playing : S.playing) m.play().catch(() => {});
    };
    if (m.readyState >= 1) go(); else m.addEventListener('loadedmetadata', go, { once: true });
  }
}
function destroyMounts() {
  S.keysTaken = null; recStop();
  while (live.length) { const l = live.pop(); try { l.inst.destroy?.(); } catch (e) { console.error(e); } }
}
const SPEEDS = [1, 0.5, 0.25, 0.1, -1, -0.5]; // below zero: backwards
const pace = () => Math.abs(S.speed || 1);
function setPlaying(on) {
  const at = !on && S.playing && S.sect && !S.timing && loopLen() ? loopTime() : null; // looping a stretch, the clock runs on past its end
  S.playing = on; poke();
  on ? clockPlay() : clockPause();
  if (at != null) { const r = rtNow(); clockSet(r ? r.play(at) : at); } // stop on the frame that was showing
  for (const m of $$('video,audio', els.stages)) on && S.speed > 0 ? m.play().catch(() => {}) : m.pause();
  for (const l of live) try { on ? l.inst.play?.() : l.inst.pause?.(); } catch {}
  if (!on) syncMedia(loopTime());
}
function seek(t) {
  const L = loopLen();
  t = Math.max(0, L ? Math.min(t, L - 0.0005) : t);
  const r = rtNow();
  seekPlay(r ? r.play(t) : t, t);
}
function seekPlay(p, t = p) { // p: the time you watch; t: the game's time there
  poke();
  clockSet(p);
  for (const m of $$('video,audio', els.stages)) try { m.currentTime = m.duration ? t % m.duration : t; } catch {}
  for (const l of live) try { l.inst.seek?.(t); } catch {}
  tick(true);
}
function mediaAct(act, to) {
  const ms = $$('video,audio', els.stages);
  if (act === 'play') {
    setPlaying(!S.playing);
  } else if (act === 'restart') {
    clockSet(0);
    setPlaying(true);
    for (const m of ms) { m.currentTime = 0; if (S.speed > 0) m.play().catch(() => {}); }
    for (const l of live) try { l.inst.replay?.(); } catch (e) { console.error(e); }
  } else if (act === 'step-' || act === 'step+') {
    if (S.playing) setPlaying(false);
    const r = rtNow(), by = (act === 'step+' ? 1 : -1) / 30;
    if (r) { const p = clamp(playPos() + by, 0, r.len - 0.0005); seekPlay(p, r.game(p)); } // frame by frame through a hold and over a cut
    else seek(loopTime() + by);
  } else if (act === 'speed') {
    const at = playPos();
    S.speed = SPEEDS.includes(to) ? to : SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length];
    clockRate(S.speed); clockSet(at);
    for (const m of ms) m.playbackRate = clamp((+m.dataset.rkBase || 1) * pace(), 0.0625, 16);
    for (const l of live) try { l.inst.rate?.(pace()); } catch {}
    toast(S.speed === 1 ? 'Normal speed' : S.speed < 0 ? `Playing backwards${S.speed < -0.9 ? '' : `, at ${pace()}×`}, without sound` : `Slow motion: ${S.speed}×`, 1500);
  } else if (act === 'loop') {
    S.loop = !S.loop;
    for (const m of ms) m.loop = S.loop;
    for (const l of live) try { l.inst.loop?.(S.loop); } catch {}
  } else if (act === 'spannote') {
    return addSpanNote();
  } else if (act === 'mute') {
    S.muted = !S.muted;
    for (const m of $$('audio', els.stages)) m.muted = S.muted;
  }
  renderTop();
  tick(true);
}

/* A section: loop one stretch of the timeline, from a to b, to judge a moment over and over. The button picks the
   stretch between the key moments around now; [ and ] put an end at the current time; the ends drag on the bar. */
function sectAround(t) {
  const L = loopLen(), ts = [0, ...moments().map((m) => m.t).filter((x) => x > 0 && x < L), L].sort((x, y) => x - y);
  let a = 0, b = L;
  for (const x of ts) { if (x <= t + 0.005) a = x; else { b = x; break; } }
  if (b - a < 0.2) { a = Math.max(0, t - 0.5); b = Math.min(L, t + 0.5); }
  return { a: r2(a), b: r2(b) };
}
function toggleSect() {
  if (!loopLen()) return;
  if (S.timing) { S.sect = sectAround(loopTime()); renderTop(); return; } // the section is the stretch to change: put it around now
  if (S.sect) { S.sect = null; toast('Looping the whole timeline', 1500); }
  else { S.sect = sectAround(loopTime()); seek(S.sect.a); toast(`Looping ${S.sect.a.toFixed(2)} to ${S.sect.b.toFixed(2)} s. \\ or the button loops everything again`, 2500); }
  renderTop(); tick(true);
}
function setSectEnd(end, t) {
  const L = loopLen(); if (!L) return;
  const sc = S.sect ? { ...S.sect } : sectAround(t);
  sc[end] = r2(clamp(t, 0, L));
  if (sc.b - sc.a < 0.05) { if (end === 'a') sc.b = r2(Math.min(L, sc.a + 0.5)); else sc.a = r2(Math.max(0, sc.b - 0.5)); }
  S.sect = sc;
  renderTop(); tick(true);
}
function renderSect() {
  const box = $('.rk-sect', els.media), L = loopLen();
  if (!box) return;
  box.hidden = !(S.sect && L);
  if (box.hidden) return;
  box.style.left = (S.sect.a / L) * 100 + '%';
  box.style.width = ((S.sect.b - S.sect.a) / L) * 100 + '%';
  box.title = `Looping ${S.sect.a.toFixed(2)} to ${S.sect.b.toFixed(2)} s`;
}
function jumpMoment(dir) {
  const t = loopTime(), list = moments().map((m) => m.t).sort((x, y) => x - y);
  const to = dir > 0 ? list.find((x) => x > t + 0.01) : [...list].reverse().find((x) => x < t - 0.01);
  if (to == null) return;
  if (S.playing) setPlaying(false);
  seek(to + 0.001); renderTop();
}
function bindSect() {
  const box = $('.rk-sect', els.media), bar = els.scrub;
  if (!box) return;
  for (const h of $$('b', box)) h.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    h.setPointerCapture?.(e.pointerId);
    const move = (ev) => { const r = bar.getBoundingClientRect(); if (r.width) setSectEnd(h.dataset.sect, ((ev.clientX - r.left) / r.width) * loopLen()); };
    const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  });
  els.moments.addEventListener('click', (e) => {
    const m = e.target.closest('[data-moment]');
    if (!m) return;
    e.stopPropagation();
    if (S.playing) setPlaying(false);
    seek(+m.dataset.moment + 0.001); renderTop();
  });
}

/* The transport: a scrub bar over the loop, with ticks for the config's key moments. */
let scrubbing = false, scrubWasPlaying = false;
function bindTransport() {
  const sc = els.scrub;
  sc.addEventListener('pointerdown', () => { scrubbing = true; scrubWasPlaying = S.playing; if (S.playing) setPlaying(false); renderTop(); });
  sc.addEventListener('input', () => { if (!scrubbing && S.playing) { setPlaying(false); renderTop(); } seek(+sc.value); });
  const done = () => { if (!scrubbing) return; scrubbing = false; if (scrubWasPlaying) { setPlaying(true); renderTop(); } };
  sc.addEventListener('pointerup', done);
  sc.addEventListener('pointercancel', done);
  sc.addEventListener('change', done);
  bindSect();
  // what can change a paused picture: a press, a key outside a text field, the window's size (values and the clock poke on their own)
  for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown', 'change', 'resize']) addEventListener(ev, (e) => { if (ev !== 'keydown' || !e.target.closest?.('textarea,input:not([type=range])')) poke(); }, true);
  poke();
}
function tick(force) {
  if (els.media.hidden || (!force && !S.playing)) return;
  const L = loopLen(), t = loopTime();
  if (L) { els.scrub.max = String(r2(L)); if (!scrubbing || force) els.scrub.value = String(t); els.scrub.style.setProperty('--p', Math.min(1, +els.scrub.value / L || 0).toFixed(4)); }
  els.scrub.disabled = !L;
  const m = momentOf(t);
  const [a, b] = (els.time._p ||= (() => { els.time.innerHTML = '<b></b><i></i>'; return [...els.time.children]; })());
  a.textContent = `${t.toFixed(2)} s`; b.textContent = m ? ` · ${m}` : ''; // a narrow bar shows the time alone
  els.time.title = els.time.textContent;
  if (!S.playing) els.scrub.setAttribute('aria-valuetext', els.time.textContent);
  syncMedia(t);
  spanTick();
}
// The page clock leads; clips follow it. A clip that drifts more than a frame or two from the clock (it started
// late, it stalled while loading, the tab slept) is put back on it, and a paused clip shows the clock's frame,
// so the moments on the bar and the frame on screen always agree.
function syncMedia(t) {
  const r = rtNow(), rate = r ? r.rate(playPos()) : 1;
  for (const m of $$('video,audio', els.stages)) {
    const d = m.duration;
    if (S.speed < 0) { // no browser plays a clip backwards: it is stepped to the clock's frame instead
      if (!m.paused) m.pause();
      m._held = true;
      const w = clamp(t, 0, d - 0.001);
      if (!m.seeking && m.readyState >= 1 && Math.abs(m.currentTime - w) > 0.02) try { m.currentTime = w; } catch {}
      continue;
    }
    if (r || m._rt || m._held) { // the timing on trial: a clip goes as fast as the clock does here, and stands still in a hold
      m._rt = !!r;
      const pr = clamp((+m.dataset.rkBase || 1) * pace() * (rate || 1), 0.0625, 16);
      if (Math.abs(m.playbackRate - pr) > 0.001) m.playbackRate = pr;
      if (S.playing && !rate && !m.paused) { m.pause(); m._held = true; }
      else if (m._held && rate) { m._held = false; if (S.playing) m.play().catch(() => {}); }
    }
    if (!(d > 0) || m.readyState < 1 || m.seeking) continue;
    const want = S.loop ? t % d : Math.min(t, d - 0.001), off = Math.abs(m.currentTime - want), gap = Math.min(off, d - off);
    if (gap > (S.playing ? 0.07 : 0.004)) try { m.currentTime = want; } catch {}
  }
}
// The time readout keeps one width for the whole loop, so the bar beside it never moves: it is sized for the
// longest text it can show (monospace, so characters are a fixed width).
function timeWidth() {
  const L = loopLen(), list = moments(), num = (L || 0).toFixed(2);
  const longest = Math.max(`${num} s`.length, ...list.map((m) => `${num} s · ${m.label} +${num}s`.length), ...(list[0] ? [`${num} s · ${num}s before ${list[0].label}`.length] : []));
  els.time.style.width = Math.min(longest, 34) + 'ch';
}
function renderMoments() {
  timeWidth();
  const L = loopLen(), list = moments();
  els.moments.innerHTML = L ? list.filter((m) => m.t >= 0 && m.t <= L).map((m) =>
    `<i style="left:${(m.t / L) * 100}%" title="${esc(m.label)} at ${m.t} s"><span data-moment="${m.t}" title="Go to ${esc(m.label)} (${m.t} s). Shift + , and . jump between moments">${esc(m.label)}</span></i>`).join('') : '';
  requestAnimationFrame(fitMoments);
}
// Moment names sit over their marks, slide aside to stay clear of the one before and of the ends,
// and drop their text (the mark keeps its tooltip) when there is no room.
function fitMoments() {
  const box = els.moments.getBoundingClientRect();
  if (!box.width) return;
  let right = -Infinity;
  for (const i of $$('i', els.moments)) {
    const sp = $('span', i);
    sp.hidden = false; sp.style.left = ''; sp.style.transform = '';
    const x = i.getBoundingClientRect().left + 1 - box.left, w = sp.getBoundingClientRect().width;
    let l = Math.max(0, Math.min(box.width - w, x - w / 2));
    if (l < right + 6) l = right + 6;
    if (l + w > box.width || l > x + 2 || l + w < x - 2) { sp.hidden = true; continue; }
    sp.style.left = (l - x) + 'px'; sp.style.transform = 'none';
    right = l + w;
  }
}
// "Contact +0.07s": where a time sits relative to the nearest earlier key moment
function momentOf(t, id) {
  const ms = moments(id);
  if (t == null || !ms.length) return '';
  const before = ms.filter((m) => m.t <= t + 0.005).sort((a, b) => b.t - a.t)[0];
  if (!before) return `${(ms[0].t - t).toFixed(2)}s before ${ms[0].label}`;
  const d = t - before.t;
  return Math.abs(d) < 0.005 ? String(before.label) : `${before.label} +${d.toFixed(2)}s`;
}
const mediaTime = (st) => {
  const m = $('.rk-screen video,.rk-screen audio', st);
  if (m) return r2(m.currentTime);
  const l = live.find((x) => st.contains(x.el));
  if (!l) return cfg.loop ? r2(loopTime()) : null;
  const t = typeof l.inst.time === 'function' ? Number(l.inst.time()) : loopTime();
  return Number.isFinite(t) ? r2(t) : null;
};

/* ---------- pointer: move, marks ---------- */
function toStage(st, e) {
  const r = st.getBoundingClientRect(), s = +st.dataset.scale || 1;
  const x = (e.clientX - r.left) / s;
  return { x: mirrored() ? W - x : x, y: (e.clientY - r.top) / s };
}
/* Mirrored (Keyframe Pro's flip; Kitsu and SyncSketch users ask for it): only the picture turns around. Marks are kept
   where they are on the picture as it is, and drawn on the other side while it is mirrored, with their words readable. */
const mirrored = () => S.check === 'mirror';
function flipMark(m) {
  const f = { ...m };
  if (m.pts) f.pts = m.pts.map((p) => [W - p[0], p[1]]);
  if (m.x1 != null) { f.x1 = W - m.x1; f.x2 = W - m.x2; }
  if (m.x != null) f.x = W - m.x - (m.w || 0);
  return f;
}
const shown = (m) => (mirrored() ? flipMark(m) : m);
function partsIn(sc) {
  const base = sc.getBoundingClientRect(), st = sc.closest('.rk-stage'), s = +(st?.dataset.scale) || 1;
  return $$('[data-part]', sc).map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.dataset.part, label: el.dataset.label || '', el, x: (mirrored() ? base.right - r.right : r.left - base.left) / s, y: (r.top - base.top) / s, w: r.width / s, h: r.height / s };
  });
}
function partAt(parts, x, y) {
  let best = null;
  for (const p of parts) if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h && (!best || p.w * p.h < best.w * best.h)) best = p;
  return best;
}

const guestSay = (o) => `This is ${o.guest}’s version, shown while you follow. Draw on an option of your own, or press Make my version from it in Tweak.`;
const GHOST_SAY = 'This is an earlier round, shown to compare. Marks go on this round\'s options: Back to this round in History';
function bindStage(st, o) {
  const svg = $('.rk-marks', st);
  let drag = null;
  st._cancel = () => { if (measDrag) measCancel(); if (drag) { if (drag.kind === 'move' && drag.moved) { drag.L.dx = drag.dx; drag.L.dy = drag.dy; styleLayout(drag.el, drag.L); } if (drag.how) adjustCancel(drag); if (drag.cut) changed(); drag = null; st._rub = null; drawMarks(st); } };
  svg.addEventListener('dblclick', (e) => {
    if (S.tool !== 'select' || o.guest) return;
    const m = markHit(o.id, toStage(st, e), st);
    if (m) popOpen(m, e.clientX, e.clientY);
  });
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || S.tool === 'look' || G.pinch || G.pts.size > 1) return;
    if (e.pointerType === 'pen' && !G.pen) { G.pen = true; if (coarse()) toast('Your pen draws. Fingers and the palm of your hand only move the picture', 3500); }
    if (G.pen && e.pointerType === 'touch') return; // a hand resting on the screen while the pen draws
    if (st._w) { e.preventDefault(); return setWidth(st._w); } // drawing starts on the width itself
    if (measuring()) { e.preventDefault(); popClose(); measDown(st, toStage(st, e), e); return svg.setPointerCapture(e.pointerId); }
    if (o.guest || o.ghost) { toast(o.ghost ? GHOST_SAY : guestSay(o), 5000); return; }
    e.preventDefault();
    popClose();
    if (o.id !== S.cur) { S.cur = o.id; renderTop(); renderPanel(); $$('.rk-frame', els.stages).forEach((f) => f.classList.toggle('rk-on', f.dataset.opt === o.id)); }
    const p = toStage(st, e), sc = $('.rk-screen', st);
    if (S.tool === 'move') {
      const all = partsIn(sc);
      let hit = partAt(all, p.x, p.y);
      if (hit && S.sel?.opt === o.id && S.sel.part === hit.name && !e.shiftKey) {
        const up = hit.el.parentElement?.closest('[data-part]');
        if (up && sc.contains(up)) hit = all.find((x) => x.el === up) || hit;
      }
      S.sel = hit ? { opt: o.id, part: hit.name } : null;
      renderPanel(); drawMarks(st);
      if (!hit) return;
      const L = (o.layout[hit.name] ||= {});
      drag = { kind: 'move', p0: p, dx: L.dx || 0, dy: L.dy || 0, el: hit.el, L, moved: false };
    } else if (S.tool === 'select') {
      drag = adjustStart(st, o, p, e);
      renderPanel(); drawMarks(st);
    } else if (S.tool === 'erase') {
      const m = nearestMark(o.id, p, 24 / (+st.dataset.scale || 1), st);
      if (!m || m.kind === 'pen') drag = { kind: 'rub', p0: p, p1: p, m, moved: false }; // a pen line: a click takes it off, dragging rubs out part of it
      else { pushUndo(); S.marks = S.marks.filter((x) => x !== m); drawMarks(st); renderPanel(); changed(); return; }
    } else if (S.tool === 'pin' || S.tool === 'text') {
      drag = { kind: S.tool, p0: p, p1: p };
    } else {
      drag = { kind: S.tool, p0: p, pts: [[Math.round(p.x), Math.round(p.y)]], p1: p };
    }
    if (drag && drag.kind !== 'move' && modelEls(st).length) { modelHold(true); addEventListener('pointerup', () => modelHold(false), { once: true }); addEventListener('pointercancel', () => modelHold(false), { once: true }); } // models stand still while you draw on them
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (G.pinch) return;
    if (measuring()) return measMove(st, toStage(st, e), e);
    if (!drag) {
      if (S.tool === 'move' && e.pointerType === 'mouse') hoverPart(st, toStage(st, e));
      return;
    }
    const p = toStage(st, e);
    if (drag.how) { adjustMove(st, drag, p, e.shiftKey); return; }
    if (drag.kind === 'rub') return rubMove(st, o, drag, p);
    if (drag.kind === 'move') {
      if (!drag.moved) { pushUndo(); drag.moved = true; }
      let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      drag.L.dx = Math.round(drag.dx + dx); drag.L.dy = Math.round(drag.dy + dy);
      styleLayout(drag.el, drag.L);
      drawMarks(st);
    } else if (drag.kind !== 'pin' && drag.kind !== 'text') {
      drag.p1 = e.shiftKey ? keepStraight(drag, p) : p;
      if (drag.kind === 'pen' && e.shiftKey) { // Shift: a straight line from where the pen was
        drag.from ??= drag.pts.length;
        drag.pts = [...drag.pts.slice(0, drag.from), [Math.round(p.x), Math.round(p.y)]];
      } else if (drag.kind === 'pen') {
        drag.from = null;
        const l = drag.pts[drag.pts.length - 1];
        if (Math.hypot(p.x - l[0], p.y - l[1]) > 4 / (+st.dataset.scale || 1)) drag.pts.push([Math.round(p.x), Math.round(p.y)]);
      }
      drawMarks(st, drag);
    }
  });
  const end = (e) => {
    if (measDrag && !G.pinch) return measUp(st, toStage(st, e));
    if (!drag || G.pinch) return;
    const d = drag; drag = null;
    if (d.how) return adjustEnd(st, o, d);
    if (d.kind === 'rub') {
      st._rub = null;
      if (d.moved) { if (d.cut) { changed(); renderPanel(); } }
      else if (d.m) { pushUndo(); S.marks = S.marks.filter((x) => x !== d.m); changed(); renderPanel(); }
      return drawMarks(st);
    }
    if (d.kind === 'move') {
      if (d.moved) { cleanLayout(o); changed(); renderPanel(); }
      drawMarks(st);
      return;
    }
    place(d, e);
  };
  const place = st._place = (d, e) => { // the pointer was let go, or Enter pressed: what was drawn becomes a mark
    if (d.kind === 'pin') return addMark(o, st, { kind: 'pin', x: d.p0.x, y: d.p0.y }, e);
    if (d.kind === 'text') return addMark(o, st, { kind: 'text', x: d.p0.x, y: d.p0.y }, e);
    const a = d.p0, b = d.p1, dist = Math.hypot(b.x - a.x, b.y - a.y);
    let m;
    if (d.kind === 'pen') { if (d.pts.length < 2) return drawMarks(st); m = { kind: 'pen', pts: simplify(d.pts, 2) }; }
    else if (d.kind === 'arrow') { if (dist < 12) return drawMarks(st); m = { kind: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y }; }
    else {
      const sz = 60;
      m = dist < 10
        ? { kind: d.kind, x: a.x - sz, y: a.y - sz, w: sz * 2, h: sz * 2 }
        : { kind: d.kind, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    }
    addMark(o, st, m, e);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { st._cancel(); });
  svg.addEventListener('pointerleave', () => { if (measuring() && !measDrag) measCancel(); });
}

/* The picture with the keyboard. Tab goes to it. With Note or a drawing tool the arrow keys move a crosshair (Shift: further)
   and Enter puts the mark there; a shape takes Enter twice, where it starts and where it ends. With Adjust, Enter goes from
   mark to mark and the arrows move it; with Move, from part to part. With Look, + and - zoom and the arrows move around. */
let aim = null, aimT = 0; // { opt, x, y, d }: d is a shape that is started
const AIMS = () => S.tool === 'pin' || S.tool === 'erase' || DRAWS.includes(S.tool);
const stageOf = (id) => $(`.rk-frame[data-opt="${cssEsc(id)}"] .rk-stage:not(.rk-under)`, els.stages);
function pictureKey(t, e) {
  const vp = t.matches('.rk-vp') ? t : null, arrow = e.key.startsWith('Arrow'), busy = S.duel || S.accept || S.retest || cfg.set;
  if (!vp && !(AIMS() && arrow && !busy && (t === document.body || t.closest('.rk-tools,.rk-vbar,.rk-top')))) return false;
  const id = vp ? vp.parentElement.dataset.opt : S.cur, o = opt(id), st = stageOf(id), go = e.key === 'Enter' || (e.key === ' ' && byKey);
  if (!o || !st) return false;
  if (go && e.repeat) return true;
  const to = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], s = +st.dataset.scale || 1;
  if (AIMS()) {
    if (aim?.opt !== id) aim = { opt: id, x: W / 2, y: H / 2 };
    if (to) {
      const n = (e.shiftKey ? 48 : 8) / s;
      aim.x = clamp(aim.x + to[0] * n * (mirrored() ? -1 : 1), 0, W); aim.y = clamp(aim.y + to[1] * n, 0, H);
      if (aim.d) { aim.d.p1 = { x: aim.x, y: aim.y }; aim.d.pts.push([Math.round(aim.x), Math.round(aim.y)]); }
      if (!vp) $('.rk-vp', st.closest('.rk-frame'))?.focus({ preventScroll: true });
      const box = st.closest('.rk-vp'), r = box.getBoundingClientRect(), p = fromStage(st, aim); // zoomed in: the picture follows
      const dx = Math.max(0, r.left + 20 - p.x) - Math.max(0, p.x - r.right + 20), dy = Math.max(0, r.top + 20 - p.y) - Math.max(0, p.y - r.bottom + 20);
      if ((dx || dy) && (S.z.k > 1.001 || longPicture())) { S.z.x += dx; S.z.y += dy; clampPan(box); fitAll(); }
      drawMarks(st);
      clearTimeout(aimT); aimT = setTimeout(() => say(aimAt(st)), 350);
      return true;
    }
    if (e.key === 'Escape' && aim.d) { aim.d = null; drawMarks(st); say('Taken back'); return true; }
    if (!go) return false;
    if (o.guest) { toast(`This is ${o.guest}’s version, shown while you follow. Draw on an option of your own.`, 5000); return true; }
    if (id !== S.cur) selectOpt(id);
    const p = { x: aim.x, y: aim.y };
    if (S.tool === 'erase') {
      const m = nearestMark(id, p, 24 / s, st);
      if (!m) { toast('No mark of yours here'); return true; }
      pushUndo(); S.marks = S.marks.filter((x) => x !== m); drawMarks(st); renderPanel(); changed(); say('Mark taken off');
      return true;
    }
    if (S.tool === 'pin' || S.tool === 'text') st._place({ kind: S.tool, p0: p }, fromStage(st, aim));
    else if (!aim.d) { aim.d = { kind: S.tool, p0: p, p1: p, pts: [[Math.round(p.x), Math.round(p.y)]] }; toast('It starts here. Go on with the arrow keys, Enter ends it, Escape takes it back', 4000); }
    else { const d = aim.d; aim.d = null; st._place(d, fromStage(st, aim)); }
    return true;
  }
  if (S.tool === 'select' && go) {
    const l = S.marks.filter((m) => m.opt === id && m.kind !== 'span' && (!m.screen || m.screen === S.screen) && markShown(m));
    if (!l.length) return true;
    if (id !== S.cur) selectOpt(id);
    const m = l[(l.findIndex((x) => x.id === S.msel?.[0]) + 1) % l.length];
    S.msel = [m.id]; redrawAll(); say(`${markWords(m)}. The arrow keys move it, Delete takes it off${l.length > 1 ? ', Enter goes to the next' : ''}`);
    return true;
  }
  if (S.tool === 'move' && go) {
    const l = partsIn($('.rk-screen', st)), p = l[(l.findIndex((x) => S.sel?.opt === id && x.name === S.sel.part) + 1) % l.length];
    if (!p) return true;
    if (id !== S.cur) selectOpt(id);
    S.sel = { opt: id, part: p.name }; renderPanel(); redrawAll(); say(`${p.label || p.name}. The arrow keys move it, Enter goes to the next part`);
    return true;
  }
  if (S.tool !== 'look') return false;
  if (go && S.view === 'grid') { if (id === S.cur) { S.view = 'single'; renderTop(); renderStages(); changed(); } else selectOpt(id); return true; }
  if (zoomable() && !S.duel && /^[+=-]$/.test(e.key)) {
    const m = { x: vp.clientWidth / 2, y: vp.clientHeight / 2 };
    zoomAround(vp, clamp(S.z.k * (e.key === '-' ? 1 / 1.25 : 1.25), 1, 8), m, m, { k0: S.z.k, x0: S.z.x, y0: S.z.y });
    say(`${Math.round(S.z.k * 100)}%`);
    return true;
  }
  if (to && zoomable() && !busy && (S.z.k > 1.001 || longPicture()) || (to?.[1] && cfg.set && zoomable() && longPicture())) {
    S.z.x -= to[0] * 60; S.z.y -= to[1] * 60; clampPan(vp); fitAll();
    return true;
  }
  return false;
}
function fromStage(st, p) { const r = st.getBoundingClientRect(), s = +st.dataset.scale || 1; return { x: r.left + (mirrored() ? W - p.x : p.x) * s, y: r.top + p.y * s, get clientX() { return this.x; }, get clientY() { return this.y; } }; }
function aimAt(st) {
  const hit = partAt(partsIn($('.rk-screen', st)), aim.x, aim.y);
  return `${hit ? (hit.label || humanize(hit.name)) + ', ' : ''}${Math.round((aim.x / W) * 100)}% across, ${Math.round((aim.y / H) * 100)}% down`;
}
function aimSvg(optId, k) {
  if (aim?.opt !== optId || !AIMS() || !document.activeElement?.matches?.('.rk-vp')) return '';
  const x = mirrored() ? W - aim.x : aim.x, y = aim.y, d = `M${x} 0V${y - 9 * k}M${x} ${y + 9 * k}V${H}M0 ${y}H${x - 9 * k}M${x + 9 * k} ${y}H${W}`, ring = `cx="${x}" cy="${y}" r="${9 * k}" fill="none"`;
  return `<g class="rk-aim"><path d="${d}" stroke="#000" stroke-width="${3 * k}" opacity=".55"/><path d="${d}" stroke="#fff" stroke-width="${1.2 * k}"/><circle ${ring} stroke="#000" stroke-width="${5 * k}"/><circle ${ring} stroke="#fff" stroke-width="${2.4 * k}"/></g>`;
}
// A mark in words, for who can't see it: "Note 2, Problem, circle on Health bar: Too big"
const meaning = (c) => MARK_COLORS.find((m) => m.c === c)?.name || '';
const markWords = (m) => `Note ${m.private ? '(private)' : markNo(m)}, ${[meaning(m.color), m.kind === 'span' ? spanText(m.span) : m.kind].filter(Boolean).join(', ')}${m.part ? ` on ${humanize(m.part)}` : ''}${m.t != null && m.kind !== 'span' && loopLen() ? ` at ${m.t} s` : ''}${m.label ? `: ${m.label}` : ''}`;
function pictureNames() { // the picture says what it is, what is on it, and what the keys do with the tool in hand
  const does = AIMS() ? `. Arrow keys move the crosshair, Enter ${S.tool === 'erase' ? 'takes off the mark there' : S.tool === 'pin' || S.tool === 'text' ? 'puts the note there' : 'starts and ends the shape'}` : S.tool === 'select' ? '. Enter picks a mark, the arrow keys move it' : S.tool === 'move' ? '. Enter picks a part, the arrow keys move it' : '';
  for (const vp of $$('.rk-vp', els.stages)) {
    const id = vp.parentElement.dataset.opt, o = opt(id) || ghostOf(id);
    vp.setAttribute('role', does ? 'application' : 'group'); // with a tool in hand a screen reader leaves the arrow keys to the page
    vp.setAttribute('aria-label', `Picture of ${cfg.set ? `${setItem(S.screen).label}, ` : ''}${o?.label || id}${does}`);
  }
}

/* Adjust your marks (SyncSketch users' "Select Tool for Sketches"): with the select tool, click a mark or drag a box around
   several, then drag them to move, a corner to resize (Shift keeps the shape), the round handle to turn (Shift steps by
   15 degrees), or an arrow's ends. A color on the left recolors them, the arrow keys nudge, Delete takes them off. The
   mark stays the same note: its words, replies and labels go with it. */
const penRuns = (m) => { const c = [0, ...(m.cuts || []), m.pts.length]; return c.slice(1).map((b, i) => m.pts.slice(c[i], b)).filter((r) => r.length); };
const penPath = (m) => penRuns(m).map((r) => 'M' + r.map((p) => p.join(' ')).join('L')).join('');
const selected = (optId) => (S.msel || []).map((id) => S.marks.find((m) => m.id === id)).filter((m) => m && m.opt === optId && m.kind !== 'span' && onShow(m) && markShown(m));
const followed = (m, st) => ((m.model || m.web) && $(`.rk-m3 [data-id="${cssEsc(m.id)}"], .rk-onweb [data-id="${cssEsc(m.id)}"]`, st)?.closest('.rk-m3, .rk-onweb')?._d) || [0, 0]; // how far a mark on a model has moved with it
function markBox(m, k) { // [left, top, right, bottom] of what is drawn, in stage pixels
  if (m.kind === 'pin') { const r = 13 * k, up = m.y > r * 2.8; return [m.x - r * 0.7, up ? m.y - r * 2.6 : m.y, m.x + r * 0.7, up ? m.y : m.y + r * 2.6]; }
  if (m.kind === 'text') { const z = 22 * k * (m.size || 1); return [m.x, m.y - z, m.x + inkW(m.label || '…', z), m.y + z * 0.25]; }
  const ps = m.kind === 'pen' ? m.pts : m.x1 != null ? [[m.x1, m.y1], [m.x2, m.y2]] : [[m.x, m.y], [m.x + m.w, m.y + m.h]], xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const boxOf = (list, st, k) => list.map((m) => { const b = markBox(m, k), [dx, dy] = followed(m, st); return [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]; }).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
function markHit(optId, p, st) { // the mark under the pointer: its line, or else the smallest one around it
  const k = 1 / (+st.dataset.scale || 1), near = nearestMark(optId, p, (coarse() ? 22 : 12) * k, st);
  if (near) return near;
  let best = null, size = Infinity;
  for (const m of S.marks) {
    if (m.opt !== optId || m.kind === 'span' || !onShow(m) || !markShown(m)) continue;
    const b = boxOf([m], st, k), a = (b[2] - b[0]) * (b[3] - b[1]);
    if (p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3] && a < size) { best = m; size = a; }
  }
  return best;
}
function handles(list, st, k) { // where the handles are: { how: [x, y] }, and the box around the selection
  const b = boxOf(list, st, k), pad = 8 * k, [l, t, r, bt] = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  if (list.length === 1 && list[0].x1 != null) { const m = list[0], [dx, dy] = followed(m, st); return { box: [l, t, r, bt], at: { p1: [m.x1 + dx, m.y1 + dy], p2: [m.x2 + dx, m.y2 + dy] } }; }
  if (list.every((m) => m.kind === 'pin') && list.length < 2) return { box: [l, t, r, bt], at: {} };
  const at = { nw: [l, t], ne: [r, t], se: [r, bt], sw: [l, bt] };
  if (list.length > 1 || list[0].kind === 'pen') at.turn = [(l + r) / 2, t > 34 * k ? t - 26 * k : bt + 26 * k];
  return { box: [l, t, r, bt], at };
}
function selectionSvg(optId, st, k) {
  if (S.tool !== 'select') return '';
  let out = '';
  const list = selected(optId);
  if (list.length) {
    const { box: [l, t, r, b], at } = handles(list, st, k);
    out += `<rect class="rk-selbox" x="${l}" y="${t}" width="${r - l}" height="${b - t}" stroke-width="${1.5 * k}" stroke-dasharray="${5 * k} ${4 * k}"/>`;
    if (at.turn) out += `<path class="rk-selbox" d="M${at.turn[0]} ${at.turn[1] < t ? t : b}V${at.turn[1]}" stroke-width="${1.5 * k}"/>`;
    for (const [how, [x, y]] of Object.entries(at)) out += how === 'nw' || how === 'ne' || how === 'se' || how === 'sw' ? `<rect class="rk-selh" data-how="${how}" x="${x - 6 * k}" y="${y - 6 * k}" width="${12 * k}" height="${12 * k}" rx="${2 * k}" stroke-width="${1.5 * k}"/>` : `<circle class="rk-selh" data-how="${how}" cx="${x}" cy="${y}" r="${7 * k}" stroke-width="${1.5 * k}"/>`;
  }
  const q = st._lasso;
  if (q) out += `<rect class="rk-selbox" x="${q[0]}" y="${q[1]}" width="${q[2] - q[0]}" height="${q[3] - q[1]}" stroke-width="${1.5 * k}"/>`;
  return out;
}
const GEO = ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2', 'size'];
const adjustItems = (list, st) => list.map((m) => { // each mark as it was, its shape where it shows now
  const [dx, dy] = followed(m, st), g = Object.fromEntries(GEO.filter((q) => m[q] != null).map((q) => [q, m[q]]));
  for (const q of ['x', 'x1', 'x2']) if (g[q] != null) g[q] += dx;
  for (const q of ['y', 'y1', 'y2']) if (g[q] != null) g[q] += dy;
  if (m.pts) g.pts = m.pts.map((p) => [p[0] + dx, p[1] + dy]);
  return { m, was: { ...m }, g };
});
function adjustStart(st, o, p, e) {
  const k = 1 / (+st.dataset.scale || 1), list = selected(o.id);
  if (list.length) {
    const h = handles(list, st, k), tol = (coarse() ? 24 : 12) * k;
    const near = Object.entries(h.at).map(([how, q]) => [how, Math.hypot(q[0] - p.x, q[1] - p.y)]).filter((x) => x[1] <= tol).sort((a, b) => a[1] - b[1])[0];
    if (near) return { how: near[0], p0: p, box: h.box, items: adjustItems(list, st) };
  }
  const m = markHit(o.id, p, st);
  if (!m) {
    const b = list.length ? handles(list, st, k).box : null;
    if (b && list.length > 1 && !e.shiftKey && p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3]) return { how: 'move', p0: p, items: adjustItems(list, st) };
    if (!e.shiftKey) S.msel = [];
    return { how: 'lasso', p0: p, keep: [...S.msel || []], items: [] };
  }
  const on = list.includes(m);
  if (e.shiftKey) S.msel = on ? S.msel.filter((id) => id !== m.id) : [...list.map((x) => x.id), m.id];
  else if (!on) S.msel = [m.id];
  return { how: 'move', p0: p, items: adjustItems(selected(o.id), st) };
}
function adjustTo(it, f, by = 1) { // put a mark's shape through f(x, y)
  const { m, g } = it, rd = (q) => q.map(Math.round);
  if (g.pts) m.pts = g.pts.map((q) => rd(f(q[0], q[1])));
  else if (g.x1 != null) { [m.x1, m.y1] = rd(f(g.x1, g.y1)); [m.x2, m.y2] = rd(f(g.x2, g.y2)); }
  else if (g.w != null) {
    if (by === 'turn') { const c = f(g.x + g.w / 2, g.y + g.h / 2); [m.x, m.y] = rd([c[0] - g.w / 2, c[1] - g.h / 2]); }
    else { const a = f(g.x, g.y), z = f(g.x + g.w, g.y + g.h); [m.x, m.y] = rd([Math.min(a[0], z[0]), Math.min(a[1], z[1])]); [m.w, m.h] = rd([Math.max(8, Math.abs(z[0] - a[0])), Math.max(8, Math.abs(z[1] - a[1]))]); }
  } else {
    [m.x, m.y] = rd(f(g.x, g.y));
    if (m.kind === 'text' && by > 0 && by !== 1) m.size = r2(clamp((g.size || 1) * by, 0.5, 6));
  }
}
function adjustMove(st, d, p, shift) {
  const k = 1 / (+st.dataset.scale || 1);
  let dx = p.x - d.p0.x, dy = p.y - d.p0.y;
  if (!d.moved && Math.hypot(dx, dy) < 3 * k) return;
  if (d.how === 'lasso') {
    d.moved = true;
    const q = st._lasso = [Math.min(p.x, d.p0.x), Math.min(p.y, d.p0.y), Math.max(p.x, d.p0.x), Math.max(p.y, d.p0.y)], optId = $('.rk-screen', st).dataset.option;
    const inside = S.marks.filter((m) => { if (m.opt !== optId || m.kind === 'span' || !onShow(m) || !markShown(m)) return false; const b = boxOf([m], st, k); return b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]; });
    S.msel = [...new Set([...d.keep, ...inside.map((m) => m.id)])];
    return drawMarks(st);
  }
  if (!d.items.length) return;
  if (!d.moved) { d.moved = true; pushUndo(); for (const { m } of d.items) { delete m.model; delete m.spot; delete m.web; } }
  let f, by = 1;
  if (d.how === 'move') { if (shift) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0); f = (x, y) => [x + dx, y + dy]; }
  else if (d.how === 'p1' || d.how === 'p2') {
    const { m, g } = d.items[0], fixed = d.how === 'p1' ? { x: g.x2, y: g.y2 } : { x: g.x1, y: g.y1 }, q = shift ? keepStraight({ kind: 'arrow', p0: fixed }, p) : p;
    adjustTo(d.items[0], (x, y) => [x, y]); m['x' + d.how[1]] = Math.round(q.x); m['y' + d.how[1]] = Math.round(q.y);
    return drawMarks(st);
  } else if (d.how === 'turn') {
    const [l, t, r, b] = d.box, cx = (l + r) / 2, cy = (t + b) / 2;
    let a = Math.atan2(p.y - cy, p.x - cx) - Math.atan2(d.p0.y - cy, d.p0.x - cx);
    if (shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    const c = Math.cos(a), s = Math.sin(a);
    f = (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; by = 'turn';
  } else {
    const [l, t, r, b] = d.box, hx = d.how[1] === 'w' ? l : r, hy = d.how[0] === 'n' ? t : b, ax = l + r - hx, ay = t + b - hy;
    let sx = (hx + dx - ax) / (hx - ax), sy = (hy + dy - ay) / (hy - ay);
    const least = (v) => Math.sign(v || 1) * Math.max(0.05, Math.abs(v));
    sx = least(sx); sy = least(sy);
    if (shift || d.items.every((x) => x.m.kind === 'text')) { const q = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx) * q; sy = Math.sign(sy) * q; }
    f = (x, y) => [ax + (x - ax) * sx, ay + (y - ay) * sy]; by = Math.sqrt(Math.abs(sx * sy));
  }
  for (const it of d.items) adjustTo(it, f, by);
  drawMarks(st);
}
function adjustEnd(st, o, d) {
  st._lasso = null;
  if (d.moved && d.how !== 'lasso') { settleMarks(st, d.items.map((x) => x.m)); changed(); }
  renderPanel(); drawMarks(st);
}
function adjustCancel(d) { // a second finger landed, or the pointer was taken away: back to where they were
  for (const st of $$('.rk-stage', els.stages)) st._lasso = null;
  if (!d.moved || !d.items.length) return;
  for (const { m, was } of d.items) { for (const q of Object.keys(m)) delete m[q]; Object.assign(m, was); }
  undoStack.pop();
}
function settleMarks(st, list) { // what is under a mark after it moved: the part, the spot on a model, the moment on a waveform
  const parts = partsIn($('.rk-screen', st));
  for (const m of list) {
    const x = m.x ?? m.x1 ?? m.pts?.[0]?.[0], y = m.y ?? m.y1 ?? m.pts?.[0]?.[1], hit = partAt(parts, m.w ? x + m.w / 2 : x, m.h ? y + m.h / 2 : y);
    if (hit) m.part = hit.name; else delete m.part;
    markOnModel(st, m); markOnSound(st, m); markOnWeb(st, m); measAgain(st, m);
  }
}
function nudgeMarks(dx, dy) {
  const st = $(`.rk-frame[data-opt="${cssEsc(S.cur)}"] .rk-stage:not(.rk-under)`, els.stages), list = selected(S.cur);
  if (!st || !list.length) return;
  if (tokEditing !== 'nudge') { pushUndo(); tokEditing = 'nudge'; }
  const items = adjustItems(list, st);
  for (const it of items) { delete it.m.model; delete it.m.spot; delete it.m.web; adjustTo(it, (x, y) => [x + dx, y + dy]); }
  settleMarks(st, list); redrawAll(); changed();
}
// Ctrl C and Ctrl V with the select tool: the marks as new notes of their own, at the same spot on the option in focus.
function copyMarks(quiet) {
  S.markClip = selected(S.cur).map((m) => ({ ...clone(m), from: m.opt }));
  if (!quiet) toast(`${S.markClip.length} mark${S.markClip.length > 1 ? 's' : ''} copied. Go to another option and press ${/Mac|iP/.test(navigator.platform || '') ? '⌘' : 'Ctrl'} V`, 3000);
}
function pasteMarks(aside) {
  const o = opt(S.cur), st = $(`.rk-frame[data-opt="${cssEsc(o.id)}"] .rk-stage:not(.rk-under)`, els.stages);
  if (!st || o.guest || o.ghost) return toast('Marks go on this round\'s options of your own');
  pushUndo();
  const off = aside || S.markClip.some((m) => m.from === o.id && (!m.screen || m.screen === S.screen)) ? Math.round(24 / (+st.dataset.scale || 1)) : 0;
  const made = S.markClip.map(({ from, ...m }, i) => {
    const n = { ...clone(m), id: 'm' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5), opt: o.id };
    for (const q of ['also', 'play', 'clipFile', 'voice']) delete n[q]; // what belongs to the first one
    if (off) for (const it of adjustItems([n], st)) adjustTo(it, (x, y) => [x + off, y + off]);
    delete n.model; delete n.spot; delete n.web;
    if (n.screen) n.screen = S.screen; // on the screen or picture they are looking at
    return n;
  });
  S.marks.push(...made); settleMarks(st, made);
  S.msel = made.map((m) => m.id);
  redrawAll(); renderPanel(); changed();
}
function dropSelected() {
  const gone = selected(S.cur);
  if (!gone.length) return;
  pushUndo(); S.marks = S.marks.filter((m) => !gone.includes(m)); S.msel = [];
  redrawAll(); renderPanel(); changed();
  toast(`${gone.length} mark${gone.length > 1 ? 's' : ''} taken off. Undo brings ${gone.length > 1 ? 'them' : 'it'} back`);
}
// Shift while drawing: an arrow snaps to 45 degrees, a box, circle or cross is as tall as it is wide.
function keepStraight(d, p) {
  const dx = p.x - d.p0.x, dy = p.y - d.p0.y;
  if (d.kind === 'arrow') { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), l = dx * Math.cos(a) + dy * Math.sin(a); return { x: d.p0.x + l * Math.cos(a), y: d.p0.y + l * Math.sin(a) }; }
  if (d.kind === 'pen') return p;
  const l = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: d.p0.x + (dx < 0 ? -l : l), y: d.p0.y + (dy < 0 ? -l : l) };
}
/* Rub out part of a pen line, as Kitsu's eraser does. The line stays one mark: `cuts` lists the points a new piece starts at. */
function rubPen(m, c, r) { // what is left of a line outside the circle at c, or null when it isn't touched
  const out = [];
  let hit = false;
  for (const run of penRuns(m)) {
    let cur = [];
    const end = () => { if (cur.length > 1) out.push(cur); cur = []; };
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i], dx = b[0] - a[0], dy = b[1] - a[1], fx = a[0] - c.x, fy = a[1] - c.y;
      const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), D = B * B - 4 * A * (fx * fx + fy * fy - r * r), q = Math.sqrt(Math.max(0, D));
      const t0 = A && D > 0 ? (-B - q) / (2 * A) : 2, t1 = A && D > 0 ? (-B + q) / (2 * A) : 2;
      if (t1 <= 0 || t0 >= 1) { if (!cur.length) cur.push(a); cur.push(b); continue; }
      hit = true;
      const at = (t) => [Math.round(a[0] + dx * t), Math.round(a[1] + dy * t)];
      if (t0 > 0) { if (!cur.length) cur.push(a); cur.push(at(t0)); }
      end();
      if (t1 < 1) cur = [at(t1), b];
    }
    end();
  }
  if (!hit) return null;
  const long = (x) => x.reduce((l, p, i) => (i ? l + Math.hypot(p[0] - x[i - 1][0], p[1] - x[i - 1][1]) : 0), 0);
  const pts = [], cuts = [];
  for (const x of out.filter((y) => long(y) > r * 0.4)) { if (pts.length) cuts.push(pts.length); pts.push(...x); } // crumbs go too
  return { pts, cuts };
}
function rubMove(st, o, d, p) {
  const k = 1 / (+st.dataset.scale || 1), r = (coarse() ? 16 : 10) * k;
  if (!d.moved && Math.hypot(p.x - d.p0.x, p.y - d.p0.y) < 4 * k) return;
  d.moved = true;
  const from = d.p1, n = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / (r * 0.8)));
  for (const m of S.marks.filter((x) => x.opt === o.id && x.kind === 'pen' && onShow(x) && markShown(x))) {
    const [dx, dy] = followed(m, st);
    for (let i = 0; i <= n; i++) {
      const left = rubPen(m, { x: from.x + ((p.x - from.x) * i) / n - dx, y: from.y + ((p.y - from.y) * i) / n - dy }, r);
      if (!left) continue;
      if (!d.cut) { pushUndo(); d.cut = true; }
      if (!left.pts.length) { S.marks = S.marks.filter((x) => x.id !== m.id); break; }
      m.pts = left.pts;
      if (left.cuts.length) m.cuts = left.cuts; else delete m.cuts;
    }
  }
  d.p1 = p; st._rub = [p.x, p.y, r];
  drawMarks(st);
}

/* Gestures on a viewport: pinch or ctrl+wheel to zoom, drag to pan when zoomed (look tool) or with two fingers,
   swipe to change option (touch, single view), double tap or double click to reset the zoom. Zoom is shared by
   every frame, so side by side and wipe stay aligned. */
const G = { pts: new Map(), pinch: null, one: null, lastTap: 0 };
function bindVp(vp) {
  vp.addEventListener('pointerdown', (e) => {
    if (e.target.closest?.('.rk-wipe, [data-control]')) return; // the wipe line and game controls handle their own input
    G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (G.pts.size === 2 && S.view === 'grid' && S.tool !== 'look') { // a drawing tool in hand: two fingers scroll the page of options
      for (const st of $$('.rk-stage', els.stages)) st._cancel?.();
      const [a, b] = [...G.pts.values()];
      G.pinch = { vp, scroll: (a.y + b.y) / 2 };
      return;
    }
    if (G.pts.size === 2 && zoomable()) {
      for (const st of $$('.rk-stage', els.stages)) st._cancel?.();
      G.one = null;
      const [a, b] = [...G.pts.values()], r = vp.getBoundingClientRect();
      G.pinch = { vp, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: S.z.k, x0: S.z.x, y0: S.z.y, m0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top } };
      return;
    }
    if (G.pts.size === 1 && (S.tool === 'look' || (G.pen && e.pointerType === 'touch')) && e.button === 0) {
      G.one = { vp, x: e.clientX, y: e.clientY, t: performance.now(), zx: S.z.x, zy: S.z.y, type: e.pointerType, moved: false };
    }
  }, true);
  vp.addEventListener('pointermove', (e) => {
    if (!G.pts.has(e.pointerId)) return;
    G.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (G.pinch && G.pts.size >= 2) {
      const [a, b] = [...G.pts.values()], P = G.pinch;
      if (P.scroll != null) { const y = (a.y + b.y) / 2; els.stages.scrollTop -= y - P.scroll; P.scroll = y; return; }
      const r = P.vp.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      zoomAround(P.vp, clamp(P.k0 * d / P.d0, 1, 8), P.m0, m, P);
      return;
    }
    const o = G.one;
    if (!o) return;
    const dx = e.clientX - o.x, dy = e.clientY - o.y;
    if (Math.hypot(dx, dy) > 6) o.moved = true;
    if (S.z.k > 1.001 || longPicture()) { S.z.x = o.zx + dx; S.z.y = o.zy + dy; clampPan(o.vp); fitAll(); }
  }, true);
  const up = (e) => {
    G.pts.delete(e.pointerId);
    if (G.pinch) { if (G.pts.size < 2) G.pinch = null; return; }
    const o = G.one; G.one = null;
    if (!o || e.type === 'pointercancel') return;
    const dx = e.clientX - o.x, dy = e.clientY - o.y, dt = performance.now() - o.t;
    if (S.z.k <= 1.001 && o.type !== 'mouse' && S.view === 'single' && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy) && dt < 800) {
      if (cfg.set) return stepItem(dx < 0 ? 1 : -1);
      const i = S.opts.findIndex((x) => x.id === S.cur), n = S.opts.length;
      return selectOpt(S.opts[(i + (dx < 0 ? 1 : -1) + n) % n].id);
    }
    if (!o.moved && o.type !== 'mouse') {
      const now = performance.now();
      if (now - G.lastTap < 320 && S.z.k > 1.001) { resetZoom(); G.lastTap = 0; return; }
      G.lastTap = now;
    }
  };
  vp.addEventListener('pointerup', up, true);
  vp.addEventListener('pointercancel', up, true);
  vp.addEventListener('lostpointercapture', (e) => G.pts.delete(e.pointerId), true);
  vp.addEventListener('wheel', (e) => {
    const web = !(e.ctrlKey || e.metaKey) && $('.rk-stage', vp) && webEls($('.rk-stage', vp)).find((w) => { const b = w.el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; });
    if (web) { e.preventDefault(); return web.by(e.deltaY * (e.deltaMode ? 16 : 1)); } // a tool is out, so the page under it doesn't get the wheel itself
    if (!zoomable()) return;
    const r = vp.getBoundingClientRect(), m = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomAround(vp, clamp(S.z.k * Math.exp(-e.deltaY * 0.01), 1, 8), m, m, { k0: S.z.k, x0: S.z.x, y0: S.z.y });
    } else if (S.z.k > 1.001 || longPicture()) {
      e.preventDefault();
      S.z.x -= e.deltaX; S.z.y -= e.deltaY; clampPan(vp); fitAll();
    }
  }, { passive: false });
  vp.addEventListener('dblclick', (e) => { if (S.tool === 'look' && S.z.k > 1.001) { e.preventDefault(); resetZoom(); } });
}
// Keep the stage point that was under m0 at zoom k0 under m at zoom k.
function zoomAround(vp, k, m0, m, P) {
  const s0 = +vp.dataset.fit || 1, w = vp.clientWidth, h = vp.clientHeight;
  const u = (m0.x - w / 2 - P.x0) / (s0 * P.k0), v = (m0.y - h / 2 - P.y0) / (s0 * P.k0);
  S.z.k = k; realOff();
  S.z.x = m.x - w / 2 - u * s0 * k;
  S.z.y = m.y - h / 2 - v * s0 * k;
  if (k <= 1.001 && !longPicture()) S.z = { k: 1, x: 0, y: 0 };
  clampPan(vp);
  fitAll();
}
function clampPan(vp) {
  const s = (+vp.dataset.fit || 1) * S.z.k, edge = cfg.widths ? 10 : 40, mx = Math.max(0, (W * s - vp.clientWidth) / 2) + edge, my = Math.max(0, (H * s - vp.clientHeight) / 2) + edge;
  S.z.x = clamp(S.z.x, -mx, mx); S.z.top = S.z.y >= my; S.z.y = clamp(S.z.y, -my, my);
}
const homeZoom = () => ({ k: 1, x: 0, y: longPicture() ? 1e9 : 0 }); // the whole picture, or the top of a long one
function resetZoom() { realOff(); S.z = homeZoom(); S.zAuto = false; fitAll(); }

function bindOverlay(vp) {
  const box = $('.rk-olay', vp);
  for (const ev of ['pointerdown', 'wheel']) box.addEventListener(ev, (e) => e.stopPropagation());
  box.addEventListener('input', (e) => { if (e.target.dataset.blend != null) { S.blend = clamp(+e.target.value / 100, 0, 1); fit(vp); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-diff]');
    if (!b) return;
    e.stopPropagation();
    S.diff = !S.diff; b.setAttribute('aria-pressed', S.diff); fit(vp);
  });
}

/* ---------- onion skin: a fading trail of the last frames of whatever is drawn in a canvas or a video ---------- */
// Works on mounts that draw into a <canvas> and on clips; DOM animations can't be copied, so they get no trail.
// The trail is drawn into a canvas over each picture, takes no clicks, and stops when the clock is paused.
const onion = { raf: 0, last: 0 };
const ONION_FRAMES = () => Math.max(2, Math.min(12, +cfg.onion?.frames || 6));
const ONION_EVERY = () => Math.max(0.02, Math.min(0.5, +cfg.onion?.every || 0.06)); // seconds of game time between frames
function onionSources(sc) { return $$('canvas, video', sc).filter((x) => !x.classList.contains('rk-onion') && x.dataset.control !== 'wave'); }
function setOnion(on) {
  S.onion = on;
  cancelAnimationFrame(onion.raf);
  for (const c of $$('.rk-onion', els.stages)) c.hidden = true;
  renderTools();
  if (!on) return;
  if (!$$('.rk-stage:not(.rk-under) .rk-screen', els.stages).some((sc) => onionSources(sc).length)) toast('Onion skin shows a trail for clips and canvas animations: none on this page');
  onion.last = performance.now();
  const tick = () => {
    onion.raf = requestAnimationFrame(tick);
    const now = performance.now();
    if (!S.playing || (now - onion.last) / 1000 * pace() < ONION_EVERY()) return;
    onion.last = now;
    for (const st of $$('.rk-stage:not(.rk-under)', els.stages)) onionFrame(st);
  };
  onion.raf = requestAnimationFrame(tick);
}
function onionFrame(st) {
  const sc = $('.rk-screen', st), srcs = sc ? onionSources(sc) : [];
  if (!srcs.length) return;
  let cv = $(':scope > .rk-onion', sc);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'rk-onion'; cv.width = W; cv.height = H; cv.setAttribute('aria-hidden', 'true');
    cv._frames = [];
    sc.append(cv);
  }
  cv.hidden = false;
  const g = cv.getContext?.('2d');
  if (!g) return;
  // one frame: every source copied where it sits on the stage
  const f = document.createElement('canvas'); f.width = W; f.height = H;
  const fg = f.getContext('2d'), r0 = sc.getBoundingClientRect(), k = r0.width / W || 1;
  for (const s of srcs) {
    if (s.tagName === 'VIDEO' && s.readyState < 2) continue;
    const r = s.getBoundingClientRect();
    try { fg.drawImage(s, (r.left - r0.left) / k, (r.top - r0.top) / k, r.width / k, r.height / k); } catch {}
  }
  cv._frames.push(f);
  while (cv._frames.length > ONION_FRAMES() + 1) cv._frames.shift();
  g.clearRect(0, 0, W, H);
  const old = cv._frames.slice(0, -1); // the newest is what's on screen now
  old.forEach((x, i) => { g.globalAlpha = 0.12 + (0.38 * (i + 1)) / old.length; g.drawImage(x, 0, 0); });
  g.globalAlpha = 1;
}

function bindWipe(vp) {
  const line = $('.rk-wipe', vp);
  const set = (clientX) => {
    const st = $(':scope > .rk-over', vp), r = vp.getBoundingClientRect(), s = +st.dataset.scale || 1, x0 = +st.dataset.ox || 0;
    S.wipe = clamp((clientX - r.left - x0) / (W * s), 0, 1);
    line.setAttribute('aria-valuenow', Math.round(S.wipe * 100));
    fit(vp);
  };
  line.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); line.setPointerCapture(e.pointerId); line._drag = true; });
  line.addEventListener('pointermove', (e) => { if (line._drag) set(e.clientX); });
  const stop = () => { line._drag = false; };
  line.addEventListener('pointerup', stop);
  line.addEventListener('pointercancel', stop);
  line.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); S.wipe = clamp(S.wipe + (e.key === 'ArrowLeft' ? -0.05 : 0.05), 0, 1); line.setAttribute('aria-valuenow', Math.round(S.wipe * 100)); fit(vp); }
  });
}

// Hold to see the option in focus without your changes: Shift + Space, or the button in Tweak.
function ownHold(id) { if (S.ownHold === id) return; S.ownHold = id; renderStages(); els.root.classList.toggle('rk-ownhold', !!id); }

// Hold a button (mouse or finger) to see the baseline in place of the option: the touch version of Space.
function bindHold() {
  const release = () => {
    if (S.flash && S.flashBy === 'hold') { S.flash = false; S.flashBy = null; renderStages(); }
    if (S.wasHold && S.wasBy === 'hold') { S.wasHold = null; S.wasBy = null; renderStages(); }
    if (S.ownHold) ownHold(null);
  };
  els.edbar.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-holdown]'); if (b) { e.preventDefault(); ownHold(S.cur); } });
  els.stages.addEventListener('pointerdown', (e) => {
    const w = e.target.closest('[data-holdwas]');
    if (w) { e.preventDefault(); S.wasHold = w.dataset.holdwas; S.wasBy = 'hold'; renderStages(); return; }
    const b = e.target.closest('[data-hold]');
    if (!b) return;
    e.preventDefault();
    S.flash = true; S.flashBy = 'hold';
    renderStages();
  });
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  for (const ev of ['focusin', 'focusout']) els.stages.addEventListener(ev, (e) => { if (e.target.matches('.rk-vp') && AIMS()) setTimeout(redrawAll, 0); });
  els.stages.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold],[data-holdwas]')) e.preventDefault(); });
  els.stages.addEventListener('pointerover', (e) => {
    const h = S.tool === 'look' && e.pointerType !== 'touch' && e.target.closest('.rk-screen [data-sfx-hover]');
    if (h && !h.contains(e.relatedTarget)) playSfx(h, h.dataset.sfxHover);
  });
}

function hoverPart(st, p) {
  const hit = partAt(partsIn($('.rk-screen', st)), p.x, p.y);
  const name = hit?.name || null;
  if (st._hover !== name) { st._hover = name; drawMarks(st); }
}

function addMark(o, st, m, e) {
  pushUndo();
  for (const k of ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2']) if (m[k] != null) m[k] = Math.round(m[k]);
  Object.assign(m, { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), opt: o.id, color: S.color, label: '', t: mediaTime(st) });
  if (S.check) m.check = S.check;
  if (S.screens.length > 1 || cfg.set) m.screen = S.screen;
  if (cfg.widths) m.width = S.width;
  if (S.sect && !S.timing && m.t != null && loopLen()) m.span = [S.sect.a, S.sect.b]; // drawn while a section loops: it covers that stretch
  const play = recFor(o.id);
  if (play) { m.play = play; clipKeep(m); }
  const ax = m.x ?? m.x1 ?? m.pts?.[0]?.[0], ay = m.y ?? m.y1 ?? m.pts?.[0]?.[1], sc = $('.rk-screen', st);
  const hit = sc && ax != null ? partAt(partsIn(sc), m.w ? ax + m.w / 2 : ax, m.h ? ay + m.h / 2 : ay) : null;
  if (hit) m.part = hit.name;
  markOnModel(st, m);
  markOnWeb(st, m);
  markOnSound(st, m);
  S.marks.push(m);
  drawMarks(st);
  renderPanel();
  changed();
  if (m.kind !== 'pen') popOpen(m, e.clientX, e.clientY);
}

/* A note on a stretch of time: no spot on the picture, just from a to b on the clock (the looped section, or the stretch
   between the key moments around now). It shows as a band on the play bar and a line at the top of the picture, bright
   while the clock is inside it. */
function addSpanNote() {
  const L = loopLen(), o = opt(S.cur);
  if (!L || !o || o.ghost) return;
  if (o.guest) return toast(guestSay(o), 5000);
  pushUndo();
  if (!S.sect) S.sect = sectAround(loopTime());
  const sc = S.sect;
  const m = { kind: 'span', id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), opt: o.id, color: S.color, label: '', t: sc.a, span: [sc.a, sc.b] };
  if (S.screens.length > 1) m.screen = S.screen;
  S.marks.push(m);
  if (!S.showMarks) { S.showMarks = true; renderTools(); }
  renderTop(); redrawAll(); renderPanel(); changed();
  const r = ($(`.rk-frame[data-opt="${cssEsc(o.id)}"] .rk-vp`, els.stages) || els.stages).getBoundingClientRect();
  popOpen(m, r.left + 24, r.top + 24);
  toast(`A note on ${spanText(m.span)}. Type what you notice over that stretch`, 2500);
}
const spanText = (sp) => `${(+sp[0]).toFixed(2)} to ${(+sp[1]).toFixed(2)} s`;
const spanShort = (sp) => `${r2(sp[0])}–${r2(sp[1])} s`;
const inSpan = (sp, t = loopTime()) => t >= sp[0] - 0.005 && t <= sp[1] + 0.005;
// the play bar's bands: one per stretch marked on the option in focus, numbered like its marks
function renderSpans() {
  const box = $('.rk-spans', els.media), L = loopLen();
  if (!box) return;
  const ms = L && S.showMarks ? S.marks.filter((m) => m.opt === S.cur && Array.isArray(m.span) && onShow(m)) : [];
  box.innerHTML = ms.map((m, i) => `<i style="left:${(clamp(m.span[0], 0, L) / L) * 100}%;width:${(Math.max(0, clamp(m.span[1], 0, L) - clamp(m.span[0], 0, L)) / L) * 100}%;--c:${esc(m.color)};--row:${i % 3}"></i>`).join('');
}
const spansOn = () => { let ids = ''; for (const l of [S.marks, ...others.map((r) => r.marks)]) for (const m of l) if (m.kind === 'span' && m.span && inSpan(m.span)) ids += m.id + ','; return ids; };
function spanTick() { // the clock moved: redraw only when a stretch note turned on or off since its picture was drawn
  const now = spansOn();
  if ($$('.rk-marks', els.stages).some((svg) => (svg._spans || '') !== now)) redrawAll();
}
function nearestMark(optId, p0, tol, st) {
  let best = null, bd = tol;
  for (const m of S.marks) {
    if (m.opt !== optId || m.kind === 'span' || (m.screen && m.screen !== S.screen) || !markShown(m)) continue; // only what can be seen can be hit
    const g = (m.model || m.web) && st && $(`.rk-m3 [data-id="${cssEsc(m.id)}"], .rk-onweb [data-id="${cssEsc(m.id)}"]`, st)?.closest('.rk-m3, .rk-onweb'), [dx, dy] = g?._d || [0, 0], p = { x: p0.x - dx, y: p0.y - dy };
    const d = g?.classList.contains('rk-away') ? Math.hypot(p.x - (mirrored() ? W - g.dataset.x : g.dataset.x), p.y - g.dataset.y) : markDist(m, p);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l, 0, 1);
  return Math.hypot(p.x - (a[0] + t * dx), p.y - (a[1] + t * dy));
}
function markDist(m, p) {
  if (m.kind === 'pin') return Math.hypot(p.x - m.x, p.y - m.y);
  if (m.kind === 'pen') { let d = 1e9; for (const r of penRuns(m)) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(p, r[i - 1], r[i])); return d; }
  if (m.x1 != null) return segDist(p, [m.x1, m.y1], [m.x2, m.y2]);
  const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
  if (m.kind === 'text') return Math.hypot(p.x - m.x, p.y - m.y) < 60 ? 0 : Math.hypot(p.x - m.x, p.y - m.y);
  if (m.kind === 'box') return Math.min(segDist(p, [m.x, m.y], [m.x + m.w, m.y]), segDist(p, [m.x + m.w, m.y], [m.x + m.w, m.y + m.h]), segDist(p, [m.x + m.w, m.y + m.h], [m.x, m.y + m.h]), segDist(p, [m.x, m.y + m.h], [m.x, m.y]));
  if (m.kind === 'circle') { const k = Math.hypot((p.x - cx) / (m.w / 2 || 1), (p.y - cy) / (m.h / 2 || 1)); return Math.abs(k - 1) * Math.min(m.w, m.h) / 2; }
  return Math.min(segDist(p, [m.x, m.y], [m.x + m.w, m.y + m.h]), segDist(p, [m.x + m.w, m.y], [m.x, m.y + m.h]));
}
function simplify(pts, tol) { // Ramer-Douglas-Peucker
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let idx = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const d = segDist({ x: pts[i][0], y: pts[i][1] }, pts[a], pts[b]); if (d > md) { md = d; idx = i; } }
    if (idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/* Private notes (Ziflow's private comments, Frame.io's internal ones, BetaHub's; and Figma users ask for "only me"): a mark
   of yours with private set stays on this page in this browser. It is left out of what you send, your file, the
   printed summary and the live review, and the others are numbered without it. */
const sentMarks = (optId) => S.marks.filter((x) => x.opt === optId && !x.private);
const markNo = (m) => (m.private ? 'P' : sentMarks(m.opt).indexOf(m) + 1);
function drawMarks(st, temp) {
  if (st._w && st._w !== S.width) return onWidth(st._w, () => drawMarks(st, temp));
  const svg = $('.rk-marks', st);
  if (!svg) return;
  svg._spans = spansOn();
  const optId = $('.rk-screen', st).dataset.option;
  const s = +st.dataset.scale || 1, k = 1 / s;
  let out = '';
  if (aim?.opt === optId && aim.d && !temp) { if (aim.d.kind === S.tool) temp = aim.d; else aim.d = null; }
  if (S.tool === 'move') {
    const sc = $('.rk-screen', st);
    for (const p of partsIn(sc)) {
      const sel = S.sel?.opt === optId && S.sel.part === p.name, hov = st._hover === p.name;
      out += `<rect class="rk-part${sel ? ' rk-sel' : ''}${hov ? ' rk-hov' : ''}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/>`;
      if (sel || hov) out += `<text class="rk-plabel" x="${Math.max(p.x, 4 * k)}" y="${p.y < 20 * k ? p.y + 16 * k : p.y - 6 * k}" font-size="${12 * k}">${esc(p.label || p.name)}</text>`;
    }
  }
  if (S.showMarks) {
    let row = 0;
    let sent = 0;
    for (const m of S.marks) {
      if (m.opt !== optId) continue;
      const no = m.private ? 'P' : ++sent; // as markNo counts them
      if (onShow(m) && markShown(m)) { const sv = m.kind === 'span' ? spanSvg(m, k, no, row++) : markSvg(shown(m), k, no); out += onModel(m, k, no, (noteResolved('', m) ? `<g class="rk-resolved">${sv}</g>` : sv) + noteRing('', shown(m), k)); }
    }
  }
  if (S.showMarks) for (const m of S.marks) if (alsoOn(m, optId) && onShow(m) && markShown(m)) out += copySvg(m, k, markNo(m), '');
  out += lastSvg(optId, k);
  out += checkRing(optId, st, k);
  out += othersSvg(optId, k);
  // the marks are drawn again only when they differ from what is there; the line being drawn, the selection's handles, the
  // keyboard's crosshair and the eraser's ring change with every move of the pointer and have a group of their own
  if (svg._drawn !== out) {
    svg.innerHTML = out;
    svg._drawn = unstackLabels(svg, k) === false ? null : out;
    svg._now = '';
  }
  let now = temp ? markSvg({ ...shown(tempMark(temp)), color: S.color }, k, 0) : '';
  now += selectionSvg(optId, st, k) + aimSvg(optId, k);
  if (st._rub) now += `<circle class="rk-selbox" cx="${mirrored() ? W - st._rub[0] : st._rub[0]}" cy="${st._rub[1]}" r="${st._rub[2]}" stroke-width="${1.5 * k}"/>`;
  if (svg._now !== now) {
    svg._now = now;
    let g = $(':scope > .rk-now', svg);
    if (!now) g?.remove(); else { if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'rk-now'); svg.append(g); } g.innerHTML = now + (measuring() ? `<g class="rk-mm">${measSvg(st, k)}</g>` : ''); }
  }
  const mine = S.showMarks ? S.marks.filter((m) => m.opt === optId && (!m.screen || m.screen === S.screen) && markShown(m)) : [];
  if (mine.length) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', mine.map(markWords).join('. ')); svg.removeAttribute('aria-hidden'); } else { svg.setAttribute('aria-hidden', 'true'); svg.removeAttribute('role'); svg.removeAttribute('aria-label'); }
  drawDiffs(st, optId, k);
  modelMarks(st);
  webMarks(st);
}
// Notes of marks close together would print over each other. A note that would sits on the other side of its own
// mark if that side is free, and otherwise steps down below the last, with a thin line back to its mark.
// Answers false when nothing could be measured (the picture isn't laid out yet), so it is tried again.
function unstackLabels(svg, k) {
  const box = (els) => {
    try {
      const b = els.map((t) => t.getBBox()).reduce((a, c) => ({ x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), r: Math.max(a.r, c.x + c.width), b: Math.max(a.b, c.y + c.height) }), { x: Infinity, y: Infinity, r: -Infinity, b: -Infinity });
      return Number.isFinite(b.x) && b.r > b.x ? b : null;
    } catch { return null; }
  };
  const marks = $$('g.rk-mark', svg).map((g) => ({ g, texts: $$('.rk-mlabel, .rk-mreply', g), shapes: $$('path, circle, ellipse, rect, line, polyline', g).filter((e) => !e.classList.contains('rk-mlead')) }));
  if (!marks.length || typeof marks[0].g.getBBox !== 'function') return;
  for (const m of marks) { $$('.rk-mlead', m.g).forEach((e) => e.remove()); m.texts.forEach((t) => t.removeAttribute('transform')); m.shape = box(m.shapes); }
  if (!marks.some((m) => m.shape)) return false;
  const pins = marks.filter((m) => m.shape && m.g.dataset.kind === 'pin').map((m) => ({ ...m.shape, own: m }));
  const placed = [...pins], pad = 3 * k;
  for (const m of marks) {
    if (!m.texts.length) continue;
    const b = box(m.texts);
    if (!b) continue;
    // the same note mirrored to the other side of its mark, when that stays on the picture
    const sides = [0];
    if (m.shape) {
      const wd = b.r - b.x, onLeft = b.x + b.r < m.shape.x + m.shape.r;
      const nx = onLeft ? m.shape.r + 6 * k : m.shape.x - 6 * k - wd;
      if (nx >= 0 && nx + wd <= W) sides.push(nx - b.x);
    }
    const hitAt = (dx, dy) => placed.find((p) => p.own !== m && b.x + dx - pad < p.r && b.r + dx + pad > p.x && b.y + dy - pad < p.b && b.b + dy + pad > p.y);
    let dx = 0, dy = 0;
    for (let tries = 0; tries < 16; tries++) {
      const free = sides.find((sx) => !hitAt(sx, dy));
      if (free !== undefined) { dx = free; break; }
      dy = hitAt(0, dy).b - b.y + pad;
    }
    if (dx || dy) for (const t of m.texts) t.setAttribute('transform', `translate(${dx} ${dy})`);
    if (dy) {
      if (m.shape) {
        const sx = (m.shape.x + m.shape.r) / 2, sy = (m.shape.y + m.shape.b) / 2, ty = b.y + dy + (b.b - b.y) / 2;
        const tx = Math.abs(b.x + dx - sx) < Math.abs(b.r + dx - sx) ? b.x + dx - 2 * k : b.r + dx + 2 * k;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('class', 'rk-mlead');
        Object.entries({ x1: sx, y1: sy, x2: tx, y2: ty, stroke: '#fffc', 'stroke-width': 1.2 * k, 'stroke-dasharray': `${3 * k} ${2 * k}` }).forEach(([a, v]) => line.setAttribute(a, v));
        m.g.insertBefore(line, m.g.firstChild);
      }
    }
    placed.push({ x: b.x + dx, y: b.y + dy, r: b.r + dx, b: b.b + dy, own: m });
  }
}
/* One note in several places (SyncSketch users' "Same comments on several frames" and "Copy notes from one video to
   another"): a note can also be on other options, at the same spot, and at other moments. It stays one note: its words,
   labels and replies change everywhere at once. m.also is { options: [id], times: [seconds] }. */
const alsoOn = (m, optId) => m.opt !== optId && !!m.also?.options?.includes(optId);
const copyName = (id, n) => (String(id).length <= 2 ? `${id}${n}` : `↗${n}`);
const copySvg = (m, k, n, cls) => (m.kind === 'span' ? '' : `<g class="rk-copy ${cls}"><title>${esc(`The same note as ${n} on ${opt(m.opt)?.label || m.opt}`)}</title>${markSvg({ ...shown({ ...m, model: undefined }), images: undefined, id: '' }, k, copyName(m.opt, n))}</g>`);
const cleanAlso = (x) => {
  const options = [...new Set((Array.isArray(x?.options) ? x.options : []).filter((v) => typeof v === 'string'))].slice(0, 20), times = [...new Set((Array.isArray(x?.times) ? x.times : []).filter((v) => Number.isFinite(v) && v >= 0).map(r2))].sort((a, b) => a - b).slice(0, 40);
  return options.length || times.length ? { ...(options.length ? { options } : {}), ...(times.length ? { times } : {}) } : undefined;
};
function alsoSent(m) { // what goes in the feedback: only options that are still on the page
  return cleanAlso({ options: (m.also?.options || []).filter((id) => id !== m.opt && opt(id) && !opt(id).guest), times: m.also?.times });
}
const alsoWords = (x, lab) => [x?.options?.length ? `also on ${x.options.map(lab).join(', ')}` : '', x?.times?.length ? `also at ${x.times.map((t) => `${t}s`).join(', ')}` : ''].filter(Boolean).join('; ');
function alsoButton(m) {
  const x = alsoSent(m), n = (x?.options?.length || 0) + (x?.times?.length || 0);
  if (S.opts.filter((o) => !o.guest).length < 2 && !loopLen()) return '';
  return `<button class="rk-chip" data-alsoopen="${esc(m.id)}" aria-expanded="${S.alsoOpen === m.id}" title="The same note on other options or at other moments. It stays one note: change it once and it changes everywhere">${ico('copy')}<span>${n ? `Also in ${n} place${n > 1 ? 's' : ''}` : 'Also…'}</span></button>`;
}
function alsoEditor(m) {
  const L = loopLen(), x = m.also || {}, now = r2(loopTime());
  return `<div class="rk-tagedit">${S.opts.length > 1 ? `<span class="rk-tagrow"><small>Also on</small>${S.opts.filter((o) => o.id !== m.opt && !o.guest).map((o) => `<button class="rk-chip" data-alsoopt="${esc(o.id)}" data-mark="${esc(m.id)}" aria-pressed="${!!x.options?.includes(o.id)}">${esc(o.label)}</button>`).join('')}</span>` : ''}
    ${L && !m.model ? `<span class="rk-tagrow"><small>Also at</small>${(x.times || []).map((t) => `<span class="rk-alsot"><button class="rk-link" data-seek="${t}" title="Go to this moment">${t}s</button><button class="rk-x" data-alsodrop="${t}" data-mark="${esc(m.id)}" aria-label="Take ${t} s off" title="Take ${t} s off">×</button></span>`).join('')}<button class="rk-chip" data-alsonow="${esc(m.id)}" title="${S.playing ? 'Pause or scrub to the moment first' : `Add the moment shown now, ${now} s`}">+ The moment shown</button></span>` : ''}</div>`;
}
function setAlso(id, f) {
  const m = S.marks.find((x) => x.id === id); if (!m) return;
  pushUndo();
  const x = { options: [...(m.also?.options || [])], times: [...(m.also?.times || [])] };
  f(x, m);
  m.also = cleanAlso(x); if (!m.also) delete m.also;
  changed(); renderPanel(); redrawAll();
}
function tempMark(d) {
  const a = d.p0, b = d.p1;
  if (d.kind === 'pen') return { kind: 'pen', pts: d.pts };
  if (d.kind === 'arrow') return { kind: 'arrow', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  return { kind: d.kind, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}
// How wide words come out in the page's own font: letters differ by font and system, and a guess per letter cut long notes off.
let inkAt = null;
function inkW(t, size) {
  inkAt ??= document.createElement('canvas').getContext?.('2d') || false;
  if (!inkAt?.measureText) return t.length * size * 0.56;
  inkAt.font = '600 100px system-ui,sans-serif';
  const w = inkAt.measureText(t)?.width;
  return ((typeof w === 'number' && w ? w : t.length * 56) * size) / 100;
}
function fitWords(t, size, room, least = 8) { // the most of it that fits, with … when some is left out
  if (inkW(t, size) <= room) return t;
  let lo = Math.min(least, t.length), hi = t.length - 1;
  while (lo < hi) { const n = (lo + hi + 1) >> 1; if (inkW(t.slice(0, n) + '…', size) <= room) lo = n; else hi = n - 1; }
  return (cutAt(t, lo) || t.slice(0, lo)).trimEnd() + '…';
}
// a note on a stretch of time: a line at the top of the picture, bright while the clock is inside its stretch
function spanSvg(m, k, n, row = 0) {
  const on = clockless() || inSpan(m.span), c = esc(m.color), x = 14 * k, y = 14 * k + row * 34 * k, h = 28 * k;
  const from = spanShort(m.span) + '  ', words = m.label ? from + m.label : from.trim(), txt = fitWords(words.length > 70 ? cutAt(words, 68) + '…' : words, 14, (W - 28 * k) / k - 48);
  const w = Math.min(W - 28 * k, (48 + inkW(txt, 14)) * k);
  // outside its stretch it folds to its number, so it keeps clear of the picture until the clock gets there
  if (!on) return `<g class="rk-spanmark" data-kind="span" data-id="${esc(m.id || '')}" opacity="0.7"><title>${esc(words)}</title><circle cx="${x + h / 2}" cy="${y + h / 2}" r="${11 * k}" fill="#000c" stroke="${c}" stroke-width="${2 * k}"/>${n ? `<text x="${x + h / 2}" y="${y + h / 2}" font-size="${11 * k}" dy=".36em" class="rk-num">${n}</text>` : ''}</g>`;
  return `<g class="rk-spanmark rk-on" data-kind="span" data-id="${esc(m.id || '')}" opacity="1"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#000d" stroke="${c}" stroke-width="${2 * k}"/>`
    + `<circle cx="${x + h / 2}" cy="${y + h / 2}" r="${10 * k}" fill="${c}"/>${n ? `<text x="${x + h / 2}" y="${y + h / 2}" font-size="${12 * k}" dy=".36em" class="rk-num">${n}</text>` : ''}`
    + `<text x="${x + h + 6 * k}" y="${y + h / 2 + 5 * k}" font-size="${14 * k}" class="rk-slabel" stroke-width="${3 * k}">${esc(m.label ? txt.slice(0, from.length) + bidi(txt.slice(from.length), m.label) : txt)}</text></g>`;
}
const clockless = () => !loopLen();
function markSvg(m, k, n) {
  if (m.kind === 'span') return spanSvg(m, k, n);
  const c = esc(m.color), sw = `stroke="${c}" stroke-width="${4 * k}"`;
  let shape = '', lx = 0, ly = 0;
  if (m.kind === 'pin') {
    const r = 13 * k, up = m.y > r * 2.8 ? 1 : -1; // a pin near the top edge hangs down so its head stays on the picture
    shape = `<path d="M${m.x} ${m.y} l${-r * 0.6} ${-r * 1.3 * up} a${r} ${r} 0 1 ${up > 0 ? 1 : 0} ${r * 1.2} 0 z" fill="${c}" stroke="#fff" stroke-width="${1.5 * k}"/>`;
    if (n) shape += `<text x="${m.x}" y="${m.y - r * 1.75 * up}" font-size="${12 * k}" dy=".36em" class="rk-num">${n}</text>`;
    lx = m.x + r; ly = m.y - r * 2.2 * up;
  } else if (m.kind === 'pen') {
    shape = `<path d="${penPath(m)}" fill="none" stroke-linejoin="round" ${sw}/>`;
    lx = m.pts[0][0]; ly = m.pts[0][1];
  } else if (m.kind === 'arrow') {
    const ang = Math.atan2(m.y2 - m.y1, m.x2 - m.x1), L = 22 * k;
    const h1 = [m.x2 - L * Math.cos(ang - 0.45), m.y2 - L * Math.sin(ang - 0.45)], h2 = [m.x2 - L * Math.cos(ang + 0.45), m.y2 - L * Math.sin(ang + 0.45)];
    shape = `<path d="M${m.x1} ${m.y1}L${m.x2} ${m.y2}M${h1}L${m.x2} ${m.y2}L${h2}" fill="none" ${sw}/>`;
    lx = m.x1; ly = m.y1;
  } else if (m.kind === 'measure') { // a kept measurement: a line with a foot at each end
    const l = Math.hypot(m.x2 - m.x1, m.y2 - m.y1) || 1, u = ((m.y2 - m.y1) / l) * 7 * k, v = ((m.x2 - m.x1) / l) * 7 * k;
    shape = `<path d="M${m.x1 - u} ${m.y1 + v}L${m.x1 + u} ${m.y1 - v}M${m.x1} ${m.y1}L${m.x2} ${m.y2}M${m.x2 - u} ${m.y2 + v}L${m.x2 + u} ${m.y2 - v}" fill="none" stroke="${c}" stroke-width="${3 * k}"/>`;
    [lx, ly] = m.x2 >= m.x1 ? [m.x2 + 14 * k, m.y2] : [m.x1 + 14 * k, m.y1];
  } else if (m.kind === 'circle') {
    shape = `<ellipse cx="${m.x + m.w / 2}" cy="${m.y + m.h / 2}" rx="${m.w / 2}" ry="${m.h / 2}" fill="none" ${sw}/>`;
    lx = m.x + m.w * 0.85; ly = m.y + m.h * 0.1;
  } else if (m.kind === 'cross') {
    shape = `<path d="M${m.x} ${m.y}L${m.x + m.w} ${m.y + m.h}M${m.x + m.w} ${m.y}L${m.x} ${m.y + m.h}" fill="none" ${sw}/>`;
    lx = m.x + m.w; ly = m.y;
  } else if (m.kind === 'box') {
    shape = `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="${3 * k}" fill="none" ${sw}/>`;
    lx = m.x + m.w; ly = m.y;
  } else if (m.kind === 'text') { // the words themselves, written where they clicked
    const all = String(m.label || (n === 0 ? '' : '…')), size = 22 * k * (m.size || 1), left = (n ? 28 : 4) * k, room = W - left - 4 * k; // its number is on its left
    const words = fitWords(all.length > 80 ? cutAt(all, 78) + '…' : all, size, room, 1), wide = inkW(words, size);
    const tx0 = clamp(m.x, left, Math.max(left, W - wide - 4 * k)), ty0 = clamp(m.y, size, H - 6 * k);
    shape = `<text x="${tx0}" y="${ty0}" font-size="${size}" font-weight="700" fill="${c}" stroke="#fff" stroke-width="${5 * k}" paint-order="stroke" class="rk-mtext">${esc(bidi(words, all))}</text>`;
    lx = tx0 - 14 * k; ly = ty0 - size * 0.35;
  }
  let tag = '';
  if (m.kind !== 'pin') { lx = clamp(lx, 12 * k, Math.max(12 * k, W - 12 * k)); ly = clamp(ly, 12 * k, Math.max(12 * k, H - 12 * k)); } // the number stays on the picture whole
  if (n && m.kind !== 'pin') tag = `<circle cx="${lx}" cy="${ly}" r="${11 * k}" fill="${c}"/><text x="${lx}" y="${ly}" font-size="${12 * k}" dy=".36em" class="rk-num">${n}</text>`;
  const said = m.measure ? [measShort(m.measure), m.label].filter(Boolean).join(': ') : m.label;
  let ltext = said && m.kind !== 'text' ? (said.length > 60 ? cutAt(said, 58) + '…' : said) : '';
  const rep = n ? replyFor(m, n) : '';
  let rtext = rep ? '↳ ' + (rep.length > 70 ? cutAt(rep, 68) + '…' : rep) : '';
  // Labels stay on the picture: they go left of the mark near the right edge, and below the top edge.
  const wide = Math.max(inkW(ltext, 14 * k), inkW(rtext, 12 * k));
  // a pin's note on its left ends before the pin's head (lx is the head's right edge), not over it
  const gapL = (m.kind === 'pin' ? 32 : 16) * k;
  const roomR = W - lx - 20 * k, roomL = lx - gapL - 4 * k;
  const left = wide > roomR && roomL > roomR;
  const room = left ? roomL : roomR;
  if (room < 40 * k) ltext = rtext = ''; // a sliver of a picture: the number is there, the words are in the list
  else if (wide > room) { ltext = fitWords(ltext, 14 * k, room, 1); rtext = fitWords(rtext, 12 * k, room, 1); }
  const tx = left ? lx - gapL : lx + 16 * k, anchor = left ? ' text-anchor="end"' : '';
  ly = clamp(ly, 14 * k, H - (rtext ? 26 : 8) * k);
  const lab = ltext ? `<text x="${tx}" y="${ly + 4 * k}" font-size="${14 * k}" class="rk-mlabel" stroke-width="${4 * k}"${anchor}>${esc(bidi(ltext, m.label))}</text>` : '';
  const rtxt = rtext ? `<text x="${tx}" y="${ly + 22 * k}" font-size="${12 * k}" class="rk-mreply" stroke-width="${4 * k}"${anchor}>${esc(bidi(rtext, rep))}</text>` : '';
  let pic = '';
  const im = m.images?.[0];
  if (im?.data && n && !isRef(im.data)) { // the first reference picture, small, under the note
    const pw = 84 * k, ph = Math.min(84 * k, pw * (im.height / im.width || 1)), px = left ? tx - pw : tx, py = clamp(ly + (rtext ? 30 : 12) * k, 0, H - ph);
    pic = `<image class="rk-mref" href="${esc(im.data)}" x="${px}" y="${py}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid meet"><title>${esc(im.name || 'Reference picture')}</title></image><rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="none" stroke="${c}" stroke-width="${2 * k}"/>`;
  }
  return `<g class="rk-mark" data-kind="${esc(m.kind)}" data-id="${esc(m.id || '')}">${shape}${tag}${lab}${rtxt}${pic}</g>`;
}

// The agent's reply to a mark: by "<option>#<number>" as the digest numbers them, or by the mark's id.
function replyFor(m, n) {
  const r = agentMsg.replies;
  return replyText(r[`${m.opt}#${n}`] || (m.id && r[m.id]) || '');
}
// A reply is text, or { "status": "done" | "question" | "wontdo", "text": "..." }.
const replyText = (v) => String((v && typeof v === 'object' ? v.text : v) || '');

/* ---------- label popover ---------- */
let popMark = null;
function popOpen(m, x, y) {
  popMark = m;
  const f = els.pop, inp = $('input', f);
  inp.value = m.label || '';
  const vb = $('[data-voicepop]', f);
  if (vb) { vb.hidden = !canVoice(); vb.classList.toggle('rk-live', voiceRec?.target === m.id); }
  if (f.hidden) f._from = placeOf();
  inp.placeholder = m.kind === 'text' ? 'Words to write, then Enter' : m.voice && !m.label ? `Voice note kept (${Math.round(m.voice.seconds)} s). A line for ${toWhom()}, Enter to save` : m.kind === 'span' ? 'What do you notice over this stretch? Enter to save' : (MARK_COLORS.find((x) => x.c === m.color)?.ask || 'What do you mean?') + ' Enter to save';
  inp.setAttribute('aria-label', inp.placeholder);
  f.hidden = false;
  const r = f.getBoundingClientRect();
  f.style.left = clamp(x + 12, 8, innerWidth - r.width - 8) + 'px';
  f.style.top = clamp(y + 12, 8, innerHeight - r.height - 8) + 'px';
  setTimeout(() => inp.focus(), 0);
}
function popCommit() {
  if (!popMark) return popClose();
  const v = $('input', els.pop).value.trim();
  if (v !== popMark.label) { popMark.label = v; changed(); }
  popClose();
  redrawAll(); renderPanel();
}
function popClose(discard) {
  const v = $('input', els.pop).value.trim();
  if (popMark && !discard && v && v !== popMark.label) { popMark.label = v; changed(); redrawAll(); renderPanel(); }
  const m = popMark, had = els.pop.contains(document.activeElement);
  els.pop.hidden = true; popMark = null;
  if (m) leave(els.pop, had);
  if (m?.kind === 'text' && !m.label && !m.voice && !m.images?.length) { S.marks = S.marks.filter((x) => x !== m); redrawAll(); renderPanel(); changed(); } // nothing written: no mark
}
const redrawAll = () => { $$('.rk-stage', els.stages).forEach((st) => drawMarks(st)); renderSpans(); };

/* ---------- panel ---------- */
/* Take a color from the picture: the browser's own eyedropper where there is one (it reads real pixels anywhere
   on screen), otherwise tap the stage and the kit reads the pixel of a canvas or image, or the color of the
   element under the finger. */
async function startPick(k) {
  if (picking === k) return stopPick();
  if (window.EyeDropper && !coarse()) {
    try {
      const r = await new window.EyeDropper().open();
      if (r?.sRGBHex) applyPicked(k, r.sRGBHex);
    } catch {}
    return;
  }
  picking = k;
  els.root.classList.add('rk-picking');
  toast(`Tap the picture to take a color for ${cfg.tokens[k]?.label || k}. Tap the dropper again to stop.`, 5000);
  renderPanel();
}
function stopPick() { picking = null; els.root.classList.remove('rk-picking'); renderPanel(); }
function applyPicked(k, hex) {
  const o = opt(S.cur), cur = String(o.tokens[k]);
  hex = hex.toLowerCase().slice(0, 7) + (cur.length === 9 ? cur.slice(7) : '');
  tokEditing = null;
  setToken(o, k, hex);
  tokEditing = null;
  renderPanel();
  toast(`${cfg.tokens[k]?.label || k} on ${o.label} is now ${hex}`);
}
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
function cssColorHex(c) {
  const m = String(c).match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?/);
  if (!m) return /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : null;
  const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4];
  return a < 0.05 ? null : toHex(+m[1], +m[2], +m[3]);
}
function colorAt(x, y) {
  const stack = (document.elementsFromPoint?.(x, y) || []).filter((el) => el.closest('.rk-stage') && !el.closest('.rk-marks'));
  for (const el of stack) {
    if (el.tagName === 'CANVAS' || el.tagName === 'IMG' || el.tagName === 'VIDEO') {
      try {
        const r = el.getBoundingClientRect(), w = el.width || el.naturalWidth || el.videoWidth, h = el.height || el.naturalHeight || el.videoHeight;
        const px = Math.floor(((x - r.left) / r.width) * w), py = Math.floor(((y - r.top) / r.height) * h);
        let data;
        if (el.tagName === 'CANVAS') data = el.getContext('2d')?.getImageData(px, py, 1, 1).data;
        else { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(el, px, py, 1, 1, 0, 0, 1, 1); data = g.getImageData(0, 0, 1, 1).data; }
        if (data && data[3] > 12) return toHex(data[0], data[1], data[2]);
      } catch {}
      continue;
    }
    const cs = getComputedStyle(el);
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (ownText) { const c = cssColorHex(cs.color); if (c) return c; }
    const bg = cssColorHex(cs.backgroundColor);
    if (bg) return bg;
    if (parseFloat(cs.borderTopWidth) > 0) { const c = cssColorHex(cs.borderTopColor); if (c) return c; }
  }
  return null;
}
function bindPick() {
  els.stages.addEventListener('pointerdown', (e) => {
    if (!picking || !e.target.closest('.rk-vp')) return;
    e.preventDefault(); e.stopPropagation();
    // the click that follows must not also select an option or start a mark
    const eat = (c) => { if (c.target.closest?.('.rk-stages')) { c.stopPropagation(); c.preventDefault(); } els.root.removeEventListener('click', eat, { capture: true }); };
    els.root.addEventListener('click', eat, { capture: true });
    setTimeout(() => els.root.removeEventListener('click', eat, { capture: true }), 600);
    const hex = colorAt(e.clientX, e.clientY), k = picking;
    stopPick();
    if (hex) applyPicked(k, hex); else toast('No solid color there. Try a filled area, or type the color.');
  }, true);
}

/* ---------- measure: lengths and colors on the picture ----------
   Checking a build against its design: PageProof's ruler (which makes the measurement a comment), Ziflow's box, PixelSnap's
   snapping to edges, Figma's distances to what you point at, and xScope; Figma users ask for spacing and color checks on
   the built page. Drag for a length: the ends catch on edges, read from the picture's pixels or from the elements of live
   markup. Point at a flat area for the room around it; click an element for its size, a second one for the distance.
   Colors: one point reads a color, two give their contrast, and text in live markup is read with what is behind it.
   The same measure is taken on every option on screen. Nothing is kept until they press Keep as a note.
   S.meas is what is being measured, as a way to find it again on any option: { mode, kind, … } in stage pixels. */
const MEAS_C = '#ff2e93';
const measNum = (v) => { const n = Math.abs(v); return Math.abs(n - Math.round(n)) < 0.06 ? String(Math.round(n)) : n.toFixed(1); };
const measuring = () => S.tool === 'measure';
const scaleOf = (st) => +st.dataset.scale || 1;
const rasters = new WeakMap();
// The pixels of a picture, clip or canvas. d is null where the browser won't let the page read them.
function rasterOf(el) {
  const sw = el.naturalWidth || el.videoWidth || el.width, sh = el.naturalHeight || el.videoHeight || el.height, still = el.tagName === 'IMG', key = still ? el.currentSrc || el.src : '', was = rasters.get(el), now = performance.now();
  if (!sw || !sh || (still && !el.complete)) return null;
  if (was && was.key === key && was.sw === sw && was.sh === sh && (still || now - was.at < 200)) return was;
  const f = Math.min(1, Math.sqrt(16e6 / (sw * sh))), r = { key, sw, sh, at: now, w: Math.max(1, Math.round(sw * f)), h: Math.max(1, Math.round(sh * f)), d: null };
  try {
    const c = document.createElement('canvas'); c.width = r.w; c.height = r.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(el, 0, 0, r.w, r.h);
    r.d = g.getImageData(0, 0, r.w, r.h).data; r.c = c;
  } catch {}
  rasters.set(el, r);
  return r;
}
const rectIn = (el, st) => { const r = el.getBoundingClientRect(), b = st.getBoundingClientRect(), s = scaleOf(st); return { x: (r.left - b.left) / s, y: (r.top - b.top) / s, w: r.width / s, h: r.height / s }; };
const stackAt = (st, p) => { const b = st.getBoundingClientRect(), s = scaleOf(st), sc = $('.rk-screen', st); return (document.elementsFromPoint?.(b.left + p.x * s, b.top + p.y * s) || []).filter((el) => st.contains(el) && (sc.contains(el) || el.closest('.rk-backdrop'))); };
const isPicture = (el) => /^(IMG|CANVAS|VIDEO)$/.test(el.tagName);
// A picture on the stage: where it is, its pixels, and how many of its own pixels one stage pixel is (per).
function pictureBox(el, st) {
  const b = rectIn(el, st), ras = rasterOf(el), fit = el.tagName === 'CANVAS' ? '' : getComputedStyle(el).objectFit;
  if (ras && /contain|cover|scale-down/.test(fit)) { // the picture inside its box
    const s = [b.w / ras.sw, b.h / ras.sh], k = fit === 'cover' ? Math.max(...s) : Math.min(...s, fit === 'contain' ? Infinity : 1), w = ras.sw * k, h = ras.sh * k;
    b.x += (b.w - w) / 2; b.y += (b.h - h) / 2; b.w = w; b.h = h;
  }
  const grid = el._grid || { x: 0, y: 0, k: ras && el.tagName !== 'CANVAS' ? ras.w / ras.sw : 0 }; // pixel art drawn large says how large
  const fx = ras ? ras.w / b.w : 1, fy = ras ? ras.h / b.h : 1;
  return { ...b, el, ras, fx, fy, grid, per: grid.k ? fx / grid.k : 1 };
}
function pictureAt(st, p) { // the picture under a point; a small one in a layout is one of its elements
  const el = stackAt(st, p)[0], b = el && isPicture(el) && pictureBox(el, st);
  return b && (el.closest('.rk-p, .rk-setpic') || b.w * b.h > W * H * 0.2) ? b : null;
}
const pageAt = (st, p) => { const el = stackAt(st, p)[0]; return (el?.tagName === 'IFRAME' && el.closest('[data-block="page"]')?._w) || null; }; // a web page in its own frame: its size is known, what is in it isn't
const pxAt = (ras, x, y) => { const i = (clamp(Math.floor(y), 0, ras.h - 1) * ras.w + clamp(Math.floor(x), 0, ras.w - 1)) * 4; return [ras.d[i], ras.d[i + 1], ras.d[i + 2], ras.d[i + 3]]; };
const colorGap = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]));
// The nearest clear edge along x (or y) within r stage pixels: where the color steps, with the colors on both sides.
function pictureEdge(pic, p, axis, r, like, not) {
  const { ras } = pic, hx = axis === 'x', n = hx ? ras.w : ras.h, f = hx ? pic.fx : pic.fy, at = (hx ? p.x - pic.x : p.y - pic.y) * f, other = hx ? (p.y - pic.y) * pic.fy : (p.x - pic.x) * pic.fx;
  const get = (i) => (hx ? pxAt(ras, i, other) : pxAt(ras, other, i));
  let best = null, top = 0;
  for (let i = Math.max(1, Math.round(at - r * f)); i <= Math.min(n - 1, at + r * f); i++) {
    const a = get(i - 1), b = get(i), d = colorGap(a, b);
    if (d < 18 || (not != null && Math.abs(gridded(pic, i, axis) - not) * pic.per < 0.6)) continue;
    const far = Math.abs(i - at) / (r * f), v = like ? 400 - colorGap(a, like[0]) - colorGap(b, like[1]) - far * 120 : d * (1 - far * 0.6);
    if ((!like || colorGap(a, like[0]) + colorGap(b, like[1]) < 90) && v > top) { top = v; best = { i, sig: [a, b] }; }
  }
  return best && { v: gridded(pic, best.i, axis), sig: best.sig };
}
const gridded = (pic, i, axis) => { const g = pic.grid, o = g[axis], k = g.k; return (axis === 'x' ? pic.x : pic.y) + (k ? o + Math.round((i - o) / k) * k : i) / (axis === 'x' ? pic.fx : pic.fy); };
// Elements are found again in another option by their place in the markup, since options share a template.
const pathOf = (el, sc) => { const out = []; for (let e = el; e && e !== sc; e = e.parentElement) out.unshift([...e.parentElement.children].indexOf(e)); return out; };
function elAt(st, path, tag) {
  let e = $('.rk-screen', st);
  for (const i of path) e = e?.children[i];
  return e && e.tagName === tag && e.getClientRects().length ? e : null;
}
const elRef = (el, st) => ({ path: pathOf(el, $('.rk-screen', st)), tag: el.tagName });
const elOf = (st, r) => r && elAt(st, r.path, r.tag);
function elName(el) {
  const t = (el.textContent || '').replace(/\s+/g, ' ').trim(), c = [...el.classList].filter((x) => !x.startsWith('rk-'))[0];
  return `${el.tagName.toLowerCase()}${c ? '.' + c : ''}${t && t.length <= 40 ? ` "${t}"` : ''}`;
}
const inSvg = (el) => !!el.ownerSVGElement;
const elementAt = (st, p) => { const sc = $('.rk-screen', st), el = stackAt(st, p).find((e) => e !== sc && sc.contains(e) && !e.matches('.rk-panels')); return el && (el.closest('.rk-p-html, .rk-p-text') || !el.closest('.rk-p')) ? el : el?.closest('.rk-p') || null; };
function elementEdge(st, p, axis, r, not) {
  st._edges ||= $$('*', $('.rk-screen', st)).filter((e) => !inSvg(e) && e.getClientRects().length).slice(0, 3000).map((e) => ({ e, b: rectIn(e, st) }));
  let best = null, top = r;
  for (const { e, b } of st._edges) {
    if (!b.w || !b.h) continue;
    const [lo, hi, a, z, q, v] = axis === 'x' ? [b.y, b.y + b.h, b.x, b.x + b.w, p.y, p.x] : [b.x, b.x + b.w, b.y, b.y + b.h, p.x, p.y];
    if (q < lo - r || q > hi + r) continue;
    for (const [side, at] of [[0, a], [1, z]]) { const d = Math.abs(at - v); if (d < top && (not == null || Math.abs(at - not) > 0.4)) { top = d; best = { v: at, el: elRef(e, st), side }; } }
  }
  return best;
}
// One end of a line: where they put it, moved onto an edge close by (not the one the other end is on).
function measEnd(st, p, how, not) {
  const pic = pictureAt(st, p), r = (coarse() ? 12 : 7) / scaleOf(st), end = { x: clamp(p.x, 0, W), y: clamp(p.y, 0, H) };
  for (const a of ['x', 'y']) {
    const hit = !how.includes(a) ? null : pic?.ras?.d ? pictureEdge(pic, p, a, r, null, not?.[a]) : pic ? null : elementEdge(st, p, a, r, not?.[a]);
    if (hit) { end[a] = hit.v; end['s' + a] = hit.sig ? { sig: hit.sig } : { el: hit.el, side: hit.side }; }
    else if (pic?.ras) end[a] = gridded(pic, (end[a] - pic[a]) * (a === 'x' ? pic.fx : pic.fy), a);
    else end[a] = Math.round(end[a]);
  }
  return end;
}
function endOn(st, e, len) { // the same end on another option: the same edge of the same element, or the same step in color close by
  const out = { x: e.x, y: e.y };
  for (const a of ['x', 'y']) {
    const s = e['s' + a]; if (!s) continue;
    if (s.el) { const el = elOf(st, s.el), b = el && rectIn(el, st); if (!b) return null; out[a] = a === 'x' ? b.x + (s.side ? b.w : 0) : b.y + (s.side ? b.h : 0); continue; }
    const pic = pictureAt(st, e), hit = pic?.ras?.d && pictureEdge(pic, e, a, Math.max(24, len * 0.5), s.sig);
    if (!hit) return null;
    out[a] = hit.v;
  }
  return out;
}
/* ---- colors ---- */
let ink1 = null;
function rgbaOf(css) { // any CSS color as [r, g, b, a], by letting the browser paint it
  ink1 ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  if (!ink1 || !css || css === 'transparent') return [0, 0, 0, 0];
  ink1.clearRect(0, 0, 1, 1); ink1.fillStyle = '#000'; ink1.fillStyle = css; ink1.fillRect(0, 0, 1, 1);
  const d = ink1.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3] / 255];
}
const over = (a, b) => { const k = a[3] + b[3] * (1 - a[3]); return k ? [0, 1, 2].map((i) => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / k).concat(k) : [0, 0, 0, 0]; };
const opacityOf = (el, st) => { let o = 1; for (let e = el; e && e !== st; e = e.parentElement) o *= +getComputedStyle(e).opacity; return Number.isFinite(o) ? o : 1; };
// What color shows at a point, words left out: { hex }, or { why } when a layer can't be read.
function paintAt(st, p) {
  let acc = [0, 0, 0, 0];
  for (const el of stackAt(st, p)) {
    if (acc[3] > 0.995) break;
    if (el.tagName === 'IFRAME') return { why: 'page' };
    const cs = getComputedStyle(el), o = opacityOf(el, st);
    if (isPicture(el)) {
      const b = pictureBox(el, st), ras = b.ras;
      if (!ras?.d) return { why: 'closed' };
      const x = (p.x - b.x) * b.fx, y = (p.y - b.y) * b.fy;
      if (x >= 0 && y >= 0 && x < ras.w && y < ras.h) { const c = pxAt(ras, x, y); acc = over(acc, [c[0], c[1], c[2], (c[3] / 255) * o]); }
      continue;
    }
    if (cs.backgroundImage !== 'none') return { why: 'drawn' };
    const c = rgbaOf(cs.backgroundColor); acc = over(acc, [c[0], c[1], c[2], c[3] * o]);
  }
  if (acc[3] < 0.995) acc = over(acc, rgbaOf(getComputedStyle(els.stages).getPropertyValue('--rk-stage').trim() || '#ffffff'));
  return { hex: toHex(acc[0], acc[1], acc[2]) };
}
const WORDS_AT = (el, x, y) => [...el.childNodes].some((n) => { if (n.nodeType !== 3 || !n.textContent.trim()) return false; const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()].some((r) => x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3); });
function wordsAt(st, p) { // the element whose own words are under a point
  const b = st.getBoundingClientRect(), s = scaleOf(st), sc = $('.rk-screen', st);
  return stackAt(st, p).find((el) => sc.contains(el) && !isPicture(el) && !inSvg(el) && WORDS_AT(el, b.left + p.x * s, b.top + p.y * s)) || null;
}
/* WCAG 2.2, 1.4.3 (AA) and 1.4.6 (AAA): text needs 4.5:1, or 3:1 when large (24 px, or 18.66 px bold); AAA asks 7:1 and
   4.5:1. The ratios are thresholds and are not rounded up, so 4.49 shows as 4.4 and fails. */
const ratioWords = (r) => `${String(Math.floor(r * 10 + 1e-9) / 10)}:1`;
function contrastSays(r, size, bold) {
  if (!size) return r >= 7 ? 'easy to read at any size (AAA)' : r >= 4.5 ? 'fine for text of any size (AA)' : r >= 3 ? 'fine only for large text, 24 px and up (AA)' : 'too low for text';
  const big = size >= 24 || (bold && size >= 18.66), at = `${measNum(size)} px${bold ? ' bold' : ''} text`;
  return r >= (big ? 4.5 : 7) ? `easy to read for ${at} (AAA)` : r >= (big ? 3 : 4.5) ? `fine for ${at} (AA)` : `too low for ${at}: needs ${big ? 3 : 4.5}:1`;
}
/* ---- one measure on one option ---- */
// { short: for the picture, more: for the bar, doc: for the feedback, lines, boxes, dots: to draw } or null where it can't be taken
function measOn(st, m) {
  if (!m || !onShow(m)) return null;
  const own = $('.rk-screen', st).dataset.option === m.opt;
  if (m.kind === 'line') {
    const len = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y), a = own ? m.a : endOn(st, m.a, len), b = own ? m.b : endOn(st, m.b, len);
    return a && b ? lineSays(st, a, b) : null;
  }
  if (m.kind === 'gap') return gapSays(st, m.p);
  if (m.kind === 'pts') return colorSays(m.pts.map((p) => (own && p.hex ? { hex: p.hex } : paintAt(st, p))), m.pts);
  const el = elOf(st, m.r), b = el && rectIn(el, st);
  if (!b) return null;
  if (m.kind === 'words') return wordsSay(st, el, b, m.at);
  const to = m.r2 && elOf(st, m.r2);
  if (m.r2) return to ? pairSays(el, b, to, rectIn(to, st)) : null;
  const cs = getComputedStyle(el), size = `${measNum(b.w)} × ${measNum(b.h)} px`, pad = ['Top', 'Right', 'Bottom', 'Left'].map((k) => measNum(parseFloat(cs[`padding${k}`]) || 0)), words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  return { short: size, more: [pad.some((x) => x !== '0') ? `padding ${new Set(pad).size === 1 ? pad[0] : pad.join(' ')}` : '', words ? `text ${measNum(parseFloat(cs.fontSize))} px` : ''].filter(Boolean).join(', '), doc: { size: [r1(b.w), r1(b.h)], of: elName(el), text: `measured ${size} (${elName(el)})` }, boxes: [b], lines: [] };
}
const r1 = (v) => Math.round(v * 10) / 10;
function lineSays(st, a, b) {
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, web = pageAt(st, c), per = web ? 1 / web.f : pictureAt(st, c)?.per || 1, dx = Math.abs(b.x - a.x) * per, dy = Math.abs(b.y - a.y) * per, flat = dx < 0.5 || dy < 0.5, len = Math.hypot(dx, dy);
  const short = flat ? `${measNum(len)} px` : `${measNum(dx)} × ${measNum(dy)} px`, note = Math.abs(per - 1) > 0.01 ? ` in the ${web ? 'page' : 'picture'}’s own pixels` : '';
  return { short, more: flat ? '' : `${measNum(len)} px corner to corner`, lines: [[a.x, a.y, b.x, b.y]], boxes: flat ? [] : [{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), faint: true }],
    doc: { px: r1(len), ...(flat ? { axis: dx >= dy ? 'x' : 'y' } : { size: [r1(dx), r1(dy)] }), text: `measured ${flat ? `${short} ${dx >= dy ? 'wide' : 'high'}` : `${short}, ${measNum(len)} px corner to corner`}${note}` } };
}
function gapSays(st, p) { // the flat area around a point: how far each way until the color changes
  const pic = pictureAt(st, p), ras = pic?.ras;
  if (!ras?.d) return null;
  const x = Math.floor((p.x - pic.x) * pic.fx), y = Math.floor((p.y - pic.y) * pic.fy), c = pxAt(ras, x, y), go = (dx, dy) => { let i = 0; while (true) { const u = x + dx * (i + 1), v = y + dy * (i + 1); if (u < 0 || v < 0 || u >= ras.w || v >= ras.h || colorGap(pxAt(ras, u, v), c) > 18) return i; i++; } };
  const l = gridded(pic, x - go(-1, 0), 'x'), r = gridded(pic, x + go(1, 0) + 1, 'x'), t = gridded(pic, y - go(0, -1), 'y'), b = gridded(pic, y + go(0, 1) + 1, 'y'), w = (r - l) * pic.per, h = (b - t) * pic.per;
  const short = `${measNum(w)} × ${measNum(h)} px`;
  return { short, more: 'to the nearest edges', lines: [[l, p.y, r, p.y], [p.x, t, p.x, b]], boxes: [], doc: { size: [r1(w), r1(h)], text: `measured the space around the spot: ${measNum(w)} px wide, ${measNum(h)} px high${Math.abs(pic.per - 1) > 0.01 ? ' in the picture’s own pixels' : ''}` } };
}
const roomWords = (n) => n.map((v, i) => '↑→↓←'[i] + measNum(v)).join(' ') + ' px';
function pairSays(el, a, to, b) {
  const holds = (p, q) => p.x <= q.x + 0.5 && p.y <= q.y + 0.5 && p.x + p.w >= q.x + q.w - 0.5 && p.y + p.h >= q.y + q.h - 0.5, names = [elName(el), elName(to)];
  if (holds(a, b) || holds(b, a)) { // one inside the other: the room on each side
    const [o, i] = holds(a, b) ? [a, b] : [b, a], cx = i.x + i.w / 2, cy = i.y + i.h / 2, n = [i.y - o.y, o.x + o.w - i.x - i.w, o.y + o.h - i.y - i.h, i.x - o.x], [io, oo] = holds(a, b) ? [names[1], names[0]] : names;
    const lines = [[cx, o.y, cx, i.y], [i.x + i.w, cy, o.x + o.w, cy], [cx, i.y + i.h, cx, o.y + o.h], [o.x, cy, i.x, cy]].map((l, k) => [...l, measNum(n[k])]).filter((l, k) => n[k] > 0.5);
    return { short: n.every((v) => Math.abs(v - n[0]) < 0.6) ? `${measNum(n[0])} px all round` : roomWords(n), more: 'from the edges', lines, boxes: [a, { ...b, faint: true }], pills: true, doc: { inside: n.map(r1), of: io, to: oo, text: `measured ${n.map((v, k) => `${['top', 'right', 'bottom', 'left'][k]} ${measNum(v)}`).join(', ')} px, ${io} inside ${oo}` } };
  }
  const gx = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), gy = Math.max(b.y - a.y - a.h, a.y - b.y - b.h), lines = [];
  const mid = (p, pl, q, ql) => (Math.max(p, q) + Math.min(p + pl, q + ql)) / 2, x0 = b.x > a.x ? a.x + a.w : b.x + b.w, y0 = b.y > a.y ? a.y + a.h : b.y + b.h;
  if (gx > 0) lines.push([x0, mid(a.y, a.h, b.y, b.h), x0 + gx, mid(a.y, a.h, b.y, b.h), measNum(gx)]);
  if (gy > 0) lines.push([mid(a.x, a.w, b.x, b.w), y0, mid(a.x, a.w, b.x, b.w), y0 + gy, measNum(gy)]);
  const both = gx > 0 && gy > 0, short = both ? `${measNum(gx)} × ${measNum(gy)} px` : gx > 0 || gy > 0 ? `${measNum(Math.max(gx, gy))} px` : 'They overlap';
  return { short, more: both ? 'apart, across and down' : gx > 0 || gy > 0 ? 'between them' : '', lines, boxes: [a, { ...b, faint: true }], pills: both, doc: { ...(both ? { size: [r1(gx), r1(gy)] } : gx > 0 || gy > 0 ? { px: r1(Math.max(gx, gy)), axis: gx > 0 ? 'x' : 'y' } : {}), of: names[0], to: names[1], text: gx > 0 || gy > 0 ? `measured ${both ? `${measNum(gx)} px across and ${measNum(gy)} px down` : short} between ${names[0]} and ${names[1]}` : `${names[0]} and ${names[1]} overlap` } };
}
function colorSays(got, pts) {
  if (got.some((c) => !c?.hex)) return { short: '?', why: got.find((c) => !c?.hex)?.why, lines: [], boxes: [], dots: [] };
  const [a, b] = got.map((c) => c.hex), dots = pts.map((p, i) => [p.x, p.y, got[i].hex]);
  if (!b) return { short: a, more: '', lines: [], boxes: [], dots, doc: { color: a, text: `color ${a}` } };
  const r = EXPR_FNS.contrast(a, b), says = contrastSays(r);
  return { short: ratioWords(r), more: `${a} on ${b}, ${says}`, low: r < 4.5, lines: [[...dots[0].slice(0, 2), ...dots[1].slice(0, 2)]], boxes: [], dots, doc: { color: a, on: b, contrast: Math.floor(r * 100) / 100, text: `contrast ${ratioWords(r)} (${a} on ${b}), ${says}` } };
}
function wordsSay(st, el, b, at) {
  const cs = getComputedStyle(el), bg = paintAt(st, { x: b.x + b.w * at[0], y: b.y + b.h * at[1] }), size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
  if (!bg.hex) return { short: '?', why: bg.why, lines: [], boxes: [b] };
  const c = rgbaOf(cs.color), t = over([c[0], c[1], c[2], c[3] * opacityOf(el, st)], rgbaOf(bg.hex)), a = toHex(t[0], t[1], t[2]), r = EXPR_FNS.contrast(a, bg.hex), says = contrastSays(r, size, bold), big = size >= 24 || (bold && size >= 18.66);
  return { short: ratioWords(r), more: `${a} on ${bg.hex}, ${says}`, low: r < (big ? 3 : 4.5), lines: [], boxes: [b], chips: [a, bg.hex], doc: { color: a, on: bg.hex, contrast: Math.floor(r * 100) / 100, textPx: r1(size), of: elName(el), text: `contrast ${ratioWords(r)} (${a} on ${bg.hex}), ${says} (${elName(el)})` } };
}
/* ---- on screen ---- */
const measStages = () => $$('.rk-stage', els.stages).map((st) => ({ st, id: $('.rk-screen', st).dataset.option, frame: st.closest('.rk-frame') }));
const measHome = (m) => measStages().find((x) => x.id === m?.opt)?.st || null;
function measSvg(st, k) {
  const m = S.mhov || S.meas;
  if (!measuring() || !m) return '';
  const home = st.classList.contains('rk-over') && measHome(m)?.parentElement === st.parentElement ? measHome(m) : st, r = measOn(home, m);
  if (!r) return '';
  const tick = (x1, y1, x2, y2) => { const l = Math.hypot(x2 - x1, y2 - y1) || 1, u = ((y2 - y1) / l) * 5 * k, v = ((x2 - x1) / l) * 5 * k; return `M${x1 - u} ${y1 + v}L${x1 + u} ${y1 - v}M${x1} ${y1}L${x2} ${y2}M${x2 - u} ${y2 + v}L${x2 + u} ${y2 - v}`; };
  const pill = (x, y, t, low) => { const w = (inkW(t, 13) + 14) * k, h = 22 * k, px = clamp(x - w / 2, 2 * k, Math.max(2 * k, W - w - 2 * k)), py = clamp(y - h / 2, 2 * k, H - h - 2 * k); return `<g><rect x="${px}" y="${py}" width="${w}" height="${h}" rx="${6 * k}" fill="${low ? '#b3261e' : '#14171c'}" stroke="#fff" stroke-width="${k}"/><text x="${px + w / 2}" y="${py + h / 2}" font-size="${13 * k}" class="rk-num">${esc(t)}</text></g>`; };
  let out = r.boxes.map((b) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${b.faint || b.w * b.h > W * H * 0.3 ? 'none' : MEAS_C}" fill-opacity=".1" stroke="${MEAS_C}" stroke-width="${1.5 * k}"${b.faint ? ` stroke-dasharray="${5 * k} ${4 * k}"` : ''}/>`).join('');
  const d = r.lines.map((l) => (r.dots ? `M${l[0]} ${l[1]}L${l[2]} ${l[3]}` : tick(...l))).join('');
  if (d) out += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${4 * k}" stroke-opacity=".85"/><path d="${d}" fill="none" stroke="${MEAS_C}" stroke-width="${2 * k}"/>`;
  if (r.pills) for (const l of r.lines) out += pill((l[0] + l[2]) / 2 + (l[0] === l[2] ? 22 * k : 0), (l[1] + l[3]) / 2 - (l[1] === l[3] ? 16 * k : 0), l[4]);
  for (const [x, y, c] of r.dots || []) out += `<circle cx="${x}" cy="${y}" r="${8 * k}" fill="${c}" stroke="#fff" stroke-width="${3.5 * k}"/><circle cx="${x}" cy="${y}" r="${10 * k}" fill="none" stroke="#14171c" stroke-width="${1.2 * k}"/>`;
  if (m === S.meas && m.kind === 'line' && home === measHome(m)) for (const e of [m.a, m.b]) out += `<circle class="rk-selh" cx="${e.x}" cy="${e.y}" r="${clamp(Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) * 0.45, 4 * k, (coarse() ? 11 : 6) * k)}" fill-opacity=".35" stroke-width="${1.5 * k}"/>`;
  if (!r.pills && r.short !== '?') {
    const b = r.boxes[0], l = r.lines[0], dot = r.dots?.at(-1);
    const [x, y] = dot && !l ? [dot[0], dot[1] - 26 * k] : l && m.kind !== 'gap' ? [(l[0] + l[2]) / 2 + (l[0] === l[2] ? (inkW(r.short, 13) / 2 + 18) * k : 0), (l[1] + l[3]) / 2 - (l[0] === l[2] ? 0 : 20 * k)] : l ? [m.p.x, m.p.y - 24 * k] : [b.x + b.w / 2, b.y > 30 * k ? b.y - 16 * k : b.y + b.h + 16 * k];
    out += pill(x, y, r.short, r.low);
  }
  return out;
}
function drawMeas() {
  for (const { st } of measStages()) { const g = $('.rk-mm', st); if (g) g.innerHTML = measSvg(st, 1 / scaleOf(st)); }
  measRead();
}
function measRead() { // what the bar says
  const box = $('.rk-mread', els.marking); if (!box || !measuring()) return;
  const m = S.mhov || S.meas, home = measHome(m), r = home && measOn(home, m), color = S.measMode === 'color';
  $$('[data-measmode]', els.marking).forEach((b) => b.setAttribute('aria-pressed', (b.dataset.measmode === 'color') === color));
  const keep = $('[data-act="meas-keep"]', els.marking), ok = !!(S.meas && home && measOn(measHome(S.meas) || home, S.meas)?.doc);
  keep.disabled = !ok;
  $('[data-act="meas-dropper"]', els.marking).hidden = !(/closed|page/.test(r?.why) && S.meas?.kind === 'pts' && window.EyeDropper && !coarse());
  if (!r) { box.innerHTML = `<span class="rk-mhint">${color ? (coarse() ? 'Tap a color. A second tap gives the contrast between the two' : 'Click a color. A second click gives the contrast between the two') : coarse() ? 'Drag from edge to edge, or tap something for its size' : 'Drag from edge to edge, or click something for its size'}</span>`; return; }
  if (r.why) { box.innerHTML = `<span class="rk-mhint"${r.why === 'closed' ? ' title="It happens when pictures sit beside a page opened from disk. A page with its pictures inside, or one on a web host, can read them"' : ''}>${esc(MEAS_WHY[r.why] || MEAS_WHY.closed)}</span>`; return; }
  // every picture shows its own number; under a wipe or an overlay only one can, so the other's is said here
  const swatch = (r.dots?.map((d) => d[2]) || r.chips || []).map((c) => `<i style="background:${esc(c)}"></i>`).join(''), pair = measStages().filter((x) => x.st !== home && x.st.parentElement === home.parentElement)[0], p = pair && measOn(pair.st, m);
  box.innerHTML = `${swatch}${pair ? `<span>${esc(opt(m.opt)?.label || m.opt)} <b>${esc(r.short)}</b></span><span>${esc(opt(pair.id)?.label || pair.id)} <b>${p?.doc ? esc(p.short) : 'not found'}</b></span>` : `<b>${esc(r.short)}</b>`}${r.more && !(pair && !color) ? `<small${r.low ? ' class="rk-low"' : ''}>${esc(r.more)}</small>` : ''}`;
}
const MEAS_WHY = { page: 'A page shown live keeps its colors to itself. Lengths still work.', closed: 'The browser won’t let this page read that picture’s colors. Lengths still work.', drawn: 'A gradient or background picture is behind that, so its color can’t be read.' };
/* ---- by hand ---- */
let measDrag = null, measRaf = 0;
const measSoon = () => { if (!measRaf) measRaf = requestAnimationFrame(() => { measRaf = 0; drawMeas(); }); };
const measStage = (st, p) => { const u = st.classList.contains('rk-over') && stackAtAny(st, p)?.closest('.rk-under'); return u || st; }; // the wipe shows two options: the one under the pointer
const stackAtAny = (st, p) => { const b = st.getBoundingClientRect(), s = scaleOf(st); return (document.elementsFromPoint?.(b.left + p.x * s, b.top + p.y * s) || []).find((el) => st.parentElement.contains(el) && el.closest('.rk-screen')); };
function measTarget(st, p) { // what a click here would measure
  const base = { opt: $('.rk-screen', st).dataset.option, screen: S.screen || undefined }, was = S.meas?.opt === base.opt ? S.meas : null;
  if (S.measMode === 'color') {
    const one = was?.kind === 'pts' && was.pts.length === 1 && measOn(st, was)?.doc ? was : null, el = !one && wordsAt(st, p);
    if (el) { const b = rectIn(el, st); return { ...base, kind: 'words', r: elRef(el, st), at: [(p.x - b.x) / b.w, (p.y - b.y) / b.h] }; }
    return { ...base, kind: 'pts', pts: [...(one ? one.pts : []), { x: p.x, y: p.y }] };
  }
  if (pageAt(st, p)) return null;
  const pic = pictureAt(st, p);
  if (pic) return pic.ras?.d ? { ...base, kind: 'gap', p: { x: p.x, y: p.y } } : null;
  const el = elementAt(st, p); if (!el) return null;
  const r = elRef(el, st), first = was?.kind === 'el' ? was.r : null;
  return first && String(first.path) !== String(r.path) ? { ...base, kind: 'el', r: first, r2: r } : { ...base, kind: 'el', r };
}
function measDown(st0, p, e) {
  const st = measStage(st0, p), tol = (coarse() ? 26 : 12) / scaleOf(st), m = S.meas, ends = m?.opt === $('.rk-screen', st).dataset.option ? (m.kind === 'line' ? [m.a, m.b] : m.kind === 'pts' ? m.pts : []) : [];
  if (S.playing && hasClock()) { setPlaying(false); renderTop(); }
  st._edges = null;
  const i = ends.map((q) => Math.hypot(q.x - p.x, q.y - p.y)).reduce((a, d, k, l) => (d < tol && (a < 0 || d < l[a]) ? k : a), -1);
  measDrag = { st, p0: p, end: i, moved: false, id: e.pointerId };
  S.mhov = null;
}
function measMove(st0, p, e) {
  const d = measDrag;
  if (!d) { // only pointing: what a click would give
    if (e.pointerType !== 'mouse') return;
    const st = measStage(st0, p), m = S.meas;
    const free = !m || (S.measMode === 'color' ? m.kind === 'pts' && m.pts.length === 1 : m.kind === 'el' && !m.r2);
    S.mhov = free ? measTarget(st, p) : null;
    loupe(S.measMode === 'color' ? st : null, p, e);
    return measSoon();
  }
  const { st } = d, k = 1 / scaleOf(st);
  if (!d.moved && Math.hypot(p.x - d.p0.x, p.y - d.p0.y) < 5 * k) return;
  d.moved = true;
  const opts = { opt: $('.rk-screen', st).dataset.option, screen: S.screen || undefined };
  if (S.measMode === 'color') {
    const pts = d.end >= 0 ? S.meas.pts.map((q, i) => (i === d.end ? { x: p.x, y: p.y } : q)) : [{ x: d.p0.x, y: d.p0.y }, { x: p.x, y: p.y }];
    S.meas = { ...opts, kind: 'pts', pts };
  } else {
    const fixed = d.end >= 0 ? (d.end ? S.meas.a : S.meas.b) : d.p0, ax = Math.abs(p.x - fixed.x), ay = Math.abs(p.y - fixed.y);
    const how = e.shiftKey || Math.min(ax, ay) < Math.max(6 * k, Math.max(ax, ay) * 0.06) ? (ax >= ay ? 'x' : 'y') : 'xy', line = how === 'x' ? 'y' : 'x';
    // the end that stays keeps its edge while this one moves; a straight line keeps to its row
    const q = how === 'xy' ? p : { ...p, [line]: fixed[line] }, a = d.end >= 0 ? { ...fixed } : d.from?.[how] || ((d.from ||= {})[how] = measEnd(st, d.p0, how)), b = measEnd(st, { ...q, ...(how === 'xy' ? {} : { [line]: a[line] }) }, how, a);
    if (how !== 'xy') { b[line] = a[line]; b['s' + line] = a['s' + line]; }
    S.meas = { ...opts, kind: 'line', ...(d.end === 0 ? { a: b, b: a } : { a, b }) };
  }
  loupe(st, p, e);
  measSoon();
}
function measUp(st0, p) {
  const d = measDrag; measDrag = null; loupe(null);
  if (!d) return;
  if (!d.moved && d.end < 0) {
    const m = measTarget(d.st, d.p0), again = m?.kind === 'el' && !m.r2 && S.meas?.kind === 'el' && !S.meas.r2 && String(S.meas.r.path) === String(m.r.path);
    S.meas = again ? null : m;
    if (!m && S.measMode !== 'color') toast('Drag from one edge to the other to measure here', 2500);
  }
  S.mhov = null;
  drawMeas();
}
function measCancel() { measDrag = null; loupe(null); S.mhov = null; if (measuring()) drawMeas(); }
function loupe(st, p, e) { // the pixels under the pointer, large: a finger covers what it points at, and small pages hide single pixels
  let c = $('.rk-loupe', els.root);
  const pic = st && pictureAt(st, p), ras = pic?.ras;
  if (!ras?.c) { if (c) c.hidden = true; return; }
  if (!c) { c = document.createElement('canvas'); c.className = 'rk-loupe'; c.width = c.height = 99; els.root.append(c); }
  const g = c.getContext('2d'), n = 11, u = Math.floor((p.x - pic.x) * pic.fx), v = Math.floor((p.y - pic.y) * pic.fy);
  g.imageSmoothingEnabled = false; g.fillStyle = '#20242c'; g.fillRect(0, 0, 99, 99);
  g.drawImage(ras.c, u - 5, v - 5, n, n, 0, 0, 99, 99);
  g.strokeStyle = '#000'; g.strokeRect(44.5, 44.5, 10, 10); g.strokeStyle = '#fff'; g.strokeRect(45.5, 45.5, 8, 8);
  c.hidden = false;
  const up = e.pointerType === 'mouse' ? 24 : 70;
  c.style.left = clamp(e.clientX + (up === 24 ? 22 : -50), 4, innerWidth - 104) + 'px';
  c.style.top = (e.clientY - 99 - up < 4 ? e.clientY + up : e.clientY - 99 - up) + 'px';
}
function measMode(mode) { S.measMode = mode; S.meas = S.mhov = null; drawMeas(); }
function measKeep() { // PageProof's Create comment: the measurement becomes a note, and they say what it should be
  const m = S.meas, st = measHome(m), r = st && measOn(st, m), o = m && (opt(m.opt) || null);
  if (!r?.doc) return;
  if (!o || o.guest) return toast('Notes go on this round’s own options');
  const rest = {};
  for (const x of measStages()) if (x.st !== st && opt(x.id) && !opt(x.id).guest) { const y = measOn(x.st, m); if (y?.doc) rest[x.id] = y.short; }
  const l = r.lines[0], b = r.boxes[0], at = m.kind === 'pts' ? m.pts[0] : m.p, one = l && !r.pills && (m.kind === 'line' || (m.r2 && r.lines.length === 1));
  const g = one ? { kind: 'measure', x1: l[0], y1: l[1], x2: l[2], y2: l[3] } : at ? { kind: 'pin', x: at.x, y: at.y } : { kind: 'box', x: b.x, y: b.y, w: b.w, h: b.h };
  if (Object.keys(rest).length) r.doc.options = rest;
  const v = st.getBoundingClientRect(), s = scaleOf(st), was = S.color;
  S.color = MARK_COLORS[1].c; // a change, unless they say otherwise
  S.meas = S.mhov = null;
  if (o.id !== S.cur) selectOpt(o.id);
  addMark(o, measHome({ opt: o.id }) || st, { ...g, measure: r.doc }, { clientX: v.left + (one ? (l[0] + l[2]) / 2 : at ? at.x : b.x + b.w) * s, clientY: v.top + (one ? (l[1] + l[3]) / 2 : at ? at.y : b.y + b.h) * s });
  S.color = was;
  $('input', els.pop).placeholder = r.doc.contrast || r.doc.color ? 'What should the color be? Enter to save' : 'What should it be? Enter to save';
  drawMeas();
}
async function measDropper() { // the browser's own dropper reads any pixel on screen, also where the page may not: it fills in the spot they pressed
  try {
    const { sRGBHex } = await new window.EyeDropper().open(), hex = cssColorHex(sRGBHex) || sRGBHex, st = measHome(S.meas), pts = S.meas?.kind === 'pts' ? [...S.meas.pts] : [], i = pts.findIndex((p) => !p.hex && !paintAt(st, p).hex);
    if (i < 0) return;
    pts[i] = { ...pts[i], hex: hex.toLowerCase() }; S.meas = { ...S.meas, pts };
    drawMeas();
  } catch {}
}
function measKey(e) { // while measuring: true when the key was for it
  if (!measuring()) return false;
  if (e.key === 'Escape') { if (S.meas) { S.meas = S.mhov = null; drawMeas(); } else setTool('look'); return true; }
  if (e.key === 'Enter' && S.meas && !e.target.closest?.('button')) { e.preventDefault(); measKeep(); return true; }
  if (e.key.startsWith('Arrow') && S.meas?.kind === 'line') { // the end drawn last, by one pixel of the picture
    e.preventDefault();
    const st = measHome(S.meas), per = pictureAt(st, S.meas.b)?.per || 1, n = (e.shiftKey ? 10 : 1) / per, a = /Left|Right/.test(e.key) ? 'x' : 'y', b = { ...S.meas.b };
    b[a] = clamp(b[a] + (/Left|Up/.test(e.key) ? -n : n), 0, a === 'x' ? W : H); delete b['s' + a];
    S.meas = { ...S.meas, b }; drawMeas(); return true;
  }
  return false;
}
// A kept one moved or resized with Adjust your marks is read again where it is now, or lets its numbers go.
function measAgain(st, m) {
  if (!m.measure) return;
  const r = m.kind === 'measure' ? lineSays(st, { x: m.x1, y: m.y1 }, { x: m.x2, y: m.y2 }) : m.kind === 'pin' && m.measure.color && !m.measure.on ? colorSays([paintAt(st, m)], [m]) : null;
  if (r?.doc) m.measure = r.doc; else delete m.measure;
}
// From a file: only what this page knows, in the sizes it expects.
function cleanMeasure(x) {
  if (!x || typeof x !== 'object' || typeof x.text !== 'string') return undefined;
  const n = (v) => (Number.isFinite(v) ? v : undefined), list = (v, k) => (Array.isArray(v) && v.length === k && v.every(Number.isFinite) ? [...v] : undefined), str = (v, k = 120) => (typeof v === 'string' ? cleanText(v, k) : undefined);
  const out = { text: cleanText(x.text, 300), px: n(x.px), axis: x.axis === 'x' || x.axis === 'y' ? x.axis : undefined, size: list(x.size, 2), inside: list(x.inside, 4), color: str(x.color, 9), on: str(x.on, 9), contrast: n(x.contrast), textPx: n(x.textPx), of: str(x.of), to: str(x.to),
    options: x.options && typeof x.options === 'object' ? Object.fromEntries(Object.entries(x.options).filter(([, v]) => typeof v === 'string').slice(0, 20).map(([k, v]) => [cleanText(k, 200), cleanText(v, 60)])) : undefined };
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
const measShort = (x) => (x.contrast ? ratioWords(x.contrast) : x.color ? x.color : x.inside ? roomWords(x.inside) : x.size ? `${x.size.map(measNum).join(' × ')} px` : x.px != null ? `${measNum(x.px)} px` : '');
const measWords = (x) => `${x.text}${x.options && Object.keys(x.options).length ? `; ${Object.entries(x.options).map(([k, v]) => `${k} ${v}`).join(', ')}` : ''}`;

// Nudge the selected part with buttons: the touch version of the arrow keys.
function nudge(dir, sc) {
  if (!S.sel) return;
  const o = opt(S.sel.opt), L = (o.layout[S.sel.part] ||= {});
  pushUndo();
  if (dir) { const [dx, dy] = dir.split(',').map(Number); L.dx = (L.dx || 0) + dx * S.nstep; L.dy = (L.dy || 0) + dy * S.nstep; }
  if (sc) L.s = r2(clamp((L.s || 1) + (+sc) * 0.05, 0.3, 2.5));
  for (const el2 of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) { const el = partEl(el2, S.sel.part); if (el) styleLayout(el, L); }
  cleanLayout(o); redrawAll(); changed(); renderPanel();
}

/* On a computer the panel can fold into a thin strip so the pictures get the whole width (F, or the button
   beside the tabs). The choice is kept for the next visit; phones keep their bottom sheet instead. */
function setFold(v) {
  S.fold = !!v;
  tryLS(() => localStorage.setItem('rk:fold', S.fold ? '1' : ''));
  foldApply();
}
function foldApply() {
  const on = S.fold && !narrow();
  if (on) els.root.dataset.fold = ''; else delete els.root.dataset.fold;
  const b = $('.rk-fold', els.root);
  if (b) {
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Show the panel again (F)' : 'Hide the panel so the pictures get the whole width (F)';
    b.setAttribute('aria-label', on ? 'Show the panel' : 'Hide the panel');
  }
  requestAnimationFrame(() => { askRoom(); fitAll(); transportRoom(); });
}
/* On phones the panel is a bottom sheet: a peek strip with the tabs, half height to tweak while watching
   the stage above it, or full height to write. Drag the grip or tap it. */
const SHEET_PEEK = 54;
function sheetHeights() {
  const vh = window.visualViewport?.height || innerHeight;
  return { peek: SHEET_PEEK, half: Math.round(vh * 0.46), full: Math.max(200, Math.round(vh - 150)), fit: fitSheet(vh) ?? SHEET_PEEK };
}
/* The sheet a phone opens with: as tall as it can be while one picture still shows whole above it, so the
   controls are in view from the start and a wide picture leaves no empty band. Peek when that leaves the sheet
   too little room, or the view stacks several pictures. */
function fitSheet(vh) {
  if (!['single', 'wipe', 'overlay'].includes(S.view) || !els.stages) return null;
  const w = els.stages.clientWidth;
  if (!w || !W || !H) return null;
  const top = $('.rk-top', els.root)?.offsetHeight || 0;
  const tr = $('.rk-transport', els.root), trh = tr && !tr.hidden ? tr.offsetHeight : 0;
  const bar = $('.rk-tools', els.root)?.offsetHeight || 56;
  const h = Math.round(vh - top - trh - bar - ((w - 12) * H / W + 44));
  return h < 170 ? null : Math.min(h, Math.round(vh * 0.55));
}
function sheetApply(px) {
  if (!narrow()) { els.root.style.removeProperty('--rk-sheet'); delete els.root.dataset.sheet; return; }
  const all = sheetHeights(), h = px ?? all[S.sheet];
  els.root.style.setProperty('--rk-sheet', h + 'px');
  els.root.dataset.sheet = px != null ? 'drag' : S.sheet === 'fit' && h <= SHEET_PEEK ? 'peek' : S.sheet;
}
function setSheet(state) { S.sheet = state; sheetApply(); }
function bindSheet() {
  const grip = $('.rk-grip', els.root);
  let d = null;
  grip.addEventListener('pointerdown', (e) => {
    if (!narrow()) return;
    grip.setPointerCapture(e.pointerId);
    d = { y: e.clientY, h0: sheetHeights()[S.sheet], h: null };
    grip._moved = false;
  });
  grip.addEventListener('pointermove', (e) => {
    if (!d) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) > 6) grip._moved = true;
    if (!grip._moved) return;
    const H3 = sheetHeights();
    d.h = clamp(d.h0 - dy, H3.peek, H3.full);
    sheetApply(d.h);
  });
  const end = () => {
    if (!d) return;
    if (grip._moved && d.h != null) {
      const H3 = sheetHeights();
      S.sheet = Object.entries(H3).sort((a, b) => Math.abs(a[1] - d.h) - Math.abs(b[1] - d.h))[0][0];
      sheetApply();
    }
    d = null;
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  window.visualViewport?.addEventListener('resize', () => { if (els.root.dataset.sheet !== 'drag') sheetApply(); });
  sheetApply();
  requestAnimationFrame(() => sheetApply()); // the first fit needs the top bar and the stage laid out
}

// Lift the label box above the on-screen keyboard on phones.
function bindPopViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const place = () => { els.root.style.setProperty('--rk-kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); };
  vv.addEventListener('resize', place);
  vv.addEventListener('scroll', place);
  place();
}

/* Help: what every tool does, with the mouse and keyboard and with touch. Shown once as a short coach. */
const lettersOn = () => tryLS(() => localStorage.getItem('rk:letters')) !== '0';
const DIALOGS = '.rk-help:not([hidden])';
function dialog(box, show, first = '.rk-helpcard') { // the keyboard goes into it and stays there; closing gives it back
  const had = box.contains(document.activeElement);
  if (show === !box.hidden) return;
  box.hidden = !show;
  if (!show) return leave(box, had);
  $('.rk-helpcard', box)?.setAttribute('tabindex', '-1');
  enter(box, $(first, box) || $('.rk-helpcard', box));
}
function toggleHelp(force) {
  const show = force ?? els.help.hidden;
  if (show) {
    const touch = coarse();
    els.help.innerHTML = `<div class="rk-helpcard"><header><b>How to review</b><button class="rk-x" data-act="help" aria-label="Close" title="Close">×</button></header>
      <ol class="rk-steps">
        <li><b>Compare.</b> ${touch ? 'Tap the tabs or swipe the picture.' + (blinded() ? '' : ' Press and hold') : 'Press 1 to ' + Math.min(9, S.opts.length) + ' or click the tabs.' + (blinded() ? '' : ' Hold Space or')}${blinded() ? ' Names are hidden until you pick.' : ` <i>Hold for ${esc(baseline().label)}</i> to see it in place.`} ${need.audioOnly ? 'Side by side and all options are above them.' : `Side by side, wipe, overlay and all options are ${narrow() ? 'in <i>View</i>' : 'above the pictures'}. Overlay shows one through the other, or only what differs.`}</li>${+cfg.round > 1 ? `<li><b>What changed.</b> Options the agent changed since round ${prevRound()} are marked on the tabs. Tweak lists the changes, shows each old value, and <i>Hold for round ${prevRound()}</i> shows the old values in place.</li>` : ''}
        <li><b>Try changes.</b> Open <i>Tweak</i> and change any value; the picture follows. <i>Ways to explore</i> tries several at once, and <i>Make my version</i> keeps what you made as an option of its own.</li>
        <li><b>Point at things.</b> <i>Note</i> pins a comment; <i>Draw</i> has a pen, shapes and text. Say whether it is a problem, a change, something to keep or an idea, and type a few words.${need.audioOnly ? '' : ' <i>Measure and colors</i>, in <i>View</i>, gives sizes, distances and contrast, and keeps one as a note.'}</li>
        <li><b>Send.</b> Rate, pick a favorite and add a note in <i>Feedback</i>, then press Send. ${byPerson() ? `That saves a file to give back to ${esc(toWhom())}.` : 'Your agent\'s answers appear under your marks.'}</li>
      </ol>
      <div class="rk-keys">
        <section><h4>${touch ? 'Touch' : 'Mouse and trackpad'}</h4><ul>
          ${touch ? '<li>Pinch to zoom, drag with two fingers to move around, double tap to reset</li><li>Swipe left or right to change option</li><li>Drag the line in wipe view</li><li>Pull the panel handle up or down</li>'
            : `<li>Ctrl + wheel or pinch to zoom, wheel to move around, double click to reset</li>${need.audioOnly ? '' : '<li>Drag the line in wipe view</li>'}${need.move ? '<li>Shift while moving a part keeps it straight</li>' : ''}<li>Shift while drawing: straight lines, arrows at 45°, square boxes and round circles</li><li>No mouse: <kbd>Tab</kbd> to the picture. With <i>Note</i> or <i>Draw</i>, the arrow keys move a crosshair and <kbd>Enter</kbd> puts the mark there. With <i>Look</i>, <kbd>+</kbd> and <kbd>-</kbd> zoom</li>`}
        </ul></section>
        ${touch ? '' : keyGroups().map(([h, rows]) => `<section><h4>${h}</h4><dl class="rk-kbd">${rows.filter(Boolean).map(([keys, what]) => `<dt>${keys.split(' ').map((x) => (x === '+' || x === 'to' ? x : `<kbd>${x}</kbd>`)).join(' ')}</dt><dd>${what}</dd>`).join('')}</dl></section>`).join('')}
        ${touch ? '' : `<section><label class="rk-letters"><input type="checkbox" data-letters ${lettersOn() ? 'checked' : ''}> Letters and numbers work as shortcuts</label></section>`}
      </div></div>`;
    $('[data-letters]', els.help)?.addEventListener('change', (e) => { tryLS(() => (e.target.checked ? localStorage.removeItem('rk:letters') : localStorage.setItem('rk:letters', '0'))); });
  }
  dialog(els.help, show);
}
// Every shortcut that does something on this page, one to a line, by what you are doing.
function keyGroups() {
  const pic = !need.audioOnly, base = blinded() ? null : ['Space', `hold: see ${esc(baseline().label)}`];
  return [
    (cfg.set || diffVers()) && ['The pictures', [cfg.set && ['← →', 'the one before or after'], ...(cfg.set ? setWords().map((w) => [w[2].toUpperCase(), esc(w[1])]) : []), cfg.set && ['G', 'every picture'], diffVers() && ['Shift + →', 'the next place that changed'], diffVers() && ['B', 'outlines on or off'], diffVers() && setWords().length && ['Shift', 'with a verdict: also every picture with the same change']]],
    ['Compare', [[`1 to ${Math.min(9, S.opts.length)}`, 'go to an option'], base, S.opts.some((o) => o.was) && ['B', `hold: see round ${prevRound()}`], ['Shift + Space', 'hold: before your changes'],
      ['S', 'side by side'], pic && ['W', 'wipe'], pic && ['L', 'overlay'], !cfg.set && ['G', 'all options'], S.opts.length > 2 && ['U', 'pick by elimination'], ['0', 'zoom back out'], ['F', 'hide the panel']]],
    ['Mark', [['P', 'note'], ['D', 'pen'], ['O', 'circle'], ['A', 'arrow'], ['X', 'cross'], ['Q', 'box'], ['Z', 'adjust your marks'], ['E', 'eraser'], pic && ['-', 'measure and colors'], ['H', 'back to looking'], ['M', 'show or hide marks'], ['Ctrl + Z', 'undo']]],
    cfg.checklist.length > 0 && ['The checklist', [['Shift + C', 'the first one still open'], ['Y', 'yes'], ['N', 'no'], ['X', 'doesn’t apply']]],
    hasClock() && ['Play', [['K', 'play or pause'], ['R', 'start again'], [', .', 'one frame back or on'], ['Shift + , .', 'key moments'], ['[ ]', 'loop one stretch'], ['J', 'note on a stretch'], ['Y', 'try another timing'], need.onion && ['N', 'onion skin']]],
    ['Try values', [need.move && ['V', 'move parts'], ['/', 'find a value'], ['T', 'every value side by side'], ['I', 'three variations']]],
  ].filter(Boolean);
}
function news() {
  const nk = `rk:news:${cfg.review}:r${cfg.round}`;
  const changedOpts = S.opts.filter((o) => hasChanges(o) || o.isNew);
  const items = Array.isArray(cfg.changes) ? cfg.changes.map(String) : [];
  if (blinded() || +cfg.round < 2 || (!items.length && !changedOpts.length) || tryLS(() => localStorage.getItem(nk))) return false;
  const named = (f) => changedOpts.filter(f).map((o) => esc(o.label)).join(' · '), some = changedOpts.length && !(items.length && changedOpts.length === S.opts.length); // every tab marked: nothing to point out
  els.coach.innerHTML = `<header><b>Round ${esc(cfg.round)}: here's what changed</b><button class="rk-btn" data-act="news-ok" title="Close this: the list stays in Feedback, folded">Got it</button></header>`
    + (items.length ? `<ul class="rk-changes">${items.slice(0, 6).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '')
    + (some ? `<p class="rk-hint">Marked on the tabs. ${[[named((o) => o.isNew), 'New'], [named((o) => !o.isNew), 'Changed']].filter(([l]) => l).map(([l, w]) => `<b>${w}:</b> ${l}.`).join(' ')}</p>` : '');
  els.coach.dataset.news = nk;
  els.coach.hidden = false;
  renderPanel(); // the panel leaves out what the card says
  return true;
}
function coach() {
  if (blinded() && !tryLS(() => localStorage.getItem(KEY + ':blind-ok'))) {
    els.coach.innerHTML = `<p><b>${esc(S.opts.length)} options, names hidden.</b> Compare them without knowing which is which, or which one is used today. Pick one in Feedback and the names show.</p>
    <div class="rk-btns"><button class="rk-btn" data-act="help" title="Every tool, gesture and shortcut">All tools and gestures</button><button class="rk-btn rk-primary" data-act="blind-ok" title="Close this and start">Got it</button></div>`;
    els.coach.hidden = false;
    return;
  }
  if (tryLS(() => localStorage.getItem('rk:coach:1'))) return news();
  const touch = coarse();
  if (cfg.set) {
    const n = cfg.set.items.length, w = setWords(), one = cfg.set.ask === 'pages' ? 'page' : 'picture';
    els.coach.innerHTML = `<header><b>${n} ${one}${n === 1 ? '' : 's'}${cfg.set.ask === 'changes' ? ' that changed' : ''}</b><button class="rk-btn" data-act="coach-ok" title="Close this and start">Got it</button></header><ol class="rk-first">
      <li>${ico('grid')}<span><b>Look.</b> ${touch ? 'Tap one to look at it, swipe for the next.' : 'Click one to look at it. <kbd>←</kbd> <kbd>→</kbd> go on, <kbd>G</kbd> shows them all.'}</span></li>
      ${w.length ? `<li>${ico('tick')}<span><b>Say it on each.</b> ${w.map((x) => `${x[1]}${touch ? '' : ` <kbd>${x[2].toUpperCase()}</kbd>`}`).join(', ')}${cfg.set.limit ? `, up to ${cfg.set.limit} to keep` : ''}.</span></li>` : ''}
      <li>${ico('send')}<span><b>Point at things, then send.</b> Note pins a comment on a ${one}, Draw circles it.</span></li>
    </ol><button class="rk-link" data-act="help" title="Every tool, gesture and shortcut">All tools and shortcuts</button>`;
    els.coach.hidden = false;
    return;
  }
  const n = Math.min(9, S.opts.length), base = esc(baseline().label);
  els.coach.innerHTML = `<header><b>First time here?</b><button class="rk-btn" data-act="coach-ok" title="Close this and start">Got it</button></header><ol class="rk-first">
      ${S.opts.length < 2 ? '' : `<li>${ico('grid')}<span><b>Compare.</b> ${touch ? `Swipe the picture or tap the names above it. Press and hold to see ${base}.` : `Press <kbd>1</kbd> to <kbd>${n}</kbd>, or click a picture. Hold <kbd>Space</kbd> to see ${base}.`}</span></li>`}
      <li>${ico('pin')}<span><b>Point at things.</b> Note pins a comment on the picture, Draw circles it.</span></li>
      <li>${ico('send')}<span><b>${S.opts.length < 2 ? 'Say what you think, send.' : 'Pick one, say why, send.'}</b> ${caps.db ? 'It goes back to whoever made this page.' : byPerson() ? `Nothing is uploaded: you get a small file to give to ${esc(toWhom())}.` : 'Nothing is uploaded: you get a text and a file to hand over.'}</span></li>
    </ol><button class="rk-link" data-act="help" title="Every tool, gesture and shortcut">All tools and shortcuts</button>`;
  els.coach.hidden = false;
}

const growText = (t) => { t.style.height = ''; if (t.scrollHeight > t.offsetHeight) t.style.height = `${t.scrollHeight + 2}px`; };
function renderPanel() {
  const o = opt(S.cur);
  $('[data-panel="history"]', els.panel).hidden = !historyList().length;
  if (S.panel === 'history' && !historyList().length) S.panel = 'feedback';
  $$('[data-panel]', els.panel).forEach((b) => { b.setAttribute('aria-selected', b.dataset.panel === S.panel); b.tabIndex = b.dataset.panel === S.panel ? 0 : -1; });
  els.pbody.setAttribute('aria-labelledby', 'rk-t-' + S.panel);
  keepPlace(els.pbody, () => {
    els.pbody.innerHTML = S.panel === 'tweak' ? tweakPanel(o) : S.panel === 'history' ? historyPanel() : feedbackPanel(o);
    for (const x of $$('h3,h4', els.pbody)) x.setAttribute('aria-level', 2); // right under the page's title
    if (active?.dataset?.ck && !els.pbody.contains(active)) $(ckBtn(active.dataset.ck, active.dataset.v), els.pbody)?.focus({ preventScroll: true }); // a colleague's notes came in while you go through the checklist
  $$('textarea[data-mlabel]', els.pbody).forEach(growText);
  });
  edBar(o);
  applyFind();
  renderSendState();
}

function toPart(sel) { // a part of the panel, brought to its top
  const el = $(sel, els.pbody);
  if (!el) return;
  if (narrow() && els.root.dataset.sheet === 'peek') setSheet('half');
  els.pbody.scrollTop += el.getBoundingClientRect().top - els.pbody.getBoundingClientRect().top;
}
function focusFind() {
  if (S.panel !== 'tweak') { S.panel = 'tweak'; renderPanel(); }
  if (S.fold && !narrow()) setFold(false);
  if (narrow() && els.root.dataset.sheet === 'peek') setSheet('half');
  const i = $('[data-find]', els.pbody);
  if (i) { i.focus(); i.select(); }
}
function findWords() { return String(S.find || '').toLowerCase().split(/\s+/).filter(Boolean); }
function findMatch(k, words = findWords()) {
  const d = cfg.tokens[k] || {};
  const hay = [d.label, d.hint, d.group, k, k.replace(/-/g, ' ')].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/* Quick variations: three versions near the option in focus, each moving a few values a small step. Made on the page, no agent. */
const VARY_TYPES = ['number', 'px', 'color', 'bool', 'select'];
function varyKeys() { return tokDefs().filter(([k, d]) => VARY_TYPES.includes(d.type) && !(d.type === 'select' && (d.options || []).length < 2) && findMatch(k)).map(([k]) => k); }
function hexHsl(hex) {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex).trim()); if (!m) return null;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dd = mx - mn;
  let h = 0, sat = 0;
  if (dd) { sat = dd / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4; h *= 60; }
  return { h: (h + 360) % 360, s: sat * 100, l: l * 100, a: m[2] || '' };
}
function hslHex({ h, s: sa, l, a }) {
  sa = clamp(sa, 0, 100) / 100; l = clamp(l, 0, 100) / 100; h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * sa, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('') + (a || '');
}
function rngOf(seed) { let x = (seed >>> 0) || 1; return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296; }
function varyStep(k, v, r) {
  const d = cfg.tokens[k], sign = r() < 0.5 ? -1 : 1;
  if (d.type === 'number' || d.type === 'px') {
    const min = d.min ?? -Infinity, max = d.max ?? Infinity, step = d.step || (d.type === 'px' ? 1 : 0.01);
    const span = isFinite(max - min) ? max - min : Math.max(Math.abs(+v) * 2, step * 20);
    const snap = (x) => +(Math.round(x / step) * step).toFixed(6);
    let to = snap(+v + sign * span * (0.05 + 0.09 * r()));
    if (to === +v) to = snap(+v + sign * step);
    to = clamp(to, min, max);
    if (to === +v) to = clamp(snap(+v - sign * Math.max(step, span * 0.06)), min, max);
    return to;
  }
  if (d.type === 'color') {
    const c = hexHsl(v); if (!c) return v;
    const grey = c.s < 8;
    return hslHex({ h: c.h + (grey ? 0 : sign * (8 + 16 * r())), s: c.s + (grey ? 0 : (r() - 0.5) * 18), l: c.l + (c.l < 15 ? 1 : c.l > 85 ? -1 : r() < 0.5 ? -1 : 1) * (3 + 7 * r()), a: c.a });
  }
  if (d.type === 'bool') return !v;
  if (d.type === 'select') {
    const vals = (d.options || []).map(optVal), i = vals.findIndex((x) => String(x) === String(v));
    return vals[clamp(i + sign, 0, vals.length - 1)] === v ? vals[clamp(i - sign, 0, vals.length - 1)] : vals[clamp(i + sign, 0, vals.length - 1)];
  }
  return v;
}
function vary(src = opt(S.cur)) {
  const keys = varyKeys();
  if (!src || !keys.length) return toast(S.find ? 'No value your search shows can be varied' : 'This page has no values to vary');
  const r = rngOf((S.varySeed = (S.varySeed || 0) + 1) * 7919 + keys.length * 31 + S.opts.length);
  const soft = keys.filter((k) => cfg.tokens[k].type !== 'bool' && cfg.tokens[k].type !== 'select');
  const pool = soft.length ? soft : keys, n = Math.min(pool.length, Math.max(2, Math.ceil(pool.length / 3)));
  pushUndo();
  const made = [], fam = `fam-${(S.seq || 0) + 1}`;
  // Focused A, B, C; three more from any of them go on with D, E, F
  const stem = ((src.fam && /^(.+) [A-Z]$/.exec(src.label)?.[1]) || src.label).slice(0, 38);
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((c) => !S.opts.some((o) => o.label === `${stem} ${c}`));
  for (let i = 0; i < 3; i++) {
    const order = pool.slice();
    for (let j = order.length - 1; j > 0; j--) { const q = Math.floor(r() * (j + 1)); [order[j], order[q]] = [order[q], order[j]]; }
    const pick = order.slice(0, n);
    if (soft.length < keys.length && r() < 0.35) pick.push(keys.filter((k) => !soft.includes(k))[Math.floor(r() * (keys.length - soft.length))]);
    const tokens = { ...src.tokens }, moved = [];
    for (const k of pick) { const to = varyStep(k, src.tokens[k], r); if (!same(to, src.tokens[k])) { tokens[k] = to; moved.push(k); } }
    if (!moved.length) continue;
    S.seq = (S.seq || 0) + 1;
    const o = { ...clone(src), id: `mine-${S.seq}`, label: `${stem} ${letters[i] || S.seq}`, mine: true, fam, guest: undefined, from: src.from || src.id, real: undefined, tokens,
      summary: `Near ${src.label}: ${moved.map((k) => `${cfg.tokens[k].label} ${tokVal(k, src.tokens[k])} → ${tokVal(k, tokens[k])}`).join(', ')}` };
    if (!src.mine) o.base = { ...src.base };
    S.opts.push(o); made.push(o);
  }
  if (!made.length) return toast('Nothing could move');
  S.cur = made[0].id;
  if (!narrow()) S.view = 'grid';
  renderAll(); changed(); toFrame(S.cur);
  toast(`${made.length} versions near ${src.label}${S.find ? ', moving only the values your search shows' : ''}. ${coarse() ? 'Swipe' : 'Click'} through them, then “Keep only this one”.`);
}
const toFrame = (id) => $(`.rk-frame[data-opt="${cssEsc(id)}"]`, els.stages)?.scrollIntoView?.({ block: 'start' }); // new versions come last: bring them into sight
const famOf = (o) => (o?.fam ? S.opts.filter((x) => x.fam === o.fam) : []);
function keepOne(o) { // of the versions made together, this one stays
  const gone = famOf(o).filter((x) => x !== o); if (!gone.length) return;
  pushUndo();
  S.opts = S.opts.filter((x) => !gone.includes(x)); S.marks = S.marks.filter((m) => !gone.some((x) => x.id === m.opt));
  if (gone.some((x) => x.id === S.pick)) S.pick = null;
  if (gone.some((x) => x.id === S.cmp)) S.cmp = baseline().id;
  delete o.fam;
  renderAll(); changed(); toFrame(o.id);
  toast(`${o.label} stays, the other ${gone.length === 1 ? 'one is' : `${gone.length} are`} gone`, 5000, ['Undo', () => undo()]);
}

/* Pick by elimination: two options side by side, keep the better one, the next comes in, until one is left. It becomes the pick. */
function duelStart() {
  if (S.opts.filter((o) => !o.guest).length < 3) return toast('Two options: just pick one');
  timingEnd();
  const order = S.opts.filter((o) => !o.guest).map((o) => o.id);
  const first = S.pick && order.includes(S.pick) ? S.pick : order[0];
  S.duel = { was: { view: S.view, cur: S.cur, cmp: S.cmp }, champ: first, queue: order.filter((x) => x !== first), beat: [], ties: 0, tied: {}, n: order.length };
  duelShow();
}
function duelShow() {
  const D = S.duel, next = D.queue[0];
  S.view = 'side'; S.cmp = D.champ; S.cur = next;
  const round = D.n - D.queue.length, of = D.n - 1;
  const L = opt(D.champ), R = opt(next);
  const first = els.duel.hidden;
  keepPlace(els.duel, () => { els.duel.innerHTML = `<span class="rk-duelq"><b>Which is better?</b> <small>${round} of ${of}</small></span>
    <button class="rk-btn" data-act="duel-l" title="Keep ${esc(L.label)} (←)">${ico('stepb')}${esc(L.label)}</button>
    <button class="rk-btn" data-act="duel-tie" title="Too close to call: see the other one again later (=)">Too close</button>
    <button class="rk-btn" data-act="duel-r" title="Keep ${esc(R.label)} (→)">${esc(R.label)}${ico('stepf')}</button>
    <button class="rk-x" data-act="duel" title="Stop (Esc)" aria-label="Stop">×</button>`; });
  els.duel.hidden = false;
  els.root.classList.add('rk-dueling');
  ask(els.duel, first);
  renderAll();
}
function duelChoose(side) {
  const D = S.duel; if (!D) return;
  const next = D.queue.shift();
  if (side === 'tie') {
    D.ties++;
    if (!D.tied[next]) { D.tied[next] = 1; D.queue.push(next); D.n++; } // it comes back once, after the others
    else D.beat.push(next); // twice too close: the one standing stays
  } else if (side === 'l') D.beat.push(next);
  else { D.beat.push(D.champ); D.champ = next; }
  if (!D.queue.length) return duelEnd(true);
  duelShow();
}
function duelEnd(done) {
  const D = S.duel; if (!D) return;
  const had = els.duel.contains(document.activeElement);
  S.duel = null; els.duel.hidden = true; els.duel.innerHTML = ''; els.root.classList.remove('rk-dueling');
  Object.assign(S, { view: D.was.view, cmp: opt(D.was.cmp) ? D.was.cmp : S.opts[0].id });
  if (done) {
    S.pick = D.champ; S.cur = D.champ;
    S.duelLog = { win: D.champ, beat: [...new Set(D.beat)], ties: D.ties };
    if (blinded()) { S.blindPick = S.pick; showNames(); }
  } else S.cur = opt(D.was.cur) ? D.was.cur : S.cur;
  renderAll(); leave(els.duel, had);
  if (done) { changed(); toast(`${opt(D.champ).label} is your pick. It beat ${[...new Set(D.beat)].map((x) => opt(x)?.label).filter(Boolean).join(', ')}.`); }
}

/* Find any value: words typed in Tweak's box keep only the values whose name, group, hint or key holds all of them. */
function applyFind() {
  const box = $('.rk-find', els.pbody);
  if (!box) return;
  const words = findWords();
  let n = 0, all = 0;
  for (const sec of $$('.rk-tsec', els.pbody)) {
    let any = false;
    for (const row of $$('.rk-tok', sec)) {
      all++;
      const ok = findMatch($('[data-k]', row)?.dataset.k || '', words);
      row.hidden = !ok; if (ok) { n++; any = true; }
    }
    sec.hidden = !any;
  }
  for (const el of $$('.rk-mix, .rk-since', els.pbody)) el.hidden = !!words.length;
  $('small', box).textContent = words.length ? (n ? `${n} of ${all}` : 'No value has that name') : '';
}

const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/* Ways to explore: each entry with what it does under its name, since the names alone say little to someone new here. */
function waysMenu(o) {
  const has = tokDefs().some(([, d]) => d.type !== 'image'), base = baseline().label, chg = proposalChanges(o), rows = mixGroups();
  const way = (attrs, icon, name, what, key, tip, end = '') => flyRow(attrs, icon, name, key, tip, end).replace('</span>', `<em>${esc(what)}</em></span>`);
  flyOf('ways').innerHTML = [
    chg.length && way('data-act="accept"', 'tick', 'Go through each change', `Say yes or no to what ${o.label} changes from ${base}, one value at a time`, '', `Accept (Y) or reject (N) each change. The ones you accept make a version of your own, your pick, so only they are built`, `<small>${chg.length}</small>`),
    S.opts.length > 1 && has && way('data-act="vals" class="rk-valsbtn"', 'table', 'Every value side by side', 'A table of all the options. Press a value to use it here', 'T', 'A table of every value in every option (T)'),
    mixProps().length > 1 && rows.length > 1 && way('data-act="mix"', 'grid', 'Mix and match', `${upper(rows[0][0].toLowerCase())} from one option, ${rows[1][0].toLowerCase()} from another`, '', 'Take each group of values from the option that does it best'),
    varyKeys().length && way('data-act="vary"', 'vary', 'Three variations near this', S.find ? 'New versions that move only the values your search shows' : `New versions, each a small step away from ${o.label}`, 'I', `Three versions near this one, each moving a few values a small step (I)`),
  ].filter(Boolean).join('');
  return !!flyOf('ways').firstElementChild;
}
/* Your changes to the option in front, under the panel's list: it stays in sight and moves nothing above it when it comes. */
function editCount(o) { return tokDefs().filter(([k]) => !same(o.tokens[k], o.base[k])).length + Object.keys(o.layout || {}).length; }
function edBar(o = opt(S.cur)) {
  const n = S.panel === 'tweak' && !S.accept && o ? editCount(o) : 0;
  els.edbar.hidden = !n;
  if (!n) { els.edbar.innerHTML = ''; return; }
  const words = `<b>${n}</b> ${n === 1 ? 'change' : 'changes'}`;
  if (els.edbar.dataset.opt === o.id && els.edbar.firstElementChild) { els.edbar.firstElementChild.innerHTML = words; return; }
  els.edbar.dataset.opt = o.id;
  els.edbar.innerHTML = `<span title="What you changed on ${esc(o.label)} goes with your feedback">${words}</span><button class="rk-btn rk-holdown" data-holdown title="Press and hold to see ${esc(o.label)} as it was before your changes${coarse() ? '' : ' (Shift + Space)'}">${ico('hold')}Hold to see before</button><button class="rk-btn" data-act="reset-opt" title="Undo all your changes to ${esc(o.label)}">${ico('undo')}Reset</button>`;
}
function moveSection(o) {
  const parts = need.move ? templateParts(o) : [], edited = Object.keys(o.layout);
  if (!parts.length || (S.tool !== 'move' && !edited.length)) return ''; // the Move tool's own controls: only with it in hand, or once something moved
  const sel = S.sel?.opt === o.id ? S.sel.part : null, named = (n) => parts.find((p) => p.name === n)?.label || n;
  let h = `<div class="rk-sec rk-movesec"><h4>${sel ? `Move: ${esc(named(sel))}` : 'Move parts'}</h4>`;
  if (!sel) h += `<p class="rk-hint">${S.tool !== 'move' ? 'Pick the Move tool to change these.' : coarse() ? 'Drag any outlined part on the picture, or choose one here.' : 'Drag any outlined part on the picture, or choose one here. Shift keeps it straight.'}</p>`;
  else {
    const L = o.layout[sel] || {}, src = parts.find((p) => p.name === sel)?.src;
    if (src) h += `<p class="rk-where" title="Where this part lives in the project">${ico('pin')}<code>${esc(src)}</code></p>`;
    h += `<p class="rk-hint">${coarse() ? 'Drag it, or nudge it here. Tap it again to take its group.' : 'Drag it, or press the arrow keys. Click it again to take its group.'}</p>
      <div class="rk-nudge" role="group" aria-label="Nudge">
        <button class="rk-icon" data-nudge="0,-1" aria-label="Up" title="Move the part up by one step">↑</button>
        <button class="rk-icon" data-nudge="-1,0" aria-label="Left" title="Move the part left by one step">←</button>
        <button class="rk-icon rk-nstep" data-act="nstep" title="Step size: click to change how far one move goes">${S.nstep}px</button>
        <button class="rk-icon" data-nudge="1,0" aria-label="Right" title="Move the part right by one step">→</button>
        <button class="rk-icon" data-nudge="0,1" aria-label="Down" title="Move the part down by one step">↓</button>
        <button class="rk-icon" data-nscale="-1" aria-label="Smaller" title="Make the part smaller">−</button>
        <button class="rk-icon" data-nscale="1" aria-label="Bigger" title="Make the part bigger">+</button>
      </div>
      <label class="rk-row"><span>Left / right</span><span class="rk-nbox"><input type="number" data-lay="dx" value="${L.dx || 0}" step="1"><small>px</small></span></label>
      <label class="rk-row"><span>Up / down</span><span class="rk-nbox"><input type="number" data-lay="dy" value="${L.dy || 0}" step="1"><small>px</small></span></label>
      <label class="rk-row"><span>Size</span><input type="range" class="rk-range" data-lay="s" min="0.3" max="2.5" step="0.05" value="${L.s || 1}" style="${fillOf(L.s || 1, 0.3, 2.5, 1)}"><output>${r2(L.s || 1)}×</output></label>
      <div class="rk-row"><span title="Where it comes among its neighbors">Order</span><div class="rk-btns"><button class="rk-btn" data-lay-act="earlier" title="Put it before the part that is before it now">Earlier</button><button class="rk-btn" data-lay-act="later" title="Put it after the part that is after it now">Later</button></div></div>
      <div class="rk-btns"><button class="rk-btn" data-lay-act="hide" title="${L.hide ? 'Show this part again' : 'Take this part off the picture'}">${L.hide ? 'Show it' : 'Hide it'}</button>${o.layout[sel] ? `<button class="rk-btn" data-lay-act="reset" title="Put this part back where it was">${ico('undo')}Put it back</button>` : ''}</div>`;
  }
  if (S.tool === 'move' && parts.length > 1) {
    const few = parts.slice(0, 24);
    h += `<div class="rk-parts" role="group" aria-label="Parts">${few.map((p) => `<button class="rk-chip" data-selpart="${esc(p.name)}" aria-pressed="${p.name === sel}" title="${esc(o.layout[p.name] ? layoutWords(o.layout[p.name]) : `Move ${p.label || p.name}`)}">${esc(p.label || p.name)}${o.layout[p.name] ? ' •' : ''}</button>`).join('')}</div>`;
  }
  if (edited.length) h += `<ul class="rk-list">${edited.map((p) => `<li><button class="rk-link" data-selpart="${esc(p)}">${esc(named(p))}</button><span>${esc(layoutWords(o.layout[p]))}</span></li>`).join('')}</ul>`;
  return h + `</div>`;
}

function tweakPanel(o) {
  const groups = {};
  for (const [k, d] of tokDefs()) if (d.type !== 'image') (groups[d.group] ||= []).push([k, d]);
  const all = Object.values(groups).flat(), has = all.length > 0, from = o.from ? esc(opt(o.from)?.label || o.from) : '', kin = famOf(o);
  let html = `${S.tool === 'move' ? moveSection(o) : ''}<div class="rk-sec rk-about">${o.mine
    ? `<h3 class="rk-nameline"><input data-act-input="rename" value="${esc(o.label)}" maxlength="40" aria-label="Name of your version" title="Click to give your version a name">${ico('pen')}${from ? `<small>from ${from}</small>` : ''}</h3>`
    : `<h3>${esc(o.label)}${from ? ` <small>from ${from}</small>` : ''}</h3>`}`;
  const near = o.fam && /^Near /.test(o.summary) && tokDefs().filter(([k]) => !same(o.tokens[k], o.base[k])).map(([, d]) => d.label);
  if (near?.length) html += `<p>A small step from ${from} in ${esc(andList(near.length > 6 ? [...near.slice(0, 5), `${near.length - 5} more`] : near))}.</p>`;
  else if (o.summary) html += `<p>${esc(o.summary)}</p>`;
  if (!has) html += `<p class="rk-hint">Nothing to change on this page. Pick, rate and note in Feedback.</p>`;
  if (kin.length > 1) html += `<p class="rk-setline"><span>${kin.indexOf(o) + 1} of ${kin.length}<i> made together</i></span><button class="rk-btn" data-act="keep-one" title="${esc(o.label)} stays, the other ${kin.length - 1} go. Undo brings them back">${ico('tick')}Keep only this one</button></p>`;
  const ways = waysMenu(o);
  if (S.accept) html += `<p class="rk-hint">Say yes or no to each change in the bar under the picture. What you accept stays here.</p></div>`;
  else html += `<div class="rk-btns rk-vers">
    ${has || need.move ? `<button class="rk-btn" data-act="dup" title="Copy ${esc(o.label)} so you can change it and send it as your own. ${esc(o.label)} stays as it is">${ico('plus')}${o.mine ? 'Copy it' : 'Make my version'}</button>` : ''}
    ${ways ? `<button class="rk-btn" data-fly="ways" aria-haspopup="true" aria-expanded="false" title="Go through the changes one by one, see every value in a table, mix options, or get three variations">Ways to explore${ico('down')}</button>` : ''}
    ${o.mine ? `<button class="rk-btn rk-danger" data-act="del-opt" title="Delete ${esc(o.label)}. Undo brings it back">Delete</button>` : ''}</div></div>`;
  html += changesSection(o) + mixSection(o, groups);
  if (all.length >= 8) html += `<div class="rk-find"><input type="search" data-find value="${esc(S.find || '')}" placeholder="Find a value" aria-label="Find a value" title="Type part of a name to show only those values (/). Enter goes to the first one" autocomplete="off" spellcheck="false"><small></small></div>`;
  // the names take the room the longest one needs and no more, the sliders get the rest
  const long = Math.max(0, ...all.map(([, d]) => Math.min(16, String(d.label).length))), nm = clamp(Math.round(long * 7.2) + 4, 56, 112);
  for (const [g, list] of Object.entries(groups)) {
    html += `<div class="rk-sec rk-tsec" data-tgroup="${esc(g)}" style="--rk-nm:${nm}px"><h4>${esc(g)}</h4>`;
    for (const [k, d] of list) html += tokenRow(o, k, d);
    html += `</div>`;
  }
  if (S.tool !== 'move') html += moveSection(o);
  if (caps.sample) html += `<div class="rk-sec"><h4>Ask Claude for a variant</h4><form class="rk-ask" data-form="ask"><input placeholder="Warmer, higher contrast, less clutter…" maxlength="300" data-ask><button class="rk-btn">${ico('spark')}Make it</button></form><p class="rk-hint">Starts from ${esc(o.label)} and only changes the values above.</p></div>`;
  return html;
}

// Mix and match: one row for each group of values, one column for each proposal. A cell is on when this option's
// values for that group are the same as that proposal's, so it needs no state of its own and stays right after any tweak.
const mixProps = () => S.opts.filter((x) => !x.mine && !x.guest);
function groupMatches(o, keys) { return mixProps().filter((x) => keys.every((k) => same(o.tokens[k], x.tokens[k]))).map((x) => x.id); }
function mixGroups(groups) {
  return Object.entries(groups || tokDefs().reduce((a, [k, d]) => (d.type !== 'image' && (a[d.group] ||= []).push([k, d]), a), {}))
    .map(([g, list]) => [g, list.map(([k]) => k)]).filter(([, keys]) => keys.length);
}
function mixSection(o, groups) {
  const props = mixProps(), rows = mixGroups(groups);
  if (!S.mixOpen || props.length < 2 || rows.length < 2) return '';
  const dots = (x, keys) => keys.filter((k) => cfg.tokens[k].type === 'color').slice(0, 3).map((k) => `<i style="background:${esc(String(x.tokens[k]).slice(0, 7))}"></i>`).join('');
  let h = `<div class="rk-sec rk-mix"><header><h4>Mix and match</h4><button class="rk-x" data-act="mix" aria-label="Close" title="Close">×</button></header><p class="rk-hint">Press a cell to take that group from that option.${o.mine ? '' : ` It goes into a version of your own, so ${esc(o.label)} stays as it is.`}</p><table class="rk-mixt"><thead><tr><th></th>${props.map((x) => `<th title="${esc(x.label)}"><span>${esc(x.label)}</span></th>`).join('')}</tr></thead><tbody>`;
  for (const [g, keys] of rows) {
    const on = groupMatches(o, keys);
    h += `<tr><th>${esc(g)}</th>${props.map((x) => { const p = on.includes(x.id); return `<td><button class="rk-mixc${p ? ' rk-on' : ''}" data-mix="${esc(x.id)}" data-group="${esc(g)}" aria-pressed="${p}" aria-label="${esc(g)} from ${esc(x.label)}" title="Use ${esc(g.toLowerCase())} from ${esc(x.label)}">${dots(x, keys) || '<b></b>'}</button></td>`; }).join('')}</tr>`;
  }
  return h + `</tbody></table></div>`;
}
/** For my versions: which proposal each group came from, when it matches exactly one, and the version mixes at least two. */
function mixOf(o) {
  if (!o?.mine) return null;
  const out = {};
  for (const [g, keys] of mixGroups()) { const m = groupMatches(o, keys); if (m.length === 1) out[g] = m[0]; }
  return new Set(Object.values(out)).size > 1 ? out : null;
}
/** o itself when it is my version; otherwise a new version of mine copied from it, put in focus. Call pushUndo first. */
function ownVersion(o, name) {
  if (o.mine) return o;
  S.seq = (S.seq || 0) + 1;
  const t = { ...clone(o), id: `mine-${S.seq}`, label: `${name} ${S.seq}`, mine: true, guest: undefined, from: o.from || o.id, summary: '', real: undefined, base: { ...o.base } };
  S.opts.push(t); S.cur = t.id;
  return t;
}
function mixInto(o, srcId, g) {
  const src = opt(srcId); if (!src) return;
  pushUndo();
  const t = ownVersion(o, 'My mix');
  for (const [k, def] of tokDefs()) if (def.group === g && def.type !== 'image') t.tokens[k] = src.tokens[k];
  if (t === o) { updateTokensLive(t); renderPanel(); } else renderAll();
  changed();
  toast(t === o ? `${g} from ${src.label}` : `${t.label} starts from ${o.label}, with ${g.toLowerCase()} from ${src.label}`);
}

/* Every value side by side: a row for each value, a column for each option, the one in focus marked. A cell that
   differs from the baseline is tinted; a tap takes that value into the option in focus (into a version of your own
   when it is a proposal). Rows where every option agrees are folded away until "Show all". */
function valsTable() {
  const o = opt(S.cur), cols = S.opts, base = baseline(), groups = {};
  for (const [k, d] of tokDefs()) if (d.type !== 'image' && k in o.tokens) (groups[d.group] ||= []).push([k, d]);
  const differs = (k) => cols.some((x) => !same(x.tokens[k], cols[0].tokens[k]));
  const all = !!S.valsAll, cell = (x, k, d) => {
    const v = x.tokens[k], see = d.type === 'color' && /^#[0-9a-f]{8}$/i.test(v), txt = see ? v.slice(0, 7) : tokVal(k, v), unit = d.unit && d.type !== 'select' ? unitText(d.unit) : '';
    const sw = d.type === 'color' ? `<i style="background:${esc(String(v).slice(0, 7))}"></i>` : '';
    const mine = x.id === o.id, eq = same(v, o.tokens[k]);
    return `<td class="${mine ? 'rk-vcur' : ''}${same(v, base.tokens[k]) || blinded() ? '' : ' rk-vdiff'}"><button data-take="${esc(x.id)}" data-tk="${esc(k)}"${mine || eq ? ' disabled' : ''} title="${mine ? `${esc(d.label)} in ${esc(x.label)}` : eq ? `Same as ${esc(o.label)}` : `Use ${esc(x.label)}'s ${esc(d.label.toLowerCase())} in ${esc(o.label)}`}">${sw}${esc(d.type === 'bool' ? (v ? 'on' : 'off') : txt)}${unit ? ` <small>${esc(unit)}</small>` : ''}${see ? ` <small title="Opacity">${pctOf(v)}%</small>` : ''}</button></td>`;
  };
  let rows = '', hidden = 0;
  for (const [g, list] of Object.entries(groups)) {
    const shown = list.filter(([k]) => all || differs(k));
    hidden += list.length - shown.length;
    if (!shown.length) continue;
    rows += `<tr class="rk-vgrp"><th colspan="${cols.length + 1}"><span>${esc(g)}</span></th></tr>`;
    for (const [k, d] of shown) rows += `<tr><th title="${esc(d.hint || d.label)}">${esc(d.label)}</th>${cols.map((x) => cell(x, k, d)).join('')}</tr>`;
  }
  return `<div class="rk-helpcard rk-valscard"><header><b>Every value side by side</b><button class="rk-x" data-act="vals" aria-label="Close" title="Close">×</button></header>
    <p class="rk-hint">${blinded() ? '' : `Tinted values differ from ${esc(base.label)}. `}Press one to use it in ${esc(o.label)}${o.mine ? '' : ', as a version of your own'}.</p>
    <div class="rk-vscroll"><table class="rk-valt"><thead><tr><th aria-label="Value"></th>${cols.map((x, i) => `<th class="${x.id === o.id ? 'rk-vcur' : ''}"><button data-opt-vals="${esc(x.id)}" title="Look at ${esc(x.label)}">${i + 1} ${esc(x.label)}</button></th>`).join('')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${cols.length + 1}" class="rk-hint">Every option has the same values.</td></tr>`}</tbody></table></div>
    ${hidden || all ? `<button class="rk-btn" data-act="vals-all" title="${all ? 'Only show the values that differ between options' : 'Also show the values every option shares'}">${all ? 'Only what differs' : `Show all (${hidden} more the same everywhere)`}</button>` : ''}</div>`;
}
function toggleVals(force) {
  const show = force ?? els.vals.hidden;
  if (show) els.vals.innerHTML = valsTable();
  dialog(els.vals, show, '.rk-x');
  if (!show) return;
  // more options than fit: the one you are on comes into sight, beside the names
  const box = $('.rk-vscroll', els.vals), at = $('thead .rk-vcur', box), names = $('thead th', box);
  const l = at ? at.getBoundingClientRect() : null;
  if (l && l.right > box.getBoundingClientRect().right) box.scrollLeft = l.left - names.getBoundingClientRect().right;
}
function takeValue(srcId, k) {
  const src = opt(srcId), o = opt(S.cur); if (!src || !o || same(src.tokens[k], o.tokens[k])) return;
  pushUndo();
  const t = ownVersion(o, 'My version');
  t.tokens[k] = src.tokens[k];
  if (t === o) { updateTokensLive(t); renderPanel(); } else renderAll();
  changed();
  keepPlace(els.vals, () => { els.vals.innerHTML = valsTable(); });
  toast(`${cfg.tokens[k].label} from ${src.label}${t === o ? '' : `, in ${t.label}`}`);
}

function changesSection(o) {
  if (!hasChanges(o) && !o.isNew) return '';
  const r = prevRound();
  let h = `<div class="rk-sec rk-since"><h4>${o.isNew ? 'New this round' : `Changed since round ${r}`}</h4>`;
  if (o.changes.length) h += `<ul class="rk-changes">${o.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
  const diffs = Object.entries(o.was || {}).filter(([k, v]) => !same(v, o.base[k]));
  if (diffs.length) h += `<p class="rk-hint">${diffs.map(([k, v]) => `${esc(cfg.tokens[k].label)} ${esc(tokVal(k, v))} → ${esc(tokVal(k, o.base[k]))}`).join(' · ')}</p>`;
  if (o.was) h += `<p class="rk-hint">${coarse() ? 'Press and hold' : 'Hold B, or press and hold'} “Hold for round ${r}” on the picture to see the old values.</p>`;
  return h + `</div>`;
}

// how many characters the number box needs for the longest value a token can hold ("12000", "-0.25")
function numChars(d, v) {
  const min = d.min ?? 0, max = d.max ?? (d.type === 'px' ? 100 : 2), step = d.step ?? (d.type === 'px' ? 1 : 0.05);
  const dec = (String(step).split('.')[1] || '').length;
  return Math.max(...[min, max, v].map((x) => (Number.isFinite(+x) ? (+x).toFixed(dec).length : 0)));
}
const numRowsOf = (o) => tokDefs().filter(([kk, x]) =>
  x && (x.type === 'number' || x.type === 'px') && kk in o.tokens);
const limits = (d) => ({ min: d.min ?? 0, max: d.max ?? (d.type === 'px' ? 100 : 2), step: d.step ?? (d.type === 'px' ? 1 : 0.05) });
// how far a slider is filled, and where it started: a small tick on the track
const fillOf = (v, min, max, was) => { const at = (x) => +clamp((+x - min) / ((max - min) || 1), 0, 1).toFixed(4) || 0; return `--p:${at(v)};--b:${at(was)}`; };
const pctOf = (v) => Math.round(alphaOf(v) / 2.55);
function tokenRow(o, k, d) {
  const v = o.tokens[k], ch = !same(v, o.base[k]), name = esc(d.label);
  const was = o.was && k in o.was && !same(o.was[k], o.base[k]) ? `<small class="rk-was" title="Round ${prevRound()} value">was ${esc(tokVal(k, o.was[k]))}</small>` : '';
  let ctl = '', tool = '', more = '', kind = d.type;
  if (d.type === 'color') {
    ctl = `<input type="color" data-k="${esc(k)}" value="${esc(String(v).slice(0, 7))}" aria-label="${name}"><input class="rk-hex" data-k="${esc(k)}" data-hex value="${esc(hexShown(d, v))}" maxlength="9"${hexShown(d, v).length > 7 ? ' style="width:calc(9ch + 14px)"' : ''} spellcheck="false" autocomplete="off" aria-label="${name}, as a hex color">`;
    if (d.alpha) more = `<div class="rk-alpha"><span>Opacity</span><input type="range" class="rk-range" data-k="${esc(k)}" data-alpha min="0" max="255" value="${alphaOf(v)}" style="${fillOf(alphaOf(v), 0, 255, alphaOf(o.base[k]))}" aria-label="${name}, opacity"><output>${pctOf(v)}%</output></div>`;
    ctl += `<button class="rk-dropper${picking === k ? ' rk-on' : ''}" data-pickcolor="${esc(k)}" title="Take this color from the picture" aria-label="Take ${name} from the picture">${ico('dropper')}</button>`;
  } else if (d.type === 'px' || d.type === 'number') {
    kind = 'num';
    const { min, max, step } = limits(d);
    // the number box is as wide as the longest value it can hold ("12000", "-0.25"), so no digit is cut off; every
    // number row in the panel shares the widest box, with room for the longest unit, so the sliders line up
    const kin = numRowsOf(o), chars = Math.max(3, numChars(d, v), ...kin.map(([kk, x]) => numChars(x, o.tokens[kk])));
    const unit = unitText(d.unit), units = Math.max(unit.length, ...kin.map(([, x]) => Math.min(5, unitText(x.unit).length)));
    ctl = `<input type="range" class="rk-range" data-k="${esc(k)}" min="${min}" max="${max}" step="${step}" value="${esc(v)}" style="${fillOf(v, min, max, o.base[k])}" aria-label="${name}">`
      + `<span class="rk-nbox" style="width:calc(${chars}ch + ${units ? 16 + units * 7 : 14}px)"><input type="number" class="rk-num-in" data-k="${esc(k)}" min="${min}" max="${max}" step="${step}" value="${esc(v)}" aria-label="${name}${unit ? `, ${esc(unit)}` : ''}">${units ? `<small class="rk-unit">${esc(unit)}</small>` : ''}</span>`;
    tool = `<button class="rk-spread" data-spread="${esc(k)}" title="Try 3 values of ${name} side by side" aria-label="Try 3 values of ${name} side by side">×3</button>`;
  } else if (d.type === 'select') {
    ctl = `<select data-k="${esc(k)}" aria-label="${name}">${(d.options || []).map((x) => `<option value="${esc(optVal(x))}" ${same(optVal(x), v) ? 'selected' : ''}>${esc(optLabel(x))}</option>`).join('')}</select>`;
  } else if (d.type === 'bool') {
    ctl = `<input type="checkbox" class="rk-switch" data-k="${esc(k)}" ${v ? 'checked' : ''} aria-label="${name}">`;
  } else {
    ctl = `<input data-k="${esc(k)}" value="${esc(v)}" aria-label="${name}">`;
  }
  const reset = `<button class="rk-reset" data-reset="${esc(k)}" title="Back to ${esc(tokVal(k, o.base[k]))}" aria-label="Put ${name} back to ${esc(tokVal(k, o.base[k]))}"${ch ? '' : ' hidden'}>${ico('undo')}</button>`;
  return `<div class="rk-row rk-tok rk-t-${esc(kind)}${ch ? ' rk-changed' : ''}" data-tok="${esc(k)}"${d.hint ? ` title="${esc(d.hint)}"` : ''}><span>${name}${was}</span><div class="rk-ctl">${ctl}</div><div class="rk-acts">${tool}${reset}</div>${more}</div>`;
}
/* A value changed: its row follows in place. The list is not drawn again, so nothing moves under the pointer and the
   keyboard stays in the control it was in. `t` is the control in use while it is still being changed. */
function rowSync(row, o, t) {
  const k = row.dataset.tok, d = cfg.tokens[k], v = o.tokens[k], ch = !same(v, o.base[k]);
  for (const s of $$('[data-k]', row)) {
    const is = s.dataset.alpha != null ? alphaOf(v) : s.type === 'color' ? String(v).slice(0, 7) : 'hex' in s.dataset ? hexShown(d, v) : v;
    if (s.type === 'checkbox') s.checked = !!v;
    else if (s !== t && s.value !== String(is)) s.value = is;
    if (s.type === 'range') s.style.setProperty('--p', fillOf(is, +s.min, +s.max, 0).slice(4).split(';')[0]);
  }
  const pct = $('.rk-alpha output', row); if (pct) pct.textContent = `${pctOf(v)}%`;
  row.classList.toggle('rk-changed', ch);
  $('.rk-reset', row).hidden = !ch;
}
function tweakSync(o) { // a value settled: what else in Tweak follows it
  if (S.panel !== 'tweak' || $('.rk-tok', els.pbody)?.parentElement == null) return renderPanel();
  for (const row of $$('.rk-tok', els.pbody)) rowSync(row, o);
  const mix = $('.rk-mix', els.pbody); if (mix) mix.outerHTML = mixSection(o);
  waysMenu(o); edBar(o); renderSendState();
}
const hexShown = (d, v) => (d.alpha ? String(v).slice(0, 7) : String(v)); // the opacity has its own row
const same = (a, b) => a === b || String(a).toLowerCase() === String(b).toLowerCase();
const alphaOf = (v) => (/^#[0-9a-f]{8}$/i.test(v) ? parseInt(v.slice(7), 16) : 255);

function feedbackPanel(o) {
  const stars = (id) => [1, 2, 3, 4, 5].map((n) => { const at = S.ratings[id] || 0; return `<button class="rk-star${at >= n ? ' rk-lit' : ''}" role="radio" data-rate="${esc(id)}" data-n="${n}" aria-label="${n} star${n > 1 ? 's' : ''}" title="${n} of 5: how close it is" aria-checked="${at === n}" tabindex="${n === (at || 1) ? 0 : -1}">${at >= n ? '★' : '☆'}</button>`; }).join('');
  const news = newsSection() + lastRoundSection() + teamJump();
  let html = `<div class="rk-sec"><h4 class="rk-qhead">${cfg.question && narrow() ? askHtml() : S.opts.length > 1 ? 'Which one?' : 'How close is it?'}</h4><ul class="rk-rate">`;
  for (const x of S.opts) if (!x.guest) html += `<li${x.id === S.cur ? ' class="rk-cur"' : ''}><label title="Pick ${esc(x.label)} as the one to build on"><input type="radio" name="rk-pick" data-pick="${esc(x.id)}" ${S.pick === x.id ? 'checked' : ''}><span>${esc(x.label)}</span></label><span class="rk-stars" role="radiogroup" aria-label="Stars for ${esc(x.label)}">${stars(x.id)}</span></li>`;
  html += `</ul><p class="rk-hint">${S.opts.length > 1 ? 'Pick the one to build on. Stars say how close each one is.' : 'Five stars: it is there. Notes and marks say what to change.'}${blinded() ? ' Names are hidden until you pick.' : ''}${S.opts.length > 2 ? ` <button class="rk-link" data-act="duel" title="Two at a time, keep the better one until one is left (U)">Not sure? Pick by elimination</button>` : ''}</p>${blinded() ? '<button class="rk-btn" data-act="reveal" title="Show which option is which">Show the names</button>' : ''}</div>`;
  if (cfg.set) html = setSection() + (cfg.set.ask === 'pages' && S.opts.length > 1 ? html : '');
  html = keptNote() + news + html;
  const micBtn = (t) => (caps.dictation ? `<button class="rk-mic" data-mic="${t}" title="Dictate" aria-label="Dictate">${ico('mic')}</button>` : '');
  if (!cfg.set || (cfg.set.ask === 'pages' && S.opts.length > 1)) html += `<div class="rk-sec rk-about"><h3>${esc(o.label)}</h3>${o.summary ? `<p>${esc(o.summary)}</p>` : ''}${!blinded() && agentMsg.notes[o.id] ? `<p class="rk-reply rk-onote">${ico('reply')}<span><b>The answer on ${esc(o.label)}:</b> ${esc(replyText(agentMsg.notes[o.id]))}</span></p>` : ''}<div class="rk-ta"><textarea data-note="${esc(o.id)}" rows="3" aria-label="Notes on ${esc(o.label)}" title="Notes on ${esc(o.label)}" placeholder="What works on ${esc(o.label)}, what doesn't, what to try">${esc(S.notes[o.id] || '')}</textarea>${micBtn(o.id)}</div></div>`;
  html += printSection(o);
  html += timingRow(o);
  const ms = S.marks.filter((m) => m.opt === o.id);
  html += `<div class="rk-sec rk-markssec"><h4>On the picture</h4>${markFilters(o)}`;
  if (ms.length && filtering() && !ms.some((m) => markShown(m))) html += `<p class="rk-hint">None of your marks here match the filter.</p>`;
  html += ms.length
    ? `<ol class="rk-marklist">${ms.map((m) => { if (!markShown(m)) return ''; const no = markNo(m), rep = m.private ? '' : replyFor(m, no); return `<li${m.private ? ' class="rk-priv"' : ` value="${no}"`}><i style="background:${esc(m.color)}" role="img" aria-label="${meaning(m.color)}" title="${meaning(m.color)}"></i><b title="${m.private ? 'Private: only on this page in this browser' : ''}">${m.private ? ico('lock') : no}</b><span>${cfg.set && m.screen ? `<button class="rk-link" data-item="${esc(m.screen)}" title="Go to ${esc(setItem(m.screen).label)}">${esc(setItem(m.screen).label)}</button>` : m.width && cfg.widths && m.width !== S.width ? `<button class="rk-link" data-width="${m.width}" data-go="${esc(m.id)}" title="Made at ${esc(widthLabel(m.width))}: lay it out that wide">${m.width} px</button>` : Array.isArray(m.span) ? `<button class="rk-link" data-loopspan="${esc(m.id)}" title="Loop this stretch, ${esc(spanText(m.span))}">${esc(spanShort(m.span))}</button>` : m.t != null && !m.model ? `<button class="rk-link" data-seek="${m.t}" title="Go to this moment">${m.t}s</button>` : m.model ? modelLink('', m) : m.measure ? esc(measShort(m.measure)) : m.web ? webLink('', m) : `<span title="${esc(m.kind)}">${meaning(m.color) || esc(m.kind)}</span>`}</span><button class="rk-x" data-mdel="${esc(m.id)}" aria-label="Delete ${m.private ? 'this private note' : `note ${no}`}" title="Take this mark off">×</button><textarea data-mlabel="${esc(m.id)}" rows="1" placeholder="Add a note" aria-label="${esc(m.private ? 'Private note' : `Note ${no}`)}, ${meaning(m.color)} ${esc(m.kind)}" maxlength="300">${esc(m.label)}</textarea>${m.part && partSrc(opt(m.opt), m.part) ? `<p class="rk-where" title="Where this part lives in the game">${ico('pin')}<code>${esc(partSrc(opt(m.opt), m.part))}</code></p>` : ''}${m.measure ? `<p class="rk-where rk-measured">${ico('measure')}<span>${esc(measWords({ ...m.measure, options: Object.fromEntries(Object.entries(m.measure.options || {}).map(([k, v]) => [opt(k)?.label || k, v])) }))}</span></p>` : ''}${m.play ? `<p class="rk-played">${canReplay() ? `<button class="rk-chip" data-replay="${esc(m.id)}" title="Play these inputs again on every option">▶ Replay your input</button>` : ''}${clipFrames.has(m.id) && clipMime() ? `<button class="rk-chip" data-clip="${esc(m.id)}" ${clipBusy ? 'disabled' : ''} title="Save a video of what was on screen in those seconds, with the keys you held, as a file beside your feedback">${ico('film')}${clipBusy === m.id ? 'Making the clip…' : m.clipFile ? 'Save the clip again' : `Save clip (${clipSecs(m.id)} s)`}</button>` : ''}<span>${esc(playLine(m.play, 4))}</span>${m.clipFile ? `<small class="rk-clipname" title="Saved as a file: send it with your feedback">${esc(m.clipFile)}</small>` : ''}</p>` : ''}${markExtras(m)}${rep ? `<p class="rk-reply">${ico('reply')}<span>${esc(rep)}</span></p>` : ''}${m.private ? `<p class="rk-privnote">Private: only on this page in this browser. Not sent, not in your file, the summary or a live review.</p>` : threadHtml('', m)}</li>`; }).join('')}</ol>`
    : `<p class="rk-hint"><b>Note</b> pins a comment on the picture. <b>Draw</b> circles, points or writes on it.</p>`;
  html += `</div><div class="rk-sec"><h4>Overall</h4><div class="rk-ta"><textarea data-note="*" rows="3" aria-label="Notes on the whole question" title="Notes on the whole question" placeholder="Anything about the whole question">${esc(S.overall)}</textarea>${micBtn('*')}</div>${overallRecordings()}</div>`;
  html += answeredSection();
  html += othersSection(o);
  html += checkSection();
  if (cfg.set?.ask !== 'choose') html += approvalSection(); // keep, maybe and no are the decision there
  html += `<div class="rk-sec rk-out"><label class="rk-row rk-who"><span>Your name</span><input data-reviewer value="${esc(reviewerName())}" maxlength="40" placeholder="${watermarkOn() ? 'Your name goes across the pictures' : 'So they know whose it is'}"></label>${watermarkOn() ? `<p class="rk-hint rk-wmhint">This page marks your name and today's date across the pictures, the printed summary and saved clips. It discourages passing it on; it can't stop it.</p>` : ''}${setupRow()}
    <div class="rk-btns">${sessionAt() ? `<button class="rk-btn ${lastPage() ? 'rk-primary' : 'rk-nextp'}" data-act="send" title="${lastPage() ? 'Send your feedback on every page' : 'What you did here is kept. Go to the next page'}">${lastPage() ? ico('send') + 'Send all pages' : 'Next page →'}</button>` : `<button class="rk-btn rk-primary" data-act="send" title="Send your pick, stars, notes and marks">${ico('send')}Send feedback</button>`}<button class="rk-btn" data-fly="more" aria-haspopup="true" aria-expanded="false" title="Save it as a file, copy it, print a summary, open a colleague's file">Other ways${ico('down')}</button></div>
    <p class="rk-hint">${inSession() ? sessionAt() ? 'What you do here is kept. Send all, at the top, sends every page at once.' : 'This page is part of a review session: Send all sends every page at once. ' : ''}${sessionAt() ? '' : caps.db ? `Send saves it where ${esc(toWhom())} can read it.` : byPerson() ? `Send saves a small file. Give that file to ${esc(toWhom())}.` : 'Send copies a short text to paste in a chat and saves the same feedback as a file.'}</p>
    <details><summary title="See the text that will be sent">See the text that is sent</summary><pre class="rk-digest"></pre></details></div>`;
  queueMicrotask(seenSoon);
  queueMicrotask(() => {
    const det = $('.rk-out details', els.pbody);
    if (!det) return;
    const fill = () => { S.digestOpen = det.open; if (det.open) $('.rk-digest', det).innerHTML = blinded() ? 'It names the options, so it shows here once you pick.' : quoted(byPerson() ? plainText(feedback('draft')) : digest()); };
    det.open = !!S.digestOpen; fill();
    det.addEventListener('toggle', fill);
  });
  return html;
}

// What changed in this round: the card says it on the first visit; from then on it is one line that opens.
function newsSection() {
  if (blinded()) return '';
  const card = !!els.coach?.dataset.news && !els.coach.hidden, items = card ? [] : Array.isArray(cfg.changes) ? cfg.changes.map(String) : [];
  if (!items.length && !agentMsg.message) return '';
  const read = !!tryLS(() => localStorage.getItem(`rk:news:${cfg.review}:r${cfg.round}`)), r = +cfg.round > 1 ? ` for round ${esc(cfg.round)}` : '';
  let h = `<div class="rk-sec rk-since rk-plain">`;
  if (agentMsg.message) h += `<h4>From ${esc(toWhom())}${r}</h4><p class="rk-reply">${ico('reply')}<span>${esc(agentMsg.message)}</span></p>`;
  if (items.length) h += foldBox('since', `What changed${agentMsg.message ? '' : r}`, items.length, `<ul class="rk-changes">${items.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`, !read);
  return h + `</div>`;
}
// A part of the panel that folds to its title. It stays as you left it while the panel draws again.
const foldBox = (id, title, side, body, open) => `<details class="rk-foldbox" data-foldbox="${id}" ${S.folds?.[id] ?? open ? 'open' : ''}><summary>${ico('down')}<span>${title}</span>${side ? `<small>${side}</small>` : ''}</summary>${body}</details>`;

/* ---------- last round, closed by the agent; and the decision log. review.mjs builds both into the page. ---------- */
// cfg.lastRound = { round, items: [{ key: "c#3", option: "c", label: "Corners", what: "change arrow [hotbar]", said: "closer",
//   at: [0.4, 0.8], status: "done" | "question" | "wontdo" | "answered" | "open", reply: "Moved it." }] }
/* The reviewer's decision, in the words review tools use (Ziflow, Workfront Proof, Filestage): is this done, done with
   the notes taken in, or does it need another round? It tells the agent whether to apply and stop, or iterate. */
const APPROVAL = {
  __proto__: null,
  approved: ['Approved', 'Build the pick as it is. No new round.', 'APPROVED: build the pick as it is; no new round'],
  'approved-with-changes': ['Approved with changes', 'Build the pick with my notes taken in. No new round.', 'APPROVED WITH CHANGES: build the pick with the notes below taken in; no new round'],
  'changes-required': ['Changes required', 'Make another round for me to review.', 'CHANGES REQUIRED: make another round to review'],
};
function approvalSection() {
  const a = S.approval;
  return `<div class="rk-sec rk-approval"><h4>Your decision</h4><div class="rk-appr" role="radiogroup" aria-label="Your decision">${Object.entries(APPROVAL).map(([k, [word, hint]]) =>
    `<label class="rk-apr-${k}" title="${esc(hint)}"><input type="radio" name="rk-approval" data-approval="${k}" ${a === k ? 'checked' : ''}><span>${esc(word)}</span></label>`).join('')}</div>
    <p class="rk-hint">${a ? esc(APPROVAL[a][1]) : `Tell ${esc(toWhom())} whether this is done or needs another round.`}${a ? ` <button class="rk-link" data-act="approval-clear" title="Take your decision back">Undo</button>` : ''}</p>${blinded() || !lastOpen().length ? '' : `<p class="rk-hint">Not answered yet: ${lastOpen().length === 1 ? 'one note' : `${lastOpen().length} notes`} from round ${esc(cfg.lastRound.round || prevRound())}. <button class="rk-link" data-act="tolast">Go to ${lastOpen().length === 1 ? 'it' : 'them'}</button></p>`}</div>`;
}
/* ---------- checklist ----------
   What Ziflow, PageProof and GoProof put beside a proof: each check passes, fails or doesn't apply, with a note, before
   the decision. Those tools keep one list that everyone ticks; here each reviewer answers their own copy, shown beside
   the others', since there is no server to keep one. S.checks = { id: { v: 'pass' | 'fail' | 'na', note } } */
const CK = { pass: ['Yes', 'passed', '✓', '#1f9d4c', 'Y'], fail: ['No', 'failed', '✕', '#e0352b', 'N'], na: ["Doesn't apply", 'does not apply', '–', '#8e8e93', 'X'] };
const cleanChecks = (l) => Object.fromEntries(Object.entries(l && typeof l === 'object' && !Array.isArray(l) ? l : {}).filter(([id, x]) => x && cfg.checklist.some((c) => c.id === id) && (CK[x.v] || x.note))
  .map(([id, x]) => [id, { ...(CK[x.v] ? { v: x.v } : {}), ...(x.note ? { note: cleanText(x.note, 600) } : {}) }]));
const ckSaid = (id) => CK[S.checks[id]?.v];
// A check for someone else ("for": a name or a role) is theirs: yours are the ones for nobody, for you, and those of a
// role you started on. With no name given, everything is shown.
const ckKey = (c) => c.for.join(', ');
const ckMine = (c) => !c.for.length || !reviewerName() || c.for.some((n) => sameName(n, reviewerName())) || cfg.checklist.some((x) => ckKey(x) === ckKey(c) && ckSaid(x.id));
const ckOpen = (l = cfg.checklist.filter(ckMine)) => l.filter((c) => !ckSaid(c.id));
function checkRow(c) {
  const a = S.checks[c.id] || {}, w = c.was, r = w?.reply ? w.reply : null, theirs = blinded() ? [] : others.filter((x) => CK[x.checks?.[c.id]?.v]);
  const show = a.v === 'fail' || a.note || S.ckNote === c.id;
  return `<li data-ckrow="${esc(c.id)}"${a.v ? ` data-said="${a.v}"` : ''}><p>${esc(c.text)}${c.required ? ' <span class="rk-ckneed" title="You are asked about this one if it is still open when you send">required</span>' : ''}${c.for.length ? ` <small>for ${esc(ckKey(c))}</small>` : ''}${ckPlace(c) ? ` <button class="rk-link" data-ckshow="${esc(c.id)}" title="Go to ${esc(ckPlace(c))}">Show me</button>` : ''}</p>${c.help ? `<p class="rk-hint">${esc(c.help)}</p>` : ''}
    ${w ? `<p class="rk-hint">Round ${esc(w.round || prevRound())}: No${w.note ? `, “${esc(w.note)}”` : ''}</p>${r ? `<p class="rk-reply">${ico('reply')}<span><b>${esc((STATUS[r.status] || STATUS.answered)[0])}:</b> ${esc(r.text)}</span></p>` : ''}` : ''}
    <div class="rk-ckb" role="group" aria-label="${esc(c.text)}">${Object.entries(CK).map(([v, x]) => `<button data-ck="${esc(c.id)}" data-v="${v}" aria-pressed="${a.v === v}" style="--c:${x[3]}" title="${esc(x[0])} (${x[4]})${a.v === v ? '. Press again to take it back' : ''}">${x[2]} ${esc(x[0])}</button>`).join('')}${show ? '' : `<button class="rk-link" data-cknoteopen="${esc(c.id)}" title="Write a note on this check">Note</button>`}${theirs.map((x) => { const o = x.checks[c.id], q = CK[o.v]; return `<i class="rk-csaid" style="--c:${q[3]}" title="${esc(x.name)}: ${esc(q[0])}${o.note ? `, “${esc(o.note)}”` : ''}">${esc(initial(x.name))}</i>`; }).join('')}</div>
    ${theirs.filter((x) => x.checks[c.id].v === 'fail').map((x) => `<p class="rk-hint">${esc(x.name)}: No${x.checks[c.id].note ? `, “${esc(x.checks[c.id].note)}”` : ''}</p>`).join('')}${show ? `<input data-cknote="${esc(c.id)}" data-note="check:${esc(c.id)}" value="${esc(a.note || '')}" maxlength="600" title="Note on this check" placeholder="${a.v === 'fail' ? 'What is wrong?' : 'A note on this check'}">` : ''}</li>`;
}
function checkSection() {
  const all = cfg.checklist, was = els.pbody && $('.rk-checks', els.pbody);
  if (!all.length) return '';
  if (was) S.ckRest = $$('[data-ckrest]', was).filter((d) => d.open).map((d) => d.dataset.ckrest);
  const mine = all.filter(ckMine), left = ckOpen(mine), need = left.filter((c) => c.required), list = (l) => `<ul class="rk-cklist">${l.map((c, i) => `${c.group && c.group !== l[i - 1]?.group ? `<li class="rk-ckgroup">${esc(c.group)}</li>` : ''}${checkRow(c)}`).join('')}</ul>`;
  const rest = [...new Set(all.filter((c) => !ckMine(c)).map(ckKey))];
  return `<div class="rk-sec rk-checks"><h4>Checklist <small>${left.length === mine.length ? `${mine.length} to go through` : left.length ? `${left.length} left` : 'all answered'}</small></h4>
    <div class="rk-ckbar" aria-hidden="true">${mine.map((c) => `<i${ckSaid(c.id) ? ` style="background:${ckSaid(c.id)[3]}"` : ''}></i>`).join('')}</div>
    ${S.ckAsk && need.length ? `<div class="rk-ckask" role="alert"><p><b>${need.length === 1 ? 'One required check is' : `${need.length} required checks are`} still open.</b> You can send without ${need.length === 1 ? 'it' : 'them'}: your feedback will say so.</p><div class="rk-btns"><button class="rk-btn" data-act="check-go" title="Go to the first one that is open">Answer ${need.length === 1 ? 'it' : 'them'}</button><button class="rk-btn" data-act="send" title="Send your feedback as it is">Send anyway</button></div></div>` : ''}
    ${mine.length ? list(mine) : ''}${rest.map((k) => { const l = all.filter((c) => ckKey(c) === k); return `<details class="rk-ckrest"${S.ckRest?.includes(k) ? ' open' : ''} data-ckrest="${esc(k)}"><summary>For ${esc(k)} (${l.length})</summary>${list(l)}</details>`; }).join('')}
    ${coarse() ? '' : '<p class="rk-hint rk-ckkeys"><kbd>Y</kbd> yes <kbd>N</kbd> no <kbd>X</kbd> doesn\'t apply <kbd>↑</kbd> <kbd>↓</kbd> move</p>'}</div>`;
}
function checkDraw(focus) { // only this section is drawn again, so the rest of the panel stays where it is
  const sec = $('.rk-checks', els.pbody);
  if (!sec) return;
  sec.outerHTML = checkSection();
  if (focus) ckFocus($(focus, els.pbody));
}
function ckFocus(el, to = el?.closest('li') || el) { // in sight inside the panel: scrollIntoView would move the whole page too
  if (!el) return;
  el.focus({ preventScroll: true });
  const b = els.pbody.getBoundingClientRect(), r = to.getBoundingClientRect();
  if (r.top < b.top + 8 || r.bottom > b.bottom - 8) els.pbody.scrollTop += r.top - b.top - Math.max(8, (b.height - r.height) / 2);
}
const ckRows = () => $$('[data-ckrow]', els.pbody).filter((x) => !x.closest('details:not([open])')); // the ones in sight, not those folded away
const ckNext = (id) => { const l = ckRows().map((x) => x.dataset.ckrow), i = l.indexOf(id); return [...l.slice(i + 1), ...l.slice(0, i)].find((x) => !ckSaid(x)); };
const ckBtn = (id, v) => `[data-ck="${cssEsc(id)}"][data-v="${v || S.checks[id]?.v || 'pass'}"]`;
function checkSay(id, v, on) { // on: from the keyboard, so go to the next open one
  pushUndo();
  const a = (S.checks[id] ||= {});
  if (a.v === v) delete a.v; else a.v = v;
  if (!a.v && !a.note) delete S.checks[id];
  const next = on && a.v ? ckNext(id) : null;
  checkDraw(a.v === 'fail' && !coarse() ? `[data-cknote="${cssEsc(id)}"]` : ckBtn(next || id, next ? '' : v));
  changed();
}
function checkKey(e, k) { // true when the key was for the checklist: the focus is on one of its rows
  if (e.shiftKey && k === 'c' && cfg.checklist.length) { checkGo((ckOpen()[0] || cfg.checklist[0]).id); return true; }
  const row = document.activeElement?.closest?.('[data-ckrow]');
  if (!row) return false;
  const v = Object.keys(CK).find((x) => CK[x][4].toLowerCase() === k), rows = ckRows();
  if (v) { e.preventDefault(); checkSay(row.dataset.ckrow, v, true); return true; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const to = rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]; if (to) ckFocus($(ckBtn(to.dataset.ckrow), to)); return true; }
  return e.key === ' ' || e.key === 'Enter'; // the button in hand
}
function checkGo(id) {
  S.panel = 'feedback';
  if (S.fold && !narrow()) setFold(false);
  if (narrow() && els.root.dataset.sheet !== 'full') setSheet('full');
  renderPanel();
  const b = $(ckBtn(id), els.pbody);
  b?.closest('details')?.setAttribute('open', '');
  ckFocus(b);
}
// Send with required checks open asks once, in the page, and then sends: a page can't hold anyone back, and a reviewer who
// can't answer a check must still be able to say so. (PageProof refuses the approval until every item is ticked.)
function checkAsk() {
  const need = ckOpen().filter((c) => c.required);
  if (!need.length || S.ckAsked) { S.ckAsk = false; return false; }
  S.ckAsked = S.ckAsk = true;
  checkGo(need[0].id);
  const box = $('.rk-ckask', els.pbody);
  ckFocus($('button', box), box);
  return true;
}
// Where a check is about: an option, a picture of the set (or a screen), a moment, a part.
const ckScreen = (c) => (cfg.set ? cfg.set.items.find((x) => x.id === c.screen || x.file === c.screen)?.id : S.screens?.find((x) => x === c.screen)) || '';
const ckPlace = (c) => [opt(c.option)?.label, ckScreen(c) && (cfg.set ? setItem(ckScreen(c)).label : ckScreen(c)), c.part, c.t != null && hasClock() ? `${r2(c.t)} s` : ''].filter(Boolean).join(', ');
function checkShow(id) {
  const c = cfg.checklist.find((x) => x.id === id), was = S.showLast;
  goToNote({ option: c.option, screen: ckScreen(c), t: c.t });
  S.showLast = was;
  if ((ckScreen(c) || c.part) && S.view === 'grid') { S.view = 'single'; renderAll(); }
  if (narrow()) setSheet('peek');
  S.ckRing = c.part;
  redrawAll();
  clearTimeout(checkShow.t);
  checkShow.t = setTimeout(() => { S.ckRing = ''; redrawAll(); }, 6000);
}
function checkRing(optId, st, k) { // a frame that pulses around the part a check is about, for a few seconds
  const p = S.ckRing && optId === S.cur && partsIn($('.rk-screen', st)).find((x) => x.name === S.ckRing), g = 6 * k;
  return p ? `<g><rect class="rk-ckring" x="${p.x - g}" y="${p.y - g}" width="${p.w + 2 * g}" height="${p.h + 2 * g}" rx="${g}" fill="none" stroke="#2d9cff" stroke-width="${3 * k}"/></g>` : '';
}
function checkDoc() {
  const items = cfg.checklist.map((c) => { const a = S.checks[c.id] || {}; return { id: c.id, text: c.text, ...(a.v ? { verdict: a.v } : {}), ...(a.note ? { note: a.note } : {}), ...(c.required ? { required: true } : {}), ...(c.for.length ? { for: c.for } : {}), ...(c.group ? { group: c.group } : {}) }; });
  return { total: items.length, items };
}
// What failed first, with its note; then the ones nobody answered, by name.
function checkDigest(x) {
  const by = (v) => x.items.filter((i) => (i.verdict || '') === v), open = by(''), q = (i) => `check#${i.id} "${oneLine(i.text)}"`, tag = (i) => `${i.required ? ' (required)' : ''}${i.for ? ` (for ${i.for.join(', ')})` : ''}`;
  if (open.length === x.total && !x.items.some((i) => i.note)) return [`CHECKLIST not answered: ${x.total} check${x.total === 1 ? '' : 's'}${open.some((i) => i.required) ? `, ${open.filter((i) => i.required).length} required` : ''}`];
  return [`CHECKLIST ${x.total} checks: ${[['fail', 'failed'], ['pass', 'passed'], ['na', "didn't apply"], ['', 'not answered']].filter(([v]) => by(v).length).map(([v, w]) => `${by(v).length} ${w}`).join(', ')}`,
    ...by('fail').map((i) => `  FAILED ${q(i)}${tag(i)}${i.note ? `: "${oneLine(i.note)}"` : ''}`),
    ...x.items.filter((i) => i.verdict !== 'fail' && i.note).map((i) => `  note on ${q(i)}${i.verdict ? ` (${CK[i.verdict][1]})` : ''}: "${oneLine(i.note)}"`),
    ...(open.length ? [`  NOT ANSWERED ${open.map((i) => q(i) + tag(i)).join('; ')}`] : [])];
}
const ckFacts = (i) => [CK[i.verdict]?.[0] || 'Not answered', i.required && 'required', i.for && `for ${i.for.join(', ')}`].filter(Boolean);
const checkSummary = (x) => `<h3>Checklist</h3><ul class="cks">${x.items.map((i) => { const w = CK[i.verdict]; return `<li><i style="background:${w ? w[3] : '#8a8a90'}">${w ? w[2] : '?'}</i><span><b>${esc(i.text)}</b><small>${esc([...ckFacts(i), i.note && `"${i.note}"`].filter(Boolean).join(' · '))}</small></span></li>`; }).join('')}</ul>`;
// The same in plain words, for a mail: what failed, and what nobody answered.
function checkPlain(x) {
  const bad = x.items.filter((i) => i.verdict === 'fail'), open = x.items.filter((i) => !i.verdict), rest = x.items.filter((i) => i.verdict && i.verdict !== 'fail');
  if (!rest.length && !bad.length && !x.items.some((i) => i.note)) return [];
  return [`Checklist: ${[bad.length && `${bad.length} failed`, rest.length && `${rest.length} fine or not needed`, open.length && `${open.length} not answered`].filter(Boolean).join(', ')}`,
    ...[...bad, ...open, ...rest.filter((i) => i.note)].map((i) => `- ${i.text}: ${ckFacts(i).join(', ')}${i.note ? `. "${i.note}"` : ''}`)];
}
const STATUS = {
  __proto__: null,
  done: ['Done', '#34c759', '✓'], question: ['Asks you', '#ffb020', '?'], wontdo: ["Won't do", '#8e8e93', '×'],
  answered: ['Answered', '#2d9cff', '↩'], open: ['No answer yet', '#ff3b30', '○'],
};
const lastItems = () => (cfg.lastRound && Array.isArray(cfg.lastRound.items) ? cfg.lastRound.items.filter((x) => x && x.key) : []);
const lastStatus = (x) => (STATUS[x.status] ? x.status : x.reply ? 'answered' : 'open');
// A note from last round in the words this page uses for marks: "Change · Trail, on bar", with what was written on top.
const LAST_RE = /^(like|dislike|change|idea)?\s*(?:pin|stroke|loop around|circle|cross out|arrow|note on a stretch|box around|text written on|mark|pen|loop|cross|span|box|text)?\b\s*(.*)$/;
function lastWords(x) {
  const [, mean, rest] = LAST_RE.exec(String(x.what || '')) || [], kind = MARK_COLORS.find((m) => m.word === mean)?.name || (x.what === 'note' ? 'Note' : ''), where = String(x.what === 'note' ? '' : rest || '').replace(/ ?@([\d.]+(?:-[\d.]+)?)s/g, ', at $1 s').trim().replace(/^, /, '');
  const place = [x.label && x.label !== 'Overall' ? x.label : '', where].filter(Boolean).join(', ');
  return { said: x.said ? `“${x.said}”` : '', about: x.option || x.label !== 'Overall' ? [kind, place].filter(Boolean).join(' · ') : 'Overall', keep: mean === 'like' };
}
// The two answers to a note: a fix is right or still wrong; something to keep is still good or not; an answer settles it or doesn't.
const verdictWords = (x) => (lastStatus(x) !== 'done' ? ['Agreed', 'Not yet', 'This answer settles it', 'Not settled: say what is missing'] : lastWords(x).keep
  ? ['Still good', 'Not any more', 'It is still as you liked it', 'It changed for the worse: say what'] : ['Fixed', 'Still wrong', 'Fixed: it looks right in this round', 'Still wrong in this round: say what is left']);
const whyWords = (x) => (lastWords(x).keep ? 'What is not as good?' : lastStatus(x) === 'done' ? 'What is still wrong?' : 'What is still not right?');
const lastOpen = () => lastItems().filter((x) => { const v = S.verdicts[x.key]; return v?.ok == null && !v?.text; }); // what you haven't said anything about
function lastRoundSection() {
  const items = lastItems();
  if (!items.length || blinded()) return '';
  const r = cfg.lastRound.round || prevRound(), n = (s) => items.filter((x) => lastStatus(x) === s).length;
  const closed = items.length - n('open'), left = lastOpen().length;
  const fixes = retestItems(), seen = fixes.filter((x) => S.verdicts[x.key]?.seen).length;
  let h = `<div class="rk-sec rk-last rk-plain"><h4>Your notes from round ${esc(r)}<small>${left ? `${left} to settle` : `${ico('tick')}all answered`}</small></h4>
    <p class="rk-hint">${byPerson() ? esc(upper(toWhom())) + ' answered' : 'Your agent closed'} ${closed} of ${items.length}: ${Object.keys(STATUS).filter((s) => n(s)).map((s) => `${n(s)} ${STATUS[s][0].toLowerCase()}`).join(', ')}.</p>
    <div class="rk-lastdo">${fixes.length ? `<button class="rk-btn${seen < fixes.length ? ' rk-tinted' : ''} rk-retestbtn" data-act="retest" title="Go to each fix where you made the note, in this round's build, and say whether it is fixed (Y) or still wrong (N)">${ico('look')}${seen >= fixes.length ? 'Retest again' : `Retest ${fixes.length === 1 ? 'the fix' : `the ${fixes.length} fixes`}${seen ? `: ${seen} done` : ''}`}</button>` : ''}
    <label class="rk-row rk-showlast" title="Show last round's marks on the picture"><span>Show on picture</span><input type="checkbox" data-showlast ${S.showLast ? 'checked' : ''}></label></div><ol class="rk-lastlist">`;
  const now = S.retest && S.retest.keys[S.retest.i];
  for (const x of [...items].sort((a, b) => (lastStatus(b) === 'question') - (lastStatus(a) === 'question'))) { // what waits for you comes first
    const st = lastStatus(x), [word, c, g] = STATUS[st], v = S.verdicts[x.key] || {}, L = lastWords(x), [yes, no, yesT, noT] = verdictWords(x);
    const ask = (st === 'question' && v.ok !== true) || v.ok === false, answer = st === 'question' && v.ok !== false;
    const chip = (k, on, w, t) => `<button class="rk-chip" data-verdict="${esc(x.key)}" data-v="${k}" aria-pressed="${on}" title="${esc(t)}">${w}</button>`;
    if (v.ok === true && now !== x.key) { // settled: one line, and pressing its answer again opens it
      h += `<li data-st="${st}" class="rk-settled"><i class="rk-st" style="--c:${c}" title="${esc(word)}">${g}</i><p title="${esc([L.about, x.reply && `${word}: ${x.reply}`].filter(Boolean).join('. '))}">${esc(L.said || L.about)}</p>${chip('ok', true, yes, `${yes}${v.seen ? ', and you retested it' : ''}. Press to change your mind`)}</li>`;
      continue;
    }
    h += `<li data-st="${st}"${now === x.key ? ' class="rk-lastnow"' : ''}><i class="rk-st" style="--c:${c}" title="${esc(word)}">${g}</i><div>
      <p class="rk-lsaid">${esc(L.said || L.about)}</p>${L.said ? `<p class="rk-hint">${esc(L.about)}</p>` : ''}
      ${x.reply ? `<p class="rk-lans"><b>${esc(word)}:</b> ${esc(x.reply)}</p>` : `<p class="rk-lans"><b>${esc(word)}</b></p>`}
      ${ask ? `<input data-vtext="${esc(x.key)}" value="${esc(v.text || '')}" maxlength="300" aria-label="${answer ? 'Your answer' : whyWords(x)}" placeholder="${answer ? 'Your answer' : whyWords(x)}">` : ''}
      <div class="rk-verdict">${chip('ok', v.ok === true, yes, yesT)}${chip('no', v.ok === false, no, noT)}${v.seen ? `<small class="rk-seen" title="You checked it with Retest, at the spot, in this round's build">retested</small>` : ''}${x.option && opt(x.option) ? `<button class="rk-link" data-retestone="${esc(x.key)}" title="See it on ${esc(opt(x.option).label)}${x.span ? ', its stretch looping' : x.t != null ? ', at its moment' : ', where you made the note'}">Go there</button>` : ''}</div>
    </div></li>`;
  }
  return h + `</ol></div>`;
}
// Round markers from last round, on the option they were made on, at the spot they were made.
function lastSvg(optId, k) {
  if (!S.showLast || (S.panel !== 'feedback' && !S.retest) || blinded()) return '';
  const only = S.retest && S.retest.keys[S.retest.i];
  return lastItems().filter((x) => x.option === optId && Array.isArray(x.at) && (!only || only === x.key) && (!x.screen || !S.screens.includes(x.screen) || x.screen === S.screen) && (!x.width || !cfg.widths || x.width === S.width)).map((x) => {
    const [, c, g] = STATUS[lastStatus(x)], cx = x.at[0] * W, cy = x.at[1] * H, r = 11 * k, now = !!only, R = r * 3, bx = cx + (now ? R * 0.71 : 0), by = cy + (now ? R * 0.71 : 0); // while you judge a fix, its badge sits on a ring around the spot, not on top of it
    const lm = x.model && cleanModel(x.model), lw = cleanWeb(x.web), wrap = (g) => (lw ? onWeb({ web: lw }, g[0]) : lm ? onModel({ kind: 'pin', x: cx, y: cy, color: c, model: { ...lm, tri: undefined } }, k, g[1] || '', g[0]) : g[0]);
    return wrap([`<g class="rk-lastmark${now ? ' rk-retestnow' : ''}">${now ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${4 * k}"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${c}" stroke-width="${2 * k}"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${c}" stroke-width="${3 * k}" class="rk-ring"/>` : ''}<circle cx="${bx}" cy="${by}" r="${r}" fill="${c}" fill-opacity=".9" stroke="#fff" stroke-width="${2 * k}"/><text x="${bx}" y="${by}" font-size="${12 * k}" dy=".36em" class="rk-num">${esc(g)}</text></g>`, g]);
  }).join('');
}
/* Accept or reject each change: a proposal's values that differ from the baseline, one at a time. A new version of
   yours starts as the baseline; each change shows in it while you judge it, stays if you accept it and goes back if
   you reject it. At the end that version is your pick, so APPLY carries only what you accepted. */
const proposalChanges = (o) => (!o || o.mine || o.guest || o.id === baseline().id || blinded() ? []
  : tokDefs().filter(([k, d]) => d.type !== 'image' && !same(o.tokens[k], baseline().tokens[k])).map(([k]) => k));
/* ---------- try the timing ---------- */
const s2 = (n) => (+n).toFixed(2);
function cleanEdits(list) { // edits from a file or an older page: only ones that make sense
  const n = (v) => Number.isFinite(v) && v >= 0;
  return (Array.isArray(list) ? list : []).slice(0, 40).filter((e) => e && (e.do === 'hold' ? n(e.at) && n(e.seconds) && e.seconds > 0 && e.seconds <= 10 : ['cut', 'speed'].includes(e.do) && n(e.from) && Number.isFinite(e.to) && e.to > e.from && (e.do === 'cut' || (n(e.rate) && e.rate >= 0.05 && e.rate <= 20))))
    .map((e) => (e.do === 'hold' ? { do: 'hold', at: r2(e.at), seconds: r2(e.seconds) } : { do: e.do, from: r2(e.from), to: r2(e.to), ...(e.do === 'speed' ? { rate: r2(e.rate) } : {}) }));
}
const editWords = (e, near = true, id) => { const mo = near && momentOf(e.do === 'hold' ? e.at : e.from, id), at = mo ? ` (${mo})` : ''; return e.do === 'hold' ? `hold ${s2(e.seconds)} s at ${s2(e.at)} s${at}` : e.do === 'cut' ? `cut ${s2(e.from)}-${s2(e.to)} s${at}` : `${s2(e.from)}-${s2(e.to)} s at ${e.rate}×${at}`; };
const editStart = (e) => (e.do === 'hold' ? e.at : e.from);
function retimeDoc(id) { // what goes in the feedback: the edits, in order, and the loop's length before and after
  const e = retimeOf(id), L = loopLen(), m = e && L ? retimeMap(e, L) : null;
  return m ? { edits: e.map((x) => ({ ...x })), length: [r2(L), r2(m.len)] } : null;
}
function timingStart() {
  const o = opt(S.cur);
  if (!loopLen()) return toast('Nothing here plays on a timeline');
  if (o.guest || o.ghost) return toast('This one is not yours to change. Look at one of this round\'s options');
  if (S.accept || S.retest || S.duel) return toast('Finish what the bar above the timeline asks first, or close it');
  S.timing = { sect: S.sect };
  if (!S.sect) {
    const L = loopLen(), t = loopTime(), w = clamp(L * 0.06, 0.1, 0.5);
    S.sect = sectAround(t);
    if (S.sect.b - S.sect.a > L * 0.6) S.sect = { a: r2(clamp(t - w, 0, L - 2 * w)), b: r2(clamp(t + w, 2 * w, L)) }; // no key moments to go by: a little around now
  }
  S.rtOff = false;
  roomToWatch();
  timingShow(); renderTop(); tick(true);
}
const roomToWatch = () => { if (narrow() && els.root.dataset.sheet !== 'peek') setSheet('peek'); }; // on a phone the panel covers half: out of the way of what the bar is about
function timingEnd() {
  if (!S.timing) return;
  S.sect = S.timing.sect; S.timing = null; S.rtOff = false;
  const had = walkClose();
  renderTop(); renderPanel(); tick(true); requestAnimationFrame(fitAll);
  leave(els.walk, had);
}
function walkDraw(html) { // the bar for going through things one by one
  const first = els.walk.hidden;
  keepPlace(els.walk, () => { els.walk.innerHTML = html; });
  els.walk.hidden = false;
  els.root.classList.add('rk-walking');
  ask(els.walk, first);
}
function walkClose() { const had = els.walk.contains(document.activeElement); els.walk.hidden = true; els.walk.innerHTML = ''; els.root.classList.remove('rk-walking'); return had; }
function timingShow() {
  if (!S.timing || !S.sect) return;
  const o = opt(S.cur), e = retimeOf(o.id) || [], d = retimeDoc(o.id), sc = S.sect;
  const chip = (x, i) => `<span class="rk-rtchip rk-rt-${x.do}">${esc(editWords(x, false))}${x.do === 'hold' ? `<button data-rt="less" data-v="${i}" title="One frame less" aria-label="Hold one frame less">−</button><button data-rt="more" data-v="${i}" title="One frame more" aria-label="Hold one frame more">+</button>` : ''}<button data-rt="drop" data-v="${i}" title="Take this off" aria-label="Take ${esc(editWords(x, false))} off">×</button></span>`;
  walkDraw(`<span class="rk-duelq"><b>Timing of ${esc(o.label)}</b> <small title="Drag the ends on the bar, or press [ and ] to set them here">the stretch ${s2(sc.a)} to ${s2(sc.b)} s</small></span>
    <span class="rk-rtdo"><button class="rk-btn" data-rt="cut" title="Leave this stretch out">Cut it</button>${[0.5, 0.75, 1.5, 2].map((v) => `<button class="rk-btn" data-rt="speed" data-v="${v}" title="Play this stretch at ${v} times its speed">${v}×</button>`).join('')}<button class="rk-btn" data-rt="hold" title="Stay on the frame shown now a little longer; press again for more">Hold this frame</button></span>
    <button class="rk-x" data-act="timing" title="Done (Esc). What you tried stays as your note on ${esc(o.label)}" aria-label="Done">×</button>
    ${e.length ? `<span class="rk-rtlist">${e.map(chip).join('')}<small>${d ? `${s2(d.length[0])} s becomes ${s2(d.length[1])} s` : 'Nothing left to play'}</small><button class="rk-btn" data-rt="off" aria-pressed="${!!S.rtOff}" title="Switch between ${esc(o.label)} as it is and with your timing">${S.rtOff ? 'Playing as built' : 'Playing with your timing'}</button><button class="rk-link" data-rt="clear">Clear</button></span>` : ''}`);
}
function timingAct(act, v) {
  const o = opt(S.cur), L = loopLen(), sc = S.sect;
  if (!S.timing || !o || !L) return;
  if (act === 'off') { S.rtOff = !S.rtOff; timingShow(); renderTiming(); if (!S.playing) setPlaying(true); renderTop(); return; }
  let e = [...(retimeOf(o.id) || [])], from = null;
  if (act === 'cut' || act === 'speed') {
    if (sc.b - sc.a < 0.02) return toast('Drag the ends of the stretch apart first');
    const a = Math.max(0, sc.a), b = Math.min(r2(L), sc.b), n = { do: act, from: a, to: b, ...(act === 'speed' ? { rate: +v } : {}) };
    e = [...e.filter((x) => (x.do === 'hold' ? act !== 'cut' || x.at <= a || x.at >= b : x.to <= a || x.from >= b)), n]; // it takes the place of what overlaps
    from = a;
  } else if (act === 'hold') {
    const at = r2(loopTime()), i = e.findIndex((x) => x.do === 'hold' && Math.abs(x.at - at) < 0.02);
    if (i >= 0) e[i] = { ...e[i], seconds: r2(Math.min(10, e[i].seconds + 0.1)) }; else e.push({ do: 'hold', at, seconds: 0.1 });
    from = at;
  } else if (act === 'less' || act === 'more') {
    const x = e[+v]; if (!x) return;
    const s = r2(x.seconds + (act === 'more' ? 1 : -1) / 30);
    if (s <= 0.01) e.splice(+v, 1); else e[+v] = { ...x, seconds: Math.min(10, s) };
    from = x.at;
  } else if (act === 'drop') e.splice(+v, 1);
  else if (act === 'clear') e = [];
  e.sort((a, b) => editStart(a) - editStart(b));
  if (e.length && (retimeMap(e, L)?.len || 0) < 0.1) return toast('That would leave nothing to play');
  pushUndo();
  if (e.length) S.retime[o.id] = e; else delete S.retime[o.id];
  S.rtOff = false;
  if (from != null) { seek(Math.max(0, from - 0.4)); if (!S.playing) setPlaying(true); } // watch it from just before
  timingShow(); renderTop(); renderPanel(); changed(); tick(true);
}
function renderTiming() { // the edits as bands on the bar
  const box = $('.rk-rt', els.media), L = loopLen(), e = L && !S.rtOff ? retimeOf(S.cur) || [] : [];
  $('[data-act="timing"]', els.root)?.setAttribute('aria-pressed', !!S.timing || e.length > 0);
  if (S.timing) { if (opt(S.cur)?.guest) return timingEnd(); timingShow(); }
  if (box) box.innerHTML = e.map((x) => { const a = clamp(editStart(x), 0, L), b = x.do === 'hold' ? a : clamp(x.to, 0, L); return `<i class="rk-rt-${x.do}" style="left:${(a / L) * 100}%;width:${((b - a) / L) * 100}%"></i>`; }).join('');
}
function timingRow(o) { // in Feedback: the timing you tried on this option
  const d = retimeDoc(o.id);
  return d ? `<div class="rk-sec rk-rtsec"><h4>Your timing for ${esc(o.label)}</h4><p>${esc(d.edits.map((e) => editWords(e, true, o.id)).join('; '))}. <small>${s2(d.length[0])} s becomes ${s2(d.length[1])} s.</small></p><button class="rk-btn" data-act="timing">${S.timing ? 'Done' : 'Change it'}</button></div>` : '';
}
function timingTry(name, id) { // a colleague's timing, on your page
  const r = others.find((x) => x.name === name), e = r?.retime?.[id];
  if (!e?.length || !opt(id) || opt(id).guest) return;
  pushUndo(); S.retime[id] = e.map((x) => ({ ...x }));
  if (id !== S.cur) selectOpt(id);
  if (!S.timing) timingStart();
  seek(0); setPlaying(true); renderAll(); changed();
  toast(`${opt(id).label} plays with ${name}'s timing. It is yours to change now; Undo takes it off`, 4500);
}
function acceptStart(o = opt(S.cur)) {
  timingEnd();
  const keys = proposalChanges(o);
  if (!keys.length) return toast(`${o?.label || 'This option'} has nothing that differs from ${baseline().label}`);
  pushUndo();
  S.seq = (S.seq || 0) + 1;
  const base = baseline(), t = { ...clone(o), id: `mine-${S.seq}`, label: `${o.label}, reviewed`, mine: true, guest: undefined, from: o.id, summary: '', real: undefined,
    tokens: { ...o.tokens }, base: { ...base.tokens }, layout: clone(o.layout || {}), reviewed: { from: o.id, keys, acc: [], rej: [] } };
  for (const k of keys) t.tokens[k] = base.tokens[k];
  S.opts.push(t);
  S.accept = { id: t.id, i: 0, was: { view: S.view, sheet: S.sheet } };
  roomToWatch();
  acceptShow();
}
function acceptShow() {
  const A = S.accept, t = opt(A?.id);
  if (!t) return acceptEnd();
  const R = t.reviewed, k = R.keys[A.i], d = cfg.tokens[k], src = opt(R.from), base = baseline();
  t.tokens[k] = src ? src.tokens[k] : t.tokens[k]; // the change shows while you judge it
  S.cur = t.id; if (S.view !== 'single' && S.view !== 'side') S.view = 'single';
  if (S.view === 'side') S.cmp = R.from;
  const unit = d.unit && d.type !== 'select' ? ` ${unitText(d.unit)}` : '', clear = (v) => d.type === 'color' && /^#[0-9a-f]{8}$/i.test(v);
  const val = (v) => (d.type === 'color' ? `<i class="rk-swatch" style="background:${esc(String(v).slice(0, 7))}"></i>` : '') + esc(d.type === 'bool' ? (v ? 'on' : 'off') : clear(v) ? `${v.slice(0, 7)} ${pctOf(v)}%` : tokVal(k, v) + unit);
  const said = R.acc.includes(k) ? 'ok' : R.rej.includes(k) ? 'no' : '';
  walkDraw(`<span class="rk-duelq rk-cq"><b>Change ${A.i + 1} of ${R.keys.length}:</b> ${d.group ? `<small>${esc(d.group)}</small> ` : ''}${esc(d.label)} <span>${val(base.tokens[k])}</span> → <b>${val(src?.tokens[k])}</b></span>
    <span class="rk-cbtns"><button class="rk-btn" data-act="accept-back"${A.i ? '' : ' disabled'} title="The change before (←)">Back</button>
    <button class="rk-btn" data-act="accept-no" aria-pressed="${said === 'no'}" title="Leave it as ${esc(base.label)} has it (N)">✗ Reject</button>
    <button class="rk-btn" data-act="accept-ok" aria-pressed="${said === 'ok'}" title="Keep this change (Y)">✓ Accept</button></span>
    <button class="rk-x" data-act="accept-stop" title="Stop here (Esc): what you decided so far stays" aria-label="Stop">×</button>`);
  renderAll(); requestAnimationFrame(fitAll);
}
function acceptSay(ok) {
  const A = S.accept, t = opt(A?.id); if (!t) return;
  const R = t.reviewed, k = R.keys[A.i];
  R.acc = R.acc.filter((x) => x !== k); R.rej = R.rej.filter((x) => x !== k);
  (ok ? R.acc : R.rej).push(k);
  t.tokens[k] = ok ? opt(R.from)?.tokens[k] ?? t.tokens[k] : baseline().tokens[k];
  changed();
  if (A.i >= R.keys.length - 1) return acceptEnd(true);
  A.i++;
  acceptShow();
}
function acceptBack() {
  const A = S.accept, t = opt(A?.id); if (!t || !A.i) return;
  const k = t.reviewed.keys[A.i];
  if (!t.reviewed.acc.includes(k)) t.tokens[k] = baseline().tokens[k]; // the one you were looking at goes back until you say
  A.i--;
  acceptShow();
}
function acceptEnd(done) {
  const A = S.accept; if (!A) return;
  S.accept = null;
  const had = walkClose();
  if (narrow()) setSheet(A.was.sheet);
  const t = opt(A.id);
  if (t) {
    const R = t.reviewed, k = R.keys[A.i];
    if (!done && k && !R.acc.includes(k) && !R.rej.includes(k)) t.tokens[k] = baseline().tokens[k]; // undecided: stays as the baseline
    S.cur = t.id; S.pick = t.id; S.view = A.was.view === 'grid' ? 'single' : A.was.view;
    const open = R.keys.length - R.acc.length - R.rej.length;
    toast(`${t.label} is your pick: ${R.acc.length} of ${R.keys.length} changes accepted${open ? `, ${open} not decided (left as ${baseline().label})` : ''}. Only what you accepted is built`, 5000);
  }
  renderAll(); changed(); leave(els.walk, had);
}
const reviewedOf = (o) => (o?.mine && o.reviewed && Array.isArray(o.reviewed.keys) ? o.reviewed : null);
/* Retest: last round's fixes one at a time, in this round's build. Each one brings its option into focus, goes to the
   moment it was made at (or loops its stretch), rings the spot on the picture, and asks: fixed, or still wrong? */
const retestItems = () => lastItems().filter((x) => lastStatus(x) === 'done');
function goToNote(x) {
  if (x.option && opt(x.option)) { S.cur = x.option; if (S.view !== 'single') S.view = 'single'; }
  if (x.screen && S.screens.includes?.(x.screen)) S.screen = x.screen;
  if (x.width) setWidth(x.width, { quiet: true });
  S.showLast = true;
  renderAll();
  if (x.web) setTimeout(() => webGo({ web: cleanWeb(x.web) }), 60);
  if (x.model) setTimeout(() => modelGo({ opt: S.cur, model: cleanModel(x.model) }), 60); // turned to the angle it was made from
  const L = loopLen();
  if (L && Array.isArray(x.span)) { S.sect = { a: x.span[0], b: x.span[1] }; seek(x.span[0]); if (!S.playing) setPlaying(true); }
  else if (L && x.t != null) { S.sect = null; if (S.playing) setPlaying(false); seek(+x.t); }
  if (L) { renderTop(); tick(true); }
}
function retestStart(only) {
  const keys = (only ? lastItems().filter((x) => x.key === only) : retestItems()).map((x) => x.key);
  if (!keys.length || blinded()) return;
  const first = only ? 0 : Math.max(0, keys.findIndex((k) => !S.verdicts[k]?.seen));
  S.retest = { keys, i: first, was: { view: S.view, cur: S.cur, panel: S.panel, sect: S.sect, sheet: S.sheet }, why: false, done: 0 };
  roomToWatch();
  retestShow();
}
function retestShow() {
  const R = S.retest, x = lastItems().find((y) => y.key === R.keys[R.i]);
  if (!x) return retestEnd();
  goToNote(x);
  const v = S.verdicts[x.key] || {}, many = R.keys.length > 1, L = lastWords(x), [yes, no, yesT, noT] = verdictWords(x);
  walkDraw(R.why
    ? `<span class="rk-duelq rk-wq"><b>${whyWords(x)}</b><small>${esc(L.said || L.about)}</small></span><input class="rk-walkin" data-retestwhy="${esc(x.key)}" value="${esc(v.text || '')}" maxlength="300" placeholder="A few words, Enter to go on" aria-label="${whyWords(x)}"><button class="rk-btn rk-primary" data-act="retest-next" title="Go on (Enter)">${many && R.i < R.keys.length - 1 ? 'Next' : 'Done'}</button><button class="rk-x" data-act="retest-stop" title="Stop (Esc)" aria-label="Stop">×</button>`
    : `<span class="rk-duelq rk-wq"><span><b>${many ? `Retest ${R.i + 1} of ${R.keys.length}:` : 'Retest:'}</b> ${esc(L.said || L.about)}</span><small>${x.reply ? `<b>${esc(STATUS[lastStatus(x)][0])}:</b> ${esc(x.reply)}` : esc(L.about)}</small></span>
    <button class="rk-btn" data-act="retest-ok" aria-pressed="${v.ok === true}" title="${esc(yesT)} (Y)">✓ ${yes}</button>
    <button class="rk-btn" data-act="retest-no" aria-pressed="${v.ok === false}" title="${esc(noT)} (N)">✗ ${no}</button>
    ${many ? `<button class="rk-btn" data-act="retest-skip" title="Leave this one for now (→)">Skip</button>` : ''}
    <button class="rk-x" data-act="retest-stop" title="Stop (Esc)" aria-label="Stop">×</button>`);
  redrawAll(); requestAnimationFrame(fitAll);
  const row = $('.rk-lastnow', els.pbody)?.getBoundingClientRect(), box = els.pbody.getBoundingClientRect(); // its line in the list comes into sight, without moving anything else on the page
  if (row && !narrow()) els.pbody.scrollTop += row.top < box.top ? row.top - box.top - 8 : Math.max(0, Math.min(row.bottom - box.bottom + 8, row.top - box.top));
  if (R.why) setTimeout(() => $('.rk-walkin', els.walk)?.focus(), 0);
}
function retestSay(ok) {
  const R = S.retest; if (!R) return;
  const key = R.keys[R.i], v = (S.verdicts[key] ||= {});
  v.ok = ok; v.seen = true;
  if (ok) delete v.text;
  R.done++;
  changed();
  if (!ok) { R.why = true; return retestShow(); }
  retestNext();
}
function retestNext() {
  const R = S.retest; if (!R) return;
  R.why = false;
  if (R.i >= R.keys.length - 1) return retestEnd(true);
  R.i++;
  retestShow();
}
function retestEnd(done) {
  const R = S.retest; if (!R) return;
  S.retest = null;
  const had = walkClose();
  if (narrow()) setSheet(R.was.sheet);
  Object.assign(S, { view: R.was.view, cur: opt(R.was.cur) ? R.was.cur : S.cur, sect: R.was.sect });
  S.panel = 'feedback';
  renderAll(); leave(els.walk, had);
  if (R.done) {
    const vs = R.keys.map((k) => S.verdicts[k]).filter((v) => v?.seen), still = vs.filter((v) => v.ok === false).length;
    toast(`Retested ${vs.length}: ${vs.length - still} settled${still ? `, ${still} not yet` : ''}`);
  }
}
/* Compare any two rounds: each round in the decision log carries the values of what was picked (with the reviewer's
   own changes) and of that round's Today; review.mjs builds them from the round files. Two of them, or one and an
   option on this page, show side by side as pictures, with the values that differ listed under them. */
function roundChoices() {
  const out = [];
  for (const x of historyList()) {
    if (x.values && typeof x.values === 'object') out.push({ id: `r${x.round}`, label: `Round ${x.round}: ${x.pickLabel || x.pick || 'the pick'}`, values: x.values, opt: x.pick });
    if (x.todayValues && typeof x.todayValues === 'object') out.push({ id: `r${x.round}-today`, label: `Round ${x.round}: ${x.todayLabel || 'Today'} (before)`, values: x.todayValues, opt: null });
  }
  if (!out.length) return out;
  for (const o of S.opts) out.push({ id: `now-${o.id}`, label: `Round ${cfg.round} (this page): ${o.label}`, values: o.tokens, opt: o.id, now: true });
  return out;
}
function ghostOf(id) {
  if (!S.rounds || (id !== '@a' && id !== '@b')) return null;
  const c = roundChoices().find((x) => x.id === S.rounds[id === '@a' ? 'a' : 'b']);
  if (!c) return null;
  const src = (c.opt && opt(c.opt)) || baseline(), tokens = { ...src.tokens };
  if (!c.now) for (const [k, v] of Object.entries(c.values)) { const f = fitToken(k, v); if (f !== undefined) tokens[k] = f; }
  return { ...src, id, label: c.label, ghost: true, tokens, base: { ...tokens }, layout: c.now ? src.layout : {}, was: undefined, isNew: false, changes: [], summary: '', from: undefined };
}
function roundsDefault() {
  const cs = roundChoices(), past = cs.filter((c) => !c.now && !c.id.endsWith('-today'));
  return { a: (past[past.length - 1] || cs[0])?.id, b: `now-${S.pick && opt(S.pick) ? S.pick : S.cur}` };
}
function roundsStart() {
  if (!roundChoices().length) return;
  S.rcmpSel ||= roundsDefault();
  S.rounds = { ...S.rcmpSel };
  S.roundsWas = S.roundsWas || S.view;
  S.view = 'side';
  if (S.tool !== 'look') setTool('look');
  renderAll();
}
function roundsStop() {
  if (!S.rounds) return;
  S.rounds = null;
  S.view = S.roundsWas || S.view; S.roundsWas = null;
  renderAll();
}
function roundsSection() {
  const cs = roundChoices();
  if (!cs.length) return '';
  const sel = (S.rcmpSel ||= roundsDefault()), A = cs.find((c) => c.id === sel.a), B = cs.find((c) => c.id === sel.b);
  const pick = (side) => `<select data-rcmp="${side}" aria-label="${side === 'a' ? 'Left' : 'Right'}">${cs.map((c) => `<option value="${esc(c.id)}" ${c.id === sel[side] ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>`;
  let h = `<p class="rk-hint">What was picked in any round, or what the game had then (Today), beside another round or an option on this page.</p>
    <label class="rk-row"><span>Left</span>${pick('a')}</label><label class="rk-row"><span>Right</span>${pick('b')}</label>
    ${S.rounds ? `<button class="rk-btn rk-tinted" data-act="rcmp-stop" title="Show this round's options again (Esc)">${ico('back')}Back to this round</button>` : `<button class="rk-btn" data-act="rcmp" title="Show the two side by side as pictures">${ico('side')}Show side by side</button>`}`;
  if (A && B) {
    const ga = ghostFor(A), gb = ghostFor(B), rows = tokDefs().filter(([k, d]) => d.type !== 'image' && k in ga && k in gb && !same(ga[k], gb[k]));
    const val = (k, d, v) => colorDot(d, v) + esc(d.type === 'bool' ? (v ? 'on' : 'off') : tokVal(k, v) + (d.unit && d.type !== 'select' ? ` ${unitText(d.unit)}` : ''));
    const head = (c) => (c.now ? 'This round' : esc(c.label.replace(/^Round (\d+).*$/, 'Round $1')));
    h += rows.length ? `<table class="rk-rdiff"><thead><tr><th>What differs</th><th>${head(A)}</th><th>${head(B)}</th></tr></thead><tbody>${rows.map(([k, d]) => `<tr><th>${esc(d.label)}</th><td>${val(k, d, ga[k])}</td><td>${val(k, d, gb[k])}</td></tr>`).join('')}</tbody></table>`
      : `<p class="rk-hint">${A.id === B.id ? 'Pick two different ones.' : 'They have the same values.'}</p>`;
  }
  return `<div class="rk-sec rk-rcmp">${foldBox('rcmp', 'Compare two rounds', '', h, !!S.rounds)}</div>`;
}
const colorDot = (d, v) => (d?.type === 'color' ? `<i class="rk-cdot" style="background:${esc(String(v))}"></i>` : '');
const ghostFor = (c) => { // a choice's values, filled in from its option as the page knows it
  const src = (c.opt && opt(c.opt)) || baseline(), out = { ...src.tokens };
  if (!c.now) for (const [k, v] of Object.entries(c.values)) { const f = fitToken(k, v); if (f !== undefined) out[k] = f; }
  return out;
};
// The decision log: one entry per earlier round, oldest first, carried inside the page.
// cfg.history = [{ round, date, pick, pickLabel, stars, overall, reviewers, message, decision, changes }]
const historyList = () => (Array.isArray(cfg.history) ? cfg.history.filter((x) => x && x.round != null) : []);
const logDate = (t) => { const d = new Date(String(t)); return Number.isNaN(+d) ? String(t).slice(0, 10) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const keyWords = (k) => { const [o, n] = String(k).split('#'); return n == null ? (k === 'overall' ? 'the overall note' : k) : n === 'note' ? `the note on ${upper(o)}` : n === 'timing' ? `the timing of ${upper(o)}` : `mark ${upper(o)}${n}`; }; // a note's reference, the way people say it: "mark A2"
function historyPanel() {
  const list = historyList(), done = [...list].reverse(), chg = (a) => `<ul class="rk-changes">${a.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
  const madeIn = (r) => { const x = list.find((y) => +y.round === r - 1)?.changes; return Array.isArray(x) ? x : []; }; // what a round changed is written down with the round before it
  let h = `<div class="rk-sec rk-hist rk-hnow"><h4>Round ${esc(cfg.round)}<small>this page</small></h4>${cfg.question ? `<p class="rk-hint">${esc(cfg.question)}</p>` : ''}${Array.isArray(cfg.changes) && cfg.changes.length ? foldBox('hnow', 'What changed', cfg.changes.length, chg(cfg.changes), false) : ''}</div>` + roundsSection();
  for (const x of done) {
    const who = Array.isArray(x.reviewers) && x.reviewers.length ? ` <small>by ${esc(x.reviewers.join(', '))}</small>` : '', made = madeIn(+x.round);
    h += `<div class="rk-sec rk-hist"><h4>Round ${esc(x.round)}${x.date ? `<small>${esc(logDate(x.date))}</small>` : ''}</h4>`;
    if (x.question) h += `<p class="rk-hint">${esc(x.question)}</p>`;
    h += `<p class="rk-hpick"><span>Picked: <b>${x.pick ? esc(x.pickLabel || x.pick) : 'nothing'}</b></span><span class="rk-hapr">${APPROVAL[x.approval] ? `<span class="rk-apill rk-apr-${esc(x.approval)}">${esc(APPROVAL[x.approval][0])}</span>` : ''}${who}</span></p>`;
    if (x.stars && Object.keys(x.stars).length) h += `<p class="rk-hint">${Object.entries(x.stars).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="rk-hstar">${esc(k)} ★${esc(v)}</span>`).join(' · ')}</p>`;
    if (x.overall) h += `<p>“${esc(x.overall)}”</p>`;
    if (x.decision) h += `<p class="rk-reply">${ico('tick')}<span><b>Decided:</b> ${esc(x.decision)}</span></p>`;
    if (x.message) h += `<p class="rk-lans"><b>${byPerson() ? esc(upper(toWhom())) : 'Agent'}:</b> ${esc(x.message)}</p>`;
    const rt = x.retest && typeof x.retest === 'object' ? x.retest : null, ks = (a) => (Array.isArray(a) ? a.map(String) : []);
    if (rt && (ks(rt.settled).length || ks(rt.still).length)) h += `<p class="rk-lans rk-retestlog"><b>Retest in round ${esc(+x.round + 1)}:</b> ${ks(rt.settled).length} settled${ks(rt.still).length ? `, ${ks(rt.still).length} still not right (${esc(ks(rt.still).map(keyWords).join(', '))})` : ''}${ks(rt.retested).length ? `. ${ks(rt.retested).length} checked at the spot in the build` : ''}.</p>`;
    if (made.length) h += foldBox(`h${x.round}`, 'What changed', made.length, chg(made), false);
    if (x.values && typeof x.values === 'object') h += `<button class="rk-link rk-hsee" data-rcmpwith="r${esc(x.round)}" title="Show ${esc(x.pickLabel || 'its pick')} from round ${esc(x.round)} and this round's option side by side, with the values that differ">${ico('side')}See it beside this round</button>`;
    h += `</div>`;
  }
  return h;
}

function templateParts(o) {
  const t = findTemplate(o.template);
  return t ? $$('[data-part]', t.content).map((el) => ({ name: el.dataset.part, label: el.dataset.label || '', src: partSrc(o, el.dataset.part) })) : [];
}
// Where a part lives in the game or the code: data-src="Assets/UI/HUD.prefab#Canvas/Health" on the part in the
// option's template, else "where": { "health": "..." } in the config. Shown on the page, written into the feedback.
function partSrc(o, name) {
  if (!name) return '';
  const t = o && findTemplate(o.template), el = t && t.content.querySelector(`[data-part="${cssEsc(name)}"][data-src]`);
  const s = el?.dataset.src || (cfg.where && typeof cfg.where === 'object' ? cfg.where[name] : '');
  return typeof s === 'string' ? s.slice(0, 300) : '';
}
function isEdited(o) {
  return Object.keys(o.layout || {}).length > 0 || tokDefs().some(([k]) => !same(o.tokens[k], o.base[k]));
}
function cleanLayout(o) {
  for (const [p, v] of Object.entries(o.layout)) if (!v.dx && !v.dy && (!v.s || v.s === 1) && !v.hide && v.idx == null) delete o.layout[p];
}
function layoutWords(v) {
  const w = [];
  if (v.dx || v.dy) w.push(`moved ${v.dx >= 0 ? '+' : ''}${v.dx || 0}, ${v.dy >= 0 ? '+' : ''}${v.dy || 0}`);
  if (v.s && v.s !== 1) w.push(`scale ${r2(v.s)}`);
  if (v.hide) w.push('hidden');
  if (v.idx != null) w.push(`order ${v.idx + 1}`);
  return w.join(', ');
}

/* ---------- panel events ---------- */
let tokEditing = null;
function setToken(o, k, v) {
  const d = cfg.tokens[k];
  if (tokEditing !== k) { pushUndo(); tokEditing = k; }
  if (d.type === 'px' || d.type === 'number') v = clamp(+v, d.min ?? -1e9, d.max ?? 1e9);
  if (d.type === 'bool') v = !!v;
  o.tokens[k] = v;
  updateTokensLive(o);
  changed();
}
function updateTokensLive(o) {
  poke();
  for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) applyTokens(sc, o);
  for (const l of live) if (l.opt === o.id) try { l.inst.update?.({ ...o.tokens }); } catch (e) { console.error(e); }
  if (cfg.widths) { const h = H; sizeStage(); if (H !== h) { S.z.y += ((H - h) * (+$('.rk-stage', els.stages)?.dataset.scale || 1)) / 2; $$('.rk-stage', els.stages).forEach((st) => { if (!st._w) sizeOf(st); }); fitAll(); } }
  requestAnimationFrame(redrawAll);
}
// a color as people type or paste it: with or without the #, with the opacity at the end or not; three digits once they are done
const hexTyped = (v, done) => { const h = String(v).trim().replace(/^#/, '').toLowerCase(); return /^([0-9a-f]{6}|[0-9a-f]{8})$/.test(h) ? `#${h}` : done && /^[0-9a-f]{3}$/.test(h) ? `#${[...h].map((c) => c + c).join('')}` : null; };
const byKeys = (t) => { try { return t.matches(':focus-visible'); } catch { return false; } };
function onPanelInput(e) {
  const t = e.target, o = opt(S.cur);
  if ('find' in t.dataset) { S.find = t.value; return applyFind(); }
  if (t.type === 'number' && !t.value) return; // emptied to type a new one, or not a number yet ("-"): not a zero
  if (t.dataset.k) {
    const k = t.dataset.k, d = cfg.tokens[k];
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (d.type === 'color') {
      const cur = String(o.tokens[k]), keep = cur.length === 9 ? cur.slice(7) : '';
      if (t.dataset.alpha != null) v = cur.slice(0, 7) + (+v).toString(16).padStart(2, '0');
      else if (t.type === 'color') v = v + keep;
      else { v = hexTyped(v); if (!v) return; if (v.length === 7) v += keep; }
    }
    setToken(o, k, v);
    rowSync(t.closest('.rk-tok'), o, t);
    edBar(o);
  } else if (t.dataset.lay) {
    const sel = S.sel; if (!sel) return;
    if (tokEditing !== 'lay:' + t.dataset.lay) { pushUndo(); tokEditing = 'lay:' + t.dataset.lay; }
    const L = (o.layout[sel.part] ||= {});
    L[t.dataset.lay] = +t.value;
    if (t.nextElementSibling?.tagName === 'OUTPUT') { t.nextElementSibling.textContent = `${r2(+t.value)}×`; t.style.setProperty('--p', fillOf(t.value, +t.min, +t.max, 0).slice(4).split(';')[0]); }
    for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) { const el = partEl(sc, sel.part); if (el) styleLayout(el, L); }
    redrawAll(); changed();
  } else if (t.dataset.cknote) {
    const a = (S.checks[t.dataset.cknote] ||= {});
    a.note = t.value;
    if (!t.value) { delete a.note; if (!a.v) delete S.checks[t.dataset.cknote]; }
    changed();
  } else if (t.dataset.note != null) {
    if (t.dataset.note === '*') S.overall = t.value; else S.notes[t.dataset.note] = t.value;
    changed();
  } else if (t.dataset.mlabel) {
    const m = S.marks.find((x) => x.id === t.dataset.mlabel);
    if (m) { if (/\n/.test(t.value)) t.value = t.value.replace(/\s*\n\s*/g, ' '); m.label = t.value; growText(t); redrawAll(); changed(); }
  } else if (t.dataset.actInput === 'rename') {
    o.label = t.value.trim() || o.label; renderTop(); changed();
  } else if (t.dataset.vtext) {
    const v = (S.verdicts[t.dataset.vtext] ||= {});
    v.text = t.value; changed();
  } else if (t.dataset.showlast != null) {
    S.showLast = t.checked; redrawAll();
  } else if (t.dataset.showothers != null) {
    S.showOthers = t.checked; redrawAll();
  } else if (t.dataset.reviewer != null) {
    setReviewer(t.value); changed(); if (watermarkOn()) refreshWatermark();
  }
}
function onPanelKey(e) {
  const t = e.target;
  // Enter in a value's box is "done": the box lets go, so the next key is a shortcut again and Tab goes on from here
  if (t.dataset?.k && e.key === 'Enter' && t.tagName === 'INPUT') { e.preventDefault(); if (/^(range|checkbox)$/.test(t.type)) return; return t.blur(); }
  if (t.dataset?.cknote && (e.key === 'Enter' || e.key === 'Escape')) { // on to the next open one, or back to the buttons
    e.preventDefault(); e.stopPropagation();
    return ckFocus($(ckBtn((e.key === 'Enter' && ckNext(t.dataset.cknote)) || t.dataset.cknote), els.pbody));
  }
  if (t.dataset?.replyin != null && e.key === 'Enter') { e.preventDefault(); return replyAdd(t.dataset.replyin, t.value); }
  if (t.dataset?.assignin != null && e.key === 'Enter') { e.preventDefault(); if (t.value.trim()) assignSet(t.dataset.assignin, t.value); return; }
  if (t.dataset?.replyin != null && e.key === 'Escape') { e.preventDefault(); S.replyOpen = null; return renderPanel(); }
  if (t.dataset?.newtag && e.key === 'Enter') { e.preventDefault(); const v = t.value; t.value = ''; setTag(t.dataset.newtag, v); queueMicrotask(() => $(`[data-newtag="${cssEsc(t.dataset.newtag)}"]`, els.pbody)?.focus()); }
}
function onPanelChange(e) {
  const t = e.target;
  if ('hex' in t.dataset && hexTyped(t.value, true)?.length === 7 && !hexTyped(t.value)) { t.value = hexTyped(t.value, true); onPanelInput({ target: t }); }
  tokEditing = null;
  if (t.dataset.mfilter) { (S.mf ||= {})[t.dataset.mfilter] = t.value; renderPanel(); redrawAll(); return; }
  if (t.dataset.mfres != null) { (S.mf ||= {}).res = t.checked; renderPanel(); redrawAll(); return; }
  if (t.dataset.mfme != null) { (S.mf ||= {}).me = t.checked; renderPanel(); redrawAll(); return; }
  if (t.dataset.mfpin != null) { (S.mf ||= {}).pin = t.checked; renderPanel(); redrawAll(); return; }
  if (t.dataset.mfunread != null) { (S.mf ||= {}).unread = t.checked; renderPanel(); redrawAll(); return; }
  if (t.dataset.sendsetup != null) { S.sendSetup = t.checked; changed(); renderPanel(); return; }
  if (t.dataset.reviewer != null && cfg.checklist.some((c) => c.for.length)) checkDraw(); // whose checks are whose goes by the name
  if (t.dataset.approval) { S.approval = APPROVAL[t.dataset.approval] ? t.dataset.approval : null; renderPanel(); changed(); }
  if (t.dataset.pick) { S.pick = t.dataset.pick; if (blinded()) { S.blindPick = S.pick; showNames(); } else { renderTop(); changed(); } }
  if (t.dataset.k) {
    tweakSync(opt(S.cur));
    if (t.matches('select, [type=color]') && !byKeys(t)) t.blur(); // chosen with the mouse: the keyboard goes back to the page
  }
  if (t.dataset.lay) { cleanLayout(opt(S.cur)); renderPanel(); }
  if (t.dataset.actInput === 'rename') renderStages();
  if (t.dataset.rcmp) { (S.rcmpSel ||= roundsDefault())[t.dataset.rcmp] = t.value; if (S.rounds) S.rounds = { ...S.rcmpSel }; if (S.rounds) renderStages(); renderPanel(); }
}

const hasModels = (pics) => Object.values(cfg.uses || {}).includes('model') && Object.values(cfg.data?.models || {}).some((s) => typeof s === 'string' && (!pics || isGlb(s) && glbOf(s).prims.some((p) => p.uv)));
const checkList = () => CHECKS.filter(([c]) => (c === 'silhouette' ? hasSilhouettes() : c === 'clay' || c === 'wire' ? hasModels() : c === 'uv' ? hasModels(true) : true));
function openChecks() {
  els.menu.dataset.kind = 'checks';
  menuFromView(`<p>See every option as:</p>` + checkList().map(([c, label]) => `<button role="menuitemradio" data-check="${c}" aria-checked="${(S.check || '') === c}">${esc(label)}</button>`).join(''), 'See every option as');
}
function setCheck(c) {
  S.check = c || '';
  if (S.check === 'mirror' && ['select', 'move', 'measure'].includes(S.tool)) setTool('look');
  renderTools(); renderStages();
  if (S.check) toast(`${CHECKS.find((x) => x[0] === S.check)[1].replace(/([^?])$/, '$1.')} Marks you make now say so. Press C, or View, to change.`);
}

let downAt = null; // where the last press started, so a drag that ends on an option does not count as a click on it
function onClick(e) {
  const fh = e.target.closest('.rk-fhead');
  if (fh && !e.target.closest('button') && !fh.parentElement.dataset.width) return selectOpt(fh.parentElement.dataset.opt);
  const snd = S.tool === 'look' && e.target.closest('.rk-screen [data-sfx]');
  if (snd) playSfx(snd, snd.dataset.sfx);
  const go = S.tool === 'look' && e.target.closest('.rk-screen [data-go]');
  if (go) { e.preventDefault(); return goScreen(go.dataset.go); }
  const sp = e.target.closest('[data-screenpick]');
  if (sp) return goScreen(sp.dataset.screenpick);
  if (e.target.closest('[data-control]')) return; // buttons that belong to a playable option
  const wv = S.view === 'widths' && !S.rounds && e.target.closest('.rk-frame');
  if (wv) return setWidth(+wv.dataset.width);
  const gv = S.view === 'grid' && S.tool === 'look' && e.target.closest('.rk-vp');
  if (gv) {
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return; // a drag (turning a model), not a pick
    const id = gv.parentElement.dataset.opt;
    if (id === S.cur) { S.view = 'single'; renderTop(); renderStages(); changed(); return; }
    return selectOpt(id);
  }
  const b = e.target.closest('button');
  if (!els.menu.hidden && !e.target.closest('.rk-menu, [data-act="check"], [data-act="guides"]')) els.menu.hidden = true;
  if (!e.target.closest('.rk-fly, [data-fly]')) flyClose();
  if (!b || !els.root.contains(b)) return;
  if (b.dataset.fly) return flyToggle(b.dataset.fly, b, e.detail === 0);
  if ('theme' in b.dataset) return setTheme(b.dataset.theme);
  // rows that switch something stay open, so the picture can be seen changing; the others are done once pressed
  if (b.closest('.rk-fly') && !['marks', 'onion', 'diffs', 'loop', 'sect', 'restart', 'step-', 'step+'].includes(b.dataset.act) && !b.dataset.view && !b.dataset.speed) flyClose(byKey);
  if (b.dataset.speed) return mediaAct('speed', +b.dataset.speed);
  const d = b.dataset, o = opt(S.cur);
  if ('check' in d && b.closest('.rk-menu')) { menuClose(byKey); return setCheck(d.check); }
  if (cfg.set && setClick(d)) return;
  if (d.guide && b.closest('.rk-menu')) return setGuide(d.guide, d.v);
  if (d.opt && b.closest('.rk-tabs')) return selectOpt(d.opt);
  if (d.view) { S.view = d.view; if (cfg.set) renderScreens(); renderTop(); renderStages(); changed(); return; }
  if (d.tool) return setTool(d.tool === 'measure' && measuring() ? 'look' : d.tool);
  if (d.width) { if (d.go) { const m = S.marks.find((x) => x.id === d.go); if (m) S.flashNote = noteKey('', m); setTimeout(() => { S.flashNote = null; redrawAll(); }, 2500); } return setWidth(+d.width); }
  if (d.act === 'all-widths') return allWidths();
  if (d.measmode) return measMode(d.measmode);
  if (d.act === 'meas-keep') return measKeep();
  if (d.act === 'meas-dropper') { measDropper(); return; }
  if (d.act === 'meas-done') return setTool('look');
  if (d.color && S.tool === 'select' && selected(S.cur).length) { pushUndo(); for (const m of selected(S.cur)) m.color = d.color; S.color = d.color; renderTools(); redrawAll(); renderPanel(); changed(); return; }
  if (d.color) { S.color = d.color; if (['look', 'select', 'move', 'erase'].includes(S.tool)) S.tool = S.drawn || 'pen'; renderTools(); redrawAll(); return; }
  if (d.act === 'fold') return setFold(!S.fold);
  if (d.panel) {
    if (S.fold && !narrow()) setFold(false);
    if (narrow()) { if (els.root.dataset.sheet === 'peek') setSheet('half'); else if (S.panel === d.panel) setSheet('peek'); }
    S.panel = d.panel; renderPanel(); redrawAll(); return;
  }
  if (d.reset) { pushUndo(); o.tokens[d.reset] = o.base[d.reset]; updateTokensLive(o); tweakSync(o); changed(); return; }
  if (d.mix) return mixInto(o, d.mix, d.group);
  if (d.take) return takeValue(d.take, d.tk);
  if (d.optVals) { selectOpt(d.optVals); if (!els.vals.hidden) keepPlace(els.vals, () => { els.vals.innerHTML = valsTable(); }); return; }
  if (d.layAct && S.sel) return layoutAct(o, S.sel.part, d.layAct);
  if (d.selpart) { S.sel = { opt: o.id, part: d.selpart }; setTool('move'); return; }
  if (d.rate) return rate(d.rate, S.ratings[d.rate] === +d.n ? +d.n - 1 : +d.n);
  if (d.retestone) return retestStart(d.retestone);
  if (d.ck) return checkSay(d.ck, d.v);
  if (d.cknoteopen) { S.ckNote = d.cknoteopen; return checkDraw(`[data-cknote="${cssEsc(d.cknoteopen)}"]`); }
  if (d.ckshow) return checkShow(d.ckshow);
  if (d.act === 'check-go') { S.ckAsk = false; return checkGo(ckOpen().find((c) => c.required)?.id || cfg.checklist[0].id); }
  if (d.act === 'retest') { timingEnd(); return retestStart(); }
  if (d.seeopt) { selectOpt(d.seeopt); return toPart('.rk-others'); }
  if (d.act === 'toteam') return toPart('.rk-others');
  if (d.act === 'tolast') return toPart('.rk-last');
  if (d.rcmpwith) { S.rcmpSel = { ...roundsDefault(), a: d.rcmpwith }; (S.folds ||= {}).rcmp = true; roundsStart(); return toPart('.rk-rcmp'); }
  if (d.act === 'rcmp') return roundsStart();
  if (d.act === 'rcmp-stop') return roundsStop();
  if (d.replyopen) { S.replyOpen = d.replyopen; renderPanel(); queueMicrotask(() => $(`[data-replyin="${cssEsc(d.replyopen)}"]`, els.pbody)?.focus()); return; }
  if (d.replydel) return replyDel(d.replydel, +d.i);
  if (d.resolve) return resolveToggle(d.resolve);
  if (d.pin) return pinToggle(d.pin);
  if (d.react) return reactToggle(d.react, d.rx);
  if (d.reactopen) { S.reactOpen = d.reactopen; renderPanel(); return; }
  if (d.notelink) return copyNoteLink(d.notelink);
  if (d.private) { const m = S.marks.find((x) => x.id === d.private); if (!m) return; pushUndo(); if (m.private) delete m.private; else m.private = true; changed(); renderPanel(); redrawAll(); toast(m.private ? 'Private: it stays here and is never sent' : 'It goes in what you send again', 2200); return; }
  if (d.assignopen) { S.assignOpen = S.assignOpen === d.assignopen ? null : d.assignopen; renderPanel(); return; }
  if (d.assign != null && d.to != null) return assignSet(d.assign, d.to);
  if (d.act === 'forme') { (S.mf ||= {}).me = true; renderPanel(); redrawAll(); return; }
  if (d.act === 'unread') { (S.mf ||= {}).unread = true; renderPanel(); redrawAll(); return; }
  if (d.act === 'allread') { const n = markSeen(newNotes()); if (S.mf) S.mf.unread = false; renderPanel(); redrawAll(); toast(n ? 'All read' : 'Nothing new', 1500); return; }
  if (d.alsoopen) { S.alsoOpen = S.alsoOpen === d.alsoopen ? null : d.alsoopen; renderPanel(); return; }
  if (d.alsoopt) return setAlso(d.mark, (x) => { x.options = x.options.includes(d.alsoopt) ? x.options.filter((i) => i !== d.alsoopt) : [...x.options, d.alsoopt]; });
  if (d.alsonow) { if (S.playing) { setPlaying(false); renderTop(); } const t = r2(loopTime()); return setAlso(d.alsonow, (x, m) => { if (Math.abs((m.t ?? -9) - t) < 0.02 || x.times.some((y) => Math.abs(y - t) < 0.02)) toast('The note is at this moment already. Scrub to another one'); else x.times.push(t); }); }
  if (d.alsodrop) return setAlso(d.mark, (x) => { x.times = x.times.filter((t) => t !== +d.alsodrop); });
  if (d.notemore) { S.moreOpen = S.moreOpen === d.notemore ? null : d.notemore; renderPanel(); $(`[data-notemore="${cssEsc(d.notemore)}"]`, els.pbody)?.focus(); return; }
  if (d.tagopen) { S.tagOpen = S.tagOpen === d.tagopen ? null : d.tagopen; renderPanel(); return; }
  if (d.pri && d.mark) return setPriority(d.mark, d.pri);
  if (d.tag && d.mark) return setTag(d.mark, d.tag);
  if (d.act === 'mfilter-clear') { S.mf = null; renderPanel(); redrawAll(); return; }
  if (d.voice) return voiceToggle(d.voice);
  if (d.imgadd) return pickImages(d.imgadd);
  if (d.imgdel) return imageDelete(d.imgdel, +d.i);
  if (d.imgview) { b.classList.toggle('rk-big'); return; }
  if (d.voicedel) return voiceDelete(d.voicedel);
  if (d.act === 'screen-rec') return screenToggle();
  if (b.dataset.voicepop != null && popMark) return voiceToggle(popMark.id);
  if (b.dataset.imgpop != null && popMark) return pickImages(popMark.id);
  if (d.act === 'approval-clear') { S.approval = null; renderPanel(); changed(); return; }
  if (d.act === 'timing') return S.timing ? timingEnd() : timingStart();
  if (d.rt) return timingAct(d.rt, d.v);
  if (d.rttry) return timingTry(d.rttry, d.v);
  if (d.act === 'accept') return acceptStart();
  if (d.act === 'accept-ok') return acceptSay(true);
  if (d.act === 'accept-no') return acceptSay(false);
  if (d.act === 'accept-back') return acceptBack();
  if (d.act === 'accept-stop') return acceptEnd();
  if (d.act === 'retest-ok') return retestSay(true);
  if (d.act === 'retest-no') return retestSay(false);
  if (d.act === 'retest-skip' || d.act === 'retest-next') return retestNext();
  if (d.act === 'retest-stop') return retestEnd();
  if (d.verdict) {
    const v = (S.verdicts[d.verdict] ||= {}), ok = d.v === 'ok';
    if (v.ok === ok) delete v.ok; else v.ok = ok;
    if (v.ok == null && !v.text) delete S.verdicts[d.verdict];
    renderPanel(); changed(); return;
  }
  if (d.oremove) { const i = others.findIndex((r) => r.name === d.oremove); if (i >= 0) others.splice(i, 1); saveOthers(); redrawAll(); renderPanel(); return; }
  if (d.replay) { const m = S.marks.find((x) => x.id === d.replay); if (m?.play) replayPlay(m.play); return; }
  if (d.clip) { const m = S.marks.find((x) => x.id === d.clip); if (m) saveClip(m); return; }
  if (d.mdel) {
    const l = $$('[data-mlabel]', els.pbody).map((x) => x.dataset.mlabel), i = l.indexOf(d.mdel), next = l[i + 1] || l[i - 1];
    pushUndo(); S.marks = S.marks.filter((m) => m.id !== d.mdel); redrawAll(); renderPanel(); changed(); say('Note deleted. Undo brings it back');
    if (byKey) (next ? $(`[data-mlabel="${cssEsc(next)}"]`, els.pbody) : $('.rk-frame.rk-on .rk-vp', els.stages) || $('.rk-vp', els.stages))?.focus({ preventScroll: true });
    return;
  }
  if (d.mic) return dictate(b, d.mic);
  if (b.classList.contains('rk-mic') && b.closest('.rk-pop')) return dictate(b, 'pop');
  if (d.pickcolor) return startPick(d.pickcolor);
  if (d.spread) return spread(o, d.spread);
  if (d.nudge || d.nscale) return nudge(d.nudge, d.nscale);
  if (d.webgo) { const t = keyNote(d.webgo); if (!t) return; if (t.m.opt !== S.cur) selectOpt(t.m.opt); webGo(t.m); redrawAll(); return; }
  if (d.m3go) { const t = keyNote(d.m3go); if (!t) return; if (t.m.opt !== S.cur) selectOpt(t.m.opt); if (t.m.t != null) { setPlaying(false); seek(+t.m.t); renderTop(); tick(true); } modelGo(t.m); return; }
  if (d.seek != null && d.seek !== '') { setPlaying(false); seek(+d.seek); renderTop(); tick(true); return; }
  if (d.loopspan || d.loop) { const m = d.loop ? { span: d.loop.split('-').map(Number) } : S.marks.find((x) => x.id === d.loopspan); if (m?.span && m.span.every(Number.isFinite)) { S.sect = { a: m.span[0], b: m.span[1] }; seek(m.span[0]); if (!S.playing) setPlaying(true); renderTop(); tick(true); toast(`Looping ${spanText(m.span)}`, 1500); } return; }
  const act = d.act;
  if (!act) return;
  if (act === 'undo' || act === 'redo') return undo(act === 'redo');
  if (act === 'draw') return setTool(MARKING.includes(S.tool) && S.tool !== 'pin' ? 'look' : S.drawn || 'pen');
  if (act === 'reveal') return showNames();
  if (act === 'blind-ok') { els.coach.hidden = true; tryLS(() => localStorage.setItem(KEY + ':blind-ok', '1')); return; }
  if (act === 'nstep') { S.nstep = S.nstep === 1 ? 10 : 1; return renderPanel(); }
  if (act === 'vals') return toggleVals();
  if (act === 'vary') return vary(o);
  if (act === 'duel') return S.duel ? duelEnd(false) : duelStart();
  if (act === 'duel-l') return duelChoose('l');
  if (act === 'duel-r') return duelChoose('r');
  if (act === 'duel-tie') return duelChoose('tie');
  if (act === 'vals-all') { S.valsAll = !S.valsAll; keepPlace(els.vals, () => { els.vals.innerHTML = valsTable(); }); return; }
  if (act === 'help') { els.coach.hidden = true; tryLS(() => localStorage.setItem('rk:coach:1', '1')); return toggleHelp(); }
  if (act === 'coach-ok') { els.coach.hidden = true; tryLS(() => localStorage.setItem('rk:coach:1', '1')); news(); return; }
  if (act === 'news-ok') { els.coach.hidden = true; tryLS(() => localStorage.setItem(els.coach.dataset.news, '1')); delete els.coach.dataset.news; return renderPanel(); }
  if (act === 'sheet') { if (b._moved) { b._moved = false; return; } return setSheet(els.root.dataset.sheet === 'peek' ? 'half' : 'peek'); }
  if (act === 'marks') { S.showMarks = !S.showMarks; renderTools(); redrawAll(); return; }
  if (act === 'onion') return setOnion(!S.onion);
  if (act === 'real') return realSize();
  if (act === 'real-set') return realSet();
  if (act === 'real-close') { els.cal.hidden = true; return; }
  if (act === 'real-ok') { tryLS(() => localStorage.setItem('rk:pxmm', S.calmm * (window.devicePixelRatio || 1))); els.cal.hidden = true; return realSize(true); }
  if (act === 'check') { if (els.menu.hidden) openChecks(); else els.menu.hidden = true; return; }
  if (act === 'live' || act === 'live-now') return liveToggle();
  if (act === 'guides') { if (els.menu.hidden || els.menu.dataset.kind !== 'guides') openGuides(); else els.menu.hidden = true; return; }
  if (act === 'backdrop') {
    if (S.backdrop) { URL.revokeObjectURL(S.backdrop.url); S.backdrop = null; renderTools(); renderStages(); return; }
    return els.file.click();
  }
  if (['play', 'restart', 'loop', 'mute', 'speed', 'step-', 'step+'].includes(act)) return mediaAct(act);
  if (act === 'spannote') return addSpanNote();
  if (act === 'sect') return toggleSect();
  if (act === 'send') return send();
  if (act === 'sent-close') { dialog(els.sent, false); els.send.focus(); return; }
  if (act === 'copy') return copyDigest();
  if (act === 'copy-link') return copyLink();
  if (act === 'save-file') { const n = saveFile(); return window.claude?.use || inApp() ? undefined : toast(`Saved as ${n}`); } // in an artifact frame the save says how it went
  if (act === 'open-file') return els.jsonfile.click();
  if (act === 'pictures') { savePictures(); return; }
  if (act === 'print') return printSummary();
  if (act === 'save-summary') { const done = (n) => { if (!window.claude?.use) toast(`Saved as ${n}`); }; return hiddenDrawings() ? void withAll(saveSummary).then(done) : done(saveSummary()); }
  if (act === 'dup') return duplicate(o);
  if (act === 'reset-opt') { pushUndo(); o.tokens = { ...o.base }; o.layout = {}; renderAll(); changed(); toast(`${o.label} is as it was`, 5000, ['Undo', () => undo()]); return; }
  if (act === 'keep-one') return keepOne(o);
  if (act === 'mix') { S.mixOpen = !S.mixOpen; renderPanel(); if (S.mixOpen) $('.rk-mix', els.pbody)?.scrollIntoView?.({ block: 'nearest' }); return; }
  if (act === 'del-opt') { pushUndo(); S.opts = S.opts.filter((x) => x !== o); S.marks = S.marks.filter((m) => m.opt !== o.id); optsGone(); renderAll(); changed(); toast(`${o.label} is deleted`, 5000, ['Undo', () => undo()]); }
}

function rate(id, n) {
  const had = document.activeElement?.matches?.('.rk-star');
  if (n) S.ratings[id] = n; else delete S.ratings[id];
  renderPanel(); renderTop(); changed();
  if (byKey && had) $(`.rk-star[data-rate="${cssEsc(id)}"][data-n="${n || 1}"]`, els.pbody)?.focus();
}
function selectOpt(id) {
  if (!opt(id)) return;
  const before = moments();
  S.cur = id;
  if (S.cmp === id) S.cmp = S.opts.find((x) => x.id !== id)?.id;
  renderTop();
  if (moments() !== before) { renderMoments(); tick(true); }
  if (S.view === 'grid') $$('.rk-frame', els.stages).forEach((f) => f.classList.toggle('rk-on', f.dataset.opt === id));
  else renderStages();
  renderPanel();
}
function setTool(t) {
  if (mirrored() && ['select', 'move', 'measure'].includes(t)) setCheck(''); // these work on the picture as it is
  const was = S.tool;
  S.tool = t;
  measDrag = null; S.meas = S.mhov = null; loupe(null);
  if (DRAWS.includes(t)) S.drawn = t; // Draw comes back to the shape used last
  // on a phone: room to draw, the marking bar takes the panel's place; back to Look brings the panel back as it was
  if (narrow() && (MARKING.includes(t) || t === 'measure')) { if (els.root.dataset.sheet !== 'peek') { S.sheetWas = S.sheet; setSheet('peek'); } }
  else if (S.sheetWas) { setSheet(S.sheetWas); S.sheetWas = null; }
  if (t !== 'move') S.sel = null;
  else { S.panel = 'tweak'; if (was !== t) els.pbody.scrollTop = 0; } // its controls are there, first in the list
  if (t !== 'select') S.msel = [];
  else {
    if (!S.showMarks) S.showMarks = true;
    if (!S.marks.some((m) => m.opt === S.cur && m.kind !== 'span')) toast(`Nothing of yours is drawn on ${opt(S.cur).label} yet. Once there is, this moves, resizes and turns it.`, 4500);
  }
  renderTools(); redrawAll(); renderPanel();
}
function layoutAct(o, part, act) {
  pushUndo();
  const L = (o.layout[part] ||= {});
  if (act === 'hide') L.hide = !L.hide;
  else if (act === 'reset') delete o.layout[part];
  else {
    const sc = $(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages);
    const el = sc && partEl(sc, part);
    if (el?.parentElement) {
      const sibs = [...el.parentElement.children].filter((c) => c.dataset.part);
      const i = sibs.indexOf(el);
      L.idx = clamp(i + (act === 'earlier' ? -1 : 1), 0, sibs.length - 1);
    }
  }
  cleanLayout(o);
  renderStages(); renderPanel(); changed();
}
function duplicate(src) {
  pushUndo();
  S.seq = (S.seq || 0) + 1;
  const o = { ...clone(src), id: `mine-${S.seq}`, label: `My version ${S.seq}`, mine: true, fam: undefined, guest: undefined, from: src.from || src.id, summary: '', real: undefined };
  if (!src.mine) o.base = { ...src.base };
  S.opts.push(o);
  S.cur = o.id;
  renderAll(); changed();
  toast(`${o.label} starts from ${src.label}. Tweak away.`);
}

/** Three versions of `src` that differ only in token k (a sixth of its range apart), shown side by side. */
function spread(src, k) {
  const d = cfg.tokens[k]; if (!d) return;
  const min = d.min ?? 0, max = d.max ?? (d.type === 'px' ? 100 : 2), step = d.step ?? (d.type === 'px' ? 1 : 0.05);
  const snap = (x) => +(min + Math.round((clamp(x, min, max) - min) / step) * step).toFixed(6);
  const sixth = (max - min) / 6, mag = 10 ** Math.floor(Math.log10(sixth || 1)); // a round gap: 1, 2 or 5 times a power of ten
  const v = snap(+src.tokens[k]), gap = Math.max(step, [5, 2, 1].map((m) => m * mag).find((g) => g <= sixth) || mag);
  const start = v - gap < min ? v : v + gap > max ? v - 2 * gap : v - gap;
  const vals = [...new Set([0, 1, 2].map((i) => snap(start + i * gap)))];
  if (vals.length < 2) return toast(`${d.label} has no room to spread`);
  pushUndo();
  const unit = unitText(d.unit) || (d.type === 'px' ? 'px' : '');
  const fam = `fam-${(S.seq || 0) + 1}`;
  const made = vals.map((val) => {
    S.seq = (S.seq || 0) + 1;
    const o = { ...clone(src), id: `mine-${S.seq}`, label: cutAt(`${d.label} ${val}${unit}`, 40), mine: true, fam, guest: undefined, from: src.from || src.id, summary: `${src.label} with ${d.label} at ${val}${unit}`, real: undefined };
    if (!src.mine) o.base = { ...src.base };
    o.tokens = { ...o.tokens, [k]: val };
    S.opts.push(o);
    return o;
  });
  S.cur = (made.find((o) => o.tokens[k] === v) || made[0]).id;
  if (!narrow()) S.view = 'grid';
  renderAll(); changed(); toFrame(made[0].id);
  toast(`${made.length} versions of ${src.label}: ${d.label} ${vals.join(' / ')}${unit}. ${coarse() ? 'Swipe' : 'Click'} through them, then “Keep only this one”.`);
}

/* ---------- keyboard: the place of a person who works without a mouse ----------
   The page is drawn again after most presses, which takes the control in use away. Whoever works with the keyboard would
   start again at the top of the page each time, so the same control gets the focus back, or the one now in its place. */
let byKey = true; // how the page is used right now: with keys, until the pointer is pressed, and again from the next Tab
const writes = (t) => !!t?.tagName && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(range|color|checkbox|radio|button|file)$/.test(t.type)));
const usable = (el) => el.isConnected && !el.disabled && !el.closest('[hidden]') && (!els.root.getClientRects().length || (el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'));
const stops = (box) => $$('a[href],button,input,select,textarea,summary,[tabindex]', box).filter((x) => x.tabIndex >= 0 && usable(x));
function placeOf(box = els.root, a = document.activeElement) {
  if (a?.closest?.('.rk-screen')) a = a.closest('.rk-vp'); // something inside an option: its picture
  if (!a || a === box || !box.contains(a)) return null;
  const own = [...a.attributes].filter((x) => x.name.startsWith('data-')).map((x) => (/^data-hold/.test(x.name) ? `[${x.name}]` : `[${x.name}="${cssEsc(x.value)}"]`)).join('');
  const sel = a.tagName.toLowerCase() + (/^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(a.tagName) ? own : a.classList[0] ? '.' + a.classList[0] : '');
  let caret = null; try { caret = writes(a) ? [a.selectionStart, a.selectionEnd] : null; } catch {}
  return { box, sel, n: $$(sel, box).indexOf(a), at: stops(box).indexOf(a), caret };
}
function backTo(p) {
  if (!p) return;
  const all = $$(p.sel, p.box), list = stops(p.box);
  const el = [all[p.n], ...all].find((x) => x && usable(x)) || (p.box === els.stages && $('.rk-cell[data-on] .rk-cpic, .rk-frame.rk-on .rk-vp, .rk-vp', p.box)) || list[Math.min(Math.max(0, p.at), list.length - 1)];
  el?.focus({ preventScroll: true });
  if (p.caret && el && writes(el)) try { el.setSelectionRange(...p.caret); } catch {}
}
// draw box again; for who uses the pointer only a field being written in gets the focus back (a value is done once it is entered), so the shortcuts keep working
function keepPlace(box, draw) {
  const a = document.activeElement, p = a && box.contains(a) && (byKey || (writes(a) && !a.matches('.rk-hex,.rk-num-in'))) ? placeOf(box, a) : null;
  draw();
  const now = document.activeElement;
  if (p && now !== a && (!now || now === document.body)) backTo(p);
}
// Something opened over the page or under the pictures (a dialog, a menu, a question): the keyboard goes there, and back when it closes.
function enter(box, el) { if (!box.contains(document.activeElement)) box._from = placeOf(); el?.focus({ preventScroll: true }); }
function leave(box, had = box.contains(document.activeElement)) {
  const p = box._from, now = document.activeElement; box._from = null;
  if (byKey && (had || !now || now === document.body)) backTo(p);
}
// A question bar: what it asks is said, and a press on a button that opened it goes on to its own first button.
function ask(bar, first) {
  const a = document.activeElement;
  const q = $('.rk-duelq', bar)?.textContent.replace(/\s+/g, ' ').trim();
  if (first || q !== bar._q) say(bar._q = q);
  if (first) enter(bar, byKey && a && a !== document.body ? $('button', bar) : null);
}
function within(box, e) { // Tab goes round inside a box that is open over the page
  const l = stops(box), i = l.indexOf(document.activeElement);
  if (!l.length || (e.shiftKey ? i > 0 : i >= 0 && i < l.length - 1)) return;
  e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus();
}
// Arrow keys inside a control made of several buttons: the option tabs, the panel tabs, the stars of one option, a menu
function arrowsIn(t, e) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], end = e.key === 'Home' ? 0 : e.key === 'End' ? -1 : null;
  if (!step && end == null) return false;
  if (t.matches('.rk-star')) {
    const id = t.dataset.rate, n = end === 0 ? 1 : end === -1 ? 5 : clamp((S.ratings[id] || 0) + step, 0, 5);
    rate(id, n); if (!n) say('No stars');
    return true;
  }
  const box = t.closest('[role=tablist],.rk-menu,.rk-fly');
  if (!box || t.tagName !== 'BUTTON') return false;
  const l = $$('button', box).filter(usable), to = l[end != null ? (end + l.length) % l.length : (l.indexOf(t) + step + l.length) % l.length];
  if (!to) return false;
  if (box.matches('[role=tablist]')) { const d = to.dataset; to.focus(); if (d.opt) selectOpt(d.opt); else { S.panel = d.panel; renderPanel(); redrawAll(); } } else to.focus();
  return true;
}
let heldBy = null; // a Hold button held with Space or Enter
function holdKey(t, e) {
  const b = t.closest('[data-hold],[data-holdwas],[data-holdown]');
  if (!b) return false;
  e.preventDefault();
  if (e.repeat || heldBy) return true;
  heldBy = e.key;
  if (b.dataset.hold != null) { S.flash = true; renderStages(); } else if (b.dataset.holdwas != null) { S.wasHold = b.dataset.holdwas; S.wasBy = 'key'; renderStages(); } else ownHold(S.cur);
  return true;
}
function heldEnd() {
  heldBy = null;
  if (S.flash) { S.flash = false; renderStages(); }
  if (S.wasHold && S.wasBy === 'key') { S.wasHold = null; S.wasBy = null; renderStages(); }
  if (S.ownHold) ownHold(null);
}
function bindKeys() {
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  // While a Japanese, Chinese or Korean word is being put together, Enter and Escape are the keyboard's own: they take or drop the word.
  els.root.addEventListener('keydown', (e) => { if (e.isComposing || e.keyCode === 229) e.stopPropagation(); }, true);
  addEventListener('pointerdown', () => { byKey = false; }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Tab') byKey = true; }, true);
  // The key as an English keyboard has it: other alphabets by where the key is, the number row of a French one without Shift.
  const PUNCT = { Comma: ',<', Period: '.>', Slash: '/?', BracketLeft: '[{', BracketRight: ']}', Backslash: '\\|', Equal: '=+' };
  const keyOf = (e) => {
    const c = e.code || '', one = e.key.length === 1, far = one && e.key >= '\u0370'; // Greek, Cyrillic, Hebrew, Arabic, Thai...
    if (far && /^Key[A-Z]$/.test(c)) return c[3].toLowerCase();
    if (one && /^Digit\d$/.test(c) && !e.shiftKey && !e.ctrlKey && !e.altKey && !/\d/.test(e.key)) return c[5];
    return far && PUNCT[c] ? PUNCT[c][e.shiftKey ? 1 : 0] : e.key;
  };
  // record your play: keys and on-screen controls of the playable option that has the keyboard
  addEventListener('keydown', (e) => { if (S.keysTaken && !e.repeat && !typing(e.target) && e.key !== 'Escape') recDown(keyName(e)); }, true);
  addEventListener('keyup', (e) => recUp(keyName(e)), true);
  els.stages.addEventListener('pointerdown', (e) => {
    const c = e.target.closest?.('[data-control]');
    if (c && S.keysTaken && c.dataset.control !== 'play' && c.closest('.rk-screen')?.dataset.option === S.keysTaken) recDown('control:' + c.dataset.control);
  }, true);
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { for (const k of Object.keys(rec?.down || {})) if (k.startsWith('control:')) recUp(k); }, true);
  // Tab out of a field whose value was typed: the panel is drawn again on the way out, and the next control with it
  els.pbody.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const t = e.target, p = placeOf(els.pbody, t);
    setTimeout(() => {
      const a = document.activeElement;
      if (!p || t.isConnected || (a && a !== document.body && !(els.pbody.contains(a) && $$(p.sel, els.pbody)[p.n] === a))) return;
      const was = $$(p.sel, els.pbody)[p.n], l = stops(els.root), i = l.indexOf(was);
      l[i < 0 ? 0 : i + (e.shiftKey ? -1 : 1)]?.focus();
    }, 0);
  });
  // a menu closes when the keyboard moves on
  for (const f of $$('.rk-fly,.rk-menu', els.root)) f.addEventListener('focusout', (e) => { const to = e.relatedTarget; if (to && !f.contains(to) && !to.closest('[data-fly]')) f === els.menu ? menuClose() : flyClose(); });
  addEventListener('keydown', (e) => {
    const t = e.target?.matches ? e.target : document.body, over = $$(DIALOGS, els.root).pop();
    if (over) { // a dialog: nothing behind it answers
      if (e.key === 'Tab') return within(over, e);
      if (e.key === 'Escape') { e.preventDefault(); return dialog(over, false); }
      if (writes(t) || (over === els.sent) || (over === els.help && e.key !== '?')) return;
    }
    if (e.key === 'Escape' && t.closest('.rk-fly,.rk-menu')) { e.preventDefault(); return els.menu.hidden ? flyClose(true) : menuClose(true); }
    if (writes(t) || t.tagName === 'SELECT') return;
    if (S.keysTaken && S.keysTaken === S.cur) return; // a playable option has the keyboard
    const key = keyOf(e), k = key.toLowerCase(), altGr = e.altKey && /^[[\]\\]$/.test(key); // [ ] and \ need AltGr or Option on many keyboards
    const press = e.key === 'Enter' || (e.key === ' ' && byKey);
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (press && holdKey(t, e)) return;
      if (press && t.closest('button,a[href],summary,input,audio,video')) return; // the control in hand is pressed, not a shortcut
      if (t.matches('input[type=range],input[type=radio],audio,video') && /^(Arrow|Home|End|Page)/.test(e.key)) return;
      if (arrowsIn(t, e)) return e.preventDefault();
      if (pictureKey(t, e)) return e.preventDefault();
      if (!lettersOn() && e.key.length === 1 && e.key !== ' ') return;
    }
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return undo(e.shiftKey); }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); return undo(true); }
    if ((e.ctrlKey || e.metaKey) && S.tool === 'select' && (k === 'c' || k === 'v' || k === 'd')) {
      if (k === 'd' && selected(S.cur).length) { e.preventDefault(); copyMarks(true); return pasteMarks(true); }
      if (k === 'c' && selected(S.cur).length) { e.preventDefault(); return copyMarks(); }
      if (k === 'v' && S.markClip?.length) { e.preventDefault(); return pasteMarks(); }
    }
    if ((e.ctrlKey || e.metaKey || e.altKey) && !altGr) return;
    if (checkKey(e, k)) return;
    if (/^[1-9]$/.test(key) && S.opts[+key - 1]) return selectOpt(S.opts[+key - 1].id);
    if (e.key === ' ' && e.shiftKey && isEdited(opt(S.cur))) { e.preventDefault(); if (!e.repeat && !S.ownHold) ownHold(S.cur); return; }
    if (e.key === ' ' && !blinded() && (S.view === 'single' || S.view === 'side') && S.cur !== baseline().id) {
      e.preventDefault();
      if (!S.flash) { S.flash = true; renderStages(); }
      return;
    }
    if (k === 'b' && opt(S.cur)?.was) { if (!e.repeat && !S.wasHold) { S.wasHold = S.cur; S.wasBy = 'key'; renderStages(); } return; }
    if (S.tool === 'select' && S.msel?.length) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return dropSelected(); }
      if (e.key === 'Escape') { S.msel = []; return redrawAll(); }
      if (e.key.startsWith('Arrow')) { e.preventDefault(); const n = e.shiftKey ? 10 : 1; return nudgeMarks(e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0, e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0); }
    }
    if (cfg.set && setKeys(e, k)) return;
    if (measKey(e)) return;
    if (e.key === '-' && !need.audioOnly) return setTool(measuring() ? 'look' : 'measure');
    const tool = TOOLS.find((t) => t[2] && t[2] === k);
    if (tool) return tool[0] === 'move' && !need.move ? undefined : setTool(tool[0]);
    if (k === 'g') { S.view = S.view === 'grid' ? 'single' : 'grid'; renderTop(); renderStages(); return; }
    if (k === 's') { S.view = S.view === 'side' ? 'single' : 'side'; renderTop(); renderStages(); return; }
    if (k === 'c' && !need.audioOnly) { const list = checkList(); return setCheck(list[(list.findIndex((c) => c[0] === (S.check || '')) + 1) % list.length][0]); }
    if (k === 't' && S.opts.length > 1) return toggleVals();
    if (k === 'i') return vary();
    if (k === 'u' && S.opts.length > 2) return S.duel ? duelEnd(false) : duelStart();
    if (S.accept) {
      if (k === 'y') return acceptSay(true);
      if (k === 'n') return acceptSay(false);
      if (e.key === 'ArrowLeft') { e.preventDefault(); return acceptBack(); }
    }
    if (S.retest && !S.retest.why) {
      if (k === 'y') return retestSay(true);
      if (k === 'n') return retestSay(false);
      if (e.key === 'ArrowRight') { e.preventDefault(); return retestNext(); }
    }
    if (S.duel && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || key === '=')) { e.preventDefault(); return duelChoose(e.key === 'ArrowLeft' ? 'l' : e.key === 'ArrowRight' ? 'r' : 'tie'); }
    if (key === '/') { e.preventDefault(); return focusFind(); }
    if (k === 'm') { S.showMarks = !S.showMarks; renderTools(); redrawAll(); return; }
    if (k === 'f' && !narrow()) return setFold(!S.fold);
    if (k === 'r') return mediaAct('restart');
    if (k === 'w' && !need.audioOnly) { S.view = S.view === 'wipe' ? 'single' : 'wipe'; renderTop(); renderStages(); return; }
    if (k === 'l' && !need.audioOnly) { S.view = S.view === 'overlay' ? 'single' : 'overlay'; renderTop(); renderStages(); return; }
    if (k === 'n' && need.onion) return setOnion(!S.onion);
    if (k === 'k') return mediaAct('play');
    if (key === '<' || key === '>' || (e.shiftKey && ((key === ',' && (e.code || 'Comma') === 'Comma') || (key === '.' && (e.code || 'Period') === 'Period')))) return jumpMoment(key === '>' || key === '.' ? 1 : -1);
    if (key === ',' || key === '.') return mediaAct(key === '.' ? 'step+' : 'step-'); // a French . needs Shift, on another key
    if ((key === '[' || key === ']') && loopLen()) return setSectEnd(key === '[' ? 'a' : 'b', loopTime());
    if (key === '\\' && S.sect) return toggleSect();
    if (k === 'j' && loopLen()) return addSpanNote();
    if (k === 'y' && loopLen() && !need.audioOnly) return S.timing ? timingEnd() : timingStart();
    if (key === '?') return toggleHelp();
    if (key === '0') return resetZoom();
    if (k === 'escape') { if (!els.menu.hidden) return menuClose(true); if ($('.rk-fly:not([hidden])', els.root)) return flyClose(true); if (picking) return stopPick(); if (S.timing) return timingEnd(); if (S.retest) return retestEnd(); if (S.accept) return acceptEnd(); if (S.rounds) return roundsStop(); if (S.duel) return duelEnd(false); if (cfg.set && S.view !== 'grid' && !S.sel) return setAll(); S.sel = null; redrawAll(); renderPanel(); return; }
    if (S.tool === 'move' && S.sel && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const o = opt(S.sel.opt), L = (o.layout[S.sel.part] ||= {}), n = e.shiftKey ? 10 : 1;
      if (tokEditing !== 'nudge') { pushUndo(); tokEditing = 'nudge'; }
      if (e.key === 'ArrowLeft') L.dx = (L.dx || 0) - n;
      if (e.key === 'ArrowRight') L.dx = (L.dx || 0) + n;
      if (e.key === 'ArrowUp') L.dy = (L.dy || 0) - n;
      if (e.key === 'ArrowDown') L.dy = (L.dy || 0) + n;
      for (const sc of $$(`.rk-screen[data-option="${cssEsc(o.id)}"]`, els.stages)) { const el = partEl(sc, S.sel.part); if (el) styleLayout(el, L); }
      cleanLayout(o); redrawAll(); changed();
    }
  });
  addEventListener('keyup', (e) => {
    if (heldBy && e.key === heldBy) { e.preventDefault(); return heldEnd(); }
    if (e.key === ' ' && S.flash) { e.preventDefault(); S.flash = false; renderStages(); }
    if ((e.key === ' ' || e.key === 'Shift') && S.ownHold) ownHold(null);
    if (keyOf(e).toLowerCase() === 'b' && S.wasHold && S.wasBy === 'key') { S.wasHold = null; S.wasBy = null; renderStages(); }
    if (e.key.startsWith('Arrow') && tokEditing === 'nudge') { tokEditing = null; renderPanel(); }
  });
  addEventListener('blur', () => { heldBy = null; if (S.flash || S.wasHold || S.ownHold) { S.flash = false; S.wasHold = null; S.ownHold = null; renderStages(); } });
}

/* ---------- capabilities ---------- */
async function connect() {
  let db;
  const start = clone(snapshot()), startText = DR.text; // what was here before anyone could work on it
  DR.wait = !!window.claude?.use;
  if (window.claude?.use) {
    const use = (n) => window.claude.use(n).catch(() => null);
    use('dictation').then((d) => { caps.dictation = d; if (d) { setupDictation(d); renderPanel(); $('.rk-pop .rk-mic', els.root).hidden = false; } });
    use('sample').then((s) => { caps.sample = s; if (s) { renderPanel(); bindAsk(); } });
    use('downloads').then((d) => { caps.downloads = d; }); // Save file and Summary page: a page in an artifact frame can't download by itself
    let user;
    [db, user] = await Promise.all([use('db'), use('user')]);
    caps.user = user;
    caps.uid = user ? await user.id().catch(() => null) : null;
  } else {
    // served by tools/serve.mjs on this computer: feedback goes to files the agent reads (ReviewKit/db/...)
    db = await localDb();
    if (db) caps.uid = 'local';
  }
  caps.db = db;
  if (!db) { DR.wait = false; tellKept(); return; }
  let done;
  dbBusy = new Promise((r) => { done = r; }); // nothing is written before what is there was read
  try {
    const [snap, st] = await withTimeout(Promise.all([db.doc(docPath()).get(), db.doc(statePath()).get().catch(() => null)]), 10000);
    if (snap?.exists) {
      const data = snap.data();
      const saved = st?.exists ? st.data() : data.state; // pages before 0.8 kept the session inside the feedback
      lastSent = data.status !== 'draft' && data.sentAt ? data.sentAt : null;
      if (saved && saved.v === 1) {
        const local = parse(startText), had = tryLS(() => localStorage.getItem(draftKey() + ':db')), at = dbId(saved);
        dbSeen = clone(saved); dbAt = statePath(); dbTrail = [at];
        if (local && had && had === at) { if (local.id !== saved.id) rev++; } // the db is as this browser left it
        else if (local && had && (had !== local.id || (saved.trail && !saved.trail.includes(had)))) { if (takeIn(clone(saved), null)) showTaken(); rev++; } // both went on apart: both stay
        else if (!local || (saved.at || 0) > (local.at || 0)) { if (takeIn(clone(saved), noPrivate(start))) showTaken(); }
        else rev++;
      }
    }
  } catch (e) { console.warn('review kit: could not read saved feedback', e); }
  dbBusy = null; done();
  DR.wait = false; tellKept();
  if (rev !== dbRev) dbTimer = setTimeout(() => saveDb('draft'), 1000);
  try {
    db.doc(`agent/${cfg.review}`).onSnapshot((snap) => {
      if (!snap.exists) return;
      const m = snap.data();
      if (!m) return;
      showAgent(m);
      showBanner(m);
    }, () => {});
  } catch {}
}
function showBanner(m) {
  if (!cleanText(m?.message)) return;
  els.banner.hidden = false;
  els.banner.textContent = '';
  const b = document.createElement('b'); b.textContent = `From ${toWhom()}: `;
  const sp = document.createElement('span'); sp.textContent = cleanText(m.message);
  const x = document.createElement('button'); x.textContent = '×'; x.className = 'rk-x'; x.setAttribute('aria-label', 'Hide'); x.title = 'Hide';
  x.onclick = () => { els.banner.hidden = true; };
  els.banner.append(b, sp, x);
  say(b.textContent + sp.textContent);
}
// The same db interface as the artifact's, over tools/serve.mjs: doc(path).get(), .set(data), .onSnapshot(cb).
async function localDb() {
  if (!/^https?:$/.test(location.protocol) || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || !window.fetch) return null;
  try {
    const r = await withTimeout(fetch('/__review/ping', { cache: 'no-store' }), 3000);
    if (!r.ok || !(await r.json()).reviewKit) return null;
  } catch { return null; }
  const url = (p) => '/__review/doc?path=' + encodeURIComponent(p);
  const snap = (d) => ({ exists: d != null, data: () => d });
  return {
    local: true,
    doc: (p) => ({
      async get() {
        const r = await fetch(url(p), { cache: 'no-store' });
        if (r.status === 404) return snap(null);
        if (!r.ok) throw new Error('read failed: ' + r.status);
        return snap(await r.json());
      },
      async set(d, closing) {
        const body = JSON.stringify(d), put = (keepalive) => fetch(url(p), { method: 'PUT', headers: { 'content-type': 'application/json' }, body, ...(keepalive ? { keepalive } : {}) });
        const r = await (closing === true && new Blob([body]).size < 6e4 ? put(true).catch(() => put()) : put()); // a small one goes through even when the page is closing
        if (!r.ok) throw new Error('save failed: ' + r.status);
      },
      onSnapshot(cb) {
        let last = '';
        const tick = async () => {
          try {
            const r = await fetch(url(p), { cache: 'no-store' });
            if (!r.ok) return;
            const t = await r.text();
            if (t !== last) { last = t; cb(snap(JSON.parse(t))); }
          } catch {}
        };
        tick();
        const id = setInterval(tick, 2000);
        return () => clearInterval(id);
      },
    }),
  };
}
function showAgent(m) {
  if (!isObj(m)) return;
  const said = (x) => cleanMap(m.round == null || cleanNum(m.round) === +cfg.round ? x : {}, (v) => cleanNote(isObj(v) ? v.text : v));
  agentMsg.message = cleanText(m.message);
  agentMsg.replies = said(m.replies);
  agentMsg.notes = said(m.notes);
  redrawAll(); renderPanel();
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
// A window with a name of its own (someone else in a live review) saves beside the browser's own feedback, not over it.
const ownWindow = () => { const k = draftKey(), i = k.indexOf('@'); return i < 0 ? '' : '-' + encodeURIComponent(k.slice(i + 1)).replace(/%/g, '_').slice(0, 40); };
const docPath = () => `feedback/${cfg.review}-r${cfg.round}-${(caps.uid || 'anon').replace(/[^\w-]/g, '').slice(0, 24) || 'anon'}${ownWindow()}`;
// The page's own session (to pick up where the developer left off) lives apart, so the agent's document stays small.
const statePath = () => docPath().replace(/^feedback\//, 'state/');
// What the agent reads, short things first: the digest is near the top.
function forAgent(doc) {
  const { kit, review, round, status, sentAt, updatedAt, reviewer, pick, digest: dg, apply, overall, title, question, stage, options, blind, ...more } = doc;
  delete more.state;
  return { kit, review, round, status, ...(sentAt ? { sentAt } : {}), updatedAt, ...(reviewer ? { reviewer } : {}), pick, digest: dg, ...(apply ? { apply } : {}), overall, title, question, stage, ...(blind ? { blind } : {}), ...more, options };
}
async function putFeedback(doc, closing) { // closing: the page may be going away
  await withTimeout(caps.db.doc(docPath()).set(forAgent(doc), closing), 15000);
  if (closing) return;
  // the session is a convenience: if it can't be saved, the feedback still went through
  const st = { ...doc.state, trail: dbTrail.slice(-40) };
  await withTimeout(caps.db.doc(statePath()).set(st), 15000).then(() => {
    DR.noDb = false; dbWas = dbSeen; dbSeen = clone(st);
    tryLS(() => localStorage.setItem(draftKey() + ':db', dbId(st)));
  }, (e) => { DR.noDb = true; console.warn('review kit: session not saved', e); });
}
function noPrivate(s) { // what of a session leaves this browser: not the private notes, nor what you said under one, even one you deleted since
  if (!s) return s;
  const pub = (l) => listOf(l).filter((m) => m && !m.private), marks = pub(s.marks), away = s.away && { ...s.away, marks: pub(s.away.marks) };
  const out = new Set([...marks, ...pub(away?.marks)].map((m) => m.id));
  return { ...s, marks, ...(away ? { away } : {}), team: Object.fromEntries(Object.entries(s.team || {}).filter(([k]) => k[0] !== '|' || out.has(k.slice(1)))) };
}
const dbId = (s) => String(s.id || s.at);
// Another browser or device may have saved since: theirs is taken in before yours is written.
async function takeDb() {
  const at = statePath(), st = await withTimeout(caps.db.doc(at).get(), 5000).catch(() => null), t = st?.exists ? st.data() : null;
  if (dbAt !== at) { dbAt = at; dbSeen = dbWas = null; dbTrail = []; }
  if (t?.v !== 1) return;
  const id = dbId(t), was = dbSeen;
  if (was && id === dbId(was)) return;
  dbSeen = clone(t); dbTrail.push(id);
  if (id === tryLS(() => localStorage.getItem(draftKey() + ':db'))) return; // another tab here saved it: what it holds came with the draft
  const news = takeIn(clone(t), noPrivate(!was || !t.trail || t.trail.includes(dbId(was)) ? was : dbWas)); // they had what I saved, or both saved at once
  if (news) { showTaken(); rev++; keepDraft(); }
}

// One save at a time, in order: a slow draft can't land on top of what Send wrote, and a change made meanwhile is saved next.
async function saveDb(status, sentAt, closing) {
  if (!caps.db) return false;
  while (dbBusy) await dbBusy;
  if (status === 'draft' && rev === dbRev) return true;
  // the page may be closing: only what the agent reads goes, and the session follows on the next visit, from this browser's draft
  if (closing && dbClosed === rev) return true;
  let done;
  dbBusy = new Promise((r) => { done = r; });
  try {
    if (!closing) await takeDb(); else dbClosed = rev;
    const at = rev, doc = feedback(status);
    if (sentAt) doc.sentAt = sentAt;
    else if (lastSent) { doc.status = 'sent-then-edited'; doc.sentAt = lastSent; }
    await putFeedback(doc, closing);
    if (closing) return true;
    dbRev = at;
    if (!DR.noDb) savedRev = Math.max(savedRev, at);
    if (sentAt) lastSent = sentAt;
    return true;
  } catch (e) {
    console.warn('review kit: save failed', e);
    DR.noDb = true;
    if (status === 'draft') { clearTimeout(dbTimer); dbTimer = setTimeout(() => saveDb('draft'), 15000); } // the server may be back by then
    return false;
  } finally { dbBusy = null; done(); tellKept(); }
}

/* What happened after Send, and what to do with it. It stays until closed: a message that fades after a few seconds
   left people with a file in their downloads and no idea who it was for. */
let sentText = '';
// The saved file for the device's share sheet, where it takes files; some take only text files, so .txt is the second try.
function sentFiles(name, doc) {
  const json = JSON.stringify({ ...forAgent(doc), state: doc.state }, null, 1);
  return [[name, 'application/json'], [name.replace(/\.json$/, '.txt'), 'text/plain']].map(([n, type]) => tryLS(() => [new File([json], n, { type })])).filter(Boolean).find((f) => tryLS(() => navigator.canShare?.({ files: f })));
}
function sentCard(name, copied, text, doc) {
  sentText = text;
  const file = !!name;
  const share = file && doc && (byPerson() || narrow()) ? sentFiles(name, doc) : null, who = esc(toWhom()), has = doc ? recap(doc) : [];
  if (doc && !doc.pick && !cfg.set && S.opts.length > 1) has.unshift('No pick');
  const plain = byPerson() ? '' : `<p>For a person, <button class="rk-link" data-sentplain title="The same feedback in full sentences, with no codes or file paths">copy it in plain words</button> instead.</p>`;
  const asText = `<section>${ico('copy')}<div><b>${byPerson() && file ? 'Or as text' : copied ? 'Copied as text' : 'As text'}</b><p>${copied ? byPerson() ? `It is copied: paste it in a message.${file ? ' The file is better, since it also holds what you drew.' : ''}` : 'Paste it in the chat with your agent.' : 'This browser blocked copying. Press Copy, or select the text below.'}</p>${plain}</div><button class="rk-btn${copied || byPerson() ? '' : ' rk-primary'}" data-act="copy" title="Copy the feedback as text to paste anywhere">${copied ? 'Copy again' : 'Copy'}</button></section>`;
  const asFile = !file ? `<section>${ico('save')}<div><b>To send a file too</b><p>${esc(upper(inApp()))}'s own browser can't save one. Open this page in ${ownBrowser()} when you want to send your drawings as well.</p></div></section>` : `<section>${ico('save')}<div><b>${byPerson() ? 'The file' : 'Saved as a file'}</b><p><code>${esc(name)}</code> is in your downloads. ${byPerson() ? 'Everything you picked, wrote and drew is in it.' : 'It also holds what you drew, so a colleague can open it on this page.'}</p></div>${share ? `<button class="rk-btn${byPerson() ? ' rk-primary' : ''}" data-sentshare title="Send the file with an app on this device">Send it</button>` : `<button class="rk-btn" data-act="save-file" title="Download your feedback as a file">Save again</button>`}</section>`;
  els.sent.innerHTML = `<div class="rk-helpcard rk-sentcard"><header><b>${ico('tick')}${byPerson() ? file ? `Now send the file to ${who}` : copied ? `Copied. Now send it to ${who}` : `Now send this to ${who}` : copied ? 'Copied. Now paste it in your chat' : 'Your feedback is ready to hand over'}</b><button class="rk-x" data-act="sent-close" aria-label="Close" title="Close">×</button></header>
    ${has.length ? `<p class="rk-recap">${has.map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : ''}
    <p class="rk-hint">${byPerson() ? 'Nothing was uploaded, so they don\'t have it yet.' : 'This page has no server, so nothing was uploaded: nobody has it until you hand over the text or the file.'}</p>
    <div class="rk-handover">${byPerson() && file ? asFile + asText : asText + asFile}</div>
    ${reviewerName() ? '' : `<label class="rk-row rk-who"><span>Your name</span><input data-sentname maxlength="40" placeholder="So they know whose it is" title="Add it and the text is copied and the file saved again, with your name"></label>`}
    <details${copied ? '' : ' open'}><summary title="See the text that was sent">See the text</summary><pre class="rk-digest">${esc(text)}</pre></details>
    <div class="rk-btns"><button class="rk-btn rk-primary" data-act="sent-close" title="Back to the page">Done</button><button class="rk-btn" data-act="print" title="Print one summary, or save it as a PDF: every option's picture with your marks, the pick, stars and notes">${ico('print')}Print or save a PDF</button></div></div>`;
  const again = !els.sent.hidden;
  dialog(els.sent, true);
  if (again) $('.rk-btns .rk-primary', els.sent)?.focus();
  $('[data-sentname]', els.sent)?.addEventListener('change', (e) => { if (!e.target.value.trim()) return; setReviewer(e.target.value); changed(); renderPanel(); if (watermarkOn()) refreshWatermark(); send(); });
  $('[data-sentshare]', els.sent)?.addEventListener('click', () => navigator.share({ files: share, title: cfg.title }).catch(() => {}));
  $('[data-sentplain]', els.sent)?.addEventListener('click', async () => {
    const t = plainText(doc || feedback('sent')), pre = $('.rk-digest', els.sent);
    pre.textContent = t;
    if (await copyText(t)) return toast('Copied in plain words. Paste it in a mail, a message or a ticket.', 5000);
    pre.parentElement.open = true; getSelection().selectAllChildren(pre);
    toast('Copy was blocked. The text is selected below: press Ctrl+C or Cmd+C.', 6000);
  });
  if (copied) $('.rk-btns .rk-primary', els.sent)?.focus();
}
const saidAnything = () => Object.keys(S.setv || {}).length > 0 || Object.keys(S.checks).length > 0 || S.marks.some((m) => !m.private) || Object.values(S.notes).some(Boolean) || !!S.overall || !!S.voice || S.images?.length > 0 || Object.keys(S.ratings).length > 0 || !!S.pick || !!S.approval || Object.keys(S.verdicts || {}).length > 0 || Object.keys(S.retime || {}).length > 0 || Object.keys(S.team || {}).length > 0 || S.opts.some((o) => o.mine || isEdited(o));
let emptyAsked = 0;
async function send() {
  flushNote();
  if (sessionAt()) return tellSession(sessionAt().n < sessionAt().of ? 'next' : 'send'); // the session sends every page at once
  if (checkAsk()) { emptyAsked = Infinity; return; } // one question, not two
  if (!saidAnything() && !inSession() && Date.now() - emptyAsked > 15000) { // the first press on an untouched page says what is missing
    emptyAsked = Date.now();
    S.panel = 'feedback'; if (S.fold && !narrow()) setFold(false); if (narrow() && els.root.dataset.sheet === 'peek') setSheet('half'); renderPanel();
    return toast('There is nothing to send yet. Pick one, rate it or leave a note first. To send it empty, press Send again.', 6000);
  }
  if (!caps.db) {
    // No database here (a file, a static host, a pod): the feedback leaves as text to paste and as a file.
    const doc = feedback('sent');
    doc.sentAt = new Date().toISOString();
    const name = inApp() ? '' : saveFile(doc); // no file to be had there: the text is the feedback
    const text = byPerson() ? plainText(doc) : doc.digest, copied = await copyText(text);
    return sentCard(name, copied, text, doc);
  }
  els.send.disabled = true;
  toast('Sending…');
  const ok = await saveDb('sent', new Date().toISOString());
  els.send.disabled = false;
  if (ok) { toast(byPerson() ? `Sent. ${upper(toWhom())} can read it now.` : `Sent. Tell your agent "feedback is in" (review ${cfg.review}, round ${cfg.round}).`, 6000); }
  else { toast('Could not save it. Use Copy feedback and paste it in your chat instead.', 7000, null, true); }
}

/* Share by link: your versions, changes to proposals, the option in focus, the view and the pick, in the address after #rk=.
   Only where the page is its own window (opened from a file, the local server or a site): a page inside an artifact frame has no address to share. */
function canLink() {
  try { return window.top === window && /^(https?|file):$/.test(location.protocol); } catch { return false; }
}
const b64u = { enc: (str) => btoa(unescape(encodeURIComponent(plain(str)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (b) => decodeURIComponent(escape(atob(b.replace(/-/g, '+').replace(/_/g, '/')))) }; // UTF-8 safe, and works where TextEncoder is missing
function linkState() {
  const diff = (o, from) => Object.fromEntries(Object.entries(o.tokens).filter(([k, v]) => cfg.tokens[k]?.type !== 'image' && !same(v, from[k])));
  const L = { v: 1, c: S.cur, w: S.view, ...(cfg.widths ? { x: S.width } : {}), p: S.pick || undefined, e: {}, m: [] };
  for (const o of S.opts) {
    if (o.mine) L.m.push([o.id, o.label, o.from || '', diff(o, (opt(o.from) || S.opts[0]).base || {})]);
    else { const d = diff(o, o.base); if (Object.keys(d).length) L.e[o.id] = d; }
  }
  return L;
}
function linkUrl() { return location.href.split('#')[0] + '#rk=' + b64u.enc(JSON.stringify(linkState())); }
async function copyLink() {
  const url = linkUrl();
  if (await copyText(url)) return toast('Link copied. It opens this page with your versions and changes.', 6000);
  try { history.replaceState(null, '', url); } catch {}
  toast('Copy was blocked. The link is in the address bar now.', 6000);
}
function openLink() {
  const m = /[#&]rk=([A-Za-z0-9_-]+)/.exec(location.hash || '');
  if (!m) return '';
  let L; try { L = JSON.parse(b64u.dec(m[1])); } catch { return 'That link could not be read.'; }
  if (!L || L.v !== 1) return '';
  let n = 0;
  for (const [id, t] of Object.entries(isObj(L.e) ? L.e : {})) { const o = opt(id); if (o && !o.mine) { Object.assign(o.tokens, cleanTokens(t)); n++; } }
  const ids = Object.create(null);
  for (const [id, name, from, t] of listOf(L.m).filter((x) => Array.isArray(x) && typeof x[0] === 'string').slice(0, 100)) {
    const label = cleanText(name, 200);
    const src = opt(from) && !opt(from).mine ? opt(from) : S.opts[0], tokens = { ...src.base, ...cleanTokens(t) };
    const dup = S.opts.find((o) => o.mine && o.label === label && Object.keys(tokens).every((k) => same(tokens[k], o.tokens[k])));
    if (dup) { ids[id] = dup.id; continue; }
    S.seq = (S.seq || 0) + 1;
    const o = { ...clone(src), id: `mine-${S.seq}`, label: cutAt(label || 'Shared version', 40), mine: true, guest: undefined, from: src.id, summary: '', real: undefined, base: { ...src.base }, tokens };
    S.opts.push(o); ids[id] = o.id; n++;
  }
  const map = (id) => (typeof id === 'string' && ids[id]) || (opt(id) ? id : null);
  if (map(L.c)) S.cur = map(L.c);
  if (['single', 'side', 'wipe', 'overlay', 'grid'].includes(L.w) && !(narrow() && L.w === 'grid')) S.view = L.w;
  if (cfg.widths && L.x >= 200 && L.x <= 4000) S.width = Math.round(L.x);
  if (L.p && map(L.p) && !blinded()) S.pick = map(L.p); // names hidden: their pick would lead yours
  try { history.replaceState(null, '', location.href.split('#')[0] + (/[#&]rk-audit\b/.test(location.hash) ? '#rk-audit' : '')); } catch {}
  return n ? `Opened from a link: ${n} version${n > 1 ? 's' : ''} or change${n > 1 ? 's' : ''} came with it.` : 'Opened from a link.';
}

async function copyDigest() {
  const text = byPerson() ? plainText(feedback('draft')) : digest();
  if (await copyText(text)) return toast(byPerson() ? 'Feedback copied. Paste it in a message.' : 'Feedback copied. Paste it in any agent chat.', 6000);
  showDigestSelected(text);
  toast('Copy was blocked. The text is selected below: press Ctrl+C or Cmd+C.', 6000);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way below: a page over plain http, or in an app's own browser, has no clipboard */ }
  const t = document.createElement('textarea'), was = document.activeElement;
  t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
  document.body.append(t); t.focus({ preventScroll: true }); t.select(); t.setSelectionRange(0, text.length);
  const ok = !!tryLS(() => document.execCommand('copy'));
  t.remove(); was?.focus?.({ preventScroll: true });
  return ok;
}
// A link tapped in LinkedIn, Facebook and the like opens in the app's own browser, where a download does nothing or puts
// the file in place of the page. The name of that app, or '' in a browser that can save.
function inApp() {
  const u = navigator.userAgent || '', m = /(LinkedIn)App|(FBA[NV]|FB_IAB|FB4A)|(Instagram)|(Twitter)|(TikTok|musical_ly|Bytedance)|(Snapchat)|(Pinterest)\/|(MicroMessenger)|\b(Line)\/\d/.exec(u);
  if (!m) return /; wv\)/.test(u) ? 'this app' : '';
  return m[2] ? 'Facebook' : m[4] ? 'X' : m[5] ? 'TikTok' : m[8] ? 'WeChat' : m.slice(1).find(Boolean);
}
const ownBrowser = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) ? 'Safari' : 'Chrome');
function showDigestSelected(text) {
  S.panel = 'feedback'; S.digestOpen = true; if (S.fold) setFold(false); renderPanel();
  const pre = $('.rk-digest', els.pbody);
  if (!pre) return;
  pre.textContent = text;
  const r = document.createRange(); r.selectNodeContents(pre); getSelection().removeAllRanges(); getSelection().addRange(r);
}

/* ---------- feedback as a file: works with no server at all ---------- */
/* Who gets the feedback: "from" names the person who made the page ("Mia"), and "maker" says a person made it with the
   page maker. With neither, an agent did. The page's words follow. */
const byPerson = () => !!(cfg.from || cfg.maker);
const toWhom = () => (cfg.from ? cutAt(String(cfg.from).trim(), 40) : cfg.maker ? 'the person who sent you this' : 'your agent');
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// The reviewer's name, shared by every review page in this browser, so several reviewers' files can be told apart.
let reviewer = null;
/* The name: kept for this browser, and for this window too, so a reload keeps it. A window given a name of its own (a
   second window of one browser in a live review, where the two must differ) keeps its own draft beside the browser's. */
const reviewerName = () => (reviewer ??= cutAt(String(tryLS(() => sessionStorage.getItem('rk:reviewer')) || tryLS(() => localStorage.getItem('rk:reviewer')) || '').trim(), 40));
const setReviewer = (n, windowOnly = false) => {
  reviewer = cutAt(String(n).trim(), 40);
  tryLS(() => sessionStorage.setItem('rk:reviewer', reviewer));
  if (!windowOnly) tryLS(() => localStorage.setItem('rk:reviewer', reviewer));
};
const draftKey = () => { const w = reviewerName(), b = String(tryLS(() => localStorage.getItem('rk:reviewer')) || '').trim(); return w && b && !sameName(w, b) ? `${KEY}@${slug(w)}` : KEY; };
// Letters of any language stay, so two reviewers called 山田 and 李雷 don't share one file name and one draft.
const slug = (s) => {
  const x = String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  return cutAt(x || [...String(s)].map((c) => c.codePointAt(0).toString(36)).join(''), 24);
};
const fileName = (doc) => `${cfg.review}-r${cfg.round}${doc.reviewer ? '-' + slug(doc.reviewer) : ''}.feedback.json`;
// The file holds what the agent reads (digest first) and, last, the page's session, so Open can pick up where it stopped.
function saveFile(doc) {
  flushNote();
  doc = doc || feedback(lastSent ? 'sent' : 'draft');
  const name = fileName(doc);
  download(name, JSON.stringify({ ...forAgent(doc), state: doc.state }, null, 1));
  if (!window.claude?.use) savedRev = rev;
  return name;
}
function download(name, text, type = 'application/json') {
  if (window.claude?.use) {
    // in an artifact frame a plain download link does nothing: the viewer saves through the downloads capability
    if (!caps.downloads) { toast('This page can\'t save files here. Use Copy feedback, or Send.'); return; }
    caps.downloads.save({ filename: name, data: text }).then(() => toast(`Saved ${name}`), (e) => {
      if (e?.code === 'declined') return;
      toast(e?.code === 'rate_limited' ? 'A save is already waiting for you. Try again in a moment.' : 'This page can\'t save files here. Use Copy feedback, or Send.');
    });
    return;
  }
  if (inApp()) { toast(`${upper(inApp())}'s own browser can't save files. Open this page in ${ownBrowser()} for that, from the menu at the top.`, 6000); return; }
  const blob = URL.createObjectURL && window.Blob;
  if (!blob && typeof text !== 'string') { toast('This browser can\'t save that file here.'); return; }
  const url = blob ? URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type })) : `data:${type};charset=utf-8,${encodeURIComponent(text)}`;
  const a = document.createElement('a');
  a.href = url; a.download = name; a.hidden = true;
  document.body.append(a);
  try { a.click(); } catch {}
  setTimeout(() => { a.remove(); if (blob) URL.revokeObjectURL(url); }, 1000);
}
// Open: a feedback file (yours: picks up where you were; someone else's: shown beside yours), or the agent's reply file.
async function openFiles(files) {
  const said = [];
  for (const f of files) {
    if (f.size > 1e8) { said.push(`${f.name} is too big to be a feedback file`); continue; }
    let doc;
    try { doc = JSON.parse(await f.text()); } catch { said.push(f.size === 0 ? `${f.name} is empty` : `${f.name} is not a JSON file`); continue; }
    try { said.push(openDoc(doc, f.name)); } catch (e) { console.warn('review kit: could not open', f.name, e); said.push(`${f.name} could not be read. Your own feedback is as it was`); }
  }
  renderAll();
  if (said.length) toast(said.filter(Boolean).join(' · '), 7000);
}
const otherRound = (doc, name) => (cleanNum(doc.round) === undefined ? `${name} doesn't say which round it is from` : `${name} is from round ${cleanNum(doc.round)}; this page is round ${cfg.round}`);
function openDoc(doc, name = 'file') {
  doc = doc && (doc.review || doc.options || doc.replies) ? doc : doc?.data || doc?.value || doc?.doc || doc;
  if (!doc || typeof doc !== 'object') return `${name}: nothing to open`;
  const fm = /^betterartifacts\.(\w+)\/((\d+)\.\d+)/.exec(cleanText(doc.format, 60));
  if (fm && +fm[3] !== +FORMAT.split('.')[0]) return `${name} is in Review Format ${fm[2]}; this page reads version ${FORMAT.split('.')[0]}: rebuild it with a newer kit`;
  if (doc.review && cleanText(doc.review) !== cfg.review) return `${name} is for review "${cleanText(doc.review, 60) || '?'}", not this one`;
  if (doc.options && typeof doc.options === 'object') {
    const me = reviewerName(), theirs = cutAt(cleanText(doc.reviewer).trim(), 40);
    // no name in the file, or yours: it's your own; a named file while you have no name: a colleague's (they can set the name first)
    if (!theirs || (me && theirs.toLowerCase() === me.toLowerCase())) {
      if (cleanNum(doc.round) !== +cfg.round) return otherRound(doc, name);
      if (!isObj(doc.state) || doc.state.v !== 1) return `${name} has no session to restore`;
      const had = hasWork();
      pushUndo(true);
      restoreOwn(doc.state);
      if (theirs) { const i = others.findIndex((r) => r.name.toLowerCase() === theirs.toLowerCase()); if (i >= 0) { others.splice(i, 1); saveOthers(); } }
      changed();
      return `Your feedback from ${name} is back on the page${had ? '. Undo brings back what was here' : ''}`;
    }
    return addReviewer(doc, name);
  }
  if (doc.replies || doc.message || doc.notes) {
    tryLS(() => localStorage.setItem(KEY + ':agent', JSON.stringify(doc)));
    showAgent(doc); showBanner(doc);
    return byPerson() ? 'The reply is on the page' : `Your agent's reply is on the page`;
  }
  return `${name}: not a feedback or reply file`;
}
// Other reviewers' feedback, opened from their files (shown in the Feedback panel; see "Several reviewers").
// Each one is kept in this browser (not in your own feedback): read-only, beside yours, until you take it off.
const others = [];
// A colleague as this page keeps them: from their file, or kept in this browser since an earlier visit. null without a name.
function cleanReviewer(r) {
  if (!isObj(r) || !cleanText(r.name).trim()) return null;
  const cnt = Object.create(null), marks = [], theirs = cleanMap(r.own, cleanNote); // their own versions, by the id they have here
  for (const x of listOf(r.marks).slice(0, MAX_THEIRS)) {
    if (!isObj(x) || typeof x.opt !== 'string') continue;
    const n = (cnt[x.opt] = (cnt[x.opt] || 0) + 1), m = cleanMark(x); // one that can't be drawn still counts: the others keep their numbers
    if (!m) continue;
    for (const k of ['voice', 'images', 'play', 'clipFile', 'check', 'part', 'private']) delete m[k];
    // each mark's number on its option, as their file numbers it (b#2), and what stays the same if they renumber
    const id = (own(theirs, m.opt) && cleanText(x.ref, 200).split('#')[0]) || m.opt;
    m.docId = cleanText(x.docId, 80) || undefined; m.ref = `${id}#${n}`; m.uid = m.docId ? `${id}/${m.docId}` : m.ref; // ids in hand-written files can repeat across options
    marks.push(m);
  }
  return {
    name: cutAt(cleanText(r.name).trim(), 40), pick: cleanText(r.pick, 200) || null, overall: cleanText(r.overall), approval: oneOf(APPROVAL, r.approval) ? r.approval : null,
    status: ['sent', 'sent-then-edited', 'draft'].includes(r.status) ? r.status : null, at: cleanText(r.at, 40), ratings: cleanMap(r.ratings, cleanStars), notes: cleanMap(r.notes, cleanNote),
    team: teamFrom(r.team), checks: cleanChecks(r.checks), ...(cfg.set && isObj(r.setv) ? { setv: cleanSetv(r.setv) } : {}), retime: cleanMap(r.retime, (e) => { const x = cleanEdits(e); return x.length ? x : undefined; }), marks, ...(Object.keys(theirs).length ? { own: theirs } : {}),
  };
}
const meaningColor = (w) => MARK_COLORS.find((m) => m.word === w)?.c || '#8e8e93';
function addReviewer(doc, name, baked = false) {
  if (cleanNum(doc.round) !== +cfg.round) return otherRound(doc, name);
  const st = isObj(doc.state) ? doc.state : {}, fo = isObj(doc.options) ? doc.options : {};
  const per = (k) => Object.fromEntries(Object.entries(fo).filter(([, f]) => f && f[k]).map(([id, f]) => [id, f[k]]));
  let marks = listOf(st.marks).filter((m) => m && m.opt && m.kind).map((m) => ({ ...m, docId: m.docId || (doc.state ? m.id : undefined) }));
  if (!marks.length) // a file with no session: its marks become pins where they were made
    for (const [id, f] of Object.entries(fo)) for (const m of listOf(f?.marks).filter(isObj)) {
      const span = cleanSpan(m.span), at = { ...m, id: `${id}#${cleanNum(m.n) ?? '?'}`, docId: m.id, opt: id, width: cleanWidth(m.width), color: meaningColor(m.meaning), size: undefined, t: span ? span[0] : undefined, span };
      if (m.kind === 'span' && span) marks.push(at);
      else if (Array.isArray(m.at)) marks.push({ ...at, kind: 'pin', ...(Array.isArray(m.px) && cleanWidth(m.width) ? { x: cleanNum(m.px[0]), y: cleanNum(m.px[1]) } : { x: cleanNum(m.at[0]) * onMark(at, () => W), y: cleanNum(m.at[1]) * onMark(at, () => H) }) });
    }
  const r = cleanReviewer({
    name: doc.reviewer, pick: doc.pick, overall: doc.overall, approval: doc.approval, status: doc.status, at: doc.sentAt || doc.updatedAt,
    ratings: isObj(st.ratings) ? st.ratings : per('rating'), notes: isObj(st.notes) ? st.notes : per('note'), team: doc.team, marks,
    ...(cfg.set && Array.isArray(doc.set?.items) ? { setv: Object.fromEntries(doc.set.items.filter((x) => typeof x?.id === 'string').map((x) => [x.id, x.verdict])) } : {}),
    checks: cleanChecks(Object.fromEntries((Array.isArray(doc.checklist?.items) ? doc.checklist.items : []).map((x) => [x?.id, { v: x?.verdict, note: x?.note }]))),
    retime: Object.fromEntries(Object.entries(fo).map(([id, f]) => [id, f?.retime?.edits])),
  });
  if (!r) return `${name} doesn't say whose feedback it is`;
  // a version of their own ("mine-1") is not yours of the same id: here it goes by the id it has when they present it
  const theirs = cleanMap(Object.fromEntries([...Object.entries(fo).filter(([, f]) => f?.from), ...listOf(st.opts).filter((o) => o?.mine).map((o) => [o.id, o])].map(([id, f]) => [guestId(r.name, id), cleanText(f.label, 200) || String(id)])), (v) => v);
  const at = (id) => (theirs[guestId(r.name, id)] ? guestId(r.name, id) : id), keyed = (x) => cleanMap(Object.fromEntries(Object.entries(x).map(([id, v]) => [at(id), v])), (v) => v);
  if (Object.keys(theirs).length) {
    Object.assign(r, { own: theirs, pick: r.pick && at(r.pick), ratings: keyed(r.ratings), notes: keyed(r.notes), retime: keyed(r.retime) });
    for (const m of r.marks) { m.opt = at(m.opt); if (m.also?.options) m.also.options = m.also.options.map(at); }
  }
  const i = others.findIndex((x) => x.name.toLowerCase() === r.name.toLowerCase());
  if (i >= 0) others[i] = r; else others.push(r);
  if (!baked) saveOthers();
  if (!baked && S.pendingNote && sameName(S.pendingNote.who, r.name)) { const p = S.pendingNote; queueMicrotask(() => toast(goLinked(p.who, p.ref), 5000)); }
  return `${r.name}'s feedback is beside yours (${others.length + 1} reviewers)${marks.length > MAX_THEIRS ? `, the first ${MAX_THEIRS} of their ${marks.length} notes` : ''}${baked || reviewerName() ? '' : `. If it's your own, put ${r.name} as your name and open it again`}`;
}
const saveOthers = () => tryLS(() => localStorage.setItem(draftKey() + ':others', JSON.stringify(others)));
// Who picked what, you included: [{ id, label, by: [names], stars: average or null }], most picks first.
const pickedLabel = (r) => opt(r.pick)?.label || (r.own?.[r.pick] ? `${r.own[r.pick]}, their own version` : r.pick);
function votes() {
  const all = [{ name: reviewerName() || 'You', pick: S.pick, ratings: S.ratings }, ...others];
  const theirs = others.filter((r) => r.own?.[r.pick] && !opt(r.pick)).map((r) => ({ id: r.pick, label: `${r.name}: ${r.own[r.pick]}` }));
  return [...S.opts, ...theirs].map((o) => {
    const st = all.map((r) => +r.ratings?.[o.id] || 0).filter(Boolean);
    return { id: o.id, label: o.label, by: all.filter((r) => r.pick === o.id).map((r) => r.name), stars: st.length ? Math.round((st.reduce((a, b) => a + b, 0) / st.length) * 10) / 10 : null };
  }).filter((v) => v.by.length || v.stars).sort((a, b) => b.by.length - a.by.length || (b.stars || 0) - (a.stars || 0));
}
/* Who has answered (Filestage's status per reviewer, Ziflow's decision per reviewer, Miro's who has finished voting):
   the team from review.json "reviewers", with everyone whose file is on the page, and what each one decided. */
function answeredSection() {
  const team = (Array.isArray(cfg.reviewers) ? cfg.reviewers : []).map((x) => cutAt(String(typeof x === 'object' ? x?.name ?? '' : x ?? '').trim(), 40)).filter(Boolean);
  if (!team.length) return '';
  const rows = [], seenNames = new Set(), hide = blinded();
  const row = (name, r, you) => {
    seenNames.add(name.toLowerCase());
    const a = r && APPROVAL[r.approval], sent = you ? !!lastSent : !!r;
    const pill = !sent ? `<span class="rk-apill rk-wait">${you ? 'Not sent yet' : 'Not yet'}</span>` : a && !hide ? `<span class="rk-apill rk-apr-${esc(r.approval)}">${esc(a[0])}</span>` : `<span class="rk-apill">${r?.status === 'draft' ? 'Draft' : 'Answered'}</span>`;
    const pick = !hide && r?.pick ? `picked ${esc(pickedLabel(r))}` : '';
    rows.push({ sent, h: `<li><i>${esc(initial(name))}</i><b>${esc(you ? `${name} (you)` : name)}</b>${pill}<small>${[pick, r?.live ? 'live now' : ''].filter(Boolean).join(' · ')}</small></li>` });
  };
  const me = reviewerName();
  for (const n of team) {
    if (me && sameName(n, me)) row(n, { approval: S.approval, pick: S.pick }, true);
    else row(n, others.find((r) => sameName(r.name, n)), false);
  }
  for (const r of others) if (!seenNames.has(r.name.toLowerCase())) row(r.name, r, false); // someone not on the list answered too
  const done = rows.filter((x) => x.sent).length;
  return `<div class="rk-sec rk-answered"><h4>Who has answered (${done} of ${rows.length})</h4><ul class="rk-alist">${rows.map((x) => x.h).join('')}</ul>${done < rows.length ? `<p class="rk-hint">Nobody is reminded from here. <button class="rk-link" data-act="open-file" title="Open a colleague's feedback file: it counts as their answer">Open a colleague's file</button></p>` : ''}</div>`;
}
function othersSection(o) {
  if (!others.length) return '';
  if (blinded()) return `<div class="rk-sec rk-others"><p class="rk-hint">${others.length} other reviewer${others.length > 1 ? 's' : ''} opened. You see theirs once you pick.</p></div>`;
  let h = `<div class="rk-sec rk-others"><h4>Other reviewers (${others.length})</h4>`;
  h += newLine();
  const mine = forMeCount();
  if (mine && !S.mf?.me) h += `<p class="rk-hint rk-forme">${mine === 1 ? 'One open note is' : `${mine} open notes are`} for you or mention you. <button class="rk-link" data-act="forme">Show only those</button></p>`;
  const v = votes();
  if (v.length) h += `<ul class="rk-votes">${v.map((x) => `<li${x.id === o.id ? ' class="rk-cur"' : ''}><button class="rk-link" data-seeopt="${esc(x.id)}" title="See ${esc(x.label)} and what they say about it">${esc(x.label)}</button><span>${x.by.length ? `${x.by.length} pick${x.by.length > 1 ? 's' : ''} (${esc(x.by.join(', '))})` : 'no picks'}${x.stars ? ` · ★ ${x.stars}` : ''}</span></li>`).join('')}</ul>`;
  h += `<label class="rk-row rk-showlast" title="Show the other reviewers' marks on the picture"><span>Show their marks</span><input type="checkbox" data-showothers ${S.showOthers ? 'checked' : ''}></label><ul class="rk-olist">`;
  const listed = (Array.isArray(cfg.reviewers) ? cfg.reviewers : []).length > 0; // Who has answered, right above, says each one's pick and decision
  for (const r of others) {
    const ms = r.marks.filter((m) => m.opt === o.id), note = r.notes?.[o.id], n = +r.ratings?.[o.id] || 0;
    const away = S.opts.map((x) => [x, r.marks.filter((m) => m.opt === x.id).length + (r.notes?.[x.id] ? 1 : 0)]).filter(([x, c]) => c && x.id !== o.id);
    h += `<li><div class="rk-ohead"><i>${esc(initial(r.name))}</i><b>${esc(r.name)}</b>${r.live ? '<em class="rk-olive" title="In the live review now">live</em>' : ''}<span>${listed ? '' : r.pick ? `picked ${esc(pickedLabel(r))}` : 'no pick'}${n ? `${listed ? '' : ' · '}<span title="${n} of 5 on ${esc(o.label)}">★${n}</span> on ${esc(o.label)}` : ''}</span><button class="rk-x" data-oremove="${esc(r.name)}" aria-label="Take ${esc(r.name)}'s feedback off" title="Take ${esc(r.name)}'s feedback off">×</button></div>`;
    if (!listed && APPROVAL[r.approval]) h += `<p><span class="rk-apill rk-apr-${esc(r.approval)}">${esc(APPROVAL[r.approval][0])}</span></p>`;
    if (note) h += `<p class="rk-onote">On ${esc(o.label)}: “${esc(note)}”</p>`;
    if (r.retime?.[o.id]?.length) h += `<p class="rk-onote">Timing: ${esc(r.retime[o.id].map((e) => editWords(e)).join('; '))} <button class="rk-link" data-rttry="${esc(r.name)}" data-v="${esc(o.id)}" title="Play ${esc(o.label)} with ${esc(r.name)}'s timing">Try it</button></p>`;
    if (ms.length) h += `<ol class="rk-omarks">${ms.map((m, i) => !markShown(m, r.name) ? '' : `<li><i style="background:${esc(m.color)}"></i>${esc(initial(r.name))}${i + 1}${!seen().has(`m|${r.name}|${m.uid}`) ? ' <span class="rk-new" title="A note new since you last looked">New</span>' : ''}${m.span ? ` <button class="rk-link" data-loop="${esc(m.span.join('-'))}" title="Loop this stretch, ${esc(spanText(m.span))}">${esc(spanShort(m.span))}</button>` : m.model ? ` ${modelLink(r.name, m)}` : m.web ? ` ${webLink(r.name, m)}` : ''}${m.width && cfg.widths ? ` <button class="rk-link" data-width="${m.width}" title="Lay it out as wide as when it was made">${m.width} px</button>` : ''}${m.measure ? ` <small title="${esc(m.measure.text)}">${esc(measShort(m.measure))}</small>` : ''}${m.label ? ` ${withMentions(m.label)}` : ''}${PRIORITY[m.priority] ? ` <span class="rk-pill rk-pri" style="--c:${PRIORITY[m.priority][1]}">${esc(PRIORITY[m.priority][0])}</span>` : ''}${(m.tags || []).map((t) => ` <span class="rk-pill">${esc(t)}</span>`).join('')}${threadHtml(r.name, m)}</li>`).join('')}</ol>`;
    if (r.overall) h += `<p class="rk-onote">Overall: “${esc(r.overall)}”</p>`;
    if (away.length) h += `<p class="rk-hint rk-oaway">${ms.length || note ? 'Also on' : `Nothing on ${esc(o.label)}. Notes on`} ${away.map(([x, c]) => `<button class="rk-link" data-seeopt="${esc(x.id)}" title="See ${esc(x.label)} with ${c === 1 ? 'that note' : `those ${c} notes`}">${esc(x.label)} (${c})</button>`).join('<span>, </span>')}</p>`;
    h += `</li>`;
  }
  return h + `</ul></div>`;
}
const initial = (n) => (firstLetter(String(n).trim()) || '?').toUpperCase();
function othersSvg(optId, k) {
  if (!others.length || !S.showOthers || !S.showMarks || blinded()) return '';
  let out = '', row = S.marks.filter((m) => m.opt === optId && m.kind === 'span' && onShow(m)).length; // their notes on a stretch go under yours
  for (const r of others) {
    const ms = r.marks.filter((m) => m.opt === optId);
    ms.forEach((m, i) => { if (onShow(m) && markShown(m, r.name)) out += onModel(m, k, initial(r.name) + (i + 1), `<g class="rk-othermark${noteResolved(r.name, m) ? ' rk-resolved' : ''}">${m.kind === 'span' ? (m.span ? spanSvg(m, k, initial(r.name) + (i + 1), row++) : '') : markSvg(shown(m), k, initial(r.name) + (i + 1))}</g>${noteRing(r.name, shown(m), k)}`); });
    for (const m of r.marks) if (alsoOn(m, optId) && onShow(m) && markShown(m, r.name)) out += copySvg(m, k, initial(r.name) + m.ref.split('#')[1], 'rk-othermark');
  }
  return out;
}

/* ---------- talking about notes: replies (Frame.io, SyncSketch, Figma, Ziflow, Kitsu, ftrack, Linear, Unity Studio, Loom)
   and resolving them (Frame.io Mark as complete, SyncSketch, Figma, Ziflow, Linear, ftrack, Filestage's to-do list),
   and reactions, the quickest way to agree or disagree (Frame.io, Ziflow, Kitsu, Loom, Linear, Unity Studio, Figma),
   who a note is for and @mentions (BetaHub and ftrack assign; Frame.io, SyncSketch, Figma, Ziflow, Kitsu, Loom mention).
   Nobody is notified: that needs something that sends. "For me" finds them once their files are open.
   A link opens the page at one note (Frame.io, SyncSketch, Figma, Linear and Unity Studio copy one), where the page has
   an address of its own: not inside a Claude Artifact. What is new since you last looked (a colleague's note, a reply
   from someone else) carries a New tag until you have had it on screen a moment (Frame.io, Ziflow, Figma, Unity Studio
   mark unread comments); the page remembers what you have seen in this browser. ----------
   Anyone can answer a note on the page, their own or a colleague's. What they say goes in their own feedback, as
   `team`, so it reaches colleagues the way the rest of it does: in the file they open, or live. There is no shared
   store: a thread is put together from everyone's files on each page. A note is named by who made it and its
   reference: "Sam:b#2" for a colleague's, "b#2" for the writer's own. S.team holds what you said, by note:
   "|<your mark's id>" or "<name>|<their mark's id, or its reference>". */
const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const isMe = (n) => !n || (!!reviewerName() && sameName(n, reviewerName()));
const noteKey = (who, m) => `${who}|${who ? m.uid : m.id}`;
const myRef = (m) => `${m.opt}#${sentMarks(m.opt).indexOf(m) + 1}`;
const REF_RE = /^(?:(.+):)?([^:#\s]+#\d+)$/;
// The reactions a note takes, with what each tells the agent. Agree and disagree always show; the rest are one tap away.
const REACTIONS = { __proto__: null, '👍': 'agree', '👎': 'disagree', '❤️': 'love it', '👀': 'looking into it', '❓': 'unclear' };
function teamBits(e) { // one entry about a note, cleaned
  const str = cleanText, x = {};
  if (typeof e.on === 'string' && e.on.length <= 200 && REF_RE.test(e.on)) x.on = str(e.on, 200);
  if (typeof e.id === 'string') x.id = str(e.id, 80);
  const rs = listOf(e.replies).filter((y) => y && typeof y.text === 'string' && y.text.trim()).slice(0, 50).map((y) => ({ text: str(y.text, 1000), at: str(y.at, 40) }));
  if (rs.length) x.replies = rs;
  if (e.resolved && typeof e.resolved.done === 'boolean') x.resolved = { done: e.resolved.done, at: str(e.resolved.at, 40) };
  if (e.pinned && typeof e.pinned.done === 'boolean') x.pinned = { done: e.pinned.done, at: str(e.pinned.at, 40) };
  if (e.assigned && typeof e.assigned.to === 'string') x.assigned = { to: str(e.assigned.to, 40).trim(), at: str(e.assigned.at, 40) };
  const rx = listOf(e.reactions).filter((y) => oneOf(REACTIONS, y));
  if (rx.length) x.reactions = [...new Set(rx)];
  return x;
}
const teamFrom = (l) => listOf(l).slice(0, 500).filter(isObj).map(teamBits).filter((x) => x.on && Object.keys(x).length > 1 + ('id' in x)); // what a colleague's file says about notes
function noteTarget(e, writer) { // whose note an entry is about ('' for yours) and its reference
  const [, who, ref] = REF_RE.exec(String(e.on || '')) || [];
  const a = who == null ? writer : who;
  return [isMe(a) ? '' : a, ref];
}
function aboutNote(e, writer, who, m) {
  const [a, ref] = noteTarget(e, writer);
  if (!sameName(a, who)) return false;
  if (!ref || ref.split('#')[0] !== (who ? m.ref.split('#')[0] : m.opt)) return false;
  if (e.id && (who ? m.docId : m.id)) return e.id === (who ? m.docId : m.id);
  return ref === (who ? m.ref : myRef(m));
}
// What colleagues' files say about each note, found by whose note it is and its reference or id instead of read through for
// every note: with a few hundred notes and replies that is the difference between a pause and none.
const said = { from: null, by: new Map() };
function entriesOn(who, m) { // [[entry, writer]], in the order of the files
  const from = [reviewerName(), ...others.flatMap((r) => [r.name, r.team])];
  if (!said.from || said.from.length !== from.length || from.some((x, i) => x !== said.from[i])) {
    said.from = from; said.by = new Map(); let at = 0;
    const put = (k, x) => { const l = said.by.get(k); if (l) l.push(x); else said.by.set(k, [x]); };
    for (const r of others) if (!isMe(r.name)) for (const e of r.team || []) {
      const [a, ref] = noteTarget(e, r.name), w = a.trim().toLowerCase(), x = [e, r.name, at++];
      if (!ref) continue;
      put(`${w}|${ref}`, x); if (e.id) put(`${w}|${ref.split('#')[0]}|${e.id}`, x);
    }
  }
  if (!said.by.size) return [];
  const w = String(who ?? '').trim().toLowerCase(), id = who ? m.docId : m.id;
  const l = [...(said.by.get(`${w}|${who ? m.ref : myRef(m)}`) || []), ...((id && said.by.get(`${w}|${m.opt}|${id}`)) || [])];
  return [...new Set(l)].filter(([e, by]) => aboutNote(e, by, who, m)).sort((a, b) => a[2] - b[2]);
}
// A note's thread from everyone's files: replies [{ by ('' for you), text, at }], oldest first; resolved { by, at } when
// the newest resolve or reopen, from anyone, resolved it; reactions { emoji: [names] }; assigned { to, by, at } from the
// newest assignment (to '' takes it off); pinned { by, at } as resolved is, from the newest pin or unpin.
function thread(who, m) {
  const t = { replies: [], resolved: null, reactions: {}, assigned: null, pinned: null };
  let last = null, asg = null, pin = null;
  const add = (e, by) => {
    for (const x of e.replies || []) t.replies.push({ by, text: x.text, at: x.at || '' });
    if (e.resolved && (!last || String(e.resolved.at || '') >= String(last.at || ''))) last = { by, done: e.resolved.done, at: e.resolved.at || '' };
    if (e.pinned && (!pin || String(e.pinned.at || '') >= String(pin.at || ''))) pin = { by, done: e.pinned.done, at: e.pinned.at || '' };
    for (const x of e.reactions || []) if (REACTIONS[x]) (t.reactions[x] ||= []).push(by);
    if (e.assigned && (!asg || String(e.assigned.at || '') >= String(asg.at || ''))) asg = { to: e.assigned.to, by, at: e.assigned.at || '' };
  };
  const mine = S.team[noteKey(who, m)];
  if (mine) add(mine, '');
  for (const [e, by] of entriesOn(who, m)) add(e, by);
  t.replies.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (last?.done) t.resolved = { by: last.by, at: last.at };
  if (pin?.done) t.pinned = { by: pin.by, at: pin.at };
  if (asg?.to) t.assigned = asg;
  return t;
}
// Everyone a note can be for: you, the colleagues whose files are on the page, the names review.json lists.
function teamNames() {
  const seen = new Map(), add = (n) => { n = cutAt(String(n || '').trim(), 40); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); };
  add(reviewerName()); others.forEach((r) => add(r.name)); (Array.isArray(cfg.reviewers) ? cfg.reviewers : []).forEach((x) => add(typeof x === 'object' ? x?.name : x));
  for (const e of Object.values(S.team || {})) if (e.assigned?.to) add(e.assigned.to);
  return [...seen.values()];
}
// The known names a text @mentions ("@Ana", "@Ana Lopez"), longest name first so a longer one wins.
function mentionsIn(text) {
  const s = String(text || '').toLowerCase(), out = [];
  for (const n of teamNames().sort((a, b) => b.length - a.length)) {
    const at = s.indexOf('@' + n.toLowerCase());
    if (at >= 0 && !/[\p{L}\p{N}_]/u.test(s.charAt(at + n.length + 1)) && !out.some((x) => sameName(x, n))) out.push(n);
  }
  return out;
}
const withMentions = (text) => { let h = esc(text); for (const n of mentionsIn(text)) h = h.replace(new RegExp('@' + esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (x) => `<b class="rk-at">${x}</b>`); return h; };
// Notes for you: given to you, or naming you with @ in the note or a reply. Your own name needs to be set.
function forMe(who, m) {
  if (!reviewerName()) return false;
  const t = thread(who, m);
  if (t.assigned && isMe(t.assigned.to)) return true;
  return [m.label, ...t.replies.filter((x) => x.by).map((x) => x.text)].some((x) => mentionsIn(x).some((n) => isMe(n)));
}
function forMeCount() {
  return S.marks.filter((m) => forMe('', m) && !noteResolved('', m)).length + others.reduce((a, r) => a + r.marks.filter((m) => forMe(r.name, m) && !noteResolved(r.name, m)).length, 0);
}
// A link to one note: this page's address with #rk-note=<whose>:<reference>. Whose is a name, so it reads the same
// for everyone; yours needs your name set.
function noteLink(k) {
  const t = keyNote(k);
  if (!t) return toast('That note is no longer on the page.');
  const who = t.who || reviewerName();
  if (!who) return toast('Put your name in Feedback first, so the link says whose note it is.', 5000);
  return location.href.split('#')[0] + '#rk-note=' + encodeURIComponent(plain(`${who}:${t.who ? t.m.ref : myRef(t.m)}`));
}
async function copyNoteLink(k) {
  const url = noteLink(k);
  if (!url) return;
  const t = keyNote(k), whose = t.who ? `${t.who}'s note` : 'your note';
  if (await copyText(url)) return toast(`Link to ${whose} copied. It opens this page at the note for anyone who has the page and, for a colleague's note, that colleague's file.`, 6500);
  try { history.replaceState(null, '', url); } catch {}
  toast('Copy was blocked. The link is in the address bar now.', 6000);
}
const markCenter = (m) => m.kind === 'pin' || m.kind === 'text' ? [m.x, m.y] : m.kind === 'arrow' ? [m.x1, m.y1] : m.x1 != null ? [(m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2] : m.pts?.length ? [m.pts.reduce((a, p) => a + p[0], 0) / m.pts.length, m.pts.reduce((a, p) => a + p[1], 0) / m.pts.length] : Number.isFinite(m.w) ? [m.x + m.w / 2, m.y + m.h / 2] : null;
function noteRing(who, m, k) { // a ring that pulses on the note a link opened, for a few seconds
  if (S.flashNote !== noteKey(who, m)) return '';
  const c = markCenter(m);
  return c ? `<g class="rk-retestnow"><circle cx="${c[0]}" cy="${c[1]}" r="${34 * k}" fill="none" stroke="${esc(m.color || '#2d9cff')}" stroke-width="${3 * k}" class="rk-ring"/></g>` : '';
}
function goNote(who, m) {
  if (m.screen && m.screen !== S.screen && S.screens?.includes(m.screen)) goScreen(m.screen);
  if (m.width && cfg.widths) setWidth(m.width, { quiet: true });
  if (m.opt !== S.cur) selectOpt(m.opt);
  if (S.view === 'grid') S.view = 'single';
  if (Array.isArray(m.span) && m.span.every(Number.isFinite) && hasClock()) { S.sect = { a: m.span[0], b: m.span[1] }; seek(m.span[0]); }
  else if (Number.isFinite(m.t) && hasClock()) { setPlaying(false); seek(m.t); }
  if (S.mf) S.mf = null; // a filter could hide it
  if (S.fold && !narrow()) setFold(false);
  S.panel = 'feedback';
  S.flashNote = noteKey(who, m);
  renderAll();
  setTimeout(() => { modelGo(m); webGo(m); redrawAll(); $('.rk-thread.rk-hl', els.pbody)?.closest('li')?.scrollIntoView?.({ block: 'center' }); }, 30); // once the stage has its size
  clearTimeout(goNote.t);
  goNote.t = setTimeout(() => { S.flashNote = null; redrawAll(); renderPanel(); }, 6000);
}
// Opening the page from a note's link: go there, or wait for the file it is in.
function noteFromLink() {
  const h = /[#&]rk-note=([^&]+)/.exec(location.hash || '');
  if (!h) return '';
  try { history.replaceState(null, '', location.href.split('#')[0]); } catch {}
  let on; try { on = decodeURIComponent(h[1]); } catch { return 'That link could not be read.'; }
  const [, who, ref] = REF_RE.exec(on) || [];
  if (!ref) return 'That link could not be read.';
  return goLinked(who || '', ref);
}
function goLinked(who, ref) {
  const m = findNote(who, ref), w = isMe(who) ? '' : who;
  if (m && !opt(m.opt)) return `${w}'s note ${ref} is on a version of their own, which isn't on this page.`;
  if (m) { S.pendingNote = null; goNote(w, m); return `${w ? `${w}'s` : 'Your'} note ${ref}${m.label ? `: “${cutAt(oneLine(m.label), 60)}”` : ''}`; }
  S.pendingNote = { who, ref };
  return w ? `This link is to ${w}'s note ${ref}. Open ${w}'s feedback file (Open file) and the page goes there.` : `This link is to your note ${ref}, which isn't on this page. Open your feedback file to see it.`;
}
let seenSet = null;
const seen = () => (seenSet ||= new Set((tryLS(() => JSON.parse(localStorage.getItem(KEY + ':seen'))) || []).filter((x) => typeof x === 'string')));
const saveSeen = () => tryLS(() => localStorage.setItem(KEY + ':seen', JSON.stringify([...seen()].slice(-4000))));
// What there is to see on a note: a colleague's note itself, and replies from anyone but you.
function noteItems(who, m) {
  const k = noteKey(who, m), out = who ? [`m|${who}|${m.uid}`] : [];
  for (const x of thread(who, m).replies) if (x.by) out.push(`r|${x.by}|${k}|${x.at}|${x.text.length}`);
  return out;
}
const unseen = (who, m) => noteItems(who, m).filter((x) => !seen().has(x));
const noteNew = (who, m) => !blinded() && unseen(who, m).length > 0;
function newNotes() { // [{ who, m }] with something new, everywhere on the page
  const out = S.marks.filter((m) => noteNew('', m)).map((m) => ({ who: '', m }));
  for (const r of others) if (!isMe(r.name)) for (const m of r.marks) if (opt(m.opt) && noteNew(r.name, m)) out.push({ who: r.name, m });
  return out;
}
function markSeen(list) {
  let n = 0;
  for (const { who, m } of list) for (const x of noteItems(who, m)) if (!seen().has(x)) { seen().add(x); n++; }
  if (n) saveSeen();
  return n;
}
// Shown in Feedback for a moment: seen. It keeps its tag until the panel draws again, so nothing jumps while read.
let seenTimer = 0;
function seenSoon() {
  clearTimeout(seenTimer);
  if (S.panel !== 'feedback' || blinded()) return;
  const cur = S.cur, list = newNotes().filter((x) => x.m.opt === cur && markShown(x.m, x.who));
  if (list.length) seenTimer = setTimeout(() => { if (S.panel === 'feedback' && S.cur === cur) markSeen(list); }, 3000);
}
function newLine() {
  const list = newNotes();
  if (!list.length && !S.mf?.unread) return '';
  const by = {}; for (const x of list) by[x.m.opt] = (by[x.m.opt] || 0) + 1;
  const where = S.opts.filter((o) => by[o.id]).map((o) => `<button class="rk-link" data-seeopt="${esc(o.id)}" title="See ${esc(o.label)} with what is new on it">${esc(o.label)} (${by[o.id]})</button>`).join('<span>, </span>');
  return `<p class="rk-hint rk-newline">${list.length ? `<span class="rk-new">New</span> ${list.length === 1 ? 'One note' : `${list.length} notes`} you haven't seen: ${where}. ` : 'Nothing new left. '}<span class="rk-newdo">${S.mf?.unread ? '' : `<button class="rk-link" data-act="unread">Show only new</button>`}<button class="rk-link" data-act="allread">Mark all read</button></span></p>`;
}
// Colleagues' notes sit low in the panel: when there is something new, one line at its top goes there.
function teamJump() {
  if (blinded() || !others.length) return '';
  const list = newNotes(), who = [...new Set(list.map((x) => x.who).filter(Boolean))], me = forMeCount();
  if (!list.length) return '';
  const names = who.length > 3 ? `${who.length} people` : who.join(', ').replace(/, ([^,]*)$/, ' and $1');
  return `<button class="rk-jump" data-act="toteam" title="Go to what the other reviewers say">${ico('people')}<span><b>${list.length} new note${list.length === 1 ? '' : 's'}</b>${names ? ` from ${esc(names)}` : ''}${me ? `, ${me} for you` : ''}</span>${ico('down')}</button>`;
}
function assignSet(k, to) {
  const e = teamEntry(k);
  if (!e) return toast('That note is no longer on the page.');
  to = cutAt(String(to || '').trim(), 40);
  e.assigned = { to, at: new Date().toISOString() };
  S.assignOpen = null;
  changed(); renderPanel();
  toast(!to ? 'Not for anyone now' : isMe(to) ? 'For you. It shows under "For me", and colleagues who open your file see you took it' : `For ${to}. They see it under "For me" once they open your file; nobody is notified`, 3200);
}
const noteResolved = (who, m) => !!thread(who, m).resolved;
const notePinned = (who, m) => !!thread(who, m).pinned;
function reactToggle(k, x) {
  if (!REACTIONS[x]) return;
  const e = teamEntry(k);
  if (!e) return toast('That note is no longer on the page.');
  const has = (e.reactions || []).includes(x);
  e.reactions = has ? e.reactions.filter((y) => y !== x) : [...(e.reactions || []), x];
  if (!e.reactions.length) delete e.reactions;
  S.reactOpen = null;
  changed(); renderPanel();
}
function resolveToggle(k) {
  const t = keyNote(k);
  if (!t) return toast('That note is no longer on the page.');
  const done = !noteResolved(t.who, t.m), e = teamEntry(k);
  e.resolved = { done, at: new Date().toISOString() };
  changed(); renderPanel(); redrawAll();
  toast(done ? `Resolved${S.mf?.res ? ' and hidden: Show resolved brings it back' : ''}` : 'Open again', 1600);
}
/* Pin (Kitsu's pinned comments): a note the whole team should keep in sight, the brief or the decision. It goes in your
   feedback like a resolve, the newest pin or unpin from anyone counts, and Pinned in the filter row shows only those. */
function pinToggle(k) {
  const t = keyNote(k);
  if (!t) return toast('That note is no longer on the page.');
  const done = !notePinned(t.who, t.m), e = teamEntry(k);
  e.pinned = { done, at: new Date().toISOString() };
  changed(); renderPanel(); redrawAll();
  toast(done ? 'Pinned: Pinned in the filter row shows only pinned notes' : 'Unpinned', 1800);
}
function findNote(who, ref) {
  if (!who || isMe(who)) return S.marks.find((m) => myRef(m) === ref || m.id === ref) || null;
  const r = others.find((x) => sameName(x.name, who));
  return r ? r.marks.find((m) => m.ref === ref || m.uid === ref) || null : null;
}
function keyNote(k) { // { who, m } for a key of S.team, or null when the note isn't on the page
  const i = k.lastIndexOf('|'), who = k.slice(0, i), id = k.slice(i + 1);
  if (!who) { const m = S.marks.find((x) => x.id === id); return m ? { who, m } : null; }
  const r = others.find((x) => x.name === who), m = r?.marks.find((x) => x.uid === id);
  return m ? { who, m } : null;
}
function teamEntry(k) {
  const t = keyNote(k);
  if (!t) return null;
  markSeen([t]); // answering a note means you read it
  const e = (S.team[k] ||= {});
  if (t.who) { e.on = `${t.who}:${t.m.ref}`; if (t.m.docId) e.id = t.m.docId; } // a colleague's note: kept by name, even when their file is taken off
  return e;
}
function replyAdd(k, text) {
  text = cutAt(String(text || '').trim(), 1000);
  if (!text) return;
  const e = teamEntry(k);
  if (!e) return toast('That note is no longer on the page.');
  (e.replies ||= []).push({ text, at: new Date().toISOString() });
  S.replyOpen = null;
  changed(); renderPanel();
}
function replyDel(k, i) {
  const e = S.team[k];
  if (!e?.replies?.[i]) return;
  e.replies.splice(i, 1);
  if (!e.replies.length) delete e.replies;
  if (!Object.keys(e).some((x) => x !== 'on' && x !== 'id')) delete S.team[k];
  changed(); renderPanel();
}
// What you said about notes, for your feedback: [{ on, id, replies }]. Yours are named by their number now; a
// colleague's by the reference and id from their file, so they still reach them when their file isn't open here.
function teamDoc() {
  const out = [];
  for (const [k, e] of Object.entries(S.team || {})) {
    const i = k.lastIndexOf('|'), who = k.slice(0, i), x = {};
    if (who) { if (!e.on) continue; const t = e.id && keyNote(k); x.on = t ? `${who}:${t.m.ref}` : e.on; if (e.id) x.id = e.id; } // by its number in the newest file from them
    else { const m = S.marks.find((y) => y.id === k.slice(i + 1)); if (!m || m.private) continue; x.on = myRef(m); x.id = m.id; }
    if (e.replies?.length) x.replies = e.replies.map((y) => ({ text: y.text, at: y.at }));
    if (e.resolved) x.resolved = { done: e.resolved.done, at: e.resolved.at };
    if (e.pinned) x.pinned = { done: e.pinned.done, at: e.pinned.at };
    if (e.reactions?.length) x.reactions = [...e.reactions];
    if (e.assigned) x.assigned = { to: e.assigned.to, at: e.assigned.at };
    if (Object.keys(x).length > 1 + ('id' in x)) out.push(x);
  }
  return out;
}
function teamLabel(on) { // the note's own words, to give a digest line its context
  const [, who, ref] = REF_RE.exec(on) || [];
  const m = findNote(who || '', ref);
  return m?.label ? cutAt(oneLine(m.label), 80) : '';
}
function threadHtml(who, m) {
  if (blinded()) return '';
  const k = noteKey(who, m), t = thread(who, m), open = S.replyOpen === k;
  const mine = S.team[k]?.replies || [];
  let h = t.replies.map((x) => {
    const i = x.by ? -1 : mine.findIndex((y) => y.text === x.text && (y.at || '') === x.at);
    const fresh = x.by && !seen().has(`r|${x.by}|${k}|${x.at}|${x.text.length}`);
    return `<p class="rk-treply"><i title="${esc(x.by || 'You')}">${esc(initial(x.by || reviewerName() || 'You'))}</i><span><b>${esc(x.by || 'You')}</b>${fresh ? ' <span class="rk-new" title="New since you last looked">New</span>' : ''} ${withMentions(x.text)}</span>${i >= 0 ? `<button class="rk-x" data-replydel="${esc(k)}" data-i="${i}" aria-label="Delete your reply" title="Delete your reply">×</button>` : ''}</p>`;
  }).join('');
  if (t.pinned) h += `<p class="rk-tres rk-tpin">📌 Pinned by ${esc(t.pinned.by || 'you')}</p>`;
  if (t.resolved) h += `<p class="rk-tres">✓ Resolved by ${esc(t.resolved.by || 'you')}</p>`;
  if (S.assignOpen === k) {
    const names = teamNames();
    h += `<div class="rk-tasg"><small>For</small>${names.map((n) => `<button class="rk-chip" data-assign="${esc(k)}" data-to="${esc(n)}" aria-pressed="${!!t.assigned && sameName(t.assigned.to, n)}">${esc(isMe(n) ? `${n} (you)` : n)}</button>`).join('')}<input class="rk-newtag" data-assignin="${esc(k)}" maxlength="40" placeholder="Name" aria-label="Someone else" title="Type a name and press Enter">${t.assigned ? `<button class="rk-link" data-assign="${esc(k)}" data-to="">Nobody</button>` : ''}</div>`;
  }
  if (open) h += `<input class="rk-tin" data-replyin="${esc(k)}" maxlength="1000" placeholder="${esc(who ? `Reply to ${who}` : 'Add to your note')}, Enter to send" aria-label="${esc(who ? `Reply to ${who}'s note` : 'Reply under your note')}">`;
  const rx = Object.keys(REACTIONS).filter((x) => x === '👍' || x === '👎' || t.reactions[x] || S.reactOpen === k);
  const chip = (x) => { const by = t.reactions[x] || [], me = by.includes(''); return `<button class="rk-rx" data-react="${esc(k)}" data-rx="${esc(x)}" aria-pressed="${me}" aria-label="${esc(`${REACTIONS[x]}${by.length ? `: ${by.map((n) => n || 'you').join(', ')}` : ''}`)}" title="${esc(`${x} ${REACTIONS[x]}${by.length ? `: ${by.map((n) => n || 'you').join(', ')}` : ''}${me ? '. Tap to take yours back' : ''}`)}">${x}${by.length ? `<small>${by.length}</small>` : ''}</button>`; };
  h += `<p class="rk-tacts">${open ? '' : `<button class="rk-link" data-replyopen="${esc(k)}" title="${esc(who ? `Answer ${who}'s note: it goes in your feedback, so ${who} sees it when they open your file` : 'Write under your note: colleagues who open your file see it as a thread')}">${t.replies.length ? 'Reply' : who ? `Reply to ${esc(who)}` : 'Reply'}</button>`}<button class="rk-link${t.assigned ? ' rk-for' : ''}" data-assignopen="${esc(k)}" aria-expanded="${S.assignOpen === k}" title="${esc(t.assigned ? `For ${t.assigned.to}${t.assigned.by ? `, set by ${t.assigned.by}` : ''}. Change who it is for` : 'Say who should take this note. It goes in your feedback; nobody is notified, they find it under For me')}">${t.assigned ? `For ${esc(isMe(t.assigned.to) ? 'you' : t.assigned.to)}` : 'Assign'}</button><button class="rk-link" data-pin="${esc(k)}" aria-pressed="${!!t.pinned}" title="${t.pinned ? 'Unpin it' : 'Keep it in sight for the whole team: everyone who opens your file sees it pinned'}">${t.pinned ? 'Unpin' : 'Pin'}</button><button class="rk-link" data-resolve="${esc(k)}" aria-pressed="${!!t.resolved}" title="${t.resolved ? 'Open it again: it needs work after all' : 'Settled: dealt with, or no longer needed. Everyone who opens your file sees it resolved'}">${t.resolved ? 'Reopen' : 'Resolve'}</button>${canLink() ? `<button class="rk-link" data-notelink="${esc(k)}" title="Copy a link that opens this page at this note">Link</button>` : ''}<span class="rk-rxs">${rx.map(chip).join('')}${S.reactOpen === k ? '' : `<button class="rk-rx rk-rxmore" data-reactopen="${esc(k)}" aria-label="More reactions" title="More reactions: ${esc(Object.entries(REACTIONS).slice(2).map(([x, w]) => `${x} ${w}`).join(', '))}">+</button>`}</span></p>`;
  // on a note of your own that nobody has seen yet there is nothing to answer or settle: it waits behind More
  const quiet = !who && !others.length && !cfg.reviewers?.length && !noteMore(m) && !open && S.assignOpen !== k && S.reactOpen !== k && S.flashNote !== k
    && !t.replies.length && !t.assigned && !t.pinned && !t.resolved && !Object.values(t.reactions).some((x) => x.length);
  return `<div class="rk-thread${t.resolved ? ' rk-isres' : ''}${S.flashNote === k ? ' rk-hl' : ''}"${quiet ? ' hidden' : ''}>${h}</div>`;
}

/* ---------- record your play ---------- */
// While a playable option has the keyboard (ctx.takeKeys), the kit keeps its key presses and on-screen control
// presses, in seconds of game time (slow motion counts slower). A mark made on that option while playing, or within
// two minutes after, carries the last cfg.record seconds (default 10): { seconds, speed, presses: [{ key, at, held }] }.
// A mount that returns playback(play) can play them again: Replay runs them on every option at once.
let rec = null;
const r3 = (x) => Math.round(x * 1000) / 1000;
const recKeep = () => Math.max(2, Math.min(60, +cfg.record || 10));
const keyName = (e) => (e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key);
function recClock() {
  const now = performance.now();
  if (S.playing) rec.clock += ((now - rec.last) / 1000) * pace();
  rec.last = now;
  return r3(rec.clock);
}
function recStart(optId) { if (!rec || rec.opt !== optId || rec.endedAt) rec = { opt: optId, clock: 0, last: performance.now(), down: {}, presses: [] }; }
function recStop() {
  if (!rec || rec.endedAt) return;
  const t = recClock();
  for (const k of Object.keys(rec.down)) recUp(k, t);
  rec.endedAt = Date.now();
}
function recDown(key) { if (rec && !rec.endedAt && S.keysTaken === rec.opt && !(key in rec.down)) rec.down[key] = recClock(); }
function recUp(key, t) {
  if (!rec || !(key in rec.down)) return;
  const at = rec.down[key];
  delete rec.down[key];
  rec.presses.push({ key, at, held: r3((t ?? recClock()) - at) });
  if (rec.presses.length > 500) rec.presses.splice(0, 100);
}
function recFor(optId) {
  if (!rec || rec.opt !== optId || (rec.endedAt && Date.now() - rec.endedAt > 120000)) return null;
  const end = rec.endedAt ? r3(rec.clock) : recClock(), from = Math.max(0, end - recKeep());
  const all = [...rec.presses, ...Object.entries(rec.down).map(([key, at]) => ({ key, at, held: r3(end - at) }))];
  const presses = all.filter((p) => p.at + p.held >= from).sort((a, b) => a.at - b.at)
    .map((p) => ({ key: p.key, at: r3(Math.max(0, p.at - from)), held: r3(p.at + p.held - Math.max(from, p.at)) }));
  return presses.length ? { seconds: r3(end - from), speed: pace(), presses } : null;
}
function playLine(p, max = 40) {
  const ks = p.presses.slice(0, max).map((x) => `${x.key.replace(/^control:/, '')} @${x.at.toFixed(2)} for ${x.held.toFixed(2)}s`);
  return `last ${p.seconds.toFixed(1)} s${p.speed !== 1 ? ` at ${p.speed}× speed` : ''}: ${ks.join(', ')}${p.presses.length > max ? `, and ${p.presses.length - max} more` : ''}`;
}
const canReplay = () => live.some((x) => typeof x.inst.playback === 'function');
function replayPlay(play) {
  const on = live.filter((x) => typeof x.inst.playback === 'function');
  for (const x of on) try { x.inst.playback(clone(play)); } catch (e) { console.warn('review kit: playback failed', e); }
  if (!S.playing) mediaAct('play');
  toast(on.length > 1 ? `Your input is playing on ${new Set(on.map((x) => x.opt)).size} options at once` : 'Your input is playing again');
}

/* ---------- a clip of the last seconds of play ---------- */
// While a playable option has the keyboard and the clock runs, the kit copies what it draws in a canvas or a clip, 12
// times a second, as small pictures held in memory for the last cfg.record seconds. A mark made with input keeps them
// (in memory only: never in the page's storage), and Save clip makes a video of them, with the keys held drawn under
// the picture, and saves it as a file beside the feedback. Pages drawn in HTML alone have nothing to copy: no button.
const CLIP_FPS = 12;
const clipBuf = { rec: null, frames: [], last: 0, busy: false };
const clipFrames = new Map(); // mark id -> frames
let clipBusy = null;
let clipMimeV;
function clipMime() {
  if (clipMimeV !== undefined) return clipMimeV;
  clipMimeV = '';
  try {
    if (window.MediaRecorder && window.HTMLCanvasElement?.prototype.captureStream && window.createImageBitmap)
      clipMimeV = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  } catch {}
  return clipMimeV;
}
const clipSize = () => { const w = Math.min(W, 640); return [w, Math.round((H * w) / W / 2) * 2]; };
function clipTick() {
  if (!rec || rec.endedAt || !S.playing || clipBuf.busy || !clipMime()) return;
  const now = performance.now();
  if (now - clipBuf.last < 1000 / CLIP_FPS) return;
  clipBuf.last = now;
  const st = $$('.rk-stage:not(.rk-under)', els.stages).find((x) => $('.rk-screen', x)?.dataset.option === rec.opt), sc = st && $('.rk-screen', st);
  const srcs = sc ? onionSources(sc) : [];
  if (!srcs.length) return;
  const [cw, ch] = clipSize(), f = document.createElement('canvas'); f.width = cw; f.height = ch;
  const g = f.getContext?.('2d');
  if (!g || !f.toBlob) return;
  const r0 = sc.getBoundingClientRect(), k = (r0.width / W || 1) * (W / cw);
  g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
  for (const x of srcs) {
    if (x.tagName === 'VIDEO' && x.readyState < 2) continue;
    const r = x.getBoundingClientRect();
    try { g.drawImage(x, (r.left - r0.left) / k, (r.top - r0.top) / k, r.width / k, r.height / k); } catch {}
  }
  const t = recClock(), owner = rec;
  clipBuf.busy = true;
  f.toBlob((blob) => {
    clipBuf.busy = false;
    if (!blob || rec !== owner) return;
    if (clipBuf.rec !== owner) { clipBuf.rec = owner; clipBuf.frames = []; }
    clipBuf.frames.push({ t, w: now, blob });
    const from = t - recKeep() - 0.5;
    while (clipBuf.frames.length && clipBuf.frames[0].t < from) clipBuf.frames.shift();
  }, 'image/jpeg', 0.82);
}
function clipKeep(m) {
  if (clipBuf.rec !== rec || clipBuf.frames.length < 3 || !m.play) return;
  const end = clipBuf.frames[clipBuf.frames.length - 1].t, fs = clipBuf.frames.filter((f) => f.t >= end - m.play.seconds - 0.05);
  if (fs.length >= 3) clipFrames.set(m.id, fs);
}
const clipSecs = (id) => { const fs = clipFrames.get(id) || []; return fs.length > 1 ? ((fs[fs.length - 1].w - fs[0].w) / 1000).toFixed(1) : '0'; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function saveClip(m) {
  const fs = clipFrames.get(m.id), mime = clipMime();
  if (!fs?.length || !mime || clipBusy) return;
  clipBusy = m.id; renderPanel();
  try {
    const first = await createImageBitmap(fs[0].blob), cw = first.width, bar = 34, ch = first.height + bar;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d'), mr = new MediaRecorder(cv.captureStream(CLIP_FPS), { mimeType: mime, videoBitsPerSecond: 2500000 }), parts = [];
    mr.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
    const stopped = new Promise((r) => { mr.onstop = r; });
    mr.start(250);
    const t0 = performance.now(), w0 = fs[0].w, end = fs[fs.length - 1].t, from = end - m.play.seconds;
    for (const [i, f] of fs.entries()) {
      const bm = i ? await createImageBitmap(f.blob) : first;
      const wait = f.w - w0 - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
      g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
      g.drawImage(bm, 0, 0);
      bm.close?.();
      if (watermarkOn()) drawWatermark(g, cw, ch - bar);
      // the keys held at this moment, under the picture
      const at = f.t - from, held = m.play.presses.filter((p) => p.at <= at + 0.001 && p.at + p.held >= at - 0.001).map((p) => p.key.replace(/^control:/, ''));
      g.fillStyle = '#111'; g.fillRect(0, ch - bar, cw, bar);
      g.font = '600 15px system-ui,sans-serif'; g.textBaseline = 'middle';
      g.fillStyle = '#aaa'; g.fillText(`${(at - m.play.seconds).toFixed(1)} s`, 10, ch - bar / 2);
      let x = 78;
      for (const k of held) { const wd = g.measureText(k).width + 16; g.fillStyle = '#ffb21c'; g.fillRect(x, ch - bar + 6, wd, bar - 12); g.fillStyle = '#000'; g.fillText(k, x + 8, ch - bar / 2); x += wd + 6; }
    }
    await sleep(1000 / CLIP_FPS);
    mr.stop();
    await stopped;
    const type = mime.split(';')[0], name = `${cfg.review}-r${cfg.round}-${m.opt}${markNo(m)}.${type === 'video/mp4' ? 'mp4' : 'webm'}`;
    download(name, new Blob(parts, { type }), type);
    m.clipFile = name;
    changed();
  } catch (e) {
    console.warn('review kit: clip failed', e);
    toast('This browser could not make the clip. The input above still goes with your feedback.');
  }
  clipBusy = null; renderPanel();
}

/* ---------- guides: aspect masks, safe areas, thirds, a grid ----------
   Drawn over every option at once, the way SyncSketch, cineSync and OpenRV Web do: an aspect mask darkens what a
   2.39:1 or 9:16 frame would cut, the action and title safe areas show where a TV may crop, thirds and a grid help
   judge composition. "guides": { "aspect": "16:9", "safe": true, "thirds": true, "grid": 8 } in review.json turns
   them on from the start. The digest says which were on, so the agent reads the notes in that framing. */
const ASPECTS = ['16:9', '2.39:1', '1.85:1', '21:9', '4:3', '1:1', '4:5', '9:16'];
const SAFES = [[0, 'Off'], [93, 'Action 93%, title 90% (TV)'], [90, 'Action 90%, title 80% (older TVs)'], [95, 'Action 95%, title 90% (phones)']];
const cleanGuides = (g) => ({
  aspect: ASPECTS.includes(g.aspect) ? g.aspect : '', safe: g.safe === true ? 93 : SAFES.some(([v]) => v === cleanNum(g.safe)) ? +g.safe : 0,
  thirds: !!g.thirds, grid: [0, 4, 8, 12, 16].includes(cleanNum(g.grid)) ? +g.grid : 0, center: !!g.center,
  ...(hasPrint() ? { trim: g.trim !== false, bleed: !!g.bleed, margin: !!g.margin, folds: g.folds !== false, cut: !!g.cut } : {}) });
const guideState = () => (S.guides ||= cleanGuides(isObj(cfg.guides) ? cfg.guides : {}));
const guidesOn = () => { const g = guideState(); return !!(g.aspect || g.safe || g.thirds || g.grid || g.center); };
const ratioOf = (a) => { const [x, y] = String(a).split(':').map(Number); return x / y; };
function guideFrame() { // the part of the stage the mask leaves: the whole stage with no mask
  const g = guideState();
  if (!g.aspect) return { x: 0, y: 0, w: W, h: H };
  const r = ratioOf(g.aspect);
  return W / H > r ? { x: (W - H * r) / 2, y: 0, w: H * r, h: H } : { x: 0, y: (H - W / r) / 2, w: W, h: W / r };
}
function guidesSvg(optId) {
  const marks = hasPrint() ? printSvg(optId) : '';
  if (!guidesOn()) return marks;
  const g = guideState(), f = guideFrame(), sw = Math.max(1, W / 900), line = `stroke="#fff" stroke-opacity=".7" stroke-width="${sw}" fill="none" vector-effect="non-scaling-stroke"`;
  let out = '';
  if (g.aspect) out += `<path d="M0 0H${W}V${H}H0zM${f.x} ${f.y}v${f.h}h${f.w}v${-f.h}z" fill="#000" fill-opacity=".62" fill-rule="evenodd"/><text x="${f.x + 8}" y="${f.y + 18}" class="rk-glabel">${esc(g.aspect)}</text>`;
  if (g.safe) {
    const title = { 93: 90, 90: 80, 95: 90 }[g.safe] || 90;
    for (const [p, dash, name] of [[g.safe, '', 'action'], [title, ` stroke-dasharray="${6 * sw} ${4 * sw}"`, 'title']]) {
      const w = (f.w * p) / 100, h = (f.h * p) / 100;
      out += `<rect x="${f.x + (f.w - w) / 2}" y="${f.y + (f.h - h) / 2}" width="${w}" height="${h}" ${line}${dash}/><text x="${f.x + (f.w - w) / 2 + 6}" y="${f.y + (f.h - h) / 2 + 16}" class="rk-glabel">${name} ${p}%</text>`;
    }
  }
  if (g.thirds) for (const k of [1, 2]) out += `<path d="M${f.x + (f.w * k) / 3} ${f.y}v${f.h}M${f.x} ${f.y + (f.h * k) / 3}h${f.w}" ${line}/>`;
  if (g.grid) {
    const n = g.grid, cw = f.w / n, rows = Math.max(1, Math.round(f.h / cw)), ch = f.h / rows;
    let d = '';
    for (let i = 1; i < n; i++) d += `M${f.x + cw * i} ${f.y}v${f.h}`;
    for (let j = 1; j < rows; j++) d += `M${f.x} ${f.y + ch * j}h${f.w}`;
    out += `<path d="${d}" stroke="#fff" stroke-opacity=".35" stroke-width="${sw}" fill="none" vector-effect="non-scaling-stroke"/>`;
  }
  if (g.center) { const cx = f.x + f.w / 2, cy = f.y + f.h / 2, r = Math.min(f.w, f.h) / 30; out += `<path d="M${cx - r} ${cy}h${2 * r}M${cx} ${cy - r}v${2 * r}" ${line}/>`; }
  return out + marks;
}
function openGuides() {
  const g = guideState(), item = (k, v, label, on) => `<button role="menuitemcheckbox" data-guide="${k}" data-v="${esc(v)}" aria-checked="${on}">${esc(label)}</button>`;
  els.menu.dataset.kind = 'guides';
  const pg = hasPrint() && (printPage(S.cur)?.p || printOf(cfg));
  menuFromView((pg ? `<p>Print</p>${item('trim', '', `Trim: ${printSize(pg)}`, g.trim)}${pg.bleed ? item('bleed', '', `Bleed: ${pg.bleed} ${pg.unit}`, g.bleed) : ''}${pg.safe ? item('margin', '', `Safe margin: ${pg.safe} ${pg.unit}`, g.margin) : ''}${pg.fold.length ? item('folds', '', pg.fold.length > 1 ? `Folds (${pg.fold.length})` : 'Fold', g.folds) : ''}${pg.bleed ? item('cut', '', 'Dim what is cut off', g.cut) : ''}`
    : `<p>Aspect mask</p><div class="rk-gchips">${['', ...ASPECTS].map((a) => item('aspect', a, a || 'None', g.aspect === a)).join('')}</div>`
    + `<p>Safe areas</p>${SAFES.map(([v, l]) => item('safe', v, l, g.safe === v)).join('')}`)
    + `<p>Composition</p><div class="rk-gchips">${item('thirds', '', 'Thirds', g.thirds)}${item('center', '', 'Center', g.center)}${[0, 4, 8, 16].map((n) => item('grid', n, n ? `Grid ${n}` : 'No grid', g.grid === n)).join('')}</div>`, 'Guides');
}
const drawGuides = () => $$('.rk-guides', els.root).forEach((x) => { x.innerHTML = guidesSvg($('.rk-screen', x.parentElement)?.dataset.option); });
function setGuide(k, v) {
  const g = guideState();
  if (k === 'aspect') g.aspect = ASPECTS.includes(v) ? v : '';
  else if (k === 'safe') g.safe = +v || 0;
  else if (k === 'grid') g.grid = +v || 0;
  else g[k] = !g[k];
  drawGuides();
  renderTools(); changed();
  openGuides(); // the menu stays open to try another
}
const guidesDoc = () => { const g = guideState(), o = {}; if (g.aspect) o.aspect = g.aspect; if (g.safe) o.safe = [g.safe, { 93: 90, 90: 80, 95: 90 }[g.safe]]; if (g.thirds) o.thirds = true; if (g.grid) o.grid = g.grid; if (g.center) o.center = true; return o; };
const guidesLine = (x) => [x.aspect && `${x.aspect} mask`, Array.isArray(x.safe) && `action safe ${x.safe[0]}%, title safe ${x.safe[1]}%`, x.thirds && 'thirds', x.grid && `grid of ${x.grid}`, x.center && 'center'].filter(Boolean).join(', ');

/* ---------- print ----------
   A flyer, a poster, the pages of a brochure: "print": { "width": 210, "height": 297, "unit": "mm", "bleed": 3, "safe": 5,
   "fold": [105] } (Acrobat shows a PDF's trim and bleed boxes, PageProof and Approval Studio measure in mm, Ziflow the bleed).
   The marks sit where the numbers say, places read in mm from the corner of the cut page, pictures too small for the size
   say so, and Real size shows the piece as large as it will be. Colors are the screen's: nothing here knows ink. */
const hasPrint = () => !!(printOf(cfg) || (cfg.set && cfg.set.items.some((x) => x.print)));
const pnum = (v, unit) => String(+v.toFixed(unit === 'in' ? 2 : 1)); // 12.5 mm, 0.13 in
const prTo = (a, unit) => `${pnum(a[0], unit)} ${unit}, ${pnum(a[1], unit)} ${unit}`;
// The printed page on the stage: where it is cut (x, y, w, h, in stage pixels) and how many stage pixels one mm (or inch) is.
function printPage(optId, screen = S.screen) {
  const it = cfg.set ? setItem(screen) : null, p = printOf(cfg, it);
  if (!p) return null;
  const all = it && itemSize(it), px = it ? [it.sizes[optId], it.sizes[opt(optId)?.from], it.size].find(okSize) : PR.whole[optId] || PR.whole[opt(optId)?.from] || [cfg.stage.width, cfg.stage.height];
  if (!px) return null;
  return onItem(screen, () => {
    const f = printFit(p, px), s = it ? 0 : Math.min(W / px[0], H / px[1]), bw = it ? (px[0] / all[0]) * W : px[0] * s, bh = it ? (px[1] / all[1]) * H : px[1] * s, kx = bw / f.size[0], ky = bh / f.size[1], ox = it ? 0 : (W - bw) / 2, oy = it ? 0 : (H - bh) / 2;
    return { p, ...f, px, kx, ky, ox, oy, bw, bh, x: ox + f.bleed * kx, y: oy + f.bleed * ky, w: p.width * kx, h: p.height * ky };
  });
}
function printSvg(optId) {
  const g = guideState(), pg = printPage(optId);
  if (!pg || !pg.fits) return '';
  const { p, x, y, w, h, ox, oy, bw, bh, kx, ky } = pg, path = (d, cls) => `<path d="${d}" class="rk-prw"/><path d="${d}" class="rk-prl ${cls}"/>`, rect = (a, b, c, d, cls) => path(`M${a} ${b}h${c}v${d}h${-c}z`, cls);
  // words keep their size on screen, however far the picture is zoomed (--rk-k, set by fit)
  const word = (a, b, dx, dy, t, cls, how = 'start') => `<g style="transform:translate(${a}px,${b}px) scale(var(--rk-k,1))"><text x="${dx}" y="${dy}" text-anchor="${how}" class="rk-prt ${cls}">${esc(t)}</text></g>`;
  let out = '';
  if (g.cut && pg.bleed) out += `<path d="M${ox} ${oy}h${bw}v${bh}h${-bw}zM${x} ${y}v${h}h${w}v${-h}z" class="rk-prcut" fill-rule="evenodd"/>`;
  if (g.bleed && p.bleed) out += pg.bleed ? rect(ox, oy, bw, bh, 'rk-prb') + word(x + w, y, -6, 16, `Bleed ${p.bleed} ${p.unit}`, 'rk-prb', 'end') : word(x + w, y, -6, 16, 'No bleed in this picture', 'rk-prb', 'end');
  if (g.margin && p.safe) out += rect(x + p.safe * kx, y + p.safe * ky, w - 2 * p.safe * kx, h - 2 * p.safe * ky, 'rk-prs') + word(x + p.safe * kx, y + h - p.safe * ky, 6, -6, `Safe, ${p.safe} ${p.unit} in`, 'rk-prs');
  if (g.trim) out += rect(x, y, w, h, 'rk-prc') + word(x, y, 6, 16, `Trim ${printSize(p)}`, 'rk-prc');
  if (g.folds) for (const f of p.fold) out += f.x ? path(`M${x + f.x * kx} ${y}v${h}`, 'rk-prf') + word(x + f.x * kx, y + h / 2, 6, 0, `Fold ${f.x} ${p.unit}`, 'rk-prf') : path(`M${x} ${y + f.y * ky}h${w}`, 'rk-prf') + word(x + w / 2, y + f.y * ky, 0, -6, `Fold ${f.y} ${p.unit}`, 'rk-prf');
  return out;
}
// A spot (or a box) in the piece's own units, from the top left corner of the cut page; below zero is in the bleed.
function printMark(m, at, size) {
  const pg = hasPrint() && printPage(m.opt, m.screen || S.screen);
  if (!pg || !pg.fits) return null;
  const n = (v) => +pnum(v, pg.p.unit);
  return { at: [n((at[0] - pg.x) / pg.kx), n((at[1] - pg.y) / pg.ky)], ...(size ? { size: [n(size[0] / pg.kx), n(size[1] / pg.ky)] } : {}), unit: pg.p.unit };
}
function printEdge(m, p) { // what matters about where it is: cut off, or closer to the cut than the safe margin
  const [x, y] = m.print.at, d = Math.min(x, y, p.width - x, p.height - y);
  return d < 0 ? ', in the bleed: cut off' : p.safe && d < p.safe ? `, ${pnum(d, p.unit)} ${p.unit} from the trim (the safe margin is ${p.safe})` : '';
}
const markPrint = (m) => (m.print ? ` at ${prTo(m.print.at, m.print.unit)}${m.print.size ? ` (${pnum(m.print.size[0], m.print.unit)} × ${pnum(m.print.size[1], m.print.unit)} ${m.print.unit})` : ''}${m.px ? `, ${m.px.join(',')} px` : ''}${printEdge(m, printOf(cfg, cfg.set && m.screen ? setItem(m.screen) : null))}` : '');
// Pictures placed on a page that isn't a set: how many of their pixels go to an inch, as InDesign's effective ppi. Read once,
// from a copy of each option off screen, when its pictures have loaded.
const PR = { pics: {}, whole: {} }; // whole: the size of a picture that is the page, from edge to edge
async function printScan() {
  if (!hasPrint() || cfg.set) return;
  const box = document.createElement('div');
  box.className = 'rk-measure';
  els.root.append(box);
  for (const o of S.opts.filter((x) => !x.guest && !x.mine)) {
    box.innerHTML = '';
    const st = buildStage(o, true), pg = printPage(o.id);
    box.append(st);
    const imgs = $$('img', $('.rk-screen', st)).filter((i) => !/^data:image\/svg|\.svg(\?|$)/i.test(i.src)), b = st.getBoundingClientRect();
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 8000); }))));
    PR.pics[o.id] = imgs.filter((i) => i.naturalWidth).map((i) => {
      const r = i.getBoundingClientRect(), by = [(i.naturalWidth / r.width) * pg.kx, (i.naturalHeight / r.height) * pg.ky], fit = getComputedStyle(i).objectFit;
      const file = i.dataset.src ? fillText(i.dataset.src, o.tokens) : o.media?.src || i.getAttribute('src') || '';
      return { file: /^data:/.test(file) ? '' : file.split('/').pop(), px: [i.naturalWidth, i.naturalHeight], dpi: Math.round(Math[fit === 'contain' ? 'max' : 'min'](...by) * PRINT_UNITS[pg.p.unit]) };
    }).filter((x) => Number.isFinite(x.dpi) && x.dpi > 0);
    if (imgs.length === 1 && imgs[0].naturalWidth && (o.media?.type === 'image' || $('.rk-prpage', st)) && getComputedStyle(imgs[0]).objectFit !== 'cover') PR.whole[o.id] = [imgs[0].naturalWidth, imgs[0].naturalHeight];
  }
  box.remove();
  drawGuides();
  if (S.panel === 'feedback') livePanel(); // not while they are typing in it
}
// What a printer would send back: too few pixels for the size, no bleed, or another shape than the page.
function printIssues(items = cfg.set?.items) {
  const out = [], few = (dpi, p) => dpi < p.dpi * 0.97;
  if (!cfg.set) for (const o of S.opts) {
    const p = printOf(cfg), px = PR.whole[o.id], f = px && printFit(p, px), base = { option: o.id, file: PR.pics[o.id]?.[0]?.file || '', px };
    for (const x of PR.pics[o.id] || []) if (few(x.dpi, p)) out.push({ option: o.id, ...x, want: p.dpi, why: 'low' });
    if (f && !f.fits) out.push({ ...base, why: 'shape', want: printSize(p) });
    else if (f?.noBleed) out.push({ ...base, why: 'bleed', want: `${p.bleed} ${p.unit}` });
  }
  else for (const it of items) for (const o of S.opts) {
    const src = itemSrc(it, o), pg = src && !o.mine && !o.guest ? printPage(o.id, it.id) : null, base = { id: it.id, file: it.file, ...(S.opts.length > 1 ? { option: o.id } : {}), px: pg?.px };
    if (!pg) continue;
    if (!pg.fits) { out.push({ ...base, why: 'shape', want: printSize(pg.p) }); continue; }
    if (few(pg.dpi, pg.p) && !/\.svg$/i.test(src)) out.push({ ...base, dpi: pg.dpi, want: pg.p.dpi, why: 'low' });
    if (pg.noBleed) out.push({ ...base, why: 'bleed', want: `${pg.p.bleed} ${pg.p.unit}` });
  }
  return out;
}
const cellPrint = (it) => { const x = hasPrint() && printIssues([it])[0]; return x ? `<small class="rk-cpr" title="${esc(issueWords(x))}">${x.why === 'low' ? `${x.dpi} dpi` : x.why === 'bleed' ? 'no bleed' : 'wrong shape'}</small>` : ''; };
const issueWords = (x) => (x.why === 'low' ? `${x.px.join(' × ')} px is ${x.dpi} dpi at this size; ${x.want} is asked for` : x.why === 'bleed' ? `no bleed in the picture: ${x.want} is asked for on each side` : `${x.px.join(' × ')} px is not the shape of a ${x.want} page`);
function printDoc() {
  const p = printOf(cfg), bad = printIssues();
  return { ...(p ? { width: p.width, height: p.height, unit: p.unit, ...(p.bleed ? { bleed: p.bleed } : {}), ...(p.safe ? { safe: p.safe } : {}) } : {}), ...(bad.length ? { pictures: bad.map(({ id, option, file, px, dpi, why }) => ({ ...(id ? { id } : {}), ...(option ? { option } : {}), ...(file ? { file } : {}), px, ...(dpi ? { dpi } : {}), problem: why })) } : {}) };
}
function printDigest() {
  const p = printOf(cfg), bad = printIssues(), which = (x) => [x.file, x.option && (cfg.set ? `(${x.option})` : `on ${x.option}`)].filter(Boolean).join(' ');
  return [...(p ? [`PRINT ${printSize(p)} once cut${p.bleed ? `, ${p.bleed} ${p.unit} bleed` : ''}${p.safe ? `, ${p.safe} ${p.unit} safe margin` : ''}; places on it are from the top left corner of the cut page`] : []),
    ...['low', 'bleed', 'shape'].flatMap((w) => { const l = bad.filter((x) => x.why === w); return l.length ? [`  ${{ low: 'LOW RESOLUTION', bleed: 'NO BLEED', shape: 'WRONG SHAPE' }[w]} ${l.slice(0, 12).map((x) => `${which(x)}${w === 'bleed' ? ` (${x.want} is asked for)` : `: ${issueWords(x)}`}`).join('; ')}${l.length > 12 ? `; and ${l.length - 12} more` : ''}`] : []; })];
}
function printSection(o) {
  const pg = hasPrint() && !o.guest && printPage(o.id);
  if (!pg) return '';
  const { p } = pg, mine = printIssues().filter((x) => (cfg.set ? x.id === S.screen : true) && (!x.option || x.option === o.id)), dpi = cfg.set ? (/\.svg$/i.test(itemSrc(setItem(S.screen), o)) || !pg.fits ? 0 : pg.dpi) : Math.min(...(PR.pics[o.id] || []).map((x) => x.dpi));
  return `<div class="rk-sec rk-prsec"><h4>In print</h4><p>${esc(printSize(p))} once cut${p.bleed ? `, ${p.bleed} ${p.unit} bleed` : ''}${Number.isFinite(dpi) && dpi && !mine.some((x) => x.why === 'low') ? `, ${dpi} dpi` : ''}</p>
    ${mine.map((x) => `<p class="rk-prwarn">${x.why === 'low' ? `<b>${x.dpi < x.want * 0.6 ? 'Will look blurred' : 'May look soft'}.</b> ` : ''}${esc(!cfg.set && x.file ? `${x.file}: ` : '')}${esc(issueWords(x)).replace(/^./, (c) => (cfg.set || !x.file ? c.toUpperCase() : c))}.</p>`).join('')}
    <div class="rk-btns"><button class="rk-btn" data-act="real" aria-pressed="${!!S.real}" title="Show it as large as it will be on paper, on this screen">${ico('ruler')}Real size</button><button class="rk-btn" data-act="guides" title="Lines for the trim, the bleed, the safe margin and the folds">${ico('guides')}Print marks</button></div>${pxPerMm() ? '<p class="rk-hint">Real size goes by the screen you set. <button class="rk-link" data-act="real-set" title="Match a bank card or a ruler again">Set it again</button></p>' : ''}</div>`;
}
/* Real size: a browser can't tell how large a screen is, so the person sets it once with a bank card (ISO 7810: 85.6 × 53.98 mm)
   or a ruler. It is kept in this browser in the screen's own pixels, so zooming the browser doesn't change it. */
const CARD = [85.6, 53.98];
const pxPerMm = () => { const v = +tryLS(() => localStorage.getItem('rk:pxmm')); return v > 0 ? v / (window.devicePixelRatio || 1) : 0; };
const realScale = () => { const pg = printPage(S.cur), v = pxPerMm(); return pg && v ? (v * 25.4) / PRINT_UNITS[pg.p.unit] / pg.kx : 0; };
function realOff() { if (!S.real) return; S.real = false; realShow(); }
function realShow() { $$('[data-act="real"]', els.root).forEach((b) => b.setAttribute('aria-pressed', !!S.real)); }
function realSize(on = !S.real) {
  if (!on) return resetZoom();
  if (!pxPerMm()) return realSet();
  S.z = { k: 1, x: 0, y: 0 };
  S.real = true;
  if (S.view === 'grid') { if (cfg.set) goItem(S.screen); else { S.view = 'single'; renderAll(); } }
  if (narrow()) setSheet('peek');
  fitAll(); realShow();
  if (S.panel === 'feedback') renderPanel();
  toast(`This is its printed size on this screen. Press Real size again${coarse() ? '' : ', or 0,'} to go back`, 5000);
}
function realSet() {
  const v0 = pxPerMm() || (narrow() ? 6.2 : 96 / 25.4), up = narrow(), inch = printPage(S.cur)?.p.unit === 'in', len = inch ? '2 inches' : '5 cm', [w, h] = up ? [CARD[1], 26] : CARD; // on a phone only the card's short side fits: its top end is drawn
  els.cal ||= els.root.appendChild(Object.assign(document.createElement('div'), { className: 'rk-help rk-cal' }));
  els.cal.setAttribute('role', 'dialog'); els.cal.setAttribute('aria-label', 'Set the size of this screen');
  els.cal.innerHTML = `<div class="rk-helpcard"><header><b>How large is this screen?</b><button class="rk-x" data-act="real-close" aria-label="Close" title="Close">×</button></header>
    <p>A browser can't tell, so set it once. Hold ${up ? 'the short side of a bank card' : 'a bank card'} against the screen and move the slider until the outline is as ${up ? 'wide' : 'large'} as the card.</p>
    <div class="rk-calpic"><div class="rk-calcard"${up ? ' data-up' : ''}><span>Bank card</span></div><div class="rk-calrule"><span>${len}</span></div></div>
    <input type="range" min="0" max="1000" step="1" aria-label="Size of the outline" title="Drag, or press ← and → for small steps">
    <p class="rk-hint">No card at hand? Make the line ${len} long with a ruler. It is kept in this browser, for this screen: do it again when you move to another one.</p>
    <div class="rk-btns"><button class="rk-btn rk-primary" data-act="real-ok" title="Keep this and show the printed size">It matches</button><button class="rk-btn" data-act="real-close" title="Leave it as it was">Cancel</button></div></div>`;
  els.cal.hidden = false;
  // even steps in ratio, from a wall screen (1 px to a mm) to a small phone (14)
  const r = $('input', els.cal), of = () => 14 ** (r.value / 1000), draw = () => { S.calmm = of(); Object.assign($('.rk-calcard', els.cal).style, { width: `${w * S.calmm}px`, height: `${h * S.calmm}px`, borderRadius: `${3.18 * S.calmm}px ${3.18 * S.calmm}px ${up ? '0 0' : ''}` }); $('.rk-calrule', els.cal).style.width = `${(inch ? 50.8 : 50) * S.calmm}px`; };
  r.value = Math.round((Math.log(clamp(v0, 1, 14)) / Math.log(14)) * 1000);
  r.addEventListener('input', draw);
  draw(); r.focus();
}

/* ---------- watermark with the reviewer's name ----------
   "watermark": true in review.json draws the reviewer's name and the date across every picture, the printed summary
   and saved clips (Frame.io, cineSync and OpenRV Web have it), to discourage passing unannounced work around. It is a
   deterrent, not a lock: the page is an HTML file anyone can edit. "watermark": "Studio confidential" adds that text. */
const watermarkOn = () => !!cfg.watermark;
function watermarkText() {
  const who = reviewerName() || 'Unnamed reviewer', w = cfg.watermark;
  const extra = typeof w === 'string' ? cutAt(w.trim(), 40) : w && typeof w === 'object' && w.text ? cutAt(w.text, 40) : '';
  return [who, new Date().toISOString().slice(0, 10), extra].filter(Boolean).join(' · ');
}
function watermarkHtml() {
  const t = watermarkText(), op = Math.min(0.5, Math.max(0.05, +cfg.watermark?.opacity || 0.16));
  const w = Math.max(260, t.length * 9 + 60);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="140"><text x="${w / 2}" y="78" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" font-weight="600" fill="#fff" fill-opacity="${op}" stroke="#000" stroke-opacity="${op * 0.6}" stroke-width=".6" transform="rotate(-24 ${w / 2} 70)">${esc(t)}</text></svg>`;
  return `<div class="rk-wm" aria-hidden="true" data-wm="${esc(t)}" style="background-image:url(&quot;data:image/svg+xml,${encodeURIComponent(plain(svg)).replace(/'/g, '%27')}&quot;)"></div>`;
}
function refreshWatermark() {
  const h = watermarkHtml();
  for (const x of $$('.rk-wm', els.root)) x.insertAdjacentHTML('afterend', h), x.parentNode.removeChild(x);
}
function drawWatermark(g, w, h) {
  const t = watermarkText();
  g.save();
  g.font = '600 15px system-ui,sans-serif'; g.fillStyle = 'rgba(255,255,255,.18)'; g.textAlign = 'center';
  g.translate(w / 2, h / 2); g.rotate(-0.42);
  const step = Math.max(220, (g.measureText?.(t)?.width || t.length * 8) + 80);
  for (let y = -h; y < h; y += 110) for (let x = -w; x < w; x += step) g.fillText(t, x + ((y / 110) % 2 ? step / 2 : 0), y);
  g.restore();
}

/* ---------- inside a review session ----------
   tools/session.mjs puts several pages in one file, each in a frame of its own. "Send all" there asks each page for
   its feedback. A page answers only inside such a frame (written into the session file itself, about:srcdoc), so a
   site that frames a page from somewhere else can't read what someone wrote on it. */
const inSession = () => { try { return location.href === 'about:srcdoc' && window.parent !== window; } catch { return false; } };
// Which page of the session this is, { n, of }; the session writes it into the page. It then has the one Send.
const sessionAt = () => (inSession() && window.BA_PAGE?.n ? window.BA_PAGE : null);
const lastPage = () => sessionAt().n >= sessionAt().of;
const tellSession = (what, more = {}) => window.parent.postMessage({ type: 'ba-session:' + what, ...more }, '*');
let saidTimer = 0;
function sessionSaid() { // the list of pages shows what was said on each
  if (!sessionAt()) return;
  clearTimeout(saidTimer);
  saidTimer = setTimeout(() => { try { tellSession('said', { any: saidAnything(), said: recap(feedback('draft')).join(', '), name: reviewerName() }); } catch {} }, 300);
}
function sessionAnswer() {
  if (!inSession()) return;
  if (sessionAt()) {
    els.root.classList.add('rk-inses');
    sessionSaid();
    let was = false;
    addEventListener('message', (e) => {
      if (e.source !== window.parent) return;
      const t = e.data?.type;
      if (t === 'ba-session:away' && S.playing) { was = true; setPlaying(false); } // no sound from a page out of sight
      if (t === 'ba-session:here') { reviewer = null; themeApply(); if (was) { was = false; setPlaying(true); } renderTop(); renderPanel(); }
      if (t === 'ba-session:name') { setReviewer(e.data.name); changed(); renderPanel(); if (watermarkOn()) refreshWatermark(); }
    });
    addEventListener('keydown', (e) => {
      if (!e.altKey || !/^Arrow(Left|Right)$/.test(e.key) || e.target.closest?.('input, textarea, [contenteditable]')) return;
      e.preventDefault(); tellSession('go', { by: e.key === 'ArrowRight' ? 1 : -1 });
    });
  }
  addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'ba-session:feedback') return;
    let doc = null, more = {};
    try { doc = JSON.parse(JSON.stringify(feedback('draft'))); delete doc.state; more = { any: saidAnything(), said: recap(doc).join(', '), plain: plainText(doc) }; } catch {}
    window.parent.postMessage({ type: 'ba-session:feedback-is', id: e.data.id, doc, ...more }, '*');
  });
}

/* ---------- live review together ----------
   Frame.io, SyncSketch and Ziflow let a team look at the same thing at the same time. Here the reviewers' browsers
   talk to each other directly (WebRTC data channels): no BetterArtifacts server and no account. To connect, they
   swap two codes by hand, in any chat or email: an invite from the one who starts, an answer back. The page works
   the same without it; live only adds seeing each other's marks, notes and pointer as they happen, and following
   one presenter's option, view and playhead. Each reviewer still sends their own feedback.
   Finding each other: on one network the codes are enough. Across two networks each browser asks a public STUN
   server for its public address (Google's, unless the page names its own in "live": { "ice": [...] }); that server
   sees the two IP addresses, never the review. Strict company networks may also need a TURN relay, which only the
   page's own "ice" list can add. Each browser sees the other's IP address, as in any peer-to-peer call. */
const LIVE_STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
const LIVE_COLORS = ['#ff7a45', '#36cfc9', '#b37feb', '#ffc53d', '#73d13d', '#ff85c0'];
const LV = { peers: [], pending: {}, host: false, hostName: '', names: [], presenter: null, follow: true, step: 'idle', code: '', err: '', busy: '', ptrs: Object.create(null), ptrAt: 0, ptrOn: false, last: '', sentAt: 0, fbTimer: 0, tick: 0, panelLater: false, docs: Object.create(null), ptKey: '' };
const liveOk = () => cfg.live !== false && !cfg.blind && typeof RTCPeerConnection === 'function';
const liveOwnIce = () => Array.isArray(cfg.live?.ice) && cfg.live.ice.length ? cfg.live.ice : null;
const liveStun = () => tryLS(() => localStorage.getItem('rk:live:stun')) !== '0';
const liveIce = () => liveOwnIce() || (liveStun() ? LIVE_STUN : []);
const liveOn = () => LV.peers.some((p) => p.name);
const liveColor = (n) => LIVE_COLORS[[...String(n)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % LIVE_COLORS.length];
const liveMe = () => reviewerName() || 'Guest';
function liveWho() { // everyone in the live review but you
  const n = LV.host ? LV.peers.map((p) => p.name) : [LV.hostName, ...LV.names];
  return [...new Set(n.filter((x) => x && x !== liveMe()))];
}

// The codes: the connection details (SDP) of one browser, squeezed and written in letters that survive any chat.
async function liveEncode(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o));
  let k = 'p', bytes = raw;
  if (typeof CompressionStream === 'function' && typeof Response === 'function') {
    try { bytes = new Uint8Array(await new Response(new Response(raw).body.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); k = 'z'; } catch { bytes = raw; k = 'p'; }
  }
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return 'BALIVE1' + k + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function liveDecode(code) {
  const m = String(code || '').replace(/\s+/g, '').match(/^BALIVE1([zp])([\w-]{1,200000})$/);
  if (!m) throw new Error('That isn’t a live review code. A code starts with BALIVE1.');
  let bytes = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (m[1] === 'z') {
    if (typeof DecompressionStream !== 'function' || typeof Response !== 'function') throw new Error('This browser can’t read that code. Try a current Chrome, Edge, Firefox or Safari.');
    bytes = new Uint8Array(await new Response(new Response(bytes).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (!o || typeof o !== 'object' || typeof o.sdp !== 'string') throw new Error('That code is damaged. Ask for it again.');
  return o;
}
// No trickling: a code holds every way to reach this browser, so wait for the browser to list them (a few seconds at most).
const liveGathered = (pc) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') return ok();
  const t = setTimeout(ok, 5000);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
});
const livePc = () => new RTCPeerConnection({ iceServers: liveIce() });

async function liveInvite() {
  const pc = livePc(), ch = pc.createDataChannel('betterartifacts-live', { ordered: true }), id = Math.random().toString(36).slice(2, 8);
  LV.pending[id] = pc;
  LV.host = true;
  liveWire(pc, ch);
  await pc.setLocalDescription(await pc.createOffer());
  await liveGathered(pc);
  return liveEncode({ k: 'offer', id, sdp: pc.localDescription.sdp, review: cfg.review, round: +cfg.round, name: liveMe() });
}
async function liveAccept(code) {
  const o = await liveDecode(code);
  if (o.k !== 'answer') throw new Error(o.k === 'offer' ? 'That’s an invite code. Paste the answer code they sent back.' : 'That isn’t an answer code.');
  const pc = own(LV.pending, o.id) && LV.pending[o.id];
  if (!pc) throw new Error('That answer is for another invite. Make a new invite and send it again.');
  await pc.setRemoteDescription({ type: 'answer', sdp: o.sdp });
  delete LV.pending[o.id];
  setTimeout(() => { // no route between the two browsers: say what usually fixes it
    if (pc.connectionState === 'connected' || LV.peers.some((x) => x.pc === pc && x.name)) return;
    LV.err = `Couldn’t connect.${liveOwnIce() || liveStun() ? '' : ' On two different networks, tick “Connect across networks” and make a new invite.'} Some company networks block direct connections; there, the page needs a TURN relay in "live": { "ice": [...] }.`;
    LV.busy = ''; liveRender();
  }, 20000);
}
async function liveJoin(code) {
  const o = await liveDecode(code);
  if (o.k !== 'offer') throw new Error(o.k === 'answer' ? 'That’s an answer code. Paste the invite they sent you.' : 'That isn’t an invite code.');
  if (o.review !== cfg.review) throw new Error(`That invite is for another review (${cleanText(o.review, 40)}).`);
  if (cleanNum(o.round) !== +cfg.round) throw new Error(`That invite is for round ${cleanNum(o.round) ?? '?'}; this page is round ${cfg.round}.`);
  const theirs = cleanText(o.name).trim().slice(0, 40);
  if (sameName(theirs, liveMe())) { LV.clash = true; throw new Error(liveSameName(theirs)); }
  const pc = livePc();
  pc.addEventListener('datachannel', (e) => liveWire(pc, e.channel));
  await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await liveGathered(pc);
  LV.host = false;
  LV.hostName = cutAt(cleanText(o.name).trim(), 40);
  LV.pc = pc;
  return liveEncode({ k: 'answer', id: o.id, sdp: pc.localDescription.sdp, name: liveMe() });
}

// Everyone's notes, replies and picks are kept by name, so two people with one name would read as one: in two windows of
// one browser, both start with the name that browser keeps.
const liveSameName = (n) => `${n} is already in this live review. Put another name in this window (say, ${n} 2) so your notes stay apart, then try again.`;
function liveWire(pc, ch) {
  const peer = { pc, ch, name: '' };
  ch.addEventListener('open', () => {
    LV.peers.push(peer);
    liveSend(peer, { t: 'hi', name: liveMe(), review: cfg.review, round: +cfg.round, kit: VERSION, presenter: LV.presenter });
    liveSend(peer, { t: 'fb', doc: liveDoc() });
  });
  ch.addEventListener('message', (e) => liveGot(peer, e.data));
  ch.addEventListener('close', () => liveGone(peer));
  pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') liveGone(peer); });
}
// A browser drops a message over 256 KB (a page full of drawing), so a long one goes in pieces.
function liveSend(peer, m) {
  try {
    if (peer.ch.readyState !== 'open') return;
    const s = JSON.stringify(m), n = Math.ceil(s.length / 6e4);
    if (n < 2) return peer.ch.send(s);
    const id = newId();
    for (let i = 0; i < n; i++) peer.ch.send(JSON.stringify({ t: 'part', id, i, n, s: s.slice(i * 6e4, (i + 1) * 6e4) }));
  } catch {}
}
const liveCast = (m, except) => LV.peers.forEach((p) => p !== except && p.name && liveSend(p, m));

function liveGot(peer, data) {
  if (typeof data !== 'string' || data.length > 2e6) return;
  let m;
  try { m = JSON.parse(data); } catch { return; }
  if (!isObj(m)) return;
  try { liveMessage(peer, m); } catch (e) { console.warn('review kit: left out a live message that made no sense', e); }
}
function liveMessage(peer, m) {
  if (m.t === 'part') { // they come in order
    if (m.i === 0) peer.parts = { id: m.id, s: '', i: 0 };
    const P = peer.parts;
    if (!P || P.id !== m.id || P.i !== m.i || P.s.length > 2e6) return;
    P.s += String(m.s); P.i++;
    if (P.i === m.n) { peer.parts = null; liveGot(peer, P.s); }
    return;
  }
  if (m.t === 'hi') {
    if (LV.host && peer.name) return; // a guest keeps the name they came with, so nobody can speak as someone else
    if (m.review !== cfg.review || +m.round !== +cfg.round) { toast('That live review is for another page.'); try { peer.ch.close(); } catch {} return; }
    const was = peer.name, nm = cutAt(cleanText(m.name).trim(), 40) || 'Guest';
    if (LV.host && (sameName(nm, liveMe()) || LV.peers.some((p) => p !== peer && sameName(p.name, nm)))) {
      liveSend(peer, { t: 'taken', name: nm });
      setTimeout(() => { try { peer.ch.close(); } catch {} }, 300);
      LV.err = `${nm} tried to join, but someone here has that name. They need another name.`; LV.busy = ''; liveRender();
      return;
    }
    peer.name = nm;
    if (!LV.host) { LV.hostName = peer.name; LV.presenter = cleanText(m.presenter, 40) || null; }
    if (LV.host) liveCast({ t: 'peers', names: [liveMe(), ...LV.peers.map((p) => p.name)].filter(Boolean) });
    if (!was) toast(`${peer.name} joined the live review`);
    LV.step = 'on'; LV.code = ''; LV.err = '';
    liveRender();
    return;
  }
  if (m.t === 'taken' && !LV.host) { LV.taken = true; LV.clash = true; LV.err = liveSameName(cleanText(m.name, 40) || liveMe()); LV.step = 'join'; LV.code = ''; liveRender(); return; }
  if (!peer.name) return;
  // The host passes each message on to everyone else, saying who it is from; a guest can only speak for itself.
  const from = LV.host || !m.from ? peer.name : cutAt(cleanText(m.from).trim(), 40);
  if (!from) return;
  if (LV.host && ['fb', 'view', 'ptr', 'present'].includes(m.t)) liveCast({ ...m, from }, peer);
  if (m.t === 'fb' && m.doc && typeof m.doc === 'object') liveFb(from, m.doc);
  else if (m.t === 'view') { if (LV.presenter === from && LV.follow) liveFollow(m); }
  else if (m.t === 'ptr') livePtr(from, m);
  else if (m.t === 'present') {
    if (m.on) LV.presenter = from; else if (LV.presenter === from) LV.presenter = null;
    toast(m.on ? `${from} is presenting${LV.follow ? ': you follow their option, view, playhead and values' : ''}` : `${from} stopped presenting`);
    liveRender(); liveGuests(); liveShowPresenter();
  } else if (m.t === 'peers' && !LV.host && Array.isArray(m.names)) { LV.names = m.names.map((n) => cleanText(n, 40)).filter(Boolean).slice(0, 30); liveRender(); }
  else if (m.t === 'bye' && !LV.host && from !== LV.hostName) liveLeft(from); // the host leaving ends it all, below
}
function liveFb(name, doc) {
  doc = { ...doc, reviewer: name };
  if (cleanNum(doc.round) !== +cfg.round) return;
  LV.docs[name] = doc;
  addReviewer(doc, name);
  const r = others.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (r) r.live = true;
  const g = liveGuests();
  if (!liveShowPresenter() && !g) redrawAll();
  livePanel();
}
/* While you follow a presenter, the picture shows the presenter's values and moved parts on the option they show, so
   their tweaks are what you see; your own values stay yours, in your panel and in what you send. */
/* A version of the presenter's own ("My version", a mix, Claude's variant): you don't have it, so while you follow it is
   lent to your page as a tab named for them. It is never in your feedback, your saved page or your link, you can't draw
   on it or pick it, and it goes when they move on, stop presenting or you stop following. */
const guestId = (name, id) => `live-${slug(name)}-${String(id).slice(0, 40)}`;
// An option id as someone else's page has it, on this page: a shared option, a version of theirs, or yours that they have as a guest.
const theirOpt = (name, id) => S.opts.find((o) => o.mine && guestId(liveMe(), o.id) === id)?.id || (opt(id) && !opt(id).mine && !opt(id).guest ? id : guestId(name, id));
function liveGuests() {
  const name = LV.follow && LV.presenter && LV.presenter !== liveMe() && liveOn() ? LV.presenter : null;
  const st = name ? LV.docs[name]?.state : null;
  const so = listOf(st?.opts).find((x) => isObj(x) && x.mine && typeof x.id === 'string' && x.id === (LV.wantCur || st.cur)) || null;
  const want = so ? guestId(name, so.id) : null;
  let changed = false;
  for (const o of S.opts.filter((x) => x.guest && x.id !== want)) { S.opts.splice(S.opts.indexOf(o), 1); changed = true; if (S.cur === o.id) S.cur = (opt(o.from) || S.opts[0]).id; if (S.cmp === o.id) S.cmp = S.opts.find((x) => x.id !== S.cur)?.id; }
  if (so) {
    const g = { ...cleanMine({ ...so, base: so.base || so.tokens }), id: want, label: cutAt(`${name}: ${cleanText(so.label) || 'their version'}`, 60), mine: false, guest: name };
    const i = S.opts.findIndex((x) => x.id === want);
    if (i < 0) { S.opts.push(g); changed = true; } else if (JSON.stringify(S.opts[i].tokens) !== JSON.stringify(g.tokens) || JSON.stringify(S.opts[i].layout) !== JSON.stringify(g.layout) || S.opts[i].label !== g.label) { S.opts[i] = g; changed = true; }
    if (LV.wantCur === so.id) { LV.wantCur = ''; if (S.cur !== want) { S.cur = want; changed = true; } }
  }
  if (changed) { LV.ptKey = ''; renderTop(); renderStages(); renderPanel(); }
  return changed;
}
function presenterTokens(id) {
  if (!liveOn() || !LV.follow || !LV.presenter || LV.presenter === liveMe() || opt(id)?.mine) return null; // a version of yours is not theirs of the same id
  const st = LV.docs[LV.presenter]?.state, so = listOf(st?.opts).find((x) => isObj(x) && x.id === id);
  if (!so || !isObj(so.tokens)) return null;
  return { tokens: cleanTokens(so.tokens), layout: cleanLayoutIn(so.layout) };
}
function liveShowPresenter() { // a new look from the presenter redraws the pictures; returns whether it did
  const pt = S.opts.map((o) => [o.id, presenterTokens(o.id)]), key = JSON.stringify(pt);
  if (key === LV.ptKey) return false;
  LV.ptKey = key;
  renderStages();
  return true;
}
const presenterShown = (id) => { const p = presenterTokens(id), o = opt(id); return !!p && !!o && (tokDefs().some(([k]) => k in p.tokens && !same(p.tokens[k], o.tokens[k])) || JSON.stringify(p.layout) !== JSON.stringify(o.layout || {})); };
// Their notes land in the panel as they type, but never while you are typing in it.
function livePanel() {
  const a = document.activeElement;
  if (a && els.pbody.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { LV.panelLater = true; return; }
  LV.panelLater = false;
  renderPanel();
}
function liveLeft(name) {
  const r = others.find((x) => x.name === name);
  if (r) r.live = false;
  LV.ptrs[name]?.remove(); delete LV.ptrs[name];
  if (LV.presenter === name) LV.presenter = null;
  LV.names = LV.names.filter((n) => n !== name);
  delete LV.docs[name];
  toast(`${name} left the live review`);
  liveRender(); livePanel(); liveGuests(); liveShowPresenter();
}
function liveGone(peer) {
  const i = LV.peers.indexOf(peer);
  if (i < 0) return;
  LV.peers.splice(i, 1);
  try { peer.pc.close(); } catch {}
  if (!peer.name) return;
  if (LV.host) { liveCast({ t: 'bye', from: peer.name }); liveCast({ t: 'peers', names: [liveMe(), ...LV.peers.map((p) => p.name)].filter(Boolean) }); liveLeft(peer.name); }
  else { // the host was the hub, so everyone else went with it
    if (LV.taken) { LV.taken = false; return; }
    for (const n of [peer.name, ...LV.names]) { const r = others.find((x) => x.name === n); if (r) r.live = false; LV.ptrs[n]?.remove(); delete LV.ptrs[n]; }
    LV.names = []; LV.presenter = null; LV.step = 'idle';
    LV.docs = Object.create(null);
    toast(`The live review ended: ${peer.name} left. Your feedback is all still here.`, 5000);
    liveRender(); livePanel(); liveGuests(); liveShowPresenter();
  }
}
function liveLeave() {
  liveCast({ t: 'bye' });
  for (const p of [...LV.peers]) { try { p.pc.close(); } catch {} }
  for (const pc of Object.values(LV.pending)) try { pc.close(); } catch {}
  try { LV.pc?.close(); } catch {}
  for (const r of others) r.live = false;
  for (const el of Object.values(LV.ptrs)) el.remove();
  Object.assign(LV, { peers: [], pending: {}, host: false, hostName: '', names: [], presenter: null, step: 'idle', code: '', err: '', busy: '', ptrs: Object.create(null), pc: null, docs: Object.create(null) });
  liveRender(); livePanel(); liveGuests(); liveShowPresenter();
}

// Your feedback as it stands, for the others: what Send would say, without recordings and pictures (too big to stream).
function liveDoc() {
  let s = JSON.stringify({ ...feedback('draft'), reviewer: liveMe() }, (k, v) => (typeof v === 'string' && v.length > 2000 && v.startsWith('data:') ? undefined : v));
  if (s.length > 1.5e6) { const d = JSON.parse(s); delete d.state; s = JSON.stringify(d); }
  return JSON.parse(s);
}
function liveSoon() {
  if (!liveOn()) return;
  clearTimeout(LV.fbTimer);
  LV.fbTimer = setTimeout(() => liveCast({ t: 'fb', doc: liveDoc() }), 600);
}
// The presenter's option, view and playhead, four times a second when they change (and each second while playing).
const liveModel = () => { // the angle the presenter turned a model to, while it stands still
  const M = (!S.playing || modelHeld()) && modelEls($(`.rk-frame[data-opt="${cssEsc(S.cur)}"]`, els.stages) || els.stages)[0], v = M && M.view();
  return v ? { m3: [r2(deg(v.yaw)), r2(v.pitch), r2(v.zoom)] } : {};
};
const liveViewNow = () => ({ ...(S.rtOff ? { asBuilt: true } : {}), cur: S.cur, view: S.view, ...(cfg.set || S.screens.length > 1 ? { screen: S.screen } : {}), ...(cfg.widths ? { width: S.width } : {}), playing: !!S.playing, time: hasClock() ? Math.round(loopTime() * 1000) / 1000 : null, ...liveModel() });
function liveTick() {
  if (!liveOn() || LV.presenter !== liveMe()) return;
  const v = liveViewNow(), k = JSON.stringify({ ...v, time: v.playing ? null : v.time }), now = Date.now();
  if (k !== LV.last || (v.playing && now - LV.sentAt > 1000)) { LV.last = k; LV.sentAt = now; liveCast({ t: 'view', ...v }); }
}
// The timing the presenter plays the option with, while you follow: undefined when you follow nobody, null for none.
function liveTiming() {
  if (typeof LV === 'undefined' || !LV.follow || !LV.presenter || !liveOn() || LV.presenter === liveMe()) return undefined;
  const e = LV.presOff ? null : LV.docs[LV.presenter]?.state?.retime?.[LV.presCur];
  if (!Array.isArray(e) || !e.length) return null;
  const k = JSON.stringify(e);
  if (LV.rtKey !== k) { LV.rtKey = k; LV.rtEdits = cleanEdits(e); }
  return LV.rtEdits.length ? LV.rtEdits : null;
}
function liveFollow(m) {
  if (typeof m.cur === 'string') LV.presCur = m.cur;
  LV.presOff = !!m.asBuilt;
  if (typeof m.cur === 'string') {
    const id = theirOpt(LV.presenter, m.cur);
    LV.wantCur = opt(id) ? '' : m.cur; // their version comes with their next feedback
    if (opt(id) && id !== S.cur) selectOpt(id);
  }
  if (['single', 'side', 'wipe', 'overlay', 'grid', ...(cfg.widths ? ['widths'] : [])].includes(m.view) && m.view !== S.view) { S.view = m.view; renderTop(); renderStages(); }
  if (!cfg.set && S.screens.includes(m.screen) && m.screen !== S.screen) goScreen(m.screen);
  if (cfg.widths && m.width >= 200 && m.width !== S.width) setWidth(m.width);
  if (cfg.set && S.screens.includes(m.screen) && (m.screen !== S.screen || m.view === 'grid')) { S.screen = m.screen; renderScreens(); renderStages(); renderPanel(); }
  if (hasClock() && Number.isFinite(m.time)) {
    if (!!S.playing !== !!m.playing) { setPlaying(!!m.playing); renderTop(); }
    if (Math.abs(loopTime() - m.time) > (m.playing ? 0.3 : 0.02)) seek(m.time);
  }
  if (Array.isArray(m.m3) && m.m3.length === 3 && m.m3.every(Number.isFinite)) modelEls($(`.rk-frame[data-opt="${cssEsc(S.cur)}"]`, els.stages) || els.stages)[0]?.turnTo({ yaw: m.m3[0], pitch: clamp(m.m3[1], -90, 90), zoom: clamp(m.m3[2], 0.05, 10) });
}
function livePresent(on) {
  LV.presenter = on ? liveMe() : null;
  LV.last = '';
  liveCast({ t: 'present', on: !!on });
  liveRender();
}

// Pointers: where each of you points on the picture, with a name, twenty times a second at most.
function livePtrSend(e) {
  if (!liveOn()) return;
  const now = Date.now();
  if (e.type === 'pointermove' && now - LV.ptrAt < 50) return;
  LV.ptrAt = now;
  const f = e.type === 'pointermove' && e.target.closest?.('.rk-frame'), st = f && $('.rk-stage:not(.rk-under)', f);
  if (!st) { if (LV.ptrOn) { LV.ptrOn = false; liveCast({ t: 'ptr', x: null }); } return; }
  const p = toStage(st, e), k = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  LV.ptrOn = true;
  liveCast({ t: 'ptr', opt: f.dataset.opt, ...(S.screens.length > 1 ? { screen: S.screen } : {}), x: k(p.x / W), y: k(p.y / H) });
}
function livePtr(name, m) {
  let el = LV.ptrs[name];
  const at = m.x != null && (typeof m.screen !== 'string' || m.screen === S.screen) ? theirOpt(name, m.opt) : null; // they may be on another screen or picture
  const f = at && $$('.rk-frame', els.stages).find((x) => x.dataset.opt === at), st = f && $('.rk-stage:not(.rk-under)', f);
  if (!st || !Number.isFinite(+m.x) || !Number.isFinite(+m.y)) { el?.remove(); delete LV.ptrs[name]; return; }
  if (!el || el.parentElement !== st) {
    el?.remove();
    el = LV.ptrs[name] = document.createElement('div');
    el.className = 'rk-lptr';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<i></i><span>${esc(name)}</span>`;
    el.style.setProperty('--c', liveColor(name));
    st.append(el);
  }
  el.style.left = +m.x * W + 'px';
  el.style.top = +m.y * H + 'px';
  el.style.transform = `scale(${1 / (+st.dataset.scale || 1)})`;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.remove(); if (LV.ptrs[name] === el) delete LV.ptrs[name]; }, 8000);
}

function liveBox() {
  const nameRow = `<label class="rk-row"><span>Your name</span><input data-livename maxlength="40" value="${esc(reviewerName())}" placeholder="So they know it is you"></label>`;
  const how = liveOwnIce()
    ? `<p class="rk-hint rk-lhow">To find each other this page uses its own servers: ${esc(liveOwnIce().map((s) => [].concat(s.urls || []).join(' ')).join(', '))}.</p>`
    : `<label class="rk-lcheck rk-lhow"><input type="checkbox" data-livestun ${liveStun() ? 'checked' : ''}><span><b>Connect across networks</b> Your browser asks Google’s public STUN server for its address. That server sees your IP address, never the review. Untick if you are on the same network.</span></label>`;
  const err = LV.err ? `<p class="rk-lerr" role="alert">${esc(LV.err)}</p>` : '';
  const busy = LV.busy ? `<p class="rk-hint">${esc(LV.busy)}</p>` : '';
  const wait = LV.busy ? 'disabled' : '';
  const step = (n, words, body) => `<section class="rk-lstep"><i>${n}</i><div><p>${words}</p>${body}</div></section>`;
  const codeBox = (label) => `<textarea readonly rows="2" data-livecode aria-label="${label}">${esc(LV.code)}</textarea><button class="rk-btn rk-tinted" data-live="copy">${ico('copy')}<span>Copy the code</span></button>`;
  const codeIn = (label) => `<textarea rows="2" data-livein aria-label="${label}" placeholder="Starts with BALIVE1"></textarea>`;
  let h = `<header><b>Review together live</b><button class="rk-x" data-live="close" aria-label="Close" title="Close">×</button></header>`;
  if (LV.step === 'idle') {
    h += `<p>See each other’s marks, notes and pointer as you go, and follow one presenter. You connect by swapping two codes in any chat.</p>${nameRow}${err}${busy}`
      + `<div class="rk-lacts"><button class="rk-btn rk-primary" data-live="invite" ${wait}>Invite someone</button><button class="rk-btn" data-live="join" ${wait}>Join with a code</button></div>`
      + `<p class="rk-hint">Your browsers talk directly, with no BetterArtifacts server. Each of you still sends your own feedback.</p>${how}`;
  } else if (LV.step === 'invite') {
    h += step(1, 'Send this code to one person, in any chat.', codeBox('Your invite'))
      + step(2, 'They paste it in this same page and send you a code back. Paste it here.', codeIn('Their answer'))
      + `${err}${busy}<div class="rk-lacts"><button class="rk-btn rk-primary" data-live="accept" ${wait}>Connect</button><button class="rk-btn" data-live="back">${liveOn() ? 'Back' : 'Cancel'}</button></div>`;
  } else if (LV.step === 'join') {
    h += `${nameRow}<p>Paste the code you were sent.</p>${codeIn('The invite')}${err}${busy}`
      + `<div class="rk-lacts"><button class="rk-btn rk-primary" data-live="answer" ${wait}>Make my answer</button><button class="rk-btn" data-live="back">Cancel</button></div>${how}`;
  } else if (LV.step === 'answer') {
    h += `<p>Send this code back to ${esc(LV.hostName || 'them')}. You’re connected as soon as they paste it.</p>${codeBox('Your answer')}${err}<div class="rk-lacts"><button class="rk-btn" data-live="leave">Cancel</button></div>`;
  } else {
    const who = liveWho(), pres = LV.presenter, me = liveMe();
    h += `<ul class="rk-lwho">${[me, ...who].map((n, i) => `<li style="--c:${i ? liveColor(n) : 'var(--rk-acc)'}"><i>${esc(initial(n))}</i><b>${esc(n)}${i ? '' : ' (you)'}</b>${pres === n ? '<small>presenting</small>' : ''}</li>`).join('')}</ul>`
      + (pres === me ? `<p class="rk-hint">Everyone who follows sees your option, view, playhead and values.</p><div class="rk-lacts"><button class="rk-btn rk-tinted" data-live="unpresent">Stop presenting</button></div>`
        : `${pres ? `<label class="rk-lcheck"><input type="checkbox" data-livefollow ${LV.follow ? 'checked' : ''}><span><b>Follow ${esc(pres)}</b> See the option, view and values they show. Untick to look around on your own.</span></label>` : ''}<div class="rk-lacts"><button class="rk-btn" data-live="present" title="Everyone who follows sees your option, view, playhead and values">${pres ? 'Present instead' : 'Present: others follow you'}</button></div>`)
      + `${err}${busy}<div class="rk-lacts rk-lfoot">${LV.host ? `<button class="rk-btn" data-live="invite" ${wait}>Invite someone else</button>` : `<span class="rk-hint">${esc(LV.hostName)} can invite more people.</span>`}<button class="rk-btn" data-live="leave">Leave</button></div>`;
  }
  return h;
}
function liveRender() {
  const n = liveWho().length;
  for (const b of $$('[data-act="live"], .rk-livepill', els.root)) {
    b.hidden = !liveOk() || (b.classList.contains('rk-livepill') && !liveOn());
    b.setAttribute('aria-pressed', liveOn());
    b.title = liveOn() ? `Live with ${liveWho().join(', ')}${LV.presenter ? `; ${LV.presenter === liveMe() ? 'you are' : LV.presenter + ' is'} presenting` : ''}` : 'Review together live: see each other’s marks and pointer, follow one presenter';
  }
  for (const c of $$('.rk-lcount', els.root)) c.textContent = liveOn() && n ? String(n + 1) : '';
  if (els.root) tabsRoom();
  if (els.live && !els.live.hidden) {
    const keep = $('[data-livein]', els.live)?.value || '';
    keepPlace(els.live, () => { els.live.innerHTML = liveBox(); });
    const inp = $('[data-livein]', els.live); if (inp) inp.value = keep;
  }
}
function liveToggle(open = els.live.hidden) {
  const had = els.live.contains(document.activeElement);
  els.live.hidden = !open;
  if (!open) return leave(els.live, had);
  enter(els.live);
  if (open) { liveRender(); ($('[data-livein], [data-live="invite"], [data-live="present"]', els.live))?.focus(); }
}
async function liveDo(act) {
  const needName = () => { if (reviewerName()) return false; LV.err = 'Put your name first, so the others know who is who.'; liveRender(); $('[data-livename]', els.live)?.focus(); return true; };
  const run = async (busy, f) => {
    LV.err = ''; LV.busy = busy; liveRender();
    try { await f(); } catch (e) { LV.err = e?.message || String(e); }
    LV.busy = ''; liveRender();
  };
  if (act === 'close') return liveToggle(false);
  if (act === 'copy') {
    const t = $('[data-livecode]', els.live);
    try { await navigator.clipboard.writeText(LV.code); toast('Code copied: paste it in your chat'); } catch { t?.select(); toast('Select the code and copy it'); }
    return;
  }
  if (act === 'join') { if (needName()) return; LV.step = 'join'; LV.err = ''; return liveRender(); }
  if (act === 'back') { LV.step = liveOn() ? 'on' : 'idle'; LV.err = ''; if (!liveOn()) { for (const pc of Object.values(LV.pending)) try { pc.close(); } catch {} LV.pending = {}; } return liveRender(); }
  if (act === 'invite') { if (needName()) return; return run('Making your invite (a few seconds)…', async () => { LV.code = await liveInvite(); LV.step = 'invite'; }); }
  if (act === 'accept') { const v = $('[data-livein]', els.live)?.value; return run('Connecting…', async () => { await liveAccept(v); LV.busy = 'Connecting…'; }); }
  if (act === 'answer') { if (needName()) return; const v = $('[data-livein]', els.live)?.value; return run('Making your answer (a few seconds)…', async () => { LV.code = await liveJoin(v); LV.step = 'answer'; }); }
  if (act === 'present') return livePresent(true);
  if (act === 'unpresent') return livePresent(false);
  if (act === 'leave') return liveLeave();
}
function liveBind() {
  els.live.addEventListener('click', (e) => { const b = e.target.closest('[data-live]'); if (b && !b.disabled) liveDo(b.dataset.live); });
  els.live.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-livestun]')) tryLS(() => localStorage.setItem('rk:live:stun', t.checked ? '1' : '0'));
    if (t.matches('[data-livefollow]')) { LV.follow = t.checked; if (!LV.follow) toast('You look around on your own, with your own values; tick it again to follow'); liveGuests(); liveShowPresenter(); }
    if (t.matches('[data-livename]')) { setReviewer(t.value, LV.clash); changed(); if (watermarkOn()) refreshWatermark(); LV.err = ''; renderPanel(); }
  });
  els.live.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); liveToggle(false); } });
  els.pbody.addEventListener('focusout', () => setTimeout(() => { if (LV.panelLater) livePanel(); }, 0));
  els.stages.addEventListener('pointermove', livePtrSend);
  els.stages.addEventListener('pointerleave', livePtrSend);
  LV.tick = setInterval(liveTick, 250);
  addEventListener('pagehide', () => { if (liveOn()) liveCast({ t: 'bye' }); });
  liveRender();
}

/* ---------- the reviewer's setup ----------
   A jump judged at 30 fps on a laptop and on a 144 Hz screen is a different jump (Jam, Marker.io, BetaHub and BugSplat
   send the setup with a report). The feedback says the browser and system, the screen size and pixel ratio, the
   display's refresh rate and the frame rate the page actually ran at (both measured here), the color range, and which
   inputs were used: only what the browser tells any page, shown above Send, with a box to leave it out. */
const setupSeen = { input: new Set(), pads: new Set(), fps: [], hz: 0 };
function setupWatch() {
  addEventListener('keydown', () => setupSeen.input.add('keyboard'), true);
  addEventListener('pointerdown', (e) => setupSeen.input.add(e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse'), true);
  addEventListener('gamepadconnected', (e) => { if (e.gamepad?.id) setupSeen.pads.add(padName(e.gamepad.id)); });
  if (typeof requestAnimationFrame !== 'function') return;
  // the display's refresh: the median gap between the first 40 frames; frames per second for the first seconds, and then
  // while the page plays (pump calls step): counting frames on a page that stands still would keep it awake
  const gaps = [];
  let last = 0, sec = 0, n = 0;
  const step = (t) => {
    if (last && gaps.length < 40 && t - last > 1) gaps.push(t - last);
    if (gaps.length === 40 && !setupSeen.hz) { const g = [...gaps].sort((a, b) => a - b)[20]; setupSeen.hz = snapHz(1000 / g); }
    if (!sec || t - last > 500) { sec = t; n = 0; } // it was standing still: count from here
    if (document.visibilityState !== 'hidden') n++;
    if (t - sec >= 1000) { if (document.visibilityState !== 'hidden' && t - sec < 1500) { setupSeen.fps.push(Math.round((n * 1000) / (t - sec))); if (setupSeen.fps.length > 60) setupSeen.fps.shift(); } sec = t; n = 0; }
    last = t;
  };
  const first = (t) => { step(t); if (!setupSeen.hz || setupSeen.fps.length < 3) requestAnimationFrame(first); else setupSeen.step = step; };
  requestAnimationFrame(first);
}
const snapHz = (hz) => [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 170, 175, 180, 200, 240, 280, 300, 360].find((r) => Math.abs(hz - r) / r < 0.04) || Math.round(hz);
const padName = (id) => String(id).replace(/\s*\(.*$/, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Gamepad';
function browserOf() {
  const ua = navigator.userAgent || '', m = (re) => re.exec(ua);
  let b = m(/Edg\/(\d+)/) ? ['Edge', m(/Edg\/(\d+)/)[1]] : m(/OPR\/(\d+)/) ? ['Opera', m(/OPR\/(\d+)/)[1]] : m(/Firefox\/(\d+)/) ? ['Firefox', m(/Firefox\/(\d+)/)[1]]
    : m(/Chrome\/(\d+)/) ? ['Chrome', m(/Chrome\/(\d+)/)[1]] : m(/Version\/(\d+)[\d.]* .*Safari/) ? ['Safari', m(/Version\/(\d+)/)[1]] : m(/jsdom\/(\d+)/) ? ['jsdom', m(/jsdom\/(\d+)/)[1]] : ['A browser', ''];
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'ChromeOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? (navigator.maxTouchPoints > 1 ? 'iPadOS' : 'macOS') : /Linux/.test(ua) ? 'Linux' : '';
  return { browser: b[1] ? `${b[0]} ${b[1]}` : b[0], os };
}
function setupInfo() {
  const { browser, os } = browserOf(), sc = window.screen || {}, mq = (q) => !!window.matchMedia?.(q).matches;
  for (const g of tryLS(() => navigator.getGamepads?.()) || []) if (g?.id) setupSeen.pads.add(padName(g.id));
  const fps = setupSeen.fps.length ? [...setupSeen.fps].sort((a, b) => a - b)[Math.floor(setupSeen.fps.length / 2)] : 0;
  const out = { browser, ...(os ? { os } : {}), screen: [sc.width || 0, sc.height || 0], pixelRatio: Math.round((window.devicePixelRatio || 1) * 100) / 100, window: [innerWidth, innerHeight] };
  if (setupSeen.hz) out.refreshHz = setupSeen.hz;
  if (fps) out.fps = fps;
  out.color = mq('(color-gamut: rec2020)') ? 'rec2020' : mq('(color-gamut: p3)') ? 'p3' : 'srgb';
  if (mq('(dynamic-range: high)')) out.hdr = true;
  const input = [...setupSeen.input, ...[...setupSeen.pads].map((p) => `gamepad: ${p}`)];
  if (input.length) out.input = input;
  return out;
}
function setupLine(x) {
  const parts = [`${x.browser}${x.os ? ` on ${x.os}` : ''}`];
  const scr = [x.screen?.[0] ? `screen ${x.screen[0]}×${x.screen[1]}` : '', x.window?.[0] ? `window ${x.window[0]}×${x.window[1]}` : ''].filter(Boolean).join(', ');
  if (scr || (x.pixelRatio && x.pixelRatio !== 1)) parts.push(`${scr || 'pixel ratio'}${x.pixelRatio && x.pixelRatio !== 1 ? ` at ${x.pixelRatio}×` : ''}`);
  if (x.refreshHz) parts.push(`${x.refreshHz} Hz display${x.fps && x.fps < x.refreshHz * 0.9 ? ` (the page ran at ${x.fps} fps)` : ''}`);
  else if (x.fps) parts.push(`page ran at ${x.fps} fps`);
  if (x.color && x.color !== 'srgb') parts.push(`${x.color === 'p3' ? 'P3' : 'Rec. 2020'} colors${x.hdr ? ', HDR' : ''}`);
  if (x.input?.length) parts.push(`input: ${x.input.join(', ')}`);
  return parts.join('; ');
}
function setupRow() {
  if (cfg.maker) return ''; // someone picking a drawing is not asked about their screen
  const on = S.sendSetup !== false;
  return `<label class="rk-row rk-setup" title="Your browser, screen, refresh rate and the inputs you used, so ${esc(toWhom())} knows how you saw and played it. Only what the browser tells any page."><span><input type="checkbox" data-sendsetup ${on ? 'checked' : ''}> Send my setup</span><small>${on ? esc(setupLine(setupInfo())) : 'Left out'}</small></label>`;
}

/* ---------- voice notes ----------
   The reviewer talks instead of typing (BugHerd, Filestage, Jam and Loom have it): up to a minute of sound on a mark,
   or on the whole round. The sound goes inside the feedback (a data: URL, small Opus at 24 kbit/s), so it travels
   with every way the feedback leaves: a file, the artifact's storage, a local server. The microphone is asked for
   only when they press record, and nothing is kept until they stop. An agent can't hear it, so the digest says how
   long it is and asks for a typed line too. "Record screen and voice" saves a video of a screen they choose, with
   their voice, as a file beside the feedback, like Save clip. */
const VOICE_MAX = 60;
let voiceRec = null, screenRec = null;
const canVoice = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const canScreen = () => !!(navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder) && !window.claude?.use && !coarse();
const audioMime = () => ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
const voiceSecs = (v) => `${Math.max(1, Math.round(v.seconds))} s`;
const voiceLine = (v) => `${voiceSecs(v)} spoken note, the sound is in the feedback file${v.audio ? '' : ' (missing)'}. If the typed words don't say enough, ask them what they said`;
const voiceOf = (target) => (target === '*' ? S.voice : S.marks.find((m) => m.id === target)?.voice);
function voiceButton(target) {
  if (!canVoice()) return '';
  const on = voiceRec?.target === target, v = voiceOf(target);
  return `<button class="rk-chip rk-voicebtn${on ? ' rk-live' : ''}" data-voice="${esc(target)}" title="${on ? 'Stop and keep it' : v ? 'Record it again (replaces this one)' : 'Record a voice note, up to a minute'}">${ico('wave')}<span>${on ? `Stop ${voiceClock()}` : v ? 'Again' : 'Voice'}</span></button>`;
}
const voiceClock = () => { const t = voiceRec ? Math.floor((performance.now() - voiceRec.t0) / 1000) : 0; return `0:${String(t).padStart(2, '0')}`; };
function voicePlayer(target) {
  const v = voiceOf(target);
  return v?.audio && !isRef(v.audio) ? `<span class="rk-voice"><audio controls preload="metadata" src="${esc(v.audio)}" aria-label="Your voice note, ${voiceSecs(v)}"></audio><small>${voiceSecs(v)}</small><button class="rk-x" data-voicedel="${esc(target)}" aria-label="Delete the voice note" title="Delete the voice note">×</button></span>` : '';
}
/* Under a note: its sound and picture. The rest (private, a label, other places, and what a team does with a note)
   waits behind More, and shows by itself as soon as the note uses it. */
const noteMore = (m) => S.moreOpen === m.id;
function markExtras(m) {
  const more = noteMore(m), rest = (html, on) => (html && !on && !more ? html.replace('<button ', '<button hidden ') : html);
  const parts = [voiceButton(m.id), voicePlayer(m.id), imageButton(m.id), imageThumbs(m.id),
    rest(tagChips(m), !!(m.priority || m.tags?.length || S.tagOpen === m.id)), rest(alsoButton(m), !!(alsoSent(m) || S.alsoOpen === m.id)),
    rest(`<button class="rk-chip rk-privbtn" data-private="${esc(m.id)}" aria-pressed="${!!m.private}" title="${m.private ? 'Share it again: it goes in what you send' : 'Keep this note to yourself: it stays on this page in this browser and is never sent'}">${ico('lock')}<span>${m.private ? 'Private' : 'Keep private'}</span></button>`, m.private),
    `<button class="rk-chip" data-notemore="${esc(m.id)}" aria-expanded="${more}" title="${more ? 'Show less' : 'Label it, keep it private, reply, assign and more'}">${more ? 'Less' : 'More'}</button>`].filter(Boolean);
  return `<p class="rk-mextra" data-imgtarget="${esc(m.id)}">${parts.join('')}</p>${S.tagOpen === m.id ? tagEditor(m) : ''}${S.alsoOpen === m.id ? alsoEditor(m) : ''}`;
}
/* ---------- labels and priority on notes ----------
   A team's own note labels (bug, polish, for audio...: review.json "labels", plus any the reviewer adds) and a
   priority per note, High, Medium or Low (PlaytestCloud, Frame.io, SyncSketch, Figma, BugHerd). Filters in
   Feedback show only one author's, one label's or one priority's notes, in the list and on the picture. */
const PRIORITY = { __proto__: null, high: ['High', '#e0352b'], medium: ['Medium', '#c27c00'], low: ['Low', '#6b7280'] };
const labelName = (x) => cutAt(cleanText(x && typeof x === 'object' ? x.name ?? x.label : x).trim(), 24);
function pageLabels() {
  const seen = new Map(), add = (n) => { n = labelName(n); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); };
  (Array.isArray(cfg.labels) ? cfg.labels : []).forEach(add);
  (S.labels || []).forEach(add);
  for (const m of S.marks) (m.tags || []).forEach(add);
  for (const r of others) for (const m of r.marks) (m.tags || []).forEach(add);
  return [...seen.values()].slice(0, 16);
}
function tagChips(m) {
  const pr = PRIORITY[m.priority];
  const pills = `${pr ? `<span class="rk-pill rk-pri" style="--c:${pr[1]}">${esc(pr[0])}</span>` : ''}${(m.tags || []).map((t) => `<span class="rk-pill">${esc(t)}</span>`).join('')}`;
  return `<button class="rk-chip rk-tagbtn" data-tagopen="${esc(m.id)}" aria-expanded="${S.tagOpen === m.id}" title="Give this note a label and a priority">${pills || `${ico('tag')}<span>Label</span>`}</button>`;
}
function tagEditor(m) {
  const labs = pageLabels(), has = (t) => (m.tags || []).some((x) => x.toLowerCase() === t.toLowerCase());
  return `<div class="rk-tagedit" data-tagedit="${esc(m.id)}"><span class="rk-tagrow"><small>Priority</small>${Object.entries(PRIORITY).map(([k, [w, c]]) => `<button class="rk-chip" style="--c:${c}" data-pri="${k}" data-mark="${esc(m.id)}" aria-pressed="${m.priority === k}">${esc(w)}</button>`).join('')}</span>
    <span class="rk-tagrow"><small>Labels</small>${labs.map((t) => `<button class="rk-chip" data-tag="${esc(t)}" data-mark="${esc(m.id)}" aria-pressed="${has(t)}">${esc(t)}</button>`).join('')}<input class="rk-newtag" data-newtag="${esc(m.id)}" maxlength="24" placeholder="New label" aria-label="New label" title="Type a label of your own and press Enter"></span></div>`;
}
function setTag(id, t) {
  const m = S.marks.find((x) => x.id === id); if (!m || !(t = labelName(t))) return;
  pushUndo();
  const on = (m.tags || []).some((x) => x.toLowerCase() === t.toLowerCase());
  m.tags = on ? m.tags.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...(m.tags || []), t];
  if (!m.tags.length) delete m.tags;
  if (!on && !pageLabels().some((x) => x.toLowerCase() === t.toLowerCase())) (S.labels ||= []).push(t);
  changed(); renderPanel();
}
function setPriority(id, k) {
  const m = S.marks.find((x) => x.id === id); if (!m) return;
  pushUndo();
  if (m.priority === k || !PRIORITY[k]) delete m.priority; else m.priority = k;
  changed(); renderPanel(); redrawAll();
}
// Filters: who wrote it (you or a colleague), a label, a priority. They change what shows, never what is sent.
const filtering = () => !!(S.mf && (S.mf.by || S.mf.tag || S.mf.pri || S.mf.res || S.mf.me || S.mf.unread || S.mf.pin));
function markShown(m, who = '') {
  const f = S.mf; if (!f) return true;
  if (f.by && f.by !== (who || '__you__')) return false;
  if (f.tag && !(m.tags || []).some((t) => t.toLowerCase() === f.tag.toLowerCase())) return false;
  if (f.pri && m.priority !== f.pri) return false;
  if (f.res && noteResolved(isMe(who) || who === '__you__' ? '' : who, m)) return false;
  if (f.me && !forMe(isMe(who) || who === '__you__' ? '' : who, m)) return false;
  if (f.unread && !noteNew(isMe(who) || who === '__you__' ? '' : who, m)) return false;
  if (f.pin && !notePinned(isMe(who) || who === '__you__' ? '' : who, m)) return false;
  return true;
}
function markFilters(o) {
  const f0 = S.mf || {};
  const labs = pageLabels(), names = others.map((r) => r.name);
  const anyRes = S.marks.some((m) => noteResolved('', m)) || others.some((r) => r.marks.some((m) => noteResolved(r.name, m)));
  const anyMe = forMeCount() > 0, anyNew = f0.unread || newNotes().length > 0;
  const anyPin = f0.pin || S.marks.some((m) => notePinned('', m)) || others.some((r) => r.marks.some((m) => notePinned(r.name, m)));
  const any = labs.length || names.length || anyRes || anyPin || anyMe || f0.me || anyNew || S.marks.some((m) => m.priority) || others.some((r) => r.marks.some((m) => m.priority));
  if (!any) return '';
  const f = S.mf || {}, sel = (k, opts, word) => `<select data-mfilter="${k}" aria-label="${word}" title="${word}">${opts.map(([v, t]) => `<option value="${esc(v)}"${(f[k] || '') === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  return `<details class="rk-mfilter" data-foldbox="mfilter" ${filtering() || S.folds?.mfilter ? 'open' : ''}><summary>${ico('filter')}<span>Filter notes</span>${filtering() ? '<small>some are hidden</small>' : ''}</summary><div>${names.length ? sel('by', [['', 'Everyone'], ['__you__', 'You'], ...names.map((n) => [n, n])], 'Show the notes of') : ''}${labs.length ? sel('tag', [['', 'Any label'], ...labs.map((t) => [t, t])], 'Show notes with the label') : ''}${sel('pri', [['', 'Any priority'], ...Object.entries(PRIORITY).map(([k, [w]]) => [k, w])], 'Show notes with the priority')}${anyNew ? `<label class="rk-mres" title="Only notes with something you haven't seen"><input type="checkbox" data-mfunread ${f.unread ? 'checked' : ''}><span>New</span></label>` : ''}${anyPin ? `<label class="rk-mres" title="Only notes someone pinned"><input type="checkbox" data-mfpin ${f.pin ? 'checked' : ''}><span>Pinned</span></label>` : ''}${anyMe || f.me ? `<label class="rk-mres" title="Only notes given to you, or that name you with @"><input type="checkbox" data-mfme ${f.me ? 'checked' : ''}><span>For me</span></label>` : ''}${anyRes || f.res ? `<label class="rk-mres" title="Hide notes someone resolved, in the list and on the picture"><input type="checkbox" data-mfres ${f.res ? 'checked' : ''}><span>Hide resolved</span></label>` : ''}${filtering() ? `<button class="rk-link" data-act="mfilter-clear">Show all</button>` : ''}</div></details>`;
}
function overallRecordings() {
  let h = '';
  if (canVoice()) h += voiceButton('*') + voicePlayer('*');
  h += imageButton('*') + imageThumbs('*');
  if (canScreen()) h += `<button class="rk-chip rk-screenbtn${screenRec ? ' rk-live' : ''}" data-act="screen-rec" title="${screenRec ? 'Stop and save the video' : 'Record a screen or window you choose, with your voice, as a video file beside your feedback'}">${ico('screen')}<span>${screenRec ? `Stop and save ${screenClock()}` : 'Record screen and voice'}</span></button>`;
  for (const r of S.recordings || []) h += `<small class="rk-clipname" title="Saved as a file: send it with your feedback">${esc(r.file)} (${Math.round(r.seconds)} s)</small>`;
  return h ? `<p class="rk-mextra rk-overallrec" data-imgtarget="*">${h}</p>` : '';
}
const screenClock = () => { const t = screenRec ? Math.floor((performance.now() - screenRec.t0) / 1000) : 0; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function voiceTickUi() {
  for (const b of $$('[data-voice]', els.root)) { const on = voiceRec?.target === b.dataset.voice, sp = $('span', b); if (sp && on) sp.textContent = `Stop ${voiceClock()}`; }
  const sb = $('[data-act="screen-rec"] span', els.root);
  if (sb && screenRec) sb.textContent = `Stop and save ${screenClock()}`;
}
async function voiceToggle(target) {
  if (voiceRec) { const same = voiceRec.target === target; voiceStop(); if (same) return; }
  if (!canVoice()) return toast('This browser can\'t record sound here. Type your note instead.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) {
    return toast(e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
      ? (window.claude?.use ? 'The microphone isn\'t allowed inside this frame. Open the page from its file to record, or dictate instead.' : 'The microphone wasn\'t allowed. Allow it for this page to record, or type your note.')
      : 'No microphone was found. Type your note instead.', 6000);
  }
  const mime = audioMime(), chunks = [];
  let mr;
  try { mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 }); }
  catch { stream.getTracks().forEach((t) => t.stop()); return toast('This browser can\'t record sound here. Type your note instead.'); }
  mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  voiceRec = { target, mr, stream, chunks, t0: performance.now() };
  voiceRec.timer = setInterval(() => { voiceTickUi(); if (performance.now() - voiceRec.t0 >= VOICE_MAX * 1000) voiceStop(); }, 250);
  const rec = voiceRec;
  mr.onstop = () => voiceKeep(rec);
  mr.start(500);
  refreshVoiceUi();
  toast(`Recording. Press the button again to stop (a minute at most)`, 2500);
}
function voiceStop() {
  const r = voiceRec; if (!r) return;
  voiceRec = null;
  clearInterval(r.timer);
  r.seconds = (performance.now() - r.t0) / 1000;
  try { r.mr.state !== 'inactive' ? r.mr.stop() : voiceKeep(r); } catch { voiceKeep(r); }
  r.stream.getTracks().forEach((t) => t.stop());
  refreshVoiceUi();
}
function voiceKeep(r) {
  if (r.kept) return; r.kept = true;
  if (!r.chunks.length || r.seconds < 0.4) return;
  const type = (r.mr.mimeType || audioMime() || 'audio/webm').split(';')[0], blob = new Blob(r.chunks, { type });
  const fr = new FileReader();
  fr.onload = () => {
    const v = { audio: String(fr.result), seconds: Math.round(r.seconds * 10) / 10 };
    if (r.target !== '*' && !S.marks.some((m) => m.id === r.target)) return;
    pushUndo();
    if (r.target === '*') S.voice = v; else S.marks.find((m) => m.id === r.target).voice = v;
    changed(); refreshVoiceUi();
    toast(`Voice note kept (${voiceSecs(v)}). ${byPerson() ? 'A typed line helps too: it can be searched and copied' : 'A typed line helps your agent too: it can\'t listen'}`, 4000);
  };
  fr.readAsDataURL(blob);
}
function voiceDelete(target) {
  pushUndo();
  if (target === '*') S.voice = null; else { const m = S.marks.find((x) => x.id === target); if (m) delete m.voice; }
  changed(); refreshVoiceUi();
}
function refreshVoiceUi() {
  if (popMark) { const vb = $('[data-voicepop]', els.pop); if (vb) vb.classList.toggle('rk-live', voiceRec?.target === popMark.id); }
  if (S.panel === 'feedback') { const a = document.activeElement, keep = a && els.pbody.contains(a) && a.matches('input,textarea') ? a.dataset : null; renderPanel(); if (keep?.mlabel) $(`[data-mlabel="${cssEsc(keep.mlabel)}"]`, els.pbody)?.focus(); }
}
async function screenToggle() {
  if (screenRec) {
    const r = screenRec; screenRec = null; clearInterval(r.timer);
    r.seconds = (performance.now() - r.t0) / 1000;
    try { r.mr.stop(); } catch {}
    r.tracks.forEach((t) => t.stop());
    refreshVoiceUi();
    return;
  }
  let disp, mic = null;
  try { disp = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false }); }
  catch (e) { if (e?.name !== 'NotAllowedError') toast('This browser can\'t record the screen here.'); return; }
  try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { toast('Recording the screen without your voice: the microphone wasn\'t allowed', 4000); }
  const tracks = [...disp.getVideoTracks(), ...(mic ? mic.getAudioTracks() : [])];
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
  let mr;
  try { mr = new MediaRecorder(new MediaStream(tracks), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 2500000 }); }
  catch { tracks.forEach((t) => t.stop()); return toast('This browser can\'t record the screen here.'); }
  const chunks = [];
  mr.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const rec = { mr, tracks, t0: performance.now() };
  mr.onstop = () => {
    if (!chunks.length) return;
    const type = (mr.mimeType || mime || 'video/webm').split(';')[0];
    const n = (S.recordings?.length || 0) + 1, name = `${cfg.review}-r${cfg.round}-screen-${n}.${type === 'video/mp4' ? 'mp4' : 'webm'}`;
    download(name, new Blob(chunks, { type }), type);
    (S.recordings ||= []).push({ file: name, seconds: Math.round((rec.seconds || (performance.now() - rec.t0) / 1000) * 10) / 10 });
    changed(); refreshVoiceUi();
    toast(`Saved ${name}. Send it with your feedback: the feedback names it`, 6000);
  };
  disp.getVideoTracks()[0]?.addEventListener('ended', () => { if (screenRec === rec) screenToggle(); }); // they pressed the browser's own Stop sharing
  rec.timer = setInterval(voiceTickUi, 500);
  screenRec = rec;
  mr.start(1000);
  refreshVoiceUi();
}

/* ---------- reference pictures ----------
   "Make the glow like this": a picture pasted (Ctrl+V while writing the note), dropped on a mark's row, or chosen with
   Image goes onto the mark, or onto the whole round (Frame.io, SyncSketch and Flow have it). It is made smaller in the
   page (1024 px on its longest side, WebP or JPEG) and kept inside the feedback, so an agent that reads pictures
   gets it with the note. Four per mark. */
const IMG_MAX = 1024, IMG_PER = 4, IMG_BYTES = 700000;
const imagesOf = (t) => (t === '*' ? (S.images ||= []) : S.marks.find((m) => m.id === t) ? (S.marks.find((m) => m.id === t).images ||= []) : null);
const imageLine = (x) => `${x.name || 'picture'} ${x.width}×${x.height} (a reference picture they attached: it is in the feedback file, look at it)`;
function imageButton(t) {
  const n = (t === '*' ? S.images : S.marks.find((m) => m.id === t)?.images)?.length || 0;
  return n >= IMG_PER ? '' : `<button class="rk-chip" data-imgadd="${esc(t)}" title="Add a reference picture: choose one, drop it here, or paste it (Ctrl+V) while writing the note">${ico('image')}<span>Image</span></button>`;
}
function imageThumbs(t) {
  const list = t === '*' ? S.images : S.marks.find((m) => m.id === t)?.images;
  return (list || []).map((x, i) => isRef(x.data) ? '' : `<span class="rk-thumb"><button class="rk-imgview" data-imgview title="${esc(x.name || 'Reference picture')}: click to see it bigger"><img src="${esc(x.data)}" alt="${esc(x.name || 'Reference picture')}"></button><button class="rk-x" data-imgdel="${esc(t)}" data-i="${i}" aria-label="Take this picture off" title="Take this picture off">×</button></span>`).join('');
}
function pickImages(t) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; inp.hidden = true;
  inp.addEventListener('change', () => { attachImages(t, [...inp.files]); inp.remove(); });
  document.body.append(inp);
  inp.click();
}
const readUrl = (blob) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = no; fr.readAsDataURL(blob); });
async function shrinkImage(file) {
  const url = await readUrl(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error('no size');
    const k = Math.min(1, IMG_MAX / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); if (!g) throw new Error('no canvas');
    g.drawImage(img, 0, 0, w, h);
    let data = cv.toDataURL('image/webp', 0.82);
    if (!/^data:image\/webp/.test(data)) data = cv.toDataURL('image/jpeg', 0.85);
    return { data, width: w, height: h };
  } catch {
    return url.length <= IMG_BYTES ? { data: url, width: 0, height: 0 } : null;
  }
}
async function attachImages(t, files) {
  const list = imagesOf(t);
  if (!list) return;
  let added = 0;
  for (const f of files.filter((x) => /^image\//.test(x.type)).slice(0, IMG_PER - list.length)) {
    const r = await shrinkImage(f);
    if (!r || r.data.length > IMG_BYTES) { toast(`${f.name || 'That picture'} is too big to keep here. Try a smaller one or a screenshot`); continue; }
    if (!added) pushUndo();
    const ext = (/^data:image\/(\w+)/.exec(r.data)?.[1] || 'png').replace('jpeg', 'jpg');
    list.push({ name: cutAt(f.name || `reference-${list.length + 1}.${ext}`, 80), type: /^data:([^;,]+)/.exec(r.data)?.[1] || f.type, width: r.width, height: r.height, data: r.data });
    added++;
  }
  if (!added) return;
  changed(); redrawAll(); refreshVoiceUi();
  toast(`${added === 1 ? 'Picture' : `${added} pictures`} added to ${t === '*' ? 'the whole round' : 'the mark'}. It goes with your feedback`, 3000);
}
function imageDelete(t, i) {
  const list = imagesOf(t); if (!list?.[i]) return;
  pushUndo(); list.splice(i, 1); changed(); redrawAll(); refreshVoiceUi();
}

/* ---------- dictation ---------- */
let dictTarget = null;
function setupDictation(d) {
  d.onFinal?.(({ text }) => {
    if (!dictTarget || !text) return;
    if (dictTarget === 'pop') { const i = $('input', els.pop); i.value = (i.value ? i.value + ' ' : '') + text; return; }
    const ta = $(`[data-note="${cssEsc(dictTarget)}"]`, els.pbody);
    const cur = dictTarget === '*' ? S.overall : S.notes[dictTarget] || '';
    const v = (cur ? cur.replace(/\s*$/, ' ') : '') + text;
    if (dictTarget === '*') S.overall = v; else S.notes[dictTarget] = v;
    if (ta) ta.value = v;
    changed();
  });
  d.onState?.(({ state }) => {
    $$('.rk-mic', els.root).forEach((b) => b.classList.toggle('rk-live', state === 'listening' && (b.dataset.mic || 'pop') === dictTarget));
    if (state !== 'listening') dictTarget = null;
  });
}
function dictate(btn, target) {
  const d = caps.dictation;
  if (!d) return;
  if (dictTarget === target) { d.stop().catch(() => {}); return; }
  dictTarget = target;
  d.start().catch((err) => { dictTarget = null; if (err?.code === 'not_granted') { caps.dictation = null; renderPanel(); } });
}

/* A value from outside the page (Claude's answer, a shared link) checked against its token: the fitted value, or undefined to drop it. */
function fitToken(k, v) {
  const d = own(cfg.tokens, k) ? cfg.tokens[k] : null;
  if (!d || d.type === 'image' || (v !== null && typeof v === 'object')) return undefined;
  if (d.type === 'color') return /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ? v : undefined;
  if (d.type === 'px' || d.type === 'number') return cleanNum(v) === undefined ? undefined : clamp(+v, d.min ?? -1e9, d.max ?? 1e9);
  if (d.type === 'select') return (d.options || []).some((x) => same(optVal(x), v)) ? v : undefined;
  if (d.type === 'bool') return !!v;
  return typeof v === 'string' ? cleanText(v) : undefined;
}

/* ---------- Claude variants ---------- */
function bindAsk() {
  els.pbody.addEventListener('submit', async (e) => {
    if (e.target.dataset.form !== 'ask') return;
    e.preventDefault();
    const inp = $('[data-ask]', e.target), want = inp.value.trim(), src = opt(S.cur);
    if (!want || !caps.sample) return;
    const btn = $('button', e.target);
    btn.disabled = true; btn.textContent = 'Thinking…';
    const defs = Object.fromEntries(tokDefs().map(([k, d]) => [k, { type: d.type, label: d.label, min: d.min, max: d.max, options: d.options, hint: d.hint }]));
    const prompt = `You adjust design tokens for one option in a game dev review.\nQuestion: ${cfg.question || cfg.title}\nOption: ${src.label}. ${src.summary || ''}\nToken definitions: ${JSON.stringify(defs)}\nCurrent values: ${JSON.stringify(src.tokens)}\nRequest: ${want}\nReply with JSON only: {"label": "2 to 4 word name", "why": "one sentence", "tokens": {name: value}}. Use only the defined token names and change only what the request needs. Colors are #rrggbb or #rrggbbaa. Numbers stay within min and max. Select values come from options.`;
    try {
      const res = await caps.sample.json(prompt, { modelTier: 'quick' });
      const t = (res && res.tokens) || {};
      pushUndo();
      S.seq = (S.seq || 0) + 1;
      const o = { ...clone(src), id: `mine-${S.seq}`, label: cutAt(res.label || 'Claude variant', 40), mine: true, fam: undefined, guest: undefined, real: undefined, from: src.from || src.id, summary: cutAt(res.why || want, 200), byClaude: want };
      if (!src.mine) o.base = { ...src.base };
      for (const [k, v] of Object.entries(t)) { const fit = fitToken(k, v); if (fit !== undefined) o.tokens[k] = fit; }
      S.opts.push(o); S.cur = o.id; inp.value = '';
      renderAll(); changed();
      toast(`${o.label} added. Compare it with the others.`);
    } catch (err) {
      if (err?.code === 'not_granted') { caps.sample = null; renderPanel(); }
      toast(err?.code === 'rate_limited' ? 'Claude is busy. Try again in a minute.' : 'Could not make a variant just now.');
    } finally { btn.disabled = false; btn.innerHTML = ico('spark') + 'Make it'; }
  });
}

/* ---------- feedback output ---------- */
function measure(o) {
  const st = buildStage(o, true);
  els.measure.innerHTML = '';
  els.measure.append(st);
  const sc = $('.rk-screen', st);
  st.dataset.scale = 1;
  const parts = partsIn(sc).map(({ el, ...p }) => p);
  els.measure.innerHTML = '';
  return parts;
}
function region(x, y) {
  const fx = x / W, fy = y / H;
  const v = fy < 0.34 ? 'top' : fy > 0.66 ? 'bottom' : 'middle', h = fx < 0.34 ? 'left' : fx > 0.66 ? 'right' : 'center';
  return v === 'middle' && h === 'center' ? 'center' : `${v}-${h}`;
}
const pos = (x, y) => [r2(x / W), r2(y / H)];
const markPx = (m) => { const c = m.x1 != null && m.kind === 'arrow' ? [m.x1, m.y1] : markCenter(m); return c && c.map(Math.round); };
function markMeaning(m, parts) {
  const out = markWhere(m, parts);
  if (m.model) out.model = cleanModel(m.model);
  if (m.web) out.web = cleanWeb(m.web);
  if (m.measure) out.measure = { ...m.measure };
  if (m.voice?.audio) out.voice = { ...m.voice };
  if (m.images?.length) out.images = m.images.map((x) => ({ ...x }));
  if (m.tags?.length) out.tags = [...m.tags];
  if (PRIORITY[m.priority]) out.priority = m.priority;
  const also = alsoSent(m);
  if (also) out.also = also;
  return out;
}
function markWhere(m, parts) {
  if (m.kind === 'span') { // no spot on the picture: only the stretch
    const out = { kind: 'span', on: [], meaning: colorWord(m.color), label: m.label || '', t: m.t, span: [...m.span] };
    const mo = momentOf(m.t, m.opt);
    if (mo) out.moment = mo;
    if (m.screen) out.screen = m.screen;
    return out;
  }
  const names = (list) => [...new Set(list.filter(Boolean).map((p) => p.name))];
  let on = [], at, to;
  if (m.kind === 'pin' || m.kind === 'text') { on = names([partAt(parts, m.x, m.y)]); at = [m.x, m.y]; }
  else if (m.kind === 'measure') { at = [(m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2]; on = names([partAt(parts, ...at)]); }
  else if (m.kind === 'arrow') {
    on = names([partAt(parts, m.x1, m.y1)]);
    const end = partAt(parts, m.x2, m.y2);
    to = end ? { part: end.name } : { region: region(m.x2, m.y2), at: pos(m.x2, m.y2) };
    at = [m.x1, m.y1];
  } else if (m.kind === 'pen') {
    const xs = m.pts.map((p) => p[0]), ys = m.pts.map((p) => p[1]);
    const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
    const a = m.pts[0], z = m.pts[m.pts.length - 1];
    const closed = m.pts.length > 4 && !m.cuts?.length && Math.hypot(z[0] - a[0], z[1] - a[1]) < 0.25 * Math.hypot(bw, bh);
    on = closed ? names(parts.filter((p) => inBox(p, bx, by, bw, bh))) : names(m.pts.map((p) => partAt(parts, p[0], p[1])));
    if (closed && !on.length) on = names([partAt(parts, bx + bw / 2, by + bh / 2)]);
    at = [bx + bw / 2, by + bh / 2];
    if (closed) m = { ...m, loop: true };
  } else {
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2;
    on = names(parts.filter((p) => inBox(p, m.x, m.y, m.w, m.h, m.kind === 'circle')));
    if (!on.length) on = names([partAt(parts, cx, cy)]);
    at = [cx, cy];
  }
  const pr = printMark(m, at, m.kind === 'box' || m.kind === 'circle' ? [m.w, m.h] : null);
  const out = { kind: m.loop ? 'loop' : m.kind, on: minimalParts(on, parts), region: region(at[0], at[1]), at: pos(at[0], at[1]), ...(pr ? { print: pr } : {}), to, meaning: colorWord(m.color), label: m.label || '', t: m.t };
  const mo = m.t != null ? momentOf(m.t, m.opt) : '';
  if (mo) out.moment = mo;
  if (m.check) out.seenAs = checkName(m.check);
  if (m.screen) out.screen = m.screen;
  if (Array.isArray(m.span)) out.span = [...m.span];
  if (m.play) out.play = m.play;
  if (m.clipFile) out.clip = m.clipFile;
  return out;
}
function inBox(p, x, y, w, h, ellipse) {
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  if (p.w > w * 1.15 || p.h > h * 1.15) return false;
  if (ellipse) return ((cx - x - w / 2) / (w / 2 || 1)) ** 2 + ((cy - y - h / 2) / (h / 2 || 1)) ** 2 <= 1.05;
  return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
}
function minimalParts(names, parts) { // drop children whose parent is also listed
  const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
  return names.filter((n) => !names.some((o) => o !== n && contains(byName[o], byName[n])));
}
const contains = (a, b) => a && b && a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h && a.w * a.h > b.w * b.h;

function optionFeedback(o) {
  const tokens = {};
  for (const [k] of tokDefs()) if (!same(o.tokens[k], o.base[k])) tokens[k] = [o.base[k], o.tokens[k]];
  const needParts = Object.keys(o.layout).length || sentMarks(o.id).length;
  const parts = needParts ? measure(o) : [];
  const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
  const layout = {};
  for (const [p, v] of Object.entries(o.layout)) {
    const r = byName[p], e = {};
    if (v.dx || v.dy) e.moved = [v.dx || 0, v.dy || 0];
    if (v.s && v.s !== 1) e.scale = r2(v.s);
    if (v.hide) e.hidden = true;
    if (v.idx != null) e.order = v.idx + 1;
    if (r && !v.hide) { e.now = region(r.x + r.w / 2, r.y + r.h / 2); e.at = pos(r.x + r.w / 2, r.y + r.h / 2); e.box = [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)]; }
    layout[p] = e;
  }
  const at = { [S.width || 0]: parts }; // where the parts are, at each width that has a mark
  const marks = sentMarks(o.id).map((m, i) => onMark(m, () => {
    const x = { n: i + 1, id: m.id, ...markMeaning(m, m.width && cfg.widths ? (at[m.width] ||= measure(o)) : parts) }, px = cfg.set ? itemPx(m.screen, x.at) : m.width && Array.isArray(x.at) ? markPx(m) : null;
    return { ...x, ...(px ? { px } : {}), ...(m.width ? { width: m.width } : {}) };
  }));
  const f = { label: realLabel(o) };
  if (o.mine) f.from = o.from;
  if (o.byClaude) f.askedClaude = o.byClaude;
  if (S.ratings[o.id]) f.rating = S.ratings[o.id];
  if (S.notes[o.id]) f.note = S.notes[o.id];
  const rt = retimeDoc(o.id);
  if (rt) f.retime = rt;
  if (Object.keys(tokens).length) f.tokens = tokens;
  const back = Object.entries(o.was || {}).filter(([k, v]) => !same(v, o.base[k]) && same(o.tokens[k], v)).map(([k]) => k);
  if (back.length) f.backToLastRound = back;
  if (Object.keys(layout).length) f.layout = layout;
  if (marks.length) f.marks = marks;
  if (o.mine) f.values = { ...o.tokens };
  const rv = reviewedOf(o);
  if (rv) { f.accepted = rv.keys.filter((k) => rv.acc.includes(k)); f.rejected = rv.keys.filter((k) => rv.rej.includes(k)); }
  const named = new Set([...Object.keys(layout), ...marks.flatMap((m) => [...m.on, m.to?.part].filter(Boolean))]);
  const where = Object.fromEntries([...named].map((p) => [p, partSrc(o, p)]).filter(([, s]) => s));
  if (Object.keys(where).length) f.where = where;
  return f;
}
function feedback(status) {
  const options = {};
  for (const o of S.opts) {
    if (o.guest) continue; // a presenter's version, shown while you follow: theirs to send
    const f = optionFeedback(o);
    if (Object.keys(f).length > 1 || o.mine) options[o.id] = f;
  }
  const doc = {
    format: 'betterartifacts.feedback/' + FORMAT, kit: 'betterartifacts/review-kit@' + VERSION, review: cfg.review, round: cfg.round, title: cfg.title, question: cfg.question || '',
    status, updatedAt: new Date().toISOString(), stage: cfg.set ? [cfg.stage.width, cfg.stage.height] : [W, H], pick: S.pick, overall: S.overall, options,
  };
  if (reviewerName()) doc.reviewer = reviewerName();
  if (APPROVAL[S.approval]) doc.approval = S.approval;
  if (S.sendSetup !== false && !cfg.maker) doc.setup = setupInfo();
  if (guidesOn()) doc.guides = guidesDoc();
  if (S.voice?.audio) doc.voice = { ...S.voice };
  if (S.images?.length) doc.images = S.images.map((x) => ({ ...x }));
  if (S.recordings?.length) doc.recordings = S.recordings.map((r) => ({ ...r }));
  if (cfg.set) { const x = setDoc(); if (x.items.length) doc.set = x; }
  if (cfg.checklist.length) doc.checklist = checkDoc();
  if (hasPrint()) doc.print = printDoc();
  const team = teamDoc();
  if (team.length) doc.team = team;
  const verd = Object.fromEntries(Object.entries(S.verdicts || {}).filter(([k, v]) => lastItems().some((x) => x.key === k) && (v.ok != null || v.text))
    .map(([k, v]) => [k, { ...(v.ok != null ? { ok: v.ok } : {}), ...(v.text ? { text: v.text } : {}), ...(v.seen && v.ok != null ? { retested: true } : {}) }]));
  if (Object.keys(verd).length) doc.lastRound = verd;
  if (cfg.blind) doc.blind = { revealed: !blinded(), pickedBlind: !!S.pick && S.blindPick === S.pick };
  // What to write back into the game: the picked option's values that differ from the first option, with where each lives.
  const po = S.pick && opt(S.pick);
  if (po) {
    const set = tokDefs().filter(([k, d]) => d.type !== 'image' && !same(po.tokens[k], baseline().tokens[k]))
      .map(([k, d]) => ({ token: k, value: String(po.tokens[k]), ...(d.src ? { src: d.src } : {}) }));
    if (set.length || Object.keys(po.layout || {}).length) doc.apply = { option: po.id, set };
  }
  doc.digest = digest(doc);
  doc.state = noPrivate(snapshot());
  return doc;
}

function digest(doc) {
  doc = doc || feedback('draft');
  const L = [];
  const lab = (id) => realLabel(opt(id)) || id;
  L.push(`REVIEW ${doc.review} r${doc.round}: ${doc.title}${doc.reviewer ? ` (from ${doc.reviewer})` : ''}`);
  if (doc.question) L.push(`Q: ${doc.question}`);
  const rates = S.opts.filter((o) => S.ratings[o.id]).map((o) => `${o.id}=${S.ratings[o.id]}`).join(' ');
  if (doc.pick || rates) L.push(`PICK ${doc.pick ? `${doc.pick} "${lab(doc.pick)}"` : 'none'}${rates ? ` | stars ${rates}/5` : ''}${doc.blind?.pickedBlind ? ' | picked blind (names hidden)' : doc.blind && !doc.blind.revealed ? ' | names still hidden' : ''}`);
  if (APPROVAL[doc.approval]) L.push(APPROVAL[doc.approval][2].replace('the pick', doc.pick ? `${doc.pick} "${lab(doc.pick)}"` : 'the work'));
  if (doc.overall) L.push(`OVERALL "${oneLine(doc.overall)}"`);
  if (doc.checklist?.items.some((i) => i.verdict || i.note)) L.push(...checkDigest(doc.checklist));
  if (doc.set) L.push(...setDigest(doc.set));
  const pri = Object.keys(PRIORITY).map((k) => [k, Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => m.priority === k).map((m) => `${id}#${m.n}`))]).filter(([, l]) => l.length);
  if (pri.length) L.push(`PRIORITY ${pri.map(([k, l]) => `${k}: ${l.join(', ')}`).join('; ')}`);
  if (doc.setup) L.push(`SETUP ${setupLine(doc.setup)}`);
  if (doc.print && (L.length > 2 || Object.keys(doc.options).length)) L.push(...printDigest());
  if (doc.guides) L.push(`GUIDES ${guidesLine(doc.guides)}: the framing they had on while reviewing`);
  if (doc.voice) L.push(`OVERALL VOICE ${voiceLine(doc.voice)}`);
  for (const x of doc.images || []) L.push(`OVERALL IMAGE ${imageLine(x)}`);
  for (const r of doc.recordings || []) L.push(`SCREEN RECORDING ${r.file} (${Math.round(r.seconds)} s of their screen with their voice, saved beside this feedback)`);
  if (S.duelLog?.win && opt(S.duelLog.win)) L.push(`ELIMINATION ${S.duelLog.win} "${lab(S.duelLog.win)}" won, beating ${S.duelLog.beat.filter(opt).map((x) => `${x} "${lab(x)}"`).join(', ') || 'nothing'}${S.duelLog.ties ? ` (${S.duelLog.ties} too close to call)` : ''}${S.pick && S.pick !== S.duelLog.win ? `; they then picked ${S.pick} instead` : ''}`);
  if (S.rounds) { const cs = roundChoices(), a = cs.find((c) => c.id === S.rounds.a), b = cs.find((c) => c.id === S.rounds.b); if (a && b) L.push(`COMPARED "${a.label}" with "${b.label}": the two rounds they had side by side`); }
  if (S.sect) L.push(`LOOPED ${S.sect.a}-${S.sect.b}s${momentOf(S.sect.a) ? ` (from ${momentOf(S.sect.a)})` : ''}: the stretch they were watching`);
  if (lastItems().length) {
    const items = lastItems(), v = doc.lastRound || {}, keys = (f) => items.filter((x) => f(v[x.key] || {}, x)).map((x) => x.key);
    const agreed = keys((y) => y.ok === true), notYet = items.filter((x) => v[x.key]?.ok === false), said = items.filter((x) => v[x.key]?.ok !== false && v[x.key]?.text);
    const open = keys((y, x) => y.ok == null && !y.text && ['question', 'open'].includes(lastStatus(x)));
    const seen = keys((y) => y.retested);
    L.push(`LAST ROUND r${cfg.lastRound.round || prevRound()}: ${items.length} notes; agreed ${agreed.length ? agreed.join(', ') : 'none'}${notYet.length ? `; not yet ${notYet.map((x) => `${x.key}${v[x.key].text ? ` "${oneLine(v[x.key].text)}"` : ''}`).join(', ')}` : ''}${open.length ? `; unanswered ${open.join(', ')}` : ''}${seen.length ? `; retested in this build: ${seen.join(', ')}` : ''}`);
    for (const x of said) L.push(`  ${x.key} answer: "${oneLine(v[x.key].text)}"`);
  }
  for (const [id, f] of Object.entries(doc.options)) {
    const same1 = Object.entries(doc.options).flatMap(([a, x]) => (a === id ? [] : (x.marks || []).filter((m) => m.also?.options?.includes(id)).map((m) => `${a}#${m.n}${m.label ? ` "${oneLine(m.label)}"` : ''}`)));
    if (!f.from && !same1.length && Object.keys(f).every((k) => k === 'label' || k === 'rating')) continue;
    L.push(`[${id}] "${f.label}"${f.from ? ` (my version, from ${f.from})` : ''}${f.askedClaude ? ` (Claude variant for "${oneLine(f.askedClaude)}")` : ''}`);
    const mix = reviewedOf(opt(id)) ? null : mixOf(opt(id));
    if (mix) L.push(`  mix: ${Object.entries(mix).map(([g, id]) => `${g} from ${id} "${lab(id)}"`).join('; ')}`);
    if (f.accepted) {
      const rv = reviewedOf(opt(id)), open = rv ? rv.keys.filter((k) => !f.accepted.includes(k) && !f.rejected.includes(k)) : [];
      L.push(`  changes from ${f.from} one by one: accepted ${f.accepted.length ? f.accepted.join(', ') : 'none'} (${f.accepted.length} of ${rv ? rv.keys.length : f.accepted.length + f.rejected.length})${f.rejected.length ? `; rejected ${f.rejected.join(', ')}` : ''}${open.length ? `; not decided ${open.join(', ')} (left as ${baseline().id})` : ''}`);
    }
    if (f.note) L.push(`  note: "${oneLine(f.note)}"`);
    if (same1.length) L.push(`  here too: ${same1.join('; ')}`);
    if (f.retime) L.push(`  timing they tried and want: ${f.retime.edits.map((e) => editWords(e, true, id)).join('; ')}; the loop goes from ${s2(f.retime.length[0])} to ${s2(f.retime.length[1])} s`);
    if (f.tokens) L.push(`  values: ${Object.entries(f.tokens).map(([k, [a, b]]) => `${k} ${fmtVal(a)}→${fmtVal(b)}`).join('; ')}`);
    if (f.backToLastRound) L.push(`  put back to round ${prevRound()}: ${f.backToLastRound.join(', ')}`);
    if (f.layout) L.push(`  layout: ${Object.entries(f.layout).map(([p, e]) => `${p} ${[e.moved && `moved ${sgn(e.moved[0])},${sgn(e.moved[1])}px`, e.scale && `scale ${e.scale}`, e.hidden && 'hidden', e.order && `order ${e.order}`].filter(Boolean).join(' ')}${e.now ? ` → ${e.now} (${e.at})` : ''}`).join('; ')}`);
    for (const m of f.marks || []) {
      const what = { pin: 'pin', pen: 'stroke', loop: 'loop around', circle: 'circle', cross: 'cross out', arrow: 'arrow', span: 'note on', box: 'box around', text: 'text written on', measure: 'measurement on' }[m.kind] || m.kind;
      const on = m.kind === 'span' ? 'the stretch' : m.on.length ? `[${m.on.join(', ')}]` : m.print ? `${m.region},` : m.px && cfg.set ? `${m.region}, at ${m.px.join(',')} px` : `${m.region} (${m.at})`;
      const to = m.to ? ` → ${m.to.part ? `[${m.to.part}]` : `${m.to.region} (${m.to.at})`}` : '';
      L.push(`  ${m.n}. ${m.meaning} ${what} ${on}${markPrint(m)}${to}${m.label ? ` "${oneLine(m.label)}"` : ''}${m.span ? ` @${m.span[0]}-${m.span[1]}s${momentOf(m.span[0], id) ? ` (${momentOf(m.span[0], id)} to ${momentOf(m.span[1], id)})` : ''}` : m.t != null ? ` @${m.t}s${m.moment ? ` (${m.moment})` : ''}` : ''}${m.seenAs ? ` [seen in ${m.seenAs} check]` : ''}${m.screen ? (cfg.set ? ` [on ${setItem(m.screen).file}]` : ` [on the ${m.screen} screen]`) : ''}${m.model ? ` [${m.model.point ? `on ${modelWords(m.model)} of the model ${m.model.mesh}, ` : `beside the model ${m.model.mesh}, `}${viewWords(m.model.view)}]` : ''}${m.web ? ` [${[m.web.selector, m.web.text && `"${oneLine(m.web.text)}"`, `${m.web.y} px down the page`].filter(Boolean).join(', ')}]` : ''}`);
      if (m.width) L[L.length - 1] += ` [at ${widthLabel(m.width)}${m.px && !m.web ? `, ${m.px[1]} px down` : ''}]`;
      if (m.measure) L[L.length - 1] += ` [${measWords(m.measure)}]`;
      if (m.also) L[L.length - 1] += ` [the same note ${alsoWords(m.also, (x) => `${x} "${lab(x)}"`)}]`;
      if (m.play) L.push(`     play: ${playLine(m.play)}`);
      if (m.clip) L.push(`     clip: ${m.clip} (a video of those seconds with the keys held, saved beside this feedback)`);
      if (m.priority || m.tags?.length) L[L.length - 1] += `${m.tags?.length ? ` [${m.tags.join(', ')}]` : ''}${m.priority ? ` (priority ${m.priority})` : ''}`;
      const own = m.id && S.marks.find((x) => x.id === m.id), res = own && thread('', own).resolved, pin = own && thread('', own).pinned;
      if (pin) L[L.length - 1] += ` [pinned by ${pin.by || 'me'}: keep in sight]`;
      if (res) L[L.length - 1] += ` [resolved by ${res.by || 'me'}: settled, nothing to do]`;
      if (m.voice) L.push(`     voice: ${voiceLine(m.voice)}`);
      for (const x of m.images || []) L.push(`     image: ${imageLine(x)}`);
    }
  }
  for (const x of doc.team || []) { // what they said on notes, theirs or a colleague's
    const lab = teamLabel(x.on), said = (x.replies || []).map((y) => `replied "${oneLine(y.text)}"`);
    if (x.resolved) said.push(x.resolved.done ? 'resolved it' : 'opened it again');
    if (x.pinned) said.push(x.pinned.done ? 'pinned it' : 'unpinned it');
    if (x.reactions?.length) said.push(`reacted ${x.reactions.map((y) => `${y} (${REACTIONS[y]})`).join(' ')}`);
    if (x.assigned) said.push(x.assigned.to ? `assigned it to ${x.assigned.to}` : 'took the assignment off');
    if (said.length) L.push(`ON ${x.on}${lab ? ` "${lab}"` : ''}: ${said.join('; ')}`);
  }
  const where = {};
  for (const f of Object.values(doc.options)) Object.assign(where, f.where || {});
  if (Object.keys(where).length) L.push(`WHERE ${Object.entries(where).map(([p, s]) => `${p}=${s}`).join('; ')}`);
  if (doc.apply?.set.length) L.push(`APPLY ${doc.apply.option}: ${applyLine(doc.apply.set)}`);
  if (L.length > 2 && doc.checklist && !doc.checklist.items.some((i) => i.verdict || i.note)) L.push(...checkDigest(doc.checklist));
  if (L.length <= 2) L.push('(no feedback yet)');
  return L.map((l) => l.replace(/[\n\v\f\r\x85\u2028\u2029]+/g, ' ')).join('\n'); // a name or a value with a line break in it starts no line of its own
}
// "A#x=1; A#y=2" is written "A#x=1; #y=2": an entry that starts with # (Unity) or . (Unreal) is in the asset before it.
const srcAsset = (src) => { const h = src.indexOf('#'); if (h > 0) return src.slice(0, h); const m = /^(\/[^.]*)\./.exec(src); return m ? m[1] : null; };
function applyLine(set) {
  let prev = null;
  return set.map((x) => {
    if (!x.src) { prev = null; return `${x.token}=${x.value}`; }
    const a = srcAsset(x.src), short = a && a === prev ? x.src.slice(a.length) : x.src;
    prev = a; return `${short}=${x.value}`;
  }).join('; ');
}
const oneLine = (s) => { // on one line; a very long one says that it was cut, so nobody takes it for the whole note
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > 4000 ? `${cutAt(s, 4000)}… (cut: the whole text is in the feedback file)` : s;
};
const fmtVal = (v) => (typeof v === 'number' ? r2(v) : String(v));
const tokVal = (k, v) => { const x = (cfg.tokens[k]?.options || []).find((o) => same(optVal(o), v)); return x !== undefined ? optLabel(x) : fmtVal(v); }; // a value as the page shows it
const sgn = (n) => (n >= 0 ? '+' : '') + n;

/* ---------- the feedback in plain words ----------
   The digest above is short and exact, for an agent. A person who gets it in a mail or a ticket reads this one instead. */
const wordsOf = (part) => String(part).replace(/[-_]+/g, ' ');
const regionWords = (r) => (r === 'center' ? 'middle of the picture' : wordsOf(r));
const markName = (c) => MARK_COLORS.find((m) => m.c === c)?.name || 'Note';
const starWords = (n) => `${n} of 5 stars`;
// Where a mark is, for a person: "health bar, at 1.5 s"
function markPlace(m) {
  const to = m.to ? ` to ${m.to.part ? wordsOf(m.to.part) : regionWords(m.to.region)}` : '';
  const at = m.kind === 'span' ? '' : (m.on?.length ? m.on.map(wordsOf).join(', ') : m.region ? regionWords(m.region) : '') + to;
  return [m.screen && cfg.set ? setItem(m.screen).label : '', at, m.span ? `from ${m.span[0]} to ${m.span[1]} s` : m.t != null ? `at ${m.t} s` : ''].filter(Boolean).join(', ');
}
const markFacts = (m, c) => [markName(c), markPlace(m), markPrint(m).trim(), m.measure ? measWords(m.measure) : '', PRIORITY[m.priority] ? `${PRIORITY[m.priority][0]} priority` : '', ...(m.tags || []), m.voice ? 'with a voice note' : ''].filter(Boolean);
const layoutSays = (l) => Object.entries(l).map(([p, e]) => `${wordsOf(p)} ${[e.moved && 'moved ' + [e.moved[0] && `${Math.abs(e.moved[0])} px ${e.moved[0] > 0 ? 'right' : 'left'}`, e.moved[1] && `${Math.abs(e.moved[1])} px ${e.moved[1] > 0 ? 'down' : 'up'}`].filter(Boolean).join(' and '), e.scale && `at ${Math.round(e.scale * 100)}% size`, e.hidden && 'taken off', e.order && `put at place ${e.order}`].filter(Boolean).join(', ')}`);
const valueWords = (t) => Object.entries(t).map(([k, [a, b]]) => [cfg.tokens[k]?.label || wordsOf(k), tokVal(k, a), tokVal(k, b)]);
const timingWords = (r) => `${r.edits.map((e) => editWords(e)).join('; ')} (${s2(r.length[0])} s becomes ${s2(r.length[1])} s)`;
const colorOf = (o, i) => sentMarks(o.id)[i]?.color;
const noteCount = (doc) => Object.values(doc.options).reduce((t, f) => t + (f.marks || []).length + (f.note ? 1 : 0), 0) + (doc.overall ? 1 : 0) + (doc.set?.items || []).filter((x) => x.note).length;
// What is in it, in a few words: ["Picked Focused", "Approved", "3 notes"]. Empty when nothing was said.
function recap(doc) {
  const out = [], n = noteCount(doc);
  const stars = Object.values(doc.options).filter((f) => f.rating).length, edits = Object.values(doc.options).filter((f) => f.tokens || f.layout || f.retime || f.from).length;
  for (const w of doc.set ? SET_WORDS[doc.set.ask] || [] : []) { const k = doc.set.items.filter((x) => x.verdict === w[0]).length; if (k) out.push(`${k} ${w[5]}`); }
  if (doc.pick) out.push(`Picked ${realLabel(opt(doc.pick)) || doc.pick}`);
  if (APPROVAL[doc.approval]) out.push(APPROVAL[doc.approval][0]);
  if (n) out.push(`${n} note${n > 1 ? 's' : ''}`);
  if (stars) out.push(`${stars} rated`);
  if (edits) out.push(`${edits} option${edits > 1 ? 's' : ''} changed`);
  return out;
}
function plainText(doc) {
  const L = [`${doc.title || doc.review}: ${doc.reviewer ? `feedback from ${doc.reviewer}` : 'feedback'} (round ${doc.round})`], many = S.opts.length > 1, q = (t) => `"${String(t).trim()}"`;
  if (doc.question) L.push(doc.question);
  L.push('');
  if (doc.pick) L.push(`Pick: ${realLabel(opt(doc.pick)) || doc.pick}`); else if (many && !cfg.set) L.push('Pick: none yet');
  if (APPROVAL[doc.approval]) L.push(`Decision: ${APPROVAL[doc.approval][0]}`);
  const st = Object.values(doc.options).filter((f) => f.rating);
  if (st.length) L.push(`Stars out of 5: ${st.map((f) => (many ? `${f.label} ${f.rating}` : f.rating)).join(', ')}`);
  if (doc.overall) L.push(`Overall: ${q(doc.overall)}`);
  for (const w of doc.set ? SET_WORDS[doc.set.ask] || [] : []) { const l = doc.set.items.filter((x) => x.verdict === w[0]); if (l.length) L.push(`${w[1]} (${l.length}): ${l.map((x) => x.file).join(', ')}`); }
  for (const x of doc.set?.items || []) if (x.note) L.push(`${x.file}: ${q(x.note)}`);
  if (doc.checklist) L.push(...checkPlain(doc.checklist));
  for (const [id, f] of Object.entries(doc.options)) {
    const o = opt(id), b = [];
    if (f.note) b.push(q(f.note));
    (f.marks || []).forEach((m, i) => { const w = markFacts(m, colorOf(o, i)).join(', '); b.push(`${i + 1}. ${m.label ? `${q(m.label)} (${w})` : w}`); });
    if (f.retime) b.push(`Timing: ${timingWords(f.retime)}`);
    if (f.tokens) b.push(`Changed: ${valueWords(f.tokens).map(([k, x, y]) => `${k} from ${x} to ${y}`).join('; ')}`);
    if (f.layout) b.push(`Layout: ${layoutSays(f.layout).join('; ')}`);
    if (b.length) L.push('', `${f.label}${f.from ? ` (my version of ${realLabel(opt(f.from)) || f.from})` : ''}`, ...b);
  }
  if (L[L.length - 1] === '') L.push('Nothing said yet.');
  return L.join('\n');
}

/* ---------- printable summary ---------- */
// One sheet for a meeting, a producer or a client: what was picked and decided, then the picked option and every other
// one something was said about, large, with the marks numbered on the picture and the words under it, then the rest small.
// Print (or the browser's own Print) prints it in place of the page; the summary page is the same as a file that opens
// anywhere with no kit, with the text the agent gets folded away at its end (it isn't printed).
const PRINT_W = 680, PRINT_H = 800;
// "~x" is x on the sheet but not inside a picture on it, so the sheet's own look never reaches what is being reviewed.
const SUMMARY_CSS = `.rk-print{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#16181d;background:#fff;max-width:${PRINT_W}px;margin:0 auto;padding:28px 20px 40px;color-scheme:light;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rk-print *{box-sizing:border-box;min-width:0}:where(.rk-print button){font:inherit;color:inherit}
~p{margin:4px 0}~header{margin:0 0 16px}
~h1{font-size:25px;line-height:1.2;letter-spacing:-.01em;margin:2px 0 6px}~h2{font-size:17px;line-height:1.3;margin:0 0 2px;display:flex;gap:4px 10px;align-items:center;flex-wrap:wrap}~h2 small{font-size:13px;font-weight:400;color:#5d6573}~h3{font-size:15px;margin:24px 0 6px;break-after:avoid}
~.meta,~.rk-skick{color:#5d6573;margin:0}~.rk-skick{font-size:12px}~.q{margin:0 0 6px;font-size:15px;line-height:1.45}
~.stars{color:#b7791f;letter-spacing:1px;font-size:14px;white-space:nowrap}~.tag{background:#e3f6e8;color:#14692c;border-radius:99px;padding:1px 10px;font-size:12px;font-weight:600}
~.rk-sum{display:flex;border:1px solid #d9dde4;border-radius:10px;break-inside:avoid;overflow:hidden}~.rk-sum div{flex:1 1 0;min-width:0;padding:10px 14px;border-left:1px solid #d9dde4}~.rk-sum div:first-child{border-left:0}
~.rk-sum small{display:block;font-size:12px;color:#5d6573}~.rk-sum b{font-size:17px;line-height:1.3;overflow-wrap:anywhere}~.rk-sum .stars{margin-left:8px}
~.overall{margin:14px 0 0;padding:2px 0 2px 14px;border-left:3px solid #5b5bf0;font-size:15px;white-space:pre-line}~.rk-ssaid{white-space:pre-line;font-size:14px}
~table{width:100%;border-collapse:collapse;margin:6px 0;break-inside:avoid}~th,~td{text-align:left;padding:6px 10px 6px 0;border-bottom:1px solid #e4e7ec;vertical-align:top}~th{font-size:12px;font-weight:400;color:#5d6573}
~section{break-inside:avoid;margin:26px 0 0}~.rk-srest{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 20px;break-inside:avoid;margin-bottom:18px}~.rk-srest h3{grid-column:1/-1}~.rk-srest section{margin:0}~.rk-srest h2{font-size:14px}~.rk-srest .meta{font-size:12px}
~ol,~ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:9px}~li{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;break-inside:avoid}
~li>i{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:700 12px/1 system-ui,sans-serif;color:#fff}~li>i.rk-swho{background:#e9ebf5;color:#3b3bb0}
~li b{font-size:14px;font-weight:500;overflow-wrap:anywhere}~li small{display:block;font-size:12px;color:#5d6573}
~.rk-ssw{display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #0003;vertical-align:-1px;margin-right:4px}
~code{font:12px ui-monospace,Menlo,Consolas,monospace;color:#5d6573;overflow-wrap:anywhere}
~.rk-sraw{margin-top:32px;border-top:1px solid #d9dde4;padding-top:12px}~.rk-sraw summary{cursor:pointer;color:#5d6573}~pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;background:#f4f5f7;padding:12px;border-radius:8px}
.rk-print .pic{position:relative;overflow:hidden;contain:strict;border-radius:6px;margin:8px 0;background:#888;max-width:100%}
.rk-print .pic .rk-stage{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
.rk-print .rk-backdrop,.rk-print .rk-screen{position:absolute;inset:0}.rk-print .rk-backdrop{background-size:cover;background-position:center}
.rk-print .rk-marks{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.rk-print .rk-marks text{text-rendering:geometricPrecision}
.rk-print .rk-num{fill:#fff;font-weight:700;text-anchor:middle;font-family:system-ui,sans-serif}
.rk-print .rk-mlabel,.rk-print .rk-slabel,.rk-print .rk-mreply{fill:#fff;paint-order:stroke;stroke:#000c;font-weight:600;font-family:system-ui,sans-serif}
.rk-print :is(h1,h2,p,li,td){unicode-bidi:plaintext;overflow-wrap:anywhere}
@media (max-width:600px){.rk-print{padding:18px 14px 32px}~.rk-srest{grid-template-columns:minmax(0,1fr);gap:18px;margin-bottom:18px}~.rk-sum{display:grid}~.rk-sum div{border-left:0;border-top:1px solid #d9dde4}~.rk-sum div:first-child{border-top:0}}
@media print{.rk-print{padding:0;max-width:none}~.rk-sraw{display:none}}@page{margin:14mm 13mm}`.replace(/~([^,{]+)/g, '.rk-print $1:not(.rk-stage *)');
// A set's summary: the list of what was kept or accepted, then each picture that has marks, with them on it.
function setSummary(x) {
  return (SET_WORDS[x.ask] || []).map((w) => { const l = x.items.filter((i) => i.verdict === w[0]); return l.length ? `<h3>${esc(w[1])} (${l.length})</h3><p>${l.map((i) => esc(i.file)).join(', ')}</p>` : ''; }).join('')
    + x.items.filter((i) => i.note).map((i) => `<p><b>${esc(i.file)}:</b> <bdi>${esc(i.note)}</bdi></p>`).join('');
}
// One note under a picture: its number in the color it has there, the words, then what kind and where, in small.
const noteLi = (m, n, c, code) => { const f = markFacts(m, c).map(esc).join(' · '); return `<li><i style="background:${esc(c || '#5d6573')}">${n}</i><span>${m.label ? `<b>${esc(m.label)}</b><small>${f}</small>` : `<b>${f}</b>`}${code ? `<code>${esc(code)}</code>` : ''}</span></li>`; };
function setMarked(o, f) {
  const was = S.screen, ms = sentMarks(o.id);
  let h = '';
  try {
    for (const id of S.screens.filter((x) => ms.some((m) => m.screen === x))) {
      S.screen = id;
      h += `<section><h2>${esc(setItem(id).label)}${S.opts.length > 1 ? ` <small>${esc(o.label)}</small>` : ''}</h2>${printPicture(o)}<ol>${ms.map((m, i) => (m.screen === id ? noteLi({ ...(f.marks?.[i] || m), screen: undefined }, i + 1, m.color) : '')).join('')}</ol></section>`;
    }
  } finally { S.screen = was; }
  return h;
}
// A 3D model, a waveform or a score is drawn by the page once it runs, so only the option on screen has it.
const liveScreen = (id) => (els.stages && $(`.rk-frame[data-opt="${cssEsc(id)}"] .rk-screen`, els.stages)) || null;
const drawnLive = (o, st) => { const l = liveScreen(o.id); return !!l && $$('*', l).length > $$('.rk-screen *', st).length; };
function printPicture(o, max = PRINT_W) {
  const st = buildStage(o, true), s = Math.min(max / W, PRINT_H / H), k = 1 / s, w = Math.round(W * s);
  // drawings in a canvas are copied from the option on screen, when it is there
  const live = liveScreen(o.id);
  if (live) {
    const from = $$('canvas', live);
    if (drawnLive(o, st)) { const copy = live.cloneNode(true); $$('audio', copy).forEach((x) => x.remove()); $('.rk-screen', st).replaceWith(copy); }
    $$('canvas', st).forEach((c, i) => {
      try {
        if (!from[i] || !from[i].width) return;
        const img = document.createElement('img');
        img.src = from[i].toDataURL();
        img.className = c.className; img.style.cssText = c.style.cssText;
        img.width = c.width; img.height = c.height;
        c.replaceWith(img);
      } catch {}
    });
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'rk-marks');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = sentMarks(o.id).filter((m) => (!cfg.set || m.screen === S.screen) && (!m.width || !cfg.widths || m.width === S.width)).map((m) => markSvg(m.kind === 'text' ? m : { ...m, label: '' }, k, markNo(m))).join(''); // the words are in the list under it
  st.append(svg);
  st.style.transform = `scale(${s})`;
  return `<div class="pic" data-w="${w}" data-sw="${W}" data-sh="${H}" style="width:${w}px;height:${Math.round(H * s)}px;position:relative">${st.outerHTML}${watermarkOn() ? watermarkHtml() : ''}</div>`;
}
function summaryHTML() {
  const doc = feedback(lastSent ? 'sent' : 'draft'), team = blinded() ? [] : others;
  const stars = (n) => `<span class="stars" title="${n} of 5" aria-label="${starWords(n)}">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`;
  const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  let h = `<header><p class="rk-skick">Review summary, round ${esc(cfg.round)}</p><h1>${esc(cfg.title)}</h1>${cfg.question ? `<p class="q">${esc(cfg.question)}</p>` : ''}<p class="meta">${[doc.reviewer ? `From ${esc(doc.reviewer)}` : '', esc(day), esc(cfg.review)].filter(Boolean).join(' · ')}</p></header>`;
  const cells = [], n = noteCount(doc), cell = (k, v) => cells.push(`<div><small>${k}</small><b>${v}</b></div>`);
  if (doc.pick) cells.push(`<div><small>Pick</small><b>${esc(seenLabel(opt(doc.pick)))}</b>${S.ratings[doc.pick] ? stars(S.ratings[doc.pick]) : ''}</div>`);
  else if (!cfg.set && S.opts.length > 1) cell('Pick', 'No pick yet');
  if (APPROVAL[doc.approval]) cell('Decision', esc(APPROVAL[doc.approval][0]));
  if (doc.set) for (const w of SET_WORDS[doc.set.ask] || []) { const k = doc.set.items.filter((x) => x.verdict === w[0]).length; if (k) cell(esc(w[1]), `${k} of ${doc.set.total}`); }
  if (doc.checklist) { const c = (v) => doc.checklist.items.filter((i) => i.verdict === v).length, bad = c('fail'), open = c(undefined); cell('Checklist', bad ? `${bad} failed` : open ? `${open} not answered` : 'All answered'); }
  if (n) cell('Notes', n);
  if (cells.length) h += `<div class="rk-sum">${cells.join('')}</div>`;
  if (doc.overall) h += `<p class="overall">${esc(doc.overall)}</p>`;
  if (team.length) {
    const v = votes();
    h += `<h3>${esc(team.length + 1)} reviewers</h3>`;
    if (v.length) h += `<table><tr><th>Option</th><th>Picked by</th><th>Stars, on average</th></tr>${v.map((x) => `<tr><td>${esc(seenLabel(opt(x.id)) || x.label)}</td><td>${esc(x.by.join(', ')) || 'Nobody'}</td><td>${x.stars ? `${x.stars} of 5` : ''}</td></tr>`).join('')}</table>`;
    const said = team.filter((r) => r.overall);
    if (said.length) h += `<ul>${said.map((r) => whoLi(r.name, r.overall, 'Overall')).join('')}</ul>`;
  }
  if (doc.print) h += printDigest().map((l) => `<p class="meta">${esc(l.trim().replace(/^(PRINT|LOW RESOLUTION|NO BLEED|WRONG SHAPE)/, (w) => w[0] + w.slice(1).toLowerCase() + ':'))}</p>`).join('');
  if (doc.checklist) h += checkSummary(doc.checklist);
  if (doc.set) h += setSummary(doc.set);
  if (cfg.set) for (const o of S.opts) h += setMarked(o, doc.options[o.id] || {});
  else {
    const heard = (o) => team.flatMap((r) => [...(r.notes?.[o.id] ? [whoLi(r.name, r.notes[o.id], '')] : []), ...r.marks.filter((m) => m.opt === o.id && m.label).map((m) => whoLi(r.name, m.label, [markName(m.color), m.span ? `from ${m.span[0]} to ${m.span[1]} s` : m.t != null ? `at ${m.t} s` : ''].filter(Boolean).join(' · ')))]);
    const said = (o) => { const f = doc.options[o.id] || {}; return doc.pick === o.id || f.note || f.marks || f.tokens || f.layout || f.retime || f.from || heard(o).length; };
    const shown = S.opts.filter((o) => !o.guest), big = shown.length === 1 ? shown : shown.filter(said).sort((a, b) => (b.id === doc.pick) - (a.id === doc.pick)), rest = shown.filter((o) => !big.includes(o));
    const head = (o) => `<h2>${esc(seenLabel(o))}${S.ratings[o.id] ? stars(S.ratings[o.id]) : ''}${doc.pick === o.id ? '<span class="tag">Picked</span>' : ''}</h2>`;
    for (const o of big) {
      const f = doc.options[o.id] || {}, ms = sentMarks(o.id), theirs = heard(o);
      h += `<section${doc.pick === o.id ? ' class="picked"' : ''}>${head(o)}${o.summary ? `<p class="meta">${esc(o.summary)}</p>` : ''}${printPicture(o)}`;
      if (f.note) h += `<p class="rk-ssaid">${esc(f.note)}</p>`;
      if (f.marks) h += `<ol>${f.marks.map((m, i) => noteLi(m, i + 1, ms[i]?.color, f.where?.[m.on?.[0]])).join('')}</ol>`;
      if (theirs.length) h += `<ul>${theirs.join('')}</ul>`;
      if (f.retime) h += `<p><b>Timing:</b> ${esc(timingWords(f.retime))}</p>`;
      if (f.tokens) { const sw = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? `<span class="rk-ssw" style="background:${esc(c)}"></span>` : '') + esc(c); h += `<p><b>Changed:</b> ${valueWords(f.tokens).map(([k, a, b]) => `${esc(k)} from ${sw(a)} to ${sw(b)}`).join('; ')}</p>`; }
      if (f.layout) h += `<p><b>Layout:</b> ${esc(layoutSays(f.layout).join('; '))}</p>`;
      h += '</section>';
    }
    const small = (o) => `<section>${head(o)}${printPicture(o, PRINT_W / 2 - 10)}${o.summary ? `<p class="meta">${esc(o.summary)}</p>` : ''}</section>`;
    for (let i = 0; i < rest.length; i += 2) h += `<div class="rk-srest">${i ? '' : `<h3>${!big.length ? 'The options' : rest.length > 1 ? 'The other options' : 'The other option'}</h3>`}${rest.slice(i, i + 2).map(small).join('')}</div>`; // two by two, so a page never ends between a heading and its pictures
  }
  if (!blinded()) h += `<details class="rk-sraw"><summary>The same as text${byPerson() ? '' : ', for an agent'}</summary><pre>${quoted(byPerson() ? plainText(doc) : doc.digest)}</pre></details>`;
  return h;
}
const whoLi = (name, words, facts) => `<li><i class="rk-swho">${esc(initial(name))}</i><span><b>${esc(words)}</b><small>${[esc(name), esc(facts)].filter(Boolean).join(' · ')}</small></span></li>`;
/* The sheet comes first in the page while it prints: colors a drawing takes from a gradient ("url(#sky)") are looked up
   by name from the top, and the page's own copy of them is hidden on paper, which left the drawing without its sky. */
function fillPrint() {
  let box = $('.rk-print', document.body);
  if (!box) { box = document.createElement('div'); box.className = 'rk-print'; }
  box.innerHTML = summaryHTML();
  document.body.prepend(box);
  return box;
}
// So all the options are shown while a summary with such drawings is made.
const hiddenDrawings = () => S.opts.length > 1 && S.view !== 'grid' && !cfg.set && !S.rounds && !S.duel && !S.retest && S.opts.some((o) => drawnLive(o, buildStage(o, true)));
async function withAll(make) {
  const v = S.view;
  try { S.view = 'grid'; renderStages(); await new Promise((ok) => setTimeout(ok, 900)); return make(); } finally { S.view = v; renderStages(); }
}
let printing = false;
// A clip prints as one frame: where the first note on it is, or where the page stands.
function printFrame(v) {
  const id = v.closest('.rk-screen')?.dataset.option, m = S.marks.find((x) => x.opt === id && !x.private && x.t != null), t = m ? m.t : hasClock() ? loopTime() : 0;
  v.autoplay = false; v.preload = 'auto'; v.muted = true;
  return new Promise((ok) => {
    const go = () => { v.pause(); v.addEventListener('seeked', ok, { once: true }); v.currentTime = Math.min(t, Math.max(0, (v.duration || t) - 0.05)) || 0.001; };
    v.addEventListener('error', ok, { once: true });
    if (v.readyState >= 2) go(); else v.addEventListener('loadeddata', go, { once: true });
  });
}
async function printSummary() {
  if (printing) return;
  printing = true;
  const box = hiddenDrawings() ? await withAll(fillPrint) : fillPrint(), was = document.title;
  const wait = [...$$('img', box).filter((x) => !x.complete).map((x) => x.decode?.().catch(() => {})), ...$$('video', box).filter((v) => v.getAttribute('src')).map(printFrame)];
  // a picture or a clip still being read would print as an empty box
  if (wait.length) await Promise.race([Promise.all(wait), new Promise((ok) => setTimeout(ok, 2500))]);
  document.title = `${cfg.title}, round ${cfg.round}${reviewerName() ? `, ${reviewerName()}` : ''}`; // the name a saved PDF gets
  addEventListener('afterprint', () => { document.title = was; }, { once: true });
  try { window.print(); } catch { document.title = was; toast('This page can\'t print here. Save the summary as a page (in More) and print that.', 6000); }
  // some browsers come back from print() before they read the page
  const off = () => { printing = false; };
  addEventListener('afterprint', off, { once: true }); setTimeout(off, 1500);
}
// The saved summary has no kit, so this keeps its pictures as wide as the window lets them be: a phone reads it too.
const SUMMARY_FIT = `(function(){function fit(full){document.querySelectorAll('.pic').forEach(function(p){var d=p.dataset,w=full===true?+d.w:Math.min(innerWidth>600?+d.w:9999,p.parentElement.clientWidth);p.style.width=w+'px';p.style.height=Math.round(w*d.sh/d.sw)+'px';p.querySelector('.rk-stage').style.transform='scale('+w/d.sw+')'})}fit();addEventListener('resize',fit);addEventListener('beforeprint',function(){fit(true)});addEventListener('afterprint',fit)})()`;
function saveSummary() {
  const page = $$('style').map((s) => s.textContent).join('\n'); // the kit's own too: panels are drawn with it
  const name = `${cfg.review}-r${cfg.round}${reviewerName() ? '-' + slug(reviewerName()) : ''}-summary.html`;
  download(name, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(cfg.title)}: review summary</title>\n<style>${page.replace(/<\/style/gi, '<\\/style')}\n:root{color-scheme:light}html,body{margin:0;height:auto;overflow:auto;background:#fff}.rk-print{display:block}</style></head>\n<body><div class="rk-print">${summaryHTML()}</div>\n<script>${SUMMARY_FIT}<\/script></body></html>\n`, 'text/html');
  return name;
}

/* ---------- pictures with the notes drawn in ----------
   The top review request on Kitsu's board (a download with the drawings burned in); Unity Asset Manager puts a
   screenshot of the drawing on each comment, and Frame.io prints one per comment. For each option and moment that has notes, the
   page goes there, copies what is on screen, draws the notes over it with the words under it, and saves the pictures
   in one .zip with the text the agent gets. All in the browser, nothing is sent. */
function shotGroups() {
  const groups = new Map(), add = (who, m, n) => {
    if (m.screen && !S.screens.includes(m.screen)) return;
    const t = hasClock() && m.t != null ? r2(m.t) : null, v = m.model?.view, key = [m.opt, m.screen || '', m.width || '', t, v ? [v.yaw, v.pitch, v.zoom].map((x) => Math.round(x * 10)) : ''].join('|');
    (groups.get(key) || groups.set(key, { opt: m.opt, screen: m.screen, width: m.width, t, model: m.model, notes: [] }).get(key)).notes.push({ who, m, n });
  };
  for (const o of S.opts) {
    sentMarks(o.id).filter((m) => markShown(m)).forEach((m) => add('', m, markNo(m)));
    if (S.showOthers && !blinded()) for (const r of others) r.marks.filter((m) => m.opt === o.id).forEach((m, i) => { if (markShown(m, r.name)) add(r.name, m, initial(r.name) + (i + 1)); });
  }
  return [...groups.values()].sort((a, b) => S.opts.findIndex((o) => o.id === a.opt) - S.opts.findIndex((o) => o.id === b.opt) || (a.width || 0) - (b.width || 0) || (a.t ?? 0) - (b.t ?? 0));
}
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(), late = setTimeout(() => no(new Error('picture took too long')), 8000); i.onload = () => { clearTimeout(late); ok(i); }; i.onerror = () => { clearTimeout(late); no(new Error('picture')); }; i.src = src; });
// a copy of what a picture, clip or canvas shows now, as a data: URL; throws where the browser won't let a page read it
function pixels(el, w, h) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
// The option's picture as it stands: its page copied into an SVG picture, with every canvas, clip and image as pixels.
async function stagePixels(st, w, h) {
  const lost = { n: 0 }, copy = st.cloneNode(true), from = $$('canvas,video,img', st), to = $$('canvas,video,img', copy);
  await Promise.all(from.map(async (el, i) => {
    const img = document.createElement('img'), cs = getComputedStyle(el);
    try {
      if (el.tagName === 'VIDEO' && el.readyState < 2) throw new Error('clip');
      const src = el.tagName === 'IMG' && /^data:/.test(el.currentSrc || el.src) ? el.currentSrc || el.src : pixels(el, el.videoWidth || el.naturalWidth || el.width, el.videoHeight || el.naturalHeight || el.height);
      img.src = src;
    } catch { lost.n++; return to[i].remove(); }
    img.className = el.className; img.style.cssText = el.style.cssText;
    for (const k of ['position', 'left', 'top', 'display', 'objectFit', 'objectPosition', 'transform', 'transformOrigin', 'opacity', 'filter', 'borderRadius', 'imageRendering', 'zIndex', 'margin', 'gridArea', 'alignSelf', 'justifySelf']) img.style[k] = cs[k];
    img.style.width = `${el.offsetWidth}px`; img.style.height = `${el.offsetHeight}px`; img.style.flex = 'none'; img.style.maxWidth = 'none';
    for (const [k, v] of Object.entries(el.dataset)) if (k !== 'src') img.dataset[k] = v;
    to[i].replaceWith(img);
  }));
  // backgrounds that point at a file
  const all = [st, ...$$('*', st)], twins = [copy, ...$$('*', copy)];
  if (all.length === twins.length || !lost.n) await Promise.all(all.map(async (el, i) => {
    const bg = getComputedStyle(el).backgroundImage, m = /url\("?((?!data:)[^")]+)"?\)/.exec(bg || '');
    if (!m || !twins[i]) return;
    try { const im = await loadImage(m[1]); twins[i].style.backgroundImage = bg.replace(m[0], `url("${pixels(im, im.naturalWidth, im.naturalHeight)}")`); } catch { lost.n++; }
  }));
  $$('.rk-marks,.rk-guides,.rk-diffs,.rk-onion,script', copy).forEach((x) => x.remove());
  copy.style.transform = 'none'; copy.style.left = copy.style.top = '0';
  const css = $$('style', document).map((s) => s.textContent).join('\n'), box = document.createElement('div');
  box.className = els.root.className;
  box.style.cssText = `${els.root.style.cssText};display:block;position:relative;inset:auto;width:${W}px;height:${H}px;overflow:hidden;color-scheme:${getComputedStyle(document.documentElement).colorScheme || 'light'}`;
  box.append(copy);
  const xml = new XMLSerializer().serializeToString(box);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${W} ${H}"><foreignObject x="0" y="0" width="${W}" height="${H}"><style xmlns="http://www.w3.org/1999/xhtml"><![CDATA[${css.replace(/\]\]>/g, '')}]]></style>${xml}</foreignObject></svg>`;
  const im = await loadImage(svgUrl(svg)), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(im, 0, 0, w, h);
  g.getImageData(0, 0, 1, 1); // throws where the browser keeps such a copy to itself (older Safari)
  return { c, lost: lost.n };
}
function stageCanvases(st, w, h) { // the way Save clip copies: canvases, clips and images only
  const c = document.createElement('canvas'), sc = $('.rk-screen', st), r0 = sc.getBoundingClientRect(), k = (r0.width || W) / w; let lost = 0;
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#20242c'; g.fillRect(0, 0, w, h);
  for (const x of $$('canvas,video,img', sc)) {
    if (x.classList.contains('rk-onion')) continue;
    const r = x.getBoundingClientRect(), one = document.createElement('canvas');
    try { one.width = one.height = 1; const q = one.getContext('2d'); q.drawImage(x, 0, 0, 1, 1); q.getImageData(0, 0, 1, 1); g.drawImage(x, (r.left - r0.left) / k, (r.top - r0.top) / k, r.width / k, r.height / k); } catch { lost++; }
  }
  return { c, lost: lost + 1 };
}
const MARK_CSS = 'text{text-rendering:geometricPrecision}.rk-num{fill:#fff;font-weight:700;text-anchor:middle;font-family:system-ui,sans-serif}.rk-mlabel,.rk-slabel,.rk-mreply,.rk-mtext{font-family:system-ui,sans-serif;font-weight:600}.rk-mlabel,.rk-slabel,.rk-mreply{fill:#fff;paint-order:stroke;stroke:#000c}';
async function noteShot(gr) {
  const st = $(`.rk-frame[data-opt="${cssEsc(gr.opt)}"] .rk-stage:not(.rk-under)`, els.stages) || $('.rk-stage:not(.rk-under)', els.stages);
  const w = Math.round(cfg.widths ? clamp(W, 640, 1600) : clamp(W, 960, 1600)), s = w / W, h = Math.round(H * s), k = 1 / Math.max(0.5, s);
  let pic;
  try { pic = await stagePixels(st, w, h); } catch (e) { console.warn('review kit: picture copied the simpler way', e); pic = stageCanvases(st, w, h); }
  // the notes, over the picture; a note on a stretch says so at the top
  let row = 0;
  const marks = gr.notes.map(({ m, n }) => (m.kind === 'span' ? spanSvg(m, k, n, row++) : markSvg(m, k, n))).join('');
  const over = await loadImage(svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${W} ${H}"><style>${MARK_CSS}</style>${marks}</svg>`));
  const probe = pic.c.getContext('2d'), o = opt(gr.opt), pad = 18, big = '700 19px system-ui,sans-serif', small = '16px system-ui,sans-serif';
  const wrap = (text, font, room) => { probe.font = font; const lines = [''], fits = (t) => probe.measureText(t).width <= room;
    for (let word of String(text).split(/\s+/)) {
      const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
      if (fits(next)) { lines[lines.length - 1] = next; continue; }
      if (lines.at(-1)) lines.push('');
      while (!fits(word)) { // Japanese, Chinese and Thai have no spaces to break at, nor has a web address
        let lo = 1, hi = word.length; while (lo < hi) { const n = (lo + hi + 1) >> 1; if (fits(word.slice(0, n))) lo = n; else hi = n - 1; }
        const part = cutAt(word, lo) || word.slice(0, lo); lines[lines.length - 1] = part; lines.push(''); word = word.slice(part.length);
      }
      lines[lines.length - 1] = word;
    }
    return lines; };
  const said = gr.notes.map(({ who, m, n }) => ({ color: m.color, n: String(n), lines: wrap(`${who ? `${who}: ` : ''}${m.label || (m.voice ? 'voice note' : colorWord(m.color))}${m.measure ? ` [${measWords(m.measure)}]` : ''}${PRIORITY[m.priority] ? ` (${PRIORITY[m.priority][0].toLowerCase()} priority)` : ''}`, small, w - pad * 2 - 40).map((l) => bidi(l, m.label || who || '')) }));
  const at = [bidi(seenLabel(o)), gr.width && cfg.widths ? widthLabel(gr.width) : '', gr.screen, gr.t != null ? `${gr.t} s${momentOf(gr.t, gr.opt) ? ` (${momentOf(gr.t, gr.opt)})` : ''}` : '', gr.model ? viewWords(gr.model.view) : ''].filter(Boolean).join(' · ');
  const out = document.createElement('canvas');
  out.width = w; out.height = h + pad * 2 + 26 + said.reduce((a, x) => a + x.lines.length * 22 + 6, 0) + 22;
  const g = out.getContext('2d');
  g.fillStyle = '#14171c'; g.fillRect(0, 0, out.width, out.height);
  g.drawImage(pic.c, 0, 0); g.drawImage(over, 0, 0, w, h);
  if (watermarkOn()) { g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); drawWatermark(g, w, h); g.restore(); }
  let y = h + pad + 14;
  g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = big; g.fillText(at, pad, y); y += 28;
  for (const x of said) {
    g.fillStyle = x.color; g.beginPath(); g.arc(pad + 11, y, 11, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 12px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(x.n, pad + 11, y + 0.5); g.textAlign = 'left';
    g.font = small; g.fillStyle = '#e4e7ee';
    for (const l of x.lines) { g.fillText(l, pad + 34, y); y += 22; }
    y += 6;
  }
  g.fillStyle = '#8d95a5'; g.font = '13px system-ui,sans-serif';
  g.fillText(`${bidi(cfg.title)}, round ${cfg.round}${reviewerName() ? `, ${bidi(reviewerName())}` : ''}, ${new Date().toLocaleDateString()}`, pad, y + 2);
  const blob = await new Promise((ok) => out.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('no picture');
  return { blob, lost: pic.lost };
}
// A .zip with the files as they are (pictures are already compressed).
function zipOf(files) {
  const T = zipOf.t ||= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const parts = [], dir = [], d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let at = 0;
  for (const { name, data } of files) {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = T[(crc ^ data[i]) & 255] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const nm = Uint8Array.from(unescape(encodeURIComponent(name)), (c) => c.charCodeAt(0));
    const rec = (central) => {
      const b = new Uint8Array((central ? 46 : 30) + nm.length), v = new DataView(b.buffer);
      let o = 0; const u4 = (x) => { v.setUint32(o, x, true); o += 4; }, u2 = (x) => { v.setUint16(o, x, true); o += 2; };
      u4(central ? 0x02014b50 : 0x04034b50); if (central) u2(20); u2(20); u2(0x800); u2(0); u2(time); u2(day); u4(crc); u4(data.length); u4(data.length); u2(nm.length); u2(0);
      if (central) { u2(0); u2(0); u2(0); u4(0); u4(at); }
      b.set(nm, o);
      return b;
    };
    const head = rec(false);
    dir.push(rec(true)); parts.push(head, data); at += head.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
let shotsBusy = false;
async function notePictures(groups = shotGroups()) { // [{ name, blob }], leaving the page as it was
  shotsBusy = true;
  const was = { cur: S.cur, view: S.view, screen: S.screen, width: S.width, playing: S.playing, time: hasClock() ? loopTime() : null, sect: S.sect, z: S.z, view3: { ...MODEL_VIEW }, tool: S.tool }, files = [];
  let lost = 0, failed = 0;
  try {
    setPlaying(false); S.view = 'single'; S.sect = null; S.z = { k: 1, x: 0, y: 0 }; S.tool = 'look';
    for (const [i, gr] of groups.entries()) {
      S.cur = gr.opt; if (gr.screen) S.screen = gr.screen; if (gr.width && cfg.widths) { S.width = gr.width; sizeStage(); }
      renderAll();
      if (gr.t != null) seek(gr.t);
      await sleep(90); // the stage takes its size, mounts draw their first frame
      if (gr.model) modelGo({ opt: gr.opt, model: gr.model });
      for (const v of $$('.rk-screen video', els.stages)) if (v.seeking || v.readyState < 2) await Promise.race([new Promise((ok) => v.addEventListener('seeked', ok, { once: true })), sleep(900)]);
      toast(`Drawing picture ${i + 1} of ${groups.length}…`, 4000);
      await sleep(90);
      try {
        const { blob, lost: n } = await noteShot(gr);
        lost += n ? 1 : 0;
        const refs = gr.notes.map((x) => (x.who ? `${slug(x.who)}-` : '') + x.n).join('-');
        files.push({ name: `${String(i + 1).padStart(2, '0')}-${slug(seenLabel(opt(gr.opt)))}${gr.t != null ? `-${gr.t}s` : ''}-note-${cutAt(refs, 60)}.png`, blob });
      } catch (e) { console.warn('review kit: picture failed', e); failed++; }
    }
  } finally {
    Object.assign(S, { cur: was.cur, view: was.view, screen: was.screen, ...(cfg.widths ? { width: was.width } : {}), sect: was.sect, z: was.z, tool: was.tool });
    Object.assign(MODEL_VIEW, was.view3); MODEL_SPIN.until = 0;
    renderAll();
    if (was.time != null) seek(was.time);
    if (was.playing) setPlaying(true);
    renderTop();
    shotsBusy = false;
  }
  return { files, lost, failed };
}
async function savePictures() {
  if (shotsBusy) return;
  const groups = shotGroups();
  if (!groups.length) return toast('No notes to draw yet: pin, circle or write on an option first', 4000);
  if (S.rounds || S.duel || S.retest) return toast('Finish comparing first, then save the pictures', 3000);
  const { files, lost, failed } = await notePictures(groups);
  if (!files.length) return toast('This browser won\'t let the page copy its own pictures. Print summary shows your notes on them.', 6000);
  const base = `${cfg.review}-r${cfg.round}${reviewerName() ? '-' + slug(reviewerName()) : ''}`;
  if (files.length === 1) download(`${base}-${files[0].name.slice(3)}`, files[0].blob, 'image/png');
  else {
    const list = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) })));
    if (!blinded()) list.push({ name: 'feedback.txt', data: Uint8Array.from(unescape(encodeURIComponent(digest())), (c) => c.charCodeAt(0)) });
    download(`${base}-pictures.zip`, zipOf(list), 'application/zip');
  }
  const n = `${files.length} picture${files.length > 1 ? 's' : ''}`;
  if (lost) toast(`${n} saved, but part of ${lost === 1 ? 'one' : lost} is missing: this browser keeps some pictures of a page to itself`, 7000);
  else if (failed) toast(`${n} saved; ${failed} could not be made`, 5000);
  else if (!window.claude?.use) { const k = groups.reduce((a, x) => a + x.notes.length, 0); toast(`${n} saved with ${k} note${k > 1 ? 's' : ''} drawn in`, 4000); }
}

/* ---------- toast ---------- */
let toastT = 0, sayT = 0, sayList = [];
// Said by a screen reader when it is done with what it is reading; loud: at once, for what went wrong. Not for what changes while it plays.
function say(msg, loud) {
  if (!msg) return;
  if (loud) { els.alert.textContent = ''; els.alert.textContent = msg; return; }
  sayList.push(msg); clearTimeout(sayT);
  sayT = setTimeout(() => { els.say.textContent = ''; els.say.textContent = sayList.splice(0).join(' '); }, 120);
}
function toast(msg, ms = 3000, act, loud) { // act: [what a button in it says, what it does]
  els.toast.textContent = msg; say(msg, loud);
  els.toast.setAttribute('aria-hidden', String(!act)); // said already; a button in it has to be found
  if (act) { const b = document.createElement('button'); b.textContent = act[0]; b.onclick = (e) => { e.stopPropagation(); els.toast.classList.remove('rk-show'); act[1](); }; els.toast.append(b); }
  els.toast.classList.add('rk-show');
  clearTimeout(toastT);
  toastT = setTimeout(() => els.toast.classList.remove('rk-show'), ms);
}

const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mixHex = (a, b, p) => { const x = rgbOf(a), y = rgbOf(b); return '#' + x.map((v, i) => Math.round(v * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join(''); };
function contrast(a, b) { // WCAG's: 4.5 for words, 3 for the parts of a control
  const [x, y] = [a, b].map((c) => rgbOf(c).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((l, v, i) => l + v * [0.2126, 0.7152, 0.0722][i], 0)).sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function readable(acc, panel, ink) { // the accent as words: as much of it as can still be read on its own tint
  const on = mixHex(acc, mixHex(ink, panel, 0.07), 0.13);
  let p = 1; while (p > 0 && contrast(mixHex(acc, ink, p), on) < 4.7) p -= 0.04;
  return mixHex(acc, ink, Math.max(0, p));
}

// "theme": { "accent": "#e8b64c", "mode": "dark", "stage": "#000", "font": "Inter, sans-serif" }: the page in the game's colors.
function applyTheme(t) {
  if (!t || typeof t !== 'object') return;
  const r = document.documentElement, hex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  if (hex(t.accent)) {
    r.style.setProperty('--rk-acc', t.accent);
    r.style.setProperty('--rk-acc-ink', contrast(t.accent, '#111111') < contrast(t.accent, '#ffffff') ? '#fff' : contrast(t.accent, '#111111') < 4.5 ? '#000' : '#111');
    r.style.setProperty('--rk-acc-t', `light-dark(${readable(t.accent, '#ffffff', '#14171c')},${readable(t.accent, '#1a1d23', '#e9ecf1')})`);
  }
  if (hex(t.stage)) r.style.setProperty('--rk-stage', t.stage);
  if (typeof t.font === 'string' && /^[\w\s,"'-]{1,120}$/.test(t.font)) r.style.setProperty('--rk-font', t.font);
}

/* ---------- styles ---------- */
function injectCSS() {
  const css = document.createElement('style');
  css.id = 'rk-css';
  css.textContent = `
:root{color-scheme:light dark;--rk-bg:light-dark(#eef0f3,#111317);--rk-panel:light-dark(#fff,#1a1d23);--rk-ink:light-dark(#14171c,#e9ecf1);--rk-mute:light-dark(#5d6573,#9aa3b2);--rk-line:light-dark(#d9dde4,#2b3039);--rk-soft:light-dark(#f2f4f7,#22262e);--rk-acc:#5b5bf0;--rk-acc-ink:#fff;--rk-acc-t:light-dark(#4d4dc6,#9495f0);--rk-tint:color-mix(in srgb,var(--rk-acc) 13%,transparent);--rk-hover:color-mix(in srgb,var(--rk-ink) 7%,transparent);--rk-track:color-mix(in srgb,var(--rk-ink) 20%,var(--rk-panel));--rk-pop:0 1px 2px #0002,0 12px 36px #0004;--rk-stage:light-dark(#dfe2e8,#08090b)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
html,body{margin:0;height:100%}
body{background:var(--rk-bg);color:var(--rk-ink);font:14px/1.45 var(--rk-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);overflow:hidden}
template{display:none}
.rk{display:grid;grid-template-rows:auto 1fr;height:100dvh}
.rk,.rk-body{overflow:hidden;overflow:clip} /* clip: nothing inside can scroll the whole page out of place */
.rk *{box-sizing:border-box;min-width:0}
:where(.rk button){font:inherit;color:inherit}
.rk-i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
claude-header.rk-top,.rk-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 12px;min-height:52px;background:var(--rk-panel);border-bottom:1px solid var(--rk-line)}
.rk-title{display:grid;flex:1 1 200px;line-height:1.25}
.rk-livepill{gap:7px;font-weight:600;min-height:36px}.rk-livepill i{width:8px;height:8px;border-radius:50%;background:#ff3b30;animation:rk-pulse 1.6s ease-in-out infinite}.rk-livepill .rk-lcount{position:static;padding:0;background:none;font-size:13px;font-weight:600;color:var(--rk-mute)}@keyframes rk-pulse{50%{opacity:.35}}
/* the bar above the pictures: the question, or while marking the shapes and meanings; then how the pictures are laid out */
.rk-vbar{display:flex;align-items:center;gap:8px;min-height:46px;padding:5px 10px;background:var(--rk-bg);flex:none}
.rk-ask-q{flex:1 1 0;margin:0 4px;font-size:14px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rk-ask-q b{font-weight:650}
.rk-longask:not(.rk-ismarking) .rk-vbar{flex-wrap:wrap;row-gap:6px;padding-top:9px}.rk-longask .rk-ask-q{flex:1 1 100%;-webkit-line-clamp:3}
.rk-ismarking .rk-ask-q{display:none}
.rk-marking{flex:1 1 0;display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none}
.rk-marking>div{display:flex;gap:2px;flex:none}.rk-marking>div+div{padding-left:7px;border-left:1px solid var(--rk-line)}
.rk-marking[data-kind=pin] .rk-shapes{display:none}.rk-marking[data-kind=pin] .rk-means{padding-left:0;border:0}
.rk-marking button{display:flex;align-items:center;justify-content:center;gap:6px;min-width:34px;height:34px;padding:0 7px;border:0;border-radius:8px;background:none;cursor:pointer;font-size:13px}
.rk-marking button:hover{background:var(--rk-hover)}
.rk-marking button[aria-pressed=true]{background:var(--rk-tint);color:var(--rk-acc-t)}
.rk-marking[data-kind=measure]>div:not(.rk-meas),.rk-marking:not([data-kind=measure]) .rk-meas{display:none}
.rk-marking>div.rk-meas{flex:1 1 auto;align-items:center;gap:8px;padding:0;border:0;min-width:0}.rk-meas .rk-btn{border:1px solid var(--rk-line);background:var(--rk-soft);white-space:nowrap;flex:none}.rk-meas .rk-icon{font-size:18px}.rk-meas .rk-btn:disabled{opacity:.5;cursor:default}
.rk-mread{flex:1 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;font-size:13px;line-height:1.3;max-height:36px;overflow:hidden}.rk-mread>i{width:16px;height:16px;border-radius:5px;border:1px solid var(--rk-line)}.rk-mread small{font-size:12px;color:var(--rk-mute)}.rk-mread .rk-low{color:color-mix(in srgb,#e5382e 75%,var(--rk-ink));font-weight:600}
.rk-mhint{color:var(--rk-mute)}
.rk-loupe{position:fixed;z-index:60;width:99px;height:99px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #0008,0 6px 20px #0006;pointer-events:none}
.rk-mm{pointer-events:none}.rk[data-tool=measure] .rk-marks{cursor:crosshair}
.rk-marking .rk-sw i{width:14px;height:14px;border-radius:50%;background:var(--c);flex:none}
.rk-marking .rk-sw[aria-pressed=true]{background:color-mix(in srgb,var(--c) 18%,transparent);color:inherit;font-weight:600}
.rk-marking .rk-sw[aria-pressed=true] i{box-shadow:0 0 0 2px var(--rk-bg),0 0 0 4px var(--c)}
.rk-viewb,.rk-moreb,.rk-railview{position:relative}.rk-aided .rk-viewb::after,.rk-aided .rk-railview::after{content:"";position:absolute;top:5px;right:5px;width:8px;height:8px;border-radius:50%;background:var(--rk-acc);box-shadow:0 0 0 2px var(--rk-panel)}
.rk-fly{position:fixed;z-index:60;width:max-content;min-width:230px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);overflow:auto;padding:6px;background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:12px;box-shadow:var(--rk-pop)}
.rk-fly hr{border:0;border-top:1px solid var(--rk-line);margin:6px 4px}
.rk-fly>button{display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:6px 10px;border:0;border-radius:8px;background:none;text-align:left;cursor:pointer;font-size:13.5px}
.rk-fly>button:hover,.rk-fly>button:focus-visible{background:var(--rk-hover)}.rk-fly>button .rk-i{color:var(--rk-mute)}.rk-fly>button span{flex:1}.rk-fly>button small{color:var(--rk-mute)}
.rk-fly>button[aria-pressed=true] .rk-i{color:var(--rk-acc-t)}.rk-fly>button[aria-pressed=true] span::after{content:"on";margin-left:8px;padding:1px 7px;border-radius:99px;background:var(--rk-tint);color:var(--rk-acc-t);font-size:11px;font-weight:600}
.rk-flyviews:empty{display:none}.rk-flyviews{display:grid;gap:8px;padding:4px 4px 8px;margin-bottom:6px;border-bottom:1px solid var(--rk-line)}
.rk-flytheme{display:flex;align-items:center;gap:2px;padding:4px 10px;font-size:13.5px}.rk-flytheme span{flex:1;margin-right:12px}.rk-flytheme button{border:0;background:none;border-radius:7px;padding:5px 9px;font-size:12.5px;cursor:pointer}.rk-flytheme button:hover{background:var(--rk-hover)}.rk-flytheme button[aria-pressed=true]{background:var(--rk-tint);color:var(--rk-acc-t);font-weight:600}
.rk-menu .rk-menuback{display:flex;align-items:center;gap:4px;color:var(--rk-mute);font-size:12.5px;padding:6px 8px}.rk-menuback .rk-i{width:15px;height:15px}
.rk-title b{font-size:15px;font-weight:650;letter-spacing:-.005em}.rk-title span{color:var(--rk-mute);font-size:13px}
@media (min-width:761px){
  claude-header.rk-top,.rk-top{flex-wrap:nowrap}
  .rk-title{flex:1 1 180px;min-width:150px}
  .rk-title b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .rk-title span{display:none} /* the question is above the pictures */
  .rk-top>*:not(.rk-title):not(.rk-tabs){flex:none}
}
.rk-tabs{display:flex;gap:4px;overflow-x:auto;flex:0 1 auto;scrollbar-width:thin}
.rk-tabs button{display:flex;align-items:center;gap:7px;padding:6px 11px;border:1px solid transparent;border-radius:9px;background:none;cursor:pointer;white-space:nowrap;min-height:36px}
.rk-tabs button:hover{background:var(--rk-hover)}
.rk-tabs button[aria-selected=true]{background:var(--rk-tint);color:var(--rk-acc-t);border-color:var(--rk-acc);font-weight:600}
.rk-tabs kbd{font:11px/1 ui-monospace,monospace;opacity:.6}
.rk-tabs button{min-width:0;flex:0 1 auto}.rk-tabs button>*{flex:none}
.rk-tabmeasure .rk-tabs button{flex:none}
.rk-top.rk-tabrow{flex-wrap:wrap}.rk-tabrow .rk-tabs{order:5;flex:1 1 100%}
.rk-tabs button>span{flex:0 1 auto;min-width:3ch;overflow:hidden;text-overflow:ellipsis}
.rk-tabs [aria-selected=true] .rk-badge{background:none;box-shadow:inset 0 0 0 1px currentColor;color:inherit}
.rk-v-grid .rk-hold[data-holdwas] span{display:none}
.rk-tabdots .rk-tabs .rk-badge{width:8px;height:8px;padding:0;border-radius:50%;font-size:0;background:var(--rk-acc)}
.rk-tabs [aria-selected=true] kbd{background:transparent;border-color:currentColor;color:inherit;opacity:.85}
.rk-tabs small{font-size:10px;letter-spacing:-1px;color:light-dark(#b97f00,#f5b400)}
.rk-pickdot{width:8px;height:8px;border-radius:50%;background:#34c759;box-shadow:0 0 0 2px var(--rk-panel)}
.rk-badge{font-style:normal;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:1px 5px;border-radius:6px;background:color-mix(in srgb,var(--rk-acc) 12%,transparent);color:var(--rk-acc-t)}
.rk-was{display:block;font-size:11px;color:var(--rk-acc-t);font-weight:500}
.rk-changes{margin:6px 0;padding-left:18px;display:grid;gap:4px}
.rk-changes li{line-height:1.4}
.rk-sec.rk-since:not(.rk-plain){border-left:3px solid var(--rk-acc);padding-left:12px}
.rk-votes,.rk-olist,.rk-omarks{list-style:none;margin:6px 0;padding:0;display:grid;gap:4px}
.rk-votes li{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;min-height:28px;padding:0 8px;margin:0 -8px;border-radius:7px}.rk-votes li.rk-cur{background:var(--rk-soft)}.rk-votes .rk-link{font-weight:600;color:var(--rk-ink);min-height:28px}.rk-votes .rk-link:hover{color:var(--rk-acc-t)}.rk-votes span{color:var(--rk-mute)}
.rk-olist{gap:10px}.rk-olist>li{border:1px solid var(--rk-line);border-radius:10px;padding:8px}
.rk-ohead{display:flex;align-items:center;gap:8px}.rk-ohead span{flex:1;color:var(--rk-mute);font-size:13px}
.rk-ohead i,.rk-omarks i{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:10px;background:var(--rk-soft);font-style:normal;font-size:12px;font-weight:600}
.rk-omarks li{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px}
.rk-thread{grid-column:2/-1;flex-basis:100%;display:grid;gap:3px;margin:0 0 2px;padding-left:8px;border-left:2px solid var(--rk-line);min-width:0}.rk-treply{display:flex;gap:6px;align-items:flex-start;margin:0;font-size:12px;min-width:0}.rk-treply span{flex:1;min-width:0;overflow-wrap:anywhere}.rk-thread .rk-treply i{display:inline-grid;place-items:center;min-width:18px;width:18px;height:18px;border-radius:9px;background:var(--rk-soft);font-style:normal;font-size:11px;font-weight:600}.rk-treply .rk-x{margin-left:auto}.rk-at{color:var(--rk-acc-t);font-weight:600}.rk-priv{opacity:.92}.rk-priv>b svg{width:13px;height:13px;color:var(--rk-mute)}.rk-privnote{grid-column:2/-1;margin:0;font-size:11px;color:var(--rk-mute)}.rk-privbtn[aria-pressed=true]{border-color:var(--rk-ink);font-weight:600}.rk-privbtn svg{width:13px;height:13px;margin-right:4px;vertical-align:-2px}.rk-alist{list-style:none;margin:6px 0;padding:0;display:grid;gap:4px}.rk-alist li{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center;font-size:13px;min-width:0}.rk-alist i{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:10px;background:var(--rk-soft);font-style:normal;font-size:12px;font-weight:600}.rk-alist b{max-width:calc(100% - 110px)}.rk-alist small{flex:1 1 84px;color:var(--rk-mute);font-size:12px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rk-apill{padding:0 7px;border-radius:9px;font-size:11px;line-height:18px;font-weight:600;white-space:nowrap;background:var(--rk-soft)}.rk-apill.rk-apr-approved{color:#1f9d4c;background:color-mix(in srgb,#1f9d4c 14%,transparent)}.rk-apill.rk-apr-approved-with-changes{color:#c27c00;background:color-mix(in srgb,#c27c00 14%,transparent)}.rk-apill.rk-apr-changes-required{color:#e0352b;background:color-mix(in srgb,#e0352b 14%,transparent)}.rk-apill.rk-wait{color:var(--rk-mute);background:transparent;border:1px dashed var(--rk-line)}.rk-new{display:inline-block;padding:0 5px;border-radius:8px;background:var(--rk-acc);color:#fff;font-size:10px;font-weight:700;line-height:16px;letter-spacing:.02em;vertical-align:1px}.rk-newline{margin:0 0 6px}.rk-thread.rk-hl{border-left-color:var(--rk-acc);background:color-mix(in srgb,var(--rk-acc) 12%,transparent);border-radius:0 6px 6px 0}.rk-for{font-weight:600}.rk-tasg{display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:12px}.rk-tasg small{color:var(--rk-mute)}.rk-tasg .rk-chip[aria-pressed=true]{border-color:var(--rk-acc);font-weight:600}.rk-forme{margin:0 0 6px}.rk-rxs{display:inline-flex;gap:3px;flex-wrap:wrap}.rk-rx{border:1px solid var(--rk-line);background:var(--rk-bg);color:var(--rk-ink);border-radius:11px;min-height:22px;padding:0 6px;font-size:12px;line-height:20px;cursor:pointer}.rk-rx small{margin-left:3px;font-size:11px;color:var(--rk-mute)}.rk-rx[aria-pressed=true]{border-color:var(--rk-acc);background:color-mix(in srgb,var(--rk-acc) 16%,transparent)}.rk-rxmore{color:var(--rk-mute)}.rk-tres{margin:0;font-size:12px;color:var(--rk-mute)}.rk-mres{display:inline-flex;gap:4px;align-items:center;font-size:12px;color:var(--rk-mute)}.rk-tacts{margin:0;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px}.rk-tin{width:100%;font-size:12px!important;padding:4px 6px!important}.rk-omarks i{min-width:10px;width:10px;height:10px}
.rk-onote{margin:6px 0 0;font-size:13px}
.rk-othermark{opacity:.6}.rk-resolved{opacity:.28}.rk-othermark.rk-resolved{opacity:.22}
.rk-lastlist{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:10px}
.rk-lastlist li{display:grid;grid-template-columns:22px minmax(0,1fr);gap:9px;align-items:start}
.rk-last .rk-lastlist p{margin:0}.rk-lastlist .rk-lsaid{line-height:22px}.rk-lastlist li+li{border-top:1px solid var(--rk-line);padding-top:10px}
.rk-lsaid{font-weight:550;overflow-wrap:anywhere}.rk-lans{font-size:13px;overflow-wrap:anywhere}.rk-last .rk-lastlist .rk-lans{margin-top:4px}
.rk-lastlist [data-st=question] .rk-lans{padding:6px 9px;border-radius:8px;background:color-mix(in srgb,#ffb020 16%,transparent)}
.rk-lastlist li.rk-settled{grid-template-columns:22px minmax(0,1fr) auto;align-items:center}.rk-settled p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rk-mute)}
.rk-lastlist li.rk-lastnow{margin:0 -8px;padding:10px 8px;border-radius:9px;background:var(--rk-tint);border-color:transparent}
.rk-last h4,.rk-hist h4{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.rk-last h4 small{display:inline-flex;align-items:center;gap:4px;font-weight:500;font-size:12px;color:var(--rk-mute)}.rk-last h4 .rk-i{width:14px;height:14px;color:#1f9d4c}
.rk-lastdo{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 12px;margin:8px 0 10px}
.rk-btn.rk-tinted{background:var(--rk-tint);color:var(--rk-acc-t);border-color:transparent;font-weight:600}
.rk-foldbox summary,.rk-mfilter summary{display:flex;align-items:center;gap:6px;min-height:28px;cursor:pointer;list-style:none;font-size:13px;font-weight:650}.rk-foldbox summary::-webkit-details-marker,.rk-mfilter summary::-webkit-details-marker{display:none}.rk-foldbox summary .rk-i{width:16px;height:16px;margin-left:-3px;color:var(--rk-mute);transform:rotate(-90deg);transition:transform .12s}.rk-foldbox[open] summary .rk-i{transform:none}.rk-foldbox summary small{min-width:20px;padding:0 6px;border-radius:9px;background:var(--rk-soft);color:var(--rk-mute);font-size:12px;font-weight:600;line-height:20px;text-align:center}.rk-hist .rk-foldbox summary{font-weight:500;color:var(--rk-mute)}
.rk-jump{display:flex;align-items:center;gap:8px;width:100%;min-height:36px;margin:8px 0 2px;padding:6px 10px;border:0;border-radius:9px;background:var(--rk-tint);color:var(--rk-acc-t);font-size:13px;text-align:start;cursor:pointer}.rk-jump span{flex:1;min-width:0}.rk-jump .rk-i{width:16px;height:16px;flex:none}
.rk-cdot{display:inline-block;width:11px;height:11px;margin-right:5px;border-radius:3px;vertical-align:-1px;box-shadow:0 0 0 1px #0004}
.rk-lastlist input{width:100%;margin-top:6px;padding:6px 8px;border:1px solid var(--rk-line);border-radius:8px;background:var(--rk-soft);color:inherit;font:inherit}
.rk-st{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--c);color:#fff;font-style:normal;font-weight:700;font-size:13px}
.rk-verdict{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:7px}.rk-verdict .rk-link{min-height:28px;font-size:13px}
.rk-lastlist .rk-chip{min-height:28px;padding:3px 11px}.rk-lastlist .rk-chip[aria-pressed=true]{background:var(--rk-tint);color:var(--rk-acc-t);border-color:var(--rk-acc);font-weight:600}
label.rk-row.rk-showlast{display:flex;flex-direction:row-reverse;justify-content:flex-end;gap:7px;margin:4px 0;min-height:28px;cursor:pointer}
.rk-lastmark text{fill:#fff}
.rk-newline .rk-new,.rk-omarks .rk-new{background:var(--rk-tint);color:var(--rk-acc-t);font-size:11px}.rk-newline>.rk-link,.rk-oaway .rk-link{display:inline;text-align:start}.rk-newdo{display:flex;flex-wrap:wrap;gap:0 14px}.rk-newdo .rk-link{min-height:28px}
.rk-mfilter{display:block}.rk-mfilter summary{font-weight:500;color:var(--rk-mute);font-size:12px}.rk-mfilter summary small{color:var(--rk-acc-t)}.rk-mfilter>div{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;padding-top:4px}
.rk-alist li{min-height:26px}.rk-alist li>b{font-weight:600}.rk-ohead span span{flex:none}.rk-oaway{margin-top:6px}
.rk-hist p{margin:5px 0}.rk-hist h4 small{font-weight:400;font-size:12px;color:var(--rk-mute)}.rk-sec.rk-hist h4{font-size:14px;margin-bottom:4px}.rk-hpick{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.rk-hpick small{color:var(--rk-mute)}.rk-hstar{white-space:nowrap}.rk-hsee{display:inline-flex;align-items:center;gap:6px;min-height:28px;font-size:13px}.rk-hsee .rk-i{width:15px;height:15px}
.rk-who input{width:100%}.rk-row.rk-setup{display:flex;flex-wrap:wrap;align-items:flex-start;gap:2px 8px;margin-bottom:8px}.rk-setup input{flex:none;width:auto;margin:0}.rk-setup span{display:flex;align-items:center;gap:6px;white-space:nowrap}.rk-setup small{flex:1 1 200px;min-width:0;color:var(--rk-mute);font-size:11px;line-height:1.35}
.rk-off{display:none!important}
.rk-panels{position:absolute;inset:0;display:grid;gap:min(16px,8%);padding:min(20px,10%);grid-auto-rows:minmax(0,1fr);background:var(--page-bg,#14171d);color:var(--page-ink,#e9ecf1);font:16px system-ui,sans-serif}
.rk-prpage{padding:0;gap:0}.rk-prpage>.rk-p{border-radius:0}
.rk-p{position:relative;display:flex;flex-direction:column;min-height:0;border-radius:min(12px,6%);background:#ffffff0a;overflow:hidden}
.rk-p h3{margin:0;padding:10px 14px 0;font-size:14px;font-weight:600;opacity:.75}
.rk-p-body{position:relative;flex:1;min-height:0;padding:10px 14px}
.rk-p-image .rk-p-body,.rk-p-video .rk-p-body,.rk-p-particles .rk-p-body,.rk-p-sequence .rk-p-body,.rk-p-map .rk-p-body{padding:0}
.rk-seq{position:absolute;inset:0;display:flex;flex-direction:column;background:#000}
.rk-seq-screen{position:relative;flex:1;min-height:0;overflow:hidden}
.rk-seq-layer{position:absolute;inset:0;display:grid;place-items:center;background-size:cover;background-position:center;text-align:center;padding:16px}
.rk-seq-layer b{font-size:clamp(14px,3vw,28px);font-weight:600;opacity:.85;max-width:80%}
.rk-seq-say{position:absolute;left:8%;right:8%;bottom:8%;margin:0;text-align:center;font-size:clamp(13px,2.2vw,22px);color:#fff;text-shadow:0 1px 3px #000,0 0 8px #000}
.rk-seq-tag{position:absolute;top:8px;left:10px;font:12px ui-monospace,monospace;color:#fffa;background:#0008;padding:2px 6px;border-radius:6px}
.rk-seq-strip{position:relative;display:flex;gap:2px;height:44px;padding:4px;background:#0b0d12}
.rk-seq-beat{all:unset;box-sizing:border-box;min-width:0;display:flex;flex-direction:column;justify-content:center;padding:2px 6px;border-radius:5px;background:#ffffff14;font-size:11px;overflow:hidden;white-space:nowrap;cursor:pointer}
.rk-seq-beat b{overflow:hidden;text-overflow:ellipsis;font-weight:600}
.rk-seq-beat small{opacity:.7}
.rk-seq-beat.rk-on{background:color-mix(in srgb,var(--rk-acc) 45%,transparent)}
.rk-seq-fast{box-shadow:inset 0 -3px 0 #f2994a}
.rk-seq-head{position:absolute;top:0;bottom:0;width:2px;background:#fff;pointer-events:none}
.rk-dlg{position:absolute;inset:0;display:flex;flex-direction:column;background:#000}
.rk-dlg-scene{position:relative;flex:1;min-height:0;overflow:hidden;background-size:cover;background-position:center}
.rk-dlg-fit{position:absolute;left:50%;bottom:6%;width:0;display:flex;justify-content:center;transform-origin:50% 100%}
.rk-dlg-box{flex:none;box-sizing:border-box;display:flex;align-items:flex-start;line-height:1.35;box-shadow:0 6px 24px #0008;text-align:left}
.rk-dlg-face{flex:none;width:3em;height:3em;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:700;color:#0009;font-size:1em}
.rk-dlg-body{position:relative;flex:1;min-width:0}
.rk-dlg-who{display:block;font-size:.75em;letter-spacing:.02em;margin-bottom:.15em}
.rk-dlg-say{margin:0;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}
.rk-dlg-more{position:absolute;right:0;bottom:-.2em;font-size:.6em;animation:rk-blink 1s steps(2) infinite}
.rk-dlg-cutb{position:absolute;right:0;top:-.1em;font-size:.55em;padding:.1em .5em;border-radius:1em;background:#eb5757;color:#fff}
.rk-dlg-probe{position:absolute;visibility:hidden;left:-9999px;top:0;margin:0;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere}
.rk-dlg-cutl{box-shadow:inset 0 -3px 0 #eb5757}
.rk-dlg-paged{box-shadow:inset 0 -3px 0 var(--rk-acc)}
.rk-dlg-elsewhere{box-shadow:inset 0 -3px 0 #eb575766}
.rk-dlg-cutl.rk-seq-fast,.rk-dlg-paged.rk-seq-fast{box-shadow:inset 0 -3px 0 #f2994a,inset 0 -6px 0 #eb5757}
.rk-dlg [hidden]{display:none}
.rk-dlg-langs{position:absolute;top:6px;right:8px;display:flex;gap:2px;z-index:1}
.rk-dlg-langs button{all:unset;cursor:pointer;font:600 11px ui-monospace,monospace;padding:4px 7px;border-radius:6px;background:#000a;color:#fffc}
.rk-dlg-langs button[aria-pressed="true"]{background:var(--rk-acc);color:#000}
.rk-dlg-langs .rk-dlg-over{box-shadow:inset 0 -2px 0 #eb5757}
.rk-dlg-langs button:focus-visible{outline:2px solid var(--rk-acc)}
@keyframes rk-blink{50%{opacity:0}}
.rk-spr{display:flex;flex-direction:column;height:100%;min-height:160px}
.rk-spr canvas{flex:1;min-height:0;width:100%;display:block;image-rendering:pixelated}
.rk-spr-strip{display:flex;gap:2px;height:40px;padding:4px;background:#0b0d12}
.rk-spr-cell{all:unset;box-sizing:border-box;min-width:0;display:flex;align-items:center;gap:4px;padding:2px 4px;border-radius:5px;background:#ffffff14;font-size:11px;overflow:hidden;white-space:nowrap;cursor:pointer}
.rk-spr-cell i{flex:none;width:28px;height:28px;image-rendering:pixelated;background-repeat:no-repeat}
.rk-spr-cell small{opacity:.7}
.rk-spr-cell.rk-on{background:#ffffff38;box-shadow:inset 0 0 0 1px #fff8}
.rk-spr-bad{background:#e0505055}
.rk-shk{display:flex;flex-direction:column;height:100%;min-height:160px}
.rk-shk-scene{position:relative;flex:1;min-height:0;overflow:hidden;background:#11141a}
.rk-shk-pic{position:absolute;inset:0;background:center/cover no-repeat;will-change:transform}
.rk-shk-stand{background:repeating-linear-gradient(0deg,#ffffff10 0 1px,transparent 1px 40px),repeating-linear-gradient(90deg,#ffffff10 0 1px,transparent 1px 40px),radial-gradient(circle at 50% 60%,#3b4252,#161a22 70%)}
.rk-shk-ring{position:absolute;left:50%;top:55%;width:40%;aspect-ratio:1;border:3px solid #fff;border-radius:50%;opacity:0;pointer-events:none}
.rk-shk-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.rk-trn>div{position:absolute;inset:0;background:center/cover no-repeat;display:grid;place-items:center;will-change:transform,opacity}
.rk-trn>div b{font:700 15px system-ui,sans-serif;color:#fff;background:#0008;border-radius:6px;padding:2px 9px;opacity:0}
.rk-trn>div.rk-trn-stand b{opacity:1;font-size:40px;background:none}
.rk-trn-a.rk-trn-stand{background:radial-gradient(circle at 30% 40%,#3e6f5a,#13221c 75%)}
.rk-trn-b.rk-trn-stand{background:radial-gradient(circle at 70% 40%,#6a4f86,#1d1528 75%)}
.rk-pad{display:flex;flex-direction:column;height:100%;min-height:200px;background:#11141a}
.rk-pad svg{flex:1;min-height:0;width:100%}
.rk-pad-body{fill:#2a2f3a;stroke:#3d4452;stroke-width:2}
.rk-pad-btn{fill:#1b1f27;stroke:#4a5263;stroke-width:1.5}.rk-pad-used{fill:#3a3f6e;stroke:#8f8cff}.rk-pad-bad{fill:#5a2530;stroke:#ff6b81}
.rk-pad-glyph{font:600 10px system-ui,sans-serif;fill:#e6e8ee;text-anchor:middle;pointer-events:none}
.rk-pad-lead{stroke:#8f8cff88;stroke-width:1;fill:none}
.rk-pad-lbl{font:600 14px system-ui,sans-serif;fill:#e6e8ee}.rk-pad-warn{fill:#ff8a9a}
.rk-pad-bar{display:flex;align-items:center;gap:8px;background:#0b0d12;flex-wrap:wrap}
.rk-pad-kind{display:flex;gap:2px;padding:4px 0 4px 8px}
.rk-pad-kind button{font:inherit;font-size:11px;padding:2px 7px;border-radius:6px;border:1px solid #3d4452;background:none;color:#c9ccd6;cursor:pointer}
.rk-pad-kind button[aria-pressed=true]{background:#3a3f6e;color:#fff;border-color:#8f8cff}
.rk-pad-bar .rk-seq-info{flex:1;background:none}
.rk-mtr{position:absolute;left:4%;top:7%;display:flex;align-items:center;gap:8px}
.rk-mtr-bar{position:relative;overflow:hidden;box-sizing:content-box}
.rk-mtr-bar>i{position:absolute;left:0;top:0;bottom:0;width:100%}
.rk-mtr-flash{background:#fff;opacity:0}
.rk-mtr-num{font:700 12px system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000}
.rk-dmg-layer{position:absolute;left:50%;top:48%;width:0;height:0;pointer-events:none}
.rk-dmg-layer b{position:absolute;left:0;top:0;font-family:system-ui,sans-serif;font-weight:800;white-space:nowrap;will-change:transform,opacity}
.rk-dmg-at{position:absolute;left:50%;top:48%;width:10px;height:10px;margin:-5px;border-radius:50%;background:#ff6b81;box-shadow:0 0 0 4px #ff6b8144}
.rk-cam{position:absolute;inset:0;width:100%;height:100%}
.rk-trn-cover{position:absolute;inset:0;pointer-events:none}
.rk-shk-graph{position:relative;height:40px;background:#0b0d12}
.rk-shk-graph svg{position:absolute;inset:0;width:100%;height:100%}
.rk-shk-graph path{fill:none;stroke:#8ab4ff;stroke-width:1.5;vector-effect:non-scaling-stroke}
.rk-ico{display:grid;gap:6px 10px;align-items:center;justify-items:center;font-size:12px}
.rk-ico>b{font-weight:600;opacity:.75}
.rk-ico>span{justify-self:end;opacity:.75;max-width:9em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rk-ico-cell{display:grid;place-items:center;padding:8px;border-radius:8px}
.rk-ico[data-pixel] img{image-rendering:pixelated}
.rk-lbl{display:flex;flex-direction:column;gap:6px;height:100%}
.rk-lbl-row{position:relative;flex:1;min-height:56px;display:flex;align-items:center;justify-content:center;border-radius:8px;overflow:hidden;padding:8px 12px}
.rk-lbl-row>span{padding:4px 10px;border-radius:6px;paint-order:stroke fill;text-align:center;line-height:1.2}
.rk-lbl-row>small{position:absolute;left:8px;top:6px;font-size:11px;padding:1px 6px;border-radius:4px;background:#000a;color:#fff}
.rk-lbl-row>b{position:absolute;right:8px;bottom:6px;font-size:11px;padding:1px 6px;border-radius:4px;background:#000a;color:#fff;font-weight:600}
.rk-seq-info,.rk-map-info{padding:4px 10px;font-size:12px;opacity:.8;background:#0b0d12}
.rk-map{position:absolute;inset:0;display:flex;flex-direction:column}
.rk-map canvas{flex:1;min-height:0;width:100%}
.rk-map-legend{display:flex;flex-wrap:wrap;gap:4px 12px;padding:4px 10px 8px;font-size:12px;opacity:.8}
.rk-map-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}
.rk-model{position:absolute;inset:0;display:flex;flex-direction:column;user-select:none;-webkit-user-select:none}.rk-model canvas{flex:1;width:100%;min-height:0;display:block;cursor:grab;touch-action:none}.rk-model canvas:active{cursor:grabbing}
.rk-m3dot,.rk-away>.rk-mark,.rk-away>.rk-othermark,.rk-away>.rk-resolved{display:none}.rk-away>.rk-m3dot{display:inline}.rk-behind{opacity:.32}
.rk-sound{position:absolute;inset:0;display:flex;flex-direction:column;gap:6px;user-select:none;-webkit-user-select:none;--z:1}.rk-sound canvas{flex:1;min-height:0;width:100%;height:0;touch-action:pan-y;cursor:pointer;background:#ffffff08;border-radius:8px}
.rk-sound-head{display:flex;align-items:center;gap:10px;font-size:calc(14px*var(--z))}.rk-sound-match{margin-left:auto;font:inherit;font-size:calc(12px*var(--z));color:inherit;background:#ffffff14;border:1px solid #ffffff2e;border-radius:99px;padding:.3em .9em;cursor:pointer}.rk-sound-match[aria-pressed=true]{background:var(--rk-acc);border-color:var(--rk-acc);color:#fff}
.rk-sound-info{font-size:calc(13px*var(--z));opacity:.85}.rk-sound-info em{color:#ff8b7e;font-style:normal}
.rk-lut{position:absolute;inset:0;background:#000;display:grid;place-items:center;overflow:hidden}.rk-lut canvas{width:100%;height:100%;object-fit:contain}.rk-lut-info{position:absolute;left:0;right:0;bottom:0;padding:.35em .8em .6em;font-size:13px;line-height:1.25;color:#fff;background:linear-gradient(transparent,#000a 45%);pointer-events:none}
.rk-model-info{position:absolute;left:0;right:0;bottom:0;padding:.35em .8em .7em;font-size:13px;line-height:1.25;color:#fff;background:linear-gradient(transparent,#0009 45%);pointer-events:none}
.rk-music{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;padding:10px 14px}
.rk-music-head{all:unset;cursor:pointer;display:flex;flex-direction:column;gap:2px}
.rk-music-head small{opacity:.7;font-size:12px}
.rk-music-grid{flex:1;display:flex;flex-direction:column;gap:4px;min-height:0}
.rk-music-row{flex:1;display:grid;grid-template-columns:52px repeat(16,1fr);gap:2px;align-items:stretch;font-size:11px}
.rk-music-row span{align-self:center;opacity:.7}
.rk-music-row i{border-radius:3px;background:#ffffff0d}
.rk-music-row i:nth-of-type(4n+1){background:#ffffff18}
.rk-music-row i.rk-hit{background:color-mix(in srgb,var(--rk-acc) 70%,transparent)}
.rk-music-row i.rk-now{outline:1px solid #fff}
.rk-music-row.rk-off{opacity:.3}
.rk-p-img{width:100%;height:100%;display:block}
.rk-p-fill{position:absolute;inset:0}
.rk-p-curve .rk-p-fill{inset:10px 14px}
.rk-p-list{display:flex;flex-direction:column;gap:8px}
.rk-p-item{padding:8px 12px;border-radius:8px;background:#ffffff14}
.rk-p-row{display:flex;flex-wrap:wrap;gap:10px;height:100%}
.rk-p-row>[data-block=sfx]{flex:1 1 140px;min-height:80px}
.rk-p-text{margin:0;font-size:1.4em;font-weight:600;overflow-wrap:break-word;unicode-bidi:plaintext}
.rk-p-body[data-nopic]:after{content:attr(data-nopic);position:absolute;inset:0;display:grid;place-content:center;padding:12px;text-align:center;font:600 max(12px,1.1em)/1.4 system-ui,sans-serif;color:#ffb4ab;background:#1d2027;overflow-wrap:anywhere}
.rk-p-sw{display:flex;flex-direction:column;gap:6px;width:96px;font-size:12px}
.rk-p-sw i{display:block;height:64px;border-radius:10px;border:1px solid #fff3}

.rk-screens{display:flex;gap:4px;align-items:center;padding:6px 10px;overflow-x:auto;border-bottom:1px solid var(--rk-line);background:var(--rk-panel);font-size:13px}
.rk-screens[hidden]{display:none}
.rk-setbar{gap:6px}.rk-setbar button{display:inline-flex;align-items:center;gap:6px;min-height:32px;flex:none}.rk-setbar button:disabled{opacity:.35;cursor:default}.rk-setbar .rk-i{width:15px;height:15px}
.rk-setbar .rk-setname{color:inherit;margin:0 auto 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto;min-width:90px}.rk-setname small,.rk-setn{color:var(--rk-mute);font-size:12px}
.rk-setn{white-space:nowrap;font-weight:600;margin-left:auto;padding-left:6px;flex:none}.rk-setv+.rk-setn{margin-left:0}.rk-setn[data-over],.rk-setsec [data-over]{color:#e0352b}
.rk-setbar .rk-setv[aria-pressed=true]{background:color-mix(in srgb,var(--c) 22%,var(--rk-panel));border-color:var(--c);color:inherit;font-weight:600}
.rk-stages.rk-sheet{grid-template-columns:repeat(auto-fill,minmax(180px,1fr));grid-auto-rows:max-content;align-content:start;gap:12px;padding-top:4px}
.rk-sheet h3{grid-column:1/-1;margin:6px 0 -4px;font-size:14px}.rk-setempty{grid-column:1/-1;color:var(--rk-mute);margin:8px 2px}
.rk-lone .rk-fhead{display:none}.rk-lone .rk-frame{grid-template-rows:minmax(0,1fr)}
.rk-cell{display:grid;border:1px solid var(--rk-line);border-radius:10px;background:var(--rk-panel);overflow:hidden;content-visibility:auto;contain-intrinsic-size:auto 200px auto 190px}
.rk-cell[data-on]{border-color:var(--rk-acc);box-shadow:0 0 0 1px var(--rk-acc)}
.rk-cpic{position:relative;border:0;padding:0;background:var(--rk-stage);aspect-ratio:4/3;cursor:pointer;display:block;width:100%;overflow:hidden}.rk-cpic:focus-visible{outline:3px solid var(--rk-acc);outline-offset:-3px}
.rk-cpic img{width:100%;height:100%;object-fit:contain;display:block}.rk-cpic img[data-long]{object-fit:cover;object-position:top}
.rk-cv{position:absolute;left:8px;top:8px;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-weight:700;font-size:16px;line-height:1;background:var(--c);color:#111;box-shadow:0 0 0 2px #fff}
.rk-cn{position:absolute;right:8px;top:8px;min-width:22px;padding:2px 6px;border-radius:11px;background:#111c;color:#fff;font-size:12px}
.rk-cname{display:flex;align-items:center;gap:6px;padding:7px 9px 5px;font-size:12px;min-height:30px}.rk-cname span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rk-cname small{color:var(--rk-mute);flex:none}
.rk-cbar{display:flex;gap:5px;padding:0 8px 8px}
.rk-cbar button{flex:1;height:30px;border-radius:8px;border:1px solid var(--rk-line);background:none;cursor:pointer;font-weight:700;padding:0}.rk-cbar button:hover{border-color:var(--c)}.rk-cbar button[aria-pressed=true]{background:color-mix(in srgb,var(--c) 30%,var(--rk-panel));border-color:var(--c)}
.rk-csaid{font-style:normal;font-weight:700;font-size:11px;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;border:2px solid var(--c);flex:none}
.rk-setpic{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;object-position:top left;display:block}.rk-setnone{position:absolute;inset:0;display:grid;place-items:center;margin:0;font-size:28px;color:#888;background:repeating-linear-gradient(45deg,#8881 0 12px,#0000 12px 24px)}
.rk-checks h4 small{font-weight:400;color:var(--rk-mute);margin-left:4px}.rk-ckbar{display:flex;gap:2px;margin:0 0 10px}.rk-ckbar i{flex:1;height:4px;border-radius:2px;background:var(--rk-line)}
.rk-cklist{list-style:none;margin:0;padding:0;display:grid;gap:12px}.rk-cklist li{min-width:0;overflow-wrap:anywhere}.rk-cklist p{margin:0 0 5px;line-height:1.35}.rk-cklist .rk-ckgroup{font-weight:650;font-size:13px;margin-top:4px;padding-bottom:3px;border-bottom:1px solid var(--rk-line)}
.rk-ckneed{font-size:11px;font-weight:600;padding:0 6px;border-radius:8px;background:var(--rk-soft);border:1px solid var(--rk-line);white-space:nowrap}.rk-cklist p small{color:var(--rk-mute)}.rk-cklist p .rk-link{white-space:nowrap}
.rk-ckb{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.rk-ckb button:not(.rk-link){border:1px solid var(--rk-line);background:var(--rk-soft);border-radius:8px;padding:3px 10px;min-height:28px;cursor:pointer;font-size:12.5px;white-space:nowrap}.rk-ckb button:not(.rk-link):hover{border-color:var(--c)}.rk-ckb button[aria-pressed=true]{background:color-mix(in srgb,var(--c) 20%,var(--rk-panel));border-color:var(--c);font-weight:600}.rk-ckb .rk-link{font-size:12.5px;padding:4px 2px}
.rk-cklist input{width:100%;margin-top:6px;padding:6px 8px;border:1px solid var(--rk-line);border-radius:8px;background:var(--rk-soft);color:inherit;font:inherit}.rk-cklist .rk-reply{margin-bottom:6px}
.rk-ckask{border:1px solid var(--rk-acc);background:var(--rk-tint);border-radius:10px;padding:10px 12px;margin:0 0 12px}.rk-ckask p{margin:0 0 8px}.rk-ckrest{margin-top:12px}.rk-ckrest summary{cursor:pointer;font-size:13px}.rk-ckrest .rk-cklist{margin-top:10px}
.rk-ckring{animation:rk-ckring .9s ease-in-out infinite alternate}@keyframes rk-ckring{to{opacity:.3}}
.rk-ckkeys{visibility:hidden;margin:10px 0 0!important}.rk-checks:focus-within .rk-ckkeys{visibility:visible}
.rk-setsum{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 8px}.rk-setsum i{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--c);margin-right:6px}.rk-setlist{margin:0 0 8px;padding-left:18px;max-height:180px;overflow:auto;font-size:13px}
.rk-screens span{color:var(--rk-mute);margin-right:4px}
.rk-widths>*{flex:none}.rk-widths button small{opacity:.7;font-size:11px}.rk-widths em{font-style:normal;font-size:11px;font-weight:600;background:var(--rk-tint);color:var(--rk-acc-t);border-radius:99px;padding:1px 6px;margin-left:5px}
.rk-widths label{display:flex;align-items:center;gap:5px;margin-left:auto;flex:none}.rk-widths input{width:72px;padding:4px 6px;text-align:right}.rk-widths label span{margin:0}
.rk-atwidths .rk-stages{padding-top:10px}
.rk-atw .rk-screen{container:rk-page/inline-size}
.rk-atw .rk-panels{padding:0px;gap:0;grid-template-columns:minmax(0,1fr)!important;grid-auto-rows:auto}.rk-atw .rk-p{border-radius:0;background:none;grid-area:auto!important}
.rk-atw .rk-p-html>.rk-p-body{padding:0}.rk-atw .rk-p:only-child>h3{display:none}.rk-atw .rk-p:not(.rk-p-html,.rk-p-text,.rk-p-table,.rk-p-swatches){min-height:260px}.rk-atw .rk-p.rk-p-page{min-height:calc(100*var(--rk-vh))}
.rk-tall,.rk-tall .rk-screen,.rk-tall .rk-panels{position:relative;inset:auto}.rk-tall .rk-screen,.rk-tall .rk-panels{height:auto}
.rk-edge{position:absolute;z-index:16;top:0;bottom:0;width:14px;cursor:ew-resize;touch-action:none;display:grid;place-items:center}.rk-edge i{width:5px;height:54px;border-radius:4px;background:#fff;box-shadow:0 0 0 1px #0006,0 2px 8px #0006}
.rk-edge:hover i,.rk-edging .rk-edge i{background:var(--rk-acc)}.rk-edge span{position:absolute;top:8px;right:18px;padding:3px 8px;border-radius:7px;background:#14171c;color:#fff;font:600 12px system-ui,sans-serif;white-space:nowrap;display:none}.rk-edging .rk-edge span,.rk-edge:focus-visible span{display:block}
.rk-edging .rk-marks{opacity:0}
.rk-v-widths{align-content:start;align-items:start;grid-auto-rows:max-content}.rk-v-widths .rk-frame{cursor:pointer;grid-template-rows:auto auto}.rk-v-widths .rk-vp{min-height:0}.rk-v-widths :is(.rk-mlabel,.rk-mreply,.rk-mref,.rk-mlead){display:none}.rk-v-widths .rk-fhead span{display:inline!important}
.rk-screens button{border:1px solid var(--rk-line);background:none;color:inherit;border-radius:999px;padding:4px 12px;font:inherit;cursor:pointer;white-space:nowrap}
.rk-screens button[aria-pressed=true]{background:var(--rk-tint);border-color:var(--rk-acc);color:var(--rk-acc-t);font-weight:600}
.rk-screen [data-go]{cursor:pointer}
.rk-block-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.rk-curve{width:100%;height:100%;overflow:visible;font:9px system-ui,sans-serif}
.rk-curve rect{fill:none;stroke:currentColor;opacity:.25}
.rk-curve .rk-cpath{fill:none;stroke:currentColor;stroke-width:2}
.rk-curve .rk-cnow{stroke:currentColor;opacity:.3;stroke-dasharray:2 2}
.rk-curve circle{fill:currentColor}
.rk-curve text{fill:currentColor;opacity:.8}
.rk-sfx{all:unset;box-sizing:border-box;display:grid;grid-template-rows:1fr auto auto;width:100%;height:100%;padding:10px;border-radius:12px;border:1px solid currentColor;cursor:pointer;gap:2px;transition:background .1s}
.rk-sfx svg{width:100%;height:100%;min-height:24px}
.rk-sfx path{fill:none;stroke:currentColor;stroke-width:2;vector-effect:non-scaling-stroke}
.rk-sfx small{opacity:.7}
[data-block=sfx].rk-on .rk-sfx{background:color-mix(in srgb,currentColor 18%,transparent)}
.rk-table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.rk-table th{text-align:left;font-weight:600;opacity:.75;padding:6px 10px;border-bottom:1px solid currentColor}
.rk-table td{padding:6px 10px;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.rk-table .rk-num,.rk-table .rk-barcell{text-align:right}
.rk-table .rk-barcell{min-width:150px}
.rk-bcell{display:flex;align-items:center;justify-content:flex-end;gap:6px}
.rk-btrack{position:relative;flex:1 1 40px;min-width:32px;height:1.1em;border-radius:3px;background:color-mix(in srgb,currentColor 7%,transparent)}
.rk-table .rk-bar{position:absolute;left:0;top:0;bottom:0;background:currentColor;opacity:.22;border-radius:3px}
.rk-table .rk-bar0{position:absolute;top:-2px;bottom:-2px;width:2px;margin-left:-1px;background:currentColor;opacity:.7}
.rk-bval{white-space:nowrap}
.rk-table small{margin-left:6px;font-size:.8em;white-space:nowrap}
.rk-bcell small{margin-left:0;min-width:3.6em;text-align:left}
.rk-table .rk-up{color:#3fb37f}.rk-table .rk-down{color:#e5534b}
.rk-livebox{position:fixed;z-index:61;top:64px;right:12px;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 80px);overflow:auto;background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:12px;padding:12px 14px;box-shadow:0 12px 40px #0006;display:grid;gap:11px;font-size:13px}
.rk-livebox header{display:flex;align-items:center;justify-content:space-between}.rk-livebox p{margin:0}
.rk .rk-livebox textarea{display:block;width:100%;box-sizing:border-box;font:12px/1.4 ui-monospace,monospace;word-break:break-all;resize:vertical}
.rk-lstep{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px}.rk-lstep>i{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--rk-tint);color:var(--rk-acc-t);font-style:normal;font-weight:650;font-size:12px}.rk-lstep>div{display:grid;gap:7px;justify-items:start;padding-top:2px}
.rk-lhow{border-top:1px solid var(--rk-line);padding-top:10px}.rk-lcheck b{display:block;color:var(--rk-ink);font-size:13px;font-weight:600}.rk-lfoot{justify-content:space-between;border-top:1px solid var(--rk-line);padding-top:10px}
.rk-lacts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.rk-lerr{color:#ff6b6b}.rk-lcheck{display:flex;gap:8px;align-items:flex-start}.rk-lcheck input{margin-top:2px;flex:none}.rk-lcheck span{font-size:12px;color:var(--rk-mute)}
.rk-lwho{display:grid;gap:6px;margin:0;padding:0;list-style:none}.rk-lwho li{display:flex;align-items:center;gap:8px}.rk-lwho i{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--c);color:#14171f;font-style:normal;font-size:12px;font-weight:650}.rk-lwho li:first-child i{color:var(--rk-acc-ink)}.rk-livebox>.rk-btn{justify-self:start}.rk-lwho b{font-weight:600}.rk-lwho small{padding:0 7px;border-radius:9px;background:var(--rk-tint);color:var(--rk-acc-t);font-weight:600;font-size:12px;line-height:20px}
.rk-liveb{position:relative}.rk-liveb[aria-pressed=true]{color:#36cfc9}.rk-lcount{position:absolute;top:-4px;right:-4px;font-size:10px;min-width:14px;line-height:14px;border-radius:7px;background:#36cfc9;color:#062;padding:0 3px}.rk-lcount:empty{display:none}
.rk-lptr{position:absolute;z-index:20;pointer-events:none;transform-origin:0 0;transition:left .06s linear,top .06s linear}.rk-lptr i{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px #fff8}.rk-lptr span{position:absolute;left:10px;top:6px;white-space:nowrap;font:600 12px/1.3 system-ui,sans-serif;background:var(--c);color:#111;border-radius:6px;padding:1px 6px}
.rk-olive{font-style:normal;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#36cfc9;margin:0 4px}
.rk-menu{position:fixed;z-index:60;min-width:240px;max-width:min(320px,calc(100vw - 16px));background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:12px;padding:6px;box-shadow:var(--rk-pop);display:grid;gap:2px;max-height:calc(100dvh - 16px);overflow:auto}
.rk-menu p{margin:4px 8px 6px;font-size:12px;color:var(--rk-mute)}
.rk-menu button{all:unset;cursor:pointer;padding:9px 10px;border-radius:8px;font-size:13px;line-height:1.3}
.rk-menu button:hover,.rk-menu button:focus-visible{background:var(--rk-soft)}
.rk-menu button[aria-checked="true"]{background:color-mix(in srgb,var(--rk-acc) 20%,transparent);font-weight:600}
.rk-stages[data-check="values"] .rk-stage>:is(.rk-backdrop,.rk-screen){filter:grayscale(1)}
.rk-stages[data-check="squint"] .rk-stage>:is(.rk-backdrop,.rk-screen){filter:blur(var(--rk-squint,6px))}
.rk-stages[data-check="protan"] .rk-stage>:is(.rk-backdrop,.rk-screen){filter:url(#rk-protan)}
.rk-stages[data-check="deutan"] .rk-stage>:is(.rk-backdrop,.rk-screen){filter:url(#rk-deutan)}
.rk-stages[data-check="tritan"] .rk-stage>:is(.rk-backdrop,.rk-screen){filter:url(#rk-tritan)}
.rk-stages[data-check="mirror"] .rk-stage>:is(.rk-backdrop,.rk-screen,.rk-diffs){transform:scaleX(-1)}
.rk-stages[data-check="silhouette"] [data-silhouette]{filter:brightness(0)}
.rk-seg{display:flex;flex:none;border:1px solid var(--rk-line);border-radius:9px;overflow:hidden;background:var(--rk-soft)}
.rk-seg button{border:0;background:none;padding:7px 10px;cursor:pointer;min-height:34px;display:flex;align-items:center;gap:6px}
.rk-seg button:hover{background:var(--rk-hover)}
.rk-seg button[aria-pressed=true],.rk-seg button[aria-selected=true]{background:var(--rk-tint);color:var(--rk-acc-t);font-weight:600}
.rk-views{background:var(--rk-panel)}.rk-views button{font-size:13px;white-space:nowrap;padding:7px 9px}
.rk-cmp{display:flex;align-items:center;gap:6px;color:var(--rk-mute);font-size:13px;flex:0 1 auto}.rk-cmp select{max-width:150px;background:var(--rk-panel)!important}
.rk-cmp select,.rk select,.rk input,.rk textarea{font:inherit;color:var(--rk-ink);background:var(--rk-soft);border:1px solid var(--rk-line);border-radius:7px;padding:6px 8px}
.rk-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;min-height:36px;border-radius:9px;border:1px solid var(--rk-line);background:var(--rk-soft);cursor:pointer}
.rk-btn:hover{border-color:color-mix(in srgb,var(--rk-ink) 28%,var(--rk-line))}.rk-primary:hover{border-color:transparent;filter:brightness(1.08)}
.rk-primary{background:var(--rk-acc);border-color:var(--rk-acc);color:var(--rk-acc-ink)!important}
.rk-send{font-weight:600;min-height:36px;padding:7px 14px}.rk-send:not(.rk-ready){background:var(--rk-tint);border-color:transparent;color:var(--rk-acc-t)!important}
.rk-danger{color:light-dark(#c5221f,#ff7b72)!important}
.rk :focus-visible{outline:2px solid var(--rk-acc-t);outline-offset:2px}
.rk .rk-vp:focus-visible{outline:none}.rk-frame:has(>.rk-vp:focus-visible){outline:3px solid var(--rk-acc-t);outline-offset:1px}.rk-helpcard:focus{outline:none}
.rk ::placeholder{color:var(--rk-mute);opacity:1}
.rk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.rk-letters{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:13px}
.rk-body{display:grid;grid-template-columns:auto minmax(0,1fr) 336px;grid-template-rows:minmax(0,1fr);min-height:0}
.rk-tools{display:flex;flex-direction:column;gap:2px;padding:8px 5px;width:62px;background:var(--rk-panel);border-right:1px solid var(--rk-line);overflow-y:auto}
.rk-tools button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:50px;padding:5px 2px;border:0;border-radius:10px;background:none;cursor:pointer;font-size:11px;line-height:1.1;flex:none}
.rk-tools .rk-i{width:20px;height:20px}
.rk-tools button:hover{background:var(--rk-hover)}
.rk-tools button[aria-pressed=true]{background:var(--rk-tint);color:var(--rk-acc-t);font-weight:600}
.rk-railview{display:none!important}
.rk-tools hr{width:70%;border:0;border-top:1px solid var(--rk-line);margin:4px auto}
.rk-stages{display:grid;gap:10px;padding:0 10px 10px;min-height:0;overflow:auto;background:var(--rk-bg)}
.rk-v-single{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.rk-v-side{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:minmax(0,1fr)}
.rk-v-side.rk-above{grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}
.rk-v-grid{grid-template-columns:repeat(var(--cols,2),minmax(0,var(--picw,1fr)));justify-content:center;align-content:start;grid-auto-rows:max-content}
.rk-frame{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0;border-radius:12px;background:var(--rk-panel);border:1px solid var(--rk-line);overflow:hidden;overflow:clip}
.rk-frame.rk-on{border-color:var(--rk-acc);box-shadow:0 0 0 1px var(--rk-acc)}
.rk-fhead{display:flex;gap:8px;align-items:center;padding:3px 10px;font-size:13px;min-height:34px}
.rk-v-grid .rk-hold,.rk-v-side .rk-hold{padding:3px 9px}
.rk-fhead span{color:var(--rk-mute);flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rk-fhead .rk-hold span{flex:none}
.rk-fhead em{font-style:normal;color:var(--rk-mute);font-size:12px}
.rk-fhead .rk-flash{color:var(--rk-acc-t)}
.rk-v-grid .rk-fhead{cursor:pointer}
.rk-vp{position:relative;overflow:hidden;background:var(--rk-stage);min-height:120px}
.rk-guides{filter:drop-shadow(0 0 1px #000c) drop-shadow(0 0 1px #0009);position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:9}.rk-guides:empty{display:none}
.rk-guides:has(.rk-prl){filter:none}.rk-prw{fill:none;stroke:#fff;stroke-opacity:.75;stroke-width:3.5;vector-effect:non-scaling-stroke}.rk-prl{fill:none;stroke-width:1.5;vector-effect:non-scaling-stroke}.rk-prt{font:600 11px system-ui,sans-serif;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}
.rk-prc{stroke:#d6006c}.rk-prb{stroke:#c4320a;stroke-dasharray:6 4}.rk-prs{stroke:#0077b6;stroke-dasharray:3 3}.rk-prf{stroke:#6741d9;stroke-dasharray:10 4 2 4}.rk-prt.rk-prc{fill:#d6006c}.rk-prt.rk-prb{fill:#c4320a}.rk-prt.rk-prs{fill:#0077b6}.rk-prt.rk-prf{fill:#6741d9}text.rk-prt{stroke:#fff;stroke-dasharray:none}.rk-prcut{fill:#000;fill-opacity:.72}
.rk-cname small.rk-cpr{color:#c27c00;font-weight:600}.rk-prwarn{border-left:3px solid #c27c00;padding:2px 0 2px 9px}.rk-prsec .rk-btn[aria-pressed=true]{background:var(--rk-tint);border-color:var(--rk-acc);color:var(--rk-acc-t)}.rk-prsec .rk-btns{margin-top:8px}
.rk-cal .rk-helpcard{max-width:min(560px,96vw)}.rk-cal input[type=range]{width:100%;min-height:36px}.rk-calpic{display:grid;justify-items:start;gap:14px;margin:12px 0;min-height:230px;align-content:center;overflow:hidden}.rk-calcard{border:2px solid var(--rk-acc);background:var(--rk-tint);display:grid;place-items:center;box-sizing:border-box;color:var(--rk-acc-t);font-size:13px}.rk-calcard[data-up]{border-bottom-style:dashed}.rk-calrule{border:solid var(--rk-ink);border-width:0 1.5px;height:16px;box-sizing:border-box;position:relative;font-size:11px;text-align:center;line-height:26px}.rk-calrule::before{content:'';position:absolute;left:0;right:0;top:7px;border-top:1.5px solid var(--rk-ink)}.rk-calrule span{background:var(--rk-panel);padding:0 5px;position:relative;line-height:16px;display:inline-block;vertical-align:top}
.rk-diffs{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:9}.rk-under .rk-diffs{display:none}.rk-diffs rect{fill:none}.rk-diffs .rk-dh{stroke:#fffc}.rk-diffs .rk-dl{stroke:#e0218a}.rk-diffs .rk-dflash{fill:#e0218a;fill-opacity:0;animation:rk-dflash .45s ease-in-out 2}@keyframes rk-dflash{50%{fill-opacity:.3}}
.rk-setbar .rk-setdiff{border-color:color-mix(in srgb,#e0218a 45%,var(--rk-line));gap:5px}.rk-setbar .rk-setdiff .rk-i{width:13px;height:13px}.rk-setbar span.rk-setdiff{border:0;margin:0;font-size:12px;white-space:nowrap;flex:none}.rk-glabel{fill:#fff;fill-opacity:.85;font:600 13px system-ui,sans-serif;paint-order:stroke;stroke:#000;stroke-opacity:.6;stroke-width:3px}.rk-gchips{display:flex;flex-wrap:wrap;gap:2px}.rk-gchips button{padding:6px 8px!important}.rk-menu [aria-checked=true]{background:var(--rk-soft);font-weight:600}
.rk-wm{position:absolute;inset:0;z-index:6;pointer-events:none;background-repeat:repeat;user-select:none}
/* a row takes the picture's shape while there is room; with less, each picture is drawn smaller, whole, down to a size that still reads */
.rk-v-grid .rk-vp{aspect-ratio:var(--ar,${W}/${H});align-self:start;justify-self:stretch}
.rk-stage{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;isolation:isolate}
.rk-backdrop{position:absolute;inset:0;background-size:cover;background-position:center}
.rk-backdrop>video{width:100%;height:100%;object-fit:cover}
.rk-screen{position:absolute;inset:0}
.rk-media-wrap{position:absolute;inset:0;display:grid;place-items:center}
.rk-media-wrap img,.rk-media-wrap video{width:100%;height:100%;object-fit:contain}
.rk-audio{display:grid;gap:16px;justify-items:center;font-size:28px;color:#fff}
.rk-audio audio{width:70%;min-width:300px;transform:scale(1.6)}
.rk-missing{color:#fff;font-size:28px;padding:40px}
.rk-marks{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:10}
.rk[data-tool=look] .rk-marks{pointer-events:none}
.rk[data-tool=pen] .rk-marks,.rk[data-tool=circle] .rk-marks,.rk[data-tool=arrow] .rk-marks,.rk[data-tool=cross] .rk-marks{cursor:crosshair}
.rk[data-tool=pin] .rk-marks{cursor:copy}.rk[data-tool=erase] .rk-marks{cursor:not-allowed}.rk[data-tool=move] .rk-marks{cursor:move}.rk[data-tool=select] .rk-marks{cursor:default}.rk[data-tool=select] .rk-mark{cursor:move}
.rk-selbox{fill:none;stroke:#2d9cff;pointer-events:none}.rk-selh{fill:#fff;stroke:#2d9cff;cursor:pointer}
.rk-marks polyline,.rk-marks path,.rk-marks ellipse{stroke-linecap:round;stroke-linejoin:round}
/* a mark's number is centered with dy, not dominant-baseline: at the letter sizes of a 16 px stage that one is a whole letter off */
/* a person's words read in their own direction (Arabic, Hebrew), and a word longer than its line breaks instead of running over what is beside it */
.rk :is(.rk-title,.rk-tabs,.rk-ask-q,.rk-fhead,.rk-panel,.rk-coach,.rk-banner,.rk-walk,.rk-vals,.rk-menu,.rk-pop,.rk-fly) :is(b,p,span,li,h3,h4,em,i,small,button,label,summary,option,textarea,input,th,td,q),.rk .rk-ask-q{unicode-bidi:plaintext}
.rk :is(.rk-title,.rk-tabs,.rk-fhead,.rk-rate) *,.rk .rk-ask-q{text-align:left}
.rk-panel,.rk-coach,.rk-banner,.rk-ask-q{overflow-wrap:break-word}.rk-panel button{overflow-wrap:normal}.rk-fhead b,.rk-rate span,.rk-sec h3,.rk-pill{overflow-wrap:anywhere;min-width:0}
.rk-marks text{text-rendering:geometricPrecision}
.rk-num{fill:#fff;font-weight:700;text-anchor:middle;font-family:system-ui,sans-serif}
.rk-mlabel,.rk-slabel{fill:#fff;paint-order:stroke;stroke:#000c;font-weight:600;font-family:system-ui,sans-serif}
.rk-part{fill:none;stroke:#5b5bf0aa;stroke-dasharray:6 6;vector-effect:non-scaling-stroke;stroke-width:1}
.rk-part.rk-hov{stroke:#8f8ff5;stroke-dasharray:none;stroke-width:1.5}
.rk-part.rk-sel{stroke:#5b5bf0;stroke-dasharray:none;stroke-width:2.5;fill:#5b5bf022}
.rk-plabel{fill:#fff;paint-order:stroke;stroke:#5b5bf0;stroke-width:4px;font-weight:600;font-family:system-ui,sans-serif}
.rk-hide{visibility:hidden}
.rk[data-tool=move] .rk-hide{visibility:visible;opacity:.25}
.rk-panel{display:flex;flex-direction:column;background:var(--rk-panel);border-left:1px solid var(--rk-line);min-height:0}
.rk-phead{display:flex;align-items:center;gap:6px;margin:8px}.rk-ptabs{flex:1;min-width:0;border-radius:9px}.rk-ptabs button{flex:1;justify-content:center}
.rk-fold{flex:none}
.rk[data-fold] .rk-body{grid-template-columns:auto minmax(0,1fr) 46px}
.rk[data-fold] .rk-phead{flex-direction:column-reverse;justify-content:flex-end;margin:8px 4px}
.rk[data-fold] .rk-ptabs{flex:none;flex-direction:column;width:36px}
.rk[data-fold] .rk-ptabs button{writing-mode:vertical-rl;padding:10px 0;flex:none}
.rk[data-fold] .rk-fold .rk-i{transform:scaleX(-1)}
.rk[data-fold] .rk-pbody{display:none}
.rk[data-fold] .rk-coach{display:none}
.rk-count{color:var(--rk-acc-t);font-weight:700}.rk-ptabs button{flex:1 1 auto;min-width:0;padding-left:4px;padding-right:4px;gap:4px}.rk-ptabs:has([data-panel=history]:not([hidden])) button{font-size:13px}
.rk-pbody{flex:1 1 0;overflow-y:auto;padding:0 12px 20px;min-height:0;container-type:inline-size}
.rk-sec{padding:14px 0;border-bottom:1px solid var(--rk-line)}.rk-sec:first-child{padding-top:6px}
.rk-vers{margin-top:10px}.rk-btn .rk-i:last-child:not(:first-child){width:15px;height:15px;margin-right:-3px}
.rk-about .rk-btn,.rk-movesec .rk-btn,.rk-edbar .rk-btn{min-height:32px;padding:5px 10px;font-size:13px}.rk-about .rk-btn .rk-i,.rk-movesec .rk-btn .rk-i,.rk-edbar .rk-btn .rk-i{width:15px;height:15px}
.rk-nameline{display:flex;align-items:baseline;gap:8px;margin:0 0 4px!important}.rk-nameline .rk-i{flex:none;width:13px;height:13px;align-self:center;margin-left:-6px;color:var(--rk-mute);pointer-events:none}.rk-nameline small{margin-left:auto}.rk-nameline input{field-sizing:content;flex:0 0 auto;min-width:40px;max-width:80%;font-size:16px!important;font-weight:650;margin-left:-7px;padding:3px 6px;background:none;border-color:transparent;text-overflow:ellipsis}.rk-nameline input:hover{border-color:var(--rk-line)}.rk-nameline input:focus{background:var(--rk-soft);border-color:var(--rk-line)}.rk-nameline small{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rk-sec p.rk-setline{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;padding:6px 6px 6px 12px;border-radius:10px;background:var(--rk-tint);font-size:13px}.rk-setline .rk-btn{flex:none;background:var(--rk-panel)}.rk-setline i{font-style:normal}
/* your changes to the option in front: under the list, so it never pushes a value away from the pointer */
.rk-edbar{flex:none;display:flex;align-items:center;gap:6px;padding:8px 12px;border-top:1px solid var(--rk-line);background:var(--rk-panel);font-size:13px}.rk-edbar>span{flex:1 1 auto;min-width:0;white-space:nowrap}.rk-edbar>span b{color:var(--rk-acc-t)}.rk-edbar .rk-btn{flex:none;white-space:nowrap}.rk[data-fold] .rk-edbar{display:none}
.rk-fly[data-name=ways]{max-width:min(330px,calc(100vw - 16px))}.rk-fly[data-name=ways]>button{align-items:flex-start;padding:8px 10px}.rk-fly[data-name=ways] em{display:block;margin-top:1px;font-style:normal;font-size:12px;line-height:1.35;color:var(--rk-mute)}.rk-fly[data-name=ways] :is(kbd,small){margin-top:2px}
.rk-sec:last-child{border:0}
.rk-sec h3{margin:4px 0;font-size:16px}.rk-sec h3 small{font-weight:400;color:var(--rk-mute);font-size:12px}
.rk-sec h4{margin:0 0 8px;font-size:13px;color:var(--rk-ink);font-weight:650}.rk-sec h4.rk-qhead{font-size:15px;line-height:1.35}.rk-qhead:has(b){font-weight:400;font-size:14px}.rk-qhead b{font-weight:650;font-size:15px}
.rk-sec p{margin:4px 0}
.rk-hint{color:var(--rk-mute);font-size:12px}
.rk-row{display:grid;grid-template-columns:104px minmax(0,1fr) 18px;align-items:center;gap:6px;margin:4px 0}
.rk-row>span{font-size:13px;line-height:1.25;overflow-wrap:anywhere}
label.rk-row{grid-template-columns:104px minmax(0,1fr) auto}
/* a narrow panel puts each name over its control, so sliders keep their length */
@container (max-width:290px){
  .rk-row,label.rk-row{grid-template-columns:minmax(0,1fr) auto;row-gap:2px}
  .rk-row>span{grid-column:1/-1}
}
/* a value: its name, its control, then what you can do with it (×3 or the dropper, and back to how it was). Names take
   what the longest needs (--rk-nm) and the slider gets the rest; the last column keeps its room, so nothing shifts */
.rk-tok{position:relative;grid-template-columns:minmax(56px,var(--rk-nm,104px)) minmax(0,1fr) 54px;gap:0 8px;min-height:32px;margin:2px 0}
.rk-tok.rk-changed>span{color:var(--rk-acc-t)}.rk-tok.rk-changed::before{content:"";position:absolute;left:-9px;top:14px;width:5px;height:5px;border-radius:50%;background:var(--rk-acc)}
.rk-ctl{display:flex;align-items:center;gap:8px;flex-wrap:nowrap;min-width:0}
.rk-acts{display:flex;justify-content:flex-end;align-items:center}
.rk-spread,.rk-dropper,.rk-reset{flex:none;width:27px;height:28px;display:grid;place-items:center;border:0;border-radius:7px;background:none;color:var(--rk-mute);font-size:12px;font-weight:600;cursor:pointer;padding:0}
.rk-spread .rk-i,.rk-dropper .rk-i,.rk-reset .rk-i{width:15px;height:15px}.rk-reset{color:var(--rk-acc-t)}
:is(.rk-spread,.rk-dropper,.rk-reset):hover{background:var(--rk-hover);color:var(--rk-ink)}
.rk-dropper.rk-on{background:var(--rk-acc);color:var(--rk-acc-ink)}
/* ×3 and the dropper show on the row in hand */
@media (hover:hover) and (pointer:fine){.rk-tok :is(.rk-spread,.rk-dropper){opacity:0;transition:opacity .12s}.rk-tok:hover :is(.rk-spread,.rk-dropper),.rk-tok:focus-within :is(.rk-spread,.rk-dropper),.rk-tok .rk-dropper.rk-on{opacity:1}.rk-nudge{display:none!important}}
/* sliders: the filled part up to the thumb, and a small tick where the value started */
.rk input:is(.rk-range,.rk-seek){-webkit-appearance:none;appearance:none;flex:1 1 40px;min-width:40px;width:100%;height:28px;margin:0;padding:0;border:0;border-radius:6px;cursor:pointer;background:linear-gradient(var(--rk-mute),var(--rk-mute)) calc(var(--b,0)*100% + 7px - 14px*var(--b,0)) 50%/2px 10px no-repeat,linear-gradient(var(--rk-acc),var(--rk-acc)) 0 50%/calc(8px + (100% - 16px)*var(--p,0)) 4px no-repeat,linear-gradient(var(--rk-track),var(--rk-track)) 0 50%/100% 4px no-repeat}
.rk input.rk-seek{background:linear-gradient(var(--rk-acc),var(--rk-acc)) 0 50%/calc(8px + (100% - 16px)*var(--p,0)) 6px no-repeat,linear-gradient(var(--rk-track),var(--rk-track)) 0 50%/100% 6px no-repeat}
:is(.rk-range,.rk-seek)::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border:0;border-radius:50%;background:var(--rk-acc);box-shadow:0 0 0 2px var(--rk-panel)}:is(.rk-range,.rk-seek)::-moz-range-thumb{width:16px;height:16px;border:0;border-radius:50%;background:var(--rk-acc);box-shadow:0 0 0 2px var(--rk-panel)}:is(.rk-range,.rk-seek)::-moz-range-track{background:none}
.rk-range:hover::-webkit-slider-thumb{box-shadow:0 0 0 2px var(--rk-panel),0 0 0 6px var(--rk-tint)}
/* a number and its unit in one box */
.rk-nbox{flex:none;display:inline-flex;align-items:center;min-width:0;height:30px;border:1px solid var(--rk-line);border-radius:7px;background:var(--rk-soft);overflow:hidden}.rk-nbox:focus-within{outline:2px solid var(--rk-acc);outline-offset:1px}
.rk .rk-nbox input{flex:1 1 0;min-width:0;width:100%;height:100%;padding:0 6px;border:0;border-radius:0;background:none;outline:0;-moz-appearance:textfield;appearance:textfield;font-variant-numeric:tabular-nums}.rk-nbox input::-webkit-inner-spin-button,.rk-nbox input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.rk-nbox small{flex:none;padding-right:6px;margin-left:-4px;font-size:12px;color:var(--rk-mute)}
.rk .rk-ctl input[type=color]{width:34px;height:30px;padding:2px;flex:none;cursor:pointer}.rk-ctl:has(.rk-hex){gap:4px}
.rk .rk-ctl .rk-hex{width:calc(7ch + 16px);height:30px;padding:0 6px;flex:none;font-family:ui-monospace,monospace;font-size:12.5px}
.rk-ctl select{flex:1;min-width:0;width:100%;height:30px;padding:0 6px!important;cursor:pointer}.rk-ctl>input:not([type]):not(.rk-hex){flex:1;min-width:0;width:100%;height:30px}
.rk-alpha{grid-column:1/-1;display:grid;grid-template-columns:inherit;gap:0 8px;align-items:center}.rk-alpha span,.rk-alpha output{font-size:12px;color:var(--rk-mute)}.rk-alpha span{padding-left:10px}.rk-alpha output{font-variant-numeric:tabular-nums}
.rk .rk-switch{-webkit-appearance:none;appearance:none;flex:none;width:36px;height:20px;margin:0;padding:0;border:0;border-radius:99px;background:radial-gradient(circle,#fff 7px,#fff0 7.7px) 0 0/20px 20px no-repeat var(--rk-track);cursor:pointer;transition:background-position .12s}.rk .rk-switch:checked{background-color:var(--rk-acc);background-position:16px 0}
/* a narrow panel: names over the controls, the number beside its name and the slider under both */
@container (max-width:290px){
  .rk-tok{grid-template-columns:minmax(0,1fr) auto 54px;margin:3px 0}.rk-tok.rk-t-color{grid-template-columns:minmax(0,1fr) auto 27px}.rk-tok>span{grid-column:auto}
  .rk-setline i{display:none}.rk-vers{gap:4px}.rk-vers .rk-btn{gap:4px;padding:5px 6px}
  .rk-tok:is(.rk-t-select,.rk-t-text){margin:8px 0}.rk-tok:is(.rk-t-select,.rk-t-text)>span{grid-column:1/-1}.rk-tok:is(.rk-t-select,.rk-t-text) .rk-ctl{grid-column:1/3}
  .rk-t-num{margin:3px 0 7px}.rk-t-num .rk-ctl{display:contents}.rk-t-num .rk-range{grid-column:1/-1;grid-row:2;height:22px!important}
}
.rk-mix header{display:flex;align-items:center;justify-content:space-between}.rk-mix header h4{margin:0}.rk-mix .rk-x{width:28px;height:28px;margin-right:-6px}.rk-mix .rk-hint{margin:0 0 8px}
.rk-mixt{width:100%;border-collapse:separate;border-spacing:3px;font-size:12px;table-layout:fixed}.rk-mixt th{padding:0 1px;font-weight:500;color:var(--rk-mute);text-align:center;vertical-align:bottom;line-height:1.2}.rk-mixt thead span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}.rk-mixt tbody th{text-align:left;vertical-align:middle;color:var(--rk-ink);overflow-wrap:anywhere}.rk-mixt thead th:first-child{width:27%}.rk-mixc{width:100%;min-height:30px;display:flex;gap:3px;align-items:center;justify-content:center;border:1px solid var(--rk-line);border-radius:7px;background:none;color:inherit;cursor:pointer;padding:0}.rk-mixc:hover{border-color:var(--rk-acc)}.rk-mixc.rk-on{border-color:var(--rk-acc);background:var(--rk-tint);box-shadow:inset 0 0 0 1px var(--rk-acc)}.rk-mixc i{width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 1px #0004}.rk-mixc b{width:8px;height:8px;border-radius:50%;border:1.5px solid var(--rk-mute)}.rk-mixc.rk-on b{background:var(--rk-acc);border-color:var(--rk-acc)}
.rk-parts{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}.rk-parts .rk-chip{min-height:28px}.rk-parts .rk-chip[aria-pressed=true]{background:var(--rk-tint);border-color:var(--rk-acc);color:var(--rk-acc-t);font-weight:600}.rk-movesec .rk-where{align-items:flex-start}.rk-movesec .rk-row{grid-template-columns:84px minmax(0,1fr) auto!important;margin:6px 0}.rk-movesec .rk-row>span:first-child{grid-column:auto}.rk-movesec .rk-row .rk-nbox{width:84px}.rk-movesec>.rk-btns{margin-top:8px}
.rk-chip{border:1px solid var(--rk-line);background:var(--rk-soft);border-radius:99px;padding:3px 9px;cursor:pointer;font-size:12px!important}
.rk-chip:hover{border-color:var(--rk-acc)}
.rk-btns{display:flex;gap:6px;flex-wrap:wrap}.rk-btns+.rk-btns{margin-top:6px}
.rk-selname{font-weight:650}
.rk-list{list-style:none;padding:0;margin:8px 0 0;font-size:12px}
.rk-list li{display:flex;gap:8px;justify-content:space-between;padding:3px 0}
.rk-list span{color:var(--rk-mute)}
.rk-link{border:0;background:none;color:var(--rk-acc-t);cursor:pointer;padding:0;text-align:start}
.rk-rate{list-style:none;padding:0;margin:0}
.rk-appr{display:flex;flex-wrap:wrap;gap:6px}.rk-appr label{flex:1 1 auto;display:flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:4px 10px;border:1px solid var(--rk-line);border-radius:8px;cursor:pointer;white-space:nowrap;font-size:13px}.rk-appr input{position:absolute;opacity:0;pointer-events:none}.rk-appr label:focus-within{outline:2px solid var(--rk-acc);outline-offset:1px}.rk-appr label:has(input:checked){font-weight:600;border-color:currentColor}.rk-appr .rk-apr-approved:has(input:checked),.rk-hapr.rk-apr-approved b{color:#1f9d4c}.rk-appr .rk-apr-approved-with-changes:has(input:checked),.rk-hapr.rk-apr-approved-with-changes b{color:#c27c00}.rk-appr .rk-apr-changes-required:has(input:checked),.rk-hapr.rk-apr-changes-required b{color:#e0352b}.rk-appr label:has(input:checked){background:color-mix(in srgb,currentColor 10%,transparent)}
.rk-rate li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:9px}.rk-rate li:has(input:checked){background:color-mix(in srgb,#34c759 14%,transparent);font-weight:600}.rk-rate label{flex:1}
.rk-rate li.rk-cur{background:var(--rk-soft)}
.rk-rate label{display:flex;gap:8px;align-items:center;cursor:pointer;min-width:0}
.rk-rate input{accent-color:#34c759;width:18px;height:18px;flex:none}
.rk .rk-star{border:0;background:none;cursor:pointer;font-size:19px;color:light-dark(#858d9b,#737c8b);padding:0;min-width:24px;min-height:24px;line-height:1}
.rk .rk-star:hover{color:light-dark(#b97f00,#c08f1f)}
.rk .rk-star.rk-lit{color:light-dark(#b97f00,#f5b400)}
.rk-ta{position:relative}
.rk-ta textarea{width:100%;resize:vertical;font-size:14px;padding-right:36px}
.rk-mic{position:absolute;right:4px;top:4px;border:0;background:none;cursor:pointer;width:30px;height:30px;display:grid;place-items:center;border-radius:7px;color:var(--rk-mute)}
.rk-mic.rk-live{color:#fff;background:#d93025}
.rk-marklist{list-style:none;padding:0;margin:0;display:grid;gap:6px}
.rk-marklist li{display:grid;grid-template-columns:10px 16px minmax(0,1fr) 22px;gap:4px 6px;align-items:center;font-size:12px}.rk-marklist li>span{color:var(--rk-mute)}.rk-marklist li>span::first-letter{text-transform:uppercase}
.rk-marklist li+li{border-top:1px solid var(--rk-line);padding-top:8px;margin-top:4px}.rk-thread[hidden],.rk-mextra [hidden]{display:none}
.rk-print{display:none}
@media print{html,body{height:auto;overflow:visible;background:#fff}body>:not(.rk-print){display:none!important}.rk-print{display:block}}
${SUMMARY_CSS}
.rk-where{grid-column:2/-1;margin:2px 0 0;display:flex;gap:6px;align-items:center;color:var(--rk-mute);font-size:12px}.rk-where .rk-i{width:13px;height:13px}.rk-where code{overflow-wrap:anywhere;font:12px/1.3 ui-monospace,Menlo,Consolas,monospace}
.rk-mextra{grid-column:2/-1;margin:0;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.rk-overallrec{margin-top:6px}.rk-mextra .rk-chip svg{width:14px;height:14px;margin-right:4px;vertical-align:-2px}.rk-chip.rk-live{background:#e0352b;color:#fff;border-color:#e0352b}.rk-voice{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%}.rk-voice audio{height:28px;max-width:200px;min-width:120px}.rk-voice small{color:var(--rk-mute);font-size:11px}.rk-pill{display:inline-block;padding:0 6px;border-radius:9px;background:var(--rk-soft);font-size:11px;line-height:18px;margin-right:3px;white-space:nowrap}.rk-pill.rk-pri{background:color-mix(in srgb,var(--c) 18%,transparent);color:var(--c);font-weight:600}.rk-tagbtn{max-width:100%;overflow:hidden}.rk-tagedit{grid-column:2/-1;display:grid;gap:6px;padding:6px 8px;border:1px solid var(--rk-line);border-radius:8px;background:var(--rk-bg)}.rk-tagrow{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.rk-tagrow small{color:var(--rk-mute);width:52px;font-size:11px}.rk-tagedit .rk-chip[aria-pressed=true]{background:color-mix(in srgb,var(--c,var(--rk-acc)) 18%,transparent);border-color:var(--c,var(--rk-acc));font-weight:600}.rk-newtag{width:96px;min-height:26px;padding:2px 6px!important;font-size:12px!important}.rk-mfilter{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}.rk-mfilter .rk-i{width:14px;height:14px;color:var(--rk-mute)}.rk-mfilter select{min-width:0;max-width:150px;font-size:12px;padding:3px 6px}
.rk-thumb{position:relative;display:inline-flex}.rk-thumb .rk-x{position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:var(--rk-panel);border:1px solid var(--rk-line);font-size:12px;line-height:1;padding:0}.rk-imgview{all:unset;cursor:zoom-in;display:block}.rk-imgview img{display:block;height:36px;max-width:64px;object-fit:cover;border-radius:5px;border:1px solid var(--rk-line)}.rk-imgview.rk-big{cursor:zoom-out}.rk-imgview.rk-big img{height:auto;max-width:min(320px,100%)}.rk-thumb:has(.rk-big){flex-basis:100%}.rk-mref{pointer-events:none}
.rk-voicepop{display:grid;place-items:center;width:34px;border:1px solid var(--rk-line);border-radius:7px;background:none;color:var(--rk-fg);cursor:pointer}.rk-voicepop[hidden]{display:none}.rk-voicepop.rk-live{background:#e0352b;color:#fff;border-color:#e0352b}.rk-voicepop svg{width:18px;height:18px}
.rk-played{grid-column:2/-1;margin:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:var(--rk-mute);font-size:12px}
.rk-marklist i{width:10px;height:10px;border-radius:50%}
.rk-marklist textarea[data-mlabel]{grid-column:2/-1;width:100%;min-height:34px;font-size:13px!important;line-height:1.4;padding:6px 8px!important;resize:none;overflow:hidden;field-sizing:content}
.rk-x{border:0;background:none;cursor:pointer;font-size:18px;color:var(--rk-mute);line-height:1}
.rk-out details{margin-top:10px}.rk-out summary{cursor:pointer;color:var(--rk-mute);font-size:12px}
.rk-digest{white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;background:var(--rk-soft);padding:8px;border-radius:8px;max-height:320px;overflow:auto;user-select:text}
.rk-ask{display:flex;gap:6px}.rk-ask input{flex:1}
.rk-pop{position:fixed;z-index:50;display:flex;flex-wrap:wrap;gap:6px;padding:8px;background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:10px;box-shadow:0 8px 30px #0005;width:min(380px,90vw)}
.rk-pop[hidden]{display:none}
.rk-p-page .rk-p-body{padding:0}.rk-web{position:relative;height:100%;margin:0 auto;overflow:hidden;background:#fff}.rk-web iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;background:#fff;color-scheme:normal}.rk-web-info{position:absolute;inset:0;margin:0;display:grid;place-items:center;color:#333;padding:16px;text-align:center}.rk-web-info[hidden]{display:none}
.rk-pop input{flex:1 0 100%;font-size:16px!important}.rk-pop>:last-child{margin-left:auto}
.rk-pop .rk-mic{position:static}
.rk-toast{position:fixed;left:50%;width:max-content;bottom:calc(18px + var(--rk-tp,0px));transform:translate(-50%,20px);background:#14171c;color:#fff;padding:10px 16px;border-radius:10px;opacity:0;pointer-events:none;transition:.2s;max-width:min(560px,92vw);z-index:80;font-size:14px}
.rk-toast:not(.rk-show){visibility:hidden}.rk-toast.rk-show{opacity:1;transform:translate(-50%,0)}.rk-toast:has(button){display:flex;align-items:center;gap:12px;padding:6px 6px 6px 16px;width:max-content}.rk-toast button{border:0;border-radius:7px;background:#ffffff24;color:#fff;font-weight:600;padding:8px 14px;min-height:36px;cursor:pointer;white-space:nowrap;flex:none}.rk-toast button:hover{background:#ffffff3a}.rk-toast.rk-show button{pointer-events:auto}
.rk-banner{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:40;background:var(--rk-acc);color:#fff;padding:8px 12px;border-radius:10px;display:flex;gap:8px;align-items:center;max-width:min(640px,92vw)}
.rk-banner[hidden]{display:none}.rk-banner .rk-x{color:#fff}
.rk-measure{position:fixed;left:-200000px;top:0;visibility:hidden;pointer-events:none}
.rk-measure .rk-stage{position:relative}
.rk-main{display:flex;flex-direction:column;min-height:0;min-width:0}.rk-main>*{flex:none}.rk-main>.rk-stages{flex:1 1 0}
/* the play area answers to its own width, not the window's: the side panel and the tool bar take room too */
.rk-main{container-type:inline-size}
.rk-transport>*{flex:none}.rk-transport>.rk-scrub{flex:1 1 160px;min-width:80px}
@container (max-width:1040px){.rk-ismarking .rk-views button span,.rk[data-tool=measure] .rk-cmp{display:none}}
@container (max-width:620px){.rk-timeb span,.rk-time i{display:none}.rk-timeb{padding:8px 10px}.rk-transport>.rk-time{width:auto!important;min-width:4.2em}}
@container (max-width:800px){.rk-views button span{display:none}}
@container (max-width:700px){
  .rk-ismarking .rk-vbar{flex-wrap:wrap}.rk-ismarking .rk-marking{flex:1 1 100%;order:-1}
  /* one option per row: each keeps its full picture and the column scrolls, instead of four slivers squeezed into the window */
  .rk-v-grid{grid-auto-rows:max-content}
}
.rk-icon{display:grid;place-items:center;width:38px;height:38px;flex:none;border:1px solid var(--rk-line);border-radius:9px;background:var(--rk-soft);cursor:pointer;padding:0}
.rk-icon:hover{border-color:var(--rk-acc)}
.rk-short{display:none}
.rk-transport{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--rk-panel);border-top:1px solid var(--rk-line)}
.rk-transport[hidden]{display:none}
.rk-scrub{position:relative;flex:1 1 160px;display:grid;align-items:center;min-height:38px}
.rk-scrub input{width:100%;margin:0;padding:0!important;border:0!important;height:28px;touch-action:none}
.rk-moments{position:absolute;inset:0;pointer-events:none}
.rk-rt{position:absolute;left:0;right:0;top:0;bottom:0;pointer-events:none}.rk-rt i{position:absolute;top:9px;bottom:9px;min-width:3px;border-radius:2px}.rk-rt i.rk-rt-cut{background:repeating-linear-gradient(135deg,#e0352b 0 3px,#e0352b44 3px 7px)}.rk-rt i.rk-rt-speed{background:#c27c0088}.rk-rt i.rk-rt-hold{background:#2d9cff;margin-left:-1px;top:4px;bottom:4px}
.rk-alsot{display:inline-flex;align-items:center}.rk-copy{opacity:.75}
.rk-rtdo{display:flex;flex-wrap:wrap;gap:6px}.rk-rtlist{flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}.rk-rtlist small{color:var(--rk-mute)}.rk-rtchip{display:inline-flex;align-items:center;gap:2px;padding:2px 2px 2px 10px;border-radius:99px;border:1px solid var(--rk-line);background:var(--rk-panel);font-size:12.5px;border-left:4px solid #c27c00}.rk-rtchip.rk-rt-cut{border-left-color:#e0352b}.rk-rtchip.rk-rt-hold{border-left-color:#2d9cff}.rk-rtchip button{min-width:28px;height:28px;border:0;border-radius:99px;background:none;color:inherit;cursor:pointer;font-size:15px}.rk-rtchip button:hover{background:var(--rk-soft)}.rk-rtsec p{margin:4px 0 8px}
.rk-spans{position:absolute;left:0;right:0;bottom:1px;height:9px;pointer-events:none}.rk-spans i{position:absolute;bottom:calc(var(--row) * 3px);height:3px;min-width:3px;border-radius:2px;background:var(--c)}
.rk-moments span{pointer-events:auto;cursor:pointer;border-radius:3px}.rk-moments span:hover{color:var(--rk-acc-t);text-decoration:underline}
.rk-sect{position:absolute;top:7px;bottom:7px;background:color-mix(in srgb,var(--rk-acc) 22%,transparent);border-radius:4px;pointer-events:none}.rk-sect[hidden]{display:none}.rk-sect b{position:absolute;top:-5px;bottom:-5px;width:12px;margin-left:-6px;pointer-events:auto;cursor:ew-resize;touch-action:none;z-index:2}.rk-sect b::after{content:'';position:absolute;left:4px;top:0;bottom:0;width:4px;border-radius:2px;background:var(--rk-acc)}.rk-sect b[data-sect="a"]{left:0}.rk-sect b[data-sect="b"]{left:100%}
.rk-moments i{position:absolute;top:2px;bottom:2px;width:2px;margin-left:-1px;background:#f5b400;border-radius:1px}
.rk-moments span{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font:600 10px/1 system-ui,sans-serif;font-style:normal;color:#b98500;white-space:nowrap;padding-bottom:1px}
.rk-time :is(b,i){font:inherit}.rk-time{font:12px/1 ui-monospace,monospace;color:var(--rk-mute);min-width:5.5em;flex:none;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.rk-speed{font-variant-numeric:tabular-nums;width:auto;min-width:44px;padding:0 8px;font-size:13px}.rk-icon[aria-pressed=true].rk-speed,.rk-timeb.rk-on{background:var(--rk-tint);color:var(--rk-acc-t);border-color:transparent}
.rk-playb{background:var(--rk-ink);color:var(--rk-panel);border-color:transparent}.rk-playb:hover{opacity:.85}.rk-playb .rk-i{fill:currentColor}
.rk-frames button{padding:7px 8px}.rk-timeb .rk-i:first-child{width:16px;height:16px}
.rk-fly>p{margin:4px 10px 6px;font-size:12px;color:var(--rk-mute)}
.rk-speeds{display:flex;gap:3px;padding:0 6px 4px}.rk-speeds button{flex:1 1 auto;border:0;border-radius:8px;background:none;padding:7px 8px;font-size:12.5px;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer}.rk-speeds button:hover{background:var(--rk-hover)}.rk-speeds button[aria-pressed=true]{background:var(--rk-tint);color:var(--rk-acc-t);font-weight:600}
.rk-frames2{display:none}.rk-frames2 button{display:flex;align-items:center;justify-content:center;gap:6px;background:var(--rk-soft)}
.rk-vp{touch-action:none}
.rk[data-tool=look] .rk-v-grid .rk-vp{touch-action:pan-y}
.rk-v-wipe,.rk-v-overlay{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.rk-olay{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:20;display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:999px;background:#000b;color:#fff;font-size:12px;max-width:calc(100% - 20px)}
.rk-olay span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:9em}.rk-olay input{width:min(180px,30vw);accent-color:#fff}
.rk-olay .rk-chip{background:transparent;color:#fff;border-color:#fff8}.rk-olay .rk-chip[aria-pressed=true]{background:#fff;color:#000}
.rk-onion{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:15}
.rk-vp.rk-zoomed{cursor:grab}
.rk-fhead i{font-style:normal;color:var(--rk-mute)}
.rk-hold{margin-left:auto;flex:none;display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:99px;border:1px solid var(--rk-line);background:var(--rk-soft);cursor:pointer;font-size:12px;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
.rk-hold:active,.rk-hold.rk-holding{background:var(--rk-acc);color:var(--rk-acc-ink);border-color:var(--rk-acc)}
.rk-hold .rk-i{width:15px;height:15px}
.rk-hold .rk-hn{flex:none;font-style:normal;max-width:14ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rk-wipe{position:absolute;top:0;bottom:0;width:44px;margin-left:-22px;z-index:20;cursor:ew-resize;touch-action:none;display:grid;place-items:center}
.rk-wipe::before{content:"";position:absolute;top:0;bottom:0;left:50%;width:2px;margin-left:-1px;background:#fff;box-shadow:0 0 0 1px #0006}
.rk-wipe i{position:relative;width:30px;height:30px;border-radius:50%;background:#fff;box-shadow:0 2px 8px #0007}
.rk-wipe i::before{content:"‹ ›";position:absolute;inset:0;display:grid;place-items:center;color:#14171c;font:700 14px/1 system-ui,sans-serif;letter-spacing:2px}
.rk-wtag{position:absolute;top:8px;z-index:19;padding:3px 8px;border-radius:6px;background:#000a;color:#fff;font-size:12px;pointer-events:none}
.rk-wl{left:8px}.rk-wr{right:8px}
.rk-under .rk-marks{display:none}
.rk-over .rk-marks{z-index:12}
.rk-grip{display:none}
.rk-picking .rk-vp{cursor:crosshair;box-shadow:inset 0 0 0 3px var(--rk-acc)}
.rk-nudge{display:grid;grid-template-columns:repeat(3,40px) 12px 40px 40px;grid-template-rows:repeat(3,40px);gap:4px;margin:8px 0}
.rk-nudge [data-nudge="0,-1"]{grid-area:1/2}.rk-nudge [data-nudge="-1,0"]{grid-area:2/1}.rk-nudge .rk-nstep{grid-area:2/2;font-size:11px}
.rk-nudge [data-nudge="1,0"]{grid-area:2/3}.rk-nudge [data-nudge="0,1"]{grid-area:3/2}
.rk-nudge [data-nscale="-1"]{grid-area:2/5}.rk-nudge [data-nscale="1"]{grid-area:2/6}
.rk-nudge .rk-icon{width:40px;height:40px;font-size:17px}.rk-nudge .rk-nstep{font-size:12px}
.rk-reply{grid-column:2/-1;display:flex;gap:6px;align-items:flex-start;margin:0;padding:6px 8px;border-radius:8px;background:color-mix(in srgb,var(--rk-acc) 12%,transparent);color:var(--rk-ink);font-size:12px}
.rk-reply .rk-i{width:14px;height:14px;color:var(--rk-acc);margin-top:1px}
.rk-onote{font-size:13px}
.rk-mreply{fill:#cfd2ff;paint-order:stroke;stroke:#000c;font-weight:500;font-family:system-ui,sans-serif}
.rk-help{position:fixed;inset:0;z-index:70;background:#0008;display:grid;place-items:center;padding:16px}
.rk-help[hidden]{display:none}
.rk-duel{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;padding:8px 10px;background:color-mix(in srgb,var(--rk-acc) 10%,var(--rk-panel));border-top:1px solid var(--rk-line)}.rk-duel[hidden]{display:none}.rk-duel .rk-btn{min-height:36px}.rk-duel .rk-btn[data-act=duel-l],.rk-duel .rk-btn[data-act=duel-r]{font-weight:600;max-width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rk-duelq small{color:var(--rk-mute);margin-left:4px}.rk-duel .rk-x{display:grid;place-items:center;width:32px;height:32px;border:0;background:none;color:var(--rk-mute);cursor:pointer;border-radius:7px}
.rk-walkin{flex:1 1 220px;min-width:0;min-height:34px;padding:4px 8px;border:1px solid var(--rk-line);border-radius:7px;background:var(--rk-bg);color:var(--rk-fg);font:inherit}.rk-walk .rk-cq{white-space:normal!important}.rk-cq>span{color:var(--rk-mute)}.rk-cbtns{display:flex;gap:6px}.rk-cbtns .rk-btn:disabled{opacity:.4;cursor:default}.rk-swatch{display:inline-block;width:14px;height:14px;margin-right:4px;border-radius:4px;box-shadow:0 0 0 1px #0004;vertical-align:-2px}.rk-walk .rk-duelq{flex:1 1 260px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rk-walk .rk-btn[aria-pressed=true]{outline:2px solid var(--rk-acc)}.rk-walk .rk-duelq.rk-wq{display:grid;gap:2px;white-space:normal;overflow-wrap:anywhere;font-size:14px;line-height:1.35}.rk-wq>small{margin:0!important;font-size:12.5px}.rk-wq>*{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.rk-rcmp select{min-width:0;width:100%}.rk-sec.rk-rcmp label.rk-row{grid-template-columns:44px minmax(0,1fr)}.rk-rcmp label.rk-row>span{grid-column:auto}.rk-rcmp .rk-btn{margin-top:6px}.rk-rdiff{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px}.rk-rdiff th,.rk-rdiff td{text-align:left;padding:3px 6px;border-bottom:1px solid var(--rk-line);overflow-wrap:anywhere}.rk-rdiff th:first-child{padding-left:0}.rk-rdiff td{font-variant-numeric:tabular-nums}.rk-rdiff tbody th,.rk-rdiff thead th:first-child{font-weight:500;color:var(--rk-mute)}.rk-played .rk-chip svg{width:14px;height:14px;margin-right:4px;vertical-align:-2px}.rk-clipname{display:block;color:var(--rk-mute);font:11px ui-monospace,Menlo,Consolas,monospace}.rk-seen{color:var(--rk-mute);font-size:11px;align-self:center}.rk-verdict .rk-link{margin-left:auto}.rk-retestnow .rk-ring{animation:rk-ring 1.2s ease-out infinite;transform-box:fill-box;transform-origin:center}@keyframes rk-ring{from{opacity:1;transform:scale(.6)}to{opacity:0;transform:scale(1.15)}}
.rk-find{position:sticky;top:0;z-index:3;background:var(--rk-panel);padding:8px 0 6px;display:flex;align-items:center;gap:8px}.rk-find input{flex:1;min-width:0}.rk-find small{color:var(--rk-mute);font-size:12px;white-space:nowrap}.rk-find small:empty{display:none}.rk-find input{height:32px}.rk-pbody>.rk-find{margin:0 -12px;padding-left:12px;padding-right:12px}.rk-tok[hidden],.rk-tsec[hidden],.rk-mix[hidden],.rk-since[hidden]{display:none}
.rk-helpcard.rk-valscard{width:fit-content;min-width:min(420px,100%);max-width:min(1100px,100%)}.rk-vscroll{overflow:auto;max-height:calc(100dvh - 190px);margin:8px 0;border:1px solid var(--rk-line);border-radius:8px}.rk-valt{border-collapse:collapse;font-size:12.5px;min-width:100%}.rk-valt th,.rk-valt td{padding:0;border-bottom:1px solid var(--rk-line);text-align:left;white-space:nowrap}.rk-valt thead th{position:sticky;top:0;background:var(--rk-panel);z-index:1}.rk-valt tbody th{position:sticky;left:0;background:var(--rk-panel);padding:5px 10px;font-weight:500;max-width:180px;overflow:hidden;text-overflow:ellipsis}.rk-valt thead .rk-vcur button{color:var(--rk-acc-t)}.rk-valt tr.rk-vgrp th{padding:12px 10px 4px;font-size:12px;font-weight:600;position:static;max-width:none;overflow:visible}.rk-vgrp span{position:sticky;left:10px}.rk-valt thead th:first-child{left:0;z-index:2}.rk-valt button{all:unset;box-sizing:border-box;display:flex;gap:5px;align-items:center;width:100%;padding:5px 10px;cursor:pointer;font-variant-numeric:tabular-nums}.rk-valt td button:hover:not(:disabled){background:color-mix(in srgb,var(--rk-acc) 14%,transparent)}.rk-valt button:focus-visible{outline:2px solid var(--rk-acc);outline-offset:-2px}.rk-valt td button:disabled{cursor:default}.rk-valt thead button{font-weight:600}.rk-valt .rk-vdiff{background:color-mix(in srgb,var(--rk-acc) 9%,transparent)}.rk-valt .rk-vcur{box-shadow:inset 2px 0 0 var(--rk-acc),inset -2px 0 0 var(--rk-acc)}.rk-valt i{width:12px;height:12px;border-radius:3px;box-shadow:0 0 0 1px #0004;flex:none}.rk-valt small{color:var(--rk-mute)}.rk-holdown{touch-action:none;user-select:none;-webkit-user-select:none}
.rk-helpcard{background:var(--rk-panel);border:1px solid var(--rk-line);border-radius:14px;padding:16px 18px;max-width:760px;width:100%;max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 20px 60px #0006}
.rk-helpcard header{display:flex;justify-content:space-between;align-items:center;font-size:17px}
.rk-steps{padding-left:20px;margin:10px 0}.rk-steps li{margin:6px 0}
.rk-steps i{font-style:normal;font-weight:600}
.rk-keys{columns:3 190px;column-gap:22px}.rk-keys section{break-inside:avoid;margin-bottom:10px}
.rk-keys h4{margin:6px 0;font-size:12px;color:var(--rk-mute)}
.rk-keys ul{margin:0;padding-left:16px;font-size:13px}.rk-keys li{margin:4px 0}
.rk-kbd{margin:0;display:grid;grid-template-columns:auto 1fr;gap:5px 10px;align-items:baseline;font-size:13px}.rk-kbd dt{white-space:nowrap}.rk-kbd dd{margin:0}
kbd{font:11px/1 ui-monospace,monospace;padding:2px 5px;border:1px solid var(--rk-line);border-bottom-width:2px;border-radius:4px;background:var(--rk-soft)}
.rk [hidden]{display:none!important}
.rk-audit{position:fixed;z-index:90;left:12px;top:64px;max-width:min(520px,90vw);max-height:60vh;overflow:auto;background:#1b1f27;color:#f2f4f7;border:2px solid #e5534b;border-radius:10px;padding:10px 12px;font-size:12px;box-shadow:0 12px 40px #0007}
.rk-audit ol{margin:6px 0 0;padding-left:18px}.rk-audit .rk-x{float:right}
.rk-coach{flex:0 1 auto;overflow:auto;margin:0 12px 6px;padding:12px 14px;border-radius:12px;background:var(--rk-tint);font-size:13.5px}
.rk-alone .rk-rate label{pointer-events:none}.rk-alone .rk-rate input[type=radio]{display:none}
.rk-coach[hidden]{display:none}.rk-coach p{margin:0 0 8px}
.rk-coach header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:14px}.rk-coach header .rk-btn{min-height:32px;padding:4px 14px;flex:none}.rk-coach .rk-changes{margin-bottom:0}.rk-coach .rk-changes+p{margin:8px 0 0}
.rk-first{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:8px}.rk-first li{display:grid;grid-template-columns:18px minmax(0,1fr);gap:9px;line-height:1.4}.rk-first .rk-i{margin-top:1px;color:var(--rk-acc-t)}
.rk-inses .rk-send{display:none}.rk-nextp{font-weight:600;background:var(--rk-tint);border-color:transparent;color:var(--rk-acc-t)}
@media (max-width:760px){.rk-inses .rk-title{display:none}.rk-inses .rk-tabs{order:0;flex:1 1 0;min-width:0;padding-bottom:0}}
.rk-recap{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 8px}.rk-recap span{padding:3px 10px;border-radius:99px;background:var(--rk-soft);font-size:13px;overflow-wrap:anywhere}
.rk-sentcard{max-width:540px}.rk-sentcard header b{display:flex;align-items:center;gap:8px}.rk-sentcard header .rk-i{color:#34a853}.rk-handover{display:grid;gap:8px;margin:12px 0}.rk-handover section{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px;border:1px solid var(--rk-line);border-radius:11px}.rk-handover p{margin:2px 0 0;font-size:13px;color:var(--rk-mute);overflow-wrap:anywhere}.rk-handover code{font:12px ui-monospace,monospace;color:var(--rk-ink)}.rk-sentcard details{margin:10px 0 14px}.rk-sentcard summary{cursor:pointer;font-size:13px;color:var(--rk-mute)}
@media (min-width:1280px){
  .rk-body{grid-template-columns:auto minmax(0,1fr) 360px}
}
@media (max-width:1340px) and (min-width:761px){.rk-marking .rk-sw:not([aria-pressed=true]) span{display:none}}
@media (max-width:1100px) and (min-width:761px){
  .rk-edbar{gap:4px;font-size:12px}.rk-edbar .rk-btn{padding:5px 6px;font-size:12px}.rk-edbar .rk-btn .rk-i{display:none}
  .rk-body{grid-template-columns:auto minmax(0,1fr) 280px}
  .rk-v-side{grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}
}
@media (max-width:760px){
  .rk{--rk-bar:calc(58px + env(safe-area-inset-bottom,0px));grid-template-rows:auto minmax(0,1fr)}
  claude-header.rk-top,.rk-top{gap:4px 6px;padding:5px 8px}
  .rk-title{flex:1 1 0}
  .rk-title b{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .rk-title span{display:none} /* the question heads the Feedback tab */
  .rk-top .rk-tabs .rk-badge{width:8px;height:8px;padding:0;border-radius:50%;font-size:0;background:var(--rk-acc)}
  .rk-tabs{flex:1 1 100%;order:5;padding-bottom:2px}
  .rk-tabs button{padding:6px 11px;min-height:38px;flex:none}
  .rk-tabs kbd,.rk-kbd{display:none}
  .rk-cmp select{flex:1;max-width:none;min-height:40px}
  .rk-views{display:grid;grid-template-columns:repeat(auto-fit,minmax(62px,1fr))}.rk-views button,.rk-views button span{display:flex}.rk-views button{flex-direction:column;justify-content:center;gap:3px;padding:7px 2px!important;font-size:11px;text-align:center;line-height:1.15;white-space:normal}
  .rk-fly{left:8px!important;right:8px;width:auto;top:auto!important;bottom:calc(var(--rk-bar) + 6px)!important}.rk-fly[data-name=ways]{max-width:none}.rk-fly[data-name=more]{top:54px!important;bottom:auto!important}.rk-fly>button{min-height:44px}
  .rk-menu{left:8px!important;right:8px;top:auto!important;bottom:calc(var(--rk-bar) + 6px)!important;max-width:none}
  /* above the pictures there is no bar; the marking bar takes the place of the panel's tabs, right above the tools */
  .rk-vbar{display:contents}.rk-ask-q,.rk-viewb{display:none!important}
  .rk-marking{position:fixed;z-index:34;left:0;right:0;bottom:var(--rk-bar);min-height:54px;display:grid;grid-template-columns:6fr 2fr;align-items:center;gap:4px 8px;padding:6px 8px;background:var(--rk-panel);border-top:1px solid var(--rk-line);box-shadow:0 -6px 20px #0002}
  .rk-marking button{min-width:40px;height:42px;flex:1 1 0;padding:0 4px}.rk-marking>div.rk-means{order:-1;grid-column:1/-1;padding:0;border:0}.rk-marking>div.rk-edits{padding-left:6px}.rk-marking .rk-sw i{width:15px;height:15px}
  .rk-marking[data-kind=measure]{display:block}.rk-marking>div.rk-meas{flex-wrap:wrap;gap:6px}.rk-meas .rk-mread{order:-1;flex:1 1 100%;max-height:52px;min-height:20px}.rk-meas .rk-icon{flex:none;margin-left:auto}
  .rk-marking[data-kind=pin]>div.rk-edits{grid-column:1/-1;display:none}
  .rk-ismarking .rk-main{padding-bottom:calc(100px + var(--rk-bar))}.rk-ismarking[data-tool=pin] .rk-main{padding-bottom:calc(54px + var(--rk-bar))}
  .rk-fly kbd{display:none}
  .rk-long{display:none}.rk-short{display:inline}
  .rk-seg button{min-height:40px;padding:8px 9px}.rk-icon{width:40px;height:40px}
  .rk-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
  .rk-main{padding-bottom:calc(var(--rk-sheet,54px) + var(--rk-bar))}
  .rk-tools{position:fixed;z-index:35;left:0;right:0;bottom:0;width:auto;height:var(--rk-bar);padding:4px 6px calc(4px + env(safe-area-inset-bottom,0px));flex-direction:row;align-items:center;gap:2px;border-right:0;border-top:1px solid var(--rk-line);overflow:hidden}
  .rk-tools button{flex:1 1 0;min-height:48px}.rk-railview{display:flex!important}.rk-tools [data-act="redo"]{display:none}
  .rk-rtdo{gap:4px}.rk-rtdo .rk-btn{padding:6px 9px}
  .rk-tools hr{display:none}
  .rk-panel{position:fixed;z-index:30;left:0;right:0;bottom:var(--rk-bar);height:var(--rk-sheet,54px);border:1px solid var(--rk-line);border-bottom:0;border-radius:16px 16px 0 0;overflow:hidden;box-shadow:0 -8px 30px #0003;transition:height .22s ease}
  .rk[data-sheet=drag] .rk-panel{transition:none}
  .rk-grip{display:grid;flex:none;place-items:center;height:22px;border:0;background:none;cursor:grab;touch-action:none;width:100%}
  .rk-grip i{width:44px;height:5px;border-radius:3px;background:var(--rk-line)}
  .rk-phead{margin:0 8px 6px}.rk-fold{display:none}
  .rk[data-sheet=peek] .rk-pbody{visibility:hidden}
  .rk-stages{padding:6px;gap:6px}.rk-widths>span{display:none}.rk-widths input{width:64px}
  .rk-v-side{grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr))}
  .rk-v-grid{grid-template-columns:minmax(0,1fr)}
  .rk-fhead{padding:4px 8px;font-size:12px}.rk-fhead span,.rk-fhead>em:not([class]){display:none}
  .rk-transport{gap:6px;padding:12px 8px 4px;border-top:0}.rk-transport .rk-frames{display:none}.rk-frames2{display:flex;margin-top:2px}.rk-frames2 button{min-height:42px}
  .rk-speeds button{min-height:40px;padding:7px 4px}
  .rk input,.rk select,.rk textarea{font-size:16px!important}
  .rk-row{grid-template-columns:84px minmax(0,1fr) 22px}
  .rk-marklist li{grid-template-columns:10px 16px minmax(0,1fr) 28px}.rk-marklist textarea[data-mlabel]{font-size:16px!important}
  /* what you judge on top with its close button, the answers in a row of their own */
  .rk-walk:has(.rk-wq){justify-content:stretch;gap:6px 8px}.rk-walk .rk-duelq.rk-wq{flex:1 1 calc(100% - 48px)}.rk-walk:has(.rk-wq)>.rk-x{order:1}.rk-walk:has(.rk-wq)>.rk-btn,.rk-walk:has(.rk-wq)>.rk-walkin{order:2;flex:1 1 auto;justify-content:center;min-height:42px}
  .rk-lastlist .rk-chip{min-height:38px;padding:6px 14px;font-size:13px!important}.rk-verdict .rk-link,.rk-jump,.rk-votes .rk-link,.rk-votes li,label.rk-row.rk-showlast,.rk-foldbox summary,.rk-mfilter summary,.rk-hsee,.rk-newdo .rk-link{min-height:40px}
  /* a finger: taller rows, bigger thumbs, and one place at the end of a row: ×3 or the dropper, then back to how it was once changed */
  .rk-tok{grid-template-columns:minmax(56px,var(--rk-nm,104px)) minmax(0,1fr) 40px;min-height:44px}.rk-tok.rk-changed::before{top:20px}
  .rk-acts>*{width:40px;height:40px}.rk-tok.rk-changed .rk-spread{display:none}.rk-dropper{width:40px;height:40px}
  .rk input.rk-range{height:40px!important}.rk-range::-webkit-slider-thumb{width:22px;height:22px}.rk-range::-moz-range-thumb{width:22px;height:22px}
  .rk-nbox,.rk .rk-ctl input[type=color],.rk .rk-ctl .rk-hex,.rk-ctl select{height:38px}.rk-nbox,.rk-find input{font-size:16px}.rk .rk-ctl input[type=color]{width:40px}.rk .rk-switch{width:48px;height:28px;background-image:radial-gradient(circle,#fff 10px,#fff0 10.7px);background-size:28px 28px}.rk .rk-switch:checked{background-position:20px 0}
  .rk-about .rk-btn,.rk-movesec .rk-btn,.rk-edbar .rk-btn{min-height:40px}.rk-find input{height:40px}.rk-mixc,.rk-parts .rk-chip{min-height:38px}.rk-mix .rk-x{width:40px;height:40px}
  .rk[data-sheet=peek] .rk-edbar{display:none}.rk-edbar{padding:4px 12px}
  .rk-walk:has(.rk-cq){display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:6px}.rk-walk .rk-cq{order:-2}.rk-walk:has(.rk-cq)>.rk-x{order:-1;width:40px;height:40px;align-self:start}.rk-cbtns{grid-column:1/-1}.rk-cbtns .rk-btn{flex:1 1 0;justify-content:center;min-height:42px}
  .rk-valt th:first-child{max-width:112px}.rk-valt tbody th{padding:6px 8px}.rk-valt button{min-height:40px;padding:5px 8px}
  .rk-pop{left:8px!important;right:8px;top:auto!important;bottom:calc(var(--rk-kb,0px) + 8px);width:auto}
  .rk-toast{bottom:calc(var(--rk-sheet,54px) + var(--rk-bar) + var(--rk-tp,0px) + 10px)}
  .rk-banner{top:auto;bottom:calc(var(--rk-sheet,54px) + var(--rk-bar) + 10px)}
  .rk-handover section{grid-template-columns:20px minmax(0,1fr)}.rk-handover .rk-btn{grid-column:2;justify-self:start}
  .rk-wtag{font-size:11px}
  .rk-stages.rk-sheet{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.rk-cbar button{height:38px}
  .rk-cal{padding:4px}.rk-cal .rk-helpcard{max-width:none;width:100%;padding:14px 8px}
  .rk-ckb button:not(.rk-link){min-height:40px;padding:6px 12px;font-size:14px}.rk-ckb .rk-link{min-height:40px;padding:6px}
  .rk-setbar .rk-setname small{display:none}.rk-setbar .rk-setv{order:-2}.rk-setbar .rk-setdiff{order:-1}
}
/* A window with little height too (a page zoomed in to 300 or 400%, a small phone on its side): there is no room for a picture between
   fixed bars, so everything goes under each other and the page scrolls. The tools stay at the bottom. */
@media (max-width:760px) and (max-height:420px){
  body{overflow:auto}.rk,.rk .rk-body{display:block;height:auto}.rk .rk-body{padding-bottom:var(--rk-bar)}
  .rk .rk-main{padding-bottom:0}.rk .rk-main>.rk-stages{flex:none;overflow:visible;grid-template-rows:none;grid-auto-rows:calc(56vw + 40px)}.rk .rk-main>.rk-stages.rk-sheet{grid-auto-rows:auto}
  .rk .rk-panel{position:static;height:auto;overflow:visible;box-shadow:none}.rk .rk-grip{display:none}.rk .rk-pbody{flex:none;visibility:visible!important;overflow:visible}
  .rk .rk-title b,.rk .rk-title span{white-space:normal}.rk .rk-toast{bottom:calc(var(--rk-bar) + 8px)}
}
@media (prefers-reduced-motion:reduce){.rk *:not(.rk-screen *),.rk *:not(.rk-screen *)::before,.rk *:not(.rk-screen *)::after{transition:none!important;animation:none!important}}
/* Windows' high contrast paints over backgrounds: what is on says so in its colors, and the pictures and mark colors stay as they are */
@media (forced-colors:active){.rk-vp,.rk-cpic,.rk-sw i,.rk-marklist i,.rk-stars,.rk-moments i,.rk-spans i,.rk-tok input[type=color]{forced-color-adjust:none}.rk button,.rk .rk-frame,.rk .rk-pop,.rk .rk-toast,.rk .rk-helpcard{border:1px solid ButtonBorder}.rk .rk-star,.rk .rk-link{border:0}.rk .rk-star{color:CanvasText}
.rk :is(button,label):is([aria-pressed=true],[aria-selected=true],[aria-checked=true]):not(.rk-star),.rk .rk-frame.rk-on{outline:3px solid Highlight;outline-offset:-3px}.rk .rk-appr label:has(input:checked){outline:3px solid Highlight;outline-offset:-3px}.rk :focus-visible{outline:3px dashed CanvasText!important;outline-offset:1px!important}}
/* hidden always wins, and comes last, over a kit class that sets display (an empty menu once showed as a pill at the top left) */
[class^="rk-"][hidden],[class*=" rk-"][hidden]{display:none!important}
`;
  document.head.prepend(css);
}
})();
