# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""BetterArtifacts review kit: Unreal Engine side (editor Python, Python Editor Script Plugin on).

Moves values between an Unreal project and a review page:
  export_tokens(asset_path, fields)  -> one-line tokens bound back to the asset with ~/Game/...Asset.Field
  capture(file, width, height)        -> a high resolution screenshot of the active viewport
  capture_variants(options, out_dir)  -> applies each option's values, captures, puts the values back
  apply_feedback(feedback)            -> writes the developer's pick (the feedback JSON, its "apply" block, or the digest
                                         text with its APPLY line) into the assets, in one undoable transaction, and saves them
  start_inbox(create=True)            -> answers JSON commands dropped in <project>/ReviewKit/inbox/<name>.json
                                         (ping, export, capture, apply) in ReviewKit/outbox/<name>.json, while the editor runs
  run_command(cmd)                    -> the same commands, called directly
  apply_from_menu(text)               -> apply_feedback with the editor's yes/no dialog and a result dialog

The BetterArtifacts plugin (engines/unreal/BetterArtifacts) ships this file in Content/Python, adds entries to the
Tools menu and starts the inbox when the editor opens. Without the plugin, copy this file into Content/Python yourself.

From the editor's Python console:  import review_kit_bridge as rk; rk.start_inbox()
Editor closed (no inbox, no captures):
  UnrealEditor-Cmd Project.uproject -run=pythonscript -script="<path>/review_kit_bridge.py --command ReviewKit/cmd.json --result ReviewKit/result.json"
Untested outside the BetterArtifacts docs: try the first apply on assets under source control.
"""
import json
import os
import re
import sys
import time

import unreal


# ---------- names ----------

def _snake(name):
    """FlameRate, flameRate, flame-rate -> flame_rate (Unreal Python property names)."""
    name = name.replace("-", "_")
    name = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", name)
    return name.lower()


def _kebab(name):
    return _snake(name).replace("_", "-")


def _split_src(src):
    """'/Game/FX/DA_Campfire.Flame.sizeEnd' -> ('/Game/FX/DA_Campfire', ['flame', 'size_end'])."""
    folder, _, rest = src.rpartition("/")
    asset, *path = rest.split(".")
    return f"{folder}/{asset}", [_snake(p) for p in path]


def _loaded(asset_path):
    """The asset, also while a game runs: EditorAssetLibrary gives nothing then, and writes an error in the log for each try."""
    try:
        return unreal.load_asset(asset_path)
    except Exception:
        return None


def _playing():
    try:
        return bool(unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).is_in_play_in_editor())
    except Exception:
        return False


# ---------- values ----------

def _to_srgb(x):
    x = max(0.0, min(1.0, x))
    return 12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055


def _to_linear(x):
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


def _hex(color):
    """LinearColor is stored linear: show it as the sRGB hex an artist would pick. Color (8-bit) is already sRGB."""
    if isinstance(color, unreal.LinearColor):
        r, g, b = (round(_to_srgb(c) * 255) for c in (color.r, color.g, color.b))
        a = round(max(0.0, min(1.0, color.a)) * 255)
    else:
        r, g, b, a = color.r, color.g, color.b, color.a
    return "#{:02x}{:02x}{:02x}".format(r, g, b) + ("" if a == 255 else "{:02x}".format(a))


def _from_hex(text, like):
    h = text.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    a = int(h[6:8], 16) if len(h) >= 8 else 255
    if isinstance(like, unreal.LinearColor):
        return unreal.LinearColor(_to_linear(r / 255), _to_linear(g / 255), _to_linear(b / 255), a / 255)
    return unreal.Color(r=r, g=g, b=b, a=a)


def _is_enum(value):
    return isinstance(value, unreal.EnumBase)


def _enum_members(value):
    cls = type(value)
    names = [n for n in dir(cls) if n.isupper() and isinstance(getattr(cls, n), cls)]
    names = [n for n in names if not re.search(r"(^|_)MAX$", n) or n == value.name]  # how many there are, not one of them
    return sorted(names, key=lambda n: getattr(getattr(cls, n), "value", 0)) or [value.name]


def _text(value):
    """A property value as the text the page uses."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (unreal.LinearColor, unreal.Color)):
        return _hex(value)
    if _is_enum(value):
        return value.name
    return str(value)


def _convert(text, current):
    """The page sends every value as text: turn it into the type the property has now."""
    if _is_enum(current):
        key = text.replace(" ", "").replace("_", "").lower()
        for name in _enum_members(current):
            if name.replace("_", "").lower() == key:
                return getattr(type(current), name)
        raise ValueError(f"{text} is not one of {', '.join(_enum_members(current))}")
    if isinstance(current, Choice):
        if text not in current.options:
            raise ValueError(f"{text} is not one of {', '.join(current.options)}")
        now = Choice(text)
        now.options = current.options
        return now
    if isinstance(current, Words):
        now = Words(text)
        now.around = current.around
        return now
    if isinstance(current, bool):
        return text in ("true", "1")
    if isinstance(current, int):
        return int(round(float(text)))
    if isinstance(current, float):
        return float(text)
    if isinstance(current, (unreal.LinearColor, unreal.Color)):
        return _from_hex(text, current)
    if isinstance(current, unreal.Name):
        return unreal.Name(text)
    if isinstance(current, unreal.Text):
        return unreal.Text(text)
    return text


