# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The logic of an asset: its graphs of nodes, drawn in the review's page, and what is different in them since an earlier one.

An engine gives them as plain data, see Engine.graphs(). Here they are laid out on pages, compared, and handed over with a review:
whoever reads them needs neither the asset nor the engine.
"""
import hashlib
import json
import os
import time

from . import earlier
from . import setup as S
from .engine import ENGINE as E
from .files import quiet

NEVER = ("page", "text", "level", "game")  # what is no asset
NOT = NEVER + ("sequence",) + S.FLAT       # what has no logic of its own
HEAD, ROW = 30, 24         # how the page draws a node: its title, and each line of pins
PAGE = (3400, 1900)        # what still reads well when it is all in sight: more of it goes on another page
MOST_PAGES, MOST_NODES, MOST_BYTES = 40, 4000, 3 << 20
FLOWS = ("exec", "bool", "int", "float", "string", "text", "name", "object", "struct", "enum", "delegate")  # what goes through a pin, in general: its color
KINDS = ("event", "call", "pure", "flow", "get", "set", "macro", "cast", "comment", "knot", "ends", "op", "other")  # an op is a small one with a sign on it and no title, like +


# ---------- how large, and on which page ----------

def _long(pin):
    return 6.4 * len(pin.get("n") or "") + (6.4 * min(22, len(pin["v"])) + 18 if pin.get("v") else 0)


def size(node):
    """(wide, high) as the page draws it. A comment has a size of its own."""
    if node["k"] == "comment":
        return max(60, node.get("w") or 400), max(40, node.get("h") or 100)
    if node["k"] == "knot":
        return 18, 18
    ins, outs = node.get("in") or [], node.get("out") or []
    if node["k"] == "get":
        return round(max(72, min(400, 7.4 * len(node["t"]) + 38))), 32
    if node["k"] == "op":
        value = lambda pins: max([6.4 * min(22, len(p["v"])) + 18 if p.get("v") else 0 for p in pins] or [0])
        return round(min(440, max(64, 11 * len(node["t"]) + 48 + value(ins)))), 8 + ROW * max(len(ins), len(outs), 1)
    wide = max(7.5 * len(node["t"]) + 26, 6.0 * len(node.get("s") or "") + 30, max([_long(p) for p in ins] or [0]) + max([_long(p) for p in outs] or [0]) + 56, 84)
    return round(min(440, wide)), HEAD + (14 if node.get("s") else 0) + ROW * max(len(ins), len(outs)) + 6


def _box(nodes):
    sides = [(n["x"], n["y"], n["x"] + size(n)[0], n["y"] + size(n)[1]) for n in nodes]
    return [min(s[0] for s in sides), min(s[1] for s in sides), max(s[2] for s in sides), max(s[3] for s in sides)]


def _both(a, b):
    return [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])] if a else b


def pieces(graph):
    """Its nodes in groups that belong together: by a link, or in one comment."""
    nodes, root = graph["nodes"], {n["id"]: n["id"] for n in graph["nodes"]}

    def top(x):
        while root[x] != x:
            root[x] = root[root[x]]
            x = root[x]
        return x
    for a, _, b, _ in graph["links"]:
        if a in root and b in root:
            root[top(a)] = top(b)
    for c in nodes:
        if c["k"] == "comment":
            wide, high = size(c)
            for n in nodes:
                if n is not c and c["x"] <= n["x"] <= c["x"] + wide and c["y"] <= n["y"] <= c["y"] + high:
                    root[top(n["id"])] = top(c["id"])
    out = {}
    for n in nodes:
        out.setdefault(top(n["id"]), []).append(n)
    return list(out.values())


def pages(graphs, taken=()):
    """[{ id, name, graph, nodes: [their ids] }]: a graph that reads well at once has one, a larger one is cut where nothing holds it together."""
    out, used = [], set(taken) | {"all"}
    for at, g in enumerate(graphs):
        if not g["nodes"] or g.get("list"):
            continue
        whole, groups = _box(g["nodes"]), [g["nodes"]]
        if whole[2] - whole[0] > PAGE[0] or whole[3] - whole[1] > PAGE[1]:
            groups, box = [], None
            for piece in sorted(pieces(g), key=lambda p: tuple(_box(p)[k] for k in (1, 0))):
                more = _both(box, _box(piece))
                if groups and more[2] - more[0] <= PAGE[0] and more[3] - more[1] <= PAGE[1]:
                    groups[-1], box = groups[-1] + piece, more
                else:
                    groups.append(list(piece))
                    box = _box(piece)
        for n, nodes in enumerate(groups):
            word = S.slug(g["name"], 50) or "graph"
            id_ = base = word if not n else "%s-%d" % (word, n + 1)
            if id_ in used:
                id_ = base + "-graph"
            k = 2
            while id_ in used:
                id_, k = "%s-graph-%d" % (base, k), k + 1
            used.add(id_)
            out.append({"id": id_, "name": g["name"] if len(groups) == 1 else "%s %d" % (g["name"], n + 1), "graph": at, "nodes": [x["id"] for x in nodes]})
    return out


# ---------- what is different ----------

def _through(graph):
    """Its links from pin to pin, as if no knot were on their way: { (node, pin, node, pin) }."""
    kinds, to = {n["id"]: n["k"] for n in graph["nodes"]}, {}
    for a, p, b, q in graph["links"]:
        to.setdefault(a, []).append((p, b, q))
    out = set()
    for a, p, b, q in graph["links"]:
        if kinds.get(a) == "knot":
            continue
        ends, seen = [(b, q)], set()
        while ends:
            end = ends.pop()
            if kinds.get(end[0]) != "knot":
                out.add((a, p) + end)
            elif end[0] not in seen:
                seen.add(end[0])
                ends += [(c, r) for _, c, r in to.get(end[0], [])]
    return out


def _words(now, was, set_=False):
    """What is different in one node, as a person reads it: [[words, what goes into them, …]]. set_: it is a part with what is set in it,
    where a value that isn't there is as it comes with the engine."""
    out = []
    if set_:
        new, old = ({p["id"]: p for p in n.get("in") or []} for n in (now, was))
        for k, p in new.items():
            if k not in old:
                out.append(["{0}: {1}, was as it comes", p["n"], p.get("v") or "nothing"])
            elif p.get("v") != old[k].get("v"):
                out.append(["{0}: {1}, was {2}", p["n"], p.get("v") or "nothing", old[k].get("v") or "nothing"])
        return out + [["{0}: as it comes, was {1}", o["n"], o.get("v") or "nothing"] for k, o in old.items() if k not in new]
    if (now["t"], now.get("s")) != (was["t"], was.get("s")) and now["k"] != "comment":
        out.append(["was {0}", was["t"] if now["t"] != was["t"] else was.get("s") or was["t"]])
    if now["k"] == "comment" and now["t"] != was["t"]:
        out.append(["was {0}", was["t"]])
    if (now.get("c") or "") != (was.get("c") or ""):
        out.append(["another comment"])
    if bool(now.get("off")) != bool(was.get("off")):
        out.append(["is switched off" if now.get("off") else "is switched on again"])
    for side in ("in", "out"):
        new, old = ({p["id"]: p for p in n.get(side) or []} for n in (now, was))
        for k, p in new.items():
            o, name = old.get(k), p.get("n") or p["id"]
            if o is None:
                out.append(["{0} is new", name])
            elif (p.get("v") or "") != (o.get("v") or ""):
                out.append(["{0}: {1}, was {2}", name, p.get("v") or "nothing", o.get("v") or "nothing"])
            elif p.get("t") != o.get("t"):
                out.append(["{0}: {1}, was {2}", name, p.get("t") or "nothing", o.get("t") or "nothing"])
        out += [["{0} is gone", o.get("n") or k] for k, o in old.items() if k not in new]
    return out


