# Issue trackers

Every note that asks for something becomes one issue: a dislike, a change, an idea, each line of an option's note, and each note from
last round that still isn't settled. It keeps the words, who wrote them, the option and part, where that part is in your
project, the moment in the clip, labels, priority, who it is for, and a **review reference** like `boss-bar r2 b#1`.

| | Notes out | Closed issues back |
|---|---|---|
| [GitHub](github.md) | `file-issues` makes them for you | yes |
| [Jira](jira.md), [Linear](linear.md) | CSV | yes, CSV |
| [GitLab](gitlab.md), [Azure DevOps](azure-devops.md), [Asana](asana.md), [ClickUp](clickup.md), [Notion](notion.md), [Codecks](codecks.md) | CSV | yes, any CSV with a status column |
| [Trello](trello.md) | text, one card per line | yes, the board's JSON |
| Markdown (`--to markdown`) | a checklist for a wiki, a chat or an AI agent | |
| HacknPlan | nothing to import with yet | |

HacknPlan lists data import as planned on [its roadmap](https://hacknplan.com/roadmap); until then, `--to markdown` is the one to copy from.

## Out

```
npx github:Youtouch/BetterArtifacts export feedback.json --to linear
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/). Both only write a file: nothing is sent anywhere.

- **Several people reviewed?** Give the whole folder. Their notes become one list, with the replies under the note they answer,
  and without what the team settled. The numbers are those of the merged file, so start the next round from that:
  `npx github:Youtouch/BetterArtifacts merge <folder>`, then `next` with the file it writes.
- **Who is who.** This is for notes that were given to somebody on the page (**Assign**, under a note); who wrote a note is in its text. Names there are what people typed. `--people "Mia=mia@example.com, Ana=ana@example.com"` (or the field on the
  page) puts the names your tracker knows in its assignee column.
- `--all` (a tick box on the page) adds likes and the overall note. Without it, the export says what it left out.
- **Still not settled from last round?** Those come with the words of the note and of your answer, when the review's folder is in `review/` or `reviews/` here.
- **[Many pictures in one review](../PICTURES.md)?** Each note on a picture is an issue, and so is each rejected change. Its reference is `picture#` and the
  picture's name, and its answer comes back beside that picture.

## Back

When the issues are closed, their state answers the notes on the next round's page:

1. Start the next round as usual: `npx github:Youtouch/BetterArtifacts next review.json feedback.json`. It writes `reply.r1.json`, with an empty answer for each note.
2. Export the issues from your tracker, with their descriptions: the review reference is in there.
3. Give both files: `npx github:Youtouch/BetterArtifacts import csv export.csv reply.r1.json` (or `github-issues`, `jira`, `linear`, `trello`). The answers go
   into that reply file, wherever it is.
4. Read it, write the answers that are still empty, and build: `npx github:Youtouch/BetterArtifacts build review.json out`. The page opens with each note and its answer, and the reviewer says Agreed or Not yet.

| In the tracker | On the page |
|---|---|
| Done, closed, fixed, resolved… | `done:` and the last comment, or "closed in UI-12" |
| Won't do, canceled, not planned, duplicate… | `won't do:` and the last comment |
| Open, and the last comment ends with a question mark | that question |
| Open | left out: you answer it yourself |

- What you already wrote in the reply file stays.
- Comments come along only where the export has them (GitHub, Jira, Trello). They end up on the page, so read the reply file before you share it.
- Your own status names: `--done "Erledigt, Fertig" --wontdo "Verworfen"`. A column with another name: `--status "Zustand"` (with `csv`).
- An option's note with several lines is several issues but one answer: it counts once all of them are closed.
- Files from before this, made by `issues --format jira` or `csv`, work too when their descriptions came along.

**Checked:** the CSV files with Python's `csv` module (commas, quotes, new lines, Japanese, emoji); the way back with exports written by
hand from each tracker's documentation; `next`, `import` and `build` run one after the other. **Not checked:** in the trackers themselves, unless the tracker's own page says so.
