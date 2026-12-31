# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Does our code for Unreal call what Unreal really has?

    python tools/unreal-names.py                 our code and the stand-in of the tests, against test/py/window/names.json
    python tools/unreal-names.py path/unreal.py  the same against Unreal's own listing, and names.json made new from it

    python tools/unreal-names.py again            only review_window/names.py new, from names.json: after the code uses another name that is in it

Unreal writes that listing itself: Edit > Project Settings > Python > Developer Mode, restart, then
<project>/Intermediate/PythonStub/unreal.py. It has every class, method, argument and property of that version. It is Epic's,
so it is never put in here: names.json only has the names and the arguments of what our own code uses.
"""
import ast
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHARED = os.path.join("engines", "window", "review_kit_core")
CODE = [p for d in ("engines/unreal/review_window", SHARED) for p in sorted(glob.glob(os.path.join(ROOT, d, "*.py")))] + [os.path.join(ROOT, "engines/unreal/review_kit_bridge.py")]
STAND_IN = os.path.join(ROOT, "test/py/window/unreal.py")
FACTS = os.path.join(ROOT, "test/py/window/names.json")
SHIPPED = os.path.join(ROOT, "engines/unreal/review_window/names.py")
# Read in Epic's Python reference for 5.8 and not in the listing at hand: newer, or of a plugin that was off when it was written.
DOCS = {
    "MetasoundFrontendLiteralBlueprintAccess": {"m": {"get_meta_sound_literal_as_%s" % k: [["literal"], 0, r] for k, r in (("bool", "bool"), ("float", "float"), ("integer", "int"))}},
    "_ObjectBase": {"m": {"call_method": [["name", "args", "kwargs"], 2, "Any"]}},  # the listing leaves out the last two
    "WorldPartitionBlueprintLibrary": {"b": ["BlueprintFunctionLibrary"], "m": {"get_actor_descs": [[], 0, "Array[ActorDesc] or None"]}, "p": []},
    "Box": {"b": ["StructBase"], "m": {}, "p": ["min", "max"]},
    "EditorActorSubsystem": {"m": {"set_selected_level_actors": [["actors_to_select"], 0, "None"]}},
}
# What the stand-in does behind the scenes, for the tests and itself.
HELP = set("has in_game tick list put copy seen draw world_tick png remove".split())
# What sockets, files and Python's own modules have.
PLAIN = set("TOP EXACT ANY st_mtime st_mtime_ns st_size hexdigest digest byteswap tobytes frombytes popleft recv bind accept connect connect_ex getsockname select getsockopt setblocking setsockopt search groups getuser array seek shutdown span is_dir microsecond strftime fullmatch finditer".split())
# Used only where they are there: the code asks first and has another way.
MAYBE = {"AudioPreviewSubsystem", "preview_sound", "is_previewing", "stop_preview", "set_preview_float_parameter", "set_preview_int_parameter", "set_preview_bool_parameter",
         "ToolsetRegistry", "is_complete", "get_value_as_json_string", "ReviewKitLibrary", "set_effect_value", "get_variable_float", "get_variable_int", "get_variable_bool",
         "get_variable_color", "get_variable_vec3", "get_variable_position", "get_variable_vec2", "get_variable_vec4"}
PYTHON = set("contextlib os re json time math struct zlib wave array hashlib shutil glob base64 socket threading queue secrets ssl random datetime urllib hmac html sys io subprocess errno collections".split())


# ---------- Unreal's own listing ----------

def split(text):
    """The arguments of a def line, cut at the commas between them: (names, how many have a default)."""
    parts, deep, now, quote = [], 0, "", None
    for ch in text:
        if quote:
            quote = None if ch == quote else quote
        elif ch in "\"'":
            quote = ch
        elif ch in "([{":
            deep += 1
        elif ch in ")]}":
            if not deep:
                break
            deep -= 1
        elif ch == "," and not deep:
            parts.append(now)
            now = ""
            continue
        now += ch
    names, given = [], 0
    for p in parts + [now]:
        m = re.match(r"\s*(\w+)", p)
        if m:
            names.append(m.group(1))
            given += bool(re.match(r"\s*\w+\s*(:[^=]*)?=", p))
    return names, given


def listing(path):
    """The whole listing, line by line: it is too large and too odd for Python's own parser."""
    out, c, marks = {"functions": {}, "classes": {}}, None, []
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            m = re.match(r"class (\w+)(?:\((.*)\))?:", line)
            if m:
                c = out["classes"][m[1]] = {"b": [re.sub(r"\[.*", "", b.strip()) for b in (m[2] or "").split(",") if b.strip()], "m": {}, "p": []}
                marks = []
                continue
            m = re.match(r"( {4})?def (\w+)\((.*)", line)
            if m and not m[1]:
                names, given = split(m[3])
                out["functions"][m[2]] = [names, given]
                c = None
            elif c is None:
                continue
            elif m:
                back = re.search(r"\) -> (.+?):\s*$", line)
                if "@property" in marks:
                    c["p"].append(m[2])
                elif not any(".setter" in x for x in marks):
                    names, given = split(m[3])
                    c["m"][m[2]] = [names if "@staticmethod" in marks else names[1:], given, back[1] if back else ""]
                marks = []
            elif line.startswith("    @"):
                marks.append(line.strip())
            else:
                m = re.match(r"    - ``(\w+)`` \(", line) or re.match(r"    ([A-Z][A-Z0-9_]*)\s*[:=]", line)
                if m:
                    c["p"].append(m[1])
    return out


