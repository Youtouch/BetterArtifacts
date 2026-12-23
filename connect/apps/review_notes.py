"""Reads the feedback files a review page saves, and writes the reply file, for add-ons inside other apps.
Python 3.7 or newer, no libraries. The formats: spec/feedback.md and spec/reply.md.

    from review_notes import read_files, notes_of, reply_docs
    docs = read_files(["walk-r1-sam.feedback.json"])
    for n in notes_of(docs): print(n["who"], n["ref"], n["text"], n["times"], n["shape"])
"""
import json
import math
import re

# the colors the page draws with
RGB = {"dislike": (255, 59, 48), "change": (255, 176, 32), "like": (52, 199, 89), "idea": (45, 156, 255), "note": (142, 142, 147)}
MEANING = {"#ff3b30": "dislike", "#ffb020": "change", "#34c759": "like", "#2d9cff": "idea"}
WORDS = {"dislike": "Problem", "change": "Change", "like": "Keep", "idea": "Idea", "note": "Note"}
SPOKEN = "Spoken note: listen to it on the page"
WHOLE = ("picture", "model", "page")  # parts that stand for the whole picture: no name worth showing


def number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def numbers(v, n):
    return isinstance(v, (list, tuple)) and len(v) == n and all(number(x) for x in v)


def one_line(v):
    return " ".join(str(v if v is not None else "").split())


def rows(v):
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def feedback_of(doc, name="this file"):
    """A feedback document, also from inside a database wrapper, or a ValueError in words."""
    if isinstance(doc, dict) and "options" not in doc and isinstance(doc.get("data"), dict):
        doc = doc["data"]
    if isinstance(doc, dict) and isinstance(doc.get("pages"), list) and "options" not in doc:
        raise ValueError("%s holds a whole session of several pages. On each page, use Save file and open those" % name)
    if isinstance(doc, dict) and ("panels" in doc or "set" in doc and "options" not in doc):
        raise ValueError("%s is the review itself, not the feedback a reviewer sent back" % name)
    if not isinstance(doc, dict) or not isinstance(doc.get("options"), dict) or not doc.get("review"):
        raise ValueError("%s is not a feedback file from a review page. Send on the page saves one: its name ends in .feedback.json" % name)
    return doc


def read_files(paths):
    docs = []
    for path in paths:
        name = re.split(r"[\\/]", str(path))[-1]
        try:
            with open(path, encoding="utf-8-sig") as f:
                doc = json.load(f)
        except (ValueError, UnicodeDecodeError):
            raise ValueError("%s is not a feedback file from a review page. Send on the page saves one: its name ends in .feedback.json" % name)
        except OSError as e:
            raise ValueError("%s can't be read: %s" % (name, e.strerror or e))
        docs.append(feedback_of(doc, name))
    if len({(d["review"], d.get("round", 1)) for d in docs}) > 1:
        raise ValueError("These files are about different reviews or rounds. Open the ones of one round together")
    return as_one_round(docs)


def as_one_round(docs):
    """The files as they count (roundOf in connect/notes.mjs): a merged one stands for everyone in it, a person's newest file for their
    older ones, what people said under a note is on the note, and each picture of a set is an option of its own."""
    merged = [d for d in docs if d.get("status") == "merged"]
    if len(merged) > 1:
        raise ValueError("These are two merged files of one round. Open only the newest one")
    if merged:
        has = {one_line(n).lower() for n in merged[0].get("reviewers") or []}
        left = next((d for d in docs if d.get("status") != "merged" and one_line(d.get("reviewer")).lower() not in has), None)
        if left:
            raise ValueError("The merged file doesn't have %s notes. Open everyone's own files, without the merged one" % (one_line(left.get("reviewer")) + "'s" if one_line(left.get("reviewer")) else "everyone's"))
        docs = merged
    newest = {}  # the same person's file twice: the newer one counts
    for i, d in enumerate(docs):
        who = one_line(d.get("reviewer")).lower() or "#%d" % i
        if who not in newest or _when(d) >= _when(newest[who]):
            newest[who] = d
    docs = list(newest.values())
    _talk(docs)
    return [pictures_apart(dict(d, team=[])) for d in docs]


