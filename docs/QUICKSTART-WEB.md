# Quickstart for a web (or any non-engine) agent

You work in a project whose look or behavior lives in config files: a web app's theme, a game's JSON tuning,
feature flags. The developer wants to **see** options before you change anything. You build one review page with
**Today + 3 proposals**; they compare, tweak, draw and send feedback; you write their pick back into the files.

Read this file and `../BetterArtifacts/docs/REVIEW-JSON.md` (the page format, one page), and `docs/HTML-PANEL.md` there when you draw the thing with your
own markup. Nothing else is needed. Clips, pictures, screens before and after, or whole pages need less: see the table in [AGENTS.md](../AGENTS.md).

## 0. Setup (once)

```bash
git clone https://github.com/Youtouch/BetterArtifacts ../BetterArtifacts
```

Run everything from the project root. Node 18+. Add `ReviewKit/` to `.gitignore`.

## 1. Start from the real values

```bash
node ../BetterArtifacts/tools/review.mjs new ReviewKit/checkout --from src/styles/theme.json --from config/app.json#checkout
node ../BetterArtifacts/tools/review.mjs new ReviewKit/card --from src/styles.css --from 'src/styles.css#[data-theme="dark"]' --from src/theme.ts#colors
```

Every number, true/false, `#color` and short text in those files (or under `#section`) becomes a token with its
`~path`, so the pick can go back by itself. It reads JSON, CSS custom properties (and Tailwind's `@theme`), SCSS and Less
variables, plain values in `.ts` and `.js` objects, and design token files; what comes after `#` names the block, the
object or the group ([connect/css.md](connect/css.md), [connect/design-tokens.md](connect/design-tokens.md)). Delete
the ones that don't matter (keep 8 to 30). A value your code works out can't be read: change that one yourself.

## 2. Draw it, then write the proposals

The starter shows colors and values. To show the thing itself, replace its panels with an `html` panel: the real markup, simplified, with every
value on it as `var(--name)`. [HTML-PANEL.md](HTML-PANEL.md) is a whole example with everything an `html` panel takes; `examples/web-checkout/review.json` is a longer one
(a checkout form at desktop and phone size).

Fill `title`, `question`, `search`, each `summary`, and the values a, b and c change: three proposals that differ
in idea. Build, and fix every error and warning:

```bash
node ../BetterArtifacts/tools/review.mjs ReviewKit/checkout/review.json ReviewKit/pages/checkout
```

## 3. Show it, get the feedback

Use the pipeline the developer or the project names, and **local** if none is named
([PIPELINES.md](PIPELINES.md)).

- **local (default):** give the developer the full path to `ReviewKit/pages/checkout/index.html` and one line per
  proposal. They open it, press Send (it copies the feedback) and paste it in your chat.
  Only if they ask to skip the pasting: start `node ../BetterArtifacts/tools/serve.mjs ReviewKit/pages` in the
  background, give them http://localhost:4417/checkout/ (http://localhost:4417/ lists every review and where it
  stands), and run `node ../BetterArtifacts/tools/review.mjs wait ReviewKit/db checkout` in the background: it ends
  when they press Send and prints the digest and the commands for the next steps. The feedback is
  `ReviewKit/db/feedback/checkout-r1-local.json`; reply by writing `ReviewKit/db/agent/checkout.json`.
- **claude:** `publish_files` the folder `ReviewKit/pages/checkout` (media at their relative paths), then
  `declare_capabilities` (with the version publish returned) and
  `{"db":{},"user":{},"dictation":{},"sample":{},"downloads":true,"ui":{"claims":"all"}}`. Send the link and one line per
  proposal. Feedback: `db_list` collection `feedback` (document `<review>-r<round>-<user>`, `review` from
  review.json). Reply: `db_write` to `agent/checkout`.
- **host:** upload the folder to the developer's static host, after they agree; feedback comes back as in local.

## 4. Apply the pick (after the developer says yes)

```bash
node ../BetterArtifacts/tools/review.mjs read ReviewKit/db/feedback/checkout-r1-local.json          # what was decided, and what comes next
node ../BetterArtifacts/tools/review.mjs apply ReviewKit/db/feedback/checkout-r1-local.json --dry   # see it
node ../BetterArtifacts/tools/review.mjs apply ReviewKit/db/feedback/checkout-r1-local.json         # write it
```

Both take the file the page saves, a folder with several people's, or the pasted text saved to a file. `--skip accent` leaves out a value their notes rule out. `apply`
changes only values the review has and fields that exist, keeps their types and the file's own spacing, comments and line ends, and lists what it skipped
(missing fields, values that are worked out) and the notes left for you to do by hand. Tell the developer what changed.

## 5. Next round

```bash
node ../BetterArtifacts/tools/review.mjs next ReviewKit/checkout/review.json ReviewKit/db/feedback/checkout-r1-local.json --applied
```

It keeps round 1, folds the developer's tweaks in, makes the pick the new Today and lists what's left to answer.
Change the options, build, show it again, and send `reply.r1.json` filled in as the reply.

`next` needs the feedback as a file (serve.mjs, or the claude database saved to a file). With a pasted digest,
edit `review.json` by hand: `"round": 2`, `changes`, and per option `was` or `"new": true`.

## Rules

- Values come from the project, never invented. A proposal that needs a new field says so.
- Apply nothing before the developer picks and says yes, and only on files under source control.
- For feel, motion or sound, where knowing which is Today sways the pick, add `"blind": true`.

## Whole pages instead of one part

When the choice is between finished mockups, each a page of its own, there is nothing to set up:

```bash
node tools/pages.mjs now.html idea-a.html idea-b/ --now --at both --out reviews/landing
```

Each page (a file, or a folder with an `index.html`) is packed with the styles, scripts and pictures beside it and runs in a
sealed frame. A folder goes in whole, up to 90 MB, so what its
scripts load by themselves is there too: modules, data, pictures, sounds, workers. It has no storage shared with other pages, and
links that leave are off. A page that needs a server of its own, or
a build step, has to be built first; frameworks that write one static folder work once their paths are relative.
