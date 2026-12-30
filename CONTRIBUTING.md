# Contributing to BetterArtifacts

Thanks for helping. Bug reports, ideas, new examples and fixes are all welcome.

## Reporting a problem or an idea

Open an issue. For a page that looks or behaves wrong, say which example (or attach your `review.json`), which
browser, and how you opened it (from the file, a local server, a static host or a Claude artifact), since pages must
work in all of these.

## Sending a change

Only the maintainer can push to this repository. Everyone else contributes through a pull request from a fork:

1. Fork the repository and make a branch.
2. Make your change. Keep each pull request to one thing.
3. Run the checks (Node 18 or later):

   ```
   npm install      # once, for jsdom
   npm test
   node tools/check.mjs <page.html>   # for each page or example you touched
   ```

4. Open a pull request against `main`. Say what a reviewer would see before and after the change.

The same tests run on every pull request. Every pull request is reviewed by the maintainer before it is merged. Workflows on pull requests from forks may wait
for the maintainer's approval before they run.

## House rules

- **No server, no network.** A review page is one self-contained HTML file. Every feature must work opened straight
  from disk, as a Claude artifact, on a local or static host, and in a container. Don't add anything that needs a
  backend, a fetch to another site, or a build step on the reviewer's side.
- **The kit is shared.** Never change `kit/review-kit.js` to make one page work; put page-specific code in the page.
  A kit change needs a test in `test/` and a bump of `VERSION` in the kit, then `node tools/version.mjs` so
  `package.json` and the Unity package follow it.
- **Examples are documentation.** A new feature comes with an example or a change to one, and a line in
  [docs/EXAMPLES.md](docs/EXAMPLES.md). What a page can do is listed in [docs/FEATURES.md](docs/FEATURES.md).
- **Each example has a picture.** `examples/<name>/preview.webp` is the still on its gallery card: a 1280 × 800
  screenshot of the page in a browser, scaled to 960 × 600 and saved as WebP (about 30 KB). Take a new one when
  the page's look changes.
- Agent-facing instructions live in [AGENTS.md](AGENTS.md) and `skills/`; keep them short and in step with the code.

## Sign your commits (DCO)

Each commit needs a `Signed-off-by:` line with your name and email, which `git commit -s` adds. By signing off you
confirm the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change, or have the
right to submit it, under the project's license. There is no separate agreement to sign. Your contribution is
licensed under the [Apache License 2.0](LICENSE), or under [CC BY 4.0](spec/LICENSE.md) for text in `spec/`.

**The Unity bridge (`engines/unity/`).** The maintainer may also want to offer this folder on the Unity Asset Store,
whose terms don't fit Apache 2.0's attribution rules for code from others. For now, changes there come as issues or
suggestions, and the maintainer writes the code. If you send a pull request for that folder, it may be rewritten
rather than merged as is.

## Changing the format

Changes to the Review Format (`spec/`, `schemas/`, `conformance/`) follow [spec/PROPOSALS.md](spec/PROPOSALS.md).
How the project is run is in [GOVERNANCE.md](GOVERNANCE.md), and where it's heading is in [ROADMAP.md](ROADMAP.md).
Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## What is where

```
kit/review-kit.js     the kit: one file, no dependencies, inlined into each page by the build
kit/starter.html      a page to copy
examples/             complete review pages
tools/check.mjs       validator     tools/build.mjs   builder     tools/review.mjs   page from one JSON file
tools/set.mjs         many pictures in one review: choose from a folder, or compare two
maker/                the page maker: drop files, get a page (tools/maker.mjs builds it into one file)
tools/site.mjs        every example plus a gallery page, as plain files (site/)
tools/mcp.mjs         optional MCP server: reads feedback files for an agent (stdio, no dependencies)
tools/format.mjs      Review Format: validate files against the schemas, migrate older files
bin/betterartifacts.mjs  one command for all the tools     tools/version.mjs  keeps package versions on the kit's
spec/                 Review Format 1.0 specification (CC BY 4.0)     schemas/   its JSON Schemas
conformance/          sample documents and a runner that checks any reader of the format
readers/python/       a second reader of the format in standard-library Python
engines/              Unity (C# editor script, also a Unity package) and Unreal (editor Python) bridges
skills/               agent skills
test/                 jsdom tests: npm test (needs jsdom: npm install); test/py: the Unreal bridge against a stand-in.
                      New calls to Unreal: run tools/unreal-names.py with the listing Unreal writes (the file says how)
```

The tests run on every pull request (`.github/workflows/test.yml`). The examples gallery is rebuilt on every push to
`main` by `.github/workflows/pages.yml` and published from the `gh-pages` branch. Pushing a tag `vX.Y.Z` runs
`.github/workflows/release.yml`, which tests, packs and publishes the GitHub release.
