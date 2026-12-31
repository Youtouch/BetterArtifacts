# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The contract over a line, for an add-on that is not in Python: one JSON a line, on this computer only.

The add-on connects to 127.0.0.1 at the port in RK_ENGINE_PORT and says who it is, with the key from RK_ENGINE_KEY:

  { "hello": 1, "key": "…", "name": "Godot", "example": "res://a.tres#resource:speed", "sources": ["effect"],
    "has": ["project", "selected", "stage", "stage.open", "stage.go", …] }

What is not in "has" is answered by the contract's own default; stage.know is always needed, or a review keeps its first cameras. Then it answers calls, in order:

  { "n": 4, "do": "stage.go", "on": 2, "with": [7, { "User.Width": 3 }, null, null] }
  { "n": 4, "out": null }           what came of it
  { "n": 4, "problem": "…" }        a sentence for the person
  { "n": 4, "error": "…" }          anything else that went wrong

stage(), record(), watch(), catch() and control() give a thing that is called later: { "out": { "it": 2, "now": { … } } }. "now" has
what can be read of it without a call (done, state, frame, name …); it comes again beside "out" in the answer to each call "on" it.
Bytes are { "base64": "…" }. ask() has a number in place of what to do next: the add-on answers at once, and sends
{ "then": that number, "with": [true] } when the person has decided.
"""
import base64
import collections
import hmac
import json
import os
import secrets
import socket
import subprocess
import sys
import time

from . import conform, engine
from .setup import Problem

THINGS = {"stage": ("stage", engine.Stage), "stage.record": ("record", None), "watch": ("watch", None), "catch": ("catch", None), "control": ("control", engine.Control)}
PATIENCE = 60.0


def _pack(x):
    if isinstance(x, bytes):
        return {"base64": base64.b64encode(x).decode("ascii")}
    raise TypeError("%s is not plain data" % type(x).__name__)


def _unpack(x):
    if isinstance(x, dict):
        return base64.b64decode(x["base64"]) if set(x) == {"base64"} else {k: _unpack(v) for k, v in x.items()}
    return [_unpack(v) for v in x] if isinstance(x, list) else x


class Line:
    """Calls to the add-on and its answers."""

    def __init__(self, sock):
        self.sock, self.rest, self.n, self.thens, self.came = sock, b"", 0, {}, collections.deque()
        sock.settimeout(PATIENCE)

    def read(self):
        while b"\n" not in self.rest:
            more = self.sock.recv(1 << 16)
            if not more:
                raise ConnectionError("the add-on is gone")
            self.rest += more
        line, self.rest = self.rest.split(b"\n", 1)
        return _unpack(json.loads(line.decode("utf-8")))

    def call(self, do, on, args):
        self.n += 1
        n, args = self.n, list(args)
        for i, x in enumerate(args):
            if callable(x):  # what to do once the person has answered
                self.thens[n], args[i] = x, n
        self.sock.sendall(json.dumps({"n": n, "do": do, "on": on, "with": args}, default=_pack).encode("utf-8") + b"\n")
        while True:
            m = self.read()
            if m.get("n") == n:
                break
            self.came.append(m)
        if "problem" in m:
            raise Problem(str(m["problem"]))
        if "error" in m:
            raise RuntimeError(str(m["error"]))
        return m

    def poll(self):
        """What came by itself since the last call: answers to questions."""
        self.sock.setblocking(False)
        try:
            while True:
                more = self.sock.recv(1 << 16)
                if not more:
                    break
                self.rest += more
        except (BlockingIOError, InterruptedError):
            pass
        finally:
            self.sock.settimeout(PATIENCE)
        while b"\n" in self.rest:
            self.came.append(self.read())
        while self.came:
            m = self.came.popleft()
            then = self.thens.pop(m.get("then"), None)
            if then:
                then(*m.get("with") or [])


def _public(cls):
    return [n for n in dir(cls) if not n.startswith("_") and callable(getattr(cls, n))]


class _Thing:
    """Something the add-on made. What it can be asked without a call stands in `now`."""

    def __init__(self, line, kind, out):
        self.__dict__.update(line=line, kind=kind, it=out["it"], now_=out.get("now") or {})

    def __getattr__(self, name):
        if name in self.now_:
            return self.now_[name]
        return lambda *args: _call(self.line, self.kind + "." + name, self, args)


def _call(line, do, on, args):
    m = line.call(do, on.it if on else None, args)
    if on is not None and "now" in m:
        on.__dict__["now_"] = m["now"]
    out = m.get("out")
    if do in THINGS and out is not None:
        kind, base = THINGS[do]
        return _made(line, kind, base, out, line.has, args)
    return tuple(out) if do == "page_values" else out


def _made(line, kind, base, out, has, args):
    if base is None:
        return _Thing(line, kind, out)
    thing = base(*args) if kind == "stage" else base()
    thing.it, thing.now_ = out["it"], {}
    for name in _public(base):
        if "%s.%s" % (kind, name) in has:
            setattr(thing, name, lambda *a, _do="%s.%s" % (kind, name): _call(line, _do, thing, _full(a, _do, base)))
    for k, v in (out.get("now") or {}).items():
        setattr(thing, k, v)
    return thing


def _full(args, do, base):
    """All arguments of a call, also the ones left to their defaults: the other side counts them."""
    import inspect
    wants = list(inspect.signature(getattr(base, do.rsplit(".", 1)[-1])).parameters.values())[1:]
    return list(args) + [p.default for p in wants[len(args):]]


class Far(engine.Engine):
    """An engine at the other end of a line."""

    def __init__(self, line, hello):
        self.line = line
        line.has = set(hello.get("has") or [])
        self.name, self.example, self.sources = str(hello["name"]), str(hello.get("example") or self.example), tuple(hello.get("sources") or ())
        for name in _public(engine.Engine):
            if name in line.has:
                setattr(self, name, lambda *a, _do=name: _call(line, _do, None, _full(a, _do, engine.Engine)))


class Bench(conform.Bench):
    """The add-on's own bench: hello has { bench: { samples, writes, plays, answers } }, and bench.undo and the others are in "has"."""

    def __init__(self, far, hello, folder):
        self.folder, self.far = folder, far
        for k, v in (hello.get("bench") or {}).items():
            if k in ("samples", "files", "writes", "plays", "answers"):
                setattr(self, k, v)
        for name in ("scene", "undo", "own_step", "own_step_there", "fire", "end_game", "felt"):
            if "bench." + name in far.line.has:
                setattr(self, name, lambda *a, _do="bench." + name: _call(far.line, _do, None, a))


