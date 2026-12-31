# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The window in the language of the editor. The pages write English, and a small script in them looks each line up and shows it
translated, as a review page does (tools/words.mjs). What goes out, a feedback file or the line for a changelist, stays English.

The lines are in words.json: those of the review (kit/words.txt) and those of the window (engines/window/words.txt). A machine
translated them. So the first page says that, and has a button for English, which each person sets for themselves."""
import json

from . import setup as S
from .engine import ENGINE as E
from .files import quiet, read_json, write
from .together import LIVE

_kept = {}


def words():
    if not _kept:
        try:
            _kept.update(json.loads(S.file("words.json")))
        except (OSError, ValueError):  # not put together by tools/engines.mjs
            _kept.update(names={}, lines={})
    return _kept


def of_editor():
    """The editor's language, where the window has it: "" for English and all others."""
    tag = str(quiet(E.language) or "").replace("_", "-")
    if tag.lower().startswith(("zh-hant", "zh-tw", "zh-hk")):  # another script than the one we have
        return ""
    return tag[:2].lower() if tag[:2].lower() in words()["names"] else ""


def language():
    return "" if (read_json(LIVE.file()) or {}).get("english") else of_editor()


def choose(english):
    write(LIVE.file(), json.dumps(dict(read_json(LIVE.file()) or {}, english=bool(english))))


def about():
    """For the first page: { name, now } where there is something to choose."""
    has = of_editor()
    return {"name": words()["names"][has], "now": bool(language())} if has else None


def into(html):
    """A page with the lines of this language in it, ahead of all that writes."""
    code = language()
    if not code:
        return html
    lines = json.dumps({code: words()["lines"][code]}, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return html.replace("</head>", '<script type="application/json" id="rk-words">%s</script>\n<script>\n%s\n</script>\n</head>' % (lines, S.file("speak.js")), 1)