def _spec(value, rng=None):
    if _is_enum(value):
        return "|".join(_enum_members(value)) + f" ={value.name}"
    if isinstance(value, bool):
        return f"bool ={_text(value)}"
    if isinstance(value, (int, float)):
        lo, hi = rng or (min(0, value * 2), max(1, abs(value) * 3))
        return f"{lo}..{hi} ={round(value, 4)}"
    if isinstance(value, (unreal.LinearColor, unreal.Color)):
        return f"color ={_hex(value)}"
    return f"text ={str(value).replace(' ', '_')}"


# ---------- export ----------

def export_tokens(asset_path, fields, prefix="", group=None):
    """fields: {"FlameRate": (0, 400), "FlameColor": None, "Sparks.SizeEnd": (0, 20)} -> JSON text of tokens.

    Unreal Python cannot list an asset's properties on its own, so name the ones to review.
    A struct field can be reached with a dot.
    """
    asset = _loaded(asset_path)
    if not asset:
        raise ValueError(f"no asset at {asset_path}")
    group = group or asset.get_name()
    out = {}
    for field, rng in fields.items():
        value = asset
        for part in field.split("."):
            value = _get(value, part)
        out[prefix + _kebab(field.replace(".", "-"))] = f"{_spec(value, rng)} @{group.replace(' ', '_')} ~{asset_path}.{field}"
    return json.dumps(out, indent=1)


# ---------- apply ----------

# Where a value is. Besides an asset's own properties there are more kinds of place, written the same way:
#   /Game/Characters/BP_Hero.CharacterMovement.MaxWalkSpeed   what every new one of a Blueprint starts with
#   /Game/Characters/BP_Hero.CameraArm.TargetArmLength        the same of a component that the Blueprint added, by its name
#   /Game/Data/DT_Weapons.Rifle.Damage                        one cell of a data table: its row, then its column

def _kind(asset, name):
    return isinstance(asset, getattr(unreal, name, ()))


def _holder(asset):
    """The object that has the values: for a Blueprint the defaults of the class made from it, else the asset itself."""
    return unreal.get_default_object(asset.generated_class()) if _kind(asset, "Blueprint") else asset


def added_parts(blueprint):
    """{ name: what every new one of it starts with } of a Blueprint's components, its own first. Of one that a parent Blueprint added
    Unreal keeps what this Blueprint starts it with here, so the parent and its other children stay as they are."""
    lib, out, inherited = unreal.SubobjectDataBlueprintFunctionLibrary, {}, {}
    for handle in unreal.get_engine_subsystem(unreal.SubobjectDataSubsystem).k2_gather_subobject_data_for_blueprint(blueprint):
        data = lib.get_data(handle)
        if lib.is_component(data):
            part = lib.get_object_for_blueprint(data, blueprint)
            if part:
                own = lib.is_native_component(data) or not lib.is_inherited_component(data)
                (out if own else inherited).setdefault(str(lib.get_variable_name(data)), part)
    return dict(out, **{n: p for n, p in inherited.items() if n not in out})


def _starts(asset, path):
    """Where to start for an address, and what is left of it: an asset, the defaults of a Blueprint, or a component that the Blueprint added."""
    holder = _holder(asset)
    if holder is asset or len(path) < 2:
        return holder, path
    try:
        there = holder.get_editor_property(_own_name(holder, path[0]))
    except Exception:
        there = None
    part = None if there is not None else next((p for n, p in added_parts(asset).items() if _bare(n) == _bare(path[0])), None)
    return (part, path[1:]) if part else (holder, path)


def _bare(name):
    """Rows and columns can have spaces and signs in their names, which an address can't."""
    return re.sub(r"[\W_]+", "", str(name)).lower()


def table_cells(table):
    """[(row, column, text)] of a data table as Unreal writes them: 12.500000, 3, True, (R=1.0,...)."""
    lib = unreal.DataTableFunctionLibrary
    rows, out = [str(r) for r in lib.get_data_table_row_names(table)], []
    for column in lib.get_data_table_column_export_names(table):
        name = lib.get_data_table_column_name_from_export_name(table, column)
        texts = list(lib.get_data_table_column_as_string(table, name)) if name else []
        out += [(row, str(column), str(text)) for row, text in zip(rows, texts)]
    place = {r: i for i, r in enumerate(rows)}
    return sorted(out, key=lambda cell: place[cell[0]])


