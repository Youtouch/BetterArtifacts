# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The asset itself, along with a review: for work that isn't submitted yet, so that the others see it live and not only in pictures.

It lies beside the review as assets/<what is in it>/<its name>, and a colleague's window opens it from there under another name (the
engine's earlier() says where). Their project isn't touched, and what the asset uses is theirs.
"""
import os
import shutil

from . import gate
from .engine import ENGINE as E
from .files import quiet, swap
from .kept import DIFFERS

MOST = 100 * 1024 * 1024   # bytes of one review
USUAL = 20 * 1024 * 1024   # up to here it goes along unless the person says no


def files(assets, source):
    """{ asset: its file, as the project says it }, or {} when one of them can't travel by itself."""
    out, project = {}, E.project()["folder"]
    for a in assets if source in DIFFERS else ():
        file = quiet(E.file_of, a)
        path = file and gate.short(project, file)
        if not path or not quiet(E.earlier, a, "0" * 12):
            return {}
        out[a] = path
    return out


def about(assets, source):
    """{ n, size, on } for the person who hands over, or None."""
    found = files(assets, source)
    size = sum(os.path.getsize(os.path.join(E.project()["folder"], *p.split("/"))) for p in found.values())
    return {"n": len(found), "size": size, "on": size <= USUAL} if found and size <= MOST else None


def place_of(path, letters):
    return "assets/%s/%s" % (letters, path.rsplit("/", 1)[-1])


def pack(assets, source, there):
    """({ where it lies in the review's folder: bytes }, { asset: path }) of what goes along. there: the folder, for what is in it already."""
    out, found = {}, files(assets, source)
    for path in found.values():
        file = os.path.join(E.project()["folder"], *path.split("/"))
        to = place_of(path, gate.letters(file))
        if not there or not os.path.exists(os.path.join(there, *to.split("/"))):
            with open(file, "rb") as f:
                out[to] = f.read()
    return out, found


def unpack(folder, handed):
    """{ asset: the name it opens by here } of what came along and is another one than in this project."""
    out, project = {}, E.project()["folder"]
    for asset, path in handed["carried"].items():
        letters = handed["seen"].get(path)
        came = letters and os.path.join(folder, *place_of(path, letters).split("/"))
        if not came or not os.path.exists(came) or quiet(gate.letters, os.path.join(project, *path.split("/"))) == letters or gate.letters(came) != letters:
            continue
        there = E.earlier(asset, letters[:12])
        if there:
            if not os.path.exists(there[0]):
                os.makedirs(os.path.dirname(there[0]), exist_ok=True)
                shutil.copyfile(came, there[0] + ".half")
                swap(there[0] + ".half", there[0])
            out[asset] = there[1]
    return out


def under(x, names):
    """A review with its assets under these other names, wherever it says them: "/Game/A" and "/Game/A.Speed", not "/Game/AB"."""
    if isinstance(x, str):
        return next((new + x[len(old):] for old, new in names.items() if x == old or x.startswith(old + ".")), x)
    if isinstance(x, list):
        return [under(v, names) for v in x]
    return {under(k, names): under(v, names) for k, v in x.items()} if isinstance(x, dict) else x
