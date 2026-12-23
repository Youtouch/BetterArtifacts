@tool
extends EditorPlugin
## Does in a running editor what a person does in the Review dock, checks each step and writes what failed to
## ReviewKit/panel.json. Started by tests/panel_check.mjs in a copy of the project; not part of the add-on.
## With BA_SHOTS=<folder> it also saves pictures of the editor.

const Notes := preload("res://addons/betterartifacts/notes.gd")
const HUD := "res://addons/betterartifacts/demo/hud.tscn"

var _fails: Array[String] = []
var _panel: Control
var _shots := OS.get_environment("BA_SHOTS")


func _enter_tree() -> void:
	_run.call_deferred()


func _eq(got: Variant, want: Variant, what: String) -> void:
	if typeof(got) != typeof(want) or got != want:
		_fails.append("%s: got %s, want %s" % [what, var_to_str(got), var_to_str(want)])


func _wait(frames := 5) -> void:
	for _i in frames:
		await get_tree().process_frame


func _shot(shot_name: String) -> void:
	if _shots == "":
		return
	await _wait(30)
	EditorInterface.get_base_control().queue_redraw()  # an idle editor draws nothing
	await RenderingServer.frame_post_draw
	get_window().get_texture().get_image().save_png(_shots.path_join(shot_name + ".png"))


func _selected() -> Array:
	return EditorInterface.get_selection().get_selected_nodes().map(func(n: Node) -> String: return str(n.name))


func _run() -> void:
	await _wait(60)
	_panel = EditorInterface.get_base_control().find_child("Review", true, false)
	if _panel == null:
		_fails.append("no Review dock")
	else:
		await _notes()
		await _send()
	var f := FileAccess.open("res://ReviewKit/panel.json", FileAccess.WRITE)
	f.store_string(JSON.stringify({"fails": _fails, "headless": DisplayServer.get_name() == "headless"}))
	f.close()
	get_tree().quit(1 if not _fails.is_empty() else 0)


func _place(i: int) -> String:
	return _panel._notes[i].place


