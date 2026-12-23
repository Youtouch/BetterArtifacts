"""The notes in feedback files, per person, and each one drawn as a picture of its own. The drawing follows connect/layers.mjs."""
import json
import math

COLORS = {"dislike": "#ff3b30", "change": "#ffb020", "like": "#34c759", "idea": "#2d9cff"}


def words(text):
    return " ".join(str(text or "").split())


def load(path):
    try:
        with open(path, encoding="utf-8-sig") as f:
            doc = json.load(f)
    except (ValueError, UnicodeDecodeError):
        doc = None
    if isinstance(doc, dict) and not isinstance(doc.get("options"), dict) and isinstance(doc.get("data"), dict):
        doc = doc["data"]
    if not isinstance(doc, dict) or not isinstance(doc.get("options"), dict) or not doc.get("review"):
        raise ValueError("%s is not a feedback file from a review page" % path)
    return doc


def _numbers(*values):
    return all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in values)


def _shape(mark, drawn, stage):
    """What was really drawn, where the file still has the page's session, or a pin at the spot."""
    kind = "pen" if mark.get("kind") == "loop" else mark.get("kind")
    if kind == "span":
        return {"kind": "words"}
    if drawn and drawn.get("kind") == kind:
        g = drawn
        ok = (all(isinstance(p, list) and len(p) > 1 and _numbers(p[0], p[1]) for p in g.get("pts") or [None]) if kind == "pen"
              else _numbers(*(g.get(k) for k in {"arrow": ("x1", "y1", "x2", "y2"), "pin": ("x", "y"), "text": ("x", "y")}.get(kind, ("x", "y", "w", "h")))))
        if ok:
            return dict(g)
    at = mark.get("at")
    if isinstance(at, list) and len(at) == 2 and _numbers(*at):
        return {"kind": "pin", "x": at[0] * stage[0], "y": at[1] * stage[1]}
    return {"kind": "words"}


def marks_of(doc, option):
    stage, session, out = doc.get("stage") or [1280, 720], (doc.get("state") or {}).get("marks") or [], []
    for oid in [option] + [o for o in doc["options"] if o != option]:
        for m in (doc["options"].get(oid) or {}).get("marks") or []:
            if m.get("resolved") or (oid != option and option not in ((m.get("also") or {}).get("options") or [])):
                continue
            drawn = next((x for x in session if isinstance(x, dict) and x.get("opt") == oid and x.get("id") is not None and x.get("id") == m.get("id")), None)
            s = _shape(m, drawn, stage)
            s.update(n=("" if oid == option else oid) + str(m.get("n", "")), by=m.get("by") or doc.get("reviewer") or "", meaning=m.get("meaning") or "",
                     said=str(m.get("label") or "").strip(), t=m.get("t"), span=m.get("span"), on=m.get("on") or [], voice=bool(m.get("voice")), thread=m.get("thread") or [], what="")
            s["color"] = COLORS.get(s["meaning"], "#8e8e93")
            out.append(s)
    return out


def people(docs, option, overall=True):
    """[(name, [mark, ...]), ...] for one option, with the words that have no spot on the picture as marks of kind "words"."""
    out = {}
    for d in docs:
        who = words(d.get("reviewer"))[:1].upper() if len(docs) > 1 else ""
        for m in marks_of(d, option):
            m["n"] = who + m["n"]
            out.setdefault(m["by"], []).append(m)
        names = d.get("reviewers") or []
        for text, what in [((d["options"].get(option) or {}).get("note"), "Note"), (d.get("overall") if overall else "", "Overall")]:
            for line in str(text or "").split("\n") if names else [str(text or "")]:
                by, said = d.get("reviewer") or "", line.strip()
                if names and line.split(":")[0] in names:
                    by, said = line.split(":")[0], line.split(":", 1)[1].strip()
                if said:
                    out.setdefault(by, []).append({"kind": "words", "n": "", "what": what, "by": by, "said": said, "meaning": "", "color": COLORS.get("", "#8e8e93"), "thread": []})
    return [(words(name) or "Notes", marks) for name, marks in out.items()]


def options_with_notes(docs):
    ids = list(dict.fromkeys(o for d in docs for o in d["options"]))
    pick = next((d.get("pick") for d in docs if d.get("pick")), None)
    found = [o for o in ids if people(docs, o, overall=False)]
    label = {o: next((d["options"][o].get("label") for d in docs if o in d["options"] and d["options"][o].get("label")), o) for o in ids}
    return sorted(found or ([pick] if pick in ids else ids[:1]), key=lambda o: o != pick), label


def layer_name(m):
    when = " at %s-%s s" % tuple(m["span"]) if isinstance(m.get("span"), list) and len(m["span"]) == 2 else " at %s s" % m["t"] if _numbers(m.get("t")) else ""
    kind = {"pen": "stroke", "cross": "cross out", "words": "note"}.get(m["kind"], m["kind"])
    said = words(m["said"]) or ("spoken note, listen to it on the page" if m.get("voice") else kind + (" on " + ", ".join(m["on"]) if m.get("on") else ""))
    return "%s%s%s: %s%s" % (m["n"] + " " if m["n"] else "", m["what"] or m["meaning"] or "note", when, said, "".join(" / %s: %s" % (words(r.get("by")), words(r.get("text"))) for r in m["thread"]))


