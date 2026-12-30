# Feedback format

The versioned definition is [spec/feedback.md](../spec/feedback.md) and [spec/reply.md](../spec/reply.md); this page shows it in use.

A review page produces a short digest and a structured document. The feedback file carries that document between
computers. During a [live review](SHARE.md#review-together-live), connected reviewers also see each other's picks,
notes and replies as they work. Save the file to hand the result to someone outside the session.

- **The digest**: a few lines of plain text, made for an agent's context. The developer can copy it from the
  page (Copy button) and paste it into any agent, any provider. This is the cheap path: a full round of
  feedback is usually 10 to 40 lines.
- **The feedback document**: JSON, saved to the page's database at `feedback/<review>-r<round>-<user>`
  when the developer works (status `draft`) and when they press Send (status `sent`). An agent with the
  claude-artifacts tools reads it with `db_list` / `db_get`. The digest is inside it, under `digest`.
- **The feedback file**: the same document as a file, `<review>-r<round>[-<name>].feedback.json`. With no
  database (a page opened from disk, a static host, a pod), Send copies the digest and saves this file in the
  same press; on any page, **Save file** saves it. It ends with the page's session (`state`), so **Open file**
  (or dropping the file on the page) puts the developer's work back, on any computer. No server is involved.

`reviewer` is the name the developer typed under "Your name" (kept in the browser for every review page).
The digest's first line says `(from <name>)` when there is one, so several reviewers' digests can be told apart.

## Digest

```
REVIEW combat-hud r1: Combat HUD rework
Q: How should the combat HUD be organized, and which color scheme fits the game?
PICK c "Corners" | stars today=2 a=3 c=5/5
APPROVED WITH CHANGES: build c "Corners" with the notes below taken in; no new round
OVERALL "Mix C layout with A colors?"
[a] "Focused"
  note: "Clean but the bars are too thin to read"
[c] "Corners"
  values: accent #ff9d47→#00ff88; hud-scale 1→1.2
  layout: minimap moved -40,+300px → bottom-right (0.86,0.8); chat hidden
  1. like pin [vitals] "love this cluster"
  2. dislike cross out top-center (0.5,0.06)
  3. change arrow [hotbar] → [vitals] "closer to health"
[mine-1] "My version 1" (my version, from a)
  values: accent #2ee6c5→#ffb21c
[d] "Warmer" (Claude variant for "warmer, more contrast")
WHERE vitals=Assets/UI/HUD/CombatHUD.prefab#Canvas/Vitals; hotbar=Assets/UI/HUD/AbilityBar.prefab; minimap=Assets/UI/HUD/Minimap.prefab
APPLY c: Assets/UI/HudTheme.asset#accent=#00ff88; #scale=1.2; corner-radius=12
```

The document in `feedback/` holds only what the agent reads, the digest near the top. The page keeps the
developer's session (to pick up where they left off) apart, in `state/` under the same id: never needed by the agent.

How to read it:

- `PICK` is the option they chose. `stars` are 1 to 5. Options with only a rating are left out below.
- `APPROVED`, `APPROVED WITH CHANGES` or `CHANGES REQUIRED`: the developer's decision on the round. On the first
  two, build the pick (with their notes taken in, for the second) and stop: don't make another round. On
  `CHANGES REQUIRED`, make the next round. No line means they didn't say: go by the notes.
- `ELIMINATION c "Corners" won, beating a, b`: they compared two at a time and kept the better one. Each
  option it beat lost to it head to head; "too close to call" means some pairs looked the same to them.
- `LAST ROUND r2: 4 notes; agreed a#1; not yet a#2 "still slow"; retested in this build: a#1, a#2` (round 2 and
  later): how the developer judged the way you closed last round's notes. `not yet` reopens that note: for a fix,
  it is still wrong. `retested in this build` lists the ones they went back to, at the spot, in this round's page
  (Retest), so their verdict is about what you shipped, not about your reply.
- `COMPARED "Round 1: Chunky" with "Round 3 (this page): Quick trail"`: they had those two rounds side by side
  when they sent (History > Compare two rounds). Their notes may be about how far it has come since then.
- `LOOPED 3.5-6.5s`: the stretch of the timeline they were looping when they sent. Their notes are most likely
  about it.
- `voice: 7 s spoken note` under a mark, or `OVERALL VOICE`: the developer talked instead of typing. The sound is
  in the feedback file (`voice.audio`, a `data:` URL). If you can't listen and the typed words don't say enough,
  ask what they said. `SCREEN RECORDING <file>`: a video of their screen with their voice, saved beside the file.
- `image: glow.png 1024×512` under a mark, or `OVERALL IMAGE`: a reference picture they attached ("like this").
  It is in the file (`images[].data`, a `data:` URL): look at it when you can read pictures, and match what it shows
  for the part the mark is on.
- `[measured 23 px between div.f "Email" and div.btn "Pay"; today 16 px]` after a mark: they measured it on the page, and
  the note says what it should be. After the `;` is the same measure on the other options on screen. `[contrast 2.9:1 (#8a8f98
  on #ffffff), too low for 14 px text: needs 4.5:1]` is a color check of theirs, read from the real colors. The numbers
  are in `measure` on the mark.
- `[at 390 px, Phone, 506 px down]` after a mark: the page was laid out 390 px wide when they made it (`widths` in
  `review.json`), and the spot is that far from its top. Fix it for that width, then check the others.
- `[bug, polish] (priority high)` after a mark: the labels and priority the developer gave that note. `PRIORITY
  high: b#1; low: b#2` near the top lists them: do the high ones first. `review.mjs issues` turns them into tracker
  labels (`bug`, `priority-high`).
- `CHECKLIST 6 checks: 1 failed, 4 passed, 1 not answered`: the checks you put in `checklist`. Fix the `FAILED` ones first
  and answer each as `check#<id>` in the reply file: round 2 shows your answer under that check. Don't read `NOT ANSWERED`
  as yes, above all when it says `(required)`: ask. In a merged file one no fails a check, and the line says who said yes;
  `NOBODY ANSWERED` names what nobody looked at.
- `PRINT 210 × 297 mm once cut, 3 mm bleed, 5 mm safe margin`: the piece is printed. A mark then says where it is on the
  paper, `at 12 mm, 40 mm (24 × 10 mm)`, from the top left corner of the cut page: use those numbers in the layout program.
  `in the bleed: cut off` and `2 mm from the trim` say what is wrong with the place. `LOW RESOLUTION` and `NO BLEED` list pictures a
  printer would send back: export them again, larger or with bleed, whatever the notes say.
- `SETUP Chrome 140 on Windows; screen 2560×1440 at 1.5×; 144 Hz display (the page ran at 52 fps); input:
  keyboard, gamepad: Xbox Wireless Controller`: what they reviewed on. Read feel notes in its light: "floaty" on a
  page that ran at 52 fps may be the frame rate, and a note from a gamepad is about the pad's feel.
- `ON Sam:b#1 "name still too small": replied "gold would fight the fire phase"`: the developer answered a note on
  the page, a colleague's (`Sam:b#1`, Sam's b#1) or their own (`b#1`). Read the note and its replies together: an
  answer can narrow it or overrule it. In a merged file the replies sit under the mark they answer (`↳ Lee: "…"`).
- `reacted 👍 (agree)` on an `ON` line, or `👍 Lee, Ana (agree) | 👎 Kim (disagree)` under a merged mark: who on the
  team agrees or disagrees with that note. Weigh a note several people agree with higher; a disagreement is a
  question for the developer.
- `assigned it to Mia` on an `ON` line, or `→ for Mia (assigned by Ana)` under a merged mark: who the team says
  should take that note. Mention it when you report back, and pass it to a tracker as the assignee
  (`review.mjs issues` writes it in its own CSV column and after `→` in Markdown). `@Mia` in a note or reply names
  her too.
- `resolved it` on an `ON` line, `[resolved by Ana: settled, nothing to do]` after a mark, or `✓ resolved by Ana`
  under a merged mark: someone on the team settled that note (done, a duplicate, or no longer needed). Don't act on
  it; `review.mjs issues` leaves it out unless `--all`.
- `pinned it` on an `ON` line, `[pinned by Lee: keep in sight]` after a mark, or `📌 pinned by Lee` under a merged mark:
  the team keeps that note in sight (the brief, a decision). Read it first.
- `box around [minimap]` is a rectangle around those parts; `text written on [ammo] "TOO SMALL"` is words the
  developer wrote on the picture at that spot: the label is the words.
- `GUIDES 2.39:1 mask, action safe 93%, title safe 90%`: the framing they had on. A note near an edge may mean
  "outside the safe area" or "cut by the mask".
- `values: name before→after` are tokens the developer changed on that option. These are exact: apply them.
- `layout:` parts moved (in stage px), scaled, hidden, or reordered, and where the part ended up.
- Marks are numbered in the order drawn:
  - meaning: `dislike` (red), `change` (amber), `like` (green), `idea` (blue)
  - kind: `pin`, `stroke` (pen), `loop around` (a pen loop), `circle`, `cross out`, `arrow`
  - target: `[part, part]` when the mark is on named parts, otherwise a region of a 3×3 grid
    (`top-left` … `center` … `bottom-right`) and the position as fractions of the stage `(x,y)`
  - arrows add `→` and where they point
  - `"label"` is what the developer typed; `@0.62s` is the time in the loop for animated or media options,
    followed by the nearest key moment from the page's `moments`, like `(Contact +0.07s)`
  - `@0.4-1.15s (Dash to Land +0.10s)`: the mark covers that whole stretch of the loop, not one moment (`span` in
    the JSON). `note on the stretch` is a note with no spot on the picture: it is about how that stretch feels or
    plays, like "the whole dash feels floaty". Look at every frame in it, not only the first.
- `on <div.btn "Place order"> 753×42, 14px #ffffff on #3b5bdb, padding 12` under a mark: on pages of real markup, the element they
  pointed at (`element` in the JSON): its selector within the named part, first words, size, text size, text and background color,
  then the component or file when the markup says it. Search the code for the class, test id or words; the numbers are what
  they saw, so you can tell which rule to change and check it afterwards.
- `change words [desktop] "Pay now" → "Pay $24"`: they pressed that text on the page and typed what it should say (`words` in the
  JSON). Write the new words exactly as given, in the source the text comes from. `everywhere it says this`: every place on that
  option with those words. `(in "Press E to open")`: the line the piece is part of. `(take it out)`: remove the text.
- `TEXT docs/dash.md: 5 edits to write in, 2 notes`: a [text review](TEXT.md). Each mark starts with its lines in the version they read:
  `1. L7 "25 stamina" → "20 stamina"` (say this instead), `2. L11 take out "…"`, `3. L13 after "a short trail" add " of light"`,
  `4. L7 change on "in the air once": "…"` (a note). Long passages keep their start and end here; the JSON has every letter (`passage`),
  and `review.mjs apply` writes the edits from it. On a text, `APPROVED` means it is good as it is.
- `[the same note also on b "Slow burn", c "Cold open"; also at 1.2s]`: one note about several places (`also` in the
  JSON). Fix it in all of them; an option with feedback of its own lists it as `here too: a#1`. Answer it once, as `a#1`.
- `timing they tried and want: hold 0.10 s at 0.42 s (Contact); cut 0.60-0.72 s; 0.80-1.20 s at 1.5×; the loop goes
  from 2.10 to 2.08 s`: they changed the timing on the page and watched it (`retime` in the JSON). Times are in the
  option's own loop, as it plays now. Match it with the values that set those moments (startup, hold, travel time,
  curve keys, frame durations); it is exact, so don't round it to a feeling. Answer it as `b#timing`.
