# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Unpacks Epic's Linux image of Unreal into a folder, straight from the registry, for a machine that throws the folder away.

    EPIC_PACKAGES_TOKEN=… python3 image.py <folder> <tag> [another tag to try …]

A pulled image needs room for itself twice, packed and unpacked, which a free machine doesn't have. Here the layers are
unpacked while they arrive, four at a time, and laid over each other in their order. And what an editor that only runs Python never opens is left out (leave-out.txt). The token
is read here and nowhere else: it is not written down, not passed on and not said. Nothing but names of tags and sizes is said either.

The image is Epic's and only for people whose GitHub account is linked to an Epic account (the Unreal Engine EULA). It
must never be put where others can get it: no cache, no artifact, no other image made from it.
"""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

REGISTRY = os.environ.get("RK_REGISTRY", "https://ghcr.io")
IMAGE = "epicgames/unreal-engine"
HERE = os.path.dirname(os.path.abspath(__file__))
KINDS = ("application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json")
TRIES = 4
AT_ONCE = 4  # layers


def ask(path, key, accept=None):
    """Opens an address of the registry. The key stays there: a layer comes from another server, which must not get it."""
    r = urllib.request.Request(REGISTRY + path)
    r.add_unredirected_header("Authorization", key)
    if accept:
        r.add_header("Accept", ", ".join(accept))
    return urllib.request.urlopen(r, timeout=60)


def pass_for(token):
    """A pass for this one image, for some minutes. The registry says no here when the account may not have it."""
    key = "Basic " + base64.b64encode(("token:" + token).encode()).decode()
    with ask("/token?service=ghcr.io&scope=repository:%s:pull" % IMAGE, key) as r:
        return "Bearer " + json.load(r)["token"]


def manifest(token, tags):
    for tag in tags:
        try:
            with ask("/v2/%s/manifests/%s" % (IMAGE, tag), pass_for(token), KINDS) as r:
                m = json.load(r)
            if "manifests" in m:  # one for each kind of machine
                one = next(x for x in m["manifests"] if x["platform"]["architecture"] == "amd64" and x["platform"]["os"] == "linux")
                with ask("/v2/%s/manifests/%s" % (IMAGE, one["digest"]), pass_for(token), KINDS) as r:
                    m = json.load(r)
            print("The image is %s" % tag)
            return m
        except urllib.error.HTTPError as error:
            if error.code == 404:
                print("There is no %s" % tag)
                continue
            raise
    raise SystemExit("None of these tags is there: %s" % ", ".join(tags))


def unpack(layer, token, to):
    """One layer, from the registry through tar into the folder."""
    how = "--zstd" if "zstd" in layer["mediaType"] else "--gzip" if "gzip" in layer["mediaType"] else None
    tar = ["tar", "--extract", "--file=-", "--directory=" + to, "--numeric-owner", "--same-permissions", "--overwrite", "--exclude-from=" + os.path.join(HERE, "leave-out-of-packing.txt" if os.environ.get("RK_LOOK") == "pack" else "leave-out.txt")] + ([how] if how else [])
    tar = (["sudo"] if os.getuid() else []) + tar
    seen = hashlib.sha256()
    with ask("/v2/%s/blobs/%s" % (IMAGE, layer["digest"]), pass_for(token)) as r:
        # its environment holds nothing: the token is in ours
        p = subprocess.Popen(tar, stdin=subprocess.PIPE, stderr=subprocess.PIPE, env={"PATH": os.environ["PATH"], "LC_ALL": "C"})
        try:
            while True:
                part = r.read(1 << 20)
                if not part:
                    break
                seen.update(part)
                p.stdin.write(part)
            p.stdin.close()
        except BrokenPipeError:
            pass
        wrong = p.stderr.read().decode("utf-8", "replace")
    if p.wait():
        raise OSError("tar: " + (wrong.strip().splitlines() or ["?"])[-1][:200])
    if "sha256:" + seen.hexdigest() != layer["digest"]:
        raise OSError("a layer arrived damaged")


def put_on(layer, to):
    """Lays an unpacked layer over what is there: the same files, not copies. A layer says what it deletes from the ones
    below with an empty file: .wh.<name>, or .wh..wh..opq for all that was in that folder."""
    sudo = ["sudo"] if os.getuid() else []
    found = subprocess.run(sudo + ["find", layer, "-xdev", "-name", ".wh.*", "-print0"], stdout=subprocess.PIPE, check=True).stdout.split(b"\0")
    for mark in sorted(x for x in found if x):
        at, name = os.path.split(mark)
        below = os.path.join(os.fsencode(to), os.path.relpath(at, os.fsencode(layer)))
        if name == b".wh..wh..opq":
            if os.path.isdir(below):
                subprocess.run(sudo + [b"find", below, b"-mindepth", b"1", b"-delete"], check=True)
        elif not name.startswith(b".wh..wh."):
            subprocess.run(sudo + [b"rm", b"-rf", b"--", os.path.join(below, name[4:])], check=True)
        subprocess.run(sudo + [b"rm", b"-f", b"--", mark], check=True)
    subprocess.run(sudo + ["cp", "-a", "--link", "--remove-destination", layer + "/.", to], check=True)
    subprocess.run(sudo + ["rm", "-rf", "--", layer], check=True)


def free(at):
    s = os.statvfs(at)
    return s.f_bavail * s.f_frsize / 1e9


def main():
    to, tags, token = os.path.abspath(sys.argv[1]), sys.argv[2:], os.environ.pop("EPIC_PACKAGES_TOKEN", "").strip()
    if not token:
        raise SystemExit("There is no token.")
    if any(not re.fullmatch(r"[\w][\w.\-]{0,60}", t) for t in tags):
        raise SystemExit("That is no name of a tag.")
    os.makedirs(to, exist_ok=True)
    try:
        layers = manifest(token, tags)["layers"]
    except urllib.error.HTTPError as error:
        raise SystemExit("The registry said no (%d). The token needs read:packages, and its GitHub account has to be a member of Epic's organization." % error.code)
    print("%d layers, %.1f GB packed. %.0f GB of room here." % (len(layers), sum(x["size"] for x in layers) / 1e9, free(to)), flush=True)
    parts = to.rstrip("/") + ".layers"  # beside it, on the same disk

    def fetch(n):
        layer, at = layers[n], os.path.join(parts, "%03d" % n)
        for t in range(1, TRIES + 1):
            began = time.time()
            os.makedirs(at, exist_ok=True)
            try:
                unpack(layer, token, at)
                return print("Layer %d of %d: %.2f GB packed, %.0f s, %.1f GB of room left" % (n + 1, len(layers), layer["size"] / 1e9, time.time() - began, free(to)), flush=True)
            except (OSError, urllib.error.URLError) as error:
                if t == TRIES or free(to) < 1:
                    raise SystemExit("Layer %d: %s. %.1f GB of room left." % (n + 1, error, free(to)))
                print("Layer %d, again: %s" % (n + 1, error), flush=True)
                time.sleep(5 * t)
    began = time.time()
    with ThreadPoolExecutor(AT_ONCE) as pool:  # the large ones first, so that none of them is waited for alone at the end
        list(pool.map(fetch, sorted(range(len(layers)), key=lambda n: -layers[n]["size"])))
    for n in range(len(layers)):
        put_on(os.path.join(parts, "%03d" % n), to)
    os.rmdir(parts)
    print("All there after %.0f s" % (time.time() - began), flush=True)


if __name__ == "__main__":
    main()