def compare(now, was):
    """What is different in now: { new: [ids], changed: { id: words }, gone: [[graph, node]], cut: [[graph, link]], fresh: [[graph, link]], graphs: [[name, "new" or "gone"]] }."""
    old, lists = {g["name"]: g for g in was}, all(any(g.get("list") for g in x) for x in (now, was))
    now, was = ([g for g in x if lists or not g.get("list")] for x in (now, was))  # one from before, or from an older window, may have no list
    out = {"new": [], "changed": {}, "gone": [], "cut": [], "fresh": [], "graphs": [[g["name"], "gone"] for g in was if g["nodes"] and g["name"] not in {x["name"] for x in now}]}
    for at, g in enumerate(now):
        o = old.get(g["name"])
        if o is None:
            out["graphs"] += [[g["name"], "new"]] if g["nodes"] else []
            out["new"] += [n["id"] for n in g["nodes"] if n["k"] != "knot"]
            continue
        a, b = ({n["id"]: n for n in x["nodes"]} for x in (g, o))
        for id_, n in a.items():
            if n["k"] == "knot":
                continue
            if id_ not in b:
                out["new"].append(id_)
            elif _words(n, b[id_], g.get("list")):
                out["changed"][id_] = _words(n, b[id_], g.get("list"))
        gone = [n for id_, n in b.items() if id_ not in a and n["k"] != "knot"]
        out["gone"] += [[at, n] for n in gone]
        new, before = _through(g), _through(o)
        out["fresh"] += [[at, list(x)] for x in sorted(new - before)]
        out["cut"] += [[at, list(x)] for x in sorted(before - new)]
    return out


