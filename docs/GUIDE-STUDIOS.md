# For game studios

A review page is one file that holds the options, the question, everyone's notes and the decision. People note on the
same picture instead of in five chat threads, and three months later you can still see what was chosen and why.

**See one:** [three people reviewed this health bar](https://youtouch.github.io/BetterArtifacts/examples/team-review/), and [round three of the same one](https://youtouch.github.io/BetterArtifacts/examples/boss-bar-rounds/).

## A round, from start to finish

1. **Someone makes the page.** An artist or designer drops captures on the [page maker](https://youtouch.github.io/BetterArtifacts/make/); a programmer lets a
   coding agent build it [from the project](WITH-AN-AGENT.md), with live values.
2. **It goes to the reviewers** as a file, or on your own web server or build share ([ways to share it](SHARE.md)).
3. **Each person** picks, gives stars, draws, and answers or assigns other people's notes. Names are asked for, so every
   note has an owner. *Hide the names until they pick* stops the loudest voice from deciding first.
4. **The files come back.** Drop them all on the page maker, or run `betterartifacts merge <folder>`: votes counted, spots
   that several people marked, and who has not answered yet.
5. **The next round** answers each note: done, not doing it, or a question back. Reviewers check the fixes one by one, and
   the History tab keeps every round's decision.

On a call, **More > Review together** links the browsers directly: everyone sees the same moment, each other's pointers
and marks.

## What producers and IT ask

| Question | Answer |
|---|---|
| Where does our work go? | Nowhere. The page has no server of ours and sends nothing by itself. It runs from a file, your own web server or a pod. *Review together* connects the reviewers' browsers to each other, and can be left out ([details](TRUST.md)) |
| Can we send one outside? | Yes: lock it with a passphrase, in the page maker or with `betterartifacts lock page.html`. A name can be drawn across the pictures. Both have limits: [what they protect](TRUST.md) |
| Our partner reads Japanese | The buttons, hints and questions can be in Japanese, Chinese, French, German, Spanish or Portuguese ([how](LANGUAGES.md)). What comes back reads the same for you. |
| Does it fit our tracker? | Notes become issues in Jira, Linear, Codecks and others, markers in Premiere, Resolve or Unreal's Sequencer, and layers in Photoshop or Blender ([all of them](connect/README.md)) |
| Which engines? | [Unity, Unreal and Godot](ENGINES.md): values are read from your assets and the pick is written back in one undo step. In Unreal, people review [anything inside the editor](UNREAL-REVIEW.md) |
| What does it cost? | Nothing. Apache 2.0, and you may change it |
| What if the project stops? | Your pages keep working: each holds everything it needs. The [feedback format](../spec/README.md) is open and documented |

## Try it on something small

Pick one open question from this week, with two or three captures and three people. If you tell others how it went, the [case study template](CASE-STUDY.md) says what is useful
to share.
