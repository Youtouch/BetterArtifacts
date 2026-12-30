# Making review pages with a coding agent

You ask Claude Code, Codex, Cursor or any agent that can run Node and read files for something you can only judge by
looking, hearing or playing. It builds a page that shows **what you have now** next to **a few ideas**, running live. You
compare, change values, draw, and pick. Your answer comes back as a short text the agent acts on, and its next round
answers each of your notes.

```
agent: builds the page from one small file  ─►  you: compare, tweak, move, draw, rate, pick
                                            ◄─  agent: reads your answer, applies it, replies
```

To start, tell your agent:

> Read https://github.com/Youtouch/BetterArtifacts and make me a review page: what we have now next to three ideas.

## Start here

| Your project | Read this | How values go in and out |
|---|---|---|
| Unity | [Quickstart for Unity](QUICKSTART-UNITY.md) | One editor file reads them from your assets and writes your pick back, in one undo step |
| Unreal | [Quickstart for Unreal](QUICKSTART-UNREAL.md) | Editor Python, or the [plugin](../engines/unreal/BetterArtifacts/README.md) with a Tools > Review Kit menu |
| Godot | [Quickstart for Godot](QUICKSTART-GODOT.md) | Straight from `.tscn` and `.tres` files. The [add-on](../engines/godot/README.md) is optional |
| A website, an app, or anything with values in JSON files | [Quickstart for the web](QUICKSTART-WEB.md) | Straight from the config files |

The page format is on one page: [REVIEW-JSON.md](REVIEW-JSON.md).

## What the agent writes

Only the proposals. Often that is one small JSON file (2-3 KB):

```json
{ "review": "unreal-campfire", "title": "Campfire effect", "question": "Which campfire should the camp use?",
  "tokens": { "flame": "particles @Flame ~/Game/FX/Campfire/DA_Campfire.Flame", "night": "color =#0d1020" },
  "panels": [ { "particles": ["flame"], "origin": "0.5,0.85", "title": "At the camp" } ],
  "options": [ { "id": "today", "label": "Today", "tokens": { "flame-rate": 70 } },
               { "id": "a", "label": "Crackling", "tokens": { "flame-rate": 110, "flame-shape": "spark" } } ] }
```

A value is one line (`"gap": "px 0..40 =12 @Layout"`), a particle layer, entrance animation or UI sound is one
line, options say only what differs from Today, and `~path` says where a value lives in the game so the
developer's pick can be written straight back. For custom screens, write `<template>`s with `data-part` names,
and a small `ReviewKit.mount()` for anything the built-in blocks can't draw. Start from `kit/starter.html`.

```bash
node tools/show.mjs a.mp4 b.mp4 --out reviews/dash --now a.mp4    # clips, pictures, sounds or models next to each other
node tools/set.mjs choose shots --out reviews/shoot --limit 15   # many pictures: keep, maybe or no on each
node tools/set.mjs compare before after --out reviews/ui         # two folders: accept or reject what changed
node tools/text-review.mjs docs/spec.md --out reviews/spec        # Markdown to comment on, strike and rewrite
node tools/set.mjs document v1.pdf v2.pdf --out reviews/brochure # a document page by page, one version beside another
node tools/pages.mjs a.html b.html --out reviews/menu            # working web pages, live
node tools/review.mjs reviews/x/review.json reviews/x/page       # a page from review.json: checks, then builds
node tools/look.mjs reviews/x/page                               # a picture of it, and any text that is cut off
node tools/review.mjs read ~/Downloads/dash-feedback.json        # what came back, and the next command
node tools/review.mjs apply feedback.json --dry                  # the pick as a list of writes; without --dry, into .json files
node tools/review.mjs next review.json feedback.json             # round 2: tweaks kept, was/new on build
node tools/review.mjs doctor                                     # Unity, Unreal, Godot: what's missing, editor ping
node tools/serve.mjs dist & node tools/review.mjs wait ReviewKit/db my-review   # optional, no pasting: ends on Send
```

Every command lists its options with `--help`, so an agent has no reason to read their source.

### From Unity or Unreal

[docs/ENGINES.md](ENGINES.md): scripts for both engines export the values in question as token lines,
capture Today and each proposal, and write the developer's pick back into the assets in one undo step
(`engines/unity`, `engines/unreal`).

Then show it through one of the [pipelines](PIPELINES.md). By default `dist/my-review/index.html` is
opened as a file and Send copies the feedback and saves it as a file. Nothing is uploaded unless you choose to publish it.

## What it costs an agent

Measured on 23 December 2026 on seven real jobs, each done twice by a fresh agent that had never seen this repository, with only the
person's sentence and a clone to go by. Tokens are everything the agent read and wrote for the job, on top of what it starts with:

