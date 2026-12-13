# BetterArtifacts

Vibe code games together, with less talking and more playing.

Your agent proposes variants of how the game **feels, looks and sounds**. You play them live, switch between them
with the 1, 2 and 3 keys, tweak any value with a slider, rate and pick. The agent gets your verdict back as **one line**.
Nothing here depends on a particular AI provider: it is plain JSON files and a small CLI.

```
agent: ba propose  ─►  you: play, compare, tweak, rate  ─►  agent: ba wait / ba feedback  ─►  ba apply
```

## Quick start

Requires Node 20 or newer. No dependencies.

```bash
git clone https://github.com/youtouch/betterartifacts && cd betterartifacts
node bin/ba.js dev examples/jumper        # or: npm run example
```

Open the Studio at http://127.0.0.1:5177/__ba/ and pick a proposal on the left:

- **Jump feel** (swap): one running game, press 1, 2, 3 to switch feel without restarting.
- **Color palette** (grid): three copies side by side.
- **Hero sprite** (gallery, blind): images compared with labels hidden.
- **Jump sound** (gallery): press 1, 2, 3 to A/B the sounds, then hear the pick in the game below.

Rate with stars, press **Pick**, drag sliders to adjust the variant you are on, write a note, then **Send to agent**.
The verdict is saved and copied to your clipboard, so you can also paste it into any chat.

## Use it in your own game

1. Serve your web game with `node path/to/betterartifacts/bin/ba.js dev <your-game-folder>` (or `npm link` and use `ba`).
2. Turn hard-coded values into knobs:

```js
const P = ba.knobs('player', { jump: { default: 11, min: 4, max: 20 }, speed: [4, 1, 10] });
const hero = ba.image('sprite.hero', 'assets/hero.png');
const sfx = ba.sound('sfx.jump', 'assets/jump.wav');
// in the loop: vy = -P.jump.v; ctx.drawImage(hero.img, x, y); sfx.play(); ba.track('death');
```

3. Give your agent the skills in [`skills/`](skills): copy the three folders into your agent's skills folder
   (for Claude Code: `.claude/skills/`). For agents without skill support, add this to `AGENTS.md`:

```md
## Tuning with BetterArtifacts
Tunable values are knobs (`ba knobs` lists them). To offer choices, write a proposal with `ba propose -`
(2 to 4 variants as knob overrides, current version first), then run `ba wait` for the human's one-line verdict
and `ba apply <id>` to save the pick. Never edit code just to change a tuned value. Format: docs/FORMAT.md.
```

## CLI

| command | what it does |
| - | - |
| `ba dev [dir]` | serve the game, inject the runtime, host the Studio at `/__ba/`, live reload on file changes |
| `ba knobs` | one line per knob: id, type, default, tuned value, range, note |
| `ba propose <file \| ->` | validate a proposal against the knobs and save it; errors say what to fix |
| `ba wait` | block until the human sends a verdict, then print it |
| `ba feedback` | print new verdicts (`--peek`, `--all`, `--json`) |
| `ba apply <id>` | write the pick and the user's tweaks into `ba.tuning.json` |
| `ba status` | one-line summary |

Every command takes `--dir <game folder>`. `ba dev` takes `--port` and `--host` (use `--host 0.0.0.0` to let your team
open the Studio on your network; anyone who can reach it can write tuning and feedback).

## Why it is cheap on tokens

The agent never reads or edits source code to change a value: it writes a small JSON delta, waits without polling,
reads one line back and runs `ba apply`. See [docs/PLAN.md](docs/PLAN.md) for the full strategy and roadmap,
and [docs/FORMAT.md](docs/FORMAT.md) for the file format and API.

## Repo layout

```
bin/ba.js              CLI
src/runtime/           browser runtime injected into the game (knobs, media slots, sync)
src/server/            dev server, file store, validation, digest, apply
src/studio/            the Studio (compare, tweak, rate, send)
skills/                agent skills: ba-instrument, ba-propose, ba-feedback
examples/jumper/       example platformer with sample proposals
test/                  node --test
```

## Develop

```bash
npm test
node scripts/make-example-assets.mjs        # regenerate the example's sprites and sounds
node scripts/registry-from-game.mjs examples/jumper   # refresh the example's knob registry without a browser
node scripts/studio-smoke.cjs jump-feel     # headless Studio check (needs jsdom, see the file header)
```
