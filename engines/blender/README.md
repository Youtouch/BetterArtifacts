# BetterArtifacts Review for Blender

A tab in the 3D view's sidebar (press N, then **Review**) that makes a review page from your scene, and puts the notes that come
back on your timeline, on your camera view and on your model.

- **Send:** pictures, playblasts or models, several versions side by side, as one HTML file you send any way you like. Reviewers
  open it in their browser. No account, no server, no upload.
- **Bring back:** open the feedback files they return. Each note is a marker on the timeline and a drawing on the camera view at its
  frame, or a spot on the model's surface. Tick what you did, and save the replies.

Blender 4.0 or newer. Nothing in it uses the network.

Install: **Edit > Preferences > Add-ons**, the arrow at the top right, **Install from Disk**, and pick the zip (in 4.0 and 4.1:
**Install** at the top right, then tick the add-on).

The guide: https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/blender.md

## Working on it

`node tools/blender-addon.mjs` in the repository builds the zip in `dist/`. The add-on's folder alone doesn't run: the page maker
(`connect/apps/review_page.py`), the notes reader (`connect/apps/review_notes.py`) and the empty page are put in when it is built.

```
node tools/blender-addon.mjs /tmp/addon --no-zip
blender -b --factory-startup --python-exit-code 1 -P engines/blender/tests/run.py -- /tmp/addon/blender
```

runs the add-on in a real Blender and reads back what it did.

## License

Apache License 2.0. Copyright the BetterArtifacts authors. See `LICENSE.txt` and `NOTICE.txt`.