- `(my version, from a)`: the developer duplicated option a and changed it. Values are against a.
- `changes from c one by one: accepted fill, trail (2 of 5); rejected bar-height, frame`: the developer went
  through option c's changes to Today one at a time. Their version is Today with only the accepted changes, its
  `values` line is against Today, and it is usually their pick, so `APPLY` carries just those. Leave the rejected
  ones as Today has them; `not decided` ones too (`accepted` and `rejected` in the JSON).
- `mix: Colors from today "Today"; Shape from b "Arcade"`: their version takes each group of values from
  a different proposal. Build that combination.
- `put back to round 1: jump-height` (round 2 and later): the developer set a value you changed back to last
  round's value (`backToLastRound` in the JSON). Your change didn't work for them: keep the old value.
- `(Claude variant for "...")`: an option made by the page's "Ask Claude" box from that request.
- `APPLY`: the picked option's values that differ from Today, with the developer's tweaks, ready to write
  into the game. Each is `path=value` when the token has a `~path` (the engine field it came from), otherwise
  `token=value`. An entry that starts with `#` (Unity) or `.` (Unreal) is in the same asset as the entry
  before it, so each asset path is written once. Images are left out. This is the `apply` block of the document; the engine bridges in
  `engines/` take it as is (see [ENGINES.md](ENGINES.md)).
