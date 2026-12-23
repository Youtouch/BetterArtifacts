# For app and web teams

Someone has to say which version is right before it is built for real, or whether the redesign broke a screen. A review
page puts the versions next to each other and brings back an answer that is exact enough to act on: which one, what to
change, and where on the screen.

**See one:** [a checkout, four ways, on a computer and a phone](https://youtouch.github.io/BetterArtifacts/examples/web-checkout/).

## Four ways to use it

**Choose between screenshots.** Drop them on the [page maker](https://youtouch.github.io/BetterArtifacts/make/), ask your question, send the file. Reviewers draw on
the screens and pick one. No account for them or for you, which helps with clients and with people outside your tools.

**Choose between working mockups.** Your agent or a design tool made three HTML files and you want one answer. Drop them on the
page maker: they run side by side at computer size, phone size or both, and scroll together. A note on a button comes back
with the button's text and its selector, so whoever changes the code knows where it is. Or in one command:

```bash
node tools/pages.mjs pricing-now.html pricing-a.html pricing-b.html --now --at both --out reviews/pricing
```

**Compare live versions before writing the final code.** Ask your coding agent:

> Read https://github.com/Youtouch/BetterArtifacts and make me a review page for the pricing section: what we have now next
> to three ideas.

The page shows real, working markup with a control for each value. Your pick goes back into `theme.json` or whichever file
holds the values: [quickstart for the web](QUICKSTART-WEB.md).

**Check what a change did to every screen.** Two folders of screenshots, before and after: drop them on the page maker under
*Every screen, before and after*. Screens that are the same are left out; each of the others is accepted or rejected with one
key, with a note on what is wrong.

The command line does the same, reads Playwright's results, and copies the accepted screens into place
([many pictures](PICTURES.md)):

```bash
node tools/set.mjs compare screens/before screens/after --out reviews/new-theme
```

## Where the notes go

- **Your coding agent** gets a short text: the pick, each value that changed and its file, and every note with its place.
- **Your tracker** gets issues, and closed ones answer the notes next round: [Jira, Linear, GitHub, GitLab and more](connect/trackers.md).
- **Your code** gets the picked values: [CSS, Sass, Tailwind and theme files](connect/css.md), or [design tokens](connect/design-tokens.md).
- **Your pull requests** get a page with [every screen they change](connect/pull-requests.md), from the visual tests you run already.
- **Figma** comments go to your agent, and your notes go back as comments ([how](connect/figma.md)).
- **Your own tools** read three small JSON documents with [schemas](../schemas/) and an [open specification](../spec/README.md).

## What security will ask

The page is one HTML file that loads nothing and sends nothing by itself. It works offline, and on your own hosting. A page made by
an agent is code written by an agent, so read it before you host it for others. Details: [TRUST.md](TRUST.md).
