# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What one review is about: the effect, animation, model, material, sound, texture or interface screen, its frames, cameras and values, and the page made from them.

Plain Python with nothing of an engine in it, so it can be tested anywhere.
"""
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
FORMAT = "betterartifacts.review/1.3"
ENGINE = {"name": "The editor", "example": "/Game/Weapons/DA_Trail.Speed"}  # engine.use() puts in what it is called, and how the address of a value looks
KINDS = ("float", "int", "bool", "color", "vec3", "text", "choice")
AXES = ("x", "y", "z")
MOST_TEXT = 2000
MOST_CHOICES = 60
STAGE = (1920, 1080)
WHICH = {
    "effect": "Which of these effects reads best? Step through them, change the camera, and mark what feels wrong.",
    "animation": "Which of these animations reads best? Step through them frame by frame, change the camera, and mark what feels wrong.",
    "model": "Which of these models looks right? Turn them, change the camera, and mark what feels wrong.",
    "material": "Which of these materials looks right? Turn them, try other values, and mark what feels wrong.",
    "sound": "Which of these sounds fits best? Press Match loudness before you compare, and mark on the waveform what bothers you.",
    "screen": "Which of these screens reads best? Look at each on every size of screen, step through its animations, and mark what should change.",
    "picture": "Which of these textures is right? Zoom in, lay one over the other, and mark what should change.",
}
OWN = {"material": "Material.", "sound": "Sound.", "screen": "Screen.", "animation": "Moment."}  # what the names of its own values start with; for the rest that is "User."
FLAT = ("sound", "picture")  # what is not in the level: the page has the sound or the picture itself
SOURCES = ("effect", "sequence", "game", "animation", "model", "material", "screen", "level", "data") + FLAT
GROUPS = {"material": "Material", "sound": "Sound", "screen": "Screen", "animation": "When_it_comes"}  # what the page calls its values
PLACED = "placed for you"  # what a camera is from that nobody put there
VOLUME, PITCH, WAVE = "Sound.Volume", "Sound.Pitch", "snd"
ASKS = {
    "effect": ("Does this effect read well? Step through it, change the camera, try other values, and mark what feels wrong.", "The effect as it is in the project now."),
    "sequence": ("Does this sequence read well? Step through it, change the camera, and mark what feels wrong.", "The sequence as it is in the project now."),
    "level": ("Does this level read well? Look through its cameras, and mark what should change.", "The level as it is open now."),
    "animation": ("Does this animation read well? Step through it frame by frame, change the camera, and mark what feels wrong.", "The animation as it is in the project now."),
    "model": ("Does this model look right? Turn it, change the camera, and mark what feels wrong.", "The model as it is in the project now."),
    "material": ("Does this material look right? Turn it, try other values, and mark what feels wrong.", "The material as it is in the project now."),
    "sound": ("Does this sound fit? Play it, try it louder or higher, and mark on the waveform what bothers you.", "The sound as it is in the project now."),
    "screen": ("Does this screen read well? Look at it on every size of screen, step through its animations, and mark what should change.", "The screen as it is in the project now."),
    "data": ("Do these values feel right? Play with them, change them, and say which version is the one.", "The values as they are in the project now."),
    "picture": ("Is this texture right? Zoom in, and mark what should change.", "The texture as it is in the project now."),
}


class Problem(Exception):
    """A sentence for the person at the editor."""


def slug(text, most=40):
    out = re.sub(r"[^a-z0-9]+", "-", re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", str(text)).lower()).strip("-")
    return out[:most].strip("-") or "effect"


def short(name):
    """User.TrailWidth -> TrailWidth; Material.Tint -> Tint; /Game/FX/DA_Trail.Speed -> Speed; Assets/FX/Trail.asset#speed -> speed"""
    if effect_name(name):
        return re.sub(r"^(User|Material|Sound|Screen|Moment)\.", "", name, flags=re.I)
    if "#" in name:
        return re.sub(r"^(resource|[\w/ ]*):", "", name.split("#", 1)[1])
    return name.rsplit("/", 1)[-1].split(".", 1)[-1]


