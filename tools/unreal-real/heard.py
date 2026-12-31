# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What a run in the real editor went through of our code: which of our functions it never came to, and which calls failed without a word.

The window goes on where Unreal can't do something that is nice to have (files.quiet), so a wrong idea of Unreal's Python shows nowhere
else: something just stays empty. Everything here is our own names and the first words of an error.
"""
import glob
import os
import sys
import threading

OURS = ("review_window", "review_kit_core", "review_kit_bridge.py", "review_kit_panel.py")
CAME, SILENT, FAILED = set(), {}, {}
_BASE = [""]


def _short(path):
    path = path.replace("\\", "/")
    return path[len(_BASE[0]):].lstrip("/") if path.startswith(_BASE[0]) else ""


def _profile(frame, event, arg):
    if event == "call":
        CAME.add((frame.f_code.co_filename, frame.f_code.co_firstlineno))
    elif event == "c_exception":
        at = _short(frame.f_code.co_filename)
        if at.startswith(OURS):
            key = (at, frame.f_lineno, getattr(arg, "__name__", "?"))
            FAILED[key] = FAILED.get(key, 0) + 1


def _hear(f, error):
    at, tb = "", error.__traceback__
    while tb:
        here = _short(tb.tb_frame.f_code.co_filename)
        at = "%s:%d" % (here, tb.tb_lineno) if here.startswith(OURS) and tb.tb_frame.f_code.co_name != "quiet" else at
        tb = tb.tb_next
    by = sys._getframe(2)
    key = (at or "%s:%d" % (_short(by.f_code.co_filename), by.f_lineno), type(error).__name__, " ".join(str(error).split())[:150])
    SILENT[key] = SILENT.get(key, 0) + 1


def _quiet(f, *args, **kw):
    try:
        return f(*args, **kw)
    except Exception as error:
        E.log("%s: %s" % (getattr(f, "__name__", f), error))  # noqa: F821, both are in files.py
        _heard_by(f, error)  # noqa: F821
        return None


def begin():
    from review_kit_core import files
    _BASE[0] = os.path.dirname(os.path.dirname(files.__file__)).replace("\\", "/")
    files._heard_by = _hear
    files.quiet.__code__ = _quiet.__code__  # whoever imported it has this one too
    threading.setprofile(_profile)
    sys.setprofile(_profile)


def _functions(code, path, under=""):
    for c in code.co_consts:
        if hasattr(c, "co_code"):
            if not c.co_name.startswith("<"):
                yield under + c.co_name, (path, c.co_firstlineno)
            yield from _functions(c, path, under + c.co_name + ".")


def tell(file):
    sys.setprofile(None)
    threading.setprofile(None)
    came = {(_short(p), n) for p, n in CAME}
    lines = ["never came to:"]
    for path in sorted(glob.glob(os.path.join(_BASE[0], "**", "*.py"), recursive=True)):
        at = _short(path)
        if at.startswith(OURS):
            with open(path, encoding="utf-8") as f:
                every = [(name, (at, line)) for name, (_, line) in _functions(compile(f.read(), path, "exec"), path)]
            missed = [name for name, key in every if key not in came]
            if missed:
                lines.append("  %s, %d of %d: %s" % (at, len(missed), len(every), ", ".join(missed)))
    lines.append("failed without a word:")
    lines += ["  %4d x %s %s: %s" % (n, at, kind, words) for (at, kind, words), n in sorted(SILENT.items())]
    lines.append("calls that failed:")
    lines += ["  %4d x %s:%d %s" % (n, at, line, name) for (at, line, name), n in sorted(FAILED.items())]
    with open(file, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
