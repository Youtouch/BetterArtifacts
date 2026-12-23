# For solo game developers

Nobody is there to tell you that the jump feels heavy or the health bar gets lost. You change a number, play, change it
back, and can't remember which one was better. A review page puts **what you have now next to a few ideas**, all
playing at once, so you choose with your eyes, your ears and your hands.

**See it in one minute:** [play this jump](https://youtouch.github.io/BetterArtifacts/examples/jump-feel/). Press Play, jump on one, then watch your own run on all four.

## Way 1: from files you already have

Two captures, three sounds, four icons. Open the **[page maker](https://youtouch.github.io/BetterArtifacts/make/)**, drop them, get one HTML file. Use it to decide
yourself, or send it to a friend, your Discord or a playtester. They draw on it, pick one and send you a small file; drop
that file back on the page maker to read it and make the next round.

A clip is the quickest way to judge how something feels: record the same move with each setting and drop the takes.
They play in step, down to a tenth of the speed, one frame at a time. A long capture can be cut to the second that matters right
there, in the browser. No capture tool? *Record the screen* makes a take.

Small web games work too: drop two or three builds, each a folder or a single `.html` file, and people play each one on the page.
What its scripts load by themselves (levels, pictures, sounds) goes in with it, up to 90 MB a build.

## Way 2: with a coding agent, live and with your real values

If you use Claude Code, Codex, Cursor or another agent, ask it:

> Read https://github.com/Youtouch/BetterArtifacts and make me a review page for the player's jump: what we have now next
> to three ideas.

The page then holds sliders for every value, and your pick goes back into the project once you say yes. Start with the
quickstart for [Unity](QUICKSTART-UNITY.md), [Unreal](QUICKSTART-UNREAL.md), [Godot](QUICKSTART-GODOT.md) or
[anything else](QUICKSTART-WEB.md).

## What people use it for

- **How it feels:** [jump](https://youtouch.github.io/BetterArtifacts/examples/jump-feel/), [camera](https://youtouch.github.io/BetterArtifacts/examples/camera-follow/), [screen shake](https://youtouch.github.io/BetterArtifacts/examples/hit-shake/)
- **What sits on screen:** [the whole interface](https://youtouch.github.io/BetterArtifacts/examples/unity-hud/), [health bars](https://youtouch.github.io/BetterArtifacts/examples/health-bar/), [text over busy pictures](https://youtouch.github.io/BetterArtifacts/examples/prompt-text/)
- **Effects and sound:** [a sword hit](https://youtouch.github.io/BetterArtifacts/examples/impact-fx/), [a torch](https://youtouch.github.io/BetterArtifacts/examples/torch-vfx/), [a coin sound](https://youtouch.github.io/BetterArtifacts/examples/pickup-sound/)
- **Numbers:** [weapon balance](https://youtouch.github.io/BetterArtifacts/examples/weapon-balance/), [level layout](https://youtouch.github.io/BetterArtifacts/examples/level-layout/)

## Three habits that help

1. **Always include what you have now.** Sometimes it wins, and then you can stop worrying about it.
2. **Three ideas that differ, not three sizes of the same one.** You can fine-tune on the page.
3. **Hide the names until you pick.** It is hard to be fair to the old one when you know which it is.