def _cell_value(text):
    """A cell's text as a value: a number, on or off, a color, or the text."""
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if re.fullmatch(r"-?\d*\.\d+", text):
        return float(text)
    if text in ("True", "False"):
        return text == "True"
    parts = {k: float(v) for k, v in re.findall(r"\b([RGBA])=(-?[\d.]+)", text)}
    if re.fullmatch(r"\([RGBA]=[-\d.]+(,[RGBA]=[-\d.]+){3}\)", text):
        return unreal.LinearColor(parts["R"], parts["G"], parts["B"], parts["A"]) if "." in text else unreal.Color(r=int(parts["R"]), g=int(parts["G"]), b=int(parts["B"]), a=int(parts["A"]))
    return text


class Choice(str):
    """A cell with a choice from a list, and what it can be."""
    options = ()


class Words(str):
    """A cell with a text that people read. around: what stands before and after it in the table, for one that is translated: its
    key stays the same, so the translators see that the text behind it is another one now."""
    around = None

    def whole(self):
        if not self.around:
            return str(self)
        said = str(self).replace("\\", "\\\\").replace('"', '\\"').replace("\r", "\\r").replace("\n", "\\n").replace("\t", "\\t")
        return self.around[0] + said + self.around[1]


_KEYED = re.compile(r'((?:NSLOCTEXT\("(?:[^"\\]|\\.)*"\s*,\s*"(?:[^"\\]|\\.)*"\s*,\s*|INVTEXT\()")((?:[^"\\]|\\.)*)("\))', re.S)


def _words(text):
    """A cell's text as Words: the one a person reads, without the key it is translated by."""
    got = _KEYED.fullmatch(text)
    out = Words(re.sub(r"\\(.)", lambda m: {"n": "\n", "r": "\r", "t": "\t"}.get(m.group(1), m.group(1)), got.group(2)) if got else text)
    out.around = (got.group(1), got.group(3)) if got else None
    return out


def table_values(table):
    """[(row, column, value)]. Only a row made in C++ tells which columns are choices, and which are texts and not the name or the
    address of something. Python has other names for choices than a table wants (FULL_AUTO for FullAuto), so what is offered is what
    some row of the table has already."""
    cells, choices, said = table_cells(table), {}, set()
    try:
        row = getattr(unreal, str(unreal.DataTableFunctionLibrary.get_data_table_row_struct(table).get_name()))()
    except Exception:
        row = None
    for column in dict.fromkeys(c for _, c, _ in cells) if row else ():
        try:
            starts = row.get_editor_property(_own_name(row, column))
            if type(starts) is str:
                said.add(column)
            if _is_enum(starts):
                choices[column] = list(dict.fromkeys(t for _, c, t in cells if c == column))
        except Exception:
            continue
    said -= {c for _, c, text in cells if re.match(r"/\w+/|\w+'", text)}  # a text that holds an address
    out = []
    for r, c, text in cells:
        value = Choice(text) if c in choices else _words(text) if c in said or _KEYED.fullmatch(text) else _cell_value(text)
        if c in choices:
            value.options = choices[c]
        out.append((r, c, value))
    return out


_READ = {}  # the table that was read last: asked for one cell after another, a table of thousands of rows is read once


def _cell(table, path):
    """(row, column, value) of the cell that an address names, or None."""
    name, now = table.get_path_name(), time.monotonic()
    if _READ.get("name") != name or now - _READ["at"] > 0.5:
        cells = {}
        for r, c, v in table_values(table):
            cells.setdefault((_bare(r), _bare(c)), (r, c, v))
        _READ.update(name=name, at=time.monotonic(), cells=cells)
    return _READ["cells"].get(tuple(_bare(p) for p in path))


def set_cells(table, cells):
    """cells: {(row, column): value}. Unreal's Python can only fill a whole table, so this writes it out, changes these and fills it again."""
    if _playing():  # filling it throws its rows away, and a game may hold on to one
        raise ValueError("stop the game first: it may hold on to a row of this table")
    _READ.clear()
    lib = unreal.DataTableFunctionLibrary
    text = lib.export_data_table_to_json_string(table)
    rows = json.loads(text) if text else []
    for (row, column), value in cells.items():
        it = next((r for r in rows if r.get("Name") == row), None)
        key = next((k for k in it or () if k != "Name" and _bare(k) == _bare(column)), None)
        if key is None:
            raise ValueError(f"{table.get_name()} has no {row}.{column}")
        if isinstance(value, (unreal.LinearColor, unreal.Color)):
            now = it[key]
            value = {k: getattr(value, k.lower()) for k in now} if isinstance(now, dict) else "(R=%s,G=%s,B=%s,A=%s)" % (value.r, value.g, value.b, value.a)
        elif isinstance(value, Words):
            value = value.whole()
        it[key] = value
    if not lib.fill_data_table_from_json_string(table, json.dumps(rows)):
        raise ValueError(f"Unreal could not fill {table.get_name()} again")


