# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""An effect's own values, through the Niagara Toolsets plugin that comes with Unreal 5.8.

Python alone can't write what an effect starts with. Epic's plugin can: it takes a request as JSON and gives its answer the
same way. It is optional and off by default, so nothing here is needed: without it the window lists what to type in.
Every write is read back, and only a value that is really there counts as written.
"""
import json

import unreal

from review_kit_core.setup import Problem

SET = "NiagaraToolsets.NiagaraToolset_System"
KINDS = {"NiagaraFloat": "float", "NiagaraInt32": "int", "NiagaraBool": "bool", "LinearColor": "color", "Vector": "vec3", "Vector3f": "vec3", "NiagaraPosition": "vec3"}
PARTS = {"float": ("value",), "int": ("value",), "bool": ("value",), "color": ("r", "g", "b", "a"), "vec3": ("x", "y", "z")}


def ask(tool, **what):
    """The plugin's answer, or None where it isn't on."""
    registry = getattr(unreal, "ToolsetRegistry", None)
    run = getattr(registry, "execute_tool", None)
    if not run:
        return None
    got = run(SET, tool, json.dumps(what), None)
    error = str(got.get_editor_property("error") or "") if got else "no answer"
    if error:
        raise Problem("Niagara Toolsets: %s" % error[:200])
    if not got.get_editor_property("is_complete"):
        raise Problem("Niagara Toolsets: %s did not finish at once" % tool)
    try:
        text = got.get_editor_property("value")
    except Exception:  # the name differs between versions
        text = got.get_value_as_json_string()
    return json.loads(text or "null")


def reference(asset_path):
    name = asset_path.rsplit("/", 1)[-1]
    return {"refPath": "%s.%s" % (asset_path, name)}


def each(data, wanted):
    """Every dictionary anywhere in data that has the keys: how deep the plugin wraps its answer is its own business."""
    if isinstance(data, str) and data[:1] in "{[":
        try:
            data = json.loads(data)
        except ValueError:
            return
    if isinstance(data, dict):
        if all(k in data for k in wanted):
            yield data
            return
        data = list(data.values())
    if isinstance(data, list):
        for x in data:
            for got in each(x, wanted):
                yield got


def variables(asset_path):
    """{ "User.Width": the plugin's own description of it }, or None where the plugin isn't on."""
    got = ask("GetUserVariables", system=reference(asset_path))
    if got is None:
        return None
    return {full(v["name"]): v for v in each(got, ("name", "defaultValue"))}


def full(name):
    return name if str(name).startswith("User.") else "User.%s" % name


def holder(variable):
    """(kind, the dictionary with the numbers in it, the names of those numbers there) of a variable, or None."""
    for d in each(variable["defaultValue"], ("struct", "value")):
        struct = d["struct"].get("refPath", "") if isinstance(d["struct"], dict) else str(d["struct"])
        kind = KINDS.get(struct.rsplit(".", 1)[-1].strip("'\""))
        if kind and isinstance(d["value"], dict):
            names = {k.lower(): k for k in d["value"]}
            keys = [names.get(p) for p in PARTS[kind]]
            if all(keys):
                return kind, d["value"], keys
    return None


def numbers(kind, value):
    from .editor import native  # the color as Unreal keeps it
    if kind == "color":
        c = native("color", value)
        return [c.r, c.g, c.b, c.a]
    if kind == "vec3":
        return [float(x) for x in value]
    if kind == "bool":
        return [-1 if value else 0]  # Niagara's own true
    return [int(value) if kind == "int" else float(value)]


def write(asset_path, values):
    """Writes { "User.Width": 9.0 } into the effect. Returns the names that are not in it afterwards."""
    now = variables(asset_path)
    if now is None:
        return list(values)
    changed = []
    for name, value in values.items():
        found = holder(now[name]) if name in now else None
        if found:
            kind, into, keys = found
            into.update(zip(keys[:3], numbers(kind, value)[:3]))  # how see-through a color is stays as it is
            changed.append(now[name])
    if changed:
        ask("AddUserVariables", system=reference(asset_path), variablesToAdd=changed)
    after = variables(asset_path) or {}
    left = []
    for name, value in values.items():
        found = holder(after[name]) if name in after else None
        if not found or any(abs(float(found[1][k]) - n) > 1e-4 * max(1.0, abs(n)) for k, n in zip(found[2][:3], numbers(found[0], value)[:3])):
            left.append(name)
    return left
