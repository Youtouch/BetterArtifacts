# ClickUp

```
npx github:Youtouch/BetterArtifacts export feedback.json --to clickup --people "Mia=mia@example.com"
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. **Settings > Imports / Exports > Import items > Spreadsheet**, and choose the List.
2. Leave the delimiter on Comma and pick the file.
3. Match each column to the field with the same name, look over the review step, then **Import into ClickUp**.

- Columns: Task Name, Description, Priority (2 high, 3 normal, 4 low), Tags, Task assignee. E-mails match people better than names.
- Descriptions are plain text in ClickUp's importer.

**Finished tasks, back on the page:** export the tasks as CSV with their content and status, then
`npx github:Youtouch/BetterArtifacts import csv tasks.csv reply.r1.json`. Steps in [Issue trackers](trackers.md#back).

**Checked:** the format against [ClickUp's list of fields](https://help.clickup.com/hc/en-us/articles/6310876671255-Supported-fields-for-data-file-imports), and
the file with Python's CSV reader. **Not checked:** in ClickUp itself, or a CSV it exported.
