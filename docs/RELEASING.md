# Releasing

A release is a git tag `vX.Y.Z` on `main`. Pushing the tag runs `.github/workflows/release.yml`, which tests,
builds and publishes the files on the GitHub release, with checksums and signed build provenance.

1. Bump `VERSION` in `kit/review-kit.js` (semver; see [CHANGELOG.md](../CHANGELOG.md) for what each part means).
2. `node tools/version.mjs` copies it into `package.json` and `engines/unity/package.json`.
3. Move the **Unreleased** notes in `CHANGELOG.md` under the new version. If the Review Format changed, update
   `spec/CHANGELOG.md` too.
4. Open a pull request, let the tests pass, merge.
5. Tag the merge commit and push the tag:
   `git tag -s vX.Y.Z -m "BetterArtifacts X.Y.Z" && git push origin vX.Y.Z`. Or, with no terminal: Actions >
   Release > Run workflow, on `main`; the workflow then makes the tag `v` + the kit's version itself. Don't make the
   release by hand on the Releases page, because the workflow makes it. The workflow refuses a tag that does not
   match the kit's version.

## What a release holds

| File | What |
|---|---|
| `betterartifacts-X.Y.Z.tgz` | the npm package (`npm install ./betterartifacts-X.Y.Z.tgz`, or from npm once published) |
| `review-kit-X.Y.Z.js` | the kit on its own, to put in a page |
| `betterartifacts-examples-X.Y.Z.zip` | every example and the gallery, as plain files to open from disk |
| `betterartifacts-schemas-X.Y.Z.zip` | the Review Format spec, schemas, conformance suite and Python reader |
| `SHA256SUMS` | checksums of all of the above |

Each file also has a build provenance attestation, signed by GitHub Actions, which proves it was built by this
repository's workflow from the tagged commit. Anyone can check a file they downloaded, from anywhere:

```
gh attestation verify review-kit-X.Y.Z.js --repo Youtouch/BetterArtifacts
sha256sum -c SHA256SUMS
```

A copy that fails this did not come from this repository.

## Publishing elsewhere (the maintainer's accounts)

These need accounts that only the maintainer can open; the files are ready for each.

- **npm:** `npm publish betterartifacts-X.Y.Z.tgz --provenance` from the workflow, once an `NPM_TOKEN` secret
  exists (or by hand). The name `betterartifacts` was free on 2026-12-14.
- **Unity (git URL, works today):** Package Manager > Add package from git URL >
  `https://github.com/Youtouch/BetterArtifacts.git?path=/engines/unity#vX.Y.Z`.
- **OpenUPM:** submit the repository at openupm.com; it reads `engines/unity/package.json` and the tags.
- **Unity Asset Store:** a publisher account and the Asset Store terms, which the maintainer accepts.
- **Godot Asset Library:** needs a Godot addon, which the project does not have yet (Godot works through
  `review.mjs` with no plugin).