def _when(d):
    return str(d.get("sentAt") or d.get("updatedAt") or "")


def _number_of(m, i):
    return m["n"] if m.get("n") is not None else i + 1


def _talk(docs):
    """Puts what people said under each other's notes, from everyone's "team", on the notes: replies, and whether it's settled."""
    docs = [d for d in docs if d.get("status") != "merged"]  # a merge did it already, and what it couldn't place is about no note in it
    marks, settled = {}, {}
    for d in docs:
        me = one_line(d.get("reviewer")).lower()
        for oid, f in d["options"].items():
            for i, m in enumerate(rows(f.get("marks")) if isinstance(f, dict) else []):
                marks[(me, "%s#%s" % (oid, _number_of(m, i)))] = m
                if m.get("id"):  # counts together with its option: hand-written files use the same ones on every option
                    marks[(me, "id:%s/%s" % (oid, m["id"]))] = m
    for d in docs:
        me = one_line(d.get("reviewer"))
        for t in rows(d.get("team")):
            on = re.match(r"^(?:(.+):)?([^:#\s]+#\S+)$", str(t.get("on") or ""))  # a name can have a colon in it
            if not on:
                continue
            who, ref = (one_line(on.group(1)) or me).lower(), on.group(2)
            m = marks.get((who, "id:%s/%s" % (ref.split("#")[0], t.get("id")))) or marks.get((who, ref))
            if not m:
                continue
            by = one_line(t.get("by")) or me
            m["thread"] = sorted(rows(m.get("thread")) + [dict(r, by=by) for r in rows(t.get("replies"))], key=lambda r: str(r.get("at") or ""))
            s = t.get("resolved")
            if isinstance(s, dict) and str(s.get("at") or "") >= str(settled.get(id(m), (m, {}))[1].get("at") or ""):
                settled[id(m)] = m, s
    for m, s in settled.values():
        if s.get("done"):
            m["resolved"] = s


def pictures_apart(d):
    """A review of many pictures as one where each picture is an option (picturesApart in connect/layers.mjs), with its own stage.
    What is not about one picture stays on its version."""
    s = d.get("set")
    if not isinstance(s, dict) or not isinstance(s.get("items"), list):
        return d
    items, changes = [x for x in rows(s["items"]) if x.get("id") is not None], s.get("ask") == "changes"
    files, rest, options, drawn = {str(x["id"]): str(x.get("file") or x["id"]) for x in items}, {}, {}, rows((d.get("state") or {}).get("marks"))
    session = [x for x in drawn if not x.get("screen")]

    def at(item, version):
        key, f = item if version == "set" else "%s-%s" % (item, version), rest.get(version) or {}
        named = {"today": "before", "a": "after"}.get(version, version) if changes else one_line(f.get("label")) or version
        file = files.get(item, item)
        return options.setdefault(key, {"label": file if version == "set" else "%s (%s)" % (file, named), "marks": [], "file": file, "where": f.get("where")}), key
    for version, f in d["options"].items():
        if not isinstance(f, dict):
            continue
        rest[version] = dict(f, marks=[])
        for i, m in enumerate(rows(f.get("marks"))):
            m = dict(m, n=_number_of(m, i))
            if not m.get("screen"):
                rest[version]["marks"].append(m)
                continue
            o, key = at(str(m["screen"]), version)
            if numbers(m.get("px"), 2) and numbers(m.get("at"), 2) and min(m["px"] + m["at"]) > 0:
                w, h = m["px"][0] / m["at"][0], m["px"][1] / m["at"][1]
                wide = min(1600, max(800, w))
                o.setdefault("stage", [round(wide), max(1, round(h * wide / w))])
            o["marks"].append(dict(m, ref="%s#%s" % (version, m["n"]), screen=None))
            session += [dict(x, opt=key) for x in drawn if x.get("screen") and x.get("id") and x.get("id") == m.get("id") and x.get("opt") == version]
    for x in items:
        if x.get("note"):
            o, _ = at(str(x["id"]), "set" if s.get("ask") == "choose" else "a" if changes else d.get("pick") or "today")
            o["note"], o["note_ref"] = ("Rejected: " if x.get("verdict") == "reject" and not d.get("reviewers") else "") + str(x["note"]), "picture#%s" % x["id"]
    return dict({k: v for k, v in d.items() if k != "set"}, options={**rest, **options}, state={"marks": session})


