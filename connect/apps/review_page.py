"""Makes a BetterArtifacts review page from inside another app: one HTML file, no Node, no server, no libraries.

The page is template.html (the kit with two empty slots, built by `node tools/connect.mjs template`) with the review and its
pictures written into it. Python 3.7 or newer, so it runs in the Python that Blender, Krita, Maya and Nuke bring along.

    from review_page import image_review, write_page
    spec, files = image_review("hero-pose", "Hero pose", [("Today", "/tmp/v1.png"), ("Wider", "/tmp/v2.png")])
    write_page("template.html", "/tmp/hero-pose.html", spec, files)
"""
import base64
import hashlib
import json
import os
import re
import struct
import unicodedata

TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}
# The picture fills the whole stage, so a mark's place on the stage is its place on the picture (contain-fit).
FILL_CSS = (".rk-panels{padding:0;gap:0}.rk-p{border-radius:0}.rk-p-body{padding:0}"
            ".rk-spr{position:absolute;inset:-4px;height:auto;min-height:0}.rk-spr-strip,.rk-spr .rk-seq-info{display:none}.rk-spr canvas{image-rendering:auto}")
MOST_PICTURES = 300  # of one sequence, the same limit as tools/review.mjs
NO_ACCENT = {"ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ð": "d", "þ": "th", "đ": "d", "ħ": "h", "ı": "i", "ł": "l"}  # letters with no accent to take off
# "maker" in the specs below: a person made the page in their app, so it tells reviewers to send the file to that person, not to an agent.


