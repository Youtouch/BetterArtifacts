#!/usr/bin/env bash
# Runs start.py in the editor of an unpacked image (image.py), shut off from the network. run.sh <folder of the image> <folder with the plugin> <out>
# Unreal's own log stays in the folder that is thrown away: it is Epic's text, and this runs where everybody can read along.
# RK_DRAW=1: drawn in software, by Mesa's Vulkan for a machine without a graphics card (software.sh puts that into the image).
set -euo pipefail
image=$(realpath "$1") plugin=$(realpath "$2") here=$(realpath "$(dirname "$0")")
mkdir -p "$3"; out=$(realpath "$3"); work=$(mktemp -d)
cp -r "$here/project/." "$work"; mkdir -p "$work/Plugins"; cp -r "$plugin" "$work/Plugins/BetterArtifacts"; cp "$here/start.py" "$here/bench.py" "$here"/look.py "$work/"
mkdir -p "$work/out"
if [ "${RK_DRAW:-0}" = 1 ]; then
  cat "$here/software.ini" >> "$work/Config/DefaultEngine.ini"
  read -ra draw <<< "${RK_HOW:--vulkan -sm5 -RenderOffscreen} -AllowCPUDevices -ResX=1280 -ResY=720 -nothreadtimeout"
else draw=(-nullrhi); fi
chmod -R a+rwX "$work"
editor=$(sudo find "$image" -path '*/Engine/Binaries/Linux/UnrealEditor' -print -quit)
[ -n "$editor" ] || { echo "There is no editor in this image"; exit 1; }
start=("/${editor#"$image"/}"); [ -n "${RK_HOST:-}" ] && start=("$editor")
[ -n "${RK_SCREEN:-}" ] && start=(xvfb-run -a -s "-screen 0 1920x1080x24" "${start[@]}")
[ -n "${RK_GDB:-}" ] && start=(gdb -batch -ex "handle SIGUSR1 SIGUSR2 SIGPIPE nostop noprint" -ex run -ex "bt 30" --args "${start[@]}")
# RK_HOST=1: in this machine's own system instead of the image's, for its newer Mesa (software.sh host)
there() {
  local e="HOME=/tmp RK_OUT=/work/out RK_DRAW=${RK_DRAW:-0} RK_MOST=${RK_MOST:-1500} ${RK_LOOK:+RK_LOOK=$RK_LOOK} ${RK_ICD:+VK_ICD_FILENAMES=$RK_ICD VK_DRIVER_FILES=$RK_ICD}"
  if [ -n "${RK_HOST:-}" ]; then
    sudo mkdir -p /work && sudo mount --bind "$work" /work
    # shellcheck disable=SC2086
    sudo timeout -k 30 "${RK_LONGEST:-2400}" unshare --net --mount-proc --fork --pid sh -c 'ip link set lo up; "$@"' sh setpriv --reuid 1000 --regid 1000 --clear-groups env -i PATH="$PATH" $e "$@"; local code=$?
    sudo umount /work; return $code
  fi
  local v=(); for x in $e; do v+=(--env "$x"); done
  sudo timeout -k 30 "${RK_LONGEST:-2400}" podman run --rm --init --user 1000:1000 --network none --sysctl net.ipv6.conf.all.disable_ipv6=0 --shm-size 2g ${RK_GDB:+--cap-add SYS_PTRACE} "${v[@]}" --volume "$work:/work" --rootfs "$image" "$@"
}
# as nobody special (Unreal refuses to run as root), with no way out to the network and nothing of ours but the project
set +e
there "${start[@]}" /work/Check.uproject "${draw[@]}" -unattended -nosplash -nosound -nopause -noxrstereo -ExecCmds="py /work/start.py" -log -abslog=/work/unreal.log > "$work/words.txt" 2>&1
code=$?
set -e
cp "$work"/out/*.txt "$out/" 2>/dev/null || true
[ -f "$work/Intermediate/PythonStub/unreal.py" ] && cp "$work/Intermediate/PythonStub/unreal.py" "${RK_LISTING:-/dev/null}" || true
echo "The editor ended with $code"
echo "--- how far it came"; cat "$out/steps.txt" 2>/dev/null || echo "It never came to our own code"
echo "--- the check"; cat "$out/check.txt" 2>/dev/null || echo "There is no report"
grep -hE "LogEditorTransaction|LogPluginManager: (Error|Warning)" "$work/unreal.log" 2>/dev/null | cut -c1-160 | sed 's/^\[[^]]*\]\[[^]]*\]//' | sort | uniq -c | head -12 || true
echo "--- the contract"; cat "$out/contract.txt" 2>/dev/null || echo "It never came to it"
# how long each part of Unreal was heard, to see what it is busy with: its names for them and times only
[ "${RK_DRAW:-0}" = 1 ] && { echo "--- busy with"; grep -aoE "^\[[0-9.:-]+\]\[[ 0-9]+\]Log[A-Za-z]+" "$work/unreal.log" 2>/dev/null | awk -F'[][]+' '{n[$4]++; if (!($4 in a)) a[$4]=$2; b[$4]=$2} END {for (k in n) print b[k], n[k], k, "since", a[k]}' | sort | tail -14; grep -aoE "Shaders left to compile [0-9]+|Compiling [0-9]+ shaders|[0-9]+ jobs|Saved [0-9]+ shaders" "$work/unreal.log" 2>/dev/null | tail -4; } || true
if ! grep -q "the check is done" "$out/steps.txt" 2>/dev/null; then
  echo "--- what Unreal's log says of us, or as its reason (at most 45 lines)"
  # a crash: the lines before it, and where it was
  grep -vhE "LogVulkanRHI: Display|^\s*$" "$work/unreal.log" 2>/dev/null | grep -hE -m1 -B14 -A14 "Fatal error|Unhandled Exception|Assertion failed" | cut -c1-220 || true
  [ -n "${RK_GDB:-}" ] && grep -E "^#[0-9]+ " "$work/words.txt" | cut -c1-200 | head -30 || true
  grep -hE "LogPython: (Error|Warning)|Review( Kit)?:|Refusing|error while loading|LogVulkanRHI: (Error|Warning)|timed out" "$work/unreal.log" "$work/words.txt" 2>/dev/null | cut -c1-240 | sort -u | tail -15 || true
fi
sudo rm -rf "$work"
grep -q "the check is done" "$out/steps.txt" 2>/dev/null
