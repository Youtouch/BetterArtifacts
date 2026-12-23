"""Where a note goes in the scene: from a spot on the picture to the camera, the view or the model, and the Grease Pencil
objects the drawings are made of. Blender 4.3 and newer can't make annotation strokes from Python any more, so the
drawings are Grease Pencil objects in every version: one for each camera or view, a layer for each person."""
import math

import bpy
from mathutils import Matrix, Vector

from .common import TAG
from .review_notes import RGB, WORDS

COLLECTION = "Review notes"


# ---------- planes: u, v (0 to 1 across the picture, v down) to a point ----------

def fit(size, stage):
    """The picture's place on the page's stage, which shows it whole: (x, y, w, h) as fractions of the stage."""
    k = min(stage[0] / size[0], stage[1] / size[1])
    w, h = size[0] * k / stage[0], size[1] * k / stage[1]
    return (1 - w) / 2, (1 - h) / 2, w, h


def on_picture(p, size, stage):
    x, y, w, h = fit(size, stage)
    return (p[0] - x) / w, (p[1] - y) / h


class CameraPlane:
    """The camera's frame, one step in front of it: drawings here stay on the picture however the camera moves."""

    def __init__(self, camera, size):
        c, (w, h) = camera.data, size
        wide = c.sensor_fit == "HORIZONTAL" or (c.sensor_fit == "AUTO" and w >= h)
        flat = c.type == "ORTHO"
        full = c.ortho_scale if flat else (c.sensor_height if c.sensor_fit == "VERTICAL" else c.sensor_width) / c.lens
        depth = 1.0 if c.clip_start < 0.6 < c.clip_end else c.clip_start * 1.5
        k = 1.0 if flat else depth
        self.w, self.h = (full * k, full * k * h / w) if wide else (full * k * w / h, full * k)
        self.dx, self.dy, self.z = c.shift_x * full * k, c.shift_y * full * k, -depth

    def point(self, u, v):
        return Vector(((u - 0.5) * self.w + self.dx, (0.5 - v) * self.h + self.dy, self.z))


class ViewPlane(CameraPlane):
    """The same for a free 3D view, from what was kept of it. A view shows 72 mm across its longer side."""

    def __init__(self, view, size):
        w, h = size
        full = 72.0 / view["lens"] * (view["distance"] if view["ortho"] else 1.0)
        self.w, self.h = (full, full * h / w) if w >= h else (full * w / h, full)
        self.dx = self.dy = 0.0
        self.z = -1.0


class ModelPlane:
    """A plane through the spot on the model, facing the side it was seen from. The page's model is glTF: y up."""

    def __init__(self, model, at, spot, stage, scale):
        yaw, pitch, zoom = (float(model["view"][k]) for k in ("yaw", "pitch", "zoom"))
        self.right, self.up, self.toward = view_axes(yaw, pitch)
        unit = min(stage) / 2 * 0.8 * zoom / scale  # pixels of the stage for one unit of the scene
        self.w, self.h = stage[0] / unit, stage[1] / unit
        self.at, self.spot = at, spot
        self.lift = scale * 0.01

    def point(self, u, v):
        return self.at + self.right * ((u - self.spot[0]) * self.w) + self.up * ((self.spot[1] - v) * self.h) + self.toward * self.lift


def from_gltf(p):
    return Vector((p[0], -p[2], p[1]))


def view_axes(yaw, pitch):
    """Right, up and toward the viewer, as the page turns its models (rotM in the kit)."""
    y, p = math.radians(yaw), math.radians(pitch)
    cy, sy, cp, sp = math.cos(y), math.sin(y), math.cos(p), math.sin(p)
    return tuple(from_gltf(v) for v in ((cy, 0, sy), (sp * sy, cp, -sp * cy), (-cp * sy, sp, cp * cy)))


def view_rotation(yaw, pitch):
    right, up, toward = view_axes(yaw, pitch)
    return Matrix((right, up, toward)).transposed().to_quaternion()


def lines(shape, aspect):
    """A mark's drawing as lines of (u, v) points. aspect: width over height, so circles and arrow heads keep their form."""
    def ring(cx, cy, rx, ry, n=32):
        return [(cx + rx * math.cos(i * math.tau / n), cy + ry * math.sin(i * math.tau / n)) for i in range(n + 1)]
    kind = shape["kind"]
    if kind == "pen":
        return [[tuple(p) for p in run] if len(run) > 1 else ring(run[0][0], run[0][1], 0.003, 0.003 * aspect, 8) for run in shape["runs"]]
    if kind == "arrow":
        (x1, y1), (x2, y2) = shape["points"]
        dx, dy = x2 - x1, (y2 - y1) / aspect
        long = math.hypot(dx, dy)
        out = [[(x1, y1), (x2, y2)]]
        if long > 1e-6:
            a, head = math.atan2(dy, dx), min(0.025, long * 0.5)
            out.append([(x2 - head * math.cos(a + s), y2 - head * math.sin(a + s) * aspect) for s in (0.45,)] + [(x2, y2)]
                       + [(x2 - head * math.cos(a - 0.45), y2 - head * math.sin(a - 0.45) * aspect)])
        return out
    if "box" in shape:
        x, y, w, h = shape["box"]
        if kind == "circle":
            return [ring(x + w / 2, y + h / 2, w / 2, h / 2, 48)]
        if kind == "cross":
            return [[(x, y), (x + w, y + h)], [(x + w, y), (x, y + h)]]
        return [[(x, y), (x + w, y), (x + w, y + h), (x, y + h), (x, y)]]
    x, y = shape["points"][0]
    return [ring(x, y, 0.008, 0.008 * aspect, 20), ring(x, y, 0.0015, 0.0015 * aspect, 8)]


