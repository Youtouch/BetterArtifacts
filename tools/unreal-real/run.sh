#!/usr/bin/env bash
# Runs start.py in the editor of an unpacked image (image.py), shut off from the network. run.sh <folder of the image> <folder with the plugin> <out>
# Unreal's own log stays in the folder that is thrown away: it is Epic's text, and this runs where everybody can read along.
# RK_DRAW=1: drawn in software, by Mesa's Vulkan for a machine without a graphics card (software.sh), in this machine's own system, as
# the image's Mesa is too old for Unreal. RK_LOOK=effect,model: look.py in place of the check.
set -euo pipefail
image=$(realpath "$1") plugin=$(realpath "$2") here=$(realpath "$(dirname "$0")")
mkdir -p "$3"; out=$(realpath "$3"); work=$(mktemp -d)
cp -r "$here/project/." "$work"; mkdir -p "$work/Plugins"; cp -r "$plugin" "$work/Plugins/BetterArtifacts"; cp "$here/start.py" "$here/bench.py" "$here/look.py" "$here/heard.py" "$here/person.py" "$here/tune.py" "$here/cost.py" "$here/notifies.py" "$here/room.py" "$here/pair.py" "$here/peer.py" "$here/batch.py" "$here/store.py" "$here/day.py" "$here/concert.py" "$here/tabs.py" "$here/made.py" "$here/lost.py" "$work/"; cp -r "$here/../../engines/unreal/examples" "$work/"
mkdir -p "$work/out"
case "${RK_LOOK:-}" in made|cook|pack|crowd) export RK_DRAW=0;; esac  # nothing to draw, and an older Unreal may not draw in software
case "${RK_LOOK:-}" in *batch*) mkdir -p "$work/ReviewKit"; (cd "$here/../.." && node tools/review.mjs tools/unreal-real/page.json "$work/ReviewKit/trail");; esac  # a page as an agent makes one
if [ "${RK_DRAW:-0}" = 1 ]; then
  cat "$here/software.ini" >> "$work/Config/DefaultEngine.ini"
  draw=(-vulkan -sm5 -RenderOffscreen -AllowCPUDevices -ResX=1280 -ResY=720 -nothreadtimeout)
else draw=(-nullrhi); fi
if [[ "${RK_LOOK:-}" = *concert* ]]; then  # Unreal's Multi-User Editing: its server, and two editors that join the same session by themselves
  sudo python3 "$here/needs.py" "$image" MultiUserClient
  sed -i 's/"Name": "BetterArtifacts", "Enabled": true }/&, { "Name": "MultiUserClient", "Enabled": true }/' "$work/Check.uproject"; grep -q MultiUserClient "$work/Check.uproject"
fi
case "${RK_LOOK:-}" in *pair*|*concert*)  # a second editor beside the first, with a copy of the project: a live review needs two
  mkdir "$work.guest"; cp -r "$work/." "$work.guest"; mv "$work.guest" "$work/guest"; mkdir -p "$work/pair" /tmp/guest; chmod a+rwX /tmp/guest;;
esac
if [ "${RK_LOOK:-}" = pack ]; then  # one file of everything that is in the game, that can be listed
  printf '\n[/Script/UnrealEd.ProjectPackagingSettings]\nbUseIoStore=False\nbUseZenStore=False\nbCookAll=True\n' >> "$work/Config/DefaultGame.ini"
  sed -i 's/^GameDefaultMap=.*/GameDefaultMap=\/Engine\/Maps\/Entry/' "$work/Config/DefaultEngine.ini"
fi
if [ "${RK_LOOK:-}" = cook ]; then  # files of their own, so that one can see what came into the game
  printf '\n[/Script/UnrealEd.ProjectPackagingSettings]\nbUseZenStore=False\n' >> "$work/Config/DefaultGame.ini"
  sed 's/"Name": "BetterArtifacts", "Enabled": true/&, "TargetAllowList": ["Editor"]/' "$work/Check.uproject" > "$work/Only.uproject"; grep -q TargetAllowList "$work/Only.uproject"
fi
case "${RK_LOOK:-}" in *person*)  # as the guide says for a studio that wants nothing of it in the game
  sed -i 's/"Name": "BetterArtifacts", "Enabled": true/&, "TargetAllowList": ["Editor"]/' "$work/Check.uproject"; grep -q TargetAllowList "$work/Check.uproject";; esac
