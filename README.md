# BetterArtifacts

**Review pages for game work made with an AI agent.** You ask a coding agent for something you can only judge by
looking, hearing or playing: a HUD layout, a color scheme, a hit effect, a jump, a sound, a 3D prop. The agent builds
a **review page**: one HTML file that shows **Today** next to **a few proposals**, running live, side by side. You
compare, tweak any value, move things, draw on them, rate and pick. Send turns all of it into a short, exact text the
agent can act on, and its next round shows what it changed and answers each of your notes.

**[Try the examples](https://youtouch.github.io/BetterArtifacts/)**: 31 review pages, nothing to install. Or
[download them as a zip](https://github.com/Youtouch/BetterArtifacts/archive/refs/heads/gh-pages.zip), unzip and open
`index.html`.

**Who it's for:** game developers, designers and artists working with an AI agent (Claude Code, Codex, Cursor or any
agent that can run Node and read files), and teams who review that work together. It works with Unity, Unreal, Godot,
web projects, or just values in JSON files.

**Works anywhere a web page opens.** A page is one self-contained file with no server and no network calls: open it
straight from disk, publish it as a Claude artifact, put it on any static host or local server, or serve it from a
pod. Feedback comes back as a file or as text you paste, and colleagues' feedback files merge into one.
Several pages for one reviewer go into one file with `betterartifacts session` (one send for all of them).
To review together on a call, More > Review together links your browsers directly by two codes you swap in a chat: you
see each other's marks and pointer and can follow one presenter, with no server of ours ([how it connects](docs/TRUST.md)).
To send unannounced work outside the studio, `betterartifacts lock page.html` encrypts the page so it opens only
with a passphrase ([what that protects](docs/TRUST.md)). More in [docs/PIPELINES.md](docs/PIPELINES.md).

```
agent: builds the page from a JSON config + templates  ─►  you: compare, tweak, move, draw, rate, pick
                                                        ◄─  agent: reads the digest, applies it, replies
```

**An open format.** What goes back and forth is the [Review Format 1.0](spec/README.md): three small JSON documents
(`review.json`, the feedback, the reply) with [JSON Schemas](schemas/) and a version field, so any agent, engine
plugin or tracker can read and write them without this kit. `node tools/format.mjs validate <file>` checks one, and
the [conformance suite](conformance/README.md) checks a reader written in any language. A second reader, in plain
Python, [passes it too](readers/python/README.md).

## Get started

**Agent in a game project?** Start with [docs/QUICKSTART-UNITY.md](docs/QUICKSTART-UNITY.md) or
[docs/QUICKSTART-UNREAL.md](docs/QUICKSTART-UNREAL.md): one editor file, a JSON command inbox, and `tools/review.mjs`
to build the page from one small JSON file ([docs/REVIEW-JSON.md](docs/REVIEW-JSON.md), the whole format on one page).
**Web app, or values in JSON config?** [docs/QUICKSTART-WEB.md](docs/QUICKSTART-WEB.md): no engine; the tokens come
from the config files and `review.mjs apply` writes the pick back.
**Godot?** [docs/QUICKSTART-GODOT.md](docs/QUICKSTART-GODOT.md): values come from `.tscn` and `.tres` files and go back
the same way, with no plugin. The optional [Godot add-on](engines/godot/README.md) adds captures, an inbox and a
Project > Tools > Review Kit menu. Unreal has an [editor plugin](engines/unreal/BetterArtifacts/README.md) with a
Tools > Review Kit menu.

**Releases.** Each version is a tag with a [GitHub release](https://github.com/Youtouch/BetterArtifacts/releases): the
kit file, the examples, the schemas, an npm tarball, SHA256 checksums and a build provenance attestation
([docs/RELEASING.md](docs/RELEASING.md), changes in [CHANGELOG.md](CHANGELOG.md)). The package carries one command,
`betterartifacts` (`build`, `check`, `validate`, `conformance`, `doctor` and the rest; `betterartifacts help`); install
it from a release tarball or with `npm install github:Youtouch/BetterArtifacts#v0.27.5`. Unity can install the bridge
as a package from a git URL (see the Unity quickstart). Each release also carries the Godot add-on and the Unreal
plugin as zips.

## Examples

| Example | Shows | Open it |
|---|---|---|
| `examples/unity-hud` | A Unity combat HUD: layout and colors, 13 tokens, 14 named parts, each with the prefab it lives in. Try overlay (L) with Differences to see exactly what moved | [Open](https://youtouch.github.io/BetterArtifacts/examples/unity-hud/) |
| `examples/impact-fx` | A heavy sword hit: sparks, flash, ring, smoke, debris, shake, hit-stop, slow motion, damage numbers and a synthesized sound, all in sync | [Open](https://youtouch.github.io/BetterArtifacts/examples/impact-fx/) |
| `examples/jump-feel` | A platformer jump you can play: each option replays the same inputs in sync, then Play hands you the controls (keys or touch buttons); a mark after playing keeps your input, and Replay runs it on all four options; 18 tokens, draggable ledge | [Open](https://youtouch.github.io/BetterArtifacts/examples/jump-feel/) |
| `examples/jump-feel-round2` | A sample second round on made-up feedback: changed and new options marked, old values beside each setting, hold B to see last round in place | [Open](https://youtouch.github.io/BetterArtifacts/examples/jump-feel-round2/) |
| `examples/sprite-palette` | Pixel sprites and a palette, with readability checks: values only, blur, three kinds of color blindness, silhouettes | [Open](https://youtouch.github.io/BetterArtifacts/examples/sprite-palette/) |
| `examples/torch-vfx` | A wall torch from three particle layers (flame, embers, smoke), 57 values from 3 lines of config. Onion skin (N) shows the ember paths | [Open](https://youtouch.github.io/BetterArtifacts/examples/torch-vfx/) |
| `examples/menu-flow` | A title, settings and pause menu you click through, with entrance timing, the easing curve and UI sounds | [Open](https://youtouch.github.io/BetterArtifacts/examples/menu-flow/) |
| `examples/weapon-balance` | A weapon stats table: damage per second, shots and time to kill worked out from the sliders, changes against Today | [Open](https://youtouch.github.io/BetterArtifacts/examples/weapon-balance/) |
| `examples/unity-inventory` | **JSON only.** Game view captures of four inventory layouts, every value bound to the Unity theme asset it came from | [Open](https://youtouch.github.io/BetterArtifacts/examples/unity-inventory/) |
| `examples/unreal-campfire` | **JSON only.** A live campfire (flame, sparks, smoke) bound to an Unreal data asset, so the pick writes straight back | [Open](https://youtouch.github.io/BetterArtifacts/examples/unreal-campfire/) |
| `examples/cutscene-timing` | **JSON only.** A level intro cut, with stills shot in a real open-source game's level ([credits](examples/CREDITS.md)): shots on a strip sized by length, crossfades, subtitles flagged when too fast to read, a cold-open option that drops two shots | [Open](https://youtouch.github.io/BetterArtifacts/examples/cutscene-timing/) |
| `examples/post-look` | **JSON only, no script.** A post-processing look on a still of the same level: brightness, contrast, saturation, glow and fog bound to its Godot Environment, compared with a wipe | [Open](https://youtouch.github.io/BetterArtifacts/examples/post-look/) |
| `examples/npc-dialogue` | **JSON only.** A blacksmith scene typed into a dialogue box in English, French, German and Japanese: lines cut off, taking two pages, or going by too fast to read are flagged for each box size, text speed and paging choice | [Open](https://youtouch.github.io/BetterArtifacts/examples/npc-dialogue/) |
| `examples/slime-hop` | **JSON only.** An eight-frame pixel-art slime hop from a sprite sheet: frame rate, frames held for a wind-up and a landing, and a squashier sheet, with each frame on a strip and the loop length against Today | [Open](https://youtouch.github.io/BetterArtifacts/examples/slime-hop/) |
| `examples/health-bar` | **JSON only.** A health bar taking three hits and a heal over a level still: plain, with a trail of what each hit took, with a flash, ticks and a low-health pulse, and chunky | [Open](https://youtouch.github.io/BetterArtifacts/examples/health-bar/) |
| `examples/damage-numbers` | **JSON only.** Damage numbers at four hits a second over a target: stacked, spread out, popping in an arc, and quiet with big critical hits, with how many are on screen at once | [Open](https://youtouch.github.io/BetterArtifacts/examples/damage-numbers/) |
| `examples/gamepad-controls` | **JSON only.** Seven actions of an action game mapped to a gamepad four ways, drawn as Xbox, PlayStation or Switch, with the buttons that do two things and the actions pressed together that need the same thumb | [Open](https://youtouch.github.io/BetterArtifacts/examples/gamepad-controls/) |
| `examples/camera-follow` | **JSON only.** A side-scrolling camera following a hero through a run with two jumps, a stop and a turn: locked, dead zone, look ahead, wide and lazy, with a map of the whole level and how far the hero gets from the middle | [Open](https://youtouch.github.io/BetterArtifacts/examples/camera-follow/) |
| `examples/scene-transition` | **JSON only.** Going from the world map into a level four ways (a slow dip to black, a quick dip, a closing circle, a soft wipe) with a whoosh, and how long the screen is hidden in each | [Open](https://youtouch.github.io/BetterArtifacts/examples/scene-transition/) |
| `examples/hit-shake` | **JSON only.** The screen's reaction to a heavy hit on a still of the same level: shake strength, roll, speed and fade, hit stop, flash and punch zoom, with a synthesized hit sound and a graph of how long each shake takes to settle | [Open](https://youtouch.github.io/BetterArtifacts/examples/hit-shake/) |
| `examples/item-icons` | **JSON only.** A health potion icon four ways, each at 16 to 64 pixels on the menu, inventory slot and HUD backgrounds, with the size the inventory uses marked and a mock inventory bar | [Open](https://youtouch.github.io/BetterArtifacts/examples/item-icons/) |
| `examples/prompt-text` | **JSON only.** A button prompt in four looks (plain, outlined, on a dark band, big and bold) over two bright level stills, the sky color and the pause menu, with the contrast ratio on each color | [Open](https://youtouch.github.io/BetterArtifacts/examples/prompt-text/) |
| `examples/level-layout` | **JSON only.** Four cave layouts drawn from rows of characters, each with its shortest route, enemies near it, item counts and a walker timing the route | [Open](https://youtouch.github.io/BetterArtifacts/examples/level-layout/) |
| `examples/music-loop` | **JSON only.** An exploration theme synthesized in the page: key, scale, chords, tempo, melody and drum, bass, pad and lead layers, in four moods | [Open](https://youtouch.github.io/BetterArtifacts/examples/music-loop/) |
| `examples/coin-spin` | **JSON only.** A rendered image sequence: 24 numbered pictures of a coin turning, at two speeds, with the front held, and on half the pictures. Step the frames, or press one in the strip | [Open](https://youtouch.github.io/BetterArtifacts/examples/coin-spin/) |
| `examples/color-grade` | **JSON only.** Three color look-up tables, a `.cube` and two of Unreal's strips, on a still of the same level: drag the wipe across the picture and change the strength, with brightness and color against Today | [Open](https://youtouch.github.io/BetterArtifacts/examples/color-grade/) |
| `examples/pickup-sound` | **JSON only.** Four recordings of a coin pickup from a real open-source platformer ([credits](examples/CREDITS.md)) as waveforms on one timeline, with length, loudness (LUFS) and peak against Today, and Match loudness so the louder one doesn't win by being louder. A pin on the waveform is a note on that moment | [Open](https://youtouch.github.io/BetterArtifacts/examples/pickup-sound/) |
| `examples/dash-clips` | **JSON only.** Recorded gameplay clips of one dash, four ways, played in sync with the press marked on the timeline, frame steps and slow motion, next to the dash values each clip was recorded with. The clips are rendered from a real open-source game's models and animations ([credits](examples/CREDITS.md)) | [Open](https://youtouch.github.io/BetterArtifacts/examples/dash-clips/) |
| `examples/boss-bar-rounds` | **JSON only, round 3.** A boss health bar after two rounds: last round's notes as a checklist the agent closed (done, a question, won't do), shown where they were made, and the decision log of rounds 1 and 2 | [Open](https://youtouch.github.io/BetterArtifacts/examples/boss-bar-rounds/) |
| `examples/team-review` | **JSON only, a team.** The boss health bar reviewed by three colleagues: their picks, stars, notes and marks are on the page beside yours, `boss-bar-team-r1.merged.json` is what `review.mjs merge` made of their three files, and `boss-bar-team-r1.issues.md` and `.csv` what `review.mjs issues` made of that | [Open](https://youtouch.github.io/BetterArtifacts/examples/team-review/) |
| `examples/chest-model` | **JSON only, 3D.** A treasure chest four ways (flat lid, arched, iron-bound, low poly), built into the page from `.obj` files, turning in sync, with triangle counts against Today and the wood, iron and gold colors to tweak. Drag one to turn them all | [Open](https://youtouch.github.io/BetterArtifacts/examples/chest-model/) |
| `examples/hero-walk` | **JSON only, 3D.** The hero of a real open-source platformer, straight from its glTF file with its picture and walk animation ([credits](examples/CREDITS.md)), at four speeds in sync: step the frames, turn it, and press C for clay, wireframe and a checker that shows stretched pictures | [Open](https://youtouch.github.io/BetterArtifacts/examples/hero-walk/) |
| `examples/web-checkout` | **Not a game, JSON only.** A web shop's checkout form at desktop and phone width: guest checkout, express pay, address lookup, one or two steps, with the fields and seconds it asks of a buyer worked out live. The pick comes back as edits to `theme.json` and `checkout.config.ts` | [Open](https://youtouch.github.io/BetterArtifacts/examples/web-checkout/) |

"JSON only" means the example's whole source is one `review.json` (plus pictures or models), built into a page by
`tools/review.mjs`. The others are written as HTML templates. Every example's folder is in [`examples/`](examples).

### Open the examples another way

- **Download, no tools needed:** [the gallery as a zip](https://github.com/Youtouch/BetterArtifacts/archive/refs/heads/gh-pages.zip).
  Unzip it and double-click `index.html`. Each example is `examples/<name>/index.html` and can be sent on by itself.
- **Build them yourself:** clone the repository and, with Node 18 or later, run `node tools/site.mjs`. The gallery
  is written to `site/`; open `site/index.html`.

## What the developer gets

- **Compare:** tabs (1–9, or swipe), single, side by side with "vs", wipe (one over the other with a draggable
  line), or grid. Hold Space or the Hold button to flash Today. Shift + Space flashes the option as it was before your changes. Pinch or Ctrl+wheel to zoom into details. Not sure which? Pick by elimination (U): two at a time, keep the better one, until one is left.
- **Go through many pictures:** a shoot, an icon pack or a folder of renders on one sheet, with keep, maybe or no on
  each, up to the number you ask for; or the screens a change touched, before and after, to accept or reject one by
  one. Each has its own note and marks, given in its own pixels, and the file names come back
  ([how](docs/PICTURES.md)).
- **Tweak:** a control for every token, grouped; a find box (/) that keeps only the values whose name, group or hint match what you type; a dropper to take any color from the picture; mix and match: a small board with a row for each group and a column for each proposal, where one tap takes that group from that proposal into your own version; every value side by side (T): a table with a row for each value and a column for each option, where a tap takes one value; three variations (I): three versions near the one you look at, each moving a few values a small step, made on the page; "Make my version"; ×3 on any number for three versions a round step apart, side by side; "Ask Claude for a variant" when the page is published as a Claude artifact.
- **Accept or reject each change:** a proposal that changes five values doesn't have to be taken or left whole.
  Tweak's "Accept or reject each change" goes through them one at a time (Y or N), each shown on the picture while
  you judge it. The accepted ones make a version of your own, your pick, so only they go into the game.
- **Judge blind:** with `"blind": true` names and order stay hidden until the pick, for feel and sound.
- **Move:** drag, scale, hide, reorder any named part of the screen; nudge buttons for touch.
- **Know where it lives:** each part can say where it is in the game (a prefab, a node, a source file). The page
  shows it under your marks and the selected part, and the agent gets a `WHERE` line, so it opens the right file.
- **Hear back:** the agent's replies show under each mark and on each option, so the conversation stays on the picture.
- **Draw:** pin, pen, circle, arrow, cross, box and text, moved, resized and turned afterwards, in four meanings (dislike, change, like, idea), each with a label and,
  for anything animated, the moment in the loop.
- **Rate and say:** stars, a pick, notes per option and overall, with dictation.
- **Play it:** gameplay options can be played with the keyboard or on-screen buttons, not only watched.
- **Overlay and onion skin:** overlay puts one option over another, see-through with a slider, or shows only
  the differences (black where both match). Onion skin leaves a fading trail of the last frames on anything
  drawn in a canvas or a clip, to judge arcs, spacing and timing.
- **Change the words:** on pages made of real text (web screens, menus, dialogs), press any words and type what they
  should say. The page shows them in place, so you see whether they fit, and the agent gets the old and the new.
- **Say it once:** a note can also be on other options and at other moments, and stays one note. Or copy marks from one
  option to another (Ctrl C, Ctrl V with the select tool).
- **Try the timing:** cut a stretch, hold a moment, or play a stretch faster or slower while you watch (Y). The agent
  gets the exact seconds to hit, not "a bit snappier".
- **Record your play:** a mark made while or just after playing carries the last seconds of input (which keys,
  when, how long held), so the agent can reproduce what you felt. **Replay your input** plays it again on every
  option at once. **Save clip** saves a short video of those seconds, with the keys you held drawn under the
  picture, as a file to send with your feedback (on anything drawn in a canvas or a clip; the video stays in
  memory until you save it and is never kept in the page's storage).
- **See what changed:** from round 2, changed and new options are marked, old values sit beside the new ones,
  and holding B shows last round in place. Values put back are reported to the agent.
- **Close the loop:** from round 2, your notes from last round come back as a checklist, each closed by the agent
  (done, a question for you, won't do), shown where you made it; you agree or reopen each one. **Retest** walks
  through the fixes one at a time: each brings its option into focus at the moment it was made (or loops its
  stretch), rings the spot, and asks Fixed or Still wrong (Y or N). The **History** tab is a decision log of every
  round, with how each round's fixes held up when retested, carried inside the page.
- **Compare any two rounds:** History's "Compare two rounds" puts any earlier round's pick (or its Today) beside
  another round or an option on this page, as pictures side by side, with the values that differ, to see how far
  a feature has come since round 1.
- **Save pictures with the notes drawn in:** Pictures with notes (in Feedback) goes to every moment you marked and saves
  a picture of each, your marks on it and the words under it, in one zip for a ticket, a chat or a colleague.
- **Print or share a summary:** Print summary (in Feedback, or the browser's own Print) gives one sheet: each
  option's picture with your marks numbered on it, the pick, stars, notes, what you changed, and the text the
  agent gets. Summary page saves the same as a page of its own, for a meeting or someone who doesn't review.
- **Review as a team:** each reviewer saves a feedback file with their name. **Open file** puts a colleague's picks,
  stars, notes and marks beside yours (their marks in their initials), with the votes counted. The agent runs
  `node tools/review.mjs merge <folder>` to make one feedback file: votes, the pick with most votes, the spots more
  than one person marked, and values two people set differently. Anyone can **Reply** under a note, theirs or a
  colleague's, agree or disagree with 👍 and 👎, **Assign** it to someone or @mention them, copy a **Link** that opens the page at it, and **Resolve** one that is settled; both travel in their own file (or live), and the page puts each
  note's thread together.
- **Into the tracker:** `node tools/review.mjs issues <feedback file> --format md|csv|jira|github` turns every note and
  mark that asks for something into an issue with its place in the game, for the agent to file once you say yes.
  `--format edl` puts them on a video editor's timeline as markers.
- **Try color grades:** a `lut` panel lays the engine's own look-up tables (`.cube`, or Unreal's and Unity's strips) over
  a still, at any strength, side by side or under the wipe, with brightness and color strength against Today.
- **Listen to recordings:** a `sound` panel puts a `.wav`, `.mp3` or `.m4a` in the page as a waveform with its length,
  loudness and peak against Today. Switch options mid-sound and it goes on from the same moment; **Match loudness**
  plays them all as loud as the quietest. Press the waveform to go there, drag along it to loop a stretch, and a pin or
  a box drawn on it is a note on that moment or stretch.
- **Look at a 3D model:** a `model` panel puts a model in the page (an `.obj`, or a `.glb` or `.gltf` with its pictures and animations, read in at build) on a
  turntable in step with every option, with its triangle count against Today. Drag to turn all of them at once. Notes stay on the spot they were made on
  as it turns, and one press turns it back to the angle you drew from.
- **Click through and listen:** flows of screens (title, settings, pause) with their entrance timing and UI sounds, balance tables that recompute as you drag, live particle previews, and captures from the engine.
- **Play:** one timeline for every option: play, pause, scrub, frame step, slow motion down to 1/10, loop,
  sound on/off, with the agent's key moments ("Contact") marked on it. Tap a moment to go there, Shift + , and .
  jump between them, and the section button (or [ and ]) loops just one stretch, with ends you can drag.
- **Notes on a stretch of time:** some things aren't at one moment ("the whole dash feels floaty"). The note button
  on the play bar (or J) writes a note for the looped stretch with no spot on the picture, and marks drawn while a
  section loops cover it too. Each shows as a band on the play bar and lights up while the clock is inside it;
  its time in Feedback loops it again. The agent gets `@0.4-1.15s (Dash to Land +0.10s)`.
- **Phone or computer:** on a phone the tools sit in a bottom bar and the panel is a sheet you pull up; drawing,
  sliders and every action work by touch. The `?` button explains every tool and gesture.
- **Send:** the feedback is saved to the page's database and shown as a digest to copy into any agent. With no
  database (opened from disk, a static host, a pod) Send also saves it as a file; **Open file** puts it back, or
  shows the agent's reply file under your marks. Nothing needs a server. **Copy link** (on a page opened from disk, the local
  server or a site) copies an address that opens the page with your versions, changes and pick.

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
node tools/review.mjs doctor                                      # from the game's root: what's missing, editor ping
node tools/review.mjs capture review.json ReviewKit/inbox/capture.json   # the engine renders each option
node tools/review.mjs review.json dist/my-review                  # JSON only: checks, builds, copies captures
node tools/serve.mjs dist & node tools/review.mjs wait ReviewKit/db my-review   # optional, no pasting: ends on Send
node tools/review.mjs next review.json feedback.json             # round 2: tweaks kept, was/new on build
node tools/review.mjs apply feedback.json [--dry]               # no engine: write the pick into .json files
node tools/set.mjs choose shots --out reviews/shoot --limit 15   # many pictures: keep, maybe or no on each
node tools/set.mjs compare before after --out reviews/ui         # two folders: accept or reject what changed
node tools/set.mjs accept reviews/ui/review.json feedback.json   # the accepted ones replace the old files
node tools/check.mjs reviews/my-review/index.html              # validates, with "did you mean"
node tools/build.mjs reviews/my-review/index.html dist/my-review  # inlines the kit, copies media
```

### From Unity or Unreal

[docs/ENGINES.md](docs/ENGINES.md): scripts for both engines export the values in question as token lines,
capture Today and each proposal, and write the developer's pick back into the assets in one undo step
(`engines/unity`, `engines/unreal`).

Then show it through one of the [pipelines](docs/PIPELINES.md). By default `dist/my-review/index.html` is
opened as a file and Send copies the feedback and saves it as a file. Nothing is uploaded unless you choose to publish it.

## What it costs an agent

Measured on this repository (a token is about 4 bytes of English or JSON):

| Step | Reads or writes | About |
|---|---|---|
| Start cold | the quickstart + [REVIEW-JSON.md](docs/REVIEW-JSON.md): 12.7 to 12.9 KB for Unity or Unreal, 9.5 to 10 KB for Godot or a web project | 3,200 tokens (engines) or 2,500, once |
| Check the setup | `review.mjs doctor`: one line per check, ends with "ready" | 60 to 120 tokens |
| Write a review | one `review.json`, 2 to 4 KB (`music-loop` 2.1 KB, `level-layout` 3.9 KB); `review.mjs new` writes the tokens, panels and captures from the export, so the agent adds the ideas | 300 to 1,000 tokens |
| Sweep one value | `"sweep": "height 10 14 18"` in review.json replaces three option objects | 15 tokens |
| Build and check | `tools/review.mjs` prints one line, or the errors to fix | 40 tokens |
| Read the feedback | the `digest`: 0.4 to 0.6 KB with a pick, notes and tweaks (APPLY names each asset once). The whole feedback document is 1.5 to 1.8 KB | 100 to 150 tokens |
| Apply it | hand the digest or JSON to the engine bridge; it answers `applied` and `skipped` | 100 tokens |

The page itself (about 190 to 300 KB with the kit inside) is never read by the agent: `review.mjs` writes it and
the agent hands over the file.

## For agents

Skills, in the Agent Skills format, usable by any agent that reads `SKILL.md` files:

- [`skills/game-review-page`](skills/game-review-page/SKILL.md): build a review page and show it.
  References: [format](skills/game-review-page/references/format.md), [recipes](skills/game-review-page/references/recipes.md) for UI, VFX, sound, video, images, gameplay.
- [`skills/game-review-from-engine`](skills/game-review-from-engine/SKILL.md): the same from inside a Unity or Unreal project, from exported values to applying the pick.
- [`skills/game-review-feedback`](skills/game-review-feedback/SKILL.md): read the feedback, decide, apply, reply.
  References: [Unity mapping](skills/game-review-feedback/references/unity.md), [comments, several reviewers, trackers](skills/game-review-feedback/references/more.md).

Feedback format: [docs/FEEDBACK.md](docs/FEEDBACK.md). The format itself, versioned, for anyone writing a tool: [spec/](spec/README.md).

**Optional MCP server.** `tools/mcp.mjs` gives an agent five read-only tools over the feedback on disk:
`list_feedback`, `read_feedback`, `merge_feedback`, `feedback_issues` and `review_format`. It is a separate process
the agent's client starts; pages never talk to it, and nothing else needs it. Point it at the project and at the
folder where saved files land:

```
claude mcp add betterartifacts -- node <kit>/tools/mcp.mjs --root . --root ~/Downloads
```

or in `.mcp.json`: `{ "mcpServers": { "betterartifacts": { "command": "node", "args": ["<kit>/tools/mcp.mjs", "--root", "."] } } }`.

## Repository

```
kit/review-kit.js     the kit: one file, no dependencies, inlined into each page by the build
kit/starter.html      a page to copy
examples/             complete review pages
tools/check.mjs       validator     tools/build.mjs   builder     tools/review.mjs   page from one JSON file
tools/set.mjs         many pictures in one review: choose from a folder, or compare two
tools/site.mjs        every example plus a gallery page, as plain files (site/)
tools/mcp.mjs         optional MCP server: reads feedback files for an agent (stdio, no dependencies)
tools/format.mjs      Review Format: validate files against the schemas, migrate older files
bin/betterartifacts.mjs  one command for all the tools     tools/version.mjs  keeps package versions on the kit's
spec/                 Review Format 1.0 specification (CC BY 4.0)     schemas/   its JSON Schemas
conformance/          sample documents and a runner that checks any reader of the format
readers/python/       a second reader of the format in standard-library Python
engines/              Unity (C# editor script, also a Unity package) and Unreal (editor Python) bridges
skills/               agent skills
test/                 jsdom tests: npm test (needs jsdom: npm install); test/py: the Unreal bridge against a stand-in
```

The tests run on every pull request (`.github/workflows/test.yml`). The examples gallery is rebuilt on every push to
`main` by `.github/workflows/pages.yml` and published from the `gh-pages` branch. Pushing a tag `vX.Y.Z` runs
`.github/workflows/release.yml`, which tests, packs and publishes the GitHub release.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (commits are signed off, DCO). How
decisions are made: [GOVERNANCE.md](GOVERNANCE.md). What's next: [ROADMAP.md](ROADMAP.md). Format changes:
[spec/PROPOSALS.md](spec/PROPOSALS.md). Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Used it on a team? The
[case study template](docs/CASE-STUDY.md) says what to share. What a page, the local server and
the bridges can reach: [docs/TRUST.md](docs/TRUST.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## Official version

The official BetterArtifacts lives at https://github.com/Youtouch/BetterArtifacts. Releases there come with checksums
and a build provenance attestation ([docs/RELEASING.md](docs/RELEASING.md)). Forks are welcome under the license. A
modified version needs its own name, though "based on BetterArtifacts" is fine: see [TRADEMARKS.md](TRADEMARKS.md).

## License

Apache 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). The specification text in `spec/` is CC BY 4.0, see [spec/LICENSE.md](spec/LICENSE.md).
