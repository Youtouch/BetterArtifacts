@tool
extends RefCounted
## BetterArtifacts review kit, Godot side: feedback files as a list of notes, the reply files that answer them, and the
## review page made from pictures. Needs no editor. The formats: spec/feedback.md and spec/reply.md; the list follows
## connect/apps/review_notes.py and the page follows connect/apps/review_page.py.

const RGB := {
	"dislike": Color("#ff3b30"),
	"change": Color("#ffb020"),
	"like": Color("#34c759"),
	"idea": Color("#2d9cff"),
	"note": Color("#8e8e93")
}
const WORDS := {"dislike": "Problem", "change": "Change", "like": "Keep", "idea": "Idea", "note": "Note"}
## Parts that stand for the whole picture: no name worth showing.
const WHOLE := ["picture", "model", "page"]
## The picture fills the whole stage, so a note's place on the page is its place in the picture.
const FILL_CSS := ".rk-panels{padding:0;gap:0}.rk-p{border-radius:0}.rk-p-body{padding:0}"
const TYPES := {
	"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"
}

# ---------- small things ----------


static func one_line(v: Variant) -> String:
	if v == null:
		return ""
	var out := PackedStringArray()
	for part in _plain(v).replace("\t", " ").replace("\r", " ").replace("\n", " ").split(" ", false):
		out.append(part)
	return " ".join(out)


static func is_number(v: Variant) -> bool:
	return (v is float or v is int) and is_finite(float(v))


static func _rows(v: Variant) -> Array:
	return (v as Array).filter(func(x: Variant) -> bool: return x is Dictionary) if v is Array else []


static func _dict(v: Variant) -> Dictionary:
	return v if v is Dictionary else {}


## A point given as [x, y] fractions of the picture, or null.
static func _point(v: Variant) -> Variant:
	if v is Array and v.size() == 2 and is_number(v[0]) and is_number(v[1]):
		return Vector2(v[0], v[1])
	return null


## A whole number without the ".0" that JSON gives it in Godot.
static func _plain(v: Variant) -> String:
	if v is float and v == floorf(v) and absf(v) < 1e15:
		return str(int(v))
	return str(v)


## Letters, digits, _ and - of any language; anything else becomes one dash.
static func slug(text: String, lower := true) -> String:
	var out := ""
	for c: String in text.to_lower() if lower else text:
		var u := c.unicode_at(0)
		var word := (
			(u >= 48 and u <= 57)
			or (u >= 65 and u <= 90)
			or (u >= 97 and u <= 122)
			or u == 95
			or u == 45
			or (u > 191 and not (u >= 0x2000 and u <= 0x2BFF) and not (u >= 0x3000 and u <= 0x303F))
		)
		if (u >= 0xFE00 and u <= 0xFE0F) or (u >= 0x1F000 and u <= 0x1FFFF):
			word = false  # emoji
		if word:
			out += c
		elif not out.ends_with("-"):
			out += "-"
	return out.lstrip("-").rstrip("-")


## A review's id from its title. The page keeps only plain letters in an id, so other scripts add a few characters that
## tell their titles apart (the same ones as connect/apps/review_page.py).
static func review_id(title: String) -> String:
	var plain := ""
	var other := false
	for c: String in slug(title):
		if c.unicode_at(0) < 128:
			plain += c
		else:
			other = true
			if not plain.ends_with("-"):
				plain += "-"
	plain = plain.lstrip("-").rstrip("-")
	if other:
		plain += ("-" if plain != "" else "review-") + title.md5_text().left(6)
	return plain if plain != "" else "review"


# ---------- reading ----------


## One file's text -> {doc} or {why}, a sentence for the person who opened it.
static func feedback_of(text: String, file_name: String) -> Dictionary:
	var json := JSON.new()  # not parse_string: that one prints an error for a file that isn't JSON
	var doc: Variant = json.data if json.parse(text.trim_prefix("\ufeff")) == OK else null
	if doc is Dictionary and not doc.has("options") and doc.get("data") is Dictionary:
		doc = doc.data
	if doc is Dictionary and doc.get("pages") is Array and not doc.has("options"):
		return {
			"why":
			(
				"%s holds a whole session of several pages. On each page, use Save file and open those files."
				% file_name
			)
		}
	if doc is Dictionary and doc.has("panels"):
		return {"why": "%s is the review itself, not the feedback a reviewer sent back." % file_name}
	if not (doc is Dictionary) or not (doc.get("options") is Dictionary) or one_line(doc.get("review")) == "":
		return {"why": "%s is not a feedback file from a review page." % file_name}
	return {"doc": doc}


