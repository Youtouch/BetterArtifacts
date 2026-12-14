#!/bin/sh
# Records the four takes in clips/: one 2-second clip per option, the press at 0.5 s, from a real game's own
# models, animations, sky and camera: Kenney's Starter Kit 3D Platformer (CC0 art, MIT code; see
# examples/CREDITS.md). render-dash.py poses and renders each frame in Blender; ffmpeg adds the caption, the frame
# number and a DASH key that lights on the press, and encodes a small mp4.
# In your own project the clips come from the engine's recorder (Godot's Movie Maker, Unity Recorder, OBS): same
# length, same press moment.
# The dash ends at 0.5 + duration; review.json's moments say the same, and a test checks it.
# Usage: KIT=/path/to/Starter-Kit-3D-Platformer sh make-clips.sh   (needs blender 4, ffmpeg with libx264;
# on a machine without a screen, xvfb-run)
set -e
cd "$(dirname "$0")"
: "${KIT:?set KIT to a clone of https://github.com/KenneyNL/Starter-Kit-3D-Platformer}"
mkdir -p clips
FONT=$(fc-match -f '%{file}' 'DejaVu Sans:bold')
RUN=""; [ -z "$DISPLAY" ] && command -v xvfb-run >/dev/null && RUN="xvfb-run -a"
TMP=$(mktemp -d)
# clip <option> <caption> <distance m> <duration s> <easing: linear | out | back>
clip() {
  $RUN blender -b --python render-dash.py -- "$KIT" "$TMP/$1" "$3" "$4" "$5" >/dev/null
  ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$TMP/$1/f_%04d.png" -vf "\
drawbox=x=574:y=314:w=56:h=32:c=0x1b2233@0.75:t=fill,\
drawbox=x=574:y=314:w=56:h=32:c=0xf2c14e:t=fill:enable='between(t,0.5,0.6)',\
drawtext=fontfile=$FONT:text='DASH':x=602-tw/2:y=323:fontsize=13:fontcolor=white,\
drawbox=x=0:y=0:w=iw:h=34:c=0x1b2233@0.55:t=fill,\
drawtext=fontfile=$FONT:text='$2':x=12:y=9:fontsize=17:fontcolor=white,\
drawtext=fontfile=$FONT:text='frame %{eif\\:n\\:d}':x=w-tw-12:y=10:fontsize=15:fontcolor=white@0.75,format=yuv420p" \
    -c:v libx264 -preset veryslow -crf 30 -movflags +faststart -an "clips/$1.mp4"
}
clip today 'Today, linear, 0.30 s' 3.0 0.30 linear
clip a 'Snappy, 0.16 s' 2.7 0.16 out
clip b 'Long glide, 0.42 s' 3.9 0.42 out
clip c 'Overshoot, 0.22 s' 3.0 0.22 back
rm -rf "$TMP"
