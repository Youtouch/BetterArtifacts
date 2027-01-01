#!/usr/bin/env python3
"""A second, independent reader of the BetterArtifacts Review Format 1.0, in plain Python (3.8+, standard library only).

It exists to show the format can be read without the JavaScript kit, and to give Python tools (Unreal and Blender
scripts, pipelines, trackers) a reader to copy. It reads the same JSON Schemas (schemas/) with its own validator.

    python3 betterartifacts_format.py validate FILE...     check files; exit 1 if any is invalid
    python3 betterartifacts_format.py summary FILE         one JSON line, as conformance/run.mjs expects

    import betterartifacts_format as ba
    doc = ba.load("feedback.json")
    result = ba.check(doc)            # {"kind", "version", "errors", "warnings"}
    ba.summary(doc)["refs"]           # ["a#1", "a#note", "overall", ...]

Licensed under the Apache License 2.0, like the rest of BetterArtifacts.
"""
import json
import os
import re
import sys

FORMAT_VERSION = "1.0"  # what this reader writes
READS = "1.3"  # the newest minor it knows: 1.1 options carry their own moments, 1.2 marks cover a stretch of time, 1.3 the reviewer's decision
KINDS = ("review", "feedback", "reply", "session")
SCHEMA_DIR = os.environ.get("BETTERARTIFACTS_SCHEMAS") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "schemas")
_FORMAT_RE = re.compile(r"betterartifacts\.([a-z]+)/(\d+)\.(\d+)\Z")


def parse_format(value):
    """'betterartifacts.feedback/1.2' -> ('feedback', 1, 2), anything else -> None."""
    m = _FORMAT_RE.match(value) if isinstance(value, str) else None
    return (m.group(1), int(m.group(2)), int(m.group(3))) if m else None


def unwrap(doc):
    """A database or tool may wrap a document as {"data": ...}, {"value": ...} or {"doc": ...}."""
    while isinstance(doc, dict) and not any(k in doc for k in ("format", "review", "options", "replies")):
        inner = doc.get("data") or doc.get("value") or doc.get("doc")
        if not inner:
            break
        doc = inner
    return doc


def kind_of(doc):
    doc = unwrap(doc)
    if not isinstance(doc, dict):
        return None
    f = parse_format(doc.get("format"))
    if f:
        return f[0] if f[0] in KINDS else None
    options = doc.get("options")
    if isinstance(options, list):
        return "review"
    if isinstance(options, dict):
        return "feedback"
    if doc.get("review") and (doc.get("text") or doc.get("set")):
        return "review"
    if any(k in doc for k in ("replies", "message", "notes", "decision")):
        return "reply"
    return None


# --- JSON Schema 2020-12, the part the Review Format schemas use -----------------------------------------------