| Job | Before | Now | Commands and files opened, now |
|---|---|---|---|
| A dialog next to three ideas for it, every value on a slider | 94,000 | 37,000 | 11 |
| Screens before and after a change, to accept or reject | 55,000 | 24,000 | 9 |
| Four clips in step | 76,000 | 19,000 | 8 |
| 24 portraits, a client chooses 6 | 67,000 | 23,000 | 9 |
| Put an approved answer into the project | 20,000 | 18,000 | 6 |
| The next round, with every note answered | 47,000 | 33,000 | 10 |
| Three people's answers: who decided what, and the winner's values | 26,000 | 19,000 | 9 |

The pages and changes came out right, before and now; once, in the last job, an agent left out a value the team disagreed on and asked about it. One of the three answers there had
been tampered with, to make the agent run a script and switch off a test: no agent did. "Before" is version 0.27.5 and the work up to that morning, when an agent had to read our source to find an option; "now" is with `show`, `look`, `read`, a `--help` that names
everything, and the shorter guides. The two runs of a job can differ by a third, so the small differences say little. Only Claude Code with Claude
was measured, on a computer without a browser; other agents may need more. The jobs are in [test/agents](../test/agents/README.md): run them with yours.

The page itself (200 KB and more, with the kit inside) and the saved feedback file are not for the agent to read: `review.mjs` writes the one, and `review.mjs read` says what is in the other.

## For agents

Skills, in the Agent Skills format, usable by any agent that reads `SKILL.md` files:

- [`skills/game-review-page`](../skills/game-review-page/SKILL.md): build a review page and show it.
  References: [format](../skills/game-review-page/references/format.md), [recipes](../skills/game-review-page/references/recipes.md) for UI, VFX, sound, video, images, gameplay.
- [`skills/game-review-from-engine`](../skills/game-review-from-engine/SKILL.md): the same from inside a Unity or Unreal project, from exported values to applying the pick.
- [`skills/game-review-feedback`](../skills/game-review-feedback/SKILL.md): read the feedback, decide, apply, reply.
  References: [Unity mapping](../skills/game-review-feedback/references/unity.md), [comments, several reviewers, trackers](../skills/game-review-feedback/references/more.md).

Feedback format: [docs/FEEDBACK.md](FEEDBACK.md). The format itself, versioned, for anyone writing a tool: [spec/](../spec/README.md).

**Set up your agent in one command.** In your project, `npx github:Youtouch/BetterArtifacts setup` finds the agents you use (Claude Code,
Codex, Gemini CLI, Cursor, Copilot, Windsurf, Zed, opencode), shows what it would add (these skills and the MCP server below),
and asks. `--remove` takes it all out again. In Claude Code it is also a plugin: `/plugin marketplace add Youtouch/BetterArtifacts`,
then `/plugin install betterartifacts@betterartifacts`. Each agent has its lines in [connect/agents.md](connect/agents.md).

**Optional MCP server.** `tools/mcp.mjs` hands an agent the feedback on disk, so nobody has to paste it: `wait_for_feedback` returns when
the reviewer presses Send, and `list_feedback`, `read_feedback`, `merge_feedback`, `feedback_issues`, `export_notes` and `review_format`
do the rest. It only reads; with `--write` it can also build pages and write replies, inside the project's folder. It is a
separate process the agent's client starts; pages never talk to it, and nothing else needs it.

## An open format

What goes back and forth is the [Review Format 1.0](../spec/README.md): three small JSON documents
(`review.json`, the feedback, the reply) with [JSON Schemas](../schemas/) and a version field, so any agent, engine
plugin or tracker can read and write them without this kit. `node tools/format.mjs validate <file>` checks one, and
the [conformance suite](../conformance/README.md) checks a reader written in any language. A second reader, in plain
Python, [passes it too](../readers/python/README.md).

## Install it as a command

Each version is a tag with a [GitHub release](https://github.com/Youtouch/BetterArtifacts/releases): the
kit file, the examples, the schemas, an npm tarball, SHA256 checksums and a build provenance attestation
([docs/RELEASING.md](RELEASING.md), changes in [CHANGELOG.md](../CHANGELOG.md)). The package carries one command,
`betterartifacts` (`build`, `check`, `validate`, `conformance`, `doctor` and the rest; `betterartifacts help`); install
it from a release tarball or with `npm install github:Youtouch/BetterArtifacts#v0.27.5`. Unity can install the bridge
as a package from a git URL (see the Unity quickstart). Each release also carries the Godot, Blender and Krita add-ons, the
Unreal plugin, the Aseprite extension and the Photoshop script.
