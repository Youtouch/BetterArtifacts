# Unity, Unreal and Godot, without an agent

The notes people wrote on a review page, as a list inside your editor: click one and the thing it's about is selected. And the other way:
take pictures of your scene, and get a review page to send. No agent, no Node, no upload, nothing in your game's build.

## Install

- **Godot 4.2 or newer.** [Download the add-on](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-godot.zip), unzip it into your
  project's folder (the one with `project.godot`), then tick **BetterArtifacts Review Bridge** in **Project > Project Settings > Plugins**. The
  **Review** tab opens beside the Inspector. Lost it among the other tabs? **Project > Tools > Review Kit > Review Notes**.
- **Unity 2021.3 or newer.** [Download the package](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-unity.tgz), don't unpack it, then
  **Window > Package Manager > + > Install package from tarball**. Open **Tools > Review Kit > Review Notes**.
- **Unreal 5.** [Download the plugin](https://youtouch.github.io/BetterArtifacts/add-ons/betterartifacts-unreal-python.zip), unzip it into your project's
  `Plugins` folder (make it if there is none) and restart the editor. It is under **Tools > Feedback and Pages**. This one needs no compiler.

## Read the notes

Reviewers press **Send** on the page and send you the `.feedback.json` file they get.

1. Choose **Open feedback** and pick it. Another reviewer's file of the same round joins the first. In Unity you can drop files on the
   window. Files you put in your project's `ReviewKit` folder are offered by themselves; in Unreal, **Look in my Downloads folder** finds the rest.
2. The notes are grouped by the version they're on, each in its color: red problem, amber change, green keep, blue idea.
3. Click a note. The scene or prefab it's about opens with the object selected, or the asset is shown in the file browser.
   In Unreal, choose **Show it** under the note. In Godot, press **F** over the scene to go to it.
4. Tick it when it's done, or write an answer.
5. **Write replies** saves a reply file for each reviewer. They drop it on their review page (or press **···** there and
   choose **Open a feedback file**) and see your answer under each note.

**Apply** beside "Sam picked: Loud" lists each value as it is now and as it would be, and writes them after your yes. Undo takes it back.
It's there when the page's values came from your project.

## Send something to review

1. **Take a picture**, change something, take another. The first is Today, the others are what you propose. Godot and Unity take what
   the game's camera sees or what the editor shows (in Unity's Play mode, the Game view); Unreal takes the level viewport.
2. Name them, write a title and what you want to know.
3. **Make the page** writes one web page and opens it. Send that file to anyone.

When the notes on that page come back, Godot and Unity know which object was under each one, and select it. Unreal knows the level.

## Good to know

- Godot's pictures of a 2D scene are taken through its Camera2D, with the project's own font, colors and pixel art settings. Things your scripts
  add when the game runs aren't in them, and parallax layers stand where the editor shows them. Take a screenshot of the running game for
  those, and use **Add pictures**.
- A note on something inside an instanced scene selects the instance, and the line under the note says what is inside it.
- Which notes find their object: the ones on pages made here, and on pages where the parts say where they live (`where` in the page's review.json,
  which an agent fills in). Others stay in the list, with the words and no place.
- Everything is in `ReviewKit` in your project: pages, pictures, replies, and `notes.json` with your ticks and answers. Add that folder to `.gitignore`.
- Unity's edit mode pictures have no UI Toolkit panels. Press Play first for those.
- Unity's package from the git address has no empty review page in it, so it can't make pages. Use the download, or put
  [template.html](https://youtouch.github.io/BetterArtifacts/add-ons/template.html) in the `ReviewKit` folder.
- In Unreal it is a menu and not a window, because a window would need compiled code for each engine version.
- With Node, `npx github:Youtouch/BetterArtifacts doctor --fix` in your project's folder installs the same things.

**Checked:** two whole rounds in Godot 4.7.2 on Linux, clicked through from the download: install, pictures of a 2D level compared with the running
game, the page answered by two people in WebKit, notes, answers, replies opened on the page. In Godot 4.2.2 and 4.7.2, by script, with a window and without: opening files of two people, clicking notes, answers, replies, applying, pictures of 2D and 3D
scenes, the page, and a note drawn on that page in WebKit finding its node again. **Not checked:** in Unity and Unreal
themselves. Unity's code is compiled against stand-ins written from Unity's published C# source, and each button is pressed in a
test; Unreal's runs against a stand-in written from Epic's Python reference. If something fails in yours, please
[tell us](https://github.com/Youtouch/BetterArtifacts/issues) with the editor's version and the red line in its console.
