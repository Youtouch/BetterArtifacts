#!/usr/bin/env bash
# Puts Mesa's Vulkan in software into the unpacked image, from the image's own system. software.sh <folder of the image>
set -euo pipefail
sudo podman run --rm --user 0:0 --network host --env DEBIAN_FRONTEND=noninteractive --rootfs "$(realpath "$1")" sh -c '
  . /etc/os-release; echo "The image is $PRETTY_NAME"
  apt-get -qq update && apt-get -qq install -y --no-install-recommends mesa-vulkan-drivers vulkan-tools xvfb xauth gdb > /dev/null
  vulkaninfo --summary 2>/dev/null | grep -E "deviceName|deviceType|driverInfo|apiVersion" || echo "Vulkan does not answer"'
