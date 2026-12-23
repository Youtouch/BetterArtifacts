# Playwright

When screenshots don't match, you get one page with every screen that changed, before beside after, and press **Accept** or
**Reject** on each. The accepted ones go into your snapshots folder; the rejected ones stay as they were. No account, no
upload: it is one HTML file made from what Playwright already left on your disk.

## On your computer

```
npx playwright test
npx github:Youtouch/BetterArtifacts shots
```

1. Open the page it names, `review/shots/index.html`. Y accepts, N rejects, the arrow keys go on; L lays one over the other.
2. Type your name and press **Send feedback**. It saves a small file, like `shots-3fa2c1-r1-mia.feedback.json`, in your downloads.
3. Put the accepted ones in place, in the same folder as before:

```
npx github:Youtouch/BetterArtifacts shots apply ~/Downloads/shots-3fa2c1-r1-mia.feedback.json
```

It says which files it wrote, and what was said about the rejected ones. Look at `git diff`, commit, done. `--dry` only says what it would do.

Fixed what was rejected? Run the tests and `shots` again: the page then has only what still differs. The six characters in the name
change with the pictures, so an answer about an earlier run is never taken for this one.

The page holds a copy of the pictures, so put `review/` in your `.gitignore`.

This is `--update-snapshots` with a choice: that one takes everything, also the change you didn't mean.

## On every pull request

See [pull-requests.md](pull-requests.md): the same page as a link on the run, for people who don't have the code.

## Someone sent you the report

Point it at a downloaded report: `shots playwright-report/`, `shots results.json` or `shots blob-report/` (all shards at once). Run
it in the repository, so it can find the snapshots.

## Good to know

- **Every project and platform** is there, and each goes to its own file (`hero-phone-linux.png`), also with a `snapshotPathTemplate` of
  your own.
- **A new screenshot** counts as a change with nothing before it. Playwright has already written it in the snapshots folder by then; if you reject
  it, `apply --restore` takes it out again.
- **A screenshot that matched on a retry** is left out, and it says so.
- **Which file it belongs to:** only Playwright's JSON report says so. From the others it is found by its content, which
  fails only when several snapshots are the same picture and their names don't help. If it says a reference was not found, add the
  JSON report: `reporter: [['html'], ['json', { outputFile: 'results.json' }]]`.
- Snapshots taken on another system never match (`-linux`, `-darwin`). Review the ones from CI, not from your computer.
- A screenshot you removed from a test stays in the snapshots folder, and Playwright doesn't say so.

**Checked:** with files Playwright 1.66 wrote itself (two projects, a retry, new and resized screenshots, odd test names), read
from its JSON, HTML and blob reports and from the `test-results` folder; the page opened and used in WebKit; after `apply`, Playwright's own
next run passed for the accepted ones. Then the whole way, twice round, in a Vite and Tailwind project of 26 screens with long, accented, Japanese and emoji
names. **Not checked:** `toHaveScreenshot` in a real browser, which stores its files the same way
(here the pictures went through `toMatchSnapshot`), and versions before 1.66.