- `play: last 6.2 s: ArrowRight @0.00 for 2.10s, Space @1.40 for 0.12s` under a mark: on a playable option, the
  input the developer gave in the last seconds before making the mark (10 by default, `"record": 20` in the
  config for more), in seconds of game time from the start of that window, with how long each was held
  (`control:jump` is an on-screen button). Reproduce it in the engine before you fix it: a "jump too short" with
  a 0.08 s tap is about the short-hop, not the jump height. In the JSON: `"play": { "seconds", "speed", "presses": [{ "key", "at", "held" }] }`.
- `clip: jump-feel-r1-a2.webm` under a mark's `play`: the developer also saved a short video of what was on screen in
  those seconds, with the keys held drawn under the picture. It is a file they send beside the feedback (`clip` in
  the JSON is its name); ask for it if it didn't come. Watch it with the input line before you change anything.
- `WHERE part=place; …`: where each part the feedback names (marks and layout) lives in the game or the code,
  when the page knows: `data-src="Assets/UI/HUD/Minimap.prefab"` on the part, or `"where": { "minimap": "..." }`
  in the config. Go straight there instead of searching for the part. In the JSON, per option: `"where": { "minimap": "..." }`.
  The page shows the same place under the mark and under a selected part.
- `[on the settings screen]`, `[seen in blue-blind check]`: where the mark was drawn, on pages with screens
  or readability checks.