def slug(text):
    """A review's id from its title. The page keeps only plain letters in an id: é becomes e, and other scripts add a few
    characters that tell their titles apart."""
    text = text or ""
    bare = "".join(NO_ACCENT.get(c, c) for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")
    plain = re.sub(r"[^a-z0-9_]+", "-", bare).strip("-")
    if any(ord(c) > 127 and c.isalnum() for c in bare):
        plain += ("-" if plain else "review-") + hashlib.md5(text.encode("utf-8")).hexdigest()[:6]
    return plain or "review"


def _script(value):
    # inside <script>, only "</" and "<!--" can end or change the element
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/").replace("<!--", "<\\u0021--")


def option_ids(n):
    """today, a, b, ... z, a2, b2, ..."""
    return ["today"] + [chr(97 + i % 26) + (str(i // 26 + 1) if i >= 26 else "") for i in range(n - 1)]


def image_review(review, title, pictures, question="", summaries=None, size=None, round=1, fill=False):
    """A review of pictures: the first is Today, the others are the proposals. pictures: [(label, path), ...].
    fill (with size): no frame around the picture, for apps that put the marks back where they were drawn."""
    if len(pictures) < 1:
        raise ValueError("no pictures")
    ids = option_ids(len(pictures))
    files, options = {}, []
    for oid, (label, path) in zip(ids, pictures):
        ext = os.path.splitext(path)[1].lstrip(".").lower() or "png"
        name = "%s.%s" % (oid, ext)
        files[name] = path
        # the picture fills the page's stage, so a note's place on the page is its place in the picture
        options.append({"id": oid, "label": label, "summary": (summaries or {}).get(label, ""), "media": {"type": "image", "src": name}})
    spec = {
        "format": "betterartifacts.review/1.3", "review": slug(review), "round": round, "title": title,
        "question": question or ("Which one, and why?" if len(options) > 1 else "What should change?"), "maker": {},
        "view": "grid" if len(options) > 1 else "single",
        "panels": [{"image": next(iter(files)), "part": "picture"}],  # for readers of the format; the page shows each option's media
        "options": options,
    }
    if size:
        spec["stage"] = {"width": int(size[0]), "height": int(size[1])}
    if fill:
        spec["css"] = FILL_CSS
    return spec, files


def sequence_review(review, title, shots, size, question="", round=1):
    """A review of image sequences on one clock: numbered pictures step and stop on the exact frame in every browser,
    also in a page opened from disk. shots: [{label, pictures: [path, ...], fps, summary, moments: [(seconds, label)]}, ...]."""
    if not shots:
        raise ValueError("no shots")
    files, frames, options, loop = {}, {}, [], 0
    for i, (oid, shot) in enumerate(zip(option_ids(len(shots)), shots)):
        pictures = shot["pictures"]
        if not pictures:
            raise ValueError("%s has no pictures" % shot["label"])
        if len(pictures) > MOST_PICTURES:
            raise ValueError("%s has %d pictures; %d is the most a page takes" % (shot["label"], len(pictures), MOST_PICTURES))
        names = ["%s/%04d%s" % (oid, n, os.path.splitext(path)[1].lower()) for n, path in enumerate(pictures)]
        files.update(zip(names, pictures))
        frames[oid] = names
        fps = round_up(shot["fps"], 3) if shot["fps"] % 1 else int(shot["fps"])
        loop = max(loop, len(pictures) / float(fps))
        option = {"id": oid, "label": shot["label"], "summary": shot.get("summary", ""), "tokens": {"shot-sheet": oid, "shot-fps": fps}}
        if shot.get("moments"):
            # up, never down: a moment rounded down lands on the frame before
            option["moments"] = [{"t": round_up(t, 4), "label": label} for t, label in shot["moments"]]
        options.append(option)
    spec = {
        "format": "betterartifacts.review/1.3", "review": slug(review), "round": round, "title": title,
        "question": question or ("Which one, and why?" if len(options) > 1 else "What should change?"), "maker": {},
        "view": "grid" if len(options) > 1 else "single", "loop": round_up(loop, 4),
        "stage": {"width": int(size[0]), "height": int(size[1])}, "css": FILL_CSS,
        "tokens": {"shot": "sprite @Shot"}, "data": {"frames": frames},
        "panels": [{"sprite": "shot", "part": "picture"}], "options": options,
    }
    return spec, files


def model_review(review, title, models, question="", summaries=None, size=(1280, 960), round=1):
    """A review of 3D models, turned together. models: [(label, path of a .glb), ...]."""
    if not models:
        raise ValueError("no models")
    data, options = {}, []
    for oid, (label, path) in zip(option_ids(len(models)), models):
        with open(path, "rb") as f:
            data[oid] = "data:model/gltf-binary;base64," + base64.b64encode(slim_glb(f.read())).decode("ascii")
        options.append({"id": oid, "label": label, "summary": (summaries or {}).get(label, ""), "tokens": {"model-mesh": oid}})
    spec = {
        "format": "betterartifacts.review/1.3", "review": slug(review), "round": round, "title": title,
        "question": question or ("Which one, and why?" if len(options) > 1 else "What should change?"), "maker": {},
        "view": "grid" if len(options) > 1 else "single", "loop": "auto",
        "stage": {"width": int(size[0]), "height": int(size[1])}, "css": FILL_CSS,
        "tokens": {"model": "model @Model"}, "data": {"models": data},
        "panels": [{"model": "model", "part": "model"}], "options": options,
    }
    options[0]["tokens"].update({"model-flat": False, "model-spin": 15})
    return spec, {}


def round_up(x, digits):
    k = 10 ** digits
    up = -(-round(x * k, 6) // 1)
    return up / k


def slim_glb(data):
    """The parts of a .glb the page draws: shapes, colors and the base color pictures. Normal and roughness maps, tangents and
    the like only make the page heavier (tools/gltf-pack.mjs leaves them out too)."""
    if data[:4] != b"glTF" or struct.unpack_from("<I", data, 4)[0] != 2:
        raise ValueError("not a .glb file")
    size = struct.unpack_from("<I", data, 12)[0]
    doc, body = json.loads(data[20:20 + size].decode("utf-8")), data[28 + size:]
    if any("draco" in x.lower() or "meshopt" in x.lower() for x in doc.get("extensionsRequired", [])):
        raise ValueError("export the model without compression")
    keep = ("POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0", "JOINTS_0", "WEIGHTS_0")
    views, new_views, out, accessors, new_accessors = doc.get("bufferViews", []), {}, bytearray(), doc.get("accessors", []), {}
    kept_views, kept_accessors = [], []

    def view(i):
        if i not in new_views:
            v = dict(views[i])
            while len(out) % 4:
                out.append(0)
            start = v.get("byteOffset", 0)
            v.update(buffer=0, byteOffset=len(out))
            out.extend(body[start:start + v["byteLength"]])
            new_views[i] = len(kept_views)
            kept_views.append(v)
        return new_views[i]

    def accessor(i):
        if i not in new_accessors:
            a = dict(accessors[i])
            if "sparse" in a:
                raise ValueError("export the model without sparse accessors")
            if "bufferView" in a:
                a["bufferView"] = view(a["bufferView"])
            new_accessors[i] = len(kept_accessors)
            kept_accessors.append(a)
        return new_accessors[i]

    triangles = 0
    for mesh in doc.get("meshes", []):
        mesh["primitives"] = [p for p in mesh["primitives"] if p.get("mode", 4) == 4 and "POSITION" in p["attributes"]]
        for p in mesh["primitives"]:
            triangles += accessors[p.get("indices", p["attributes"]["POSITION"])]["count"] // 3
            p["attributes"] = {k: accessor(i) for k, i in p["attributes"].items() if k in keep}
            if "indices" in p:
                p["indices"] = accessor(p["indices"])
            if "targets" in p:
                p["targets"] = [{k: accessor(i) for k, i in t.items() if k in ("POSITION", "NORMAL")} for t in p["targets"]]
            p.pop("extensions", None)
    if not triangles:
        raise ValueError("there are no faces to show")
    for s in doc.get("skins", []):
        if "inverseBindMatrices" in s:
            s["inverseBindMatrices"] = accessor(s["inverseBindMatrices"])
    for a in doc.get("animations", []):
        for s in a["samplers"]:
            s["input"], s["output"] = accessor(s["input"]), accessor(s["output"])
    images, textures, used, pictures = [], [], {}, {}
    for m in doc.get("materials", []):
        pbr = m.get("pbrMetallicRoughness", {})
        slim = {"baseColorFactor": pbr.get("baseColorFactor", [1, 1, 1, 1])}
        tex = pbr.get("baseColorTexture")
        if tex:
            t = doc["textures"][tex["index"]]
            source = t.get("extensions", {}).get("EXT_texture_webp", {}).get("source", t.get("source"))
            if source is not None and "bufferView" in doc["images"][source]:
                if tex["index"] not in used:
                    if source not in pictures:
                        im = doc["images"][source]
                        pictures[source] = len(images)
                        images.append({"mimeType": im.get("mimeType", "image/png"), "bufferView": view(im["bufferView"])})
                    used[tex["index"]] = len(textures)
                    textures.append(dict({k: t[k] for k in ("sampler",) if k in t}, source=pictures[source]))
                slim["baseColorTexture"] = dict(tex, index=used[tex["index"]])
        m["pbrMetallicRoughness"] = slim
        for k in ("normalTexture", "occlusionTexture", "emissiveTexture", "emissiveFactor", "extensions", "extras"):
            m.pop(k, None)
    doc.update(bufferViews=kept_views, accessors=kept_accessors, images=images, textures=textures, buffers=[{"byteLength": len(out)}])
    for k in ("extensionsUsed", "extensionsRequired", "cameras", "extensions", "extras"):
        doc.pop(k, None)
    for k in ("images", "textures"):
        if not doc[k]:
            del doc[k]
    head = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    head += b" " * (-len(head) % 4)
    out.extend(b"\0" * (-len(out) % 4))
    return b"".join([struct.pack("<4sIIII", b"glTF", 2, 28 + len(head) + len(out), len(head), 0x4E4F534A), head,
                     struct.pack("<II", len(out), 0x004E4942), bytes(out)])


def data_url(path):
    ext = os.path.splitext(path)[1].lstrip(".").lower()
    if ext not in TYPES:
        raise ValueError("%s: use .png, .jpg or .webp" % path)
    with open(path, "rb") as f:
        return "data:%s;base64,%s" % (TYPES[ext], base64.b64encode(f.read()).decode("ascii"))


def page_html(template, spec, files):
    """template: the text of template.html. files: { name used in the spec: path on disk }."""
    if "/*RK-CONFIG*/" not in template or "/*RK-FILES*/" not in template:
        raise ValueError("not the review page template: build it with node tools/connect.mjs template")
    title = str(spec.get("title") or spec.get("review")).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    spec = dict(spec)
    css = spec.pop("css", "")
    html = template.replace("RK-TITLE", title, 1)
    if css:
        html = html.replace("</head>", "<style>\n%s\n</style>\n</head>" % css, 1)
    html = html.replace("/*RK-CONFIG*/", _script(spec), 1)
    return html.replace("/*RK-FILES*/", _script({name: data_url(path) for name, path in files.items()}), 1)


def write_page(template_path, out, spec, files):
    with open(template_path, encoding="utf-8") as f:
        html = page_html(f.read(), spec, files)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    return out
