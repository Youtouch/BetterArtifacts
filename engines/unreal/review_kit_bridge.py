"""BetterArtifacts review kit: Unreal Engine side (editor Python, Python Editor Script Plugin on).

Moves values between an Unreal project and a review page:
  export_tokens(asset_path, fields)  -> one-line tokens bound back to the asset with ~/Game/...Asset.Field
  capture(file, width, height)        -> a high resolution screenshot of the active viewport
  capture_variants(options, out_dir)  -> applies each option's values, captures, puts the values back
  apply_feedback(feedback_json)       -> writes the developer's pick ("apply" in the feedback JSON) into the assets,
                                         in one undoable transaction, and saves them

Run from the editor's Python console or with:  py "path/to/review_kit_bridge.py"  then call the functions.
Untested outside the BetterArtifacts docs: try the first apply on assets under source control.
"""
import json
import re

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
    return names or [value.name]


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
    asset = unreal.EditorAssetLibrary.load_asset(asset_path)
    if not asset:
        raise ValueError(f"no asset at {asset_path}")
    group = group or asset.get_name()
    out = {}
    for field, rng in fields.items():
        value = asset
        for part in field.split("."):
            value = value.get_editor_property(_snake(part))
        out[prefix + _kebab(field.replace(".", "-"))] = f"{_spec(value, rng)} @{group.replace(' ', '_')} ~{asset_path}.{field}"
    return json.dumps(out, indent=1)


# ---------- apply ----------

def _set_path(obj, path, text):
    """Sets obj.a.b.c = text. Structs come back as copies, so each level is written back on the way out."""
    name = path[0]
    current = obj.get_editor_property(name)
    if len(path) == 1:
        new = _convert(text, current)
        obj.set_editor_property(name, new)
        return current
    old = _set_path(current, path[1:], text)
    obj.set_editor_property(name, current)
    return old


def apply_values(values, save=True, transaction="Apply review feedback"):
    """values: {"/Game/FX/DA_Campfire.Flame.Rate": "120", ...}. Returns the old values as text."""
    old = {}
    with unreal.ScopedEditorTransaction(transaction):
        touched = {}
        for src, text in values.items():
            asset_path, path = _split_src(src)
            asset = touched.get(asset_path) or unreal.EditorAssetLibrary.load_asset(asset_path)
            if not asset or not path:
                unreal.log_warning(f"Review Kit: nothing at {src}")
                continue
            asset.modify()
            try:
                prev = _set_path(asset, path, text)
                old[src] = _text(prev)
                touched[asset_path] = asset
            except Exception as e:  # a wrong field name or type: report it and go on
                unreal.log_warning(f"Review Kit: could not set {src} to {text}: {e}")
        if save:
            for asset_path in touched:
                unreal.EditorAssetLibrary.save_asset(asset_path, only_if_is_dirty=True)
    return old


def apply_feedback(feedback):
    """feedback: the JSON text (or a dict, or a .json file path) that the review page saved. Applies its "apply" list."""
    if isinstance(feedback, str) and feedback.strip().endswith(".json"):
        with open(feedback, encoding="utf-8") as f:
            feedback = json.load(f)
    elif isinstance(feedback, str):
        feedback = json.loads(feedback)
    block = feedback.get("apply") or {}
    values = {}
    for item in block.get("set", []):
        if item.get("src"):
            values[item["src"]] = item["value"]
        else:
            unreal.log(f"Review Kit: {item['token']} = {item['value']} has no ~src, left for you or the agent")
    if not values:
        unreal.log("Review Kit: this feedback has no pick with values to apply")
        return {}
    old = apply_values(values)
    unreal.log(f"Review Kit: applied option {block.get('option')} of {feedback.get('review')}: {len(values)} values")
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
