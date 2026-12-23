# Photoshop, Krita, Procreate and other painting apps (.psd)

The picture you reviewed, with everyone's notes over it as layers. Each person is a group, and each note is a layer of its own: the
strokes, pins, arrows and boxes as they drew them, the words beside them, in the color of what it asks for (red problem, amber change,
green keep, blue idea). The layer is named with the note's number and words, so the list of layers is your list of things to do: hide or delete
a layer when it's done.

On [the connections page](https://youtouch.github.io/BetterArtifacts/connect/):

1. Drop the feedback files (add everyone's).
2. Choose **Photoshop, Krita, Procreate and others (.psd)**.
3. Add the review page itself (the `.html` you reviewed), or the picture.
4. **Save**, and open the `.psd` in your app.

Or with Node:

```
npx github:Youtouch/BetterArtifacts export sam.feedback.json lee.feedback.json --to psd --picture review.html
```

- The review page is the best thing to add: it holds the picture of every option and says exactly where each one sits. With only a picture, the
  notes are placed as if it filled the page.
- With neither, the notes come on a clear background, to drag over your own file.
- In a review of [many pictures](../PICTURES.md), each picture with notes is a group. Pictures the page keeps in a folder beside it, or any you add
  by themselves, are matched by name.
- When several options have notes, each is a group. The one that was picked is showing; the others are hidden under it.
- `--words no` (or **Words on the picture: no**) leaves the words off the picture. They stay in the layers' names.
- The connections page writes every language, in your computer's own letters, and reads PNG, JPEG, WebP and whatever else your browser shows. The
  command line draws European letters only (other words are in the layers' names), and reads PNG.
- Notes that aren't about a spot (on the whole option, on the round) are at the top left. When they would cover half the picture, the rest start hidden.
- The words are pixels, not editable text. A name longer than 250 letters is cut, since Photoshop allows 255.
- A page that draws its options itself (a menu, an effect) has no picture inside. Add a screenshot of the option instead.
- In Krita, [the plugin](krita.md) adds the notes to the picture you have open. To put your own versions on a page from Photoshop, see [its guide](photoshop.md).

**Checked:** opened in Krita 5.2.2 and GIMP 2.10 (groups, names in every language, hidden layers, positions; the color tags in Krita), and with psd-tools and
ImageMagick; the pictures all of them make are the same. **Not checked:** in Photoshop, Procreate, Clip Studio Paint and Affinity themselves.
