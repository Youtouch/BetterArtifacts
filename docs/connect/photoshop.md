# Photoshop

Two ways to get your versions onto a review page. To bring the notes back as layers, see [the .psd guide](psd.md).

**From the browser, with your saved files**

1. Open [the connections page](https://youtouch.github.io/BetterArtifacts/connect/) and choose **Into a review**.
2. Drop one or several `.psd` files, and choose **Photoshop file (.psd)**.
3. **Compare: files** puts each file on the page as you saved it. **Compare: groups** takes one file and shows its top groups one at a time, over the layers outside them;
   the lowest group is Today. Hidden groups count too.
4. **Make the review page** saves one web page. Send it to anyone.

With Node: `npx github:Youtouch/BetterArtifacts import psd hero.psd --compare groups --out hero`, then `npx github:Youtouch/BetterArtifacts build hero/review.json out`.

- Comparing files uses the finished picture Photoshop puts in the file, so it is exact.
- Comparing groups puts the layers together here. Layer effects, adjustment layers, soft masks and a few blend modes are Photoshop's own: when a file has them, you are told,
  and exporting each version as a `.png` (or the script below) is the way to an exact picture.
- RGB and grayscale `.psd` files, 8 or 16 bits a channel (the page shows 8). For CMYK, 32-bit or `.psb`, it says what to change.

**From inside Photoshop**

1. [Download the script](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-photoshop.zip) and unzip it. Keep its two files together.
2. Open your picture, then **File > Scripts > Browse…** and pick `Review page.jsx`.
3. Choose what to compare: your layer comps, your top groups, the open documents, or this picture alone. **Make the page**, and it opens in your browser.

Photoshop draws every picture itself, from a flattened copy, so effects and adjustments are right. Your document is left as it was. Pictures over 3000 pixels are made smaller in the page.

**Checked:** 558 `.psd` files from [psd-tools](https://github.com/psd-tools/psd-tools)' own tests, most saved by Photoshop: finished pictures and layer names all the same as psd-tools reads them.
Groups against Photoshop's own result wherever a file says it needs nothing special: 79 the same, 8 not (6 of them made by hand, with no finished picture inside). **Not checked:** the script in Photoshop itself.
It is plain ExtendScript, checked for its old JavaScript and run with a stand-in for Photoshop.
