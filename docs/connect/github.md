# GitHub

`file-issues` makes a GitHub issue of every note that asks for something. It uses `gh`, GitHub's own command line tool, signed in as you.

```
npx github:Youtouch/BetterArtifacts file-issues feedback.json --repo studio/game --dry    # show what it would file
npx github:Youtouch/BetterArtifacts file-issues feedback.json --repo studio/game          # show it, ask, then file it
```

You need [gh](https://cli.github.com), signed in once with `gh auth login`.

- **It asks first.** You see the list, and nothing is created until you type `y`. `--yes` skips the question, for scripts.
- **A note is filed once.** Each issue has a hidden line saying which note it is about. Run it again after more people reviewed, and only the new notes are filed.
- **Labels** the repository has are set; others are written in the text. `--labels` makes them.
- **People:** `--people "Mia=mia-dev"` assigns the notes somebody gave to Mia on the page (**Assign**, under a note) to that account, if it can be assigned there. Who wrote
  a note is in its text.
- An `@name` or `#12` in a note stays plain text, so nobody is notified by accident.
- On a public repository anyone can read the notes and who wrote them. It says so before it asks.

`npx github:Youtouch/BetterArtifacts export feedback.json --to github` writes the same issues to a JSON file instead, for a script or an AI agent.

## Closed issues, back on the page

1. Start the next round: `npx github:Youtouch/BetterArtifacts next review.json feedback.json`. It writes `reply.r1.json`.
2. Save the issues:
   ```
   gh issue list --repo studio/game --state all --limit 1000 --json number,title,body,state,stateReason,labels,comments,url,closedByPullRequestsReferences > issues.json
   ```
3. `npx github:Youtouch/BetterArtifacts import github-issues issues.json reply.r1.json`, then build.

Closed as completed is `done:`, closed as not planned or as a duplicate is `won't do:`, each with the last comment or "closed by #40". An open
issue whose last comment is a question asks it on the page. More in [Issue trackers](trackers.md).

**Checked:** reading a real repository's labels and issues through `gh` 2.89 with `--dry`; making issues with a stand-in for `gh` that
records what it is asked, never on GitHub itself. **Not checked:** a real issue made this way.
