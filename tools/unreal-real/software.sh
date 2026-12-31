#!/usr/bin/env bash
# Puts Vulkan in software (Mesa's llvmpipe) into this machine, and what the browser inside the editor needs.
set -euo pipefail
sudo apt-get -qq update
sudo apt-get -qq install -y --no-install-recommends mesa-vulkan-drivers vulkan-tools libnss3 libgbm1 libasound2t64 libatk-bridge2.0-0t64 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libpango-1.0-0 libcups2t64 > /dev/null
(vulkaninfo --summary 2>&1 || true) | grep -E "deviceName|driverInfo|apiVersion" || echo "Vulkan does not answer"