def _shape(m, stage):
    """A mark's drawing as fractions of the stage, y down: {kind, points | runs | box, exact}. None when it has no place."""
    w, h = stage
    kind = m.get("kind")

    def pt(x, y):
        return [x / w, y / h]
    if kind == "pen" and isinstance(m.get("pts"), list):
        pts = [pt(p[0], p[1]) for p in m["pts"] if isinstance(p, list) and len(p) >= 2 and number(p[0]) and number(p[1])]
        cuts = [0] + [c for c in m.get("cuts") or [] if isinstance(c, int) and 0 < c < len(pts)] + [len(pts)]
        runs = [pts[a:b] for a, b in zip(cuts, cuts[1:]) if b > a]
        return {"kind": "pen", "runs": runs, "exact": True} if runs else None
    if kind == "arrow" and all(number(m.get(k)) for k in ("x1", "y1", "x2", "y2")):
        return {"kind": "arrow", "points": [pt(m["x1"], m["y1"]), pt(m["x2"], m["y2"])], "exact": True}
    if kind in ("circle", "box", "cross") and all(number(m.get(k)) for k in ("x", "y", "w", "h")):
        return {"kind": kind, "box": pt(m["x"], m["y"]) + pt(m["w"], m["h"]), "exact": True}
    if number(m.get("x")) and number(m.get("y")):
        return {"kind": "text" if kind == "text" else "pin", "points": [pt(m["x"], m["y"])], "exact": True}
    if kind == "pen" or not numbers(m.get("at"), 2):
        return None
    return {"kind": kind, "points": [list(m["at"])], "exact": kind in ("pin", "text")}


def _place(mark, drawn, stage):
    """The drawing from the page's session when the file has it, else the position the mark says it is at."""
    if mark.get("kind") == "span":
        return None
    if drawn:
        s = _shape(drawn, stage)
        if s:
            return s
    if not numbers(mark.get("at"), 2):
        return None
    to = mark.get("to")
    if mark.get("kind") == "arrow" and isinstance(to, dict) and numbers(to.get("at"), 2):
        return {"kind": "arrow", "points": [list(mark["at"]), list(to["at"])], "exact": True}
    return {"kind": mark.get("kind") if mark.get("kind") in ("text",) else "pin", "points": [list(mark["at"])],
            "exact": mark.get("kind") in ("pin", "text")}


def edit_words(e):
    def s(v):
        return "%.2f" % v if number(v) else "?"
    if e.get("do") == "hold":
        return "hold %s s at %s s" % (s(e.get("seconds")), s(e.get("at")))
    if e.get("do") == "cut":
        return "cut %s-%s s" % (s(e.get("from")), s(e.get("to")))
    return "%s-%s s at %s×" % (s(e.get("from")), s(e.get("to")), e.get("rate"))


def time_words(times):
    """0.62 s, or 0.40 to 1.15 s; a note that is also at other moments has them all."""
    return ", ".join("%.2f%s s" % (a, " to %.2f" % b if b is not None else "") for a, b in times)


