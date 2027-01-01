# Releasing

A release is a git tag `vX.Y.Z` on `main`. Pushing the tag runs `.github/workflows/release.yml`, which tests,
builds and publishes the files on the GitHub release, with checksums and signed build provenance.

1. Bump `VERSION` in `kit/review-kit.js` (semver; see [CHANGELOG.md](../CHANGELOG.md) for what each part means).
2. `node tools/version.mjs` copies it into `package.json`, the Unity package, the Godot add-on's `plugin.cfg` and
   the Unreal plugin's `.uplugin` (and copies the Unreal bridge into the plugin).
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
| `betterartifacts-godot-X.Y.Z.zip` | the Godot add-on: unzip into a Godot project, then turn it on in Project Settings > Plugins |
| `betterartifacts-unreal-X.Y.Z-UE5.8.zip` | the Unreal plugin for that engine version, `.uplugin` at the root: unzip into `<project>/Plugins/BetterArtifacts` |
| `betterartifacts-unity-X.Y.Z.tgz` | the Unity package, with the empty review page its window fills in: Package Manager > Install package from tarball |
| `betterartifacts-unreal-python-X.Y.Z.zip` | the Unreal plugin that most studios want: the review window, with nothing to compile. Unzip into `<project>/Plugins` ([for a studio](UNREAL-STUDIO.md)) |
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
- **Godot Asset Library** (free, an account at godotengine.org): the add-on is kept, alone, on the `godot-addon`
  branch by `.github/workflows/godot-addon.yml`, because the Asset Library downloads a whole commit as a zip. Sign in
  at https://godotengine.org/asset-library/asset, choose Submit Assets, and fill in: Asset Name "BetterArtifacts
  Review Bridge", Category "Addons" (Tools), Godot version 4.2, Version X.Y.Z, Repository host GitHub, Repository
  URL `https://github.com/Youtouch/BetterArtifacts`, Issues URL `.../issues`, Download Commit: the newest commit
  of the `godot-addon` branch (the workflow's notice prints it), Icon URL
  `https://raw.githubusercontent.com/Youtouch/BetterArtifacts/main/engines/godot/icon.png`, License Apache-2.0,
  Description from `engines/godot/README.md`. A moderator checks it by hand. Each new version is an edit of the
  same entry with the new version and commit; a new major Godot version is a new entry.
- **Godot Asset Store** (store.godotengine.org, in beta): the same add-on folder, plus a 16:9 thumbnail and real
  screenshots taken in Godot.
- **Fab** (Unreal, a seller account at fab.com): Publish > Listings > Create new listing, a free listing for a code
  plugin; under the Unreal Engine format, Add new format and upload `betterartifacts-unreal-X.Y.Z-UE5.8.zip`, one
  zip per engine version (`node tools/engines.mjs dist --unreal 5.6,5.7,5.8,5.9` makes one for each). Fab builds the
  plugin for each version and sends a failed build back to draft. Fab sells under its own license terms, which the
  maintainer chooses and accepts. After the first approval, put the listing's address in `FabURL` in
  `engines/unreal/BetterArtifacts/BetterArtifacts.uplugin`. Fab's technical requirements change: read them again
  at https://dev.epicgames.com/documentation/en-us/fab/asset-file-format-and-structure-requirements-in-fab
  before each submission.

## Engine packages

`node tools/engines.mjs [out] [--unreal 5.6,5.7,5.8,5.9] [--no-zip]` builds them from `engines/`:
`out/engines/godot-addon` (what the `godot-addon` branch holds), the Godot zip, one Unreal zip per engine version
(default: the `.uplugin`'s `EngineVersion`), the Unity `.tgz` and the Python-only Unreal zip. The release workflow runs it. `npm test` checks what each store asks
for (layout, versions, license and copyright lines, icons), and `.github/workflows/engines.yml` runs the add-on in the
oldest supported and the newest Godot, headless. Nothing here builds the Unreal plugin's C++ (no engine on the
runners): Fab builds it on submission, or open a C++ project with the plugin in `Plugins/` to build it yourself.
