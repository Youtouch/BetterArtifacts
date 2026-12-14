# Governance

BetterArtifacts is a small open source project. This page says who decides what, and how that will change as more
people take part.

## Roles

- **Maintainer.** Currently one person: [@Youtouch](https://github.com/Youtouch), the project's founder and copyright
  holder of most of its code. The maintainer merges pull requests, cuts releases, owns the name (see
  [TRADEMARKS.md](TRADEMARKS.md)) and makes the final decision when people disagree.
- **Contributors.** Anyone whose pull request, example, bug report or review comment helped. You don't need
  permission to contribute; see [CONTRIBUTING.md](CONTRIBUTING.md).
- **Implementers.** Anyone who builds another reader or writer of the [Review Format](spec/README.md). Implementers
  get a voice on format changes, described below.

## How decisions are made

- **Code, examples and docs.** Through pull requests. The maintainer reviews and merges. A change that needs
  discussion starts as an issue.
- **The Review Format.** Through a written proposal, because other tools depend on it. The process is in
  [spec/PROPOSALS.md](spec/PROPOSALS.md). In short: a minor version (1.x) may only add things a 1.0 reader can
  ignore, and a major version needs a longer comment period and a migration path.
- **Releases.** The maintainer tags them. Every release follows [docs/RELEASING.md](docs/RELEASING.md): tested, with
  checksums and a build provenance attestation.
- **Disagreements.** Discussed in the open on the issue. The maintainer decides and writes down why.

## Growing

- A contributor with a record of good reviews and merged work may be invited to become a maintainer. Once there are
  three or more maintainers, decisions that the maintainers can't settle by agreement go to a majority vote, and
  this page will be updated to say so.
- If the format is used by several independent tools, the project will consider moving the format, and the name,
  to a neutral home such as a foundation, so that no single company controls something others depend on.

## Conduct

Everyone in the project's spaces follows the [Code of Conduct](CODE_OF_CONDUCT.md).
