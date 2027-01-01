# The review window in a real Unreal

`npm test` runs the window's Python against a stand-in for Unreal. This runs it in the real editor: Epic's own Linux image, on a
machine of GitHub's that is thrown away afterwards. **Actions > Real Unreal > Run workflow**. It prints what *Check this Unreal* says, whether
the window opens and its page answers, and compares every name our code uses with the list Unreal writes of its own Python.

| File | What it does |
| --- | --- |
| `image.py` | Unpacks the image into a folder while it arrives. A pulled image needs room twice, which a free machine doesn't have |
| `leave-out.txt` | What an editor that only runs Python never opens: sources, templates, debug symbols, other systems |
| `project/` | An empty project, which plays with two clients and a server |
| `bench.py` | Makes an asset for each kind of review, for the [test of the contract](../../docs/ENGINE-CONTRACT.md) |
| `start.py` | Runs in the editor: the check, the test of the contract, then the window, and ends it |
| `run.sh` | Starts the editor shut off from the network, and shows only our own words |
| `software.sh`, `software.ini` | Mesa's Vulkan, which draws without a graphics card, and the settings that make it bearable |
| `look.py` | With **look** filled in: how far apart pictures of one moment and of others are, and how long each takes, for whoever changes how they are taken |
| `run.sh` with **look** `cook` | Unreal makes a game's content with the plugin in the project, for a player and a server, and the job lists what of ours came into it |
| `run.sh` with **look** `pack` | Unreal packages a whole game with the plugin in the project, as it is and with the plugin for the editor alone, starts that game, and the job lists what of ours is in it |
| `lost.py` | With **look** `lost`: the editor is killed in the middle of a review, and a second one opens the project and looks what is left |

## What it needs

A repository secret `EPIC_PACKAGES_TOKEN`: a GitHub token (classic) with `read:packages` and nothing else, of an account that is linked to
an Epic account and a member of Epic's organization on GitHub. Without it the workflow says so and ends.

## Epic's terms

The image is for people who accepted the [Unreal Engine EULA](https://www.unrealengine.com/eula/unrealengine), and may not be passed on. So nothing of it leaves
the machine: no cache, no artifact, no image made from it, and Unreal's log isn't printed. What is kept is our own report, and
the names and arguments that our code uses. It never runs for a pull request, and one step alone sees the token.

## What it can't tell

A free machine has no graphics card. With **draw** ticked, which it is, Unreal draws in software with Mesa's Vulkan: pictures and the page in the window are real,
and slow, a few seconds each. It needs Mesa 25 or later, so the editor runs in the machine's own Ubuntu 24.04 then and not in the image's 22.04, where it
crashes at the first picture. Still untested here: a graphics card with Lumen, Nanite and ray tracing, playing a sound (there is no device), Windows and Mac.
