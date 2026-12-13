# Recipes

Working examples live in `examples/`: `unity-hud` (UI, layout, colors) and `impact-fx` (VFX, sound, hit feel).
Copy the closest one rather than starting from nothing.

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

Capture the game (OBS, Unity Recorder) and review clips side by side:

```json
{ "id": "a", "label": "Faster roll", "media": { "type": "video", "src": "clips/roll-a.mp4", "rate": "speed" } }
```

- Keep clips short (2-6 s), same length and same start moment, so Restart lines them up.
- `rate` names a number token (0.1-4) for slow motion review.
- Add a template on top to annotate (frame counters, hitbox overlays driven by bool tokens).
- Clips go next to `index.html`; the build copies them. Keep the whole page under about 30 MB.

## Images, concept art, sprites

`media: {type:'image', src:'art/a.png'}` per option, or `<img>` in templates when you want tokens to act on them
(`filter: hue-rotate(calc(var(--hue) * 1deg)) saturate(var(--sat))`, `image-rendering: pixelated`, scale).
For palette work, draw the sprite as inline SVG with token colors so each color is its own knob.

## Gameplay tuning (small playable mount)

For jump arcs, movement, camera follow, recoil: write a tiny canvas sim in a mount that plays itself on a
scripted input loop (same inputs every loop, so options compare fairly). Tokens are the tuning values
(gravity, jump velocity, coyote time, acceleration). Optionally let the focused option take keyboard input
when the developer clicks into it. Show ghost trails or the arc so differences are visible in a still frame.

## Animation timing and easing

Use CSS animations on parts with token durations (`animation-duration: calc(var(--dur) * 1ms)`) and a
`select` token for the easing. The kit's Restart restarts media and mounts; for pure CSS animations, wrap
them in a tiny mount whose `replay()` toggles a class to restart them.
