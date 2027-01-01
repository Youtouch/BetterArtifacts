# Review inside Unreal, for a studio

For the technical artist or tools programmer who puts the [review window](UNREAL-EFFECTS.md) in for everybody. It takes one
submit, and one more file if you want to set things for the whole team.

> **Not tried with a graphics card yet.** The window has run in a real Unreal 5.8.4 for Linux that drew its pictures in software, and never on
> Windows, on a graphics card or with a real Perforce server, which were only tested against stand-ins ([details](UNREAL-EFFECTS.md)). Before you
> roll it out, press **Check this Unreal** at the bottom of the window in your own version of the engine. It takes about a minute, and
> every line that says **NO** names something that doesn't work there.

## Roll it out

1. Unzip `betterartifacts-unreal-python-X.Y.Z.zip` into the project's `Plugins` folder and submit it. Everyone has it after their next sync. Nothing is compiled, so programmers' and artists' editors take the same files.
2. Press **Review** in the toolbar, then **Check this Unreal**, on one computer.
3. Let the folder `ReviewKit` into source control. If your ignore file or stream view leaves it out, take `ReviewKit/team` back in, or use a shared folder (`team`, below).
4. If you like, add `ReviewKit/settings.json` and submit it.

**For several projects at once,** put it into your engine's `Engine/Plugins` instead, and switch it on in each project under **Edit > Plugins**. It never writes into its own folder, so that can be read-only. So can the project's files, as Perforce leaves them: what a review has to write again is checked out first, and kept beside the old one where that can't be done.

**To upgrade,** replace the folder and submit. Reviews that are under way stay as they are. Someone who hasn't synced yet can still open them, and is told when a colleague has a later version.
**To take it out,** delete the folder. It leaves nothing in your assets. Reviews are in `ReviewKit/` and in each person's `Saved/ReviewKit/`.

### Keep it out of your game altogether

Unreal copies the description of every plugin of a project into the finished game. To leave even that out, name the plugin in your `.uproject` for the editor alone:

```json
"Plugins": [
  { "Name": "BetterArtifacts", "Enabled": true, "TargetAllowList": ["Editor"] }
]
```

A game packaged like that in a real Unreal 5.8.4 had no file of ours, and everything in the editor works as before.

## One settings file for everybody

`ReviewKit/settings.json`, beside your `.uproject`. All of it is optional, and a mistake in it is said on the window's first page.

```json
{
  "tracker": "https://tracker.example.com/browse/{task}",
  "notify": "env:REVIEW_CHAT",
  "folders": {
    "/Game": { "reviewers": ["Kim"] },
    "/Game/FX": {
      "reviewers": ["Sam", "Lee"],
      "checklist": [{ "text": "It reads at 30 meters", "required": true }, "It ends without a pop"],
      "values": ["/Game/FX/DA_FXQuality.Scale"]
    },
    "/Game/Props": { "limits": { "triangles": 20000, "materials": 4 } },
    "/Game/UI": { "screens": ["TV 3840x2160", "Handheld 1280x800"], "limits": { "texture": 2048 } }
  }
}
```

