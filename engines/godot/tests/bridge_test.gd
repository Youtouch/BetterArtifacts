extends SceneTree
## Checks the add-on's editor-free half (bridge.gd) inside a real Godot, headless:
##   godot --headless --path engines/godot -s res://tests/bridge_test.gd
## Prints "bridge ok" and exits 0, or lists what failed and exits 1. Not part of the add-on.

const Bridge := preload("res://addons/betterartifacts/bridge.gd")
const HUD := "addons/betterartifacts/demo/hud.tscn"

var _fails: Array[String] = []


func _init() -> void:
	_names()
	_values()
	_feedback()
	_export()
	if _fails.is_empty():
		print("bridge ok")
	else:
		for f in _fails:
			printerr("FAIL " + f)
	quit(1 if not _fails.is_empty() else 0)


func _eq(got: Variant, want: Variant, what: String) -> void:
	if typeof(got) != typeof(want) or got != want:
		_fails.append("%s: got %s, want %s" % [what, var_to_str(got), var_to_str(want)])


func _names() -> void:
	_eq(Bridge.kebab("Health/Label font_color"), "health-label-font-color", "kebab")
	_eq(
		Bridge.split_src("ui/my%20hud.tscn#Health/Label:text"),
		{"file": "ui/my hud.tscn", "target": "Health/Label", "key": "text"},
		"split_src"
	)
	_eq(Bridge.split_src("res://ui/hud.tscn#.:health").file, "ui/hud.tscn", "split_src drops res://")
	_eq(Bridge.split_src("ui/theme.json"), {}, "split_src of a JSON path")


func _values() -> void:
	_eq(Bridge.num(2.0), "2", "num whole")
	_eq(Bridge.num(0.30000001), "0.3", "num rounds")
	_eq(Bridge.text_of(Color(1, 0, 0, 1)), "#ff0000", "color text")
	_eq(Bridge.text_of(true), "true", "bool text")
	var c: Array = Bridge.convert_value("#00ff00", Color(1, 0, 0, 0.5), {})
	_eq(c[0], true, "color converts")
	_eq((c[1] as Color).a, 0.5, "the page's rgb keeps the alpha")
	_eq(Bridge.convert_value("3.6", 1, {})[1], 4, "an int rounds")
	_eq(
		Bridge.convert_value("Right", 0, {"hint": PROPERTY_HINT_ENUM, "hint_string": "Left,Center,Right"})[1],
		2,
		"enum by name"
	)
	_eq(Bridge.convert_value("abc", 1.0, {})[0], false, "a word is no float")
	_eq(Bridge.spec_for(0.3, {"hint": PROPERTY_HINT_RANGE, "hint_string": "0,1,0.05"}), "0..1/0.05 =0.3", "range spec")
	_eq(Bridge.spec_for(Color(1, 0, 0, 1), {}), "color =#ff0000", "color spec")


func _feedback() -> void:
	var lines := PackedStringArray(
		[
			"REVIEW godot-hud r1: Low health warning",
			'PICK b "Loud"',
			"APPLY b: %s#.:warn_below=0.5; #Health/Bar:color=#ff2020; loose=3" % HUD,
		]
	)
	var digest := "\n".join(lines)
	var p: Dictionary = Bridge.parse_apply_line(digest)
	_eq(p.review, "godot-hud", "digest review")
	_eq(p.option, "b", "digest option")
	_eq(
		p.values,
		{HUD + "#.:warn_below": "0.5", HUD + "#Health/Bar:color": "#ff2020"},
		"digest values, # continues the file"
	)
	_eq(p.loose, ["loose=3"], "digest loose")
	var fb := {
		"review": "godot-hud",
		"apply":
		{
			"option": "a",
			"set": [{"token": "warn", "value": 0.2, "src": HUD + "#.:warn_below"}, {"token": "x", "value": 1}]
		}
	}
	var f: Dictionary = Bridge.feedback_values(JSON.stringify(fb))
	_eq(f.option, "a", "feedback option")
	_eq(f.values, {HUD + "#.:warn_below": "0.2"}, "feedback values")
	_eq(f.loose, ["x=1"], "feedback loose")
	_eq(f.twice, [], "feedback: no field twice")
	var two := {
		"apply":
		{
			"option": "c",
			"set":
			[
				{"token": "old", "value": 0.1, "src": HUD + "#.:warn_below"},
				{"token": "warn", "value": 0.3, "src": HUD + "#.:warn_below"}
			]
		}
	}
	var t: Dictionary = Bridge.feedback_values(two)
	_eq(t.values, {HUD + "#.:warn_below": "0.3"}, "two values for one field: the later one")
	_eq(t.twice, [HUD.get_file() + "#.:warn_below (0.1 then 0.3)"], "two values for one field: named")
	_eq(Bridge.feedback_values({"digest": digest}).option, "b", "feedback falls back to the digest")


func _export() -> void:
	var scene: PackedScene = load("res://" + HUD)
	if scene == null:
		_fails.append("the demo scene does not load")
		return
	var root := scene.instantiate()
	var tokens: Dictionary = Bridge.export_tokens(root, HUD, ".")
	_eq(tokens.get("health"), "0..500/1 =24 ~%s#.:health" % HUD, "a script variable becomes a token")
	_eq(String(tokens.get("warn-below", "")).ends_with("~%s#.:warn_below" % HUD), true, "warn_below is bound back")
	var bar: Dictionary = Bridge.export_tokens(root.get_node("Health/Bar"), HUD, "Health/Bar")
	_eq(String(bar.get("bar-color", "")), "color =#e23e3e @Bar ~%s#Health/Bar:color" % HUD, "a node's changed property")
	root.free()
