# Your apps

Reviews fit into the apps you already use. Notes go out as markers, layers or tickets; work goes in as a review page. Nothing here
needs a server, an account of ours or a paid service.

Three ways to use them:
- **In a browser:** [the connections page](https://youtouch.github.io/BetterArtifacts/connect/). Drop the feedback file, choose the app, save. Nothing is
  uploaded, and there is nothing to install.
- **On the command line** (Node 18 or newer): `npx github:Youtouch/BetterArtifacts connect` lists them all;
  `npx github:Youtouch/BetterArtifacts export feedback.json --to premiere` writes one.
- **Inside the app**, for the ones with an add-on.

"Tried in the app" means we ran the app itself. The others are checked against the app's own documents and files, and with other
programs that read the format; each guide says how. If one doesn't work for you, please
[tell us](https://github.com/Youtouch/BetterArtifacts/issues) with the app's version.

| You use | You get | Tried in the app |
|---|---|---|
| [GitHub pull requests](pull-requests.md) | A page with every screen a pull request changes, to accept or reject; any review as a comment | Yes |
| [Playwright](playwright.md), [other visual tests](visual-tests.md) | What changed on one page; the accepted pictures into the reference folder | Playwright, Jest, BackstopJS, reg-cli |
| [Figma](figma.md) | Comments an agent can read, frames as a review, notes back as comments | No |
| [Blender](blender.md) | An add-on: pictures, playblasts and models out; notes back as markers and drawings | Yes |
| [Nuke](nuke.md) | A menu: frames and ranges out; notes back in a list with the drawings, and as sticky notes | No |
| [After Effects](after-effects.md) | A panel: frames and work areas out; notes back as markers and guide layers | No |
| [Maya](maya.md) | A window: pictures and playblasts out; notes back in a list with the drawings, and as time slider bookmarks | No |
| [Krita](krita.md) | A docker: versions out, notes back as layers | Yes |
| [Photoshop, Procreate, Clip Studio and others](psd.md) | A `.psd` with the notes as layers | Krita and GIMP |
| [Photoshop](photoshop.md), [Aseprite](aseprite.md) | Files into a review page, in the browser; a script and an extension that do it from inside | No |
| [Kdenlive](kdenlive.md) | Notes as guides, in the color of what they ask for | Yes |
| [Premiere Pro](premiere.md), [Final Cut Pro](final-cut.md), [DaVinci Resolve](resolve.md), [Avid](avid.md) | Notes as markers | No |
| [Pro Tools, Logic, Cubase, Studio One, Ardour, Reaper, Audition, Audacity](sound.md) | Notes as markers or labels | Audacity, Ardour |
| [Audio reviews and Wwise](audio.md) | Compare stems and takes, review against picture, export cue sheets and return to a Wwise object and capture time | Browser tested, Wwise simulated |
| [Unreal Sequencer](sequencer.md) | Notes as marked frames | No |
| [Any editor's markers](markers.md) | Your timeline's markers as the review page's key moments | Audacity |
| [GitHub issues](github.md) | Issues filed with your own `gh`; closed ones answer the notes next round | The list, not the filing |
| [Jira](jira.md), [Linear](linear.md), [GitLab](gitlab.md), [Azure DevOps](azure-devops.md), [Trello](trello.md), [Asana](asana.md), [ClickUp](clickup.md), [Notion](notion.md), [Codecks](codecks.md) | A file each one imports, and the answers back ([how that works](trackers.md)) | No |
| [CSS, Sass, Tailwind, theme files](css.md), [design tokens](design-tokens.md) | Values read from your code, and the pick written back | Yes |
| [Claude Code, Codex, Gemini CLI, Cursor, Copilot and others](agents.md) | One command that sets them up | Claude Code, Codex, Gemini CLI, opencode |
| [Unity, Unreal and Godot, without an agent](engines.md) | Notes in the editor: click one to select what it's about, answer it, apply the pick; a review page from pictures of the scene | Godot |
| [Unity](../QUICKSTART-UNITY.md), [Unreal](../QUICKSTART-UNREAL.md), [Godot](../QUICKSTART-GODOT.md) | Values and pictures from the engine, and the pick back into the assets | Godot |

To add one, see [connect/README.md](../../connect/README.md): it is one small file.
