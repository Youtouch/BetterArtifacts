# The showpieces' source

`examples/emberwing`, `sunward`, `tap-to-pay` and `lowlight` are pages like any other, whose picture is a 3D scene. The scene's
code is here; `node demos/build.mjs [name]` (after `npm install`) bundles it into the example's `scene.js`, and
`tools/build.mjs` puts that inside the page, so what people open is one file with no server.

- `lib/stage.js` puts a scene on a page: one WebGL context for all options, drawn from the page's shared clock, coarser when
  the machine is slow, a still where 3D can't run.
- `lib/pipeline.js` is the picture: HDR, smooth edges, bloom, streaks, film curve.
- `<name>/scene.js` draws a frame from nothing but the settings and the time; `main.js` adds sound, words and play;
  `page.mjs`, where there is one, writes the example's `index.html` from the options in one place.
- `tools/lab.mjs` takes pictures and clips of built pages in Chrome, on a clock of its own.
