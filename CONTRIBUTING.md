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
  A kit change needs a test in `test/` and a bump of `VERSION` in the kit.
- **Examples are documentation.** A new feature comes with an example or a change to one, and a line in the README.
- Agent-facing instructions live in [AGENTS.md](AGENTS.md) and `skills/`; keep them short and in step with the code.

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](LICENSE).