cat > "$work/both.sh" <<'END'
#!/bin/sh
if [ -n "$RK_THEIRS" ]; then
  HOME=/tmp/guest "$(dirname "$1")/UnrealMultiUserServer" -CONCERTSERVER=Studio -UDPMESSAGING_TRANSPORT_UNICAST=127.0.0.1:7001 -Messaging -log > /work/server.txt 2>&1 &
  join="-Messaging -CONCERTAUTOCONNECT -CONCERTRETRYAUTOCONNECTONERROR -CONCERTSERVER=Studio -CONCERTSESSION=Review -UDPMESSAGING_TRANSPORT_STATIC=127.0.0.1:7001"
  theirs="$join -UDPMESSAGING_TRANSPORT_UNICAST=127.0.0.1:7003 -CONCERTDISPLAYNAME=Kim"; mine="$join -UDPMESSAGING_TRANSPORT_UNICAST=127.0.0.1:7002 -CONCERTDISPLAYNAME=Ada"
fi
if [ "$RK_LOOK" = cook ]; then  # Unreal makes the content of a finished game, for a server and for a player, as a build machine does
  for to in LinuxServer Linux Only; do  # Only: with "for the editor only" beside the plugin in the project's file
    at=$to project=$2; [ $to != Only ] || { at=Linux; project=/work/Only.uproject; rm -rf /work/Saved/Cooked/Linux; }
    echo "$to begins at $(date +%T)" >> /work/out/steps.txt
    timeout -k 20 900 "$1" "$project" -run=Cook -TargetPlatform=$at -cookall -unattended -nullrhi -nosplash -nosound -abslog=/work/cook-$to.log > /work/cook-$to.txt 2>&1
    echo "$to ended with $? at $(date +%T)" >> /work/out/steps.txt
    mkdir -p /work/made; cp -r "/work/Saved/Cooked/$at" /work/made/$to
  done
  exit 0
fi
if [ "$RK_LOOK" = pack ]; then  # a whole finished game, as somebody packages it, and then that game starts
  engine=$(cd "$(dirname "$1")/../.." && pwd)
  export HOME=/work/home; mkdir -p $HOME
  for to in packed only; do  # only: with "for the editor only" beside the plugin in the project's file
    [ $to != only ] || sed -i 's/"Name": "BetterArtifacts", "Enabled": true/&, "TargetAllowList": ["Editor"]/' "$2"
    echo "$to begins at $(date +%T)" >> /work/out/steps.txt
    timeout -k 20 2400 "$engine/Build/BatchFiles/RunUAT.sh" BuildCookRun -project="$2" -noP4 -utf8output -unattended -nocompileeditor -platform=Linux -clientconfig=Development -cook -cookall -stage -pak -package -archive -archivedirectory=/work/$to -nodebuginfo > /work/$to.txt 2>&1
    echo "$to ended with $? at $(date +%T)" >> /work/out/steps.txt
    game=$(find /work/$to -name "*.sh" | head -1)
    if [ -n "$game" ]; then
      timeout -k 10 120 "$game" -nullrhi -unattended -nosound -nosplash -abslog=/work/game-$to.log -ExecCmds="quit" > /work/game.txt 2>&1
      echo "its game ended with $? at $(date +%T)" >> /work/out/steps.txt
    fi
    find /work/$to -name "*.pak" | while read -r pak; do "$(dirname "$1")/UnrealPak" "$pak" -List; done > /work/inside-$to.txt 2>&1
  done
  exit 0
fi
if [ "$RK_LOOK" = lost ]; then  # the first editor ends itself the hard way, and a second one opens the same project
  "$@" -ExecCmds="py /work/start.py" -abslog=/work/first.log; echo "the first editor ended with $?" >> /work/out/steps.txt