def draw(groups, width, height, stage):
    """[(name, [(layer name, meaning, x, y, QImage or None), ...]), ...]: every note on a picture width by height, as small as it can be."""
    from .qt import QtCore, QtGui
    P, R, Q = QtCore.QPointF, QtCore.QRectF, QtGui
    k = min(width / stage[0], height / stage[1])  # the picture fills the stage, or sits in its middle
    ox, oy = (width - stage[0] * k) / 2, (height - stage[1] * k) / 2
    u = max(width, height) / 1280.0
    small = 15 * u < 7  # on a tiny picture words can't be read: they stay in the layers' names
    white, dark = Q.QColor("white"), Q.QColor(0, 0, 0, 190)
    at = lambda x, y: P(ox + x * k, oy + y * k)
    font = lambda px, bold=600: _font(Q, px, bold)
    align = QtCore.Qt.AlignmentFlag
    placed, state = [], {"row": 14 * u}
    round_pen = lambda c, w: Q.QPen(Q.QBrush(c), w, QtCore.Qt.PenStyle.SolidLine, QtCore.Qt.PenCapStyle.RoundCap, QtCore.Qt.PenJoinStyle.RoundJoin)

    def pin_head(m):
        p, r = at(m["x"], m["y"]), 13 * u
        up = 1 if p.y() > r * 2.8 else -1
        return p, P(p.x(), p.y() - r * 1.75 * up), r, up

    if not small:
        for _, marks in groups:
            for m in marks:
                if m["kind"] == "pin":
                    p, c, r, up = pin_head(m)
                    placed.append(R(c.x() - r, c.y() - r, 2 * r, 2 * r).united(R(p.x() - 1, min(p.y(), c.y()), 2, abs(p.y() - c.y()))))

    def text_path(lines, x, y, px, bold=600):
        path, step = Q.QPainterPath(), px * 1.3
        for i, line in enumerate(lines):
            path.addText(P(x, y + px + i * step), font(px, bold), line)
        return path

    def wrap(text, px, room, most=10):
        fm, out = Q.QFontMetricsF(font(px)), []
        for para in str(text).split("\n"):
            line = ""
            for w in para.split():
                if line and fm.horizontalAdvance(line + " " + w) <= room:
                    line += " " + w
                    continue
                if line:
                    out.append(line)
                line = w
                while fm.horizontalAdvance(line) > room and len(line) > 1:  # a long word, or a language without spaces
                    n = 1
                    while n < len(line) and fm.horizontalAdvance(line[: n + 1]) <= room:
                        n += 1
                    out.append(line[:n])
                    line = line[n:]
            if line:
                out.append(line)
        if len(out) > most:
            out = out[:most]
            out[-1] = out[-1].rstrip() + "…"
        return out, max([fm.horizontalAdvance(l) for l in out] or [0])

    def one(m):
        """The painting steps of one note, as (what to do, the box it needs)."""
        color, steps, px = Q.QColor(m["color"]), [], 15 * u
        fill = lambda path, c: steps.append((path, None, c))
        stroke = lambda path, c, w: steps.append((path, round_pen(c, w), None))

        def disk(c, r, col):
            path = Q.QPainterPath()
            path.addEllipse(c, r, r)
            fill(path, col)

        def number(c, r):
            if m["n"] and not small:
                size = (10 if len(m["n"]) > 2 else 13) * u
                w = Q.QFontMetricsF(font(size, 700)).horizontalAdvance(m["n"])
                path = Q.QPainterPath()
                path.addText(P(c.x() - w / 2, c.y() + size * 0.36), font(size, 700), m["n"])
                fill(path, white)

        if m["kind"] == "words":
            lines, wide = wrap(m["said"] or layer_name(m), px, width * 0.45)
            lead, tall = (26 * u if m["n"] else 0), len(lines) * px * 1.35 + 10 * u
            box = R(14 * u, state["row"], lead + wide + 20 * u, tall)
            state["row"] += tall + 8 * u
            if not small:
                plate = Q.QPainterPath()
                plate.addRoundedRect(box, 4 * u, 4 * u)
                stroke(plate, color, 3 * u)
                fill(plate, Q.QColor(20, 23, 28))
                if m["n"]:
                    c = P(box.x() + 16 * u, box.center().y())
                    disk(c, 10 * u, color)
                    number(c, 10 * u)
                fill(text_path(lines, box.x() + 10 * u + lead, box.y() + 5 * u, px), white)
            return steps, box.bottom() > height / 2
        spot = None
        if m["kind"] == "pin":
            p, c, r, up = pin_head(m)
            if small:
                disk(p, max(1.5, 5 * u) + 1, white)
                disk(p, max(1.5, 5 * u), color)
            else:
                head = Q.QPainterPath()
                head.addEllipse(c, r, r)
                tip = Q.QPainterPath()
                tip.addPolygon(Q.QPolygonF([p, P(p.x() - r * 0.86, c.y() + r * 0.5 * up), P(p.x() + r * 0.86, c.y() + r * 0.5 * up)]))
                tip.closeSubpath()
                shape = head.united(tip)
                stroke(shape, white, 3 * u)
                fill(shape, color)
                number(c, r)
            spot = (c, r)
        elif m["kind"] == "text":
            p, size = at(m["x"], m["y"]), max(8 * u, 22 * u * (m.get("size") or 1))
            if not small:
                room = width - p.x() - 8 * u
                path = text_path(wrap(m["said"], size, room if room > size * 6 else width * 0.6, 6)[0], p.x(), p.y() - size, size, 800)
                stroke(path, white, 5 * u)
                fill(path, color)
                c = P(p.x() - 14 * u, p.y() - size * 0.35)
                disk(c, 11 * u, color)
                number(c, 11 * u)
            return steps, False
        else:
            path = Q.QPainterPath()
            if m["kind"] == "pen":
                cuts = [0] + [c for c in m.get("cuts") or [] if isinstance(c, int)] + [len(m["pts"])]
                for a, b in zip(cuts, cuts[1:]):
                    for i, q in enumerate(m["pts"][a:b]):
                        path.lineTo(at(*q[:2])) if i else path.moveTo(at(*q[:2]))
                tag = at(*m["pts"][0][:2])
            elif m["kind"] == "arrow":
                a, b = at(m["x1"], m["y1"]), at(m["x2"], m["y2"])
                g, l = math.atan2(b.y() - a.y(), b.x() - a.x()), min(22 * u, math.hypot(b.x() - a.x(), b.y() - a.y()) * 0.6)
                side = lambda d: P(b.x() - l * math.cos(g + d), b.y() - l * math.sin(g + d))
                path.moveTo(a), path.lineTo(b), path.moveTo(side(-0.45)), path.lineTo(b), path.lineTo(side(0.45))
                tag = a
            else:
                box = R(at(m["x"], m["y"]), at(m["x"] + m["w"], m["y"] + m["h"]))
                tag = box.topRight()
                if m["kind"] == "circle":
                    path.addEllipse(box)
                    tag = P(box.x() + box.width() * 0.85, box.y() + box.height() * 0.1)
                elif m["kind"] == "cross":
                    path.moveTo(box.topLeft()), path.lineTo(box.bottomRight()), path.moveTo(box.topRight()), path.lineTo(box.bottomLeft())
                else:
                    path.addRect(box)
            stroke(path, color, max(1.0, 4 * u))
            if not small:
                disk(tag, 11 * u, color)
                number(tag, 11 * u)
            spot = (tag, 11 * u)
        if m["said"] and not small:  # beside the number, on the other side near the edge, and further down when something is there
            lines, wide = wrap(m["said"], px, max(width * 0.22, 230 * u))
            c, r = spot
            tall, right, left = len(lines) * px * 1.3, c.x() + r + 7 * u, c.x() - r - 7 * u - wide
            xs = [x for x in (right, left) if x >= 4 * u and x + wide <= width - 4 * u] or [max(4 * u, width - wide - 6 * u)]
            y0 = max(4 * u, min(height - tall - 4 * u, c.y() - px * 0.65))
            place = (xs[0], y0)
            for i, x in ((i, x) for i in range(40) for x in xs):
                y = y0 + (-1 if i % 2 else 1) * math.ceil(i / 2) * px * 0.7
                if 2 * u <= y <= height - tall - 2 * u and not any(b.intersects(R(x, y, wide, tall)) for b in placed):
                    place = (x, y)
                    break
            placed.append(R(place[0] - 3 * u, place[1] - 2 * u, wide + 6 * u, tall + 4 * u))
            path = text_path(lines, place[0], place[1], px)
            stroke(path, dark, 4 * u)
            fill(path, white)
        return steps, False

    out = []
    for name, marks in groups:
        layers = []
        for m in marks:
            steps, hide = one(m)
            box = R()
            for path, pen, _ in steps:
                w = pen.widthF() / 2 + 1 if pen else 1
                box = box.united(path.boundingRect().adjusted(-w, -w, w, w))
            box = box.toAlignedRect().intersected(QtCore.QRect(0, 0, width, height))
            image = None
            if not box.isEmpty():
                image = Q.QImage(box.size(), Q.QImage.Format.Format_ARGB32)
                image.fill(0)
                g = Q.QPainter(image)
                g.setRenderHint(Q.QPainter.RenderHint.Antialiasing)
                g.translate(-box.x(), -box.y())
                for path, pen, c in steps:
                    g.strokePath(path, pen) if pen else g.fillPath(path, c)
                g.end()
            layers.append((layer_name(m), m["meaning"], hide, box.x(), box.y(), image))
        out.append((name, layers))
    return out


def _font(Q, px, weight):
    f = Q.QFont()
    f.setPixelSize(max(1, int(round(px))))
    f.setWeight(getattr(Q.QFont.Weight, {600: "DemiBold", 700: "Bold", 800: "ExtraBold"}[weight]))
    return f