def _text_names(text):
    """The names at the first level of a struct's text: (Damage=2.0,Kick=(X=1.0),Says="a, b=c") has Damage, Kick and Says."""
    flat, deep = "", 0
    for piece in re.findall(r'"(?:[^"\\]|\\.)*"|[()]|[^"()]+', text):
        deep -= piece == ")"
        flat += piece if deep == 1 and piece not in "()" and piece[0] != '"' else ""
        deep += piece == "("
    return re.findall(r"(?:^|,)\s*(\w+)=", flat)


def made_names(struct):
    """{ a name as people gave it: as Unreal has it inside } of a struct that was made in the editor, which Python knows only as a struct.
    Unreal adds a number and an id to each: Damage is Damage_2_01A2CE4E51F17166A078914FC2DF9F51, and it is only found by that."""
    out = {}
    try:
        for whole in _text_names(struct.export_text() or ""):
            made = re.fullmatch(r"(MemberVar_\d+|.+(?=_\d+_))(?:_\d+)?_[0-9A-F]{32}", whole)  # MemberVar_0 is one that nobody has named yet
            short = made.group(1) if made else whole
            out[whole if short in out else short] = whole
    except Exception:
        pass
    return out


def _own_name(obj, name):
    """A property as this object knows it: Unreal's Python has max_walk_speed for its own, and MaxAmmo as it is for a Blueprint's."""
    if type(obj) is unreal.StructBase:
        for short, whole in made_names(obj).items():
            if _bare(name) in (_bare(short), _bare(whole)):
                return whole
    for n in dict.fromkeys((_snake(name), name, name.replace("_", " "))):
        try:
            obj.get_editor_property(n)
            return n
        except Exception:
            continue
    return _snake(name)


def _is_list(value):
    return isinstance(value, getattr(unreal, "Array", ()))


def _is_map(value):
    return isinstance(value, getattr(unreal, "Map", ()))


def key_text(key):
    """What an entry of a map is called: its text, the name of a choice, a gameplay tag as people write it (Damage.Fire)."""
    if _is_enum(key):
        return key.name
    if isinstance(key, unreal.StructBase):
        try:
            return str(key.get_editor_property("tag_name"))
        except Exception:
            return str(key.export_text())
    return str(key.get_name()) if isinstance(key, unreal.Object) else str(key)


def _entry(map_, name):
    """The key in this map that an address means: /Game/Weapons/DA_Rifle.DamageByType.Damage_Fire"""
    for key in map_.keys():
        if _bare(key_text(key)) == _bare(name):
            return key
    raise ValueError(f"nothing in it is called {name}")


# A curve inside an asset (FRuntimeFloatCurve). Unreal's Python knows the struct and not its points, but it writes the whole struct as
# a text and reads it back: (EditorCurveData=(Keys=((InterpMode=RCIM_Cubic,…,Time=0.0,Value=1.0,ArriveTangent=0.0,…),(…)),…),ExternalCurve=None)

def _is_curve(value):
    return isinstance(value, getattr(unreal, "RuntimeFloatCurve", ()))


def _inside(text, start):
    """(from, to) of what is in the bracket that opens at start."""
    deep, quoted = 0, False
    for i in range(start, len(text)):
        c = text[i]
        if c == '"' and text[i - 1] != "\\":
            quoted = not quoted
        elif not quoted and c in "()":
            deep += 1 if c == "(" else -1
            if not deep:
                return start + 1, i
    raise ValueError("the curve can't be read")


def curve_points(curve):
    """(the curve as text, [{ at: (from, to) in it, Time, Value, …}]). A curve that comes from an asset of its own has no points here."""
    text = curve.export_text()
    own = re.search(r"ExternalCurve=([^,()]*)", text)
    begin = re.search(r"\bKeys=\(", text)
    if not begin or (own and own.group(1).strip("\"' ") not in ("", "None")):
        return text, []
    at, end = _inside(text, begin.end() - 1)
    out = []
    while at < end:
        if text[at] != "(":
            at += 1
            continue
        a, b = _inside(text, at)
        fields = dict(re.findall(r"(\w+)=([^,()]*)", text[a:b]))
        out.append(dict(fields, at=(a, b), Time=float(fields.get("Time") or 0), Value=float(fields.get("Value") or 0)))
        at = b + 1
    return text, out