# ---------- our code ----------

def first_name(node):
    while isinstance(node, (ast.Attribute, ast.Call, ast.Subscript)):
        node = node.func if isinstance(node, ast.Call) else node.value
    return node.id if isinstance(node, ast.Name) else ""


def of_unreal(node):
    return isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id == "unreal"


class Ours:
    """What the code uses of Unreal: classes and functions by name, and everything else it asks of any object."""

    def __init__(self):
        self.top, self.asked, self.calls, own = {}, {}, [], set(PLAIN)
        for t in (str, bytes, dict, list, set, tuple, int, float):
            own |= set(dir(t))
        trees = []
        for path in CODE:
            if path == SHIPPED:
                continue
            with open(path, encoding="utf-8") as f:
                trees.append((path, ast.parse(f.read())))
        for _, tree in trees:
            for n in ast.walk(tree):
                if isinstance(n, (ast.FunctionDef, ast.ClassDef)):
                    own.add(n.name)
                if isinstance(n, ast.Attribute) and isinstance(n.ctx, ast.Store) or isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store):
                    own.add(n.attr if isinstance(n, ast.Attribute) else n.id)
        self.own = own
        for path, tree in trees:
            if SHARED in path:
                continue  # it asks nothing of Unreal: only its names are ours
            for n in ast.walk(tree):
                where = "%s:%d" % (os.path.basename(path), getattr(n, "lineno", 0))
                if isinstance(n, ast.Attribute):
                    if of_unreal(n):
                        self.top.setdefault(n.attr, where)
                    elif of_unreal(n.value):
                        self.asked.setdefault((n.value.attr, n.attr), where)
                    elif first_name(n) not in PYTHON:
                        self.asked.setdefault((None, n.attr), where)
                if isinstance(n, ast.Call):
                    f = n.func
                    if isinstance(f, ast.Name) and f.id in ("getattr", "hasattr", "subsystem") and n.args:
                        said = [a.value for a in n.args if isinstance(a, ast.Constant) and isinstance(a.value, str)]
                        if said and (f.id == "subsystem" or isinstance(n.args[0], ast.Name) and n.args[0].id == "unreal"):
                            self.top.setdefault(said[0], where)
                    if isinstance(f, ast.Attribute) and first_name(f) not in PYTHON:
                        self.calls.append((f, n, where))
                    # quiet(thing.method, a, b) calls it too
                    if isinstance(f, ast.Name) and f.id == "quiet" and n.args and isinstance(n.args[0], ast.Attribute):
                        self.calls.append((n.args[0], ast.Call(func=n.args[0], args=n.args[1:], keywords=n.keywords), where))


