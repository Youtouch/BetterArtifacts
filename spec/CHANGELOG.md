# Review Format changes

## 1.1 (2026-12-14)

- Token strings take a `?hint` at the end (the tooltip) and display names for choices (`value=Name`).
  Object tokens could already carry `hint`; their `options` items may now be `{ "value", "label" }`.
- A 1.0 reader can still open these documents, but it shows the hint inside the label and the name inside
  the choice, so pages should be built with kit 0.25.0 or later.
- An option can carry its own `moments`, shown while it is the option in focus.
- Three more units: `deg/s` and `bpm`, which the kit already showed, and `m` for metres. A 1.0 reader shows
  the number without its unit.
- Examples that use them say `betterartifacts.review/1.1`.

## 1.0 (2026-12-14)

The first versioned release. It describes the documents BetterArtifacts already wrote, so every file from
before this date is a 1.0 document as it is.

- Added the `format` field to all three documents (`betterartifacts.<document>/1.0`). Files without it are 1.0.
- Added JSON Schemas (2020-12) for `review.json`, the feedback document and the reply file, published under
  `https://youtouch.github.io/BetterArtifacts/schemas/1.0/`.
- Added the compatibility rules: readers ignore unknown fields, read any 1.x, and refuse another major.
- Added `tools/format.mjs validate`, `migrate` and `summary`, and the conformance suite in `conformance/`.
- `overlay` is a `view` value (the kit had it; `check.mjs` had refused it).