fi
[ -d /work/guest ] && { a=$1; shift; project=$1; shift; HOME=/tmp/guest RK_OUT=/work/guest/out RK_LOOK="${RK_THEIRS:-guest}" "$a" /work/guest/Check.uproject "$@" $theirs -ExecCmds="py /work/guest/start.py" -abslog=/work/guest/unreal.log > /work/guest/words.txt 2>&1 & set -- "$a" "$project" "$@"; }
exec "$@" $mine -ExecCmds="py /work/start.py" -abslog=/work/unreal.log
END
case "${RK_LOOK:-}" in leave*|jpg|peer|person|still*|batch|pair|git|heavy|cost*|notifies*|chips|concert|lost) RK_LONGEST=900;; day) RK_LONGEST=1500;; cook|pack) RK_LONGEST=3200;; esac  # these take minutes, so one that hangs says where
case "${RK_LOOK:-}" in *git*)  # the project is kept in Git, and Unreal is told so before it starts
  git init -q "$work"; printf '/*\n!/Content\n!/Config\n!/ReviewKit\n' > "$work/.git/info/exclude"; mkdir -p "$work/Content" "$work/ReviewKit" "$work/Saved/Config/LinuxEditor"
  printf '[user]\n name = Kim\n email = kim@example.com\n[safe]\n directory = *\n' > /tmp/.gitconfig; chmod a+r /tmp/.gitconfig
  printf '[SourceControl.SourceControlSettings]\nProvider=Git\n\n[GitSourceControl.GitSourceControlSettings]\nBinaryPath=%s\n' "$(command -v git)" > "$work/Saved/Config/LinuxEditor/SourceControlSettings.ini";; esac
strict=; case "${RK_LOOK:-}" in *strict*)  # Python watches its own memory, and says who had asked for a piece that somebody else wrote over
  strict=" PYTHONMALLOC=debug PYTHONTRACEMALLOC=12 PYTHONFAULTHANDLER=1"; RK_LONGEST=1800
  printf 'bIsolateInterpreterEnvironment=False\n' > /tmp/strict.ini; sed -i '/^bDeveloperMode=True/r /tmp/strict.ini' "$work/Config/DefaultEngine.ini"; grep -q Isolate "$work/Config/DefaultEngine.ini";; esac
project=/work/Check.uproject
case "${RK_LOOK:-}" in *locked*)  # as in a studio: the plugin is the engine's own, every file of the project is read-only until it is checked out, and the folder has another name than ours
  RK_LONGEST=900; name="Été 東京 (main)"; mkdir "$work/$name"; mv "$work/Check.uproject" "$work/Config" "$work/Plugins" "$work/$name/"; project="/work/$name/Check.uproject"
  into=$(dirname "$(sudo find "$image" -path '*/Engine/Plugins' -maxdepth 6 -print -quit)")/Plugins/Studio; sudo mkdir -p "$into"; sudo cp -r "$work/$name/Plugins/BetterArtifacts" "$into/"; rm -r "$work/$name/Plugins"; sudo chown -R root:root "$into"; sudo chmod -R a+rX,go-w "$into";; esac
