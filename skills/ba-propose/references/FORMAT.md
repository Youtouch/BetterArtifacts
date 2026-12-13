# BetterArtifacts file format (v0.1)

All files are JSON in the game folder. Any agent or tool can read and write them; the `ba` CLI and the Studio are conveniences.

```
<game>/ba.tuning.json            committed knob values
<game>/.ba/registry.json         knobs the game declared (written by `ba dev`)
<game>/.ba/proposals/<id>.json   proposals
<game>/.ba/feedback/<id>.json    verdicts
```

## Knob types

| type | value | control |
| - | - | - |
| `number` | finite number, `min` `max` `step` optional | slider + field |
| `color` | `#rgb`, `#rrggbb` or `#rrggbbaa` | color picker |
| `bool` | `true` / `false` | checkbox |
| `choice` | one of `options` | dropdown |
| `text` | string | field |
| `image` `audio` `video` | path relative to the game folder, or a URL | field, previews in gallery |

Value order in the running game: **variant overrides and user tweaks > `ba.tuning.json` > default in code.**

## `ba.tuning.json`

```jsonc
{ "player.jump": 13.5, "sprite.hero": "assets/hero_round.svg" }
```

## `.ba/registry.json`

```jsonc
{ "updatedAt": "2026-12-13T00:38:00Z",
  "knobs": { "player.jump": { "type": "number", "default": 11, "min": 4, "max": 20, "step": 0.25, "group": "player", "note": "jump impulse" } } }
```

## Proposal: `.ba/proposals/<id>.json`

```jsonc
{
  "id": "jump-feel",                       // lowercase, digits, dashes
  "title": "Jump feel",
  "question": "Which jump feels best?",
  "mode": "swap",                          // swap | grid | gallery (default: gallery if only media changes, else swap)
  "blind": false,                          // hide labels and why, shuffle order
  "variants": [                            // 2 to 8, ideally 2 to 4
    { "id": "A", "label": "Current", "set": {} },
    { "id": "B", "label": "Floaty", "set": { "player.jump": 10, "world.gravity": 0.38 }, "why": "Longer hang time" }
  ],
  "note": "optional context for the human",
  "createdAt": "…", "by": "agent"          // filled in by `ba propose`
}
```

`set` holds overrides on top of the current tuning; knobs not listed keep their tuned value.

## Feedback: `.ba/feedback/<id>.json`

For a proposal, the id is the proposal id (a new verdict replaces the old one). Sandbox sessions get `session-<timestamp>`.

```jsonc
{
  "id": "jump-feel",
  "kind": "proposal",                      // proposal | session
  "proposal": "jump-feel",
  "pick": "C",                             // or null
  "ratings": { "C": 4, "B": 3, "A": 2 },   // 1 to 5, only rated variants
  "notes": { "B": "too floaty for spikes" },
  "note": "overall note",
  "tweaks": { "C": { "player.jump": 13.5 } },  // what the user changed on top of each variant ("_" for sandbox)
  "counters": { "C": { "death": 1, "jump": 12 } },  // ba.track() events per variant
  "blind": false, "order": ["A", "B", "C"],
  "at": "…", "consumed": false, "appliedAt": "…"
}
```

`consumed` is the inbox flag: `ba feedback` and `ba wait` set it to `true` once printed.

## Digest

One line per verdict, parts joined by ` | `:

```
<proposal>: pick <id> | <id><rating> … | tweak <id> k=v … | <id> "note" | <id> played name:n … | "overall note" | applied
<session-id>: sandbox | tweaks k=v … | "note"
```

## Dev server API (`ba dev`)

| route | method | body / result |
| - | - | - |
| `/__ba/` | GET | Studio |
| `/__ba/runtime.js` | GET | runtime script (injected into every HTML page with `window.__BA_BOOT__`) |
| `/?ba=<proposal>:<variant>` | GET | the game with that variant's overrides at boot |
| `/__ba/api/state` | GET | `{ tuning, registry, proposals, feedback }` |
| `/__ba/api/events` | GET | server-sent events: `state`, `tuning`, `reload` |
| `/__ba/api/registry` | POST | `{ knobs }` merged into the registry |
| `/__ba/api/tuning` | POST | `{ values, replace? }` |
| `/__ba/api/proposals` | POST | `{ proposal }` → `422 { errors }` or `{ proposal, warnings }` |
| `/__ba/api/feedback` | POST | `{ feedback, apply? }` → `{ digest, applied }` |

## Runtime ↔ Studio messages (`postMessage`)

Game → Studio: `hello`, `registry {knobs, values}`, `track {name, n}`, `key {digit}`.
Studio → game: `overrides {overrides}`, `tuning {tuning}`, `ping`.