def words_at(shape):
    """Where the words go: beside the drawing's right side."""
    pts = [p for run in shape["runs"] for p in run] if "runs" in shape else shape.get("points")
    if "box" in shape:
        x, y, w, h = shape["box"]
        return max(x, x + w), min(y, y + h)
    if shape["kind"] == "arrow":
        return tuple(pts[0])
    return max(pts, key=lambda p: p[0])


# ---------- Grease Pencil, the old one (to 4.2) and the new one (4.3 on) ----------

def _pencils():
    return bpy.data.grease_pencils_v3 if hasattr(bpy.data, "grease_pencils_v3") else bpy.data.grease_pencils  # 4.3 to 4.5 have both


def _is_new(data):
    return getattr(data, "id_type", "") == "GREASEPENCIL_V3"


def color_of(meaning, alpha=1.0):
    def linear(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return tuple(linear(c) for c in RGB[meaning]) + (alpha,)


def material(meaning):
    for m in bpy.data.materials:
        if m.get(TAG) == meaning and not m.library:
            return m
    m = bpy.data.materials.new("Review " + WORDS[meaning].lower())
    bpy.data.materials.create_gpencil_data(m)
    m[TAG] = meaning
    m.grease_pencil.color = color_of(meaning)
    return m


def collection(scene):
    for c in bpy.data.collections:
        if c.get(TAG) and not c.library and c.name in scene.collection.children:
            return c
    c = bpy.data.collections.new(COLLECTION)
    c[TAG] = True
    scene.collection.children.link(c)
    return c


def finish(obj, coll):
    obj[TAG] = True
    obj.show_in_front = True
    obj.hide_render = True
    obj.hide_select = True
    coll.objects.link(obj)
    return obj


class Drawing:
    """One Grease Pencil object being filled: notes go in with the frames they show on, and close() writes the strokes."""

    def __init__(self, name, coll):
        self.name, self.coll, self.notes = name, coll, []
        self.obj = None

    def object(self):
        if not self.obj:
            data = _pencils().new(self.name)
            data[TAG] = True
            self.obj = finish(bpy.data.objects.new(self.name, data), self.coll)
        return self.obj

    def add(self, who, meaning, polylines, start, end, width):
        """polylines: points in the object's own space. Shown from start up to, not including, end (None: always)."""
        self.object()
        self.notes.append((who, meaning, polylines, start, end, width))

    def close(self):
        if not self.obj:
            return
        data = self.obj.data
        slots = {}
        for meaning in dict.fromkeys(n[1] for n in self.notes):
            slots[meaning] = len(data.materials)
            data.materials.append(material(meaning))
        for who in dict.fromkeys(n[0] for n in self.notes):
            mine = [n for n in self.notes if n[0] == who]
            layer = data.layers.new(who or "Reviewer")
            # a key holds until the next one, so each key has every drawing that shows from there on
            for at in sorted({n[3] for n in mine} | {n[4] for n in mine if n[4] is not None}):
                self._key(data, layer, at, [n for n in mine if n[3] <= at and (n[4] is None or at < n[4])], slots)
            layer.use_lights, layer.lock = False, True  # the same colors in a dark scene

    def _key(self, data, layer, at, notes, slots):
        frame = layer.frames.new(at)
        strokes = [(pts, slots[meaning], width) for _, meaning, polylines, _, _, width in notes for pts in polylines]
        if not strokes:
            return
        if _is_new(data):
            drawing = frame.drawing
            drawing.add_strokes([len(pts) for pts, _, _ in strokes])
            for stroke, (pts, slot, width) in zip(drawing.strokes, strokes):
                stroke.material_index = slot
                for point, co in zip(stroke.points, pts):
                    point.position, point.radius, point.opacity = co, width / 2, 1.0
            return
        data.stroke_thickness_space = "SCREENSPACE"
        for pts, slot, _ in strokes:
            s = frame.strokes.new()
            s.display_mode, s.line_width, s.material_index = "3DSPACE", 4, slot
            s.points.add(len(pts))
            for point, co in zip(s.points, pts):
                point.co, point.pressure, point.strength = co, 1.0, 1.0


def clear(scene):
    """Takes out what the add-on put in the scene, and nothing else."""
    for obj in [o for o in scene.objects if o.get(TAG) and not o.library]:
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data and data.get(TAG) and not data.users:
            _pencils().remove(data)
    for c in [c for c in scene.collection.children if c.get(TAG)]:
        if not c.objects and not c.children:  # something of the artist's in it: it stays
            bpy.data.collections.remove(c)
    for m in [m for m in bpy.data.materials if m.get(TAG) and not m.users]:
        bpy.data.materials.remove(m)
