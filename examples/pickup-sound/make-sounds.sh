#!/bin/sh
# Makes this example's four sounds from the kit's coin.ogg (Kenney's Starter Kit 3D Platformer, CC0; see ../CREDITS.md).
#   sh make-sounds.sh <a clone of the kit>      needs ffmpeg
set -e
in="$1/sounds/coin.ogg"; cd "$(dirname "$0")/sounds"
run() { ffmpeg -v error -y -i "$in" "$@"; }
run -ac 1 -ar 44100 today.wav
run -ac 1 -ar 44100 -af "asetrate=44100*1.26,aresample=44100,highpass=f=900,treble=g=5,volume=1.1,alimiter=limit=0.89" bright.wav
run -ac 1 -ar 44100 -filter_complex "[0]aresample=44100,volume=0.75[a];[0]asetrate=44100*1.498,aresample=44100,adelay=95:all=1,volume=0.9[b];[a][b]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.89" two-notes.wav
run -ac 1 -ar 44100 -af "asetrate=44100*0.89,aresample=44100,lowpass=f=2600,volume=0.55,apad=pad_dur=0.2,aecho=0.8:0.5:70:0.25" soft.wav
