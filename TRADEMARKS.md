# Using the BetterArtifacts name

The code is Apache 2.0 and the specification is CC BY 4.0: you may use, change, sell and redistribute both, as those
licenses say. The licenses cover the code and the text, not the name. Section 6 of the Apache License states that it
grants no right to use the project's name. This page explains how the project expects the name to be used. The name
is not a registered trademark. The rules below are the project's policy and rest on the licenses' own terms.

## Fine without asking

- Saying that your product **uses**, **is built on** or **is based on BetterArtifacts**.
- Redistributing an **unmodified** release under its own name, with LICENSE and NOTICE.
- Writing about the project, teaching it, linking to it and showing it in talks.
- Calling a reader or writer **compatible with BetterArtifacts Review Format 1.0** if it passes the conformance suite
  in [conformance/](conformance/) for that version. If you make that claim, say which version of the suite you ran.

## Please rename

- A **modified** version that you distribute, whether a fork, a rebuilt kit or a hosted service, needs its own name.
  "Acme Review, based on BetterArtifacts" is fine. "BetterArtifacts Pro" or "BetterArtifacts by Acme" is not, because
  people would take it for the official project.
- Don't use the name or a look-alike in a product name, a package name on a registry (npm, OpenUPM, the Unity Asset
  Store, Godot AssetLib), a domain, or an app or store listing for something the project didn't publish.
- Don't suggest that the project endorses, certifies or supports your version.

## What every copy keeps

Apache 2.0 section 4 asks every redistribution, modified or not, to:

- include LICENSE and NOTICE;
- keep the copyright and license notices in the files, including the header comment of `kit/review-kit.js`, which
  is copied into every page the kit builds;
- mark the files you changed.

Built pages also carry `<meta name="generator">` with the kit version and the official address. This mark is there
for provenance. Nothing in the kit checks for it, and removing it breaks nothing.

## The official version

The official source is https://github.com/Youtouch/BetterArtifacts. Official releases are the tags on that
repository and the files attached to its GitHub releases. Each release has SHA256 checksums and a signed build
provenance attestation, which shows the files were built from that tag by its release workflow. How to check them is
in [docs/RELEASING.md](docs/RELEASING.md). Packages under the BetterArtifacts name that the project publishes will be
listed in the README.

Questions, or a use that isn't covered here: open an issue.
