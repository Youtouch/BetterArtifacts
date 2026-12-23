# Linear

```
npx github:Youtouch/BetterArtifacts export feedback.json --to linear
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. You need to be an admin of the workspace, and an API key from **Settings > Security & access**.
2. In a terminal run `npx @linear/import`, Linear's own importer, choose **Linear (CSV export)** and pick the file.
3. Pick the team. To keep who each note is for, answer No to "assign these issues to yourself" and choose **[Provided assignee]**.

- Columns: Title, Description, Priority, Assignee, Labels. Labels Linear doesn't have are made.
- Linear matches people by full name or e-mail: `--people "Mia=Mia Stone"`. Someone it doesn't know stays unassigned.

## Closed issues, back on the page

1. Start the next round: `npx github:Youtouch/BetterArtifacts next review.json feedback.json`. It writes `reply.r1.json`.
2. In Linear, open the list of issues, press Ctrl or Cmd + K and choose to export them as CSV.
3. `npx github:Youtouch/BetterArtifacts import linear export.csv reply.r1.json`, then build.

Completed is `done:`, Canceled is `won't do:`. Linear's CSV has no comments, so the answers say "closed in UI-12"; write more in the reply file where
it helps. More in [Issue trackers](trackers.md).

**Checked:** the columns against [Linear's guide](https://linear.app/docs/cli-importer) and the source of its importer; the file with csvtojson, the
CSV reader that importer uses. **Not checked:** an import into a Linear workspace; the export was written by hand from its documentation.