def notes_of(docs):
    """Every note of these documents, in the order of the files: a list of
    { doc, ref, id, option, label, who, text, title, meaning, kind, times: [[from, to or None], ...], shape, model, replies, resolved,
      also, tags, priority, on, at, place }. ref is what a reply answers (b#2, b#note, b#timing, overall, picture#cart). on is the parts
    it is about, place the first one's place in the project when the page knew, at its spot as fractions of the picture or None.
    docs come from read_files or as_one_round."""
    out = []
    for di, d in enumerate(docs):
        me = one_line(d.get("reviewer"))
        stage = d["stage"] if numbers(d.get("stage"), 2) and min(d["stage"]) > 0 else [1280, 720]
        state = d.get("state") if isinstance(d.get("state"), dict) else {}
        drawn = {}
        for m in rows(state.get("marks")):
            if m.get("private"):
                continue
            drawn.setdefault(str(m.get("opt")), []).append(m)

        def add(ref, option, label, who, text, meaning="note", kind="note", **more):
            n = {"doc": di, "ref": ref, "id": "", "option": option, "label": label, "who": who, "text": one_line(text), "meaning": meaning,
                 "kind": kind, "times": [], "shape": None, "model": None, "replies": [], "resolved": False, "also": [], "tags": [], "priority": "", "on": [], "at": None, "place": ""}
            n.update(more)
            n["title"] = n["text"] or WORDS[meaning] + (" on " + ", ".join(n["on"]) if n["on"] else "")
            out.append(n)
        for oid, f in d["options"].items():
            if not isinstance(f, dict):
                continue
            label, there = one_line(f.get("label")) or oid, f["stage"] if numbers(f.get("stage"), 2) and min(f["stage"]) > 0 else stage
            mine = drawn.get(oid, [])
            where = f["where"] if isinstance(f.get("where"), dict) else {}
            by_id = {str(m["id"]): m for m in mine if m.get("id")}
            for i, m in enumerate(rows(f.get("marks"))):
                num = _number_of(m, i)
                draw = by_id.get(str(m.get("id"))) or (mine[i] if not m.get("id") and i < len(mine) else None)
                who, ref = one_line(m.get("by")) or me, m.get("ref") or "%s#%s" % (oid, num)
                times = []
                if numbers(m.get("span"), 2):
                    times.append([m["span"][0], m["span"][1]])
                elif number(m.get("t")):
                    times.append([m["t"], None])
                also = m.get("also") if isinstance(m.get("also"), dict) else {}
                times += [[t, None] for t in also.get("times") or [] if number(t)]
                to = m["to"] if m.get("kind") == "arrow" and isinstance(m.get("to"), dict) else {}  # an arrow is about what it points to
                parts = ([to["part"]] if to.get("part") else []) + (m["on"] if isinstance(m.get("on"), list) else [])
                add(ref, oid, label, who, one_line(m.get("label")) or (SPOKEN if isinstance(m.get("voice"), dict) else ""),
                    m.get("meaning") if m.get("meaning") in RGB else "note", str(m.get("kind") or "mark"),
                    id=str(m.get("id") or ""), times=times, shape=_place(m, draw, there), model=m["model"] if isinstance(m.get("model"), dict) else None,
                    spot=[draw["spot"][0] / there[0], draw["spot"][1] / there[1]] if draw and numbers(draw.get("spot"), 2) else None,
                    replies=[(one_line(r.get("by")), one_line(r.get("text"))) for r in rows(m.get("thread")) if one_line(r.get("text"))],
                    resolved=bool(m.get("resolved")), also=[str(o) for o in also.get("options") or []], tags=[one_line(t) for t in m.get("tags") or []],
                    priority=m["priority"] if m.get("priority") in ("high", "medium", "low") else "", on=list(dict.fromkeys(one_line(p) for p in parts if p not in WHOLE)),
                    at=next((list(x) for x in (to.get("at"), m.get("at")) if numbers(x, 2)), None),
                    place=next((where[p] for p in parts if isinstance(p, str) and isinstance(where.get(p), str)), ""))
            tried = f.get("retimes") or ([dict(f["retime"], by=me)] if isinstance(f.get("retime"), dict) else [])
            for r in rows(tried):
                for e in rows(r.get("edits")):
                    a, b = (e.get("at"), None) if e.get("do") == "hold" else (e.get("from"), e.get("to"))
                    add("%s#timing" % oid, oid, label, one_line(r.get("by")) or me, "Timing: " + edit_words(e), "change", "timing",
                        times=[[a, b if number(b) and b > a else None]] if number(a) else [])
            _said(add, f.get("note_ref") or "%s#note" % oid, oid, label, f.get("note"), me, d.get("reviewers"))
        _said(add, "overall", "", "", d.get("overall") or (SPOKEN if isinstance(d.get("voice"), dict) else ""), me, d.get("reviewers"))
        for ref, v in (d.get("lastRound") or {}).items() if isinstance(d.get("lastRound"), dict) else []:
            if isinstance(v, dict) and v.get("ok") is False:
                add("last:%s" % ref, "", "", me, "Not settled yet from last round, %s: %s" % (ref, one_line(v.get("text")) or "still open"), "change")
    return out


