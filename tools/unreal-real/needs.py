# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""needs.py <folder of the image> <plugin>: what a plugin of Unreal's needs to be switched on and this image hasn't got."""
import json
import os
import re
import sys

plugins, libraries = {}, set()
for at, folders, files in os.walk(sys.argv[1]):
    if "/Intermediate" in at or "/Content" in at:
        folders[:] = []
        continue
    for f in files:
        if f.endswith(".uplugin"):
            plugins[f[:-8]] = os.path.join(at, f)
        elif f.startswith("libUnrealEditor-"):
            libraries.add(f[16:-3])
seen = set()


def look(name, by):
    if name in seen:
        return
    seen.add(name)
    if name not in plugins:
        return print("  %s, which %s asks for, isn't there" % (name, by))
    with open(plugins[name], encoding="utf-8-sig") as f:
        it = json.loads(re.sub(r",(\s*[]}])", r"\1", f.read()), strict=False)  # Unreal allows a comma too many
    gone = [m["Name"] for m in it.get("Modules", []) if m["Name"] not in libraries and m.get("Type") not in ("Program", "DeveloperTool")]
    if gone or it.get("SupportedTargetPlatforms") or it.get("SupportedPrograms"):
        print("  %s: not built: %s; for: %s %s" % (name, gone, it.get("SupportedTargetPlatforms"), it.get("SupportedPrograms")))
    for p in it.get("Plugins", []):
        if p.get("Enabled", True):
            look(p["Name"], name + (", if it is there," if p.get("Optional") else ""))


print("%d plugins, %d libraries" % (len(plugins), len(libraries)))
look(sys.argv[2], "the project")
print("  looked at: %s" % " ".join(sorted(seen)))
