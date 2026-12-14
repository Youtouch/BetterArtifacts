#!/bin/sh
# Shoots the seven stills in stills/ from the real level of Kenney's Starter Kit 3D Platformer (CC0 art, MIT code;
# see examples/CREDITS.md): render-shots.py rebuilds scenes/main.tscn in Blender from the kit's own models and
# renders one picture per shot; compose-shots.py adds the name card and the game's coin counter in its own font.
# In your own project the stills come from the engine (a screenshot per shot) or the storyboard.
# Usage: KIT=/path/to/Starter-Kit-3D-Platformer sh make-stills.sh   (needs blender 4, python3 with Pillow;
# on a machine without a screen, xvfb-run)
set -e
cd "$(dirname "$0")"
: "${KIT:?set KIT to a clone of https://github.com/KenneyNL/Starter-Kit-3D-Platformer}"
RUN=""; [ -z "$DISPLAY" ] && command -v xvfb-run >/dev/null && RUN="xvfb-run -a"
TMP=$(mktemp -d)
$RUN blender -b --python render-shots.py -- "$KIT" "$TMP" >/dev/null
python3 compose-shots.py "$KIT" "$TMP" stills
rm -rf "$TMP"