static func round_of(doc: Dictionary) -> int:
	return int(doc.get("round")) if is_number(doc.get("round")) else 1


## [{doc}, ...] of one round, the newest file of each person -> {docs} or {why}.
static func read_files(paths: Array) -> Dictionary:
	var docs := []
	for path: String in paths:
		if not FileAccess.file_exists(path):
			return {"why": "%s isn't there any more." % path.get_file()}
		var r := feedback_of(FileAccess.get_file_as_string(path), path.get_file())
		if r.has("why"):
			return r
		docs.append(r.doc)
	return newest(docs)


static func newest(docs: Array) -> Dictionary:
	var by_who := {}
	for i in docs.size():
		var d: Dictionary = docs[i]
		if one_line(d.review) != one_line(docs[0].review) or round_of(d) != round_of(docs[0]):
			return {"why": "These files are about different reviews or rounds. Open the ones of one round together."}
		var who := one_line(d.get("reviewer")).to_lower()
		if who == "":
			who = "#%d" % i
		if not by_who.has(who) or _when(d) >= _when(by_who[who]):
			by_who[who] = d
	return {"docs": by_who.values()}


static func _when(d: Dictionary) -> String:
	return str(d.get("sentAt", d.get("updatedAt", "")))


## What people said under each other's notes, from everyone's "team", by "author|option/mark id" and "author|b#2".
static func _talk(docs: Array) -> Dictionary:
	var said := {}
	for d: Dictionary in docs:
		var me := one_line(d.get("reviewer"))
		for t: Dictionary in _rows(d.get("team")):
			var on := str(t.get("on", ""))
			var who := me
			var ref := on
			var colon := on.find(":")
			if colon >= 0 and on.substr(colon + 1).contains("#"):
				who = on.left(colon)
				ref = on.substr(colon + 1)
			var entry := t.duplicate()
			entry["by"] = one_line(t.get("by")) if one_line(t.get("by")) != "" else me
			var keys := [who.to_lower() + "|" + ref]
			if t.get("id"):
				keys.append("%s|id:%s/%s" % [who.to_lower(), ref.get_slice("#", 0), t.id])
			for key: String in keys:
				if not said.has(key):
					said[key] = []
				said[key].append(entry)
	return said


## Every note of these documents, in the order of the files:
## {doc, ref, option, label, who, text, title, meaning, kind, on, place, at, time, replies: [[who, words]], resolved,
##  tags, priority}. ref is what a reply answers (b#2, b#note, b#timing, overall). place is the thing in the project the
## note is about, when the page knew; at is the spot on the picture as fractions, or null.
static func notes_of(docs: Array) -> Array:
	var out := []
	var said := _talk(docs)
	for di in docs.size():
		var d: Dictionary = docs[di]
		var me := one_line(d.get("reviewer"))
		var many: bool = d.get("reviewers") is Array
		for oid: String in d.options:
			if not (d.options[oid] is Dictionary):
				continue
			var f: Dictionary = d.options[oid]
			var label := one_line(f.get("label"))
			if label == "":
				label = oid
			var marks := _rows(f.get("marks"))
			for i in marks.size():
				out.append(_mark(marks[i], i, f, _note(di, oid, label, me), said))
			var tried := _rows(f.get("retimes"))
			if tried.is_empty() and f.get("retime") is Dictionary:
				tried = [f.retime]
			for r: Dictionary in tried:
				for e: Dictionary in _rows(r.get("edits")):
					var n := _note(di, oid, label, one_line(r.get("by")) if r.get("by") else me)
					n.merge({"ref": oid + "#timing", "text": "Timing: " + _edit_words(e), "kind": "timing"}, true)
					n.meaning = "change"
					out.append(n)
			_said(out, _note(di, oid, label, me), oid + "#note", f.get("note"), many)
		_said(out, _note(di, "", "", me), "overall", d.get("overall"), many)
		for ref: String in _dict(d.get("lastRound")):
			var v := _dict(d.lastRound[ref])
			if v.get("ok") == false:
				var n := _note(di, "", "", me)
				var words := one_line(v.get("text"))
				n.ref = "last:" + ref
				n.meaning = "change"
				n.text = "Not settled yet from last round, %s: %s" % [ref, words if words != "" else "still open"]
				out.append(n)
	for n: Dictionary in out:
		var on: Array = n.on
		var about := " on " + ", ".join(PackedStringArray(on)) if not on.is_empty() else ""
		n.title = n.text if n.text != "" else str(WORDS[n.meaning]) + about
	return out


