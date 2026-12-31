#!/usr/bin/env bash
# Puts Mesa's Vulkan in software into the unpacked image, from the image's own system, and into this machine, whose Mesa is newer.
# software.sh <folder of the image>
set -euo pipefail
known() { grep -E "deviceName|driverInfo|apiVersion" || echo "Vulkan does not answer"; }
sudo apt-get -qq update && sudo apt-get -qq install -y --no-install-recommends mesa-vulkan-drivers vulkan-tools xvfb xauth gdb libnss3 libgbm1 libasound2t64 libatk-bridge2.0-0t64 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libpango-1.0-0 libcups2t64 > /dev/null
echo "This machine:"; (vulkaninfo --summary 2>&1 || true) | known
sudo podman run --rm --user 0:0 --network host --env DEBIAN_FRONTEND=noninteractive --rootfs "$(realpath "$1")" sh -c '
  . /etc/os-release; echo "The image is $PRETTY_NAME"
  apt-get -qq update && apt-get -qq install -y --no-install-recommends mesa-vulkan-drivers vulkan-tools xvfb xauth gdb > /dev/null
  vulkaninfo --summary 2>/dev/null | grep -E "deviceName|deviceType|driverInfo|apiVersion" || echo "Vulkan does not answer"'
shaders=$(sudo find "$(realpath "$1")" -name 'libvk_swiftshader.so' -print -quit); echo "SwiftShader: ${shaders:-not in the image}"
if [ -n "$shaders" ]; then
  echo "{\"file_format_version\":\"1.0.0\",\"ICD\":{\"library_path\":\"$shaders\",\"api_version\":\"1.3.0\"}}" | sudo tee /tmp/swift.json > /dev/null
  (VK_ICD_FILENAMES=/tmp/swift.json VK_DRIVER_FILES=/tmp/swift.json vulkaninfo --summary 2>&1 || true) | known
fi