def _slopes(points):
    """The tangents that Unreal sets by itself, for the points as they are now. (arrive, leave) for each, or None where a person set them.

    Unreal does this when somebody moves a point in its own editor, and not when a curve is filled from a text."""
    out = []
    for i, p in enumerate(points):
        mode = p.get("TangentMode", "RCTM_Auto")
        if p.get("InterpMode") != "RCIM_Cubic" or mode not in ("RCTM_Auto", "RCTM_SmartAuto"):
            out.append(None)
            continue
        slope = 0.0
        if 0 < i < len(points) - 1:
            a, b = points[i - 1], points[i + 1]
            if b["Time"] > a["Time"]:
                slope = (b["Value"] - a["Value"]) / (b["Time"] - a["Time"])
            if mode == "RCTM_SmartAuto" and (p["Value"] - a["Value"]) * (b["Value"] - p["Value"]) <= 0:
                slope = 0.0  # a smart one is flat where the curve turns, so that it never goes past the point
        out.append((slope, slope))
    return out


def set_point(curve, number, value):
    """Moves one point of a curve up or down."""
    text, points = curve_points(curve)
    points[number]["Value"] = float(value)
    for p, slope in reversed(list(zip(points, _slopes(points)))):
        a, b = p["at"]
        key = text[a:b]
        for name, now in [("Value", p["Value"])] + ([("ArriveTangent", slope[0]), ("LeaveTangent", slope[1])] if slope else []):
            key, there = re.subn(r"(^|,)%s=[^,()]*" % name, lambda m: "%s%s=%f" % (m.group(1), name, now), key, count=1)
            key += "" if there else "%s%s=%f" % ("," if key else "", name, now)
        text = text[:a] + key + text[b:]
    if curve.import_text(text) is False:
        raise ValueError("Unreal did not take the curve")


def _get(obj, name):
    """A property, or a point of a curve, or the item with this number in a list: /Game/Weapons/DA_Rifle.Falloff.2, counted from 0 as in the Details panel."""
    if _is_list(obj):
        if not str(name).isdigit() or int(name) >= len(obj):
            raise ValueError(f"the list has no item {name}")
        return obj[int(name)]
    if _is_map(obj):
        return obj[_entry(obj, name)]
    if _is_curve(obj) and str(name).isdigit():
        points = curve_points(obj)[1]
        if int(name) >= len(points):
            raise ValueError(f"the curve has no point {name}")
        return points[int(name)]["Value"]
    return obj.get_editor_property(_own_name(obj, name))


def _put(obj, name, value, *how):
    if _is_list(obj):
        obj[int(name)] = value
    elif _is_map(obj):
        obj[_entry(obj, name)] = value
    elif _is_curve(obj) and str(name).isdigit():
        set_point(obj, int(name), value)
    else:
        obj.set_editor_property(_own_name(obj, name), value, *how)


def _set_path(obj, path, text):
    """Sets obj.a.b.c = text. Structs and lists come back as copies, so each level is written back on the way out."""
    name = path[0]
    current = _get(obj, name)
    if len(path) == 1:
        new = _convert(text, current)
        _put(obj, name, new)
        return current
    old = _set_path(current, path[1:], text)
    if not _kind(current, "Object"):  # a part of a Blueprint is no copy: it is the thing itself
        _put(obj, name, current)
    return old


def apply_values(values, save=True, transaction="Apply review feedback"):
    """values: {"/Game/FX/DA_Campfire.Flame.Rate": "120", ...}. Returns the old values as text."""
    old = {}
    _READ.clear()
    with unreal.ScopedEditorTransaction(transaction):
        touched, tables = {}, {}
        for src, text in values.items():
            asset_path, _ = _split_src(src)
            path = src[len(asset_path) + 1:].split(".") if len(src) > len(asset_path) else []
            asset = touched.get(asset_path) or _loaded(asset_path)
            if not asset or not path:
                unreal.log_warning(f"Review Kit: nothing at {src}")
                continue
            asset.modify()
            try:
                if _kind(asset, "DataTable"):
                    cell = _cell(asset, path)
                    if not cell:
                        raise ValueError("the table has no such row and column")
                    tables.setdefault(asset_path, (asset, {}))[1][cell[:2]] = _convert(str(text), cell[2])
                    prev = cell[2]
                else:
                    holder, rest = _starts(asset, path)
                    if holder is not asset:
                        holder.modify()
                    prev = _set_path(holder, rest, text)
                old[src] = _text(prev)
                touched[asset_path] = asset
            except Exception as e:  # a wrong field name or type: report it and go on
                unreal.log_warning(f"Review Kit: could not set {src} to {text}: {e}")
        for asset_path, (table, cells) in tables.items():  # all of a table's cells at once
            try:
                set_cells(table, cells)
            except Exception as e:
                unreal.log_warning(f"Review Kit: could not fill {asset_path}: {e}")
                for src in [s for s in old if s.startswith(asset_path + ".")]:
                    del old[src]
        if save:
            for asset_path in touched:
                unreal.EditorAssetLibrary.save_asset(asset_path, only_if_is_dirty=True)
    return old