class Names:
    def __init__(self, facts):
        self.f, self.c = facts["functions"], facts["classes"]
        self.by = {}
        for c, v in self.c.items():
            for m in v["m"]:
                self.by.setdefault(m, []).append(c)

    def line(self, c):
        out, todo = [], [c]
        while todo:
            x = todo.pop(0)
            if x in self.c and x not in out:
                out.append(x)
                todo += self.c[x].get("b") or []
        return out

    def find(self, c, name):
        for x in self.line(c):
            if name in self.c[x]["m"]:
                return x, self.c[x]["m"][name]
            if name in self.c[x]["p"]:
                return x, None
        return None


def fits(call, fact):
    """Can this call be made with these arguments?"""
    if any(isinstance(a, ast.Starred) for a in call.args) or any(k.arg is None for k in call.keywords):
        return True
    names, given = fact[0], fact[1]
    left = names[len(call.args):]
    said = [k.arg for k in call.keywords]
    return len(call.args) <= len(names) and all(k in left for k in said) and all(n in said for n in names[len(call.args):len(names) - given])


def wrong(ours, names):
    """Every line of ours that asks for something Unreal doesn't have, or with other arguments."""
    out, known = [], set(p for v in names.c.values() for p in v["p"]) | set(names.by)
    for n, where in ours.top.items():
        if n not in names.c and n not in names.f and n not in MAYBE:
            out.append("%s: there is no unreal.%s" % (where, n))
    for (c, n), where in ours.asked.items():
        if n in MAYBE or n.startswith("__"):
            continue
        if c in names.c:
            if not names.find(c, n):
                out.append("%s: there is no unreal.%s.%s" % (where, c, n))
        elif c is None and n not in known and n not in ours.own:
            out.append("%s: nothing has .%s" % (where, n))
    for f, call, where in ours.calls:
        text = "%s: %s" % (where, ast.unparse(call)[:110])
        if of_unreal(f):
            fact = names.f.get(f.attr) or (names.c.get(f.attr) or {"m": {}})["m"].get("__init__")
            facts = [fact] if fact else []
        elif of_unreal(f.value) and f.value.attr in names.c:
            found = names.find(f.value.attr, f.attr)
            facts = [found[1]] if found and found[1] else []
        else:
            facts = [] if f.attr in ours.own else [names.c[c]["m"][f.attr] for c in names.by.get(f.attr, [])]
        if facts and not any(fits(call, x) for x in facts):
            out.append("%s, but it takes (%s)" % (text, ", ".join(facts[0][0])))
    return sorted(set(out))


def stand_in(names):
    """Where the stand-in of the tests takes other arguments than Unreal, so that a test would pass what Unreal refuses."""
    with open(STAND_IN, encoding="utf-8") as f:
        tree = ast.parse(f.read())
    out = []
    for c in tree.body:
        if not isinstance(c, ast.ClassDef) or c.name not in names.c:
            continue
        for f in c.body:
            if not isinstance(f, ast.FunctionDef) or f.name.startswith("_") or f.name.endswith("_") or f.args.vararg:
                continue
            found = names.find(c.name, f.name)
            if not found and f.name not in MAYBE and f.name not in HELP:
                out.append("test/py/window/unreal.py:%d: Unreal's %s has no %s" % (f.lineno, c.name, f.name))
            if not found or not found[1]:
                continue
            static = any(ast.unparse(d) == "staticmethod" for d in f.decorator_list)
            has = [a.arg for a in f.args.posonlyargs + f.args.args][0 if static else 1:]
            real, given = found[1][0], found[1][1]
            need, least = len(has) - len(f.args.defaults), len(real) - given
            if need > least or need < least or any(a != b for a, b in zip(has, real)):
                out.append("test/py/window/unreal.py:%d: %s.%s(%s) is (%s) in Unreal, the first %d needed" % (f.lineno, c.name, f.name, ", ".join(has), ", ".join(real), least))
    return out


