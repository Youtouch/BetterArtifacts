# Codecks

```
npx github:Youtouch/BetterArtifacts export feedback.json --to codecks --people "Mia=mia"
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. **Organization Settings**, **CSV Importer** at the bottom, and pick the file.
2. Choose the deck the cards go in.
3. The columns should be matched already (Title, Content, Owner, Priority, Tags). Say which of the three priorities High, Medium and Low are.

- Owners are found by user name, full name or e-mail: `--people` says who is who.
- Tags that don't exist become project tags; leave out the ones you don't want in the same step.

**Finished cards, back on the page:** select the cards, export them as CSV with their content and status, then
`npx github:Youtouch/BetterArtifacts import csv cards.csv reply.r1.json`. Steps in [Issue trackers](trackers.md#back).

**Checked:** the headings against [Codecks' import page](https://manual.codecks.io/import/), and the file with Python's CSV reader.
**Not checked:** in Codecks itself, or a CSV it exported.