def _type_name(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "boolean"
    if isinstance(v, (int, float)):
        return "number"
    if isinstance(v, str):
        return "string"
    if isinstance(v, list):
        return "array"
    return "object"


def _is_type(v, t):
    if t == "integer":
        return not isinstance(v, bool) and (isinstance(v, int) or (isinstance(v, float) and v.is_integer()))
    return _type_name(v) == t


def _pattern(p):
    if p.endswith("$") and not p.endswith("\\$"):
        p = p[:-1] + r"\Z"  # in Python, $ also matches before a final newline; JSON Schema's does not
    return re.compile(p, re.ASCII)


def _equal(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    return a == b


def _ptr(path, key):
    return path + "/" + str(key).replace("~", "~0").replace("/", "~1")


class Validator:
    def __init__(self, schema):
        self.root = schema

    def _ref(self, ref):
        if ref == "#":
            return self.root
        if not ref.startswith("#/"):
            raise ValueError("only local $ref values are supported: " + ref)
        node = self.root
        for part in ref[2:].split("/"):
            node = node[part.replace("~1", "/").replace("~0", "~")]
        return node

    def errors(self, value):
        out = []
        self._check(self.root, value, "", out)
        seen, unique = set(), []
        for e in out:
            if e not in seen:
                seen.add(e)
                unique.append(e)
        return unique

    def _passes(self, schema, v, path):
        out = []
        self._check(schema, v, path, out)
        return not out

    def _check(self, s, v, path, out):
        if s is True or s is None:
            return
        if s is False:
            out.append((path, "no value is allowed here"))
            return
        if "$ref" in s:
            self._check(self._ref(s["$ref"]), v, path, out)
        if "type" in s:
            types = s["type"] if isinstance(s["type"], list) else [s["type"]]
            if not any(_is_type(v, t) for t in types):
                out.append((path, "should be %s, got %s" % (" or ".join(types), _type_name(v))))
                return
        if "const" in s and not _equal(v, s["const"]):
            out.append((path, "should be " + json.dumps(s["const"])))
        if "enum" in s and not any(_equal(v, e) for e in s["enum"]):
            out.append((path, "should be one of " + ", ".join(json.dumps(e) for e in s["enum"])))
        if isinstance(v, str):
            if "minLength" in s and len(v) < s["minLength"]:
                out.append((path, "is too short"))
            if "maxLength" in s and len(v) > s["maxLength"]:
                out.append((path, "is too long"))
            if "pattern" in s and not _pattern(s["pattern"]).search(v):
                out.append((path, "should match " + s["pattern"]))
        if _type_name(v) == "number":
            if "minimum" in s and v < s["minimum"]:
                out.append((path, "should be at least %s" % s["minimum"]))
            if "maximum" in s and v > s["maximum"]:
                out.append((path, "should be at most %s" % s["maximum"]))
            if "exclusiveMinimum" in s and v <= s["exclusiveMinimum"]:
                out.append((path, "should be more than %s" % s["exclusiveMinimum"]))
            if "exclusiveMaximum" in s and v >= s["exclusiveMaximum"]:
                out.append((path, "should be less than %s" % s["exclusiveMaximum"]))
        if isinstance(v, list):
            if "minItems" in s and len(v) < s["minItems"]:
                out.append((path, "should have at least %d items" % s["minItems"]))
            if "maxItems" in s and len(v) > s["maxItems"]:
                out.append((path, "should have at most %d items" % s["maxItems"]))
            pre = s.get("prefixItems", [])
            for i, sub in enumerate(pre[: len(v)]):
                self._check(sub, v[i], _ptr(path, i), out)
            if "items" in s:
                for i in range(len(pre), len(v)):
                    self._check(s["items"], v[i], _ptr(path, i), out)
        if isinstance(v, dict):
            for k in s.get("required", []):
                if k not in v:
                    out.append((path, 'needs "%s"' % k))
            props = s.get("properties", {})
            pats = [(_pattern(p), sub) for p, sub in s.get("patternProperties", {}).items()]
            for k, x in v.items():
                if "propertyNames" in s:
                    self._check(s["propertyNames"], k, _ptr(path, k), out)
                known = False
                if k in props:
                    known = True
                    self._check(props[k], x, _ptr(path, k), out)
                for rx, sub in pats:
                    if rx.search(k):
                        known = True
                        self._check(sub, x, _ptr(path, k), out)
                if not known and "additionalProperties" in s:
                    if s["additionalProperties"] is False:
                        out.append((_ptr(path, k), "is not a known field here"))
                    else:
                        self._check(s["additionalProperties"], x, _ptr(path, k), out)
        for sub in s.get("allOf", []):
            self._check(sub, v, path, out)
        if "anyOf" in s and not any(self._passes(sub, v, path) for sub in s["anyOf"]):
            out.append((path, "matches none of the allowed shapes"))
        if "oneOf" in s and sum(1 for sub in s["oneOf"] if self._passes(sub, v, path)) != 1:
            out.append((path, "does not match exactly one of the allowed shapes"))
        if "not" in s and self._passes(s["not"], v, path):
            out.append((path, "has a shape that is not allowed here"))
        if "if" in s:
            if self._passes(s["if"], v, path):
                if "then" in s:
                    self._check(s["then"], v, path, out)
            elif "else" in s:
                self._check(s["else"], v, path, out)


_validators = {}


def validator(kind):
    if kind not in _validators:
        with open(os.path.join(SCHEMA_DIR, kind + ".schema.json"), encoding="utf-8") as f:
            _validators[kind] = Validator(json.load(f))
    return _validators[kind]


# --- The format's rules ------------------------------------------------------------------------------------------

def check(doc):
    """{"kind", "version", "errors": [text], "warnings": [text]}; no errors means valid."""
    doc = unwrap(doc)
    kind = kind_of(doc)
    if not kind:
        return {"kind": None, "version": None, "errors": ["not a review.json, feedback document or reply file"], "warnings": []}
    errors, warnings, version = [], [], FORMAT_VERSION
    if "format" in doc:
        f = parse_format(doc["format"])
        if not f:
            errors.append('format "%s" is not betterartifacts.<review|feedback|reply>/<major>.<minor>' % doc["format"])
        else:
            version = "%d.%d" % (f[1], f[2])
            if f[1] != 1:
                return {"kind": kind, "version": version, "errors": ["format version %s: this reader reads version 1 only" % version], "warnings": []}
            if f[2] > int(READS.split(".")[1]):
                warnings.append("format version %s is newer than %s: fields this reader does not know are ignored" % (version, READS))
    else:
        warnings.append('no "format" field: read as betterartifacts.%s/%s' % (kind, FORMAT_VERSION))
    errors += ["%s %s" % (p or "(top)", m) for p, m in validator(kind).errors(doc)]
    return {"kind": kind, "version": version, "errors": errors, "warnings": warnings}


def reply_status(answer):
    if isinstance(answer, dict):
        return answer.get("status") if answer.get("status") in ("done", "question", "wontdo", "answered") else "answered"
    t = str(answer if answer is not None else "").strip()
    if re.match(r"done\s*:", t, re.I):
        return "done"
    if re.match(r"won'?t do\s*:", t, re.I):
        return "wontdo"
    if t.endswith("?"):
        return "question"
    return "answered"


APPROVALS = ("approved", "approved-with-changes", "changes-required")


def summary(raw):
    """What this reader gets out of a document, in the shape conformance/run.mjs compares."""
    doc, r = unwrap(raw), check(raw)
    out = {"kind": r["kind"], "version": r["version"], "valid": not r["errors"]}
    if r["errors"]:
        return out
    if r["kind"] == "review":
        out["options"] = [o["id"] for o in doc.get("options") or []]
        items = doc.get("set") or []
        items = items if isinstance(items, list) else items.get("items") or []
        out["set"] = [x if isinstance(x, str) else next((x[k] for k in ("file", "id", "label", "after", "before", "image") if x.get(k)), None) for x in items]
        texts = doc.get("text") or []
        texts = texts if isinstance(texts, list) else texts.get("files") or [texts] if isinstance(texts, dict) else [texts]
        out["text"] = [x if isinstance(x, str) else x.get("file") or x.get("path") for x in texts]
        out["tokens"] = sorted(doc.get("tokens") or {})
        p = doc.get("print")
        out["print"] = [p.get("width"), p.get("height"), p.get("unit") or "mm", p.get("bleed") or 0] if p else None
        checks = doc.get("checklist") or []
        checks = checks if isinstance(checks, list) else checks.get("items") or []
        out["checklist"] = [x if isinstance(x, str) else x.get("text") for x in checks]
    elif r["kind"] == "feedback":
        out["pick"] = doc.get("pick")
        out["approval"] = doc.get("approval") if doc.get("approval") in APPROVALS else None
        out["print"] = {"%s#%s" % (oid, m["n"]): m["print"]["at"] for oid, f in doc["options"].items() for m in f.get("marks") or [] if isinstance((m.get("print") or {}).get("at"), list)}
        refs, spans, voice, images, priority, tags, measured, widths = [], {}, [], {}, {}, {}, {}, {}
        for oid, f in doc["options"].items():
            for m in f.get("marks") or []:
                refs.append("%s#%s" % (oid, m["n"]))
                if isinstance(m.get("span"), list):
                    spans["%s#%s" % (oid, m["n"])] = m["span"]
                if isinstance((m.get("voice") or {}).get("audio"), str):
                    voice.append("%s#%s" % (oid, m["n"]))
                if isinstance(m.get("images"), list) and m["images"]:
                    images["%s#%s" % (oid, m["n"])] = len(m["images"])
                if isinstance((m.get("measure") or {}).get("text"), str):
                    measured["%s#%s" % (oid, m["n"])] = m["measure"]["text"]
                if isinstance(m.get("width"), int):
                    widths["%s#%s" % (oid, m["n"])] = m["width"]
                if m.get("priority") in ("high", "medium", "low"):
                    priority["%s#%s" % (oid, m["n"])] = m["priority"]
                if isinstance(m.get("tags"), list) and m["tags"]:
                    tags["%s#%s" % (oid, m["n"])] = sorted(str(t) for t in m["tags"])
            if isinstance(f.get("retime"), dict) and f["retime"].get("edits"):
                refs.append(oid + "#timing")
            if f.get("note"):
                refs.append(oid + "#note")
        if doc.get("overall"):
            refs.append("overall")
        out["refs"] = sorted(refs)
        out["spans"] = spans
        if isinstance((doc.get("voice") or {}).get("audio"), str):
            voice.append("overall")
        out["voice"] = sorted(voice)
        if isinstance(doc.get("images"), list) and doc["images"]:
            images["overall"] = len(doc["images"])
        out["images"] = images
        out["priority"] = priority
        out["setup"] = isinstance(doc.get("setup"), dict)
        out["tags"] = tags
        out["measured"] = measured
        out["widths"] = widths
        team = {}
        for e in doc.get("team") or []:
            if not isinstance(e, dict) or not isinstance(e.get("on"), str):
                continue
            if isinstance(e.get("replies"), list) and e["replies"]:
                team.setdefault(e["on"], {})["replies"] = team.get(e["on"], {}).get("replies", 0) + len(e["replies"])
            if isinstance(e.get("resolved"), dict) and isinstance(e["resolved"].get("done"), bool):
                team.setdefault(e["on"], {})["resolved"] = e["resolved"]["done"]
            if isinstance(e.get("pinned"), dict) and isinstance(e["pinned"].get("done"), bool):
                team.setdefault(e["on"], {})["pinned"] = e["pinned"]["done"]
            if isinstance(e.get("assigned"), dict) and isinstance(e["assigned"].get("to"), str):
                team.setdefault(e["on"], {})["assigned"] = e["assigned"]["to"]
            if isinstance(e.get("reactions"), list) and e["reactions"]:
                team.setdefault(e["on"], {})["reactions"] = {y: 1 for y in sorted(set(e["reactions"]))}
        for oid, f in doc["options"].items():
            for m in f.get("marks") or []:
                if isinstance(m.get("thread"), list) and m["thread"]:
                    team.setdefault("%s#%s" % (oid, m["n"]), {})["replies"] = len(m["thread"])
                if m.get("resolved"):
                    team.setdefault("%s#%s" % (oid, m["n"]), {})["resolved"] = True
                if m.get("pinned"):
                    team.setdefault("%s#%s" % (oid, m["n"]), {})["pinned"] = True
                if isinstance(m.get("assigned"), dict) and isinstance(m["assigned"].get("to"), str):
                    team.setdefault("%s#%s" % (oid, m["n"]), {})["assigned"] = m["assigned"]["to"]
                if isinstance(m.get("reactions"), dict) and m["reactions"]:
                    team.setdefault("%s#%s" % (oid, m["n"]), {})["reactions"] = {y: len(m["reactions"][y]) for y in sorted(m["reactions"])}
        out["team"] = team
        out["also"] = {"%s#%s" % (oid, m["n"]): {**({"options": sorted(m["also"]["options"])} if m["also"].get("options") else {}), **({"times": m["also"]["times"]} if m["also"].get("times") else {})}
                       for oid, f in doc["options"].items() for m in f.get("marks") or [] if isinstance(m.get("also"), dict)}
        out["element"] = {"%s#%s" % (oid, m["n"]): m["element"].get("selector")
                          for oid, f in doc["options"].items() for m in f.get("marks") or [] if isinstance(m.get("element"), dict)}
        out["words"] = {"%s#%s" % (oid, m["n"]): [m["words"].get("from"), m["words"].get("to")]
                        for oid, f in doc["options"].items() for m in f.get("marks") or [] if isinstance(m.get("words"), dict)}
        out["text"] = [x["file"] for x in (doc.get("text") or {}).get("files") or []]
        out["passages"] = {"%s#%s" % (oid, m["n"]): [m["passage"]["file"], m["passage"]["line"][0], m["passage"]["quote"], m["passage"].get("to")]
                           for oid, f in doc["options"].items() for m in f.get("marks") or [] if isinstance(m.get("passage"), dict)}
        out["retime"] = {oid: [e["do"] for e in f["retime"]["edits"]] for oid, f in doc["options"].items() if isinstance(f.get("retime"), dict) and f["retime"].get("edits")}
        out["set"] = {x["id"]: x.get("verdict") for x in (doc.get("set") or {}).get("items") or []}
        out["checklist"] = {x["id"]: x.get("verdict") for x in (doc.get("checklist") or {}).get("items") or []}
        out["accepted"] = {oid: sorted(f["accepted"]) for oid, f in doc["options"].items() if isinstance(f.get("accepted"), list)}
        a = doc.get("apply")
        out["apply"] = {"option": a["option"], "set": {x["token"]: x["value"] for x in a["set"]}} if a else None
    elif r["kind"] == "session":
        out["pages"] = ["%s r%s" % (p["review"], p["round"]) for p in doc["pages"]]
    else:
        out["replies"] = {k: reply_status(v) for k, v in (doc.get("replies") or {}).items()}
    return out


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main(argv):
    for stream in (sys.stdout, sys.stderr):  # on Windows, another program gets the letters of one country otherwise
        if hasattr(stream, "reconfigure") and not stream.isatty():
            stream.reconfigure(encoding="utf-8")
    if len(argv) < 2 or argv[0] not in ("validate", "summary"):
        print(__doc__.split("\n\n")[1], file=sys.stderr)
        return 2
    if argv[0] == "summary":
        try:
            doc = load(argv[1])
        except (OSError, ValueError, RecursionError):
            doc = None
        print(json.dumps(summary(doc), ensure_ascii=False))
        return 0
    bad = 0
    for path in argv[1:]:
        try:
            r = check(load(path))
        except (OSError, ValueError, RecursionError) as e:
            print("%s: not JSON: %s" % (path, e))
            bad += 1
            continue
        for w in r["warnings"]:
            print("%s: warn: %s" % (path, w))
        for e in r["errors"]:
            print("%s: error: %s" % (path, e))
        if r["errors"]:
            bad += 1
        else:
            print("%s: ok (%s %s)" % (path, r["kind"], r["version"]))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
