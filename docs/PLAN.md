# BetterArtifacts: plan

Goal: make vibe coding games together (humans + agents) fast, pleasant and cheap on tokens.
The agent proposes, the human plays and compares, and the result goes back to any agent in a few tokens.

## What we learned from existing tools

| Tool / idea | What it gets right | Gap for us |
| - | - | - |
| Tweakpane, lil-gui, Leva | Instant live sliders on running code | Values stay in the tab, no variants, nothing goes back to an agent |
| Theatre.js, Unity Tweaks window | Tuning lives outside code; agent can create tweaks (Unity) | Engine locked, no structured verdict for the AI |
| Vite HMR / live reload | Code edits show up without losing the page | Reload resets game state; no comparison |
| Storybook / Chromatic | Named variants of the same thing, side by side | Built for UI components, not gameplay feel |
| MCP + MCP Apps (`ui://` resources, `updateModelContext`) | Standard pipe from a UI back into the model | Needs an MCP host; we still want plain files for everyone else |
| Agent Skills (`SKILL.md`, agentskills.io) | Portable, progressively loaded instructions | We need to write the skills |

So the missing piece is a loop: **knobs -> proposals -> play & compare -> compact verdict -> apply**.

## Core ideas

1. **Knobs, not code edits.** Game code declares tunable values once (`ba.knob('player.jump', 12, {min:4,max:30})`).
   Numbers, colors, booleans, choices and media (image, audio, video) are all knobs.
   Committed values live in `ba.tuning.json`, so changing the feel never touches code.
2. **Proposals are deltas.** An agent proposes 2 to 4 variants as small JSON overrides on knobs
   (`{"player.jump":15,"world.gravity":0.4}`) or media swaps (`{"sprite.hero":"assets/hero_b.png"}`).
   No copied files, no branches.
3. **Three ways to compare.**
   - *Swap*: one running game, press 1/2/3 to switch variants live; game state is kept, so you feel the difference instantly.
   - *Grid*: variants run side by side in separate frames (visuals, palettes, UI layouts).
   - *Gallery*: media variants shown as media (images large, audio with A/B toggle, video synced), with "try in game".
   - Optional *blind* mode hides labels and shuffles order to reduce bias.
4. **Humans experiment too.** Every knob has a control in the Studio panel. Users tweak on top of a variant,
   save tuning, or turn their tweaks into a new proposal or a note for the agent.
5. **The file system is the protocol.** Everything is JSON under `.ba/` in the game folder. Any agent that can read
   a file or run a command can take part: Claude Code, Codex, Cursor, Gemini, a chat with a pasted digest.
   MCP is an extra door, not a requirement.
6. **Feedback is a digest.** One line per verdict, for example
   `jump-feel: pick B (B4 C3 A2) tweak player.jump=14 | B "a bit floaty"`. Full JSON only on request.

## Data model (details in FORMAT.md)

- `ba.tuning.json`: committed knob values (`{"player.jump": 14}`), loaded before the game runs.
- `.ba/registry.json`: knobs the running game declared (written by the dev server). `ba knobs` prints it in one line per knob.
- `.ba/proposals/<id>.json`: question + variants (`set` overrides, `why`, mode, blind).
- `.ba/feedback/<id>.json`: pick, ratings, notes, per-variant user tweaks, consumed flag.

## Token-saving strategy

- Agent writes ~100-token JSON deltas instead of reading and editing source files.
- `ba knobs` gives a one-line-per-knob view instead of reading game code to find values.
- `ba propose` validates ids and ranges and answers in one line, so mistakes cost one retry, not a debug session.
- `ba wait` blocks until the human sends a verdict: no polling turns.
- `ba feedback` returns digests only and marks them read; `--json` when detail is needed.
- `ba apply <proposal>` merges the pick and the user's tweaks into `ba.tuning.json`: zero code edits after a decision.
- No screenshots or video sent to the model unless asked; the human's verdict is already structured.
- Skills are short `SKILL.md` files with details pushed into `references/`.

## Architecture

```
game folder (any static web game)
  index.html  <- dev server injects boot values + /__ba/runtime.js
  ba.tuning.json, .ba/{registry,proposals,feedback}
ba CLI (Node 22, zero dependencies)
  ba dev     serves game + Studio, SSE live sync, live reload on code change
  ba knobs | propose | feedback | wait | apply | status
Runtime (browser, no deps)   knobs, media slots, postMessage + SSE sync
Studio (browser)             proposals list, game frame(s), knob panel, ratings, notes, send
Skills                       ba-instrument, ba-propose, ba-feedback (Agent Skills format)
```

## Milestones

1. **M1: the loop works (this PR).** Runtime with knobs and media slots; dev server with live sync and reload;
   Studio with swap, grid and gallery modes, blind mode, ratings, notes, tweaks, send and copy digest;
   CLI (`dev knobs propose feedback wait apply status`); example game with sample proposals; three skills; tests.
2. **M2: richer comparison.** In-game overlay panel for full-screen play; input recording and replay so variants are
   judged on the same run; curve and vector knobs; play-session metrics (deaths, time, retries) attached to feedback;
   `ba init` to drop skills and an AGENTS.md block into any project.
3. **M3: MCP and chat hosts.** MCP server (`ba_knobs`, `ba_propose`, `ba_wait_feedback`, `ba_apply`) and an MCP Apps
   view of the Studio so Claude, ChatGPT or VS Code can show variants inline and push the verdict with `updateModelContext`.
4. **M4: beyond the browser and beyond one person.** Engine bridges (Godot, Unity, Bevy) over the same JSON + WebSocket
   protocol; shared sessions where several people rate the same proposal; media generation hooks that turn a prompt list
   into a gallery proposal.
