# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What a studio sets once for everybody: ReviewKit/settings.json in the project, submitted like any other file.

  team      a shared folder for the reviews, instead of the project's own ReviewKit/team
  tracker   the address of a task, with {task} in it
  notify    where a line goes when a review is handed over or answered: a chat's webhook, or env:NAME for a variable that has it
  off       what nobody should use here: "live", "web"
  folders   for a folder of the project: reviewers, checklist, limits, values, screens. The closest folder that says something counts

A mistake in it is said in the window and never stops anybody.
"""
import json
import os
import re
import threading
import urllib.request

import unreal

from review_kit_core import setup as S
from .editor import quiet
from review_kit_core.rounds import TASK

SWITCHES = ("live", "web")
LIMITS = {"triangles": "triangles", "vertices": "vertices", "materials": "materials", "texture": "pixels on its longest side", "seconds": "seconds"}
OF_A_FOLDER = ("reviewers", "checklist", "limits", "values", "screens")

_read = {}  # path -> (its time and size, what is in it, what is wrong with it)


def path():
    from .session import results_folder
    return os.path.join(results_folder(), "settings.json")


def _load():
    file = path()
    try:
        about = os.stat(file)
    except OSError:
        return {}, []
    mark = (about.st_mtime_ns, about.st_size)
    if _read.get(file, (None,))[0] != mark:
        try:
            with open(file, encoding="utf-8-sig") as f:
                raw = json.load(f)
            _read[file] = (mark,) + clean(raw)
        except (OSError, UnicodeDecodeError) as error:
            _read[file] = (mark, {}, ["it can't be read: %s" % error])
        except ValueError as error:
            _read[file] = (mark, {}, ["line %s: %s" % (getattr(error, "lineno", "?"), getattr(error, "msg", error))])
    return _read[file][1:]


def settings():
    return _load()[0]


def wrong():
    """What to tell the person about the file. "" when all is well."""
    bad = _load()[1]
    return "ReviewKit/settings.json: %s%s" % (bad[0], ", and %d more" % (len(bad) - 1) if len(bad) > 1 else "") if bad else ""


def clean(raw):
    """(what can be used, [what is wrong])"""
    if not isinstance(raw, dict):
        return {}, ["it should start with {"]
    out, bad = {}, []
    text = lambda v: isinstance(v, str) and v.strip() != ""
    for k in raw:
        if k not in ("team", "tracker", "notify", "off", "folders", "$schema"):
            bad.append("%s is not a setting" % json.dumps(k))
    for k in ("team", "tracker", "notify"):
        if k in raw and not text(raw[k]):
            bad.append("%s should be a text" % k)
        elif k in raw:
            out[k] = raw[k].strip()
    if "tracker" in out and (not re.match(r"https?://", out["tracker"]) or "{task}" not in out["tracker"]):
        bad.append("tracker should be an address with {task} in it")
        del out["tracker"]
    if "notify" in out and not re.match(r"https?://|env:\w+$", out["notify"]):
        bad.append("notify should be an address, or env: and the name of a variable")
        del out["notify"]
    off = raw.get("off", [])
    if not isinstance(off, list) or any(x not in SWITCHES for x in off):
        bad.append("off can have %s" % " and ".join('"%s"' % x for x in SWITCHES))
    out["off"] = [x for x in off if x in SWITCHES] if isinstance(off, list) else []
    folders = raw.get("folders", {})
    if not isinstance(folders, dict):
        bad.append("folders should be like {\"/Game/FX\": {…}}")
        folders = {}
    out["folders"] = {}
    for name, x in folders.items():
        if not name.startswith("/") or not isinstance(x, dict):
            bad.append("folders: %s should be a folder like /Game/FX with its settings" % json.dumps(name))
            continue
        out["folders"][name.rstrip("/")] = kept = {}
        for k, v in x.items():
            if k not in OF_A_FOLDER:
                bad.append("%s: %s is not a setting" % (name, json.dumps(k)))
            elif k == "limits":
                kept[k] = {n: v[n] for n in v if n in LIMITS and isinstance(v[n], (int, float)) and not isinstance(v[n], bool) and v[n] > 0} if isinstance(v, dict) else {}
                if not isinstance(v, dict) or len(kept[k]) < len(v):
                    bad.append("%s: limits can have %s, each a number" % (name, ", ".join(LIMITS)))
            elif not isinstance(v, list):
                bad.append("%s: %s should be a list, like [\"…\"]" % (name, k))
            elif k == "checklist":
                kept[k] = S.clean_checklist(v)
            else:
                kept[k] = [t.strip() for t in v if text(t)]
    return out, bad


def of(asset, what):
    """What the closest folder of an asset says about something, or None."""
    folders, at = settings().get("folders") or {}, str(asset)
    while "/" in at:
        at = at.rsplit("/", 1)[0]
        if what in folders.get(at or "/", {}):
            return folders[at or "/"][what]
    return None


def off(what):
    return what in (settings().get("off") or [])


def refuse(what, words):
    if off(what):
        raise S.Problem("%s is switched off in this project (ReviewKit/settings.json)." % words)


# ---------- for a review ----------

def dress(setup):
    """The studio's checklist into a review. Looked up every time it opens, so a new one counts at once."""
    items = of(setup["asset"], "checklist")
    setup.pop("checklist", None)
    if items:
        setup["checklist"] = items


def more_values(asset, read, have):
    """Values in other assets that are always tried with the ones in this folder."""
    out = []
    for name in of(asset, "values") or []:
        got = read(name) if "." in name and name not in have else None
        if got:
            out.append(S.clean_value({"name": name, "kind": got[0], "value": got[1], "on": True}))
    return out