def words(name):
    """TrailWidth -> Trail width"""
    text = re.sub(r"[_\-.]+", " ", re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", name)).strip()
    return text[:1].upper() + text[1:].lower() if text else name


def number(value, otherwise=0.0):
    try:
        out = float(value)
    except (TypeError, ValueError):
        return otherwise
    return out if math.isfinite(out) else otherwise


def plain(value):
    """1.50 -> 1.5, 3.0 -> 3: how a number is written in the page"""
    text = ("%.6f" % number(value)).rstrip("0").rstrip(".")
    return "0" if text in ("", "-0") else text


def hex_color(value, otherwise="#ffffff"):
    text = str(value or "").strip()
    if re.fullmatch(r"#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?", text):  # the page has no use for how see-through it is
        return text[:7].lower()
    if re.fullmatch(r"#[0-9a-fA-F]{3}", text):
        return "#" + "".join(c * 2 for c in text[1:]).lower()
    return otherwise


def three(value):
    """'1, 0, 0' or [1, 0, 0] -> three numbers"""
    parts = value if isinstance(value, (list, tuple)) else re.split(r"[,;\s]+", str(value or "").strip())
    parts = [number(p) for p in list(parts)[:3] if str(p) != ""]
    return parts + [0.0] * (3 - len(parts))


def effect_name(name):
    """Whether a value is one of the effect's own (User.Width), not a property of another asset by its address"""
    return "/" not in name and "#" not in name


def full_name(name, own=None):
    """What a person typed, by its whole name: Width -> User.Width. own: what the names start with here, if it is known. Raises Problem with what to change."""
    name = str(name or "").strip()
    if not effect_name(name):
        if "#" not in name and ("." not in name.rsplit("/", 1)[-1] or "#" in ENGINE["example"]):
            raise Problem("%s names an asset but no property. Write it like %s" % (name, ENGINE["example"]))
        return name
    name = re.sub(r"\s+", " ", name)
    if not re.fullmatch(r"[\w. \-]+", name):
        raise Problem("%s is not a value's name. Copy it from the parameters in %s" % (name or "An empty name", ENGINE["name"]))
    if not own and re.match(r"(user|material|sound|screen|moment)\.", name, flags=re.I):
        return name
    own = own or "User."
    return name if name.lower().startswith(own.lower()) else own + name


def file_of(address):
    """The asset in the address of a value: /Game/FX/DA_Trail.Width -> /Game/FX/DA_Trail, Assets/Trail.asset#width -> Assets/Trail.asset"""
    if "#" in address:
        return address.split("#")[0]
    head, _, last = address.rpartition("/")
    return "%s/%s" % (head, last.split(".")[0])


def usual_range(kind, value):
    """From nothing to three times today, which is a start: a person can narrow it."""
    if kind == "vec3":
        most = max([abs(n) for n in value] + [1.0])
        return -most, most
    return min(0.0, value * 2), max(1.0, abs(value) * 3) if value else 1.0


def clean_value(v):
    """One value with its kind and today's value known: { name, kind, value, min, max, on }. Raises Problem with what to change."""
    name, kind, now = full_name(v.get("name")), v.get("kind"), v.get("value")
    if kind not in KINDS:
        raise Problem("%s has no value called %s" % (ENGINE["name"], short(name)))
    out = {"name": name, "kind": kind, "on": v.get("on", True) is not False}
    if kind == "color":
        out["value"] = hex_color(now)
    elif kind == "bool":
        out["value"] = now is True or str(now).strip().lower() in ("true", "1", "yes", "on")
    elif kind == "text":
        out["value"] = str("" if now is None else now)[:MOST_TEXT]
    elif kind == "choice":
        out["value"] = str(now)
        out["options"] = [str(x) for x in v.get("options") or []][:MOST_CHOICES]
        if out["value"] not in out["options"]:
            out["options"].insert(0, out["value"])
    else:
        out["value"] = three(now) if kind == "vec3" else int(round(number(now))) if kind == "int" else number(now)
        low, high = usual_range(kind, out["value"])
        lo = number(v.get("min"), low) if v.get("min") is not None else low
        hi = number(v.get("max"), high) if v.get("max") is not None else high
        if hi <= lo:
            raise Problem("%s goes from %s to %s: the highest has to be above the lowest" % (short(name), plain(lo), plain(hi)))
        nums = out["value"] if kind == "vec3" else [out["value"]]
        out["min"], out["max"] = min([lo] + nums), max([hi] + nums)
    if v.get("help"):  # what the project itself says about it
        out["help"] = " ".join(str(v["help"]).split())[:160]
    if v.get("called"):  # where its own name is only a number
        out["called"] = " ".join(str(v["called"]).split())[:40]
    return out


def shown(v):
    if isinstance(v, bool):
        return "on" if v else "off"
    if isinstance(v, (list, tuple)):
        return ", ".join(plain(x) for x in v)
    return plain(v) if isinstance(v, (int, float)) else str(v) if len(str(v)) < 80 else str(v)[:77] + "..."


def new_setup(source, asset, name):
    return {"v": 1, "source": source, "asset": asset, "name": name, "review": slug(name), "round": 1,
            "frames": 60, "fps": 60, "path": None, "cameras": [], "values": [], "seed": 1, "shots": []}


def clean_setup(s, changes, read):
    """The setup with what the form sent put in. read(name) gives a value's (kind, value) in the project, or None. Raises Problem."""
    out = dict(s)
    out["frames"] = max(1, min(600, int(number(changes.get("frames"), s["frames"]))))
    out["fps"] = max(1, min(240, int(number(changes.get("fps"), s["fps"]))))
    p = changes.get("path")
    out["path"] = {"speed": max(0.01, number(p.get("speed"), 400)), "distance": max(0.01, number(p.get("distance"), 40))} if p else None
    values, seen = [], set()
    for v in changes.get("values") or []:
        v = dict(v, name=full_name(v.get("name"), OWN.get(s["source"], "User.")))
        if v["name"].lower() in seen:
            raise Problem("%s is in the list twice" % short(v["name"]))
        seen.add(v["name"].lower())
        if v.get("kind") not in KINDS:
            got = read(v["name"])
            if not got and " " in v["name"]:  # typed with a space that the name doesn't have
                v["name"] = v["name"].replace(" ", "")
                got = read(v["name"])
            if not got:
                raise Problem("There is no value called %s. Copy its name from %s, or write another asset's property like %s" % (short(v["name"]), {"material": "the material's parameters", "screen": "the screen's variables", "sound": "the MetaSound's inputs"}.get(s["source"], "the effect's own parameters"), ENGINE["example"]))
            v["kind"], v["value"] = got[:2]
            if v["kind"] == "choice":
                v["options"] = got[2]
        values.append(clean_value(v))
    out["values"] = values
    cams, ids, was = [], set(), {c["id"] for c in s["cameras"]}
    for c in changes.get("cameras") or []:
        c = dict(c)
        base = c["id"] = c["id"] if c.get("id") in was else slug(c.get("id") or c.get("name"), 24)  # its buttons are called by it
        n = 2
        while c["id"] in ids or c["id"] == "all":
            c["id"] = "%s-%d" % (base, n)
            n += 1
        ids.add(c["id"])
        if s["source"] == "screen" and not c.get("screen"):  # a size that somebody typed
            size = re.fullmatch(r"\s*(\d{3,4})\s*(?:x|×|\*|by|,)\s*(\d{3,4})\s*", str(c.get("name")), re.I)
            if not size:
                raise Problem("%s is not a size of screen. Write it like 2560 x 1440" % (c.get("name") or "An empty line"))
            c["screen"] = [max(240, min(7680, int(n))) for n in size.groups()]
            c["name"] = "%d × %d" % tuple(c["screen"])
            c["id"] = "%d-x-%d" % tuple(c["screen"])
        c["name"] = str(c.get("name") or c["id"])[:24]
        cams.append(c)
    if s["source"] not in FLAT and not any(c.get("on", True) for c in cams):
        raise Problem("Keep at least one camera")
    out["cameras"] = cams
    return out


# ---------- the same review on another computer ----------

NAME = r"[^\W_][\w\-]{0,60}"
ASSET = r"(?:(?:res:/|Assets|Packages)(?:/[\w\-. ]+){1,20}|(?:/[\w\-. ]+){2,20})"  # Godot, Unity, Unreal
MOST_COMPARED = 6
MOST_CAMERAS = 60
MOST_MOMENTS = 60  # marks on the timeline
MOST_ON_SHEET = 400
ACTOR = r"/?\w[\w\-./: ]{1,300}"


def clean_moments(raw):
    """[{ t, label }]: what happens on its way, like a footstep or a shot, for the marks on the timeline. Wherever they come from."""
    out = []
    for x in (raw if isinstance(raw, list) else [])[:MOST_MOMENTS]:
        label = " ".join(str(x.get("label") or "").split())[:40] if isinstance(x, dict) else ""
        if label and isinstance(x.get("t"), (int, float)) and 0 <= x["t"] <= 600:
            out.append({"t": round(float(x["t"]), 4), "label": label})
    return sorted(out, key=lambda x: x["t"])


def compared(s):
    """The assets that are side by side in this review: [{ id, label, asset, about, values }]. None when it is about one."""
    return s.get("compare") or []


def asset_of(s, version):
    """{ id, label, asset, values } of the asset a version shows: the version's own one, or the only one there is."""
    alone = {"id": "", "label": s["name"], "asset": s["asset"], "values": {}}
    return next((x for x in compared(s) if x["id"] == version), (compared(s) or [alone])[0])


def clean_checklist(raw):
    """The points of a checklist as the page takes them: words, or { text, required, for, help, group }."""
    out = []
    for x in raw if isinstance(raw, list) else []:
        x = {"text": x} if isinstance(x, str) else x
        if isinstance(x, dict) and isinstance(x.get("text"), str) and x["text"].strip():
            out.append(dict({"text": x["text"].strip()[:300]}, **{k: x[k][:300] for k in ("for", "help", "group") if isinstance(x.get(k), str)}, **({"required": True} if x.get("required") is True else {})))
    return out[:40]


def for_others(s, view_of):
    """What another editor needs of a review. view_of(camera) says where a camera is now, for one that is an actor in this level."""
    keep = lambda x, names: {k: x[k] for k in names if x.get(k) is not None}
    cams = [dict(keep(c, ("id", "name", "from", "actor", "screen", "stand")), view=view_of(c["id"]) or c.get("view")) for c in cameras_on(s)]
    return dict(keep(s, ("source", "asset", "name", "review", "round", "question", "frames", "fps", "path", "seed", "at", "turn", "scale", "lods", "about", "instead", "mesh", "compare", "media", "sheet", "group", "animations", "checklist", "moment", "moments", "type")), cameras=cams, values=s["values"],
                shots=[keep(x, ("id", "label", "summary", "tokens", "files", "frames", "of", "size", "round", "reference")) for x in s["shots"]])


def camera_from_other(c, sized=False):
    """One camera as another computer wrote it, or None. sized: it is a size of screen."""
    if not isinstance(c, dict) or not isinstance(c.get("id"), str) or not re.fullmatch(NAME, c["id"]) or c["id"] == "all":
        return None
    text = lambda v, most: " ".join(str(v or "").split())[:most]
    v = c.get("view") if isinstance(c.get("view"), dict) else {}
    cam = {"id": c["id"], "name": text(c.get("name"), 24) or c["id"], "from": text(c.get("from"), 60), "on": True,
           "view": dict({"at": three(v.get("at")), "turn": three(v.get("turn"))}, **({"wide": max(1e-3, min(1e9, number(v["wide"], 1.0)))} if v.get("wide") else {"fov": max(1.0, min(170.0, number(v.get("fov"), 90)))}))}
    if re.fullmatch(ACTOR, str(c.get("actor") or "")):
        cam["actor"] = c["actor"]
    if isinstance(c.get("stand"), dict):
        cam["stand"] = {"at": three(c["stand"].get("at")), "turn": three(c["stand"].get("turn"))}
        light = c["stand"].get("light")
        if isinstance(light, dict) and re.fullmatch(r"[a-z]{1,20}", str(light.get("id"))):  # a place that is the same in every level
            cam["stand"]["light"] = {"id": light["id"], "far": max(1.0, number(light.get("far")) or 1.0)}
    if sized:
        wide, high = c["screen"]
        cam["screen"] = [max(240, min(7680, int(number(n, 1080)))) for n in (wide, high)]
    return cam


def from_other(raw):
    """A review as another computer sent it, taken apart and put together again: only what has the right form gets in.
    Its names become files, addresses and parts of a page here. Raises Problem."""
    bad = Problem("The review that came is not one this window can show. Do you both have the same version of BetterArtifacts?")
    text = lambda v, most: " ".join(str(v or "").split())[:most]
    is_name = lambda v: isinstance(v, str) and re.fullmatch(NAME, v)
    if not isinstance(raw, dict) or raw.get("source") not in SOURCES or not re.fullmatch(ASSET, str(raw.get("asset"))) or ".." in raw["asset"] or not is_name(raw.get("review")):
        raise bad
    try:
        s = new_setup(raw["source"], raw["asset"], text(raw.get("name"), 80) or "Effect")
        s.update(review=raw["review"], round=max(1, min(999, int(number(raw.get("round"), 1)))), seed=int(number(raw.get("seed"), 1)), at=three(raw.get("at")), turn=three(raw.get("turn")))
        if raw.get("question"):
            s["question"] = text(raw["question"], 400)
        s["frames"], s["fps"] = max(1, min(600, int(number(raw.get("frames"), 60)))), max(1, min(240, int(number(raw.get("fps"), 60))))
        p = raw.get("path")
        s["path"] = {"speed": max(0.01, number(p.get("speed"), 400)), "distance": max(0.01, number(p.get("distance"), 40))} if isinstance(p, dict) else None
        if raw.get("type"):
            from .extend import clean_type
            s["type"] = clean_type(raw["type"])
            if not s["type"]:
                raise bad
        if raw.get("moment"):
            s["moment"] = max(1, min(4, int(number(raw["moment"], 1))))
        if raw.get("scale"):
            s["scale"] = three(raw["scale"])
        if raw.get("lods"):
            s["lods"] = max(1, min(8, int(number(raw["lods"], 1))))
        if raw.get("about"):
            s["about"] = text(raw["about"], 200)
        if re.fullmatch(ACTOR, str(raw.get("instead") or "")):
            s["instead"] = raw["instead"]
        if re.fullmatch(ASSET, str(raw.get("mesh") or "")) and ".." not in raw["mesh"]:
            s["mesh"] = raw["mesh"]
        if clean_moments(raw.get("moments")):
            s["moments"] = clean_moments(raw["moments"])
        if clean_checklist(raw.get("checklist")):
            s["checklist"] = clean_checklist(raw["checklist"])
        s["animations"] = [str(a) for a in (raw.get("animations") or [])[:24] if re.fullmatch(r"\w{1,60}", str(a))]
        both = []
        for x in (raw.get("compare") or [])[:MOST_COMPARED]:
            if not is_name(x.get("id")) or not re.fullmatch(ASSET, str(x.get("asset"))) or ".." in x["asset"]:
                raise bad
            kept = {full_name(k): t for k, t in dict(x.get("values") or {}).items() if isinstance(t, (int, float, str, bool, list)) and len(str(t)) <= MOST_TEXT}
            both.append(dict({"id": x["id"], "label": text(x.get("label"), 40) or x["id"], "asset": x["asset"], "about": text(x.get("about"), 200), "values": kept}, **({"moments": clean_moments(x["moments"])} if clean_moments(x.get("moments")) else {})))
        if both:
            s["compare"] = both
        if raw.get("sheet"):
            s["sheet"] = [str(a) for a in raw["sheet"][:MOST_ON_SHEET] if re.fullmatch(ASSET, str(a)) and ".." not in str(a)]
        if raw.get("group"):
            s["group"] = [str(a) for a in raw["group"][:40] if re.fullmatch(ASSET, str(a)) and ".." not in str(a)]
        media = {}
        for k, x in dict(raw.get("media") or {}).items():
            if not is_name(k) or not re.fullmatch(NAME + r"\.(wav|png|jpg)", str(x.get("file"))):
                raise bad
            media[k] = {"file": x["file"], "about": text(x.get("about"), 200), "size": [max(1, min(16384, int(number(n, 1)))) for n in (x.get("size") or [])[:2]]}
        if media:
            s["media"] = media
        s["values"] = [clean_value(dict(v)) for v in raw.get("values") or []][:200]
        for c in (raw.get("cameras") or [])[:MOST_CAMERAS]:
            cam = camera_from_other(c, raw["source"] == "screen")
            if not cam:
                raise bad
            s["cameras"].append(cam)
        for x in (raw.get("shots") or [])[:100]:
            files = {k: n for k, n in dict(x.get("files") or {}).items() if re.fullmatch(NAME + r"-\d{3}", str(k)) and re.fullmatch(NAME + r"-\d{3}\.(jpg|png|wav)", str(n))}
            if not re.fullmatch(r"(shot|kept)-\d{1,4}", str(x.get("id"))):
                raise bad
            tokens = {str(k)[:80]: t for k, t in dict(x.get("tokens") or {}).items() if is_name(k) and isinstance(t, (int, float, str, bool)) and len(str(t)) < 100}
            s["shots"].append({"id": x["id"], "label": text(x.get("label"), 60) or x["id"], "summary": text(x.get("summary"), 200), "tokens": tokens, "files": files, "frames": max(1, min(600, int(number(x.get("frames"), 1))))})
            if x["id"].startswith("kept"):
                if x.get("reference") is True:
                    s["shots"][-1]["reference"] = True
                s["shots"][-1].update(kept=True, round=max(0, min(999, int(number(x.get("round"))))), **dict({"of": x["of"]} if is_name(x.get("of")) else {}, **({"size": [max(1, min(16384, int(number(n, 1)))) for n in x["size"][:2]]} if x.get("size") else {})))
    except (TypeError, AttributeError, KeyError, ValueError):
        raise bad from None
    if not s["cameras"] and s["source"] not in FLAT:
        raise bad
    return s


# ---------- the page's values ----------

FLIGHT = ("flight-speed", "flight-distance")


def values_on(s):
    return [v for v in s["values"] if v.get("on", True)]


def tokens_of(s):
    """{ token: spec } for the page, and { token: (value name, axis or None, kind) } for the way back."""
    specs, back, used = {}, {}, set()
    if s["source"] == "sound":  # which recording plays, and the player's own two values
        specs[WAVE] = "sound @Sound"
        used.update((WAVE, WAVE + "-sound"))
    elif s["source"] == "picture":
        specs["shot"] = "image =%s" % media_names(s)[0]
        used.add("shot")

    def put(key, spec, to, says=None):
        if says:
            spec = dict(spec, hint=says) if isinstance(spec, dict) else "%s ?%s" % (spec, says)
        base, n = key, 2
        while key in used:
            key = "%s-%d" % (base, n)
            n += 1
        used.add(key)
        specs[key] = spec
        back[key] = to
    if s.get("path"):
        speed, far = s["path"]["speed"], s["path"]["distance"]
        used.update(FLIGHT)
        specs["flight-speed"] = "%s..%s =%s @Flight :Speed_(m/s) ?How fast it flies along the line. Only this review uses it" % (plain(min(10, speed)), plain(max(1000, speed * 2)), plain(speed))
        specs["flight-distance"] = "m %s..%s =%s @Flight :Distance ?How far it flies. Only this review uses it" % (plain(min(1, far)), plain(max(100, far * 2)), plain(far))
    if s.get("lods", 1) > 1:
        used.add("lod")
        specs["lod"] = "0..%d/1 =0 @Model :Level_of_detail ?0 is as in the game and 1 is the finest. Only this review uses it" % s["lods"]
    if s["source"] == "screen":  # what only this review knows: which animation is on, and what is behind the screen
        used.update(("animation", "behind"))
        if s.get("animations"):
            specs["animation"] = {"type": "select", "options": [{"value": "", "label": "None"}] + [{"value": a, "label": words(a)} for a in s["animations"]], "default": "", "group": "Screen", "label": "Animation", "hint": "Play or step through it. Only this review uses it"}
        specs["behind"] = {"type": "select", "options": [{"value": b, "label": b.capitalize()} for b in ("dark", "gray", "light")], "default": "dark", "group": "Screen", "label": "Behind it", "hint": "In the game, the game is there. Only this review uses it"}
    for v in values_on(s):
        name, kind = v["name"], v["kind"]
        src = re.sub(r"\s", "_", name if not effect_name(name) else "%s.%s" % (s["asset"], name) if s["asset"].startswith("/") else "%s#%s" % (s["asset"], short(name)))
        if name in (VOLUME, PITCH):  # the page's own sound player has these two
            if name == VOLUME:
                put(WAVE + "-gain", "db %s..%s/0.1 =%s @Sound :Volume ~%s" % (plain(math.floor(gain(max(min(0.03, v["value"]), v["min"])))), plain(math.ceil(gain(v["max"]))), gain(v["value"]), src), (name, None, "gain"))
            else:
                put(WAVE + "-rate", "%s..%s/0.01 =%s @Sound :Pitch_and_speed ~%s" % (plain(max(min(0.1, v["value"]), v["min"])), plain(v["max"]), plain(v["value"]), src), (name, None, kind))
            continue
        group = GROUPS.get(s["source"], "Effect") if effect_name(name) else name.rsplit("/", 1)[-1].split(".")[0]
        parts = re.split(r"[.#:]", name.rsplit("/", 1)[-1])
        if s["source"] == "data" and len(parts) > 2 and "#" not in name:  # the row of a table, or the part that it is in
            group = words(parts[-2])
        called = v["called"] if v.get("called") else parts[-1] if s["source"] == "data" else re.sub(r"\.(Text|Percent)$", "", short(name)) if s["source"] == "screen" else short(name)
        key, label = slug(short(name), 48 if s["source"] == "data" else 32), re.sub(r"\s", "_", short(name) if s["source"] == "animation" and effect_name(name) else words(called))
        tail = "@%s :%s ~%s" % (re.sub(r"\s", "_", group), label, src)
        if kind == "color":
            put(key, "color =%s %s" % (v["value"], tail), (name, None, kind), v.get("help"))
        elif kind == "bool":
            put(key, "bool =%s %s" % ("true" if v["value"] else "false", tail), (name, None, kind), v.get("help"))
        elif kind == "text":  # written out, because a text can hold anything the short form has a meaning for
            put(key, {"type": "text", "default": v["value"], "group": group, "label": words(called), "src": src}, (name, None, kind), v.get("help"))
        elif kind == "choice":
            put(key, {"type": "select", "options": [{"value": x, "label": words(x)} for x in v["options"]], "default": v["value"], "group": group, "label": words(called), "src": src}, (name, None, kind), v.get("help"))
        elif kind == "vec3":
            for i, axis in enumerate(AXES):
                put("%s-%s" % (key, axis), "%s..%s =%s @%s :%s_%s ~%s.%s" % (plain(v["min"]), plain(v["max"]), plain(v["value"][i]), re.sub(r"\s", "_", group), label, axis.upper(), src, axis.upper()), (name, i, kind), v.get("help"))
        else:
            step = "/1" if kind == "int" else ""
            put(key, "%s..%s%s =%s %s" % (plain(v["min"]), plain(v["max"]), step, plain(v["value"]), tail), (name, None, kind), v.get("help"))
    return specs, back


def gain(volume):
    """How loud in decibels, as the page has it: 1 -> 0, 0.5 -> -6"""
    return round(20 * math.log10(max(1e-3, number(volume, 1.0))), 1) + 0.0


def same(name, a, b):
    """Whether two values are one: a volume that went to the page in decibels comes back a hair off."""
    return gain(a) == gain(b) if name == VOLUME else a == b


def media_names(s):
    """The versions that have a recording or a picture of their own, in order."""
    return [x["id"] for x in compared(s)] or ["today"]


def tokens_with(s, values):
    """{ value name: value } -> the page's { token: value }, for a shot that came with values of its own."""
    _, back = tokens_of(s)
    out = {}
    for key, (name, axis, kind) in back.items():
        if name in values:
            v = values[name][axis] if axis is not None else values[name]
            out[key] = gain(v) if kind == "gain" else v if kind in ("color", "bool", "text", "choice") else number(plain(v))
    return out


def values_from(s, tokens):
    """The page's { token: value } -> { value name: value in its own kind }, and what only the review knows: a flight, a level of detail."""
    _, back = tokens_of(s)
    out = {v["name"]: (list(v["value"]) if v["kind"] == "vec3" else v["value"]) for v in values_on(s)}
    for key, (name, axis, kind) in back.items():
        if key not in tokens:
            continue
        raw = tokens[key]
        if kind == "color":
            out[name] = hex_color(raw, out[name])
        elif kind == "bool":
            out[name] = raw is True or str(raw).lower() in ("true", "1")
        elif kind == "vec3":
            out[name][axis] = number(raw, out[name][axis])
        elif kind == "text":
            out[name] = str(raw)[:MOST_TEXT]
        elif kind == "choice":
            out[name] = str(raw) if str(raw) in next(v["options"] for v in s["values"] if v["name"] == name) else out[name]
        elif kind == "gain":
            out[name] = round(10 ** (number(raw, gain(out[name])) / 20), 4)
        elif kind == "int":
            out[name] = int(round(number(raw, out[name])))
        else:
            out[name] = number(raw, out[name])
    path = None
    if s.get("path"):
        path = {"speed": max(0.01, number(tokens.get("flight-speed"), s["path"]["speed"])), "distance": max(0.01, number(tokens.get("flight-distance"), s["path"]["distance"]))}
    if s.get("lods", 1) > 1:
        path = {"lod": max(0, min(s["lods"], int(round(number(tokens.get("lod"))))))}
    if s["source"] == "screen":
        path = {"animation": next((a for a in s.get("animations") or [] if a == tokens.get("animation")), ""), "behind": str(tokens.get("behind") or "dark")}
    return out, path


# ---------- names an effect shows in its exported text ----------

def names_in_text(text):
    """The User parameters named in an effect's text export (the T3D form Unreal copies and exports): [name], in order."""
    out, seen = [], set()
    for m in re.finditer(r'Name=(?:"(User\.[^"\r\n]{1,100})"|(User\.\w[\w.]*))', text or ""):  # a name can have spaces in it
        name = m.group(1) or m.group(2)
        if name.lower() not in seen:
            seen.add(name.lower())
            out.append(name)
    return out


# ---------- the page ----------

def _script(value):
    """JSON that can stand inside a <script> element."""
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def _html(text):
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def cameras_on(s):
    return [c for c in s["cameras"] if c.get("on", True)]


def config_of(s, options=None, media=None):
    """media: { version: address } of the recordings or pictures, for a review that isn't in the level."""
    specs, _ = tokens_of(s)
    given = bool(options)
    if not options and compared(s):
        options = [dict({"id": x["id"], "label": x["label"], "summary": x.get("about") or "", "tokens": tokens_with(s, x["values"])}, **({"moments": x["moments"]} if x.get("moments") else {})) for x in compared(s)]
    if s["source"] in FLAT:
        return flat_config(s, specs, options if given or not options else with_kept(s, specs, options), media or {})
    if not options and s["source"] == "game" and s["shots"]:
        options = [{k: x[k] for k in ("id", "label", "summary", "tokens") if x.get(k)} for x in s["shots"]]
    if not given:
        options = with_kept(s, specs, options or [{"id": "today", "label": "Today", "summary": today_words(s)}])
    question = MOMENT if s.get("moment") else ASKS.get(s["source"], ASKS["effect"])[0]
    return dict({"moments": s["moments"]} if s.get("moments") and not compared(s) else {}, **{
        "format": FORMAT, "review": s["review"], "round": s["round"], "title": s["name"],
        "question": s.get("question") or (WHICH[s["source"]] if compared(s) else question),
        "view": "single", "loop": round(s["frames"] / float(s["fps"]), 4) if s["frames"] > 1 else 0, "fps": s["fps"], "screens": "views",
        "stage": {"width": STAGE[0], "height": STAGE[1], "backdrop": "#0b0d12"},
        "theme": {"accent": "#58a6ff", "mode": "dark", "stage": "#0b0d12"},
        "controls": {"sound": False, "move": False},
        "tokens": specs, "options": [dict(o, template="view") for o in options],
    })


MOMENT = "Is this how the game should play here? Step through it, and say what to change."


def today_words(s):
    return ASKS.get(s["source"], ASKS["effect"])[1] + (" %s." % s["about"] if s.get("about") else "")


def with_kept(s, specs, options):
    """The versions with the looks that were kept after them. Only those when the asset itself isn't here."""
    kept = [dict({k: x[k] for k in ("id", "label", "summary") if x.get(k)}, tokens={k: t for k, t in x["tokens"].items() if k in specs}) for x in s["shots"] if x.get("kept")]
    return kept if s.get("absent") and kept else options + kept


def flat_config(s, specs, options, media):
    """The page of a sound or of textures: made by the page's own panels, with nothing from the level."""
    question, today = ASKS[s["source"]]
    media_of = dict({x["id"]: x for x in s["shots"] if x.get("kept")}, **(s.get("media") or {}))
    of = lambda id_: media_of.get(id_) or {}
    out = {"format": FORMAT, "review": s["review"], "round": s["round"], "title": s["name"], "question": s.get("question") or (WHICH[s["source"]] if compared(s) else question),
           "theme": {"accent": "#58a6ff", "mode": "dark", "stage": "#0b0d12"}}
    if s.get("sheet"):
        return dict(out, title="%d textures" % len(s["sheet"]), question=s.get("question") or "Which of these are right? Keep, maybe or no on each, and mark what should change.",
                    set={"ask": "choose", "items": [dict({"image": media.get(k, ""), "file": x.get("asset") or k, "label": x.get("label") or k}, **({"size": x["size"]} if x.get("size") else {})) for k, x in (s.get("media") or {}).items()]})
    options = options or with_kept(s, specs, [{"id": "today", "label": "Today", "tokens": {}}])
    key = WAVE + "-sound" if s["source"] == "sound" else "shot"
    for o in options:
        first = o.get("from") or o["id"]
        o["tokens"] = dict({key: first if s["source"] == "sound" else media.get(first, "")}, **(o.get("tokens") or {}))
        about = ", ".join(t for t in (of(first).get("about"), s.get("about") if not compared(s) else "") if t)
        o["summary"] = o.get("summary") or (about + "." if about else today)
    out.update(tokens=specs, options=[{k: v for k, v in o.items() if k in ("id", "label", "summary", "tokens")} for o in options], columns=1)
    if s["source"] == "sound":
        return dict(out, view="single", loop="auto", stage={"width": 1280, "height": 720}, panels=[{"sound": WAVE, "part": "wave", "title": s["name"]}], data={"sounds": media}, controls={"move": False})
    wide, high = (of(options[0].get("from") or options[0]["id"]).get("size") or [1024, 1024])[:2]
    k = 1600.0 / max(wide, high)
    return dict(out, view="single", stage={"width": max(200, round(wide * k)), "height": max(200, round(high * k))}, panels=[{"image": "{shot}", "part": "picture"}], controls={"sound": False, "move": False})


def views_html(s, logic=(), laid=None):
    """logic: the pages of its graphs, each one more view. laid: how it lies in its texture, which is one too."""
    if s["source"] in FLAT:
        return ""
    cams = cameras_on(s)
    one = lambda c: '<div class="ue-cam" data-part="%s" data-mount="viewport" data-cam="%s"></div>' % (c["id"], c["id"])
    out = ['<section data-screen="%s">%s</section>' % (c["id"], one(c)) for c in cams]
    out += ['<section data-screen="%s"><div class="ue-graph" data-part="%s" data-mount="graph" data-cam="%s"></div></section>' % ((p["id"],) * 3) for p in logic]
    out += ['<section data-screen="%s"><div class="ue-layout" data-part="%s" data-mount="layout"></div></section>' % ((laid["view"],) * 2)] if laid else []
    if 1 < len(cams) <= 9:
        across = 2 if len(cams) <= 4 else 3
        out.append('<section data-screen="all" class="ue-grid" style="grid-template-columns:repeat(%d,1fr)">%s</section>' % (across, "".join(one(c) for c in cams)))
    return '<template data-template="view"><div class="ue">%s</div></template>' % "".join(out)


def file(name):
    """One of the files of the window's pages, with the engine's name in it."""
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return f.read().replace("RK-ENGINE", ENGINE["name"])


def beside(s):
    """The page's names for values that aren't the sound's or the texture's own: { all, and the studio's, which nobody hears }."""
    if s["source"] not in FLAT:
        return None
    theirs = (s.get("type") or {}).get("values") or []
    all_ = {key: name for key, (name, _, _) in tokens_of(s)[1].items() if not effect_name(name)}
    return {"all": list(all_), "silent": [k for k, name in all_.items() if name in theirs or name.startswith("/ReviewExtension/")]} if all_ else None


def page(s, data, options=None):
    """The whole review page as text. data becomes window.RK_WINDOW: live, or the pictures of a saved page."""
    config = dict(config_of(s, options, data.get("media")), **(s.get("extra") or {} if data.get("live") and not data.get("web") else {}))  # what colleagues said in earlier rounds stays in the studio
    if s.get("sounds") and data.get("live") and not data.get("web"):  # the engine plays them, and the page has the button that mutes them
        config["controls"] = dict(config.get("controls") or {}, sound=True)
    if s.get("checklist"):
        config["checklist"] = s["checklist"]
    info = dict({"compare": bool(compared(s)), "name": s["name"], "frames": s["frames"], "fps": s["fps"], "source": s["source"], "flat": s["source"] in FLAT, "moment": bool(s.get("moment")), "sheet": bool(s.get("sheet")),
                 "cameras": [{"id": c["id"], "name": c["name"]} for c in cameras_on(s)] + [{"id": "all", "name": "All"}]}, **data)
    info.update({"beside": beside(s)} if data.get("live") and beside(s) else {})
    info.pop("media", None)  # the page's config has them
    return dress(empty_page(s["name"], config), info, views_html(s, (data.get("graphs") or {}).get("pages") or (), data.get("layout")))


def empty_page(title, config):
    """The kit's own page with this config in it, and nothing of the window's."""
    template = file("template.html")
    if "/*RK-CONFIG*/" not in template or "/*RK-FILES*/" not in template:
        raise Problem("template.html in the plugin's folder is not the empty review page: download the plugin again")
    return template.replace("RK-TITLE", _html(title), 1).replace("/*RK-CONFIG*/", _script(config), 1).replace("/*RK-FILES*/", "{}", 1)


def dress(html, info, inside=""):
    """Any review page with the window's own scripts in it. info becomes window.RK_WINDOW, inside goes into the page."""
    # the older browser first, so it is ready when the kit adds its styles; the picture drawing right after the kit
    link = "<script>\n%s\n</script>\n" % file("link.js") if info.get("live") else ""
    html = html.replace("</head>", "<script>\n%s\n</script>\n%s<style>\n%s\n</style>\n</head>" % (file("older-browser.js"), link, file("window.css")), 1)
    tail = "%s\n<script>window.RK_WINDOW=%s;</script>\n<script>\n%s\n</script>\n%s" % (inside, _script(dict({"engine": ENGINE["name"]}, **info)), file("window.js"), "".join("<script>\n%s\n</script>\n" % file(name) for name, key in (("graph.js", "graphs"), ("layout.js", "layout")) if info.get(key)))
    at = html.rfind("</body>")
    return html[:at] + tail + html[at:] if at >= 0 else html + tail
