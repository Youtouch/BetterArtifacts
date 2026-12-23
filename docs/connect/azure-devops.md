# Azure DevOps

```
npx github:Youtouch/BetterArtifacts export feedback.json --to azure-devops --bug Bug
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. **Boards > Queries > Import work items**, choose the file, **Import**.
2. Look over the list it shows (problems are red), then **Save items**.

- Columns: Work Item Type, Title, Description, Priority (1 high, 2 the usual, 3 low), Tags. The text is a Bug's Repro Steps, everything else's Description.
- `--type` is the work item type, Task unless you say otherwise. `--bug Bug` makes notes labeled bug real Bugs; projects on the Basic process have no
  Bug, so leave it out there.
- Azure Boards takes no assignee on new items: who a note is for is in its description. 1,000 items a file.
- The review reference is in the title too, because a query's export has the title but often not the description.

**Closed work items, back on the page:** open a query with the State column, **Export to CSV**, then
`npx github:Youtouch/BetterArtifacts import csv data.csv reply.r1.json`. Steps in [Issue trackers](trackers.md#back).

**Checked:** the format against [Microsoft's import page](https://learn.microsoft.com/azure/devops/boards/queries/import-work-items-from-csv), and the file
with Python's CSV reader. Tags are parted by semicolons, which that page doesn't spell out. **Not checked:** in Azure DevOps itself.
