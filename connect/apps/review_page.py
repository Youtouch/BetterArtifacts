"""Makes a BetterArtifacts review page from inside another app: one HTML file, no Node, no server, no libraries.

The page is template.html (the kit with two empty slots, built by `node tools/connect.mjs template`) with the review and its
pictures written into it. Python 3.7 or newer, so it runs in the Python that Blender, Krita, Maya and Nuke bring along.

    from review_page import image_review, write_page
    spec, files = image_review("hero-pose", "Hero pose", [("Today", "/tmp/v1.png"), ("Wider", "/tmp/v2.png")])
    write_page("template.html", "/tmp/hero-pose.html", spec, files)
"""
import base64
import json
import os
import re

TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}


def slug(text):
    return re.sub(r"[^\w-]+", "-", text or "").strip("-").lower() or "review"


def _script(value):
    # inside <script>, only "</" and "<!--" can end or change the element
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/").replace("<!--", "<\\u0021--")


def image_review(review, title, pictures, question="", summaries=None, size=None, round=1):
    """A review of pictures: the first is Today, the others are the proposals. pictures: [(label, path), ...]."""
    if len(pictures) < 1:
        raise ValueError("no pictures")
    ids = ["today"] + [chr(ord("a") + i) for i in range(len(pictures) - 1)]
    files, options = {}, []
    for oid, (label, path) in zip(ids, pictures):
        ext = os.path.splitext(path)[1].lstrip(".").lower() or "png"
        name = "%s.%s" % (oid, ext)
        files[name] = path
        # the picture fills the page's stage, so a note's place on the page is its place in the picture
        options.append({"id": oid, "label": label, "summary": (summaries or {}).get(label, ""), "media": {"type": "image", "src": name}})
    spec = {
        "format": "betterartifacts.review/1.0", "review": slug(review), "round": round, "title": title,
        "question": question or ("Which one, and why?" if len(options) > 1 else "What should change?"),
        "view": "grid" if len(options) > 1 else "single",
        "panels": [{"image": next(iter(files)), "part": "picture"}],  # for readers of the format; the page shows each option's media
        "options": options,
    }
    if size:
        spec["stage"] = {"width": int(size[0]), "height": int(size[1])}
    return spec, files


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
    html = template.replace("RK-TITLE", title, 1)
    html = html.replace("/*RK-CONFIG*/", _script(spec), 1)
    return html.replace("/*RK-FILES*/", _script({name: data_url(path) for name, path in files.items()}), 1)


def write_page(template_path, out, spec, files):
    with open(template_path, encoding="utf-8") as f:
        html = page_html(f.read(), spec, files)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    return out