- `LAST ROUND r1: 6 notes; agreed a#1, c#3; not yet b#2 "still clips"; unanswered a#4` (round 2 and later):
  the developer's verdict on how you closed each of their notes from last round (the page's checklist). `not yet`
  means your answer didn't settle it: deal with it again. `  c#2 answer: "…"` lines answer the questions you asked.
  In the JSON: `"lastRound": { "b#2": { "ok": false, "text": "still clips" } }`.

A review of many pictures (`review.json` `set`) has a verdict per picture, by file name, in place of a pick:

```
SET 62 pictures: 12 kept, 3 maybe, 40 no, 7 not decided; up to 15 asked for
  KEPT DSC_0412.NEF, DSC_0418.NEF, ...
  MAYBE DSC_0420.NEF, ...
  note on DSC_0418.NEF: "Crop the left side"
[set] "The pictures"
  1. dislike pin top-left, at 312,220 px "this light" [on DSC_0412.NEF]
```

With before and after it says `accepted` and `rejected`, and lists `REJECTED` and `NOT DECIDED` ones. `what changed on home.png: 2 places, …` gives where a
rejected picture differs, in its own pixels (left,top widthxheight): look there first. Do what each verdict
says and nothing to the ones not decided; `node tools/set.mjs accept` puts accepted pictures in place. Merged, it lists `EVERYONE SAYS KEEP`, and `NOT AGREED` with who said what.
[PICTURES.md](PICTURES.md) has the rest.

## Feedback document

