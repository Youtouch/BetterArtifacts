# Recipes

Working examples live in `examples/`. Copy the closest one rather than starting from nothing.

**Try a built-in block before writing a mount** (format.md, "Short form"). They cost one line each and every
value gets a slider for free:

| Need | Use | Example |
|---|---|---|
| Fire, smoke, sparks, magic, dust, rain | `particles` block (one per layer) | `torch-vfx`, `unreal-campfire` |
| Menu or HUD entrance timing, easing | `motion` + `curve` blocks | `menu-flow` |
| Click, hover, confirm, pickup sounds | `sfx` block, `data-sfx` on buttons | `menu-flow` |
| Damage, fire rate, costs, drop rates | `table` block with `=expressions` | `weapon-balance` |
| A flow of screens (title, settings, pause) | `data-screen` and `data-go` | `menu-flow` |
| Captures from the engine | `image` token + `{ "image": "{shot}" }` panel | `unity-inventory` |
| Cutscene, combo or tutorial timing, subtitle reading speed | `sequence` block, `"loop": "auto"` | `cutscene-timing` |
| Dialogue, text box size, text speed, translations | `dialogue` block (language buttons on every box) | `npc-dialogue` |
| HUD text, prompts, subtitles: does it read over the game? | `label` set and panel, `on` the stills and colors it shows over | `prompt-text` |
| Icons, item art, logos: will it read small? | `icons` panel with an `image` token, `at` naming the size token | `item-icons` |
| Health, stamina, boss bars: how a hit reads on the HUD | `meter` block on a capture | `health-bar` |
| Damage numbers, pickups, floating combat text | `popup` block on a capture | `damage-numbers` |
| Button layout, controls, input remapping | one choice token per action and a `controls` panel with `together` pairs | `gamepad-controls` |
| Camera follow in a side-scroller: dead zone, look ahead, smoothing | `camera` block (its own run and level) | `camera-follow` |
| Scene changes, level starts, menus opening: fades, wipes, circles | `transition` block with `from` and `to` pictures, an `sfx` at the same time | `scene-transition` |
| Hit feel: screen shake, hit stop, flash, punch zoom | `shake` block on a capture, with an `sfx` at the same time | `hit-shake` |
| Sprite animation, frame rate, held frames | `sprite` block and an `image` token for the sheet | `slime-hop` |
| Level layout, routes, enemy placement | `map` block with a `layout` choice token | `level-layout` |
| Music mood, tempo, key, layers | `music` block | `music-loop` |
| Not a game: a web form, settings page or dashboard | `html` panels ([docs/HTML-PANEL.md](../../../docs/HTML-PANEL.md)); a `table` for what it costs the user | `web-checkout` |

Write a mount only for what blocks can't show: a specific effect shape, real gameplay, a camera move.

## UI, HUD, menus, layout, color (no script)

See `examples/unity-hud`. One template per option, because the layouts differ; one shared stylesheet where
every color, size, radius, font and spacing is a token.

- Size everything in `em` and set `font-size: calc(18px * var(--hud-scale))` on the root, so one scale token
  resizes the whole UI.
- Draw icons as an inline SVG sprite (`<symbol>` + `<use href="#i-sword">`), no image files needed.
- A `select` token for the font stack lets the developer try fonts; list stacks the game can actually ship.
- Put the HUD over a backdrop that looks like gameplay, so contrast and clutter can be judged.

## VFX (canvas mount)

See `examples/impact-fx`. The rules that make it work:

- **Compute every frame from time, never step a simulation.** Position = start + velocity·t + ½·gravity·t².
  Seed a small random generator the same way each loop. Then every option replays identically, restarts
  together and stays in sync in grid view.
- **Use the kit's clock:** set `"loop": 2.4` in the config and draw from `ctx.time()`. The developer then gets
  scrubbing, frame steps and slow motion (down to 1/10) for free, every option in step.
- **Same loop length for every option**, with the key moment (contact, cast, explosion) at the same time,
  so the grid shows them side by side at the same instant. Hit-stop and slow motion map real time to game
  time inside that fixed loop.
- Draw additive light with `globalCompositeOperation = 'lighter'`; draw smoke and debris normally.
- Screen shake: set `el.style.transform` on the mount element. The move tool uses `translate`, so they combine.
- Put DOM parts (target, damage number) inside the mount element with `data-part`, so marks land on names.
- Name the key beats in `"moments"` (`[{"t":0.55,"label":"Contact"}]`). They show on the timeline, and marks
  then carry `@0.62s (Contact +0.07s)`, which tells you exactly which moment the developer means.
- Trigger one-shot sounds when `ctx.time()` crosses their moment (see `examples/impact-fx`), not with timers.

Good tokens for effects: color, count, speed, size, life, spread, gravity, flash, glow, ring, smoke, debris,
shake, hit-stop (ms), slow motion, damage number style.