class _Values(dict):
    """{src: value} that remembers a field given two different values (the later one is kept, and the result names it)."""

    def __init__(self):
        super().__init__()
        self.twice = []

    def put(self, src, value):
        if src in self and str(self[src]) != str(value):
            self.twice.append(f"{src.rsplit('/', 1)[-1]} ({self[src]} then {value})")
        self[src] = value


def parse_apply_line(text):
    """The digest's APPLY line -> (review, option, {src: value}, [token=value without a src]).

    "APPLY b: /Game/FX/DA_X.Flame.Rate=120; .Flame.SizeEnd=3" - an entry that starts with "." (or "#", Unity's form)
    is in the asset of the entry before it.
    """
    review = next((l.split()[1] for l in text.splitlines() if l.startswith("REVIEW ") and len(l.split()) > 1), None)
    line = next((l.strip() for l in text.splitlines() if l.strip().startswith("APPLY ")), None)
    m = re.match(r"^APPLY (\S+): (.*)$", line or "")
    if not m:
        return review, None, _Values(), []
    values, loose, asset = _Values(), [], None
    for raw in m.group(2).split("; "):
        key, eq, value = raw.partition("=")
        if not eq or not key:
            continue
        if key[0] in ".#" and asset:
            key = asset + key
        if key.startswith("/"):
            asset = key.split("#")[0] if "#" in key else _split_src(key)[0]
            values.put(key, value)
        elif "#" in key:
            asset = key.split("#")[0]
            values.put(key, value)
        else:
            loose.append(raw)
    return review, m.group(1), values, loose


def _feedback_values(feedback):
    """Any form of feedback -> (review, option, {src: value}, [loose])."""
    if isinstance(feedback, str):
        text = feedback.strip()
        if text.endswith(".json") and "\n" not in text:
            with open(text, encoding="utf-8") as f:
                text = f.read()
        try:
            feedback = json.loads(text)
        except ValueError:
            return parse_apply_line(text)
    block = feedback.get("apply") if "apply" in feedback else feedback if "set" in feedback else {}
    values, loose = _Values(), []
    for item in (block or {}).get("set", []):
        if item.get("src"):
            values.put(item["src"], item["value"])
        else:
            loose.append(f"{item.get('token')}={item.get('value')}")
    if not values and feedback.get("digest"):
        return parse_apply_line(feedback["digest"])
    return feedback.get("review"), (block or {}).get("option"), values, loose


def apply_feedback(feedback):
    """feedback: the JSON the review page saved (text, dict or .json path), its "apply" block, or the digest text."""
    review, option, values, loose = _feedback_values(feedback)
    for item in loose:
        unreal.log(f"Review Kit: {item} has no ~src, left for you or the agent")
    if not values:
        unreal.log("Review Kit: this feedback has no pick with values to apply")
        return {}
    for item in values.twice:
        unreal.log_warning(f"Review Kit: two values for one field, the later one written: {item}")
    old = apply_values(values)
    unreal.log(f"Review Kit: applied option {option} of {review}: {len(values)} values")
    return old


# ---------- capture ----------

def capture(filename, width=1280, height=720):
    """A high resolution screenshot of the active level viewport (it lands a moment later, on the next frame)."""
    unreal.AutomationLibrary.take_high_res_screenshot(width, height, filename)


def capture_variants(options, out_dir, width=1280, height=720):
    """options: {"today": {src: value}, "a": {...}}. Captures each option to out_dir/<id>.png.

    The screenshot is taken on a later frame, so values are put back only after every capture is queued:
    call restore(old) yourself once the files exist (or just undo the transaction).
    """
    olds = []
    for option_id, values in options.items():
        olds.append(apply_values(values, save=False, transaction=f"Review capture {option_id}"))
        capture(f"{out_dir}/{option_id}.png", width, height)
    return olds


def restore(old):
    apply_values(old, save=False, transaction="Review capture restore")


# ---------- commands: inbox (editor open) and command line (editor closed) ----------

_JOBS = []        # running commands that span frames (captures)
_INBOX = {}       # root, handle, last poll


def _root():
    return _INBOX.get("root") or unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())


def _abs(path):
    return path if os.path.isabs(path) else os.path.join(_root(), path)


def _cmd_apply(cmd):
    fb = cmd.get("feedback")
    if fb is None and cmd.get("file"):
        with open(_abs(cmd["file"]), encoding="utf-8") as f:
            fb = f.read()
    review, option, values, loose = _feedback_values(fb if fb is not None else {})
    if not values:
        return {"ok": False, "error": "no values with a ~path to apply" + (f" (no path: {', '.join(loose)})" if loose else
                                                                         ". The developer has to pick an option on the page.")}
    if cmd.get("confirm", True) and not _confirm(review, option, values):
        return {"ok": False, "error": "the developer cancelled the apply in the editor"}
    old = apply_values(values)
    applied = [{"src": k, "was": old[k], "now": values[k]} for k in values if k in old]
    skipped = [{"src": k, "why": "no such asset or field, or the value doesn't fit its type"} for k in values if k not in old]
    result = {"ok": True, "summary": f"applied option {option} of {review}: {len(applied)} values, {len(skipped)} skipped",
              "applied": applied, "skipped": skipped + [{"token": t, "why": "no ~path"} for t in loose]}
    if values.twice:
        result["summary"] += ". Two values for one field, the later one written: " + ", ".join(values.twice)
        result["twice"] = values.twice
    return result