static func _note(di: int, option: String, label: String, who: String) -> Dictionary:
	return {
		"doc": di,
		"ref": "",
		"id": "",
		"option": option,
		"label": label,
		"who": who,
		"text": "",
		"title": "",
		"meaning": "note",
		"kind": "note",
		"on": [],
		"place": "",
		"at": null,
		"time": "",
		"replies": [],
		"resolved": false,
		"tags": [],
		"priority": ""
	}


static func _mark(m: Dictionary, i: int, f: Dictionary, n: Dictionary, said: Dictionary) -> Dictionary:
	var me: String = n.who
	n.ref = "%s#%s" % [n.option, _plain(m.get("n", i + 1))]
	n.id = str(m.get("id", ""))
	if one_line(m.get("by")) != "":
		n.who = one_line(m.by)
	n.text = one_line(m.get("label"))
	if n.text == "" and m.get("voice") is Dictionary:
		n.text = "Spoken note: listen to it on the page"
	n.meaning = str(m.get("meaning")) if WORDS.has(str(m.get("meaning"))) else "note"
	n.kind = str(m.get("kind", "mark"))
	var parts: Array = m.get("on") if m.get("on") is Array else []
	var to := _dict(m.get("to"))
	if n.kind == "arrow" and to.get("part"):
		parts = [to.part] + parts  # an arrow is about what it points to
	var where := _dict(f.get("where"))
	for p: Variant in parts:
		if n.place == "" and where.get(p) is String:
			n.place = where[p]
		if not (p in WHOLE) and not (one_line(p) in n.on):
			n.on.append(one_line(p))
	n.at = _point(to.get("at")) if n.kind == "arrow" and _point(to.get("at")) != null else _point(m.get("at"))
	if m.get("span") is Array and m.span.size() == 2 and is_number(m.span[0]) and is_number(m.span[1]):
		n.time = "%.2f to %.2f s" % [m.span[0], m.span[1]]
	elif is_number(m.get("t")):
		n.time = "%.2f s" % m.t
	for r: Dictionary in _rows(m.get("thread")):
		n.replies.append([one_line(r.get("by")), one_line(r.get("text"))])
	var talk: Array = said.get("%s|id:%s/%s" % [me.to_lower(), n.option, n.id], [])
	if talk.is_empty() or n.id == "":
		talk = said.get("%s|%s" % [me.to_lower(), n.ref], [])
	var settled := {}
	for t: Dictionary in talk:
		for r: Dictionary in _rows(t.get("replies")):
			n.replies.append([t.by, one_line(r.get("text"))])
		var s := _dict(t.get("resolved"))
		if not s.is_empty() and str(s.get("at", "")) >= str(settled.get("at", "")):
			settled = s
	n.replies = n.replies.filter(func(r: Array) -> bool: return r[1] != "")
	n.resolved = (m.get("resolved") is Dictionary or m.get("resolved") == true) or settled.get("done") == true
	if m.get("tags") is Array:
		n.tags = (m.tags as Array).map(func(t: Variant) -> String: return one_line(t))
	n.priority = str(m.get("priority")) if m.get("priority") in ["high", "medium", "low"] else ""
	return n