func _notes() -> void:
	var kit := ProjectSettings.globalize_path("res://ReviewKit")
	_panel.look_for_new()
	_eq(_panel._new_button.visible, true, "the feedback in ReviewKit is offered")
	_eq(_panel._new_button.text, "Open the new feedback (2 files)", "and counted")
	_panel.plugin._show_panel()
	await _wait()
	_eq(_panel.is_visible_in_tree(), true, "Review Notes brings the dock to the front")
	await _shot("0-empty")
	_panel.open_files(_panel._fresh)
	_eq(_panel._status.text, "", "opening says nothing")
	_eq(_panel._new_button.visible, false, "nothing new once it's open")
	_panel.open_files([kit.path_join("from-people/hud-sam.feedback.json")])
	_eq(_panel._docs.size(), 2, "two reviewers, also when one is opened again")
	_panel.open_files(_panel._state.files.duplicate())
	var titles: Array = _panel._notes.map(func(n: Dictionary) -> String: return n.ref)
	titles.sort()
	_eq(titles, ["a#1", "a#note", "b#1", "b#2", "b#3", "b#4", "overall"], "the notes")
	_eq(_panel._tree.get_root().get_child_count(), 3, "grouped by option")
	_eq(_place(2).get_slice("#", 1), "Health/Label", "an arrow is about what it points to")
	_eq(_panel._is_done(_panel._notes[5]), true, "a note a colleague resolved starts ticked")

	_panel._tree.get_root().get_child(0).get_child(0).select(0)
	await _wait()
	_eq(EditorInterface.get_edited_scene_root().scene_file_path, HUD, "clicking a note opens its scene")
	_eq(_selected(), ["Bar"], "and selects the node, with a property in the path")
	_eq(_panel._status.text, "", "with nothing to complain about")
	_eq(_panel._words.text.contains("Lee: Same here, on a phone"), true, "the reply is under the note")
	await _shot("1-note")
	_panel.show_note(3)
	var shown: Object = EditorInterface.get_inspector().get_edited_object()
	_eq(shown is StyleBoxFlat, true, "a sub-resource opens in the Inspector")
	_panel.show_note(4)
	_eq(_panel._status.text, "hud.tscn is open, but it has no Mana/Bar any more.", "a node that is gone")
	_eq(
		_panel.plugin.show_place("Assets/UI/Hud.prefab#Health"),
		"Assets/UI/Hud.prefab isn't in this project.",
		"another project's path"
	)
	_eq(
		_panel.plugin.show_place("res://addons/betterartifacts/demo/hud.gd"), "", "a script opens, res:// or not"
	)

	_panel._write()
	_eq(_panel._status.text, "Tick a note as done or write an answer first.", "nothing to write yet")
	_panel._tree.get_root().get_child(0).get_child(0).select(0)
	_panel._done.button_pressed = true
	_panel._answer.text = "Pulses at 40% now"
	_panel._on_answered()
	_panel._answered(2, false, "How big?")
	_panel._answered(3, false, "Won't do: it hides the map")
	_panel._write()
	var saved: Variant = JSON.parse_string(
		FileAccess.get_file_as_string(kit.path_join("replies/godot-hud-r1-sam.reply.json"))
	)
	_eq(saved is Dictionary, true, "the reply file for Sam")
	if saved is Dictionary:
		_eq(saved.replies.get("a#1"), {"status": "done", "text": "Pulses at 40% now"}, "done with an answer")
		_eq(saved.replies.get("b#1"), {"status": "question", "text": "How big?"}, "a question")
		_eq(saved.replies.get("b#2"), {"status": "wontdo", "text": "it hides the map"}, "won't do")
		_eq(saved.replies.size(), 3, "only what was answered: a colleague's tick is not an answer")
	_eq(FileAccess.file_exists(kit.path_join("replies/godot-hud-r1-lee.reply.json")), false, "nothing for Lee")

	_panel.apply_pick(_panel._picks[1])
	await _wait()
	var dialog := EditorInterface.get_base_control().find_child("ApplyThePick", true, false) as ConfirmationDialog
	var lines := []
	var list: Tree = dialog.find_children("*", "Tree", true, false)[0]
	for item: TreeItem in list.get_root().get_children():
		lines.append([item.get_text(0).get_slice("#", 1), item.get_text(1), item.get_text(2)])
	_eq(lines[0], [".:warn_below", "0.3", "0.5"], "the list says what would change")
	_eq(lines[2][0], "Mana:value", "and what can't be written")
	_eq(lines[2][1].begins_with("no node or sub-resource Mana in"), true, lines[2][1])
	_eq(FileAccess.get_file_as_string(HUD).contains("warn_below = 0.3"), true, "nothing is written before the yes")
	await _shot("2-apply")
	dialog.confirmed.emit()
	await _wait()
	_eq(FileAccess.get_file_as_string(HUD).contains("warn_below = 0.5"), true, "the pick is in the scene")
	var done: String = _panel._status.text
	_eq(done.begins_with("Loud and early is in the project: 2 values changed. 2 left"), true, done)
	_panel._hide_done.button_pressed = true
	await _wait()
	_eq(_panel._tree.get_root().get_child(0).get_child_count(), 1, "done notes can be hidden")
	await _shot("3-applied")

	# a merged file joins no file it doesn't have: the one opened last takes its place
	for t: Array in [["merged", 12], ["lee", 1], ["ana", 8], ["merged", 12]]:
		_panel.open_files([ProjectSettings.globalize_path("res://doors/door-%s.feedback.json" % t[0])])
		_eq(_panel._status.text, "", "door-%s opens" % t[0])
		_eq(_panel._notes.size(), t[1], "with its notes")
	_panel._hide_done.button_pressed = false
	_panel.show_note(0)
	_panel._at = 0
	_panel._fill_detail()
	_eq(_panel._words.text.contains("at 0.40 s, 1.25 s, also on Fast. From Ana."), true, _panel._words.text)