def listen():
    """(the socket, what the add-on's program finds in its environment)"""
    door = socket.create_server(("127.0.0.1", 0))
    door.settimeout(PATIENCE)
    return door, {"RK_ENGINE_PORT": str(door.getsockname()[1]), "RK_ENGINE_KEY": secrets.token_hex(16)}


def meet(door, about):
    """Waits for the add-on. Returns (engine, its hello). A caller without the key is sent away."""
    while True:
        sock, _ = door.accept()
        line = Line(sock)
        try:
            hello = line.read()
        except (OSError, ValueError):
            sock.close()
            continue
        if hello.get("hello") == 1 and hmac.compare_digest(str(hello.get("key")), about["RK_ENGINE_KEY"]):
            return Far(line, hello), hello
        sock.close()


def main(args):
    """python3 -m review_kit_core.wire <folder for pictures> <the program with the add-on, and its arguments>"""
    door, about = listen()
    program = subprocess.Popen(args[1:], env=dict(os.environ, **about))
    try:
        far, hello = meet(door, about)
        engine.use(far)

        def turn():
            far.line.poll()
            time.sleep(0.002)
        bad = 0
        for x in conform.each(far, Bench(far, hello, os.path.abspath(args[0])), turn):
            print(x, flush=True)
            bad += x.startswith("NO")
    finally:
        program.terminate()
        try:
            program.wait(10)
        except subprocess.TimeoutExpired:
            program.kill()
    return int(bad > 0)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