static func _edit_words(e: Dictionary) -> String:
	var s := func(v: Variant) -> String: return "%.2f" % v if is_number(v) else "?"
	if e.get("do") == "hold":
		return "hold %s s at %s s" % [s.call(e.get("seconds")), s.call(e.get("at"))]
	if e.get("do") == "cut":
		return "cut %s-%s s" % [s.call(e.get("from")), s.call(e.get("to"))]
	return "%s-%s s at %s×" % [s.call(e.get("from")), s.call(e.get("to")), _plain(e.get("rate", "?"))]


static func _said(out: Array, base: Dictionary, ref: String, text: Variant, many: bool) -> void:
	if one_line(text) == "":
		return
	base.ref = ref
	if not many:
		base.text = one_line(text)
		out.append(base)
		return
	for line: String in str(text).split("\n"):  # a merged file writes "Name: words"
		if one_line(line) == "":
			continue
		var n := base.duplicate(true)
		var colon := line.find(": ")
		if colon >= 1 and colon <= 40:
			n.who = line.left(colon)
			line = line.substr(colon + 2)
		n.text = one_line(line)
		out.append(n)


## "Sam picked Corners" for each file that has a pick, with what applying it would need:
## [{doc, who, option, label, values}]. values is false when the pick has nothing to write.
static func picks_of(docs: Array) -> Array:
	var out := []
	for i in docs.size():
		var d: Dictionary = docs[i]
		if d.get("pick") == null or str(d.pick) == "":
			continue
		var label := one_line(_dict(d.options.get(str(d.pick))).get("label"))
		out.append(
			{
				"doc": i,
				"who": one_line(d.get("reviewer")),
				"option": str(d.pick),
				"label": label if label != "" else str(d.pick),
				"values": not _rows(_dict(d.get("apply")).get("set")).is_empty()
			}
		)
	return out


## What a note drawn on a picture is about, from what was kept when the picture was taken: "ui/hud.tscn#Health/Bar" for
## the smallest thing under the spot, the scene itself when there is none, "" for a picture of nothing we know.
## page: {stage: [w, h], options: {id: {scene, size: [w, h], parts: {node path: [x, y, w, h]}}}}
static func thing_at(page: Dictionary, option: String, at: Variant) -> String:
	var shot := _dict(_dict(page.get("options")).get(option))
	var scene := str(shot.get("scene", ""))
	if scene == "" or not (at is Vector2) or not (shot.get("size") is Array) or not (page.get("stage") is Array):
		return scene
	var stage := Vector2(page.stage[0], page.stage[1])
	var size := Vector2(shot.size[0], shot.size[1])
	var k := minf(stage.x / size.x, stage.y / size.y)  # a picture of another shape sits in the middle of the stage
	var p: Vector2 = (at * stage - (stage - size * k) / 2.0) / k
	var best := ""
	var least := INF
	var parts := _dict(shot.get("parts"))
	for path: String in parts:
		var r: Array = parts[path]
		if p.x >= r[0] and p.y >= r[1] and p.x <= r[0] + r[2] and p.y <= r[1] + r[3] and r[2] * r[3] <= least:
			least = r[2] * r[3]  # of two the same size, the later one is on top
			best = path
	return scene + "#" + best if best != "" and best != "." else scene


# ---------- answering ----------


## Names a note the same way after the editor was closed, for the answers kept in between.
static func key_of(docs: Array, n: Dictionary) -> String:
	var d: Dictionary = docs[n.doc]
	var mark: String = "%s/%s" % [n.option, n.id] if n.id != "" else n.ref
	return "%s r%d %s %s" % [d.review, round_of(d), one_line(d.get("reviewer")), mark]


## What a tick and a line of text say as an answer; {} for neither.
static func answer_of(done: bool, text: String) -> Dictionary:
	text = text.strip_edges()
	if done:
		return {"status": "done", "text": text if text != "" else "Done."}
	if text == "":
		return {}
	var low := text.to_lower().replace("’", "'")
	for start: String in ["won't do", "wont do"]:
		if low.begins_with(start):
			var rest := text.substr(start.length()).lstrip(":., ")
			return {"status": "wontdo", "text": rest if rest != "" else "Won't do."}
	return {"status": "question" if text.ends_with("?") else "answered", "text": text}


