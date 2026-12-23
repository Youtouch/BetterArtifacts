# Asana

```
npx github:Youtouch/BetterArtifacts export feedback.json --to asana --people "Mia=mia@example.com"
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. Open the project, the arrow beside its name > **Import** > **CSV**, and pick the file.
2. Look over the columns in the preview, then finish the import.

- Columns: Name, Description, Assignee, Priority, Labels. Asana knows Name, Description and Assignee; Priority and Labels become custom fields, which need a paid plan.
- Asana finds people by e-mail only, so an assignee is set when `--people` gives one. The name is in the description either way.

**Finished tasks, back on the page:** the project's arrow > **Export/Print** > **CSV**, then
`npx github:Youtouch/BetterArtifacts import csv project.csv reply.r1.json`. A task with a completion date is `done:`; Asana's CSV has no comments. Steps in [Issue trackers](trackers.md#back).

**Checked:** the columns against Asana's pages on [preparing a CSV](https://help.asana.com/s/article/preparing-data-for-csv-import) and its
[advanced options](https://help.asana.com/s/article/advanced-csv-import-options), and the file with Python's CSV reader. **Not checked:** in Asana itself.
