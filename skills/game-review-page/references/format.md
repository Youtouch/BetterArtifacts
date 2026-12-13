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
| `review` | Stable id for this question, like `combat-hud`. Letters, digits, `-`. Same id across rounds. |
| `round` | 1, 2, 3… Feedback is stored per round. |
| `title`, `question` | Shown in the top bar. The question is what the developer answers. |
| `view` | `single`, `side`, `wipe` or `grid`. Default: grid when there are 4 options or fewer. Phones always start in single. |
| `loop` | Length of one loop in seconds, for mounts (media use their own length). Turns on the timeline. |
| `moments` | `[{ "t": 0.55, "label": "Contact" }]`: key beats shown on the timeline and named in marks' times. |
| `stage` | `{ width, height, backdrop }` in game pixels. The page scales it to fit. `backdrop` is a template id drawn behind every option, or a CSS background. |
| `tokens` | The knobs. See below. |
| `options` | Today first, then proposals. See below. |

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

`group` decides the section in the Tweak panel. The developer can copy a whole group from another option
("use Sound from Arcane"), so group by what someone would want to borrow together.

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
- The move tool composes with your own `translate`/`scale`, so `translate:-50% 0` centering is safe.
  It does not touch `transform`, which mounts may use for shake.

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
  - Step the sim with real time × `ctx.speed` through an accumulator, and freeze it when `!ctx.playing`, so slow
    motion and pause still work while playing. Stop playing when `!ctx.active()`.
- Mounts are not run on the hidden measuring stage, so feedback positions are computed from the template alone.

## What the kit stores

Feedback goes to the page database at `feedback/<review>-r<round>-<user>` as the feedback JSON documented in
`docs/FEEDBACK.md`. The page also listens to `agent/<review>`: write `{ "message": "..." }` there to show a
banner ("From your agent: ...").
