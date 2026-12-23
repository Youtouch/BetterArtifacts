# Aseprite

Your animations on one review page, each with its own timing: the frames play side by side on one clock, a strip under each one steps through
them, and people draw notes on the frame they mean. Compare the tags of one sprite, or several versions of a file.

**From the browser, with your saved files**

1. Open [the connections page](https://youtouch.github.io/BetterArtifacts/connect/) and choose **Into a review**.
2. Drop your `.aseprite` files. One file: each tag becomes an option. Several files: each file does, the first as Today.
3. Choose **Aseprite**, and write a tag's name to compare only that animation in every file.
4. **Make the review page** saves one web page. Send it to anyone.

With Node: `npx github:Youtouch/BetterArtifacts import aseprite walk-v1.aseprite walk-v2.aseprite --tag walk --out walk`, then `npx github:Youtouch/BetterArtifacts build walk/review.json out`.

**From inside Aseprite (1.3)**

1. [Download the extension](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-aseprite.aseprite-extension) and double-click it
   (or **Edit > Preferences > Extensions > Add Extension**).
2. **File > Export > Review Page…**, choose what to compare, and **Make the page**. It opens in your browser.
3. Aseprite asks before a script writes a file. Allow it: the script writes the page you named, and a picture in the temporary folder that it removes.

- Layers, groups, opacity, blend modes, linked cels, tilemaps, z-index, and indexed, grayscale and RGBA sprites are all followed. Hidden and reference layers stay hidden.
- Tags that play backwards or back and forth do so on the page. How often a tag repeats is ignored: the page loops.
- The page plays whole steps of at most 1/60 second. Frame times that don't fit are rounded, and it says so.
- Sprites of different sizes stand on the same ground line.
- Notes don't go back into the sprite: a review's note is at a time, and its frame is on the page and in the feedback.

**Checked:** 64 files Aseprite saved, from its own tests and from [asefile](https://github.com/alpine-alpaca/asefile)'s, and 39 pictures Aseprite exported from them:
36 come out the same (blend modes within 4 of 255); Hue and Saturation layers differ on a few pixels. The page's animation was looked at in a browser. **Not checked:** the extension in Aseprite itself.
It was run with a real Lua and a stand-in for the app, written from Aseprite's own scripting guide.
