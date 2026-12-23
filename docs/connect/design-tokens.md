# Design tokens

The pick as a design tokens file, for Style Dictionary, Tokens Studio, Figma plugins and anything else that reads the
[Design Tokens format](https://www.designtokens.org/), and token files as the start of a review.

## The pick as a token file

```
npx github:Youtouch/BetterArtifacts export feedback.json review.json --to design-tokens
```

or drop both files on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/). Add the review.json: it knows which numbers are px, rem or ms.

1. Put the `.tokens.json` file with your other token files, after them, so its values win.
2. If your tool expects `"#ff8800"` and `"16px"`, use `--values "as text"`. The usual way is the 2025 format, with objects.

Each token's description says what the value was before.

## Your token files in a review

```
npx github:Youtouch/BetterArtifacts new reviews/buttons --from tokens/base.tokens.json#color
npx github:Youtouch/BetterArtifacts apply feedback.json
```

What happens between the two is in [CSS](css.md#in-your-own-files): fill in the options, build the page, pick, send.

`apply` writes the pick back into the same file, whichever way that file writes its values, and changes nothing else in it. This works for `.tokens`,
`.tokens.json` and any `.json` that has `$value` in it.

## Limits

- The format has no type for words, switches, `%` or `em`. Words and switches are left out, with a note; the others are plain numbers.
- A token that points to another (`{color.brand}`), and shadows, curves, borders and lists of fonts are not read or written.
- Values of a dark theme go in a group of their own (`data-theme-dark`): the format has no themes in a file.

**Checked:** Style Dictionary 5.8.1 reads both ways of writing and builds the same CSS from them; Primer's published token files are read. **Not checked:** in
Tokens Studio or a Figma plugin.
