# Trello

Trello can't import a file of cards on any plan. What it does do: paste several lines into a new card and it offers to make a card from each. So this
writes a text file with one line per note, and the line holds everything: the words, the option and part, where it is in the project, who
wrote it, who it is for, priority, labels and the review reference.

```
npx github:Youtouch/BetterArtifacts export feedback.json --to trello
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. Open the file, select all and copy.
2. In Trello, press **Add a card** in the list you want and paste.
3. Choose to make a card per line.

Cards made this way have a title only: no description, labels or members. If you need those, use a Trello Power-Up that imports CSV, with
the file from `--to clickup` or `--to notion`.

## Finished cards, back on the page

1. Start the next round: `npx github:Youtouch/BetterArtifacts next review.json feedback.json`. It writes `reply.r1.json`.
2. The board's menu > **Print, export, and share** > **Export as JSON**. Every plan has it.
3. `npx github:Youtouch/BetterArtifacts import trello board.json reply.r1.json`, then build.

A card marked complete, or in a list called Done, is `done:` with its last comment; one in a list called Won't do is `won't do:`. Other list names:
`--done "Shipped, Live"`. An archived card counts only if it was complete or in such a list. The export has the board's last 1,000 actions, so older comments may
be missing. Keep the reference in square brackets at the end of the title. More in [Issue trackers](trackers.md).

**Checked:** against Trello's pages on [import](https://support.atlassian.com/trello/docs/importing-data-into-trello/) and
[export](https://support.atlassian.com/trello/docs/exporting-data-from-trello/); the board's fields against the Trello reader in Linear's importer.
**Not checked:** in Trello itself.
