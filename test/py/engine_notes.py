"""What every reader of feedback files must give for the files in test/files/engine-notes: expected.json, made with the reader that the
others follow, connect/apps/review_notes.py. After a change there, or a file added to ROUNDS, write it again and read the difference:

    python3 test/py/engine_notes.py

Godot, Unity and Unreal compare the whole of it in their own tests, After Effects its notes (test/dcc.test.mjs)."""
import json
import os
import sys
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SHARED = os.path.join(ROOT, "test", "files", "engine-notes")
ROUNDS = {
    "two": ["hud-sam", "hud-lee"],
    "odd": ["odd"],
    "talk, and a person's file twice": ["door-ana-older", "door-kim", "door-ana"],
    "merged": ["door-merged"],
    "merged, with a file that is in it": ["door-kim", "door-merged"],
    "merged, without someone": ["door-merged", "door-lee"],
    "merged twice": ["door-merged", "door-merged"],
    "changed pictures": ["theme-lea", "theme-sam"],
    "changed pictures, merged": ["theme-merged"],
    "chosen pictures": ["shoot-mia"],
    "two reviews": ["odd", "hud-sam"],
}
FIELDS = ("ref", "option", "label", "who", "text", "title", "meaning", "on", "place", "at", "replies", "resolved", "also", "tags", "priority")


def notes_as_expected(rn, notes):
    # a timing's moments are in its words
    return [dict({k: n[k] for k in FIELDS}, time="" if n["kind"] == "timing" else rn.time_words(n["times"])) for n in notes]


def make(rn, page):
    """rn and page: the modules review_notes and review_page."""
    out = {"rounds": {}}
    for name, files in ROUNDS.items():
        files = [f + (".json" if f == "odd" else ".feedback.json") for f in files]
        got = out["rounds"][name] = {"files": files}
        try:
            docs = rn.read_files([os.path.join(SHARED, f) for f in files])
        except ValueError as e:
            got["why"] = str(e) + "."
            continue
        notes = rn.notes_of(docs)
        answers = {(n["doc"], n["ref"]): rn.answer_of(n["meaning"] == "dislike", "Why?" if n["meaning"] == "idea" else "") for n in notes}
        got["notes"] = notes_as_expected(rn, notes)
        got["picks"] = [{"doc": i, "who": rn.one_line(d.get("reviewer")), "option": d["pick"], "label": rn.one_line((d["options"].get(d["pick"]) or {}).get("label")) or d["pick"],
                         "values": bool((d.get("apply") or {}).get("set"))} for i, d in enumerate(docs) if d.get("pick")]
        got["replies"] = [{"name": f, "doc": d} for f, d in rn.reply_docs(docs, {k: a for k, a in answers.items() if a})]
    title = "Bar <test> & 体力"
    spec, files = page.image_review(page.slug(title), title, [("Today", "a.png"), ("B", "b.JPG")], "", size=(1280, 720), round=2, fill=True)
    out["page"] = {"spec": {k: v for k, v in spec.items() if k != "css"}, "files": files}
    out["answers"] = {t: [rn.answer_of(False, t) or {}, rn.answer_of(True, t)] for t in ("", " ok ", "How big?", "Won't do: it hides the map", "won’t do", "Wont do that", "Won't double it")}
    out["ids"] = {t: page.slug(t) for t in ("Boss bar", "体力", "Épée no 5", "!!", "  A__b--c ", "L'été : Straße, Œuf 猫の夏")}
    out["whys"] = {}
    path = os.path.join(tempfile.mkdtemp(), "x.json")
    for text in ("", "nope", "[1]", '{"options": {}}', '{"review": "a", "panels": []}', '{"review": "a", "set": {"items": []}}', '{"pages": []}'):
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        try:
            rn.read_files([path])
        except ValueError as e:
            out["whys"][text] = str(e) + "."
    return json.loads(json.dumps(out))


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.join(ROOT, "connect", "apps"))
    import review_notes
    import review_page
    with open(os.path.join(SHARED, "expected.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(make(review_notes, review_page), ensure_ascii=False, indent=1) + "\n")
