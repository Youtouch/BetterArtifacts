# Jira

```
npx github:Youtouch/BetterArtifacts export feedback.json --to jira --people "Mia=mia@example.com"
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. In Jira, choose **Filters > Search work items** in the sidebar, then **More actions** (•••) > **Import work items from CSV**. An admin can also use
   **Settings > System > External System Import**.
2. Pick the file and the space.
3. Map each column to the field with the same name (every `Labels` column to Labels), then import.

- Columns: Summary, Issue Type (Bug for notes labeled bug, Task for the rest), Priority, Description, one Labels column per label, and Assignee
  when `--people` gives someone's e-mail. Jira finds people by e-mail or account id only.
- You need the permissions Create work items and Make bulk changes. Without being an admin, 250 at a time.

## Closed work items, back on the page

1. Start the next round: `npx github:Youtouch/BetterArtifacts next review.json feedback.json`. It writes `reply.r1.json`.
2. In Jira, search for the work items and **Export > CSV (all fields)**. That one has the comments.
3. `npx github:Youtouch/BetterArtifacts import jira export.csv reply.r1.json`, then build.

Resolution, Status and Status Category are read, so "Done" with the resolution "Won't Do" is `won't do:`. Names Jira doesn't ship with, or in another
language: `--done "Erledigt" --wontdo "Verworfen"`. More in [Issue trackers](trackers.md).

**Checked:** the columns against [Atlassian's import page](https://support.atlassian.com/jira-software-cloud/docs/create-issues-using-the-csv-importer/), and
the file with Python's CSV reader and a stricter one of our own (66 notes from two people, with quotes, line breaks, Japanese and emoji). **Not checked:** in Jira itself; the export was written by hand from its documentation.
