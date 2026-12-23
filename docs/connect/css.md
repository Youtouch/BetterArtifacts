# CSS, SCSS, Less, Tailwind and theme files

Two ways to get a pick into your styles: written straight into the files it came from, or as a CSS file of its own.

## In your own files

```
npx github:Youtouch/BetterArtifacts new reviews/card --from src/styles.css
```

starts a review from the values you have: `reviews/card/review.json`, with every value under a short name (`--card-gap` is `card-gap`).

1. Fill it in, or ask your coding agent to: a title, a question, and for each option what it changes, like
   `{"id": "a", "label": "Airy", "summary": "More room", "tokens": {"card-gap": 20, "card-pad": 1.5}}`. Numbers are in the unit the file has.
2. To see more than numbers, add a piece of your page to `panels`: `{"title": "Card", "html": "<div style='gap: var(--card-gap)'>…</div>"}`. Each option shows it with
   its own values. The ones in rem or em are plain numbers there: `calc(var(--card-pad) * 1rem)`.
3. Make the page and open it: `npx github:Youtouch/BetterArtifacts build reviews/card/review.json reviews/card/out`, then `reviews/card/out/index.html`.
4. Compare, try values under **Tweak**, pick one, press **Send feedback**.

Once you have agreed on the pick, in the same folder as before:

```
npx github:Youtouch/BetterArtifacts apply feedback.json --dry
npx github:Youtouch/BetterArtifacts apply feedback.json
```

`--dry` lists what would change. Then only those values change: comments, order, units, `!important` and `!default` stay as they are. An
`oklch()` color stays an `oklch()` color, `.5rem` stays in rem.

| File | What is read | Its address |
|---|---|---|
| `.css` | custom properties, and Tailwind 4's `@theme` | `src/styles.css#:root/--gap` |
| `.scss`, `.less` | variables, and maps like `$breakpoints` | `_vars.scss#$gap`, `_vars.scss#$breakpoints.md` |
| `.ts`, `.js`, `.mjs` | plain values in objects at the top of the file, and top constants | `theme.ts#theme.colors.brand` |

After `--from file#` you can name one part of the file:

- `src/styles.css#[data-theme="dark"]`, `src/styles.css#@media (prefers-color-scheme: dark) :root`: a theme. Put quotes around it in a terminal.
- `src/styles.css#.card`: one rule, with its ordinary properties.
- `_vars.scss#$breakpoints`, `theme.ts#theme.colors`: one map or object.

Without a part, a stylesheet gives what `:root`, `html`, `@theme` and the top of the file set, and says which themes it left out.

## As a file of its own

```
npx github:Youtouch/BetterArtifacts export feedback.json review.json --to css
```

or drop both files on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/). You get `:root { --gap: 18px; … }` with only what the pick changes. Add
the review.json: it knows which numbers are px, rem or ms. `--selector .card` puts the values on something other than `:root`.

## Limits

- A value that follows another (`var(--brand)`, `$gap * 2`, `calc()`, `darken()`) is not read and not written: change the one it follows.
- A name set in several places is only written when its address says which one. Set twice in the same block, it is skipped.
- A plain `0` is not turned into a size, since it could be px or rem.
- Forty values are read at most. For a big file, name a part.
- A file that can hold commands (`package.json`, `.vscode/`, `.claude/` and the like) is never written, since a feedback file can come from anybody.
- `.jsx`, `.tsx`, `.sass` and `rec2020` colors are not read.

**Checked:** 764 published stylesheets (Tailwind, Bootstrap, Radix, Primer, Open Props and others, 109,978 custom properties) are read the same as by
tinycss2. Bootstrap's variables and Ant Design's, changed this way, compile with Sass and Less to CSS that differs only by those values. 3,571 values in
published scripts are the ones Node gets by running them. Colors match ColorAide's. The whole loop, from `new` to `apply`, was run with a pick made in a
browser, also in a Vite 8 project with Tailwind 4, which built with the new values. **Not checked:** the values changing under a running dev server.