## Sound (Web Audio mount)

Synthesize, don't ship files, unless you're reviewing real recordings (then use `media: {type:'audio'}`).

```js
const ac = ReviewKit.audio();                // shared, starts on the first click
if (!ac || ac.state !== 'running' || !ctx.sound()) return;
const now = ac.currentTime + 0.01, out = ac.createGain();
out.gain.value = t.volume; out.connect(ac.destination);
const o = ac.createOscillator(), g = ac.createGain();
o.frequency.setValueAtTime(150 * t.pitch, now);
o.frequency.exponentialRampToValueAtTime(42 * t.pitch, now + 0.25);   // a thump
g.gain.setValueAtTime(0.0001, now);
g.gain.exponentialRampToValueAtTime(t.thump, now + 0.004);
g.gain.exponentialRampToValueAtTime(0.0001, now + t.decay);
o.connect(g).connect(out); o.start(now); o.stop(now + 2);
```

- Layers that map to words a developer uses: thump (pitched-down sine), clang (inharmonic sines at ratios
  1, 2.76, 5.4, 8.93), grit (noise through a band-pass), room (convolver with a decaying noise impulse).
- Play at the key moment of each loop, only when `ctx.sound()`.
- In `update()`, if a sound token changed, play once after 250 ms so each slider move can be heard.
- Draw the sound too (envelopes per layer, a playhead): changes become visible, and marks can land on it.

## Video and recorded clips

Capture the game (OBS, Unity Recorder) and review clips side by side. From one JSON file, a `video` panel and an
image-type token per clip (`"clip": "image =clips/today.mp4"`, each option sets its own): see `examples/dash-clips`.
In an HTML page, per option:

```json
{ "id": "a", "label": "Faster roll", "media": { "type": "video", "src": "clips/roll-a.mp4", "rate": "speed" } }
```

- Keep clips short (2-6 s), same length and same start moment, so Restart lines them up.
- `rate` names a number token (0.1-4) for slow motion review.
- Add a template on top to annotate (frame counters, hitbox overlays driven by bool tokens).
- Clips go next to `index.html`; the build copies them. Keep the whole page under about 30 MB.

## Post-processing look on a capture (no script)

Grade one still with an `html` panel: an image token (`"shot": "image =stills/wide.webp"`), the picture as
`<img data-src="{shot}" data-style="filter: brightness({brightness}) contrast({contrast}) saturate({saturation})">`,
a blurred, brighter copy on top with `mix-blend-mode: screen` and `opacity: {glow * 0.4}` for glow, and a
gradient `<div data-show="fog" data-style="background: linear-gradient(to top, {fogcolor}, transparent)">` for fog.
Point each token at the engine's post settings (`~environments/level.tres#resource:adjustment_contrast`, a URP
Volume field, an Unreal post-process volume) and open in `"view": "wipe"`. See `examples/post-look`.

## Images, concept art, sprites

`media: {type:'image', src:'art/a.png'}` per option, or `<img>` in templates when you want tokens to act on them
(`filter: hue-rotate(calc(var(--hue) * 1deg)) saturate(var(--sat))`, `image-rendering: pixelated`, scale).
For palette work, draw the sprite as inline SVG with token colors so each color is its own knob.

## Gameplay tuning (small playable mount)

Full example: `examples/jump-feel` (a platformer jump with 18 tokens).

- **Two modes.** A demo that replays the same scripted inputs on the kit clock, so every option is compared on the
  same run and the timeline, slow motion and frame step work; and Play, where the developer controls the option in
  focus (keyboard on desktop, on-screen buttons on touch). See "Playable mounts" in format.md.
- **Deterministic sim.** Fixed step (1/240 s), simulate from 0 to `ctx.time()`, and cache: continue from the last
  frame when time moved forward, restart when it went back or a token changed.
- **Script an ideal player, not a recording.** Express inputs as rules ("jump at the gap edge, hold for the
  rise time") so they still make sense after the developer changes speed or height. Let Today fail where it
  fails today: that is what the developer needs to see.
- **Level as parts.** Make platforms DOM elements with `data-part` and `data-solid`, and read their rects in the
  mount, so the move tool can drag a ledge and the physics follows.
- **Tokens in the designer's units.** Jump height in px and time to peak in s, not gravity and velocity
  (`g = 2H/T²`, `v0 = 2H/T`). Add fall gravity ×, release cut, coyote ms, buffer ms, run speed, accel time,
  air control, plus look and sound.
- **Show it in a still frame.** Draw the arc, and print the last jump's height, air time and distance.

## Animation timing and easing

Use CSS animations on parts with token durations (`animation-duration: calc(var(--dur) * 1ms)`) and a
`select` token for the easing. The kit's Restart restarts media and mounts; for pure CSS animations, wrap
them in a tiny mount whose `replay()` toggles a class to restart them.