| Setting | What it does |
| --- | --- |
| `folders` | Settings for the assets in a folder. For each one, the closest folder that says something about it counts |
| `reviewers` | Who is suggested when a review from this folder is handed over. The person can still write another name. `["Kim", "Lee", "> Sam"]` asks one after the other: Sam once Kim and Lee have approved it, like a lead first and then the art director |
| `checklist` | What to go through before the decision: Yes, No or Doesn't apply on each. A point is a text, or has `required`, `for` (whose it is), `help` and `group` |
| `approval` | `"must"`: nothing in this folder is submitted without an approval. `"warn"`: it is said, and stops nobody. `false`: not in this one. See [below](#nothing-goes-in-without-an-approval) |
| `results` | The builds or tests that have to pass before an asset in this folder counts as approved, like `["Automation tests"]`. See [below](#what-a-build-or-a-test-says) |
| `limits` | `triangles`, `vertices` and `materials` of a model, `texture` (its longest side) and `memory` (in MB) of a texture, `instructions` and `samplers` of a material, `particles` that an effect has on one frame, `seconds` of a sound, and `density`, the least and the most points of texture on a centimeter of a model, like `[5, 12]`. For a mesh with Nanite these are the numbers of its fallback |
| `values` | Values in other assets that are always there to try with the ones in this folder, like `/Game/Weapons/DA_Trail.Speed` |
| `screens` | The sizes an interface screen is looked at in |
| `tracker` | Adds a field for the task to **Hand it over**. The key then opens your tracker from the review, and stands first in the submit's description |
| `notify` | Where a line goes when a review is handed over or answered: a webhook of Slack, Teams (Workflows), Discord, Mattermost, or anything that takes `{"text": "…"}`. It names the people, the asset and the task, and nothing of the notes. A webhook's address works like a password, so rather write `env:NAME` and set that variable on your computers |
| `events` | Where your own tracker hears of it, so that its automation can move the task: see [below](#move-the-task-in-your-tracker). Also better as `env:NAME` |
| `team` | A folder everybody can reach, for the reviews, instead of `ReviewKit/team` in the project |
| `certificate` | For colleagues who join a live review from a browser: `{ "file": "C:/certs/{computer}.pem", "key": "C:/certs/{computer}.key", "name": "{computer}.studio.example" }`. Their link is then `https://` and that name, and nothing answers without TLS. `{computer}` is the computer's own name, and `$VARIABLES` work. The key can't have a password |
| `off` | `"live"`: nobody can review together over the network, and nothing ever listens. `"web"`: nobody can save a web page, or let a browser join. `"agents"`: no other program can use the editor through the plugin. `"extensions"`: your studio's [own additions](UNREAL-EXTEND.md) are not loaded. `"lists"`: no collections in the Content Browser |

What a setting can't say, a small Python file in your project can: your own kinds of asset, values from a database, checks, who is asked, what an approval needs. See [Make it your studio's](UNREAL-EXTEND.md).

## Move the task in your tracker

With `events` set, each hand over, answer and close is sent there as JSON, from the editor of whoever did it. Nothing of the notes is in it:

```json
{ "event": "answered", "task": "PROP-41", "task_state": "approved", "state": "approved", "answer": "approved", "who": "Kim", "waits_for": [],
  "review": "sm-crate-20261231-a1b2c3", "name": "SM_Crate", "asset": "/Game/Props/SM_Crate", "kind": "model", "round": 2, "from": "Ada", "together": "" }
```

`event` is `handed`, `answered` or `closed`. `state` is the one of this review, and `task_state` counts every review that was handed over for the task: it is
`approved` once all of them are, and otherwise `waiting`, `changes` or `notes`.

In Jira Cloud, for example, make an automation rule with the trigger **Incoming webhook**, let it find the task with `key = {{webhookData.task}}`, and move it when
`{{webhookData.task_state}}` is `approved`. The address to set is the one Jira shows, then a slash and the secret. Flow Production Tracking and others take it through a small script or service of
yours, or a tool like n8n, Make or Zapier. It hasn't been tried with a real Jira yet.

## Who waits for whom

The window's first page has **Waiting for you** on top, then every review that was handed over: *open*, *yours*, *approved* or
*all*, with a search, and for how many days it waits. An approved one whose asset was saved again says so. What was
[handed over together](UNREAL-EFFECTS.md#everything-of-one-piece-of-work-at-once), a whole changelist for example, is one line that says how many are approved.

**Save an overview for producers** writes `ReviewKit/reviews.html`, one page that opens in any browser: what waits, for whom,
since when, with links to your tracker. Waits of three days or more stand out. Approved ones say how long they took and in how many rounds, and the top line says it for all of them. A build machine can make it every morning, without Unreal:

```
python Plugins/BetterArtifacts/Content/Python/review_kit_core/overview.py ReviewKit/team reviews.html "https://tracker.example.com/browse/{task}"
```

## Checks

**Check it** under **Share** asks Unreal's own **Data Validation** about the asset, so the rules your project has already are used
here too, and compares it with your `limits`. When a review is handed over, this happens by itself, and the reviewer sees
*2 problems* over the review before they approve. It never stops anybody.

**Line for the changelist** has one line to paste: `PROP-41 SM_Crate: approved by Sam on 2026-12-30, round 2`. For a rule that a program
can ask, see [below](#nothing-goes-in-without-an-approval). Under it stands who submitted each answer, as Perforce or Git has it: *Kim's answer was submitted to Perforce by kim.lee*. It also says when that is the account that
submitted the review itself, and when somebody changed the file later. The overview has the same, and so does the one a build machine makes.

## Nothing goes in without an approval

Set `"approval": "must"` for a folder, and an asset in it needs a review that says *approved* before it is submitted. The approval is
for the file as it was looked at: saved again after that, it needs another one. Only *approved with changes* stays good, because it says that nobody has to show it again. An approval that comes from the author's own computer
account is none, and with reviewers in steps all of them have to say yes. The same rule answers in three places:

- **In Unreal:** submitting from the editor runs Unreal's **Data Validation**, and there it says *SM_Crate needs an approval before it is submitted: waiting for Kim*. It needs the Data Validation plugin, which is on unless you turned it off. Saving and **Check it** are left alone.
- **On a computer,** before a submit or a push. Without a list it looks at what is open in Perforce or Git:

  ```
  python Plugins/BetterArtifacts/Content/Python/review_kit_core/gate.py C:/Work/MyGame
  ```

- **On a build machine,** with the changed files: `--files=list.txt`, or `-` to read them from another program, like `git diff --name-only main... | python …/gate.py . -`.
  Paths of the Perforce server work too, so this looks at one changelist, submitted or shelved, in a workspace that has its files:

  ```
  p4 files @=12345 | python Plugins/BetterArtifacts/Content/Python/review_kit_core/gate.py . -
  ```

```
NO   Content/FX/NS_Trail.uasset: changed since Kim approved it
ok   Content/Props/SM_Crate.uasset: approved by Kim and Sam
1 of 2 files needs an approval and doesn't have it.
```

It ends with 1 when something needs an approval and has none, with 0 otherwise. Epic's Submit Tool can run it as a validator that starts a program: Python in `ExecutablePath`, the script and the project's folder in `ExecutableArguments`,
`--files=` in `FileListArgument`, and `bOnlyLookAtExitCode` on. We know those names from Epic's reference and have not run it there.

It looks at the reviews in this workspace, so get the latest of `ReviewKit/team` first, or use a shared folder. Whoever has the rights can still submit around it: where that
must not happen, let [the Perforce server ask](#on-the-perforce-server-so-that-nobody-gets-around-it). Actors that a level keeps in files of their own are not asked about, because an approval of the level can't name them.

### On the Perforce server, so that nobody gets around it

`trigger.py` is the same question for a trigger of your server. It needs no workspace: it reads what the submit brings, the rules and the reviews from the server. Copy the folder
`review_kit_core` to where your triggers are, with Python 3.11 or later and `p4`, and add one line with `p4 triggers`:

```
review change-content //depot/main/Game/... "python3 /opt/review_kit_core/trigger.py //depot/main/Game %changelist% %user% -- -p %serverport% -u reviews"
```

- **Nobody brings their own rule or approval along.** The rules and the answers count as they are in the depot before this submit.
- **Nobody answers in somebody else's name.** An answer that was submitted by the account that submits the work now doesn't count, whatever name stands in it. That needs the reviews in the depot: a shared folder can't tell who wrote a file.
- **When it gets no answer, nothing goes in,** and the submit says why. So give it an account of its own (`reviews` above) that can read the project and has a ticket that doesn't run out.
- It is done after one or two short questions when no rule is about the files. Your own rules in `review_extensions` are not asked there, because they are programs from the depot and would run on your server.

A build machine can ask it about a shelved changelist in the same way, with no workspace. It follows Perforce's guide to triggers and has not run on a real server yet, so try it on a test server or for one small folder first.

## What a build or a test says

A build machine or a test can say how it went for the files that it tried, and everybody sees it in the review:

```
python Plugins/BetterArtifacts/Content/Python/review_kit_core/results.py C:/Work/MyGame --name="Automation tests" --state=failed --words="3 of 412 failed" --link=https://build.example.com/812 --files=list.txt
```

`--state` is `running`, `failed` or `passed`. The files are given as for `gate.py`: as a list, with `-` from another program, or none for what is open in Perforce or Git. Any system that can start a program can do it: Horde, Jenkins, TeamCity, GitHub Actions.

- **In the review** stands *NS_Trail: Automation tests failed (3 of 412 failed)*, with **Show the run** for the address. A review that is open shows it within seconds of the file being there.
- **With `"results": ["Automation tests"]` for a folder,** nobody can choose **Approve** while that one failed, and `gate.py` and Unreal's question before a submit want it to have passed: *approved by Kim, but Automation tests has no result for this version*. It works together with `approval`.
- **It is for the file as it was tried.** Saved again after that, it needs a new one, as with an approval.

The results are small files in `_results` beside the team's reviews. With a shared folder (`team`) the build machine writes there and is done. Without one, it has to submit `ReviewKit/team/_results`, because the
others get it with the project. It takes the word of whoever can write there, so let only your build machines write to that folder if that matters to you. It has not been tried with a real build system yet.

## What a security review asks

| Question | Answer |
| --- | --- |
| What is installed? | One Unreal plugin with Python files, one web page, and one small asset: the empty tab that the page is shown in. No compiled code, no other program, no packages. It turns on five plugins of Epic's: Python Editor Script Plugin, Web Browser, Editor Scripting Utilities, Niagara, Sequencer Scripting |
| What ends up in our game? | Nothing that runs. A real Unreal 5.8.4 packaged a whole game with the plugin in the project and everything cooked, without an error, and that game started. Of its 2,759 files two are ours: the plugin's description and a note for packaging, 669 bytes of text. With [this line in the `.uproject`](#keep-it-out-of-your-game-altogether) there is none. The plugins it asks for are asked for in the editor alone, so Unreal's web browser doesn't come into your game through it. Tried for Linux, as no other system can be packaged for there |
| What does it do on a build machine? | Nothing starts by itself where Unreal runs a command and no editor, like `-run=Cook`: no menu, no inbox, no question. The scripts that your build calls itself, like `gate.py`, work as before |
| Does it need Python's remote execution? | No. Leave it off |
| What does it cost the editor? | Its first page takes about 2 % of its time with 500 reviews of the team, and an open review 0.3 % while nothing changes, plus the pictures you ask for, one at a time. One step of an effect takes about 1 ms, and of twenty large ones at once 85 ms; ten seconds of it need up to 80 MB while the review is open. After 56 reviews one after another, the editor had no more objects than after the first, and about 110 MB more in use. Handing over a level of 16,000 things, or listing what changed in it, holds the editor up for about a second, once. That is from a real Unreal 5.8.4 on a machine with 4 cores and no graphics card, where the longest turn on the first page was 23 ms. A drive that takes 3 ms for each answer was only tried in our stand-in for the editor, with the same 2 %. The shared folder is read beside the editor, so a server that is slow or away never holds it up. |
| What does it send out? | Nothing by itself: no account, no telemetry, no update check, no server of ours. Three things go out when you turn them on: the line to the address in `notify`, what happened to the address in `events`, and a live review to the people who were given its code |
| Does it listen on the network? | Only between **Make a code** and leaving that review, on one TCP port from 41780 to 41799. `"off": ["live"]` ends that for everybody |
| Which languages does it speak? | The editor's, where that is French, Spanish, German, Portuguese, Japanese or Simplified Chinese, and English for all others. A machine translated it and the window says so; each person can go back to English. Rare messages, and all that leaves the window, are in English. [More](LANGUAGES.md) |
| How is a live review protected? | Between two editors it is TLS 1.3 from OpenSSL, the one in Unreal's Python, straight between the computers. The certificate is made for that one review, and the code holds its fingerprint. A guest in a browser is on `https://` too once `certificate` names your studio's own certificates. Without them the first page comes unencrypted, and the rest is protected by a scheme of ours that nobody outside has audited. `"off": ["web"]` ends joining from a browser |
| What does it write? | `ReviewKit/` and `Saved/ReviewKit/` in the project. Into assets only after **Apply**, a question that lists the changes, and a check-out |
| What if somebody saves an asset while values are being tried in it? | The review warns when such an asset has unsaved changes, notices the save, lists the values that went into the file, and puts back what was there when the person says yes |
| Can another program drive the editor through it? | Only after the person said yes to that on their own computer, once for each project. Such a program can read values and take pictures of the viewport; it writes only what the person then says yes to. `"off": ["agents"]` ends it for everybody |
| Whose code does it run? | Its own, and the Python files that your studio puts into `Content/Python/review_extensions` of the project or a plugin ([more](UNREAL-EXTEND.md)). Never one from a review or a shared folder. `"off": ["extensions"]` ends it |
| What does it submit? | The review's own new files, when the box in **Hand it over** is ticked. Never an asset |
| What does it read outside the project? | Feedback files in the person's Downloads folder, when they press **Bring in feedback** |
| Who can read the reviews? | Whoever can read the project, or the shared folder |
| Can someone approve under another name? | They can type another name, and it shows: each answer has the account of the computer it came from, and an approval from the author's own account says so. Both are texts in a file that a person can edit, so where it has to hold, look at who submitted the file: **Line for the changelist** and the overview ask your source control and say it. With Perforce that is proof, as good as your accounts are: the server keeps who submitted each file. Git keeps the name the computer was given, so it counts only when the commit is signed, and the window says which of the two it is. It needs `p4` or `git` on the computer. A shared folder can't tell |

More on each part: [Trust](TRUST.md).