```json
{
  "format": "betterartifacts.feedback/1.0",   // the Review Format version (spec/feedback.md)
  "kit": "betterartifacts/review-kit@0.24.0",
  "review": "combat-hud", "round": 1, "title": "...", "question": "...",
  "status": "sent",                       // draft | sent | sent-then-edited
  "updatedAt": "2026-12-13T01:12:08Z", "sentAt": "...",
  "stage": [1920, 1080],
  "pick": "c", "overall": "Mix C layout with A colors?",
  "options": {
    "c": {
      "label": "Corners", "rating": 5, "note": "...",
      "tokens": { "accent": ["#ff9d47", "#00ff88"] },
      "layout": { "minimap": { "moved": [-40, 300], "scale": 1.2, "hidden": true, "order": 2,
                               "now": "bottom-right", "at": [0.86, 0.8], "box": [1580, 820, 230, 230] } },
      "marks": [ { "n": 1, "id": "m7", "kind": "pin", "on": ["vitals"], "region": "bottom-left", "at": [0.16, 0.83],
                   "meaning": "like", "label": "love this cluster", "t": null, // or 0.62, with "moment": "Contact +0.07s"
                   "to": { "part": "hotbar" } } ],
      "where": { "minimap": "Assets/UI/HUD/Minimap.prefab", "vitals": "Assets/UI/HUD/CombatHUD.prefab#Canvas/Vitals" }
    },
    "mine-1": { "label": "My version 1", "from": "a", "values": { "accent": "#ffb21c", "...": "all tokens" } }
  },
  "apply": { "option": "c", "set": [ { "token": "accent", "value": "#00ff88", "src": "Assets/UI/HudTheme.asset#accent" } ] },
  "digest": "REVIEW combat-hud r1: ...",
  "state": { "...": "the page's own state, to restore the session; agents can ignore it" }
}
```

`box` is `[x, y, width, height]` in stage px after the developer's changes. `at` is the center as fractions.
`apply.set[].value` is always text (`"6"`, `"true"`, `"#00ff88"`); convert it to the field's type. `src` is there
only when the token said where it lives.

## Several pages in one sitting

`node tools/session.mjs a/review.json b/review.json c/index.html --out today.html --title "Thursday reviews"` puts
several review pages in one file, the kit once. The pages are in a bar at the top, each with what was said on it. The
reviewer goes through them with Next page (or Alt and the arrow keys) and presses **Send all**: it first says which pages
have nothing on them, then saves one `<title>.session.json` (Review Format 1.3, a feedback document per page they said
something on) and copies the same text to paste. **Print** there makes one document of it, for paper or a PDF: a first sheet with
what was said on each page, then every page's own summary with the marked pictures. After a reload the pages and what was done on them come back. Its digest starts `SESSION "Thursday reviews": 3 pages, 2 reviewed (from Sam)` and has each page's
digest under `=== 1 of 3:`. `node tools/review.mjs split today.session.json` writes each page's feedback file, to
read or to start that page's next round as usual.

## Replying on the page

Write `agent/<review>` (claude-artifacts `db_write`). The page shows it live:

```json
{ "format": "betterartifacts.reply/1.0", "round": 1,
  "message": "One or two sentences: what you took and what round 2 will change.",
  "replies": { "c#3": "Answer to mark 3 on option c", "<mark id>": "also accepted" },
  "notes": { "b": "A note shown at the top of option b's feedback" } }
```

- `message` is a banner at the top.
- `replies` show under each mark, on the picture and in the marks list. Keys are `<option>#<n>` as numbered in
  the digest, or the mark's `id` from the feedback document.
- `notes` show on that option's Feedback tab.
- `round` limits replies and notes to that round, so a round-2 page doesn't show round-1 answers.
- A reply can close a note: `"done: moved it 40 px up"`, `"won't do: it hides the minimap"`, or a question
  (ends with `?`). Or write it as `{ "status": "done" | "question" | "wontdo", "text": "…" }`. Answer a note with
  `<option>#note`, the overall note with `overall`.
- `decision`: one or two sentences on what this round settled. It goes into the decision log.

### Closing the notes, carried into the next round