def differs(marks):
    return any(marks[k] for k in ("new", "changed", "gone", "cut", "fresh", "graphs"))


# ---------- from another computer ----------

def _text(v, most=200):
    return str(v if v is not None else "")[:most]


def clean_node(n):
    num = lambda v: max(-1e6, min(1e6, S.number(v)))
    pin = lambda p: dict({"id": _text(p["id"], 120), "n": _text(p.get("n"), 80), "t": _text(p.get("t"), 60), "g": p["g"] if p.get("g") in FLOWS else ""}, **({"v": _text(p["v"], 300)} if p.get("v") else {}))
    out = {"id": _text(n["id"], 64), "t": _text(n.get("t"), 2000 if n.get("k") == "comment" else 160), "k": n["k"] if n.get("k") in KINDS else "other", "x": num(n.get("x")), "y": num(n.get("y"))}
    out.update({k: _text(n[k], 400) for k in ("s", "c") if n.get(k)}, **{k: num(n[k]) for k in ("w", "h") if n.get(k)})
    if n.get("off"):
        out["off"] = True
    if isinstance(n.get("color"), str) and len(n["color"]) == 7 and n["color"][0] == "#" and not set(n["color"][1:].lower()) - set("0123456789abcdef"):
        out["color"] = n["color"]
    out.update({side: [pin(p) for p in n[side][:400]] for side in ("in", "out") if n.get(side)})
    return out


def listed(facts):
    """What is set in an asset, as one more graph that is never drawn: [(part, [(name, value)])] -> a node for each part, with its values as
    what goes in. So it is compared, handed over and told like the others."""
    nodes, used = [], set()
    for part, values in facts or []:
        id_ = next(x for x in [part] + ["%s %d" % (part, n) for n in range(2, len(used) + 3)] if x not in used)
        used.add(id_)
<<<<<<< HEAD
        seen, pins = set(), []
        for name, value in values:
            if name not in seen and len(pins) < 400:
                seen.add(name)
=======
        seen, pins = {}, []
        for name, value in values:
            if name in seen and value not in seen[name]:  # the same name twice, as where an effect starts and where it goes on
                seen[name].append(value)
                name = "%s %d" % (name, len(seen[name]))
            if name not in seen and len(pins) < 400:
                seen[name] = [value]
