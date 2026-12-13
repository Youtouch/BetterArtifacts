---
name: ba-instrument
description: Expose a web game's tunable values (gameplay numbers, colors, UI options, sprites, sounds, videos) as BetterArtifacts knobs so humans can tweak them live and agents can propose variants without editing code. Use when starting work on a game with BetterArtifacts, when the user wants to tune or compare something that is still hard-coded, or when `ba knobs` is missing a value you need.
license: Apache-2.0
metadata:
  project: betterartifacts
  version: "0.1"
---

# Instrument a game with knobs

A knob is a value the game reads every frame. Once it is a knob, tuning it never needs a code edit:
the Studio shows a control for it, proposals override it, and `ba apply` saves the result in `ba.tuning.json`.

## Steps

1. Run `ba knobs` (in the game folder). If the value already exists, stop here.
2. Find where the value is hard-coded. Replace the literal with a knob declared once at the top of the module:

```js
const P = ba.knobs('player', {
  jump: { default: 11, min: 4, max: 20, step: 0.25, note: 'jump impulse' },
  speed: [4.2, 1, 10],          // shorthand: [default, min, max, step?]
  color: '#ffcc33',             // color inferred from #hex
  wings: false,                 // bool
  mode: { default: 'arcade', options: ['arcade', 'sim'] },
});
// read in the loop: P.jump.v
const hero = ba.image('sprite.hero', 'assets/hero.png');  // draw hero.img; swaps live
const jumpSfx = ba.sound('sfx.jump', 'assets/jump.wav');  // jumpSfx.play()
const intro = ba.video('video.intro', 'assets/intro.mp4'); // intro.el is a <video>
ba.track('death');                                         // counted per variant in feedback
```

3. Read `.v` where the value is used, every time (not cached into another variable at startup), so live changes apply.
   If something must rebuild when a knob changes, use `knob.on((value, prev) => ...)`.
4. Open the game once through `ba dev` (or run `node scripts/registry-from-game.mjs <dir>` for a simple canvas game)
   so `.ba/registry.json` lists the new knobs. Then `ba knobs` shows them.

## Rules

- Ids are `group.name`, lowercase camelCase after the dot: `player.jump`, `ui.hud`, `sfx.coin`.
- Always give numbers a `min` and `max` that a human would want to explore, plus a `step`. Ranges become sliders.
- Use `note` for units or meaning in a few words. It shows in the Studio and in `ba knobs`.
- Media knobs take paths relative to the game folder. Keep variants in `assets/`.
- Track the events a human would judge by (deaths, retries, coins, finish). They come back in the feedback digest.
- Do not wrap one-off constants. Knob what someone might want to feel, see, hear or compare.
- Without the dev server, knobs return their defaults, so the game still runs as plain HTML.