def _confirm(review, option, values):
    """Asks the developer in the editor before writing (skipped on the command line, where they already said yes)."""
    lines = "\n".join(f"{k.rsplit('/', 1)[-1]} = {v}" for k, v in list(values.items())[:12])
    more = f"\n...and {len(values) - 12} more" if len(values) > 12 else ""
    text = f"Write option {option}{f' of {review}' if review else ''} into the project?\n\n{lines}{more}\n\nOne undo puts it all back."
    try:
        answer = unreal.EditorDialog.show_message("Apply review feedback", text, unreal.AppMsgType.YES_NO)
        return answer == unreal.AppReturnType.YES
    except Exception:  # no dialog available: the agent was told to apply only after the developer's yes
        return True


def _cmd_export(cmd):
    fields = cmd.get("fields") or {}
    if isinstance(fields, list):
        fields = {f: None for f in fields}
    fields = {k: (tuple(v) if v else None) for k, v in fields.items()}
    tokens = json.loads(export_tokens(cmd["target"], fields, cmd.get("prefix", ""), cmd.get("group")))
    return {"ok": True, "summary": f"{len(tokens)} tokens from {cmd['target']}", "tokens": tokens}


def _capture_job(cmd, answer):
    """A generator, one step per editor frame: apply an option, ask for the shot, wait for the file, put values back."""
    out = _abs(cmd.get("out", "ReviewKit/captures"))
    os.makedirs(out, exist_ok=True)
    w, h = int(cmd.get("width", 1280)), int(cmd.get("height", 720))
    files, failed = [], []
    for option_id, values in (cmd.get("options") or {"today": {}}).items():
        old = apply_values(values or {}, save=False, transaction=f"Review capture {option_id}") if values else {}
        path = os.path.join(out, f"{option_id}.png")
        if os.path.exists(path):
            os.remove(path)
        yield  # let the change reach the viewport
        capture(path, w, h)
        waited = 0
        while not os.path.exists(path) and waited < 300:
            waited += 1
            yield
        if old:
            restore(old)
        (files if os.path.exists(path) else failed).append(path)
    answer({"ok": not failed, "summary": f"{len(files)} captures in {out}", "files": files,
            **({"error": "no file for " + ", ".join(failed)} if failed else {})})


def run_command(cmd, answer=None):
    """cmd: {"cmd": "ping" | "export" | "capture" | "apply", ...}. Returns the answer, or None for a capture,
    which answers later through answer(result) once its files exist (the editor has to keep running)."""
    name = cmd.get("cmd")
    try:
        if name == "ping":
            return {"ok": True, "summary": "pong", "unreal": unreal.SystemLibrary.get_engine_version(), "root": _root()}
        if name == "export":
            return _cmd_export(cmd)
        if name == "apply":
            return _cmd_apply(cmd)
        if name == "capture":
            if answer is None:
                return {"ok": False, "error": "capture needs the editor running: use the inbox (start_inbox())"}
            _JOBS.append(_capture_job(cmd, answer))
            return None
        return {"ok": False, "error": f"unknown cmd {name!r}: use ping, export, capture or apply"}
    except Exception as e:  # report it, never crash the editor's tick
        return {"ok": False, "error": f"{type(e).__name__}: {e}"}


def _allowed(ask=False):
    """Whether programs may use this editor through the inbox. Each person says so once for each project, on their own computer:
    the folder can come to everybody with source control, a yes can't. The studio can end it for all ("off": ["agents"])."""
    try:
        with open(os.path.join(_root(), "ReviewKit", "settings.json"), encoding="utf-8-sig") as f:
            if "agents" in (json.load(f).get("off") or []):
                return False
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    file = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir()), "ReviewKit", "agents.json")
    try:
        with open(file, encoding="utf-8") as f:
            return json.load(f).get("allowed") is True
    except (OSError, ValueError, AttributeError):
        pass
    if not ask or unreal.SystemLibrary.is_unattended():
        return False
    text = ("A program on this computer, such as an AI agent, wants to use this editor for reviews in this project.\n\nIt could read values of assets and take pictures "
            "of the viewport. It writes nothing into the project before you say yes to the exact values, each time.\n\nAllow it?")
    try:
        yes = unreal.EditorDialog.show_message("Review Kit", text, unreal.AppMsgType.YES_NO) == unreal.AppReturnType.YES
    except Exception:  # nobody can be asked
        return False
    allow(yes)
    return yes


