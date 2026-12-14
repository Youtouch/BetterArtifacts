# Roadmap

Where BetterArtifacts is heading, in rough order. Nothing here has a date. Ideas and pull requests on any of it are
welcome: open an issue first for anything large.

## Done

- **Review Format 1.0**: a versioned spec with JSON Schemas for the review file, the feedback document and the
  reply file ([spec/](spec/README.md)), and 1.1 with hints and choice names.
- **Conformance suite** ([conformance/](conformance/)), passed by two readers: JavaScript and Python.
- **Releases**: one version, a changelog, GitHub releases with checksums and provenance, a `betterartifacts`
  command, and the Unity bridge as a package.

## Next

- **Packages where people install tools.** npm, OpenUPM, the Godot add-on on the Asset Library and the Unreal
  plugin on Fab. The add-on and the plugin are built and ready; the steps are in [docs/RELEASING.md](docs/RELEASING.md).
- **Checked in real browsers.** Every example opened and used in Chrome, Firefox and Safari, from disk and as a
  hosted page. Examples with real recorded game footage.
- **Proof of use.** Pilots with game teams, and published case studies with before and after numbers
  ([docs/CASE-STUDY.md](docs/CASE-STUDY.md) is the template).
- **Any agent.** Skills and the MCP reader tested with agents other than Claude, and listed where agents find tools.

## Later

- **Studio pipelines.** Export to Jira, Linear, ShotGrid and ftrack; glTF models; OpenTimelineIO for cutscene timing.
- **Studio trust.** A written threat model for pages that run agent-written code, guidance for Content Security
  Policy, and a data-handling statement.
- **More implementations.** Readers and writers in other tools and languages, listed in the README once they pass
  the conformance suite.
- **A neutral format name**, if the format grows beyond this project. See [GOVERNANCE.md](GOVERNANCE.md).