With `review.json`, `review.mjs next` keeps `feedback.r<n>.json` and writes `reply.r<n>.json` with a slot for every
mark and note. Fill it in. The next round's build puts both into the page: the Feedback tab opens with **Your notes
from round n**, each with how you closed it (done, asks you, won't do), where the developer says **Agreed** or
**Not yet** and answers your questions; the **History** tab is the decision log of every earlier round (pick, stars,
overall note, your decision and message, what changed next). Nothing is fetched: it is all inside the one HTML file.
See `examples/boss-bar-rounds`.

### Keeping every round

In the page maker, open the latest review page, add the feedback files and use **Make the next round**.
The new page contains the previous rounds. You can replace pictures and remove options without losing
the originals. Use **History → Open round** to revisit one. The viewer is read-only.

On the command line, run `node tools/review.mjs next review.json feedback/` **before** changing the assets or
the layout. Keep the numbered JSON files beside `review.json` for later builds. The new `snapshot.r<n>.json`
holds that round's page data, media and individual submissions. Build the next page as usual and share
the latest HTML. Check the build output for any large files that must travel with it.

Pass each person's feedback file to keep their individual view. If you supply only a merged file, the
viewer has only that merged submission. The page maker and `next` exclude unsent drafts. If someone
edited a server submission after sending, ask them to press **Send** again. A feedback file without
a saved session can show public changes and pin locations, but may lack the original drawing strokes.
Screen recordings saved separately still need to travel with the review.

The page maker has a 400 MB limit. If the history grows too large, keep the latest complete review
before starting a fresh one. For reviews made before this feature,
the command line can use older source files and any media still at the original paths. Replaced or missing
files can't be recovered. Older page maker rounds with only a decision log keep that log.

### Several reviewers

Each reviewer types their name on the Feedback tab (kept for every review page in that browser), so their file is
`<review>-r<round>-<name>.feedback.json` and its digest starts `(from <name>)`. Collect the files in one folder.

- **On the page:** Open file with a colleague's file (or drop it on the page) shows it beside yours, read-only:
  who picked what with the votes counted, their stars, their notes on the option you're on, and their marks on
  the picture in their initial (S1, S2…). It stays in that browser until you take it off with ×. Your own file
  (the same name as yours) puts your session back instead; with no name set, a named file counts as a colleague's.
  Your own feedback never includes theirs.
- **Reply to a note:** every note in Feedback, yours or a colleague's, has Reply. The reply goes in your own
  feedback (`team`), so a colleague who opens your file, or is in the same live review, sees it under their note,
  with everyone else's replies from the files on that page, oldest first. No server keeps the thread: it is put
  together from the files each page has.
- **React to a note:** 👍 and 👎 under every note say you agree or disagree in one tap; + adds ❤️, 👀 (looking into
  it) and ❓ (unclear). Each shows how many and, on hover, who.
- **Assign a note, mention someone:** Assign under a note says who should take it (the people on the page, the
  names `review.json` lists in `reviewers`, or one you type); `@Name` in a note or reply mentions them. Nobody is
  notified, since that needs something that sends: once their files are open, the page tells each person how many
  open notes are for them, and **For me** in Filter notes shows only those.
- **Link to one note:** Link under a note copies this page's address with `#rk-note=Sam:b#1` at the end. Opened, the
  page goes to that option, its moment or stretch and its screen, opens Feedback with the thread lit, and rings the
  note on the picture. A colleague's note needs their file open: the page says so, and goes there once it is. The
  link carries only the name and the reference. Not inside a Claude Artifact, where a page has no address of its own.
- **New since you last looked:** a colleague's note, or a reply from someone else, has a New tag until it has been
  on screen in Feedback for a few seconds. A line at the top of the panel goes to them; one above their notes says how
  many and on which options, with **Show only new** and **Mark all read**; New in Filter notes does the same. The page remembers what you have
  seen in this browser.
- **Who has answered:** with `reviewers` in `review.json`, Feedback lists the team: each one's decision (Approved,
  Approved with changes, Changes required) and pick once their file is on the page, Not yet for the others, and
  you. Nobody is reminded from the page.
- **Private notes:** Keep private on one of your marks keeps it to yourself: it stays on this page in this browser,
  marked with a lock, and is left out of what you send, your file, the printed summary and a live review. Your other
  marks are numbered without it.
- **Resolve a note:** Resolve under a note settles it for everyone who opens your file; Reopen undoes it, and the
  newest of the two from anyone counts. Resolved notes fade on the picture, and **Hide resolved** in Filter notes
  takes them out of the list and the picture.