def used(ours, names):
    """Only what we use of it: { functions, classes: { name: { b, m, p } } }."""
    with open(STAND_IN, encoding="utf-8") as f:
        ours_too = {c.name: {f.name for f in c.body if isinstance(f, ast.FunctionDef)} for c in ast.parse(f.read()).body if isinstance(c, ast.ClassDef)}
    keep = {}
    asked = {n for _, n in ours.asked}
    for c in sorted((set(ours.top) | set(ours_too)) & set(names.c)):
        for x in names.line(c):
            v, also = names.c[x], ours_too.get(c, set()) | asked
            have = keep.setdefault(x, {"b": v.get("b") or [], "m": {}, "p": []})
            have["m"].update({m: a for m, a in sorted(v["m"].items()) if m in also and not m.startswith("__") or m == "__init__" and c == x and x in ours.top})
            have["p"] = sorted({p for p in v["p"] if p in also} | set(have["p"]))
    rest = {n for _, n in ours.asked if n in names.by and n not in ours.own and not any(n in v["m"] for v in keep.values())}
    for n in sorted(rest):
        c = names.by[n][0]
        keep.setdefault(c, {"b": [], "m": {}, "p": []})["m"][n] = names.c[c]["m"][n]
    return {"functions": {n: names.f[n] for n in sorted(ours.top) if n in names.f}, "classes": dict(sorted(keep.items()))}


def shipped(ours, names):
    """What "Check this Unreal" looks for in the editor it runs in: { a name: the classes that can have it }. One of them is enough,
    because the code only shows what is asked, not of what."""
    top = [n for n in sorted(ours.top) if n in names.f or n in names.c]
    exact = ["%s.%s" % k for k in sorted(k for k in ours.asked if k[0] in names.c and k[1] not in MAYBE)]
    any_ = {}
    for c, n in sorted(k for k in ours.asked if not k[0]):
        if n not in MAYBE and n not in ours.own and n in names.by and not n.startswith("__"):
            any_[n] = " ".join(sorted(names.by[n]))
    out = ["# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.",
           '"""Every name of Unreal\'s Python that the window uses. Made by tools/unreal-names.py: "Check this Unreal" looks for each of them."""', ""]
    for what, list_ in (("TOP", top), ("EXACT", exact)):
        out += ["%s = %s.split()" % (what, json.dumps(" ".join(list_)))]
    return "\n".join(out + ["ANY = {"] + ["    %s: %s," % (json.dumps(n), json.dumps(c)) for n, c in any_.items()] + ["}", ""])


def with_docs(facts):
    for c, v in DOCS.items():
        have = facts["classes"].setdefault(c, {"b": v.get("b", []), "m": {}, "p": []})
        for m, a in v["m"].items():
            have["m"][m] = a
        have["p"] = sorted(set(have["p"]) | set(v.get("p", [])))
    return facts


def main(args):
    ours = Ours()
    if args == ["again"]:
        with open(FACTS, encoding="utf-8") as f, open(SHIPPED, "w", encoding="utf-8", newline="\n") as to:
            to.write(shipped(ours, Names(with_docs(json.load(f)))))
    elif args:
        names = Names(with_docs(listing(args[0])))
        facts = used(ours, names)
        with open(FACTS, "w", encoding="utf-8", newline="\n") as f:
            f.write("{\n \"functions\": %s,\n \"classes\": {\n%s\n }\n}\n" % (json.dumps(facts["functions"]), ",\n".join("  %s: %s" % (json.dumps(c), json.dumps(v)) for c, v in facts["classes"].items())))
        with open(SHIPPED, "w", encoding="utf-8", newline="\n") as f:
            f.write(shipped(ours, Names(facts)))
    with open(FACTS, encoding="utf-8") as f:
        names = Names(with_docs(json.load(f)))
    out = wrong(ours, names) + stand_in(names)
    with open(SHIPPED, encoding="utf-8") as f:
        if f.read() != shipped(ours, names):
            out.append("engines/unreal/review_window/names.py is not up to date: run tools/unreal-names.py with Unreal's own listing")
    print("\n".join(out) or "ok: %d names of Unreal, in our code and in the stand-in" % (len(names.f) + sum(len(v["m"]) + len(v["p"]) + 1 for v in names.c.values())))
    return 1 if out else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
