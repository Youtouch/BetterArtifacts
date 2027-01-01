# <img src="docs/pictures/betterartifacts.svg" width="312" alt="BetterArtifacts">

**Show people the options. Get a clear answer.**

[![One creature, two looks. The line slides between fire and frost, two notes land on the picture, and Frost is picked](docs/pictures/hero.webp)](https://youtouch.github.io/BetterArtifacts/)

Put a single draft or several versions on a review page. People can mark a spot on a picture, a frame in a clip or a line
in a document. They can also compare sounds, turn a 3D model, try a working web page or play a game before they pick.
The page maker runs in your browser and gives you one HTML file to share. It's free and open source. You don't need an account or anything installed.

**[Try the interactive demo](https://youtouch.github.io/BetterArtifacts/) · [Make a page from your own files](https://youtouch.github.io/BetterArtifacts/make/) · [Open a sample in the maker](https://youtouch.github.io/BetterArtifacts/make/#sample)**

| [![Four summons rise at once: fire, ice and shadow](examples/emberwing/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/emberwing/) | [![A race with four ways a boost can feel](examples/sunward/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/sunward/) |
|---|---|
| **Stop it.** Four summons in real 3D. Freeze the moment, draw on it, turn up the sparks. | **Play it.** One boost, four ways it can feel. Fly each and keep one. |
| [![Four endings for one payment on a phone](examples/tap-to-pay/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/tap-to-pay/) | [![Four moving posters for one festival](examples/lowlight/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/lowlight/) |
| **Compare it.** The second after you pay, four ways, each with the time it takes. | **Pick it.** Four moving posters for one festival. Swap the inks, circle what you love. |

## Who it is for

| Who | Start with |
|---|---|
| **Artists and designers** with versions to show a client or friends | [Guide for artists](docs/GUIDE-ARTISTS.md) |
| **Solo game developers** who have to decide alone | [Guide for solo developers](docs/GUIDE-SOLO-DEVS.md) |
| **Game studios** that want one place for notes and decisions | [Guide for studios](docs/GUIDE-STUDIOS.md) |
| **App and web teams** choosing screens or checking a redesign | [Guide for software teams](docs/GUIDE-SOFTWARE-TEAMS.md) |

## How it works

1. **Make a page.** Drop your files on the [page maker](https://youtouch.github.io/BetterArtifacts/make/), ask a question
   and choose the [language for the buttons and hints](docs/LANGUAGES.md). Your files stay in the browser.
2. **Share it.** Send the HTML file to someone on a computer. For phones and tablets, [share a link](docs/SHARE.md).
3. **Collect feedback.** Reviewers can work offline. They press **Send feedback** and send you the `.feedback.json` file.
   You can also [review together live](docs/SHARE.md#review-together-live) to point things out, reply and vote.
4. **Start the next round.** Drop the feedback files back into the maker to see everyone's picks, answer notes and show
   what changed. Keep the original HTML file handy if you switch browsers.

Try [choosing photos from a set](https://youtouch.github.io/BetterArtifacts/make/#many-sample),
[comparing documents](https://youtouch.github.io/BetterArtifacts/make/#doc-sample) or
[reviewing screen changes](https://youtouch.github.io/BetterArtifacts/make/#screens-sample).
[See all review tools](docs/FEATURES.md).

**Working with audio?** [Try Vault 09](https://youtouch.github.io/BetterArtifacts/examples/vault-09/) with headphones.
Can you hear the guard over the lock? Switch between mixes with **2** and **3**. [Open Audio Desk](https://youtouch.github.io/BetterArtifacts/audio/)
to compare your own mixes and leave timed notes. [Mixer and Wwise guide](docs/connect/audio.md).

## Inside Unreal

Click anything in the editor and press **Review**: a model, an animation, a material, an effect, a sound, a screen, a Blueprint, the open level
or the running game. Look at it from several cameras and frame by frame, try its values, put an earlier version beside it, and hand it to a colleague for an
approval, or look at it together from two desks. It is one folder in your project, with nothing to compile and no server.

**[Try it in your browser](https://youtouch.github.io/BetterArtifacts/unreal/)** · [The guide](docs/UNREAL-REVIEW.md) · [For a studio](docs/UNREAL-STUDIO.md)

It has run in Unreal 5.8 and 5.9 on Linux without a graphics card. Windows, a graphics card and a real Perforce server haven't been tried yet.

## From the command line

With Node.js 18 or newer, run this from the repository root to compare two of the included pictures.

```sh
node tools/show.mjs tools/front/fire.webp tools/front/frost.webp --out reviews/bird
```

Open `reviews/bird/index.html` in a browser. For your own review, pass 2 to 9 pictures, clips, sounds or models.
The [build output](docs/PIPELINES.md) tells you when to send the whole folder because media files sit beside the HTML.

## With a coding agent

Try this prompt with Claude Code, Codex, Cursor or another agent that can run Node.js.

> Read https://github.com/Youtouch/BetterArtifacts and make me a review page comparing what we have now with three ideas. Ask me what to review. Show me the changes before applying my pick.

An agent can build a page from your project's values and apply the changes you approve. See the guides for
[Unity](docs/QUICKSTART-UNITY.md), [Unreal](docs/QUICKSTART-UNREAL.md), [Godot](docs/QUICKSTART-GODOT.md), and
[web projects or anything with values in JSON](docs/QUICKSTART-WEB.md).

For the commands, see [AGENTS.md](AGENTS.md). The [agent guide](docs/WITH-AN-AGENT.md) covers skills, the MCP server and costs.

## Your work stays yours

You can open a standalone review offline. Live review shares changes with connected reviewers, and embedded web pages may
load external resources. [See what each tool can access](docs/TRUST.md).

**Check the history before sharing.** Anyone who opens the page can see the earlier rounds it contains, including discarded
options, names, attachments and submitted feedback. For a new audience, start a fresh review with just the files you want to share.

## More

- [Examples, one by one](docs/EXAMPLES.md), or [all of them as a zip](https://github.com/Youtouch/BetterArtifacts/archive/refs/heads/gh-pages.zip)
- [Many pictures in one review](docs/PICTURES.md): a shoot, an icon pack, every screen before and after
- [Export feedback in your browser](https://youtouch.github.io/BetterArtifacts/connect/) or [check which apps support imports, exports and add-ons](docs/connect/README.md)
- [Open feedback format](spec/README.md) for tools that read or write reviews
- [Feedback, colleagues and trackers](docs/FEEDBACK.md), [ways to show a page](docs/PIPELINES.md)
- [Releases](https://github.com/Youtouch/BetterArtifacts/releases) and [what changed](CHANGELOG.md)

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (commits are signed off, DCO). How
decisions are made: [GOVERNANCE.md](GOVERNANCE.md). What's next: [ROADMAP.md](ROADMAP.md). Format changes:
[spec/PROPOSALS.md](spec/PROPOSALS.md). Conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Used it on a team? The
[case study template](docs/CASE-STUDY.md) says what to share. What a page, the local server and
the bridges can reach: [docs/TRUST.md](docs/TRUST.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## Official version

The official BetterArtifacts lives at https://github.com/Youtouch/BetterArtifacts. Releases there come with checksums
and a build provenance attestation ([docs/RELEASING.md](docs/RELEASING.md)). Forks are welcome under the license. A
modified version needs its own name, though "based on BetterArtifacts" is fine: see [TRADEMARKS.md](TRADEMARKS.md).

## License

Apache 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). The specification text in `spec/` is CC BY 4.0, see [spec/LICENSE.md](spec/LICENSE.md).
