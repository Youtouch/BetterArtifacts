# Many pictures in one review

Most review pages compare a few versions of one thing. This is the other case: many finished pictures, and one
answer for each. A photographer's client picks 15 out of 300. An art director goes through an icon pack. A developer
changed the theme and needs someone to say whether 40 screens are still right.

It is one page, like the others: open the file, host it anywhere, or publish it. Nothing is uploaded.

**Without the command line:** drop the folder, or a before and an after folder, on the
[page maker](https://youtouch.github.io/BetterArtifacts/make/). The rest of this page is for the commands.

## Choose from a folder

```bash
node tools/set.mjs choose shoot/ --out reviews/lea-and-tom --limit 15 --title "Lea and Tom"
```

The page opens on a sheet of every picture. Press one to see it large; the arrow keys, or a swipe, go to the next.
**Keep** (Y), **Maybe** (J) and **No** (N) decide and go on to the next one not decided. The count (`12 of 15 kept`)
says when there are more than you asked for, but never stops anyone. The tools draw on a picture as on any other page, and
each picture has its own note. Subfolders become headings.

Not sure between a few that are nearly the same? **Compare** (S) puts two to four beside each other, as large as they fit, with the same three
answers under each. Click one to look closer: all of them show the same spot. When a filter shows two to four, like **Maybe**, it
compares those.

The file names come back:

```
SET 62 pictures: 12 kept, 3 maybe, 40 no, 7 not decided; up to 15 asked for
  KEPT DSC_0412.jpg, DSC_0418.jpg, …
  note on DSC_0418.jpg: "Crop the left side"
```

`accept review.json feedback.json --to kept/` copies the pictures they kept into a folder. For a second round with the
ones they said no to left out, run `node tools/review.mjs next` as for any review.

`.psd`, `.kra`, `.aseprite`, `.tif`, `.exr` and camera files are read as they are (a camera file as the picture the camera put in it), and the names that come
back are the ones on your disk. When a `.jpg` of the same name lies beside one, only that is shown. `compare` takes what browsers show: export the rest first.

## Compare two folders

```bash
node tools/set.mjs compare screens/before screens/after --out reviews/new-theme
```

Pictures are paired by name. The ones that are the same, byte for byte, are left out and counted (`--all` keeps them).
Each change is shown before and after, side by side, under the wipe or overlaid (L), and gets **Accept** (Y) or
**Reject** (N); a picture in only one folder says so. **Accept the others** takes everything left once you have looked for what is
wrong. Nothing to compare means no page: the command says so and ends well, so it can run in a script.

A long page opens at its top, as wide as fits, and both sides scroll together.

A dashed line goes around each place that changed, and the bar says how many. Press that, or **Shift** and **→**, to go to the next one; **B**
turns the outlines off. Something put in near the top pushes the rest of a page down: what only moved is not outlined, and the
panel says by how much it moved. A rejected picture's places go back with the feedback, in pixels, so the agent knows where to look.

When the same change is on other pictures (a new header color on twenty screens), a verdict on one offers the others:
"The change on home is also on 19 more: Accept them too". Only a change of the same size counts, where the same color became the same other one
or every pixel is alike. **Shift** with Y or N takes them all at once.

A `.jpg` or `.webp` is outlined too, but is never put with others, since saving it changes its pixels a little everywhere.

### Put the accepted ones in place

```bash
node tools/set.mjs accept reviews/new-theme/review.json new-theme-r1.feedback.json --dry   # say what it would do
node tools/set.mjs accept reviews/new-theme/review.json new-theme-r1.feedback.json
```

Each accepted picture is copied over the old one, and one that was accepted as gone is removed. Rejected and undecided ones are
left as they are and listed, with the note on each. A file that changed after the review was made is not
written over; the command says so and ends with an error, so a script notices.

When the rejected ones are fixed, take the screenshots again and go on with round 2, which asks only about what is still open:

```bash
node tools/set.mjs compare screens/before screens/after --out reviews/new-theme --next new-theme-r1.feedback.json
```

### Playwright's screenshots

`npx playwright test` leaves every screenshot that differs in `test-results`. Name that folder alone:

```bash
node tools/set.mjs compare test-results --out reviews/screens
```

It takes the last retry of each and finds the reference in the project by its content, so `accept` updates only the snapshots
you said yes to, where `--update-snapshots` takes all of them. A screenshot with no reference yet is shown, but
Playwright has to write that one itself. BackstopJS and anything else that keeps two folders works with
`compare <reference> <test>`.

## Read a document page by page

```bash
node tools/set.mjs document brochure.pdf --out reviews/brochure
node tools/set.mjs document "Brochure v1.pdf" "Brochure v2.pdf" --out reviews/brochure
```

(For a Markdown or text file, to mark the words themselves: [TEXT.md](TEXT.md).)

A brochure, a deck, a comic: every page on one sheet, then one at a time, to mark and write on. Each document is a `.pdf`, or a folder
with a picture of each page, in order. Notes come back with the page they are on:

```
[a] "Brochure v2"
  1. dislike pin bottom-right, at 903,1430 px "still last year's price" [on page 4]
```

With several versions, the same page of each is shown side by side, wiped or overlaid, with a line around what is not the same. The sheet
says which pages have no change, **Changed** shows only the others, and a page that only one version has says so. Pages go
together by number: after a page put in the middle, the ones behind it are compared with their new neighbor.

**Facing pages**, in the View menu, lays the sheet out as in print: the cover alone, then 2 and 3.

To read a `.pdf`, the command uses a tool that is already on your computer: `pdftoppm` (Poppler), `mutool` (MuPDF), ImageMagick or
Ghostscript. It never installs one; without any it says what to install, and pages exported as `.png` always work.
`--dpi 200` makes the pages sharper than the usual 150. Fonts and colors look as that tool draws them: judge ink on a printer's proof.

## In a review.json of your own

`set` takes the place of `panels` and `options`:

```json
{ "review": "key-art", "title": "Key art thumbnails", "question": "Which 3 go on to color?",
  "set": { "limit": 3, "items": [
    "thumbs/castle-01.png",
    { "image": "thumbs/castle-02.png", "file": "castle-02.psd", "label": "Low sun", "group": "Wide", "note": "From the second sketch" } ] } }
```

- `"set": { "folder": "thumbs" }` lists a folder; `"set": { "before": "old", "after": "new" }` pairs two.
- `print` beside `set` is the printed size of every page, and an item can have its own (a cover, a card): see
  [For print](#for-print).
- A `checklist` beside `set` is one list for the whole review; `"screen": "castle-02.psd"` on a check points at a picture
  ([format](../skills/game-review-page/references/format.md#checklist)).
- Screenshots of one page at several widths go in as items of their own (`"group": "Phone"`). Live markup can be looked at in
  every width instead: `widths` in [the format reference](../skills/game-review-page/references/format.md).
- `ask` says what to ask: `choose`, `changes`, or `pages`: the same pages in several versions
  (`"images": { "today": "v1/p1.png", "a": "v2/p1.png" }`), where the person picks a version, not each page.
- Every field: [spec/review.md](../spec/review.md), Sets.

Build it with `node tools/review.mjs review.json <out>` as usual.

## For print

```json
"print": { "width": 210, "height": 297, "unit": "mm", "bleed": 3, "safe": 5, "fold": [105] }
```

`width` and `height` are the size once cut; `unit` can be `in`. It works for a set (the pages of a brochure) and for a page that
compares versions of one flyer, where each option's picture is a `media` or a single `image` panel. The pictures hold the
bleed too: export the page with its bleed and without crop marks. One in the shape of the cut page is read as having no
bleed, and the page says so.

- **Print marks** (View, Guides) draws the trim, the bleed, the safe margin and the folds where the numbers put them, and can dim
  what is cut off.
- **Real size** shows the piece as large as it will be. A browser can't tell how large a screen is, so the first time it asks you to
  match a bank card or a ruler; it keeps that in the browser. Do it again on another screen.
- **Resolution**: each picture's pixels against its printed size. Under 300 dpi, or 150 from A2 up (a poster is looked at from
  further away), the page and the feedback say so; `"dpi": 200` sets another limit. On a page of placed pictures, each is
  worked out at the size it is drawn. SVG has no pixels to count.
- **Marks in mm**: `change box around top-left, at 12 mm, 40 mm (24 × 10 mm) "too close to the fold"`, from the top left corner of
  the cut page, with a word when it is in the bleed or inside the safe margin.

What it can't tell: anything about ink. A browser shows RGB on whatever screen is in front of you, so colors, blacks, overprint and
ink limits need a proof from the printer. PDFs have to be exported as pictures first.

## Size

Up to 12 MB of pictures go inside `index.html`, which can then be sent on by itself. Beyond that, or for a picture over
3 MB, they stay in the folder beside it: send the folder, zipped, or host it. For choosing, export photos
at about 1600 px wide: 60 of them fit in the page, and nobody waits for the large files.

## Several people

Each saves a feedback file. **Open file** shows a colleague's verdicts on the sheet, with their initial. `node
tools/review.mjs merge <folder>` lists what everyone keeps, and where they don't agree.

## Answers

`next` writes a line in the reply file for each picture with a note or a rejected change, as `picture#` and its id (`"picture#cart": "done: …"`), beside
the ones for marks. The next round's page shows each answer, and **Go there** opens that picture. Issue trackers and other apps get the same notes: see
[your apps](connect/README.md).
