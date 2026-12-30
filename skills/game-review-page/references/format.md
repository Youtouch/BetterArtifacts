# Review page format

A review page is a normal HTML file with four kinds of content. Start from `kit/starter.html`.

```html
<style>/* shared styles, using var(--token) */</style>
<script type="application/json" id="rk-config">{ ...config... }</script>
<template data-template="today">...</template>   <!-- one per option, or shared -->
<script src="../../kit/review-kit.js"></script>  <!-- the build inlines it -->
<script>ReviewKit.mount('name', factory)</script> <!-- only for things that move or make sound -->
```

Also put `<title>` and, right after it, `<meta name="claude:search" content="...">` (one or two sentences).

## Config

| Field | Meaning |
|---|---|
| `format` | `betterartifacts.review/1.0`: the Review Format version ([spec](../../../spec/review.md)). `review.mjs new` writes it. |
| `review` | Stable id for this question, like `combat-hud`. Letters, digits, `-`. Same id across rounds. |
| `round` | 1, 2, 3… Feedback is stored per round. |
| `title`, `question` | Shown in the top bar. The question is what the developer answers. |
| `view` | `single`, `side`, `wipe`, `overlay` (one over the other, see-through or differences only) or `grid`. Default: grid when there are 4 options or fewer. Phones always start in single. |
| `loop` | Length of one loop in seconds, for mounts (media use their own length). Turns on the timeline. |
| `fps` | The rate of a capture from the game, like `60`: one frame step is then one of its frames, and marks name the frame. A step is 1/30 s without it, which skips every second frame of a 60 fps capture. |
| `screens` | `"views"`: the `data-screen` parts are cameras on the same moment (shooter, side, target), so switching keeps the time and the row above the picture says View from. |
| `moments` | `[{ "t": 0.55, "label": "Contact" }]`: key beats shown on the timeline and named in marks' times. |
| `stage` | `{ width, height, backdrop }` in game pixels, 1920x1080 by default (1280x720 for review.json panels). The page scales it to fit. `backdrop` is a template id drawn behind every option, or a CSS background. |
| `tokens` | The knobs. See below. |
| `options` | Today first, then proposals. See below. |
| `set` | Many pictures in one review, in place of `options` and templates: `{ "folder": "shots", "limit": 15 }` to choose from, `{ "before": "old", "after": "new" }` to accept or reject each change, or `items`; `"ask": "pages"` for the pages of a document. See [docs/PICTURES.md](../../../docs/PICTURES.md). |