def _said(add, ref, option, label, text, me, people):
    if not one_line(text):
        return
    if not isinstance(people, list):  # their own words, with line breaks kept as spaces
        return add(ref, option, label, me, text)
    who = me
    for line in str(text).split("\n"):  # a merged file writes "Name: words"; the lines after it are the same person's
        name = next((p for p in sorted(map(str, people), key=len, reverse=True) if line.startswith(p + ": ")), None)
        who = one_line(name) or who
        if one_line(line):
            add(ref, option, label, who, line[len(name) + 2:] if name else line)


def tokens_of(docs, note):
    """The clip's frame rate and frame order as the reviewer set them on that version, where they changed them."""
    f = docs[note["doc"]]["options"].get(note["option"]) or {}
    changed = {k: v[1] for k, v in (f.get("tokens") or {}).items() if isinstance(v, list) and len(v) == 2} if isinstance(f.get("tokens"), dict) else {}
    changed.update(f.get("values") or {} if isinstance(f.get("values"), dict) else {})
    out = {}
    fps, order = changed.get("shot-fps"), str(changed.get("shot-order") or "").replace(",", " ").replace("_", " ").split()
    if isinstance(fps, (int, float)) and fps > 0:
        out["fps"] = fps
    if order and all(x.isdigit() for x in order):
        out["order"] = [int(x) for x in order]
    return out


def note_frames(note, take, first, fps, tokens):
    """The note's moments as [first frame, last frame] in the app. take: what was kept of the clip, { fps, start, step, count }; without it
    times count from the frame first. tokens: tokens_of(). Page times have two decimals, so half of one is forgiven."""
    clip = take if take and "fps" in take else {}
    fps = tokens.get("fps") or clip.get("fps") or fps  # they can change the speed on the page while they look
    start, step, order, count = clip.get("start", first), clip.get("step", 1), tokens.get("order"), clip.get("count")

    def frame(t):
        i = math.floor(t * fps + 0.005 * fps + 1e-6)
        if order:
            i = order[max(0, min(len(order) - 1, i))]
        if count:
            i = max(0, min(count - 1, i))
        return start + i * step
    return [[frame(a), frame(b) if b is not None else frame(a)] for a, b in note["times"]]


def reply_docs(docs, answers, message=""):
    """The reply files, one for each feedback document that got an answer: [(file name, document)].
    answers: {(document number, ref): {status, text}}."""
    out = []
    for i, d in enumerate(docs):
        replies = {ref: a for (n, ref), a in answers.items() if n == i and not ref.startswith("last:")}
        if not replies and not message:
            continue
        doc = {"format": "betterartifacts.reply/1.0", "review": d["review"], "round": d.get("round", 1)}
        if message:
            doc["message"] = message
        if replies:
            doc["replies"] = replies
        who = re.sub(r"[^\w-]+", "-", one_line(d.get("reviewer")).lower()).strip("-")
        review = re.sub(r"[^\w-]+", "-", str(d["review"])).strip("-") or "review"
        out.append(("%s-r%s%s.reply.json" % (review, doc["round"], "-" + who if who and len(docs) > 1 else ""), doc))
    return out


def answer_of(done, text):
    """What a tick and a line of text say as an answer, or None for neither."""
    text = str(text or "").strip()
    if done:
        return {"status": "done", "text": text or "Done."}
    if not text:
        return None
    m = re.match(r"^won['’]?t do\b[:.,]?\s*", text, re.I)
    if m:
        return {"status": "wontdo", "text": text[m.end():] or "Won't do."}
    return {"status": "question" if text.endswith("?") else "answered", "text": text}