## The reply files, one for each feedback document that got an answer: [{name, doc}].
## answers: [[note, answer], ...]
static func reply_docs(docs: Array, answers: Array) -> Array:
	var out := []
	for i in docs.size():
		var replies := {}
		for pair: Array in answers:
			if pair[0].doc == i and not pair[1].is_empty() and not str(pair[0].ref).begins_with("last:"):
				replies[pair[0].ref] = pair[1]
		if replies.is_empty():
			continue
		var d: Dictionary = docs[i]
		var who := slug(one_line(d.get("reviewer")))
		var review := slug(str(d.review), false)
		out.append(
			{
				"name":
				(
					"%s-r%d%s.reply.json"
					% [
						review if review != "" else "review",
						round_of(d),
						"-" + who if who != "" and docs.size() > 1 else ""
					]
				),
				"doc":
				{
					"format": "betterartifacts.reply/1.0",
					"review": d.review,
					"round": round_of(d),
					"replies": replies
				}
			}
		)
	return out


# ---------- the page ----------


## today, a, b, ... z, a2, b2, ...
static func option_ids(n: int) -> Array:
	var out := ["today"]
	for i in n - 1:
		out.append(char(97 + i % 26) + (str(i / 26 + 1) if i >= 26 else ""))
	return out


## versions: [{name, file, summary}], the first one is Today.
static func image_review(
	title: String, question: String, versions: Array, size: Vector2i, round_number := 1
) -> Dictionary:
	var ids := option_ids(versions.size())
	var several := versions.size() > 1
	var options := []
	var files := {}
	for i in versions.size():
		var v: Dictionary = versions[i]
		var file := "%s.%s" % [ids[i], str(v.file).get_extension().to_lower()]
		files[file] = v.file
		options.append(
			{
				"id": ids[i],
				"label": v.name,
				"summary": v.get("summary", ""),
				"media": {"type": "image", "src": file}
			}
		)
	var spec := {
		"format": "betterartifacts.review/1.0",
		"review": review_id(title),
		"round": round_number,
		"title": title,
		"question": question if question != "" else ("Which one, and why?" if several else "What should change?"),
		"view": "grid" if several else "single",
		"panels": [{"image": files.keys()[0], "part": "picture"}],
		"options": options,
		"stage": {"width": size.x, "height": size.y}
	}
	return {"spec": spec, "files": files}


static func _script(value: Variant) -> String:
	# inside <script>, only "</" and "<!--" can end or change the element
	return JSON.stringify(value, "", false).replace("</", "<\\/").replace("<!--", "<\\u0021--")


## The empty review page (template.html) with the review and its pictures written in -> {html} or {why}.
static func page_html(template: String, spec: Dictionary, files: Dictionary) -> Dictionary:
	var a := template.find("/*RK-CONFIG*/")
	var b := template.find("/*RK-FILES*/")
	if a < 0 or b < a:
		return {"why": "template.html is not the empty review page. Install the add-on again."}
	var urls := {}
	for file_name: String in files:
		var path: String = files[file_name]
		var type: String = TYPES.get(path.get_extension().to_lower(), "")
		if type == "":
			return {"why": "%s: use a .png, .jpg or .webp picture." % path.get_file()}
		var bytes := FileAccess.get_file_as_bytes(path)
		if bytes.is_empty():
			return {"why": "The picture %s is gone. Take it off the list and take it again." % path.get_file()}
		urls[file_name] = "data:%s;base64,%s" % [type, Marshalls.raw_to_base64(bytes)]
	var head := template.left(a)
	var at := head.find("RK-TITLE")
	if at >= 0:
		var title := str(spec.title).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
		head = head.left(at) + title + head.substr(at + 8)
	at = head.find("</head>")
	if at >= 0:
		head = head.left(at) + "<style>\n" + FILL_CSS + "\n</style>\n" + head.substr(at)
	return {
		"html":
		"".join(
			PackedStringArray(
				[head, _script(spec), template.substr(a + 13, b - a - 13), _script(urls), template.substr(b + 12)]
			)
		)
	}
