# Notion

```
npx github:Youtouch/BetterArtifacts export feedback.json --to notion
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. **Settings > Import > CSV** (or type `/csv` on a page), and pick the file. It becomes a database, one row per note.
2. To add to a database you have: its **•••** menu > **Merge with CSV**. The columns need the same names.
3. Turn Status and Priority into Select and Labels into Multi-select if you want to filter by them.

- Columns: Name, Status (Not started), Priority, Labels, For, From, Option, Part, Where in the project, Description, Review reference.
- Merging adds rows and never updates them, so import each round once.

**Finished rows, back on the page:** set Status to Done or Won't do as you go, export the database as CSV (••• > Export > Markdown & CSV, a .zip: unpack it), then
`npx github:Youtouch/BetterArtifacts import csv notes.csv reply.r1.json`. Keep the Review reference column. Steps in [Issue trackers](trackers.md#back).

**Checked:** against [Notion's import page](https://www.notion.com/help/import-data-into-notion), and the file with Python's CSV reader.
**Not checked:** in Notion itself.
