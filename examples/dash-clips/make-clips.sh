#!/bin/sh
# Stand-ins for recorded gameplay: one 2-second clip per option, drawn with ffmpeg so the example needs no game.
# In a real project these come from the engine's recorder (Unity Recorder, OBS), same length, same press moment.
# The dash starts at 0.5 s and ends at 0.5 + duration; review.json's moments say the same, and a test checks it.
# Usage: sh make-clips.sh   (needs ffmpeg with libx264; writes clips/<option>.mp4 next to this file)
set -e
cd "$(dirname "$0")"
mkdir -p clips
FONT=$(fc-match -f '%{file}' 'DejaVu Sans:bold' 2>/dev/null || true)
# clip <option> <label> <distance px> <duration s> <easing: linear | out | back>
clip() {
  case "$5" in
    linear) E='U' ;;
    out) E='(1-pow(1-U,3))' ;;
    back) E='(1+2.70158*pow(U-1,3)+1.70158*pow(U-1,2))' ;;
  esac
  U="clip((t-0.5)/$4,0,1)"
  X="60+$3*$(echo "$E" | sed "s|U|$U|g")"
  TEXT=""; KEY=""
  # the dash button lights up on the frame it is pressed (0.5 s), so the Press moment has something to point at
  [ -n "$FONT" ] && KEY=",drawtext=fontfile=$FONT:text='DASH':x=442-tw/2:y=234:fontsize=13:fontcolor=white"
  [ -n "$FONT" ] && TEXT=",drawtext=fontfile=$FONT:text='$2':x=12:y=10:fontsize=18:fontcolor=white@0.85,drawtext=fontfile=$FONT:text='frame %{eif\\:n\\:d}':x=w-tw-12:y=10:fontsize=16:fontcolor=white@0.6"
  ffmpeg -hide_banner -loglevel error -y \
    -f lavfi -i "color=c=0x1b2233:s=480x270:r=30:d=2" \
    -f lavfi -i "color=c=0xf2c14e:s=22x34:r=30:d=2" \
    -filter_complex "[0]drawbox=x=0:y=210:w=480:h=60:c=0x3a2f28:t=fill,drawbox=x=60:y=206:w=2:h=8:c=white@0.5:t=fill,drawbox=x=140:y=206:w=2:h=8:c=white@0.3:t=fill,drawbox=x=220:y=206:w=2:h=8:c=white@0.3:t=fill,drawbox=x=300:y=206:w=2:h=8:c=white@0.3:t=fill,drawbox=x=380:y=206:w=2:h=8:c=white@0.3:t=fill,drawbox=x=460:y=206:w=2:h=8:c=white@0.3:t=fill[bg];[bg][1]overlay=x='$X':y='176-2*sin(t*6)*lt(t,0.5)':eval=frame,drawbox=x=416:y=226:w=52:h=30:c=0x4a5163:t=fill,drawbox=x=416:y=226:w=52:h=30:c=0xf2c14e:t=fill:enable='between(t,0.5,0.6)'$KEY$TEXT,format=yuv420p" \
    -c:v libx264 -preset veryslow -crf 30 -movflags +faststart -an "clips/$1.mp4"
}
clip today 'Today, linear, 0.30 s' 200 0.30 linear
clip a 'Snappy, 0.16 s' 180 0.16 out
clip b 'Long glide, 0.42 s' 260 0.42 out
clip c 'Overshoot, 0.22 s' 200 0.22 back
