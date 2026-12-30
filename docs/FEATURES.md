# Everything a review page can do

You need none of this to review: look, pick one, say why, press Send. This is the full list, for when you want more.

- **Compare:** tabs (1–9, or swipe), single, side by side with "vs", wipe (one over the other with a draggable
  line), or grid. Hold Space or the Hold button to flash Today. Shift + Space flashes the option as it was before your changes. Pinch or Ctrl+wheel to zoom into details. Not sure which? Pick by elimination (U): two at a time, keep the better one, until one is left.
- **Go through many pictures:** a shoot, an icon pack or a folder of renders on one sheet, with keep, maybe or no on
  each, up to the number you ask for, and two to four beside each other when they are nearly the same; or the screens a change touched, before and after, to accept or reject one by
  one, with a line around each place that changed (Shift and → goes to the next) and one press for the same change on many. Each has its own
  note and marks, given in its own pixels, and the file names come back ([how](PICTURES.md)).
- **Review a text:** a Markdown or text file to read, with comments, strikes, replacements and additions on the words themselves. The edits go back into the
  file letter for letter, and the next round shows what changed ([how](TEXT.md)).
- **Read a document:** a `.pdf` or a folder of pages, page by page or one version beside another, with only the changed pages if you like, and
  facing pages as in print ([how](PICTURES.md#read-a-document-page-by-page)).
- **In the reviewer's language:** the buttons, hints and questions in French, Spanish, German, Portuguese, Japanese or Chinese
  ([how](LANGUAGES.md)).
- **Compare working web pages:** mockups or prototypes as they are, at computer or phone size, scrolled together. Press things,
  then pin a note: it stays on its spot and names the element ([how](QUICKSTART-WEB.md#whole-pages-instead-of-one-part)).
- **Go through a checklist:** what has to be right before you decide, each Yes, No or Doesn't apply, with a note, and a button that
  shows where to look. The agent gets what failed first, and it comes back in the next round
  ([how](../skills/game-review-page/references/format.md#checklist)).
- **Check it for print:** trim, bleed, safe margin and folds drawn in mm or inches, the piece at its real size on your screen, a
  warning for pictures with too few pixels, and marks that say where they are on the paper ([how](PICTURES.md#for-print)).
- **Tweak:** a control for every token, grouped; a find box (/) that keeps only the values whose name, group or hint match what you type; a dropper to take any color from the picture; mix and match: a small board with a row for each group and a column for each proposal, where one tap takes that group from that proposal into your own version; every value side by side (T): a table with a row for each value and a column for each option, where a tap takes one value; three variations (I): three versions near the one you look at, each moving a few values a small step, made on the page, and "Keep only this one" to clear the others; "Make my version"; ×3 on any number for three versions a round step apart, side by side; "Ask Claude for a variant" when the page is published as a Claude artifact.
- **Accept or reject each change:** a proposal that changes five values doesn't have to be taken or left whole.
  Tweak's "Go through each change", in Ways to explore, goes through them one at a time (Y or N), each shown on the picture while
  you judge it. The accepted ones make a version of your own, your pick, so only they go into the game.
- **Judge blind:** with `"blind": true` names and order stay hidden until the pick, for feel and sound.
- **Move:** drag, scale, hide, reorder any named part of the screen; nudge buttons for touch.
- **Point without naming:** on pages of real markup, every note carries the element under it (selector, words, size, colors, and its
  component or file when the page says so), so the agent finds it in the code.
- **Know where it lives:** each part can say where it is in the game (a prefab, a node, a source file). The page
  shows it under your marks and the selected part, and the agent gets a `WHERE` line, so it opens the right file.
- **Hear back:** the agent's replies show under each mark and on each option, so the conversation stays on the picture.
- **Draw:** pin, pen, circle, arrow, cross, box and text, moved, resized and turned afterwards, in four meanings (dislike, change, like, idea), each with a label and,
  for anything animated, the moment in the loop.
- **Rate and say:** stars, a pick, notes per option and overall, with dictation.
- **Play it:** gameplay options can be played with the keyboard or on-screen buttons, not only watched.
- **Every width of a page:** a live web page, form or menu laid out at phone, tablet and desktop width, or any width between by
  dragging its edge, or all of them beside each other. A note keeps the width it was made at (`widths` in `review.json`).
- **Measure and colors** (View, or `-`): drag from edge to edge for a length, click an element for its size and a second one
  for the distance, read a color, or check the contrast of two. The same number shows on every option on screen, and one
  can be kept as a note for the agent (`"make this 16" [measured 23 px; today 16 px]`).
- **Overlay and onion skin:** overlay puts one option over another, see-through with a slider, or shows only
  the differences (black where both match). Onion skin leaves a fading trail of the last frames on anything
  drawn in a canvas or a clip, to judge arcs, spacing and timing.
- **Change the words:** on pages made of real text (web screens, menus, dialogs), press any words and type what they
  should say. The page shows them in place, so you see whether they fit, and the agent gets the old and the new.
- **Say it once:** a note can also be on other options and at other moments, and stays one note. Or copy marks from one
  option to another (Ctrl C, Ctrl V with the select tool).
- **Try the timing:** cut a stretch, hold a moment, or play a stretch faster or slower while you watch (Y). The agent
  gets the exact seconds to hit, not "a bit snappier".
- **Record your play:** a mark made while or just after playing carries the last seconds of input (which keys,
  when, how long held), so the agent can reproduce what you felt. **Replay your input** plays it again on every
  option at once. **Save clip** saves a short video of those seconds, with the keys you held drawn under the
  picture, as a file to send with your feedback (on anything drawn in a canvas or a clip; the video stays in
  memory until you save it and is never kept in the page's storage).
- **See what changed:** from round 2, changed and new options are marked, old values sit beside the new ones,
  and holding B shows last round in place. Values put back are reported to the agent.
- **Close the loop:** from round 2, your notes from last round come back as a checklist, each closed by the agent
  (done, a question for you, won't do), shown where you made it; you agree or reopen each one. **Retest** walks
  through the fixes one at a time: each brings its option into focus at the moment it was made (or loops its
  stretch), rings the spot, and asks Fixed or Still wrong (Y or N). A settled note folds to one line. The **History** tab is a decision log of every
  round, with how each round's fixes held up when retested, carried inside the page.
- **Compare rounds with matching layouts.** History's "Compare two rounds" puts an earlier round's pick (or its Today) beside
  another round or an option on this page, as pictures side by side, with the values that differ, to see how far
  a feature has come since round 1. In round 5, open **History**, find **Round 2** and press **See it beside this round**.
  Press **Esc** to return to round 5. When a page needs its own layout or player, use **Open round** instead.
  Use **Make the next round** in the page maker or `review.mjs next` to keep the rounds linked.
- **Revisit a whole round.** In round 5, open **History → Open round 2**. Choose **Original** to see the original
  layout and all the options, including any you removed later. Choose a reviewer to see their submitted changes,
  notes and marks. **Save feedback** downloads that submission. **Back to round 5** leaves your draft as you left it.
  You only need the latest page. Everyone you share it with can see the earlier work and feedback.
  Older reviews may have only a decision log. [How to keep every round](FEEDBACK.md#keeping-every-round)
- **Save pictures with the notes drawn in:** Pictures with notes (in Feedback) goes to every moment you marked and saves
  a picture of each, your marks on it and the words under it, in one zip for a ticket, a chat or a colleague.
- **Print or share a summary:** Print or save a PDF (in More, or the browser's own Print) gives one sheet for someone who
  never opens the page: the pick, your decision and what you said overall, then each option you said something about with
  your marks numbered on its picture and the words under it, what colleagues said, and the other options small. Save the
  summary as a page keeps the same as one file that opens anywhere, on a phone too.
- **Send, in words for who gets it:** Send copies a short exact text for an agent. The card that follows also copies the
  same feedback in plain words, for a mail or a ticket. A page made by a person copies the plain words by itself.
- **Review as a team:** each reviewer saves a feedback file with their name. **Open file** puts a colleague's picks,
  stars, notes and marks beside yours (their marks in their initials), with the votes counted. The agent runs
  `node tools/review.mjs merge <folder>` to make one feedback file: votes, the pick with most votes, the spots more
  than one person marked, and values two people set differently. Anyone can **Reply** under a note, theirs or a
  colleague's, agree or disagree with 👍 and 👎, **Assign** it to someone or @mention them, copy a **Link** that opens the page at it, and **Resolve** one that is settled; both travel in their own file (or live), and the page puts each
  note's thread together.
- **Into the tracker:** `node tools/review.mjs issues <feedback file> --format md|csv|jira|github` turns every note and
  mark that asks for something into an issue with its place in the game, for the agent to file once you say yes.
  `--format edl` puts them on a video editor's timeline as markers.
- **Into the app you work in:** `betterartifacts export <feedback file> --to <app>` writes the notes the way that app reads
  them, and [the connections page](https://youtouch.github.io/BetterArtifacts/connect/) does the same in a browser with nothing
  to install. There are about 30, some with an add-on of their own: [the list, with a guide for each](connect/README.md).
- **Try color grades:** a `lut` panel lays the engine's own look-up tables (`.cube`, or Unreal's and Unity's strips) over
  a still, at any strength, side by side or under the wipe, with brightness and color strength against Today.
- **Listen to recordings:** a `sound` panel puts a `.wav`, `.mp3` or `.m4a` in the page as a waveform with its length,
  loudness and peak against Today. Switch options mid-sound and it goes on from the same moment; **Match loudness**
  plays them all as loud as the quietest. Press the waveform to go there, drag along it to loop a stretch, and a pin or
  a box drawn on it is a note on that moment or stretch.
- **Look at a 3D model:** a `model` panel puts a model in the page (an `.obj`, or a `.glb` or `.gltf` with its pictures and animations, read in at build) on a
  turntable in step with every option, with its triangle count against Today. Drag to turn all of them at once. Notes stay on the spot they were made on
  as it turns, and one press turns it back to the angle you drew from.
- **Click through and listen:** flows of screens (title, settings, pause) with their entrance timing and UI sounds, balance tables that recompute as you drag, live particle previews, and captures from the engine.
- **Play:** one timeline for every option: play, pause, scrub, frame step, slow motion down to 1/10, loop,
  sound on/off, with the agent's key moments ("Contact") marked on it. Tap a moment to go there, Shift + , and .
  jump between them, and the section button (or [ and ]) loops just one stretch, with ends you can drag.
- **Notes on a stretch of time:** some things aren't at one moment ("the whole dash feels floaty"). The note button
  on the play bar (or J) writes a note for the looped stretch with no spot on the picture, and marks drawn while a
  section loops cover it too. Each shows as a band on the play bar and lights up while the clock is inside it;
  its time in Feedback loops it again. The agent gets `@0.4-1.15s (Dash to Land +0.10s)`.
- **Phone or computer:** on a phone the tools sit in a bottom bar and the panel is a sheet you pull up; drawing,
  sliders and every action work by touch. The `?` button explains every tool and gesture.
- **Send:** the feedback is saved to the page's database and shown as a digest to copy into any agent. With no
  database (opened from disk, a static host, a pod) Send also saves it as a file; **Open file** puts it back, or
  shows the agent's reply file under your marks. Nothing needs a server. **Copy link** (on a page opened from disk, the local
  server or a site) copies an address that opens the page with your versions, changes and pick.