>>>>>>> origin/main
                pins.append({"id": name, "n": name, "v": value})
        nodes.append({"id": hashlib.md5(id_.encode("utf-8")).hexdigest()[:16], "t": id_, "k": "other", "x": 0, "y": 0, "in": pins})
    return [{"name": "", "list": True, "nodes": nodes, "links": []}] if nodes else []


def clean_link(x):
    return [_text(v, 120) for v in x] if len(x) == 4 else ["", "", "", ""]


def clean(raw):
    """Graphs as an engine or another computer gave them: only what has the right form gets in, and never more than a page can show."""
    out, left = [], MOST_NODES
    for g in (raw if isinstance(raw, list) else [])[:200]:
        nodes = [clean_node(n) for n in g.get("nodes") or []][:left]
        left -= len(nodes)
        ids = {n["id"] for n in nodes}
        out.append({"name": _text(g.get("name"), 80) or ("" if g.get("list") else "Graph"), **({"list": True} if g.get("list") else {}), "nodes": nodes, "links": [x for x in map(clean_link, (g.get("links") or [])[:4 * MOST_NODES]) if x[0] in ids and x[2] in ids]})
    return out


def clean_marks(raw, graphs):
    at = lambda n: max(0, min(len(graphs) - 1, int(S.number(n))))
    return {"new": [_text(x, 64) for x in raw["new"][:MOST_NODES]], "changed": {_text(k, 64): [[_text(w, 300) for w in words[:4]] for words in v[:40]] for k, v in list(raw["changed"].items())[:MOST_NODES]},
            "gone": [[at(g), clean_node(n)] for g, n in raw["gone"][:MOST_NODES]], "graphs": [[_text(a, 80), "new" if b == "new" else "gone"] for a, b in raw["graphs"][:200]],
            **{k: [[at(g), clean_link(x)] for g, x in raw[k][:2 * MOST_NODES]] for k in ("cut", "fresh")}}


def given(text):
    """(graphs, [{ id, name, words, marks }]) from what was handed over, or None."""
    try:
        raw = json.loads(text)
        graphs = clean(raw["graphs"])
        return graphs, [{"id": _text(x["id"], 80), "name": _text(x["name"], 120), "words": _text(x.get("words"), 200), "marks": clean_marks(x["marks"], graphs)} for x in raw.get("since", [])[:8]] if graphs else []
    except (ValueError, TypeError, KeyError, AttributeError):
        return None


