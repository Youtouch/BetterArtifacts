# Pull requests on GitHub

Two things: a link on every pull request that opens a page with the screens it changes, and any review as the text of a comment.

## A page on every pull request

Add this after your visual tests, in `.github/workflows/`:

```yaml
      - run: npx playwright test
      - uses: Youtouch/BetterArtifacts@main
        if: ${{ !cancelled() }}   # also when the tests failed: that is when there is something to see
```

The run's page then says how many screens changed, in a table, with a link. It opens one page in the browser: before
beside after, **Accept** or **Reject** on each, notes and drawings on the picture. Whoever is signed in to GitHub and can see the
repository can open it, without the code and without an account anywhere else.

What people decide comes back as a small file (**Send feedback** saves it). The summary has the two commands that put the accepted
pictures into the repository, with this run's number already in them.

It finds out by itself what your tests left: Playwright, Storybook, Jest, Cypress, BackstopJS, Loki, reg-cli, Unity or Unreal
([the list](visual-tests.md)). When they left nothing, because they pass, it shows the pictures the branch itself changes: updated
snapshots, icons, textures. So a pull request with new snapshots in it gets its page too. This is also so with `runner` or `path` set: a folder that
isn't there because every test passed is no error.

| Setting | |
|---|---|
| `path` | The folder with the results, when looking through the whole checkout finds the wrong ones. |
| `runner` | `playwright`, `jest`, `unity`…, or `git` for only the pictures the branch changes. |
| `before`, `after` | Two plain folders to compare. |
| `base` | What to compare with in git, when it isn't the branch the pull request goes into. A run started by hand and a branch's first push have nothing to compare with unless you set it. |
| `name` | The artifact's name. Give each job of a matrix its own: `name: screens-${{ matrix.shard }}`. |
| `title` | The page's title. |
| `comment` | `true` writes one comment on the pull request and keeps it up to date. Off unless you ask. |
| `retention-days` | How long GitHub keeps the page. |

What later steps can use: `changed` (how many), `review-url`, `files-url` and `folder`.

For the comment, the job needs one more line:

```yaml
    permissions:
      contents: read
      pull-requests: write
```

Good to know
- Nothing leaves GitHub, and no secret is asked for. The comment uses the job's own token; on a pull request from a fork that token only
  reads, so there the summary is all there is.
- Pictures show in the summary only when both sides are in the repository. GitHub's summaries take no pictures from anywhere
  else, so with failed tests it has names, sizes and how much changed, and the pictures are one click away.
- More than about 12 MB of pictures don't fit in one file. The link then downloads a zip.
- `@main` is the newest version. To stay on one, write a commit's full number instead.
- With Git LFS: `lfs: true` on `actions/checkout`.
- It runs on Linux, macOS and Windows runners and needs Node 18 or newer, which GitHub's runners have. It doesn't run on GitHub Enterprise Server,
  which has no artifacts of this kind yet.

## Unity and Unreal

The same step after your test step. For Unity with GameCI, results are in the checkout:

```yaml
      - uses: game-ci/unity-test-runner@v4
        with: { testMode: playmode }
      - uses: Youtouch/BetterArtifacts@main
        if: ${{ !cancelled() }}
        with: { runner: unity }
```

## Any review as a comment

```
npx github:Youtouch/BetterArtifacts pr hud.feedback.json --review reviews/hud
```

writes `review.md`: what was compared, what was picked and why, every note as a line to tick off, the values that changed and where they
live, with the before and after pictures beside it. Give it a folder to take everyone's feedback in it together. Then it prints the command
that posts it, for you to run:

```
gh pr comment --body-file pr/review.md --attach pr/before.png --attach pr/after.png
```

- `--attach` came with [GitHub CLI 2.99](https://docs.github.com/en/github-cli/github-cli/attaching-files-with-github-cli) in September
  2026, and needs write access to the repository. With an older one, paste the text and drag the pictures in.
- A page that draws its options itself has no picture to take. Make two screenshots: `--before a.png --after b.png`.
- `@name` and `#12` in a note stay plain text, so nobody is pinged and no issue is closed by accident.

**Checked:** the action's steps on this repository's own pull requests (`.github/workflows/visual-action.yml`), with Playwright
results; and on a computer, with a one-commit-deep merge checkout like GitHub's, failed and passing tests, and names in Japanese and emoji; the comment against a stand-in for GitHub's API. The text of `pr` for reviews
of values, of pictures, and of several people. **Not checked:** how the page behaves when opened
straight from GitHub's link (if anything is missing there, download the second artifact and open its `index.html`); a comment on a real pull request; `gh --attach` (nothing was
posted); Windows and macOS runners.