def allow(yes=True):
    """Remembers the answer for this project on this computer."""
    _write(os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir()), "ReviewKit", "agents.json"), {"allowed": bool(yes)})


def _from_inbox(cmd):
    """A command as the inbox may run it: it always asks before it writes, and its pictures stay in the project."""
    if not _allowed(ask=True):
        return None, "the developer hasn't allowed programs to use this editor. They can, with Tools > Feedback and Pages > Let programs use this editor"
    root, out = (os.path.normcase(os.path.realpath(p)) for p in (_root(), _abs(str(cmd.get("out") or "ReviewKit/captures"))))
    if not out.startswith(os.path.join(root, "")):
        return None, "captures can only go into the project's folder"
    if any(not re.fullmatch(r"[\w-]{1,80}", str(k)) for k in cmd.get("options") or {}):
        return None, "an option's id can have letters, digits, - and _"
    return dict(cmd, confirm=True), None


def _write(path, result):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1)
    os.replace(tmp, path)


def _tick(_delta=0.0):
    for job in list(_JOBS):
        try:
            next(job)
        except StopIteration:
            _JOBS.remove(job)
        except Exception as e:
            _JOBS.remove(job)
            unreal.log_warning(f"Review Kit: capture failed: {e}")
    now = time.time()
    if now - _INBOX.get("polled", 0) < 0.5:
        return
    _INBOX["polled"] = now
    inbox, outbox = os.path.join(_root(), "ReviewKit", "inbox"), os.path.join(_root(), "ReviewKit", "outbox")
    if not os.path.isdir(inbox):
        return
    for name in sorted(os.listdir(inbox)):
        if not name.endswith(".json"):
            continue
        src = os.path.join(inbox, name)
        try:
            with open(src, encoding="utf-8") as f:
                cmd = json.load(f)
        except ValueError:
            continue  # half written: next poll
        os.remove(src)
        target = os.path.join(outbox, name)
        cmd, wrong = _from_inbox(cmd if isinstance(cmd, dict) else {})
        result = {"ok": False, "error": wrong} if wrong else run_command(cmd, lambda r, target=target: _write(target, r))
        if result is not None:
            _write(target, result)
        unreal.log(f"Review Kit: {name} -> {(result or {}).get('summary') or (result or {}).get('error') or 'capturing'}")


def start_inbox(root=None, create=True):
    """Answers ReviewKit/inbox/<name>.json in ReviewKit/outbox/<name>.json about every half second.

    create=False (what the BetterArtifacts plugin does at editor start) leaves the folder alone: the inbox
    only answers once an agent or the review tools make ReviewKit/inbox, and costs nothing until then. The first
    command asks the developer whether programs may use this editor. With create, they said so by calling this.
    """
    stop_inbox()
    if root:
        _INBOX["root"] = root
    inbox = os.path.join(_root(), "ReviewKit", "inbox")
    if create:
        os.makedirs(inbox, exist_ok=True)
        allow()
    _INBOX["handle"] = unreal.register_slate_post_tick_callback(_tick)
    unreal.log(f"Review Kit: inbox {'open' if os.path.isdir(inbox) else 'waiting for the folder'} at {inbox}")


def apply_from_menu(feedback):
    """The plugin's Tools menu: apply pasted or loaded feedback after the developer's yes, and say how it went."""
    result = _cmd_apply({"feedback": feedback, "confirm": True})
    text = result.get("summary") or result.get("error")
    for item in result.get("skipped", []):
        text += f"\nskipped {item.get('src') or item.get('token')}: {item['why']}"
    unreal.log(f"Review Kit: {text}")
    try:
        unreal.EditorDialog.show_message("Review Kit", text, unreal.AppMsgType.OK)
    except Exception:  # no dialog: the log has it
        pass
    return result


def stop_inbox():
    if _INBOX.get("handle") is not None:
        unreal.unregister_slate_post_tick_callback(_INBOX.pop("handle"))


def main(argv=None):
    """Command line: --command cmd.json --result result.json (or REVIEW_KIT_COMMAND / REVIEW_KIT_RESULT)."""
    argv = list(sys.argv[1:] if argv is None else argv)
    get = lambda flag, env: argv[argv.index(flag) + 1] if flag in argv[:-1] else os.environ.get(env)
    cmd_file, result_file = get("--command", "REVIEW_KIT_COMMAND"), get("--result", "REVIEW_KIT_RESULT")
    if not cmd_file:
        return None
    with open(_abs(cmd_file), encoding="utf-8") as f:
        cmd = json.load(f)
    cmd.setdefault("confirm", False)  # no editor window to ask in: only run this after the developer's yes
    result = run_command(cmd)
    _write(_abs(result_file or "ReviewKit/result.json"), result)
    return result


if __name__ == "__main__":
    main()
