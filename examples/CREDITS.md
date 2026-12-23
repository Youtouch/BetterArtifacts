# Credits for material by others in the examples

The five effects in [Vault 09](vault-09/README.md) were generated for this example with the Sound plugin. The files contain the room, dial, footsteps, bolt and hinge separately. The mixer processes those recordings locally.

Most examples are drawn by their own pages or by scripts in this repository. The ones below use material from a real
open-source game, used under its own licenses, which allow it here:

| Example | What it uses | From | License |
| --- | --- | --- | --- |
| `dash-clips` | Four clips rendered from the kit's character (with its idle and walk animations), platforms, grass, flag, coins, clouds, dust and sky | [Starter Kit 3D Platformer](https://github.com/KenneyNL/Starter-Kit-3D-Platformer) by Kenney ([kenney.nl](https://kenney.nl)) | Models, sprites and sounds: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Code: MIT (none of it is copied here) |
| `hero-walk` | The kit's character as it ships (`models/character.glb` with its picture and animations) | the same kit | as above |
| `pickup-sound` | The kit's coin sound (`sounds/coin.ogg`), as it is and changed three ways by `make-sounds.sh` | the same kit | as above |
| `cutscene-timing` | Seven stills of the kit's own level (`scenes/main.tscn`, rebuilt from its models), with its coin icon and HUD layout | the same kit | as above |
| `coin-spin` | The kit's coin (`models/coin.glb` with its picture), rendered to 24 pictures by `make-frames.py` | the same kit | as above |
| `cutscene-timing` | The name card and the coin counter are set in Lilita One, the font the kit ships | Lilita One by Juan Montoreano | [SIL Open Font License 1.1](https://openfontlicense.org/) (the font file is not in this repository; only pictures of text set in it) |

The page maker's sample pictures (`color-grade/stills/wide.webp` and `maker/samples/wide-golden.webp`) are the wide shot of `cutscene-timing`.

CC0 asks for no credit; we give it anyway. The scripts that make these files (`make-clips.sh` and
`render-dash.py`, `make-stills.sh` with `render-shots.py` and `compose-shots.py`) are this project's own, under
Apache 2.0. They need a clone of the kit, Blender 4 and ffmpeg or Pillow.

The dash itself, the cutscene's shots and lines, and the values on both pages are made up for the examples: the
kit has no dash and no cutscene. The pictures are rendered from the game's assets, not captured from the game
running in Godot.

## The showpieces

The pictures, models, animation and sounds of `emberwing`, `sunward`, `tap-to-pay` and `lowlight` are made for this project by
the code in `demos/`. The games, the app, the festival, its acts and all names on them are invented. The pictures in
`boss-bar-rounds`, `team-review`, `health-bar`, `damage-numbers`, `unity-hud`, `color-grade`, `post-look`, `scene-transition`,
`hit-shake` and `menu-flow` come from the same scenes; the chest, the stone wall, the camp and the lamp in `prompt-text`, `torch-vfx`,
`unreal-campfire` and `web-checkout` are this project's own, too. They are built with:

| What | Used in | By | License |
| --- | --- | --- | --- |
| [three.js](https://threejs.org) | all four (inside each `scene.js`) | the three.js authors | [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE) |
| Anton | `sunward`, `lowlight`, `menu-flow` | The Anton Project Authors, 2020 | SIL Open Font License 1.1 |
| Figtree | `tap-to-pay`, words on the shared pictures | The Figtree Project Authors, 2022 | SIL Open Font License 1.1 |
| Archivo | `lowlight` | The Archivo Project Authors, 2020 | SIL Open Font License 1.1 |
| Space Grotesk | `lowlight` | The Space Grotesk Project Authors, 2020 | SIL Open Font License 1.1 |
| JetBrains Mono | `lowlight` | The JetBrains Mono Project Authors, 2020 | SIL Open Font License 1.1 |
| Bowlby One | `lowlight`, cut down to a few letters and given another name, as its license asks | Vernon Adams, 2011 | SIL Open Font License 1.1 |
| Cinzel | `boss-bar-rounds`, `team-review` | The Cinzel Project Authors, 2020 | SIL Open Font License 1.1 |
| Kanit | `health-bar`, `damage-numbers` | The Kanit Project Authors, 2020 | SIL Open Font License 1.1 |
| Jost | `menu-flow` | The Jost Project Authors, 2020 | SIL Open Font License 1.1 |
| Cormorant | `menu-flow` | The Cormorant Project Authors, 2015 | SIL Open Font License 1.1 |

The fonts are cut down to the letters used. Their license is in [`demos/OFL.txt`](../demos/OFL.txt), three.js's in
[`demos/THREE-LICENSE.txt`](../demos/THREE-LICENSE.txt).
