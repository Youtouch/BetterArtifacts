#!/usr/bin/env bash
# Runs start.py in the editor of an unpacked image (image.py), shut off from the network. run.sh <folder of the image> <folder with the plugin> <out>
# Unreal's own log stays in the folder that is thrown away: it is Epic's text, and this runs where everybody can read along.
# RK_DRAW=1: drawn in software, by Mesa's Vulkan for a machine without a graphics card (software.sh puts that into the image).
set -euo pipefail
image=$(realpath "$1") plugin=$(realpath "$2") here=$(realpath "$(dirname "$0")")
mkdir -p "$3"; out=$(realpath "$3"); work=$(mktemp -d)
cp -r "$here/project/." "$work"; mkdir -p "$work/Plugins"; cp -r "$plugin" "$work/Plugins/BetterArtifacts"; cp "$here/start.py" "$here/bench.py" "$work/"
mkdir -p "$work/out"
if [ "${RK_DRAW:-0}" = 1 ]; then
  cat "$here/software.ini" >> "$work/Config/DefaultEngine.ini"
  draw=(-vulkan -sm5 -AllowCPUDevices -RenderOffscreen -ResX=1280 -ResY=720 -nothreadtimeout)
else draw=(-nullrhi); fi
chmod -R a+rwX "$work"
editor=$(sudo find "$image" -path '*/Engine/Binaries/Linux/UnrealEditor' -print -quit)
[ -n "$editor" ] || { echo "There is no editor in this image"; exit 1; }
sudo find "$image" \( -name '*WebBrowser*' -o -iname '*cef3*' -o -iname 'libcef*' \) -not -path '*/Content/*' 2>/dev/null | sed "s#^$image##" | head -20
# as nobody special (Unreal refuses to run as root), with no way out to the network and nothing of ours but the project
set +e
sudo timeout -k 30 "${RK_LONGEST:-2400}" podman run --rm --user 1000:1000 --network none --sysctl net.ipv6.conf.all.disable_ipv6=0 --shm-size 2g \
  --env HOME=/tmp --env RK_OUT=/work/out --env RK_DRAW="${RK_DRAW:-0}" --env RK_MOST="${RK_MOST:-1500}" --volume "$work:/work" \
  --rootfs "$image" "/${editor#"$image"/}" /work/Check.uproject "${draw[@]}" -unattended -nosplash -nosound -nopause -noxrstereo -ExecCmds="py /work/start.py" -log -abslog=/work/unreal.log > "$work/words.txt" 2>&1
code=$?
set -e
cp "$work"/out/*.txt "$out/" 2>/dev/null || true
[ -f "$work/Intermediate/PythonStub/unreal.py" ] && cp "$work/Intermediate/PythonStub/unreal.py" "${RK_LISTING:-/dev/null}" || true
echo "The editor ended with $code"
echo "--- how far it came"; cat "$out/steps.txt" 2>/dev/null || echo "It never came to our own code"
echo "--- the check"; cat "$out/check.txt" 2>/dev/null || echo "There is no report"
echo "--- the contract"; cat "$out/contract.txt" 2>/dev/null || echo "It never came to it"
if ! grep -q "the check is done" "$out/steps.txt" 2>/dev/null; then
  echo "--- what Unreal's log says of us, or as its reason (at most 45 lines)"
  # a crash: the lines before it, and where it was
  grep -vhE "LogVulkanRHI: Display|^\s*$" "$work/unreal.log" 2>/dev/null | grep -hE -m1 -B5 -A24 "Fatal error|Unhandled Exception|Assertion failed" | cut -c1-220 || true
  grep -hE "LogPython: (Error|Warning)|Review( Kit)?:|Refusing|error while loading|LogVulkanRHI: (Error|Warning)|timed out" "$work/unreal.log" "$work/words.txt" 2>/dev/null | cut -c1-240 | sort -u | tail -15 || true
fi
sudo rm -rf "$work"
grep -q "the check is done" "$out/steps.txt" 2>/dev/null
