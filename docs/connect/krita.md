# Krita

A **Review** docker inside Krita. It makes a review page from the picture you're working on, with no upload and nothing else to
install, and brings the notes people send back in as layers.

**Install**

1. [Download the plugin](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-krita.zip). Don't unzip it.
2. In Krita, **Tools > Scripts > Import Python Plugin from File…**, pick the zip, and say yes to enabling it.
3. Restart Krita, then **Settings > Dockers > Review**.

**Send a picture for review**

1. **Add this picture as a version**: the picture as it looks now. The first one is Today, what you have.
2. Change the picture, or show other layers, and add it again. **Add only this layer** takes the current layer or group by itself.
3. Double-click a name to change it, and drag to change the order.
4. Write a title and what you want to know, then **Make the review page…**. It's one web page, and it opens right away. Send the file to anyone.

**Bring the notes in**

Reviewers draw and write on the page, and **Send** gives them a feedback file to send you. Open your picture, choose **Bring notes in…** and pick one or several of those files.
Each person gets a group on top of your layers, and each note is a layer in it, named with its words and tagged with a color (red problem, orange change, green keep, blue idea).
Hide or delete a layer when it's done; delete the group to take them all off.

When you add the picture as the next version, the groups called "Notes from …" stay out of it. Notes the team settled don't come in.

- The notes land where they were drawn, also when your picture is bigger or smaller than the one they saw. If it has been cropped, they are only close.
- One page holds up to 27 versions. A picture with a side over 3000 pixels is made smaller in the page; your own file isn't touched.
- Versions live in the docker until you close Krita. The page keeps them.
- No Krita plugins on your device (Android)? Use [the .psd](psd.md).

**Checked:** in Krita 5.2.2 on Linux, installed with Krita's own importer: every button, RGB and 16-bit CMYK pictures, groups and hidden layers, names in Japanese,
a picture of the docker and of the window. **Not checked:** on Windows and macOS, and in Krita 6.
