# Plan

Goal: the best way for a developer and an AI agent to iterate on a game together. The agent proposes,
the developer experiments, and the result goes back to the agent cheaply and exactly.

## Decisions

- The review surface is a web page (a local file, a claude.ai artifact or a hosted page), not a separate app or server. One HTML file per review.
- Agents write configuration and templates, never UI. The kit provides every review tool.
- Today is always shown, plus normally three proposals.
- Feedback has a text digest (cheap for any agent's context) and a JSON document (for tools).
- Everything the developer can change is a named token or a named part, so feedback refers to names, not pixels.

## Done (round 1)

- Review kit: compare views, token tweaks, layout moves, my version, Ask Claude, marks with meanings,
  ratings, pick, notes, dictation, synced media and mounts, sound focus, database save and agent banner.
- Examples: Unity combat HUD; sword hit effect and sound.
- check and build tools, jsdom tests, two agent skills, feedback format.

## Done since (rounds 2 to 15, PRs #1 to #26)

- Examples: jump feel you can play, with a round-2 sample; sprite palette with readability checks; torch VFX;
  menu flow; weapon balance table; JSON-only inventory, campfire, cutscene timing, level layout, music loop, and a
  non-game web checkout.
- review.json: a whole page from one small JSON file (`tools/review.mjs`), with `new` (starter from an engine
  export or a JSON config), `capture`, `next` (round 2 from the feedback), `wait`, `apply`, `doctor [--fix]`,
  `ask`, and `sweep`.
- Engines: Unity and Unreal bridges with a JSON command inbox; Godot and JSON config files with no plugin.
- Pipelines: local (default) with `serve.mjs`, claude.ai artifacts, any static host.
- Kit up to 0.11: theme, blind compare, ×3 on numbers, round-2 marks of what changed.
- Kit 0.12 (#27, #28): recorded clips from one review.json (`examples/dash-clips`, video panels with a speed token),
  and the local page list shows every round of a review and Today's capture.

## Next

1. Look at every example in a real browser, desktop and phone width, and fix what doesn't look right. Still not
   done: the cloud sessions so far had no browser. The jsdom tests check behaviour, not layout.
2. Thumbnails in the README's examples table, and a live page for `examples/dash-clips`.
3. Done (2026-12-14): `examples/dash-clips` and `examples/cutscene-timing` use clips and stills rendered from a real
   open-source game (Kenney's Starter Kit 3D Platformer, CC0 art); see `examples/CREDITS.md`. Footage captured from a
   running engine (Godot's Movie Maker) is still to come.