class Graphs:
    """Part of Session."""

    graphs, since_, showing, wanted, on_graph = None, (), None, True, None  # the graphs; [{ id, name, words, marks }], what they are compared with; which one of those is shown; whether source control was not asked yet; the page that the person is on

    rest_graphs = 0.0  # until when they are not read again
    tells, asked_for = False, ""  # whether somebody asked what changed in it, so that all that is set in it is read too; and how far that is: "asking", "nothing" before it, or what it is the same as

    def can_tell(self):
        s = self.setup
        return bool(E.tells and not self.host and not (self.absent and not self.graphs) and s["source"] not in NEVER and not S.compared(s) and not s.get("sheet") and not s.get("type"))

    def logic_of(self, asset):
        folder = os.path.join(self.dir, "graphs")
        drawn = (quiet(E.graphs, asset, folder) or []) if self.setup["source"] not in NOT else []
        return clean(drawn + (listed(quiet(E.facts, asset, folder)) if self.tells else []))

    def read_graphs(self):
        """Its graphs as they are now, or as they were handed over. Whether they are others than before."""
        s, had = self.setup, self.graphs
        if s["source"] in (NEVER if self.tells or self.item else NOT) or S.compared(s) or s.get("sheet") or s.get("type") or self.host:
            return False
        theirs = given(self.handed_graphs(self.item["round"]) or "") if self.item and self.reviewing else None
        if theirs:
            self.graphs, self.since_ = theirs
        elif not self.absent:
            began = time.monotonic()
            if had and began < self.rest_graphs:  # a very large one takes seconds to read: not with every press on a view
                return False
            self.graphs = self.logic_of(self.carried.get(s["asset"], s["asset"]))
            took = time.monotonic() - began
            self.rest_graphs = began + 60 * took if took > 0.3 else 0.0
        if not any(g["nodes"] for g in self.graphs or []):
            self.graphs = None
        if self.graphs == had:
            return False
        self.bases = {k: v for k, v in self.bases.items() if not k.startswith("round-")}
        last = self.last_round()
        was = given(self.handed_graphs(last) or "") if last else None
        if was:
            self.bases = dict({"round-%d" % last: ({"id": "round-%d" % last, "name": "round %d" % last, "words": ""}, was[0])}, **self.bases)
        self.compare_graphs(theirs[1] if theirs else ())
        return True

    def compare_graphs(self, more=()):
        """more: what came compared already."""
        out = [dict(x, marks=compare(self.graphs, was)) for x, was in self.bases.values()] if self.graphs else []
        self.since_ = [x for x in out if differs(x["marks"]) or x["id"].startswith("earlier-")] + [x for x in more if x["id"] not in self.bases]

    def handed_graphs(self, round_):
        from .team import SHELF
        e = next((e for e in reversed(self.item["all"]) if e.get("round") == round_), None)
        return SHELF.beside(self.item["id"], e, ".graphs.json") if e else None  # round 1 has nothing before it, and is no reason to ask

    def last_round(self):
        """The round that this person saw last, or the last one that went out."""
        if not self.item:
            return 0
        return self.seen_round() if self.reviewing else self.item["round"]

    def give_graphs(self):
        """{ ending: text } for the files of a hand over."""
        for self.tells in (bool(E.tells), False) if E.tells else (False,):  # with all that is set in it, for who wants to know what changed by the next round. Without, where that is too much
            self.rest_graphs = 0.0
            self.read_graphs()
            text = json.dumps({"v": 1, "graphs": self.graphs, "since": [x for x in self.since_ if not x["id"].startswith("round-")]}, ensure_ascii=False, separators=(",", ":")) if self.graphs else ""
            if len(text.encode("utf-8")) <= MOST_BYTES:
                return {".graphs.json": text} if text else {}
        return {}

    def graphs_for_page(self, here=True):
        """What the page draws, and whether it can ask for more, which only the one in the editor can: { pages, graphs, since, left }. None without any."""
        if not self.graphs:
            return {"stage": list(S.STAGE), "pages": [], "graphs": [], "since": [], "left": [], "asks": not self.tells, "told": self.asked_for} if here and self.can_tell() else None
        told = {id_ for x in self.since_ for id_ in list(x["marks"]["new"]) + list(x["marks"]["changed"])}
        all_ = pages(self.graphs, [c["id"] for c in S.cameras_on(self.setup)])
        return {"stage": list(S.STAGE), "pages": all_[:MOST_PAGES], "left": [p["name"] for p in all_[MOST_PAGES:]], "since": list(self.since_), "asks": here and not self.tells and self.can_tell(), "told": self.asked_for, "graphs": [
<<<<<<< HEAD
            dict(g, nodes=[{k: n[k] for k in ("id", "t", "k")} for n in g["nodes"] if n["id"] in told]) if g.get("list") else dict(g, nodes=[dict(n, w=size(n)[0], h=size(n)[1]) for n in g["nodes"]]) for g in self.graphs]}
=======
            dict(g, nodes=[dict({k: n[k] for k in ("id", "t", "k")}, has=["%s: %s" % (p["n"], p["v"]) for p in n["in"][:8]]) for n in g["nodes"] if n["id"] in told]) if g.get("list") else dict(g, nodes=[dict(n, w=size(n)[0], h=size(n)[1]) for n in g["nodes"]]) for g in self.graphs]}
