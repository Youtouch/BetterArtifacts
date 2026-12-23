extends SceneTree
## Checks notes.gd inside a real Godot, headless, against the list every engine has to make of the same files
## (test/files/engine-notes/expected.json, which the Unity and Unreal tests read too):
##   godot --headless --path engines/godot -s res://tests/notes_test.gd [-- write]
## Prints "notes ok" and exits 0, or lists what failed and exits 1. Not part of the add-on.

const Notes := preload("res://addons/betterartifacts/notes.gd")
const FIELDS := [
	"ref",
	"option",
	"label",
	"who",
	"text",
	"title",
	"meaning",
	"on",
	"place",
	"at",
	"time",
	"replies",
	"resolved",
	"tags",
	"priority"
]

var _fails: Array[String] = []


func _init() -> void:
	var folder := ProjectSettings.globalize_path("res://").path_join("../../test/files/engine-notes")
	var got := {}
	for set_name: String in ["two", "odd"]:
		var files := ["hud-sam.feedback.json", "hud-lee.feedback.json"] if set_name == "two" else ["odd.json"]
		var r := Notes.read_files(files.map(func(f: String) -> String: return folder.path_join(f)))
		if r.has("why"):
			_fails.append(r.why)
			continue
		var notes: Array = Notes.notes_of(r.docs)
		got[set_name] = {
			"notes": notes.map(_only),
			"picks": Notes.picks_of(r.docs),
			"replies": Notes.reply_docs(r.docs, notes.map(func(n: Dictionary) -> Array: return [n, _answer(n)]))
		}
	got["page"] = Notes.image_review(
		"Bar <test> & 体力",
		"",
		[{"name": "Today", "file": "a.png"}, {"name": "B", "file": "b.JPG"}],
		Vector2i(1280, 720),
		2
	)
	got["answers"] = {}
	for text: String in ["", " ok ", "How big?", "Won't do: it hides the map", "won’t do", "Wont do that"]:
		got.answers[text] = [Notes.answer_of(false, text), Notes.answer_of(true, text)]
	got["ids"] = {}
	for text: String in ["Boss bar", "体力", "Épée no 5", "!!", "  A__b--c "]:
		got.ids[text] = Notes.review_id(text)
	got["whys"] = {}
	for text: String in ["", "nope", "[1]", '{"options": {}}', '{"review": "a", "panels": []}', '{"pages": []}']:
		got.whys[text] = Notes.feedback_of(text, "x.json").get("why", "")
	var path := folder.path_join("expected.json")
	if "write" in OS.get_cmdline_user_args():
		var f := FileAccess.open(path, FileAccess.WRITE)
		f.store_string(JSON.stringify(got, " ", false) + "\n")
		f.close()
	# both through JSON, so 1 and 1.0 are the same
	var want: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
	_same(JSON.parse_string(JSON.stringify(got)), want, "")
	_fits()
	if _fails.is_empty():
		print("notes ok")
	for f in _fails:
		printerr("FAIL " + f)
	quit(1 if not _fails.is_empty() else 0)


func _only(n: Dictionary) -> Dictionary:
	var out := {}
	for f: String in FIELDS:
		out[f] = [n.at.x, n.at.y] if f == "at" and n.at != null else n[f]
	return out


func _answer(n: Dictionary) -> Dictionary:
	return Notes.answer_of(n.meaning == "dislike", "Why?" if n.meaning == "idea" else "")


func _same(got: Variant, want: Variant, where: String) -> void:
	if got is Dictionary and want is Dictionary:
		for k: Variant in want.keys() + got.keys().filter(func(k: Variant) -> bool: return not want.has(k)):
			_same(got.get(k), want.get(k), "%s/%s" % [where, k])
	elif got is Array and want is Array and got.size() == want.size():
		for i in want.size():
			_same(got[i], want[i], "%s/%d" % [where, i])
	elif not (typeof(got) == typeof(want) and (got == want or (got is float and is_equal_approx(got, want)))):
		_fails.append("%s: got %s, want %s" % [where, var_to_str(got), var_to_str(want)])


## A note on a picture finds the smallest thing under it, also when the picture doesn't fill the stage.
func _fits() -> void:
	var parts := {"HUD": [0, 0, 100, 100], "HUD/Bar": [40, 40, 20, 20], "Off": [90, 0, 10, 10]}
	var page := {"stage": [200, 100], "options": {"a": {"scene": "hud.tscn", "size": [100, 100], "parts": parts}}}
	for t: Array in [
		[Vector2(0.5, 0.5), "hud.tscn#HUD/Bar"],
		[Vector2(0.3, 0.9), "hud.tscn#HUD"],
		[Vector2(0.1, 0.5), "hud.tscn"],
		[null, "hud.tscn"]
	]:
		_same(Notes.thing_at(page, "a", t[0]), t[1], "thing_at %s" % t[0])
	_same(Notes.thing_at(page, "b", Vector2.ZERO), "", "a version nobody kept")