func _send() -> void:
	var kit := ProjectSettings.globalize_path("res://ReviewKit")
	_panel.current_tab = 1
	await _wait()
	await _panel.take_picture()
	if DisplayServer.get_name() == "headless":
		_eq(_panel._send_status.text.begins_with("This editor runs headless"), true, _panel._send_status.text)
		_panel.add_pictures([kit.path_join("one.png")])
	else:
		_eq(_panel._send_status.text, "", "the picture is taken")
		_eq(_panel._state.versions.size(), 1, "and in the list")
		var v: Dictionary = _panel._state.versions[0]
		_eq(v.scene, HUD.trim_prefix("res://"), "it knows its scene")
		_eq(v.parts.get("Health/Bar"), [30, 30, 230, 36], "and where the bar is in it")
		EditorInterface.get_edited_scene_root().get_node("Health").modulate = Color.YELLOW
		_panel._view.select(1)
		await _panel.take_picture()
		_eq(_panel._state.versions.size(), 2, "what the editor shows: " + _panel._send_status.text)
	_panel.add_pictures([kit.path_join("one.png")])
	_eq(_panel._state.versions[0].name, "Today", "the first is Today")
	_panel._title.text = "Bar <test> & 体力"
	_panel._question.text = "Which one? </script><!--"
	await _shot("4-send")
	_panel.make_page()
	var path := kit.path_join("pages/bar-test-601c60-r1.html")
	_eq(FileAccess.file_exists(path), true, "the page: " + _panel._send_status.text)
	await _shot("5-page")
	_panel._keep("round", 1)

	# the notes on that page lead back to the node they were drawn on
	if DisplayServer.get_name() != "headless":
		var back := {
			"review": "bar-test-601c60",
			"round": 1,
			"stage": [1280, 720],
			"options":
			{
				"today":
				{"label": "Today", "marks": [{"n": 1, "kind": "pin", "on": [], "at": [0.1, 0.06], "meaning": "change"}]}
			}
		}
		_panel._write_file(kit.path_join("in/a.feedback.json"), JSON.stringify(back))
		_panel.look_for_new()
		_panel.open_files(_panel._fresh)
		_eq(_panel._round.value, 2.0, "the next page is round 2")
		_eq(_place(0), HUD.trim_prefix("res://") + "#Health/Bar", "a note on a picture finds its node")

		EditorInterface.open_scene_from_path("res://boxes.tscn")
		await _wait()
		var shot: Dictionary = await _panel.plugin.take_picture(kit.path_join("versions"), "boxes", false)
		_eq(shot.ok, true, "a picture of a 3D scene: %s" % shot.get("error", ""))
		var parts: Dictionary = shot.version.parts
		_eq(parts.keys(), ["Middle", "Left Box"], "what the camera sees of it")
		var m: Array = parts["Middle"]
		var off := Vector2(m[0] + m[2] / 2.0 - 640, m[1] + m[3] / 2.0 - 360).length()
		_eq(off < 2, true, "the box is in the middle: %s" % [m])
		var img := Image.load_from_file(shot.version.file)
		_eq(img.get_pixel(640, 360) != img.get_pixel(1270, 10), true, "and it was drawn")
		_eq(_panel.plugin.show_place("boxes.tscn#Left%20Box"), "", "a name with a space")
		_eq(_selected(), ["Left Box"], "is found")
		await _shot("6-3d")

		EditorInterface.open_scene_from_path("res://level.tscn")
		await _wait()
		shot = await _panel.plugin.take_picture(kit.path_join("versions"), "level", false)
		parts = shot.version.parts
		_eq(parts.get("Sky"), [0, 0, 1180, 720], "a 2D scene is seen through its camera, which stops at its limit")
		_eq(parts.get("Words"), [600, 500, 300, 110], "and what's in it moves along")
		_eq(parts.has("Layer/Everything"), false, "an empty layer over the whole picture catches no notes")
		_eq(parts.has("Layer/Everything/Hud/Health/Bar"), true, "what is inside an instanced scene does")
		var page := {"stage": [1280, 720], "options": {"today": shot.version}}
		_eq(Notes.thing_at(page, "today", Vector2(0.8, 0.2)), "level.tscn#Sky", "a note beside the HUD is about the sky")
		_eq(_panel.plugin.show_place("level.tscn#Layer/Everything/Hud/Health/Bar"), "", "a node inside the instance")
		_eq(_selected(), ["Hud"], "selects the instance")
		img = Image.load_from_file(shot.version.file)
		var lightest := 0.0
		for x in range(600, 900):
			lightest = maxf(lightest, img.get_pixel(x, 555).get_luminance())
		_eq(lightest > 0.99, true, "words are in the game's colors and not in the editor's: %s" % lightest)
		await _shot("7-level")