>>>>>>> origin/main

    def on_facts(self, m):
        """Somebody asks what changed in it: all that is set in it is read too, and source control is asked what it was."""
        if not self.tells and self.can_tell():
            self.tells, self.rest_graphs = True, 0.0
            self.read_graphs()
            self.compare_graphs(self.since_ if self.reviewing else ())
            if not self.absent and not self.asking:
                self.wanted = False
                self.asked_for = "asking" if quiet(self.ask_graphs) else "nothing"
            elif not self.since_:
                self.asked_for = "nothing"
            else:
                self.asked_for = "asking" if self.asking else ""
        self.say_to_page({"is": "graphs", "graphs": self.graphs_for_page()})

    def on_graphs(self, m):
        """The page shows one of them. Somebody may have worked on it since, and the first time source control is asked what it was."""
        self.on_graph = str(m.get("id") or "")[:80] or None
        if not self.on_graph or self.reviewing and self.graphs and self.since_:
            return
        before = [p["id"] for p in (self.graphs_for_page() or {"pages": []})["pages"]]
        if not self.reviewing and self.read_graphs():
            now = self.graphs_for_page() or {"pages": []}
            if [p["id"] for p in now["pages"]] != before:
                return self.again()
            self.say_to_page({"is": "graphs", "graphs": now})
        if self.wanted and not self.asking and not self.absent:
            self.wanted = False
            quiet(self.ask_graphs)

    def graphs_since(self, asset, was):
        """An earlier one that somebody chose is there: the graphs are compared with it too, and the page shows that. was: { name, by }"""
        if not self.tells and self.can_tell():
            self.tells, self.rest_graphs = True, 0.0
            self.read_graphs()
        old = self.logic_of(asset) if self.graphs else None
        if old is None:
            return
        id_, name = "earlier-%s" % (was.get("name") or "")[:40], ", ".join(v for v in (was.get("name"), was.get("by")) if v)
        self.wanted = False
        self.bases[id_] = ({"id": id_, "name": name, "words": str(was.get("words") or "")[:200]}, old)
        self.compare_graphs([x for x in self.since_ if x["id"] not in self.bases])
        self.say_to_page({"is": "graphs", "graphs": self.graphs_for_page(), "show": id_})

    def ask_graphs(self):
        """What was submitted last, to say what is different since. True: it is being asked."""
        it, asset, folder = quiet(E.control), self.setup["asset"], E.project()["folder"]
        file = quiet(E.file_of, asset)
        if not it or not E.compares or not file or not os.path.exists(file) or self.carried.get(asset):
            return
        reach = quiet(it.reach) or []
        self.asking = earlier.Asked(lambda: earlier.history(file, folder, it.name, reach), {"aside": True, "then": lambda got: self.next_graphs(got or [], file, folder, it.name, reach)})
        return True

    def next_graphs(self, list_, file, folder, name, reach):
        """The newest one that is different: what was submitted last, or, where nothing changed since, the one before."""
        x, rest = (list_ or [None])[0], list_[1:3]
        there = E.earlier(*earlier.place(self.setup["asset"], x["id"])) if x and self.graphs else None

        def nothing():
            self.asked_for = "nothing"
            self.say_to_page({"is": "graphs", "graphs": self.graphs_for_page()})
        if not there:
            return nothing()

        def then(wrong):
            was = None if wrong or wrong is None else self.logic_of(there[1])
            if was is None:
                return nothing()
            if not differs(compare(self.graphs, was)) and rest:
                return self.next_graphs(rest, file, folder, name, reach)
            about = ", ".join(str(v) for v in (x.get("name"), x.get("by")) if v)
            self.asked_for = about or name
            self.bases["submitted"] = ({"id": "submitted", "name": about or name, "words": str(x.get("words") or "")[:200]}, was)
            self.compare_graphs([y for y in self.since_ if y["id"] not in self.bases])
            self.say_to_page({"is": "graphs", "graphs": self.graphs_for_page()})
        self.asking = earlier.Asked(lambda: "" if os.path.exists(there[0]) else earlier.fetch(file, x["id"], there[0], folder, name, reach), {"aside": True, "then": then})
