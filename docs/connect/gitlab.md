# GitLab

```
npx github:Youtouch/BetterArtifacts export feedback.json --to gitlab --people "Mia=mia.dev"
```

or drop the feedback file on [the connections page](https://youtouch.github.io/BetterArtifacts/connect/).

1. In the project, make the labels you want to keep (**Manage > Labels**): GitLab only sets labels that exist. The command lists the ones it used.
2. On the project's **Issues** page: **Actions** (the three dots, top right) > **Import CSV**, pick the file, **Import issues**. A project
   with no issues yet has **Import CSV** in the middle of that page.
3. GitLab makes them in the background and mails you when it is done.

- GitLab imports a title and a description. Labels and assignees are set by quick actions at the end of the description (`/label`, `/assign`); the
  labels are in the text as well, so nothing is lost where one doesn't exist.
- A note that starts with `/close` or names `@someone` stays plain text.

**Closed issues, back on the page:** under **Plan > Work items** choose **Actions > Export as CSV**; GitLab mails you the file. Then
`npx github:Youtouch/BetterArtifacts import csv issues.csv reply.r1.json`. That export has no comments, so answers say "closed in #12". Steps in [Issue trackers](trackers.md#back).

**Checked:** the format against GitLab's pages on [CSV import](https://docs.gitlab.com/user/project/issues/csv_import) and
[quick actions](https://docs.gitlab.com/user/project/quick_actions), and the file with Python's CSV reader. **Not checked:** in GitLab itself.