- **Pin a note:** Pin under a note keeps it in sight for the team, as Kitsu's pinned comments do; Unpin undoes it,
  the newest from anyone counts, and **Pinned** in Filter notes shows only pinned notes.
- **Built in:** `"others": ["feedback/<review>-r1-sam.feedback.json", …]` in `review.json` puts their feedback in
  the page at build time, for a reviewer who joins late. See `examples/team-review`.
- **For the agent:** `node tools/review.mjs merge <folder or files> [--out file] [--review review.json]` writes `<review>-r<round>.merged.json`,
  a feedback document like any other (`next` takes it as it is), with `reviewers`, `votes`
  (`{ "<option>": { "picks": [names], "stars": { name: n }, "avg": 4.5 } }`), `pick` (most picks, then most stars;
  none on a tie), every note as `Name: text`, every mark with `by` and numbered again so the reply file has one key
  per mark, `conflicts` (a value two reviewers set differently: not applied) and `sameSpot` (a part marked by more
  than one reviewer). Replies to a mark sit on it as `thread`. With `--review` (or `--expect Sam,Lee`), `notYet` lists
  the team members who sent nothing, and the digest says `NOT YET Mia`: ask the developer whether to wait. Its digest:

```
REVIEW boss-bar-team r1: Boss health bar (team review) (3 reviewers: Sam, Lee, Ana)
VOTES b "Chunky" 2 (Sam, Lee) ★4 | c "Minimal" 1 (Ana) ★3 | a "Wide" 0 ★2.5
PICK b "Chunky" (most votes)
SAME SPOT [boss-name] on b: marked by Sam, Ana
DISAGREE b bar-width: Lee 640, Ana 760
[b] "Chunky"
  1. change circle on boss-name [polish] (priority medium) "name still too small" (Sam)
     ↳ Lee: "Agree, and give it more room above the bar"
```

  A tie, or a `DISAGREE` line, is a question for the developer, not something to settle yourself.

### Issues for a tracker

```
node tools/review.mjs issues boss-bar-team-r1.merged.json                 # a Markdown checklist
node tools/review.mjs issues feedback.json --format csv --out issues.csv  # Linear, a sheet
node tools/review.mjs issues feedback.json --format jira --out jira.csv   # Jira's own CSV import: Summary, Priority, one Labels column each
node tools/review.mjs issues feedback.json --format github                # [{ title, body, labels }]
```

One issue per mark that asks for something (dislike, change, idea; likes too with `--all`), per line of an
option's note, and per last-round note marked "not yet". Each has a title from the note, the option and the part,
a description with the mark, who made it, where the part lives in the game, the moment and the input before it,
labels (`review` and the meaning) and the reference (`b#2`) that the reply file uses, so closing the issue and
answering the note stay one thing. The page never talks to a tracker: the agent files them with its own tools,
after the developer says yes. Sample: `examples/team-review/boss-bar-team-r1.issues.md` and `.csv`.

For files each tracker imports as they are, GitHub issues made from the command line, and closed issues back as the next
round's answers, see [connect/trackers.md](connect/trackers.md).

### Notes as markers on a video timeline

For a cutscene, a trailer or any clip, the notes can go on the editor's own timeline:

```
node tools/review.mjs issues feedback.json --format edl --option b --fps 24 --out notes.edl
```

Each note with a time becomes a marker in the color of its meaning, a note on a stretch as long as the stretch, and the
reviewer's name and the reference in the marker's name. In DaVinci Resolve, right-click the timeline, Timelines >
Import > Timeline Markers from EDL; other editors read marker EDLs through their own tools. `--fps` is the timeline's
frame rate and `--start` its first timecode (01:00:00:00, Resolve's default). Sample: `examples/cutscene-timing/notes.edl`.

### With no database: the reply as a file

Write the same JSON, with `"review": "<review>"`, to a file (`review.mjs next` writes the skeleton as
`reply.r<round>.json`) and give it to the developer. **Open file** on the page (or dropping it on the page) shows
it exactly as above and keeps it in that browser for the next visit. This works for a page opened straight from
disk, from any static host, or inside a pod: nothing listens anywhere.

To preview replies without a database, call `ReviewKit.agentReply({...})` in the page's console.