def screens(asset):
    """[(name, wide, high)] of the sizes this project's screens are looked at in: "Deck 1280x800"."""
    out = []
    for text in of(asset, "screens") or []:
        m = re.fullmatch(r"(.{0,24}?)\s*(\d{3,5})\s*[x×]\s*(\d{3,5})", text)
        if m:
            wide, high = int(m.group(2)), int(m.group(3))
            out.append((m.group(1).strip() or "%d x %d" % (wide, high), min(wide, 7680), min(high, 4320)))
    return out[:12]


# ---------- its own checks: Unreal's Data Validation, and the limits ----------

def measured(asset):
    """{ limit: how much of it this asset has }"""
    out = {}
    if isinstance(asset, unreal.StaticMesh):
        lib = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
        out = {"triangles": quiet(asset.get_num_triangles, 0), "vertices": quiet(lib.get_number_verts, asset, 0), "materials": quiet(lib.get_number_materials, asset)}
    elif isinstance(asset, unreal.Texture2D):
        out = {"texture": max(quiet(asset.blueprint_get_size_x) or 0, quiet(asset.blueprint_get_size_y) or 0)}
    elif isinstance(asset, unreal.SoundBase):
        out = {"seconds": quiet(asset.get_editor_property, "duration")}
    return {k: v for k, v in out.items() if isinstance(v, (int, float)) and 0 < v < 1e9}


def number(v):
    return "{:,}".format(int(v)) if v == int(v) or v >= 100 else S.shown(round(v, 2))


def look_over(assets):
    """{ bad: [...], warn: [...], count } of what the project itself says about these assets. Asks only: nothing is changed."""
    bad, warn, count = [], [], 0
    validator = quiet(unreal.get_editor_subsystem, unreal.EditorValidatorSubsystem) if hasattr(unreal, "EditorValidatorSubsystem") else None
    for path_ in assets[:S.MOST_ON_SHEET]:
        asset, name = unreal.EditorAssetLibrary.load_asset(path_), path_.rsplit("/", 1)[-1]
        if not asset:
            continue
        got = quiet(validator.is_object_valid, asset, unreal.DataValidationUsecase.MANUAL) if validator else None
        if got:
            result, errors, warnings = got
            count += result != unreal.DataValidationResult.NOT_VALIDATED
            bad += ["%s: %s" % (name, " ".join(str(e).split())[:300]) for e in errors]
            warn += ["%s: %s" % (name, " ".join(str(w).split())[:300]) for w in warnings]
            if result == unreal.DataValidationResult.INVALID and not errors:
                bad.append("%s: Data Validation says it is not valid" % name)
        limits = of(path_, "limits") or {}
        if limits:
            has = measured(asset)
            count += any(k in has for k in limits)
            bad += ["%s has %s %s. The limit is %s." % (name, number(has[k]), LIMITS[k], number(limits[k])) for k in LIMITS if k in limits and has.get(k, 0) > limits[k]]
    return {"bad": bad[:40], "warn": warn[:40], "count": int(count)}


# ---------- a line to the studio's own chat ----------

said = []  # what went wrong with one, for the next turn of the editor


def hook():
    at = settings().get("notify") or ""
    at = os.environ.get(at[4:], "") if at.startswith("env:") else at
    return at if re.match(r"https?://", at) else ""


def message(at, text):
    """In the form that the chat behind the address takes."""
    host = at.split("/")[2].lower()
    if re.search(r"(^|\.)discord(app)?\.com$", host):
        return {"content": text[:1900], "allowed_mentions": {"parse": []}}
    if re.search(r"(^|\.)(logic\.azure\.com|powerplatform\.com|office\.com)$", host.split(":")[0]):
        return {"type": "message", "attachments": [{"contentType": "application/vnd.microsoft.card.adaptive", "contentUrl": None, "content": {
            "$schema": "http://adaptivecards.io/schemas/adaptive-card.json", "type": "AdaptiveCard", "version": "1.2", "body": [{"type": "TextBlock", "text": text, "wrap": True}]}}]}
    return {"text": text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;") if host.endswith("slack.com") else text}


def notify(text):
    """Sends it without holding up the editor. Only to the address the studio put into its own settings."""
    at = hook()
    if not at:
        return

    def go():
        try:
            data = json.dumps(message(at, text)).encode("utf-8")
            with urllib.request.urlopen(urllib.request.Request(at, data, {"Content-Type": "application/json"}), timeout=10) as answer:
                answer.read(200)
        except Exception as error:
            said.append("The line to your studio's chat did not go out: %s" % type(error).__name__ if not hasattr(error, "code") else "Your studio's chat did not take the line about it (%s)." % error.code)
    threading.Thread(target=go, daemon=True).start()


# ---------- the task it is for ----------

def task(text):
    """A task's key as people write it, also out of its address in the tracker."""
    text = str(text or "").strip()
    tracker = settings().get("tracker") or ""
    if tracker:
        a, _, b = tracker.partition("{task}")
        if text.startswith(a) and text.endswith(b):
            text = text[len(a):len(text) - len(b)]
    text = text.rstrip("/").rsplit("/", 1)[-1] if re.match(r"https?://", text) else text
    return text if re.fullmatch(TASK, text) else ""


def task_page(key):
    from urllib.parse import quote
    tracker = settings().get("tracker") or ""
    return tracker.replace("{task}", quote(key, safe="-._:")) if tracker and key else ""
