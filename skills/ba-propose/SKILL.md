---
name: ba-propose
description: Propose 2 to 4 variants of gameplay feel, visuals, UI, sprites, sounds or video to a human through BetterArtifacts, so they can play and compare them live instead of reading code or descriptions. Use when there is more than one reasonable choice, when the user asks to try, compare, tune or "see options", or before committing to a feel, look or sound.
license: Apache-2.0
metadata:
  project: betterartifacts
  version: "0.1"
---

# Propose variants

A proposal is a question plus a few variants. Each variant is a small set of knob overrides.
You write ~100 tokens of JSON; the human plays it in the Studio and answers with a one-line verdict.

## Steps

1. `ba knobs` to see ids, types, defaults and ranges. If a value you need is missing, use the `ba-instrument` skill first.
2. Write the proposal and pipe it in:

```bash
ba propose - <<'JSON'
{"id":"jump-feel","title":"Jump feel","question":"Which jump feels best?","variants":[
 {"id":"A","label":"Current","set":{}},
 {"id":"B","label":"Floaty","set":{"player.jump":10,"world.gravity":0.38},"why":"Longer hang time, easier landings"},
 {"id":"C","label":"Snappy","set":{"player.jump":14,"world.gravity":0.95},"why":"Fast arc, tighter control"}]}
JSON
```

3. On `error` lines, fix exactly what they say and run again. `warn` lines are fine if intended.
4. Tell the user in one line that it is ready at `/__ba/` (the Studio) and what to compare. Do not describe every variant.
5. Run `ba wait` to block until they send a verdict (see the `ba-feedback` skill). Do not poll.

## Good proposals

- **One question per proposal.** Jump feel and jump sound are two proposals.
- **Include the current version** as variant A with `"set":{}` (or the current asset for media), so the human compares against what exists.
- **2 to 4 variants that are clearly different.** Spread them across the range; tiny differences waste the human's time.
- **Change several knobs together** when they make one feel (jump + gravity + coyote time).
- **Label by intent** (`Floaty`, `Snappy`), and put the reasoning in `why`, one short sentence.
- **Pick the mode by what is compared:** `swap` (default) for feel, `grid` for looks side by side,
  `gallery` (automatic when only media changes) for images, sounds and video. Add `"blind":true` when labels could bias the choice.
- **Re-propose with the same id** to refine after feedback; the old verdict is archived.
- Generating media? Save each candidate under `assets/` and propose them as a gallery, current asset first.

Format reference: [references/FORMAT.md](references/FORMAT.md).
