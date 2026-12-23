# <img src="docs/pictures/betterartifacts.svg" width="312" alt="BetterArtifacts">

**Show people the options. Get a clear answer.**

[![One creature, two looks. The line slides between fire and frost, two notes land on the picture, and Frost is picked](docs/pictures/hero.webp)](https://youtouch.github.io/BetterArtifacts/)

A review page is one HTML file that shows your options next to each other: pictures, screens, clips, sounds, 3D models, working web
pages, or something you can play. People compare them, draw on them, pick one, and send exact notes back. No account, no server,
nothing to install, free and open source.

### [Try it right now](https://youtouch.github.io/BetterArtifacts/) · [Make a page from your own files](https://youtouch.github.io/BetterArtifacts/make/)

| [![Four summons rise at once: fire, ice and shadow](examples/emberwing/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/emberwing/) | [![A race with four ways a boost can feel](examples/sunward/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/sunward/) |
|---|---|
| **Stop it.** Four summons in real 3D. Freeze the moment, draw on it, turn up the sparks. | **Play it.** One boost, four ways it can feel. Fly each and keep one. |
| [![Four endings for one payment on a phone](examples/tap-to-pay/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/tap-to-pay/) | [![Four moving posters for one festival](examples/lowlight/share.jpg)](https://youtouch.github.io/BetterArtifacts/examples/lowlight/) |
| **Compare it.** The second after you pay, four ways, each with the time it takes. | **Pick it.** Four moving posters for one festival. Swap the inks, circle what you love. |

## Who it is for

| | Start with |
|---|---|
| **Artists and designers** with versions to show a client or friends | [Guide for artists](docs/GUIDE-ARTISTS.md) |
| **Solo game developers** who have to decide alone | [Guide for solo developers](docs/GUIDE-SOLO-DEVS.md) |
| **Game studios** that want one place for notes and decisions | [Guide for studios](docs/GUIDE-STUDIOS.md) |
| **App and web teams** choosing screens or checking a redesign | [Guide for software teams](docs/GUIDE-SOFTWARE-TEAMS.md) |

## How it works

**Working with audio?** [Play Vault 09](https://youtouch.github.io/BetterArtifacts/examples/vault-09/) with headphones. Can you hear the guard over the lock? Switch mixes with **2** and **3**, or drag the bolt strike. [Open Audio Desk](https://youtouch.github.io/BetterArtifacts/audio/) to mix your recordings, compare takes and collect timecoded notes. [Mixer and Wwise guide](docs/connect/audio.md).

1. **Put the options on a page.** Drop files on the [page maker](https://youtouch.github.io/BetterArtifacts/make/), which runs in
   your browser and uploads nothing. Or let a coding agent build the page from your project.
2. **Send it.** It is one file, for email, chat or your own web server ([on phones, send a link](docs/SHARE.md)), and its
   buttons can be [in the reader's language](docs/LANGUAGES.md).
3. **Review together.** [Invite teammates live](docs/SHARE.md#review-together-live) to point at a detail, reply on the
   picture and vote. Or open the standalone file offline and send feedback later. The page counts everyone's picks.
4. **Go again.** The next round answers each note, and shows what changed.

On the page people can lay one option over another, stop on a frame, slow a clip to a tenth, hear sounds equally loud, turn a
model, change values, and play. [Everything it can do](docs/FEATURES.md).

## With a coding agent

Tell Claude Code, Codex, Cursor or any agent that can run Node:

> Read https://github.com/Youtouch/BetterArtifacts and make me a review page: what we have now next to three ideas.

It builds the page with live values from your project, you pick, and the pick goes back into your files once you say yes. It
works with [Unity](docs/QUICKSTART-UNITY.md), [Unreal](docs/QUICKSTART-UNREAL.md), [Godot](docs/QUICKSTART-GODOT.md), and
[web projects or anything with values in JSON](docs/QUICKSTART-WEB.md).

**If you are the agent:** [AGENTS.md](AGENTS.md) has the one command for each job, and that is mostly all you need. More, with skills, an MCP
server and what jobs cost: [docs/WITH-AN-AGENT.md](docs/WITH-AN-AGENT.md).

## Your work stays yours

A page loads nothing and sends nothing by itself. It works offline, from a file, on your own hosting or as a Claude artifact, and keeps
working if this project disappears. What a page can and can't reach: [docs/TRUST.md](docs/TRUST.md). The feedback is an
[open format](spec/README.md), so other tools can read and write it.

## More

- [Examples, one by one](docs/EXAMPLES.md), or [all of them as a zip](https://github.com/Youtouch/BetterArtifacts/archive/refs/heads/gh-pages.zip)
- [Many pictures in one review](docs/PICTURES.md): a shoot, an icon pack, every screen before and after
- [Your apps](docs/connect/README.md): notes into Premiere, Figma, Blender, Photoshop, Jira, pull requests and about 30 more, and back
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