- `print`: a printed piece: `{ "width": 210, "height": 297, "unit": "mm", "bleed": 3, "safe": 5, "fold": [105] }`, the size once cut. Trim, bleed, margin
  and folds are drawn, marks come back in mm, and pictures with too few pixels for that size are named. Leave `stage` out. See [For print](../../../docs/PICTURES.md#for-print).
- `checklist`: what to go through before the decision, see Checklist below.
- `widths`: `[390, 768, 1280]`, or `[{ "name": "Phone", "width": 390, "height": 844 }]`: a live web page, form or menu (`html` or `page` panels, or templates)
  looked at in several widths. A row above the pictures switches between them, an edge drags to any width between, All widths puts them
  beside each other, and a note keeps the width it was made at (`[at 390 px, Phone, 506 px down]`). The markup is laid out in that many pixels, edge
  to edge, and the page is as high as it comes out; panels go under each other. Write the CSS as for the web: `@media` rules on `width` and the
  units `vw` and `vh` answer to the page's width, not the browser window. `height` is what `100vh` is. Still about the window: `@media` on height or
  orientation, `matchMedia` and `<picture media>`; use `@container` or a token, or give the page as a `page` panel, where all of it answers to that width. Don't draw a phone version in a second panel: let the one page
  answer to its width. Screenshots taken at several widths are pictures: put them in a `set`.
- `theme`: the page in the game's look. `{ "accent": "#e8b64c", "mode": "dark", "stage": "#000000", "font": "Inter, sans-serif" }`.
- `from`: `"Mia"`: the person the feedback goes back to, when a person sends the page rather than an agent. The page then says "Send the file to Mia" where it would speak of the agent.
- `onion`: `{ "frames": 6, "every": 0.06 }`: the onion skin's trail length and the game time between its frames. The developer turns it on (N); it trails canvases and clips.
- `controls`: `{ "move": true, "sound": false, "backdrop": true, "onion": true }`: the kit shows a control only where the page has something for it (move for parts smaller than a whole panel, Sound where anything can play a sound, backdrop on pages drawn over the stage, onion skin when a canvas or clip moves; music-only pages drop the picture tools). Set one here to force it on or off.
- `where`: `{ "part": "where it lives in the game" }`, see Templates below.
- `record`: seconds of input a mark keeps after the developer played a playable option (default 10).
- `blind`: `true` hides option names, summaries and what changed, and shuffles the order (Today too), until the developer picks or presses Show the names. Use it for feel, timing and sound, where knowing which is Today biases the pick. The digest says `picked blind`.
- `sweep`: `"height 10 14 18"` (or `{"token": "height", "values": [10, 14, 18]}`) adds one option per value, Today with only that token changed, labelled from the token ("Jump height 14px"). For tuning one feel value; the developer's ×3 button does the same on the page.
  `accent` colors the kit's buttons and selection (text on it turns dark or light by itself), `mode` fixes light or
  dark, `stage` is the color behind the options, `font` the kit's own text.

### Checklist

```json
"checklist": [ "No spelling mistakes",
  { "text": "The logo is the 2026 one", "required": true, "part": "logo", "help": "Two leaves, not three.", "group": "Brand" },
  { "text": "The offer says who it is for", "for": "Legal", "screen": "page-3.png" } ]
```

Feedback shows it above the decision, on every kind of page: Yes, No or Doesn't apply on each, a note (opened on No), how many
are left, and Show me, which goes to the `option`, `screen` (a picture of a set), `t` (seconds) and `part` you give. Word each as
a statement, so Yes means it is fine; ten that matter get read, forty don't. `for` is a reviewer's name or a role: with a name
typed in, other people's checks fold away. `required` ones still open are asked about once on Send, and then it goes: a page
can't hold anyone back, and a reviewer who can't answer has to be able to say so (PageProof does refuse the approval until
every item is ticked). For all of them: `{ "required": true, "items": [...] }`. `next` leaves out what passed and brings
back what failed, with their note and your answer to `check#<id>`.

Starting points, to cut down to what this review shows:

- **App store release** (from Apple's list of common rejections): Every link opens · The privacy policy says what is collected and
  how to have it deleted · No placeholder text or pictures left · The screenshots show the app as it is · Each permission says
  why it is asked for · The test account in the review notes works
- **Accessibility basics** (from W3C's Easy Checks): Every picture that says something has a text alternative · Text stands out from
  what is behind it · Everything can be reached and seen with the Tab key alone · It still works at 200% zoom · Every field has a
  visible label · Videos have captions
- **Print** (from printers' own preflight lists): Names, dates, prices and phone numbers are right · The QR code opens the right page ·
  Backgrounds run out to the bleed · Nothing important sits near the trim or on a fold · Pages are in order · Pictures are
  sharp at the printed size

### Tokens

```json
"accent": { "type": "color", "label": "Accent", "group": "Colors", "alpha": true, "hint": "Shown as a tooltip" }
```

| `type` | Value | CSS gets | Control |
|---|---|---|---|
| `color` | `#rrggbb`, or `#rrggbbaa` with `"alpha": true` | the color | color picker + hex |
| `number` | number, needs `min`, `max`, `step` | the bare number | slider + field |
| `px` | number, needs `min`, `max`, `step` | `12px` | slider + field |
| `select` | one of `options: [...]` | the string | dropdown |
| `bool` | `true` / `false` | `1` / `0`, plus class `is-<name>` on the screen | checkbox |
| `text` | string | a quoted CSS string, usable in `content:` | text field |

Use them as `var(--name)` in CSS, `calc(var(--size) * 2)`, `color-mix(in srgb, var(--accent) 40%, transparent)`,
or `.is-labels .bar b { display:block }` for bools. Mounts get them as `tokens['name']`.

`group` decides the section in the Tweak panel. The developer can mix and match whole groups from different options
(Sound from Arcane, Colors from Today), so group by what someone would want to take together.

### Options

```json
{ "id": "a", "label": "Focused", "summary": "One or two sentences: the idea and why.",
  "template": "a", "tokens": { "accent": "#2ee6c5", "...": "every token" },
  "media": { "type": "video", "src": "clips/a.mp4", "rate": "speed", "volume": "vol" } }
```

- `id`: `today` for the first one, then `a`, `b`, `c`. The developer presses 1-9 to switch.
- `template`: which `<template data-template>` to clone. Defaults to the id. Options that differ only in tokens
  share one template.
- `tokens`: set every token for every option. `check.mjs` tells you which are missing.
- `media` (optional): `image`, `video` or `audio`, with `src` a local file or `data:` URL. `rate` and `volume`
  name number tokens that drive playback speed and volume. A template, if there is one, sits on top of the media,
  so you can draw UI over a video.

### Round 2 and later: say what changed

```json
{ "round": 2,
  "changes": ["You picked Snappy, so both new options are variations of it.", "Weighty and Floaty air are gone."],
  "options": [
    { "id": "today", "...": "unchanged" },
    { "id": "a", "label": "Snappy", "tokens": { "jump-height": 145, "...": "every token" },
      "was": { "jump-height": 135 }, "changes": ["Jumps 10 px higher (your mark 1)."] },
    { "id": "b", "label": "Snappy, heavy landing", "new": true, "changes": ["Takes the landing from Weighty."], "...": "" }
  ] }
```

- `changes` (top level): shown once as a card when the developer opens the round, and in the Feedback tab.
- `was`: the previous value of each token you changed on that option. The tab says "changed", each changed
  value shows "was 135", and Hold for round 1 (or holding B) shows the old values in place.
- `new: true`: the tab says "new". `changes` on an option: listed at the top of its Tweak panel.
- `check.mjs` warns on round 2+ pages that say nothing about what changed.

## Templates and parts

Templates are absolutely positioned in stage pixels inside `.rk-screen` (which is `position:absolute; inset:0`).
Mark every piece the developer might talk about with `data-part="name"`:

- Names come back in feedback: `dislike cross out [minimap]`, `layout: chat hidden`. Use the game's own names.
- Parts can nest (`vitals` holds `health` and `stamina`). Clicking a selected part with the move tool selects its parent.
- A part name must be unique within a template. Use the same name for the same thing across options.
- Say where each part lives in the game, so feedback on it lands in the right file: `"where": { "minimap":
  "Assets/UI/HUD/Minimap.prefab", "chat": "Assets/Scripts/UI/ChatLog.cs" }` in the config (any text: a prefab
  path, a node path, a source file and line), or `data-src="..."` on the part when one option differs. The page
  shows it under the mark and the selected part, and the digest adds a `WHERE` line.
- The move tool composes with your own `translate`/`scale`, so `translate:-50% 0` centering is safe.
  It does not touch `transform`, which mounts may use for shake.

In `html` panels and templates, keep the app's own class names, `data-testid`, and `data-component` or `data-source` attributes: a note then comes back with the
element under it (`on <button.pay "Pay now"> 320×48, …`), so you find it in the code. Keep words as text in the markup (or a `text` token), not in
a picture or drawn by a script: the developer can press them and type what they should say (`change words "…" → "…"`).

## Mounts

```js
ReviewKit.mount('impact', (el, tokens, ctx) => {
  // el: the element with data-mount="impact" (can also be a data-part)
  // tokens: this option's values
  // ctx: { option, label, stage:{width,height}, loopLength, loop, playing, speed, time(), active(), sound(),
  //        focus(state), resumed, takeKeys(on), coarse }  (the last four are for playable mounts)
  let t = tokens, raf = 0;
  const frame = () => { raf = requestAnimationFrame(frame); draw(t, ctx.time()); };
  raf = requestAnimationFrame(frame);
  return {
    update(tokens) { t = tokens; }, // a token changed: replay sound if a sound token changed
    destroy() { cancelAnimationFrame(raf); },
    // optional: replay(), play(), pause(), loop(on), rate(r)
  };
});
```

- Draw every frame from `ctx.time()`: seconds into the page's shared loop. The kit owns play, pause, scrub,
  frame step and slow motion, so a mount that draws from `ctx.time()` gets all of them, in sync with every
  other option, without any code of its own. Set `"loop"` in the config so the kit knows the length.
- Play a one-shot sound when `ctx.time()` crosses its moment, not on a timer, so scrubbing and slow motion stay right.

- `ctx.sound()` is true only for the option in focus with sound on. Check it every time before playing.
- `ReviewKit.audio()` returns a shared `AudioContext` that starts on the developer's first click or key.
- Playable mounts (the developer controls the option):
  - Put buttons the mount handles itself under `data-control` (`<button data-control="play">`). The kit ignores
    clicks, drags and zoom gestures that start on them.
  - On Play, call `ctx.focus('play')`. It returns `false` when bringing the option into focus re-drew it (side or
    wipe view); the new mount then gets `ctx.resumed === 'play'` and starts playing itself. Check `ctx.resumed` at
    the end of the mount.
  - `ctx.takeKeys(true)` turns the review shortcuts off while this option is in focus, so arrows, Space and digits
    reach the game. `ctx.takeKeys(false)` on stop and in `destroy()`. Ignore keys typed into inputs.
  - `ctx.coarse` is true on a touch screen: show on-screen buttons (press and hold with pointer events).
  - While the option has the keys, the kit records them (and `[data-control]` button presses as `control:<name>`)
    for the next mark. Return `playback(play)` to offer **Replay**: `play.presses` is `[{ key, at, held }]`
    (keys by name: `ArrowRight`, `Space`, `D`; `at` and `held` in seconds of game time). Run them through the
    same step as live play, from a fresh start. See `examples/jump-feel`.
  - Step the sim with real time × `ctx.speed` through an accumulator, and freeze it when `!ctx.playing`, so slow
    motion and pause still work while playing. Stop playing when `!ctx.active()`.
- Mounts are not run on the hidden measuring stage, so feedback positions are computed from the template alone.

## What the kit stores

Feedback goes to the page database at `feedback/<review>-r<round>-<user>` as the feedback JSON documented in
`docs/FEEDBACK.md`. The page also listens to `agent/<review>`: write `{ "message": "..." }` there to show a
banner ("From your agent: ...").

## Short form (kit 0.6): fewer tokens to write

Everything above still works. This is the shorter way, and the one to use from a game engine.

### One string per token

```json
"tokens": {
  "gap":    "px 0..40 =12 @Layout :Slot gap ~Assets/UI/Theme.asset#grid.spacing",
  "fade":   "ms 0..800/10 =250",
  "mode":   "slide|fade|pop =fade",
  "labels": "bool =true",
  "title":  "text =Ember_Keep",
  "accent": "color =#e8b64c @Colors",
  "shot":   "image =captures/today.png"
}
```

| Piece | Means |
|---|---|
| `0..40`, `0..1/0.05` | min..max, optional /step (a sensible step is picked if left out) |
| `=12` | the default: every option gets it unless it says otherwise; `_` in text becomes a space |
| `px` `ms` `s` `deg` `deg/s` `%` `hz` `x` `db` `bpm` `m` | the unit (`m` is metres, for distances in a 3D game); ms, s, deg and % are added in CSS (`var(--fade)` is `250ms`); deg shows as ° and deg/s as °/s beside the value |
| `slide\|fade\|pop` | a choice |
| `color` `bool` `text` `image` | the type, when the default doesn't say it |
| `@Group`, `:Label` | Tweak panel group and label (`_` is a space in groups; the label runs to the next `~` or `?`) |
| `flex-start=Left\|center` | a choice with a display name: the value before `=`, the name after it (`_` is a space) |
| `?Where it sits` | the hint shown as a tooltip; every setting should have one |
| `~path` | where the value lives in the game, given back with the developer's pick so it can be written back |

`image` tokens are not sliders: they switch a picture per option (`{shot}` in a panel or `data-src`), and in CSS
they are `url(...)`.

### Options list only what differs

Options inherit every value from the first option (Today), or from the option named in `"extends"`. Write only
what changes. `check.mjs` warns when an option repeats more than 3 values it would inherit.
An option with no template of its own uses the first `<template data-template>`.

### Built-in blocks: one line for a whole system

`"flame": "particles @Flame ~/Game/FX/DA_Fire.Flame"` expands to `flame-rate`, `flame-life`, `flame-speed`… each
with its range, label and group, and with `~/Game/FX/DA_Fire.Flame.rate`, `.sizeEnd` and so on as its source.
Options set them as `"flame-rate": 120`. Put `<div data-block="particles" data-use="flame">` in a template, or use
a panel.

| Block | Values | Draws |
|---|---|---|
| `particles` | rate, burst, life, speed, spread, angle, gravity, drag, jitter, size, size-end, color, color-end, fade, shape (dot, square, streak, spark), glow, start, emit-for | a deterministic emitter on the shared clock (`data-origin="0.5,0.9"`) |
| `motion` | duration, delay, stagger, ease, from, distance, fade | animates the `[data-motion]` children in on every loop |
| `curve` | (reads a motion set: `data-use="enter"`) | the easing graph with a moving dot |
| `sfx` | wave, pitch, pitch-end, attack, decay, filter, volume, at | a synthesized sound with a play button; `at` plays it at that loop time |
| `table` | `"data": {"weapons": {"columns": [...], "rows": [...]}}` | a balance sheet: a cell written `"=dmg * rate"` is worked out from the values; columns take `expr`, `bar`, `fmt`, `lowerIsBetter`; arrows show the change against Today |
| `sequence` | `"data": {"intro": {"fade": "xfade", "beats": [{"label": "Wide: the arena", "dur": "wide", "say": "...", "bg": "#223", "image": "{board}"}]}}` | a cutscene or any run of timed beats: the shot on screen, its subtitle, and a strip of beats sized by length (click one to jump to it). `dur` is seconds, a token or an expression; a beat at 0 s is cut from that option; a line faster than `wps` words a second (3) is flagged. Today's beats become the key moments |
| `map` | `"data": {"maps": {"loop": ["#####", "#S.E#", "#####"]}, "legend": {"#": {"color": "{wall}", "solid": true}}}` | a level layout from rows of characters, with the shortest route from `S` to `E`, enemies (`e`) near it, item counts, and a walker at `speed` tiles a second. Panel: `{"map": "{layout}", "speed": 5, "near": 2}`. Built-in legend: `#` wall, `.` floor, `e` enemy, `k` key, `h` health, `c` cover, `d` door, `~` water, `^` hazard, `s` secret |
| `dialogue` | cps (letters typed a second, 0 shows the line whole), hold, width, lines, size, pad, page (a long line goes on to a next page; off, it is cut), portrait (none, left, right), name, bg, color, opacity, radius | the lines of a scene typed into a text box on the shared clock: `"data": {"forge": {"scene": "#2a2220", "speakers": {"mira": {"name": "Mira", "color": "#e8b64c", "image": "mira.webp"}}, "lines": [{"who": "mira", "say": {"en": "...", "fr": "..."}}]}}`. A strip of lines sized by time flags a line cut off, on more than one page, or moving on before a player reads it (`read`, 17 letters a second; a CJK character counts as three), and names the other languages each line is too long in. Panel: `{"dialogue": "box", "script": "forge"}` (+ `lang`, the language it opens in, and `scene`, a picture or color behind the box). The reviewer switches every box at once with the language buttons on any box, and the language stays out of the values written back |
| `sprite` | sheet (an `image` path), fps, order (frame numbers from 0 in play order; repeat one to hold it, like `0 1 1 1 2`; empty plays each once), scale, onion, pixel, flip, ground, bg | a frame-by-frame animation from a sprite sheet on the shared clock, with a strip of the frames in play order (each with its picture; click one to stop on it) and the loop's length against Today. Panel: `{"sprite": "slime", "frame": "48x48", "count": 8}` (frame size in pixels; frames read left to right, then down). The sheet can also be numbered pictures, as renderers write them: `"slime-sheet": "frames/turn_####.webp"` plays every `turn_0001.webp`, `turn_0002.webp` and on (up to 300; `review.mjs` lists them, and `frame` and `count` aren't needed). The sheet stays out of the values written back, like every `image` token |
| `label` | font, size, weight, color, outline, outline-color, shadow, plate (a dark band behind, 0 to 1), spacing, case | (a panel, no `data-block`) a line of game text in that look on every background it shows over: `{"label": "prompt", "say": "Press E", "on": ["Level=stills/wide.webp", "Sky=#d9d6f2", "Menu={menu}"]}`. Each color gets its contrast ratio (✓ 4.5:1 and up, ~ 3:1, ✗ below), measured where the letters meet what is behind them: the text, its outline or its band, whichever is best |
| (panel) `controls` | (one choice token per action: `"jump": "A\|B\|X\|Y\|LB\|RB\|LT\|RT\|LS\|RS\|Up\|Down\|Left\|Right\|Start\|Select\|none =A :Jump ~…"`) | a gamepad with each action written at its button, drawn as Xbox, PlayStation or Switch (buttons under the pad switch it; `"pad"` sets the first). A button with two actions turns red, and the line under the pad names them and every `together` pair (actions pressed at once) that needs the same thumb. Panel: `{"controls": ["jump", "attack", "dash"], "together": ["jump+attack"]}` |
| (panel) `icons` | `{"icons": "{icon}", "sizes": "16 24 32 48 64", "on": ["Menu=#efe9dc", "Slot={slot}"], "at": "icon-px", "pixel": false}` | one picture at every size it is used, on every background it sits on (`Name=color`, tokens allowed). `at` is a token or expression for the size the game uses: its column is marked. `pixel` keeps pixel art sharp |
| `meter` | width, height, radius, segments, color, low, low-color, pulse, trail, trail-color, drain, flash, bg, border | a health bar over a picture (`"image"`) taking three hits and a heal on the shared clock, the same on every play: what a hit takes can stay as a trail and drain, the bar can flash, and below `low` % it turns the low color and can pulse. The line under it says how long a hit's loss stays in view, against Today. Panel: `{"meter": "hp", "image": "{shot}"}` |
| `popup` | rate, size, rise, life, pop, spread, arc, color, crit, crit-size, outline | damage numbers popping over the middle of a picture (`"image"`) at `rate` hits a second on the shared clock, every fifth one critical, the same on every play. The line under it says how many are on screen at once, against Today. Panel: `{"popup": "dmg", "image": "{shot}"}` |
| `camera` | zoom, dead, vdead, ahead, smooth, height, zone | a side-scrolling camera following a hero on a set run (right, two jumps, a stop, a turn back) through a drawn level, the same on every play: the dashed box is the dead zone, a corner map shows the view on the whole level, and the line under it says how far the hero gets from the middle and how long the camera drifts after the hero stops, against Today. Panel: `{"camera": "cam"}` |
| `transition` | style (dip, fade, wipe, iris, slide), out, hold, in, ease (linear, in, out, inout), color, dir, soft, at | one scene giving way to the next `at` seconds into the loop: a dip to a color, a cross-fade, a wipe, a circle closing on the middle, or a push. `out` hides the old scene, `hold` keeps the screen covered, `in` shows the new one (a cross-fade or push takes `out` + `in`). A strip shows how hidden the screen is over the loop, and the line under it the change's length against Today and how long the player sees nothing. Panel: `{"transition": "go", "from": "{map}", "to": "{level}"}` (stand-in scenes A and B without them) |
| `shake` | amp, rot, freq, decay, fade (linear, squared, smooth), hitstop, flash, zoom, at | a screen shake at a hit `at` seconds into the loop, on a picture (`"image"`; a stand-in grid without one): the picture freezes for the hit stop with the flash, then shakes and settles, the same on every play so options line up. A graph shows the shake over the loop, and the line under it how long it takes to settle against Today. Panel: `{"shake": "hit", "image": "{shot}"}`. Put an `sfx` with the same `at` beside it for the sound |
| `music` | tempo, key, scale (minor, major, dorian, phrygian, lydian, pentatonic), chords (`i-VI-III-VII`, `I-V-vi-IV`…), seed, density, drums (off, soft, groove, driving), bass, pad, lead, swing, bright, volume | a four-bar loop synthesized in the page, in step with the shared clock, drawn as a step grid |
| `lut` | lut (a name in `"data": {"luts": {"warm": "luts/warm.cube", "night": "luts/night.png"}}`, or `none`), amount (0 to 1) | a still through a color look-up table, the file the engine's color grading takes, at any strength, with its brightness, color strength and what is lost to pure black or white against Today. Reads a 3D `.cube` (up to 65, input 0 to 1) and the engines' strips as `.png` (Unreal 256×16, Unity 1024×32; which way green runs is read from the picture). Works on the picture as the player sees it, after tone mapping: a table made for log or HDR input is refused. For brightness, contrast and saturation sliders without a table, use CSS filters in an `html` panel (`examples/post-look`). Panel: `{"lut": "grade", "image": "{shot}"}` |
| `sound` | sound (a name in `"data": {"sounds": {"coin": "sounds/coin.wav"}}`), gain (dB), rate (pitch and speed together) | a recording as a waveform on the shared clock, only the option in focus heard, with its length, loudness (LUFS, as broadcast meters measure it) and peak against Today, and a Match loudness button. Quiet sounds are drawn taller, every option by the same amount. Pressing the waveform goes there, dragging loops a stretch, and a pin or box on it is a note on that time. `review.mjs` reads the files into the page at build: `.wav`, `.mp3` and `.m4a` play in every browser. For sounds made in the page use `sfx`. Panel: `{"sound": "coin"}` |
| `model` | mesh (a name in `"data": {"models": {"chest": "models/chest.obj", "hero": "models/hero.glb"}}`), clip, clip-speed (glTF animations: `clip` is one of the model's own animation names, or `none`), color, color-2, color-3 (one per material, in the order the OBJ's `usemtl` lines first name them; the rows are named after the materials, like "Wood color", and rows no material uses are left out), light, height, ambient, shine, spin, tilt, zoom, flat, wire, bg | a 3D model on a turntable in step with the shared clock, with its triangle and vertex counts against Today. Drag to turn every option at once, wheel to zoom; the turntable stops while you do and carries on 3 s after. `review.mjs` reads the files into the page at build, so the page needs no server: `.obj` (only `v`, `f` and `usemtl` lines), or `.glb`/`.gltf` with its pictures, vertex colors, bones, morph targets and animations (`node tools/gltf.mjs hero.glb` lists what is in one; not Draco or meshopt compressed; `.fbx` and `.blend`: export as `.glb`). A glTF material's own color is the default of its color row, laid over its picture. With an animation the model doesn't turn by itself (`spin` 0) and the loop is whole steps of it. It is a preview light, not the engine's: no normal, roughness or metal maps. C adds clay, wireframe and a checker that shows stretched pictures. WebGL, with a flat-shaded preview where WebGL is off. Panel: `{"model": "chest"}` |

`"loop": "auto"` makes the review loop as long as the longest sequence, dialogue, sprite loop, shake, map walk, music loop or model turn among the options.

### Bindings in templates

- `data-text="{hp} of {max-hp}"`: text with `{expressions}` filled in.
- `data-show="details && columns > 6"`: hidden when false.
- `data-style="width: {hp / max-hp * 100}%"`: CSS from expressions.
- `data-src="{shot}"`: an image or video source per option.

Expressions use token names (dashes are fine), numbers, `+ - * / % ( ) ? : < > == != && || !`, quoted text, and
`min max round floor ceil abs sqrt pow clamp lerp fixed`. Anything else is refused.

### Screens and UI sounds

- `<section data-screen="title">`, `<section data-screen="settings">`: one shows at a time, with a picker above the
  stage. `<button data-go="settings">` and `data-go="back"` move between them. Marks remember their screen.
- `data-sfx="confirm"` plays the `confirm` sfx block on click; `data-sfx-hover="hover"` on pointer over.

### Panels: a page with no HTML

`"panels"` builds the whole stage from the config, laid out in a grid (`"columns": 3`):

```json
"panels": [
  { "image": "{shot}", "title": "Game view", "span": 2, "rows": 2, "part": "capture" },
  { "video": "{clip}", "rate": "attack-speed", "title": "Recorded in game" },
  { "particles": ["smoke", "flame"], "origin": "0.5,0.9", "bg": "#000" },
  { "motion": "enter", "items": ["Play", "Settings", "Quit"] },
  { "curve": "enter" },
  { "sfx": ["hover", "confirm"] },
  { "table": "weapons" },
  { "model": "chest", "rows": 3 },
  { "swatches": ["accent", "panel"] },
  { "text": "{columns} columns{details ? ', with details' : ''}", "size": 13 },
  { "html": "<div class=\"my-widget\">…</div>" }
]
```

Every panel takes `title`, `part` (its name in feedback), `span`, `rows`, `bg`, `color`, `size` and `show`.
A `video` panel plays in step with the timeline; its optional `rate` names a number token (0.1 to 4) for its playback speed. `"sound": true` lets the option in front be heard (off until the reviewer presses Sound).
With panels, the page can be a single JSON file: `node tools/review.mjs review.json dist/<review>` writes the page
(with the kit inside) and copies the pictures, clips and sounds it names. Add `"search"` (one or two sentences)
and, if an `html` panel needs styles, `"css"`.
