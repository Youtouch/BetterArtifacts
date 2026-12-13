---
name: ba-feedback
description: Read and act on human verdicts from BetterArtifacts (picks, ratings, notes, live tweaks, play counters) with minimal tokens, and save the chosen values without editing code. Use after proposing variants, when the user says they rated, picked, tweaked or sent something in the Studio, or when `ba status` shows new feedback.
license: Apache-2.0
metadata:
  project: betterartifacts
  version: "0.1"
---

# Read feedback and apply it

## Get the verdict

- `ba wait` blocks until a verdict arrives and prints it. Prefer it over polling.
- `ba feedback` prints new verdicts once (it marks them read). `--peek` keeps them unread, `--json` gives full detail.
- If the user pasted a line starting with a proposal id (copied from the Studio), that line is the verdict.

A verdict is one line:

```
jump-feel: pick C | C4 B3 A2 | tweak C player.jump=13.5 | B "too floaty for spikes" | C played death:1 jump:12 | "more air control"
```

Read it as: the user picked C, rated C 4/5, B 3/5, A 2/5, nudged `player.jump` to 13.5 while playing C,
left a note on B, died once on C, and left an overall note. `sandbox` lines are free experiments: their `tweaks` are what the user wants.
A trailing `applied` means the user already saved it; do not apply again.

## Act on it

1. If there is a pick: `ba apply <id>` writes the picked variant plus the user's tweaks into `ba.tuning.json`.
   For a sandbox line, `ba apply <session-id>` saves the tweaks. No code edit needed.
2. Notes and low ratings are direction for the next round. If the notes ask for something between variants,
   or more of something, propose again with the same id, centered on the pick.
3. Media picks are applied the same way (the knob value is the file path). Delete rejected assets only if the user asks.
4. Reply to the user in one or two sentences: what you applied and what you will try next, if anything.

## Keep it cheap

- Do not open source files to apply tuning; `ba apply` does it.
- Do not ask for screenshots: ratings, notes and counters already say what happened.
- `ba status` gives the whole state in one line when you lose track.