chmod a+x "$work/both.sh"; chmod -R a+rwX "$work"
case "${RK_LOOK:-}" in *locked*) find "$work/$name" -type f -exec chmod a-w {} +;; esac
editor=$(sudo find "$image" -path '*/Engine/Binaries/Linux/UnrealEditor' -print -quit)
[ -n "$editor" ] || { echo "There is no editor in this image"; exit 1; }
[ "${RK_LOOK:-}" != pack ] || sudo chown -R 1000:1000 "$(dirname "$editor")/../.."  # what packages a game writes beside the engine
there() {
  local e="HOME=/tmp LANG=C.UTF-8 RK_OUT=/work/out RK_DRAW=${RK_DRAW:-0} RK_MOST=${RK_MOST:-1500} ${RK_LOOK:+RK_LOOK=$RK_LOOK}$strict"; [[ "${RK_LOOK:-}" != *concert* ]] || e="$e RK_THEIRS=colleague"
  if [ "${RK_DRAW:-0}" = 1 ]; then
    sudo mkdir -p /work && sudo mount --bind "$work" /work
    # shellcheck disable=SC2086
    sudo timeout -k 30 "${RK_LONGEST:-2400}" unshare --net --mount-proc --fork --pid sh -c 'ip link set lo up; "$@"' sh setpriv --reuid 1000 --regid 1000 --clear-groups env -i PATH="$PATH" $e sh /work/both.sh "$editor" "$@"; local code=$?
    sudo umount /work; return $code
  fi
  local v=(); for x in $e; do v+=(--env "$x"); done
  sudo timeout -k 30 "${RK_LONGEST:-2400}" podman run --rm --init --user 1000:1000 --network none --sysctl net.ipv6.conf.all.disable_ipv6=0 --shm-size 2g "${v[@]}" --volume "$work:/work" --rootfs "$image" sh /work/both.sh "/${editor#"$image"/}" "$@"
}
if [ "${RK_LOOK:-}" = where ]; then sudo python3 "$here/near.py" "$image" < "$here/where.txt"; exit 0; fi
# as nobody special (Unreal refuses to run as root), with no way out to the network and nothing of ours but the project
set +e
there "$project" "${draw[@]}" -unattended -nosplash -nosound -nopause -noxrstereo -log > "$work/words.txt" 2>&1
code=$?
set -e
cp "$work"/out/*.txt "$out/" 2>/dev/null || true
[ -f "$work/Intermediate/PythonStub/unreal.py" ] && cp "$work/Intermediate/PythonStub/unreal.py" "${RK_LISTING:-/dev/null}" || true
echo "The editor ended with $code"
if [ "${RK_LOOK:-}" = cook ]; then
  set +eo pipefail; cat "$out/steps.txt"
  for to in LinuxServer Linux Only; do
    echo "--- a game for $to"; grep -hE "LogCook: Display: Cook by the book total|Success - |Failure - |Warning/Error Summary" "$work/cook-$to.log" 2>/dev/null | cut -c1-200 | tail -4
    echo "  what it says of us, and its errors"; grep -hiE "BetterArtifacts|review_?(kit|window)|Log[A-Za-z]+: (Error|Warning)" "$work/cook-$to.log" 2>/dev/null | sed 's/^\[[^]]*\]\[[^]]*\]//' | cut -c1-260 | sort | uniq -c | head -20
    (cd "$work/made/$to" 2>/dev/null && { echo "  files: $(find . -type f | wc -l), $(du -sm . | cut -f1) MB, ours:"; find . -ipath '*BetterArtifacts*' -type f -printf '    %p %s\n'; echo "  by folder:"; find . -type f | cut -d/ -f2-5 | sed 's,/[^/]*\.[a-z]*$,,' | sort | uniq -c | sort -rn | head -14; echo "  files that name us, and how:"; grep -rlai betterartifacts . | while read -r f; do echo "    $f: $(grep -aoE "[A-Za-z0-9_./]*BetterArtifacts[A-Za-z0-9_./]*" "$f" | sort -u | head -8 | tr '\n' ' ')"; done; }) || echo "  nothing was made"
  done
  sudo rm -rf "$work"; exit 0
fi
if [ "${RK_LOOK:-}" = pack ]; then
  set +eo pipefail; cat "$out/steps.txt"
  for to in packed only; do
    echo "=== $to"; [ -d "$work/$to" ] || { echo "--- how it began"; head -14 "$work/$to.txt" | cut -c1-200; }
    echo "--- what it was made of"; grep -hoE "BUILD SUCCESSFUL|BUILD FAILED|AutomationTool exiting with ExitCode=[0-9]+ \([A-Za-z_]+\)|[A-Z]+ COMMAND COMPLETED" "$work/$to.txt" | sort | uniq -c
    echo "--- its errors, and what it says of us"; grep -hE "ERROR:|Error:|error:|BetterArtifacts|Warning/Error Summary|Success - |Failure - " "$work/$to.txt" | cut -c1-260 | sort | uniq -c | head -30
    echo "--- the finished game"; (cd "$work/$to" 2>/dev/null && find . -type f -size +100k -printf '  %p %s\n' | grep -v ThirdParty | head -6) || echo "  nothing was made"
    echo "  $(grep -c "offset:" "$work/inside-$to.txt") files in it, ours:"; grep -iE "BetterArtifacts|review_?(kit|window)" "$work/inside-$to.txt" | cut -c1-200 | head -12
    echo "  and the plugins that came along:"; grep -oE '"[^"]*\.uplugin"' "$work/inside-$to.txt" | grep -iE "python|browser|scripting|niagara|betterartifacts" | head
    echo "  it says of us, or as an error:"; grep -hE "BetterArtifacts|Error:|Fatal" "$work/game-$to.log" 2>/dev/null | cut -c1-220 | head -12; grep -hE "LogLoad: (Game class|Took)|Bringing up level|LogExit: Exiting" "$work/game-$to.log" | cut -c1-200
  done
  sudo rm -rf "$work"; exit 0
fi
echo "--- how far it came"; cat "$out/steps.txt" 2>/dev/null || echo "It never came to our own code"
if [ -d "$work/guest" ]; then echo "--- the second editor"; cat "$work/guest/out/steps.txt" 2>/dev/null || echo "It never came to our own code"; fi
[ ! -f "$work/server.txt" ] || { echo "--- between them"; grep -hoE "LogConcert[A-Za-z]*: .*" "$work/server.txt" "$work/unreal.log" "$work/guest/unreal.log" 2>/dev/null | cut -c1-200 | grep -vE "(added|saved) package" | sort -u | head -70; }
echo "--- the check"; cat "$out/check.txt" 2>/dev/null || echo "There is no report"
grep -hE "LogEditorTransaction|LogPluginManager: (Error|Warning)" "$work/unreal.log" 2>/dev/null | cut -c1-160 | sed 's/^\[[^]]*\]\[[^]]*\]//' | sort | uniq -c | head -12 || true
echo "--- what Unreal itself complained of (its own checks, which a studio's crash reports list)"; grep -hE "Ensure condition failed" "$work"/unreal.log "$work"/guest/unreal.log 2>/dev/null | sed -E 's/^\[[^]]*\]\[[^]]*\]//' | cut -c1-240 | sort | uniq -c | head -12 || true
echo "--- the contract"; cat "$out/contract.txt" 2>/dev/null || echo "It never came to it"
echo "--- of our own code"; cut -c1-1500 "$out/heard.txt" 2>/dev/null || echo "Nobody listened"
# how long each part of Unreal was heard, to see what it is busy with: its names for them and times only
[ "${RK_DRAW:-0}" = 1 ] && { echo "--- busy with"; grep -aoE "^\[[0-9.:-]+\]\[[ 0-9]+\]Log[A-Za-z]+" "$work/unreal.log" 2>/dev/null | awk -F'[][]+' '{n[$4]++; if (!($4 in a)) a[$4]=$2; b[$4]=$2} END {for (k in n) print b[k], n[k], k, "since", a[k]}' | sort | tail -14; grep -aoE "Shaders left to compile [0-9]+|Compiling [0-9]+ shaders|[0-9]+ jobs|Saved [0-9]+ shaders" "$work/unreal.log" 2>/dev/null | tail -4; } || true
if ! grep -q "the check is done" "$out/steps.txt" 2>/dev/null; then
  echo "--- what Unreal's log says of us, or as its reason (at most 45 lines)"
  # a crash: the lines before it, and where it was
  grep -hE -A45 "Ensure condition failed|Assertion failed" "$work/unreal.log" 2>/dev/null | sed -E 's/^\[[^]]*\]\[[^]]*\]//; s/0x[0-9a-f]{12,} //; s/LogOutputDevice: Error: //' | grep -vE "^\s*$|libc.so|CommonUnixMain" | cut -c1-230 | head -90 || true
  echo "--- the functions beside those without a name"; grep -hE -A45 "Assertion failed|Unhandled Exception" "$work/unreal.log" 2>/dev/null | sudo python3 "$here/near.py" "$image" || true
  echo "  --"
  grep -vhE "LogVulkanRHI: Display|^\s*$" "$work/unreal.log" 2>/dev/null | grep -hE -m1 -B14 -A14 "Fatal error|Unhandled Exception|Assertion failed" | cut -c1-220 || true
  grep -hE "LogPython: (Error|Warning)|Review( Kit)?:|Refusing|error while loading|LogVulkanRHI: (Error|Warning)|timed out" "$work/unreal.log" "$work/words.txt" 2>/dev/null | cut -c1-240 | sort -u | tail -15 || true
fi
[ -z "$strict" ] || { echo "--- Python of its own memory"; grep -hE -A60 "Debug memory block|Fatal Python error" "$work/words.txt" | grep -vE "^\[20" | cut -c1-200 | head -120 || true; }
[ ! -f "$work/out/last.txt" ] || { echo "--- the last steps"; tr -d '\0' < "$work/out/last.txt" | sed '/^=====/q' | tail -60; echo "--- where Python was"; head -40 "$work/out/trace.txt"; }
case "${RK_LOOK:-}" in *tabs*) echo "--- of our tab"; grep -hE "LogAssetTools|BetterArtifactsReview" "$work/unreal.log" 2>/dev/null | cut -c1-260 | sort -u | head -20 || true;; esac
sudo rm -rf "$work"
grep -q "the check is done" "$out/steps.txt" 2>/dev/null
