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

## Next

1. Look at both examples in a browser and fix what doesn't look right (not checked yet: no browser here).
2. A video example (recorded gameplay clips side by side, slow motion, frame marks).
3. A small gameplay tuning example (jump arc or movement, scripted input loop).
4. Read feedback back into round 2 automatically: a tool that turns a sent feedback document into the next
   page's config (pick becomes option a, values applied).
5. Unity side: export the game's USS variables or ScriptableObject theme as the review's Today tokens.
6. Thumbnails for the gallery, and a per-review index page listing rounds.
