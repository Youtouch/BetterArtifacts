@tool
extends EditorPlugin
## BetterArtifacts review kit, Godot side (Godot 4.2+). Editor only: nothing here ships in a game.
##
## Moves values between a Godot project and a review page:
##   Menu   Project > Tools > Review Kit > Copy Tokens From Selection / Apply Feedback From Clipboard /
##          Apply Feedback From File... / Ask Before Applying
##   Dock   the Review dock (panel.gd), for people without an agent: the notes that came back, and a page from pictures
##   Inbox  with the editor open, an agent writes a command to <project>/ReviewKit/inbox/<name>.json (through a
##          .tmp file and a rename) and reads the answer from <project>/ReviewKit/outbox/<name>.json.
##   Files  with the editor closed, `node tools/review.mjs apply` writes the pick into the .tscn/.tres text itself.
##
## Commands (JSON), the same as the Unity and Unreal bridges:
##   {"cmd":"ping"}
##   {"cmd":"export", "target":"ui/hud.tscn#Health", "fields":["modulate","value"], "prefix":"", "group":""}
##       target: a scene (every node), a node in it (#Node/Path), a resource file, or a sub-resource (#Id).
##   {"cmd":"capture", "out":"ReviewKit/captures", "width":1280, "height":720, "camera":"Camera3D",
##    "options":{"today":{}, "a":{"ui/hud.tscn#Health:modulate":"#ff4040"}}}
##       Renders the scene once per option, with that option's values, to <out>/<option>.png. The scene in the
##       editor is not changed.
##   {"cmd":"apply", "feedback": <the feedback JSON, its "apply" block, or the digest text>}
##   {"cmd":"apply", "file":"path/to/feedback.json"}
##       Writes the pick into the scenes and resources (one undo step per file) and saves them. Asks the developer
##       first unless "confirm": false or Ask Before Applying is off.
##   Any command may add "scene":"res://ui/hud.tscn" to open that scene first.

enum { COPY_TOKENS, APPLY_CLIPBOARD, APPLY_FILE, ASK, GUIDE_ID, NOTES }

const Bridge := preload("bridge.gd")
const ReviewPanel := preload("panel.gd")
const MENU := "Review Kit"
const ASK_SETTING := "betterartifacts/review_kit/ask_before_applying"
const GUIDE := "https://github.com/Youtouch/BetterArtifacts/blob/main/docs/QUICKSTART-GODOT.md"
const LOG := "Review Kit: "

var _menu: PopupMenu
var _timer: Timer
var _busy := false
var _panel: TabContainer


func _enter_tree() -> void:
	var settings := EditorInterface.get_editor_settings()
	if not settings.has_setting(ASK_SETTING):
		settings.set_setting(ASK_SETTING, true)
	_menu = PopupMenu.new()
	_menu.add_item("Review Notes", NOTES)
	_menu.add_separator()
	_menu.add_item("Copy Tokens From Selection", COPY_TOKENS)
	_menu.add_item("Apply Feedback From Clipboard", APPLY_CLIPBOARD)
	_menu.add_item("Apply Feedback From File...", APPLY_FILE)
	_menu.add_separator()
	_menu.add_check_item("Ask Before Applying", ASK)
	_menu.set_item_checked(_menu.get_item_index(ASK), _ask())
	_menu.add_item("Open the Guide", GUIDE_ID)
	_menu.id_pressed.connect(_on_menu)
	add_tool_submenu_item(MENU, _menu)
	_timer = Timer.new()
	_timer.wait_time = 0.5
	_timer.timeout.connect(_poll)
	add_child(_timer)
	_timer.start()
	_panel = ReviewPanel.new()
	_panel.plugin = self
	add_control_to_dock(DOCK_SLOT_RIGHT_UL, _panel)


## When it's ticked in Project Settings: beside the Inspector there is no room for one more tab, so nobody would see it.
func _enable_plugin() -> void:
	_show_panel.call_deferred()


func _exit_tree() -> void:
	remove_tool_menu_item(MENU)
	if is_instance_valid(_menu):
		_menu.queue_free()
	if is_instance_valid(_timer):
		_timer.queue_free()
	if is_instance_valid(_panel):
		remove_control_from_docks(_panel)
		_panel.queue_free()


func _ask() -> bool:
	return bool(EditorInterface.get_editor_settings().get_setting(ASK_SETTING))


func _root() -> String:
	return ProjectSettings.globalize_path("res://")


func _abs(path: String) -> String:
	if path.begins_with("res://"):
		return ProjectSettings.globalize_path(path)
	return path if path.is_absolute_path() else _root().path_join(path)


# =====================================================================================================
# Menu
# =====================================================================================================


func _on_menu(id: int) -> void:
	match id:
		COPY_TOKENS:
			_copy_tokens()
		APPLY_CLIPBOARD:
			_apply_from_menu(DisplayServer.clipboard_get())
		APPLY_FILE:
			var dialog := EditorFileDialog.new()
			dialog.file_mode = EditorFileDialog.FILE_MODE_OPEN_FILE
			dialog.access = EditorFileDialog.ACCESS_FILESYSTEM
			dialog.title = "Apply review feedback"
			dialog.add_filter("*.json", "Feedback")
			dialog.add_filter("*.txt", "Digest")
			dialog.file_selected.connect(
				func(path: String) -> void:
					dialog.queue_free()
					_apply_from_menu(FileAccess.get_file_as_string(path))
			)
			dialog.canceled.connect(dialog.queue_free)
			EditorInterface.get_base_control().add_child(dialog)
			dialog.popup_centered_ratio(0.6)
		ASK:
			var on := not _ask()
			EditorInterface.get_editor_settings().set_setting(ASK_SETTING, on)
			_menu.set_item_checked(_menu.get_item_index(ASK), on)
		GUIDE_ID:
			OS.shell_open(GUIDE)
		NOTES:
			_show_panel()


## Brings the Review dock to the front, wherever it was moved to.
func _show_panel() -> void:
	var child: Node = _panel
	while child != null and not (child.get_parent() is TabContainer):
		child = child.get_parent()
	if child != null:
		var tabs: TabContainer = child.get_parent()
		tabs.current_tab = tabs.get_tab_idx_from_control(child)


func _copy_tokens() -> void:
	var tokens := {}
	var nodes := EditorInterface.get_selection().get_selected_nodes()
	var root := EditorInterface.get_edited_scene_root()
	var from := ""
	if not nodes.is_empty() and root != null:
		var rel := root.scene_file_path.trim_prefix("res://")
		if rel == "":
			_tell("Save the scene first: tokens point at its file.")
			return
		for node in nodes:
			var target := "." if node == root else str(root.get_path_to(node))
			Bridge.export_tokens(node, rel, target, [], "", "", tokens)
		from = "%d node(s) of %s" % [nodes.size(), rel]
	else:
		var res := EditorInterface.get_inspector().get_edited_object() as Resource
		if res == null or not res.resource_path.begins_with("res://"):
			_tell("Select nodes in the scene, or open a saved resource (.tres) in the Inspector, then try again.")
			return
		var parts := res.resource_path.trim_prefix("res://").split("::")
		Bridge.export_tokens(res, parts[0], parts[1] if parts.size() > 1 else "resource", [], "", "", tokens)
		from = res.resource_path
	var text := Bridge.tokens_text(tokens)
	DisplayServer.clipboard_set(text)
	print('%scopied %d tokens from %s. Paste them into review.json\'s "tokens".\n%s' % [LOG, tokens.size(), from, text])
	_tell('Copied %d tokens from %s.\nPaste them into review.json\'s "tokens".' % [tokens.size(), from])


func _apply_from_menu(text: String) -> void:
	if text.strip_edges() == "":
		_tell("Nothing to apply: copy the feedback (Send on the review page) first.")
		return
	var result: Dictionary = await run_command({"cmd": "apply", "feedback": text})
	var lines := [str(result.get("summary", result.get("error", "")))]
	for s in result.get("skipped", []):
		lines.append("skipped %s: %s" % [s.get("src", s.get("token", "?")), s.get("why", "")])
	print(LOG + "\n".join(lines))
	_tell("\n".join(lines))


func _tell(text: String) -> void:
	var d := AcceptDialog.new()
	d.title = "Review Kit"
	d.dialog_text = text
	d.confirmed.connect(d.queue_free)
	d.canceled.connect(d.queue_free)
	EditorInterface.get_base_control().add_child(d)
	d.popup_centered()


func _confirm(text: String) -> bool:
	var d := ConfirmationDialog.new()
	d.title = "Apply review feedback"
	d.dialog_text = text
	d.ok_button_text = "Apply"
	var state := {"done": false, "ok": false}
	d.confirmed.connect(
		func() -> void:
			state.ok = true
			state.done = true
	)
	d.canceled.connect(func() -> void: state.done = true)
	EditorInterface.get_base_control().add_child(d)
	d.popup_centered()
	while not state.done and is_instance_valid(d):
		await get_tree().process_frame
	if is_instance_valid(d):
		d.queue_free()
	return state.ok


# =====================================================================================================
# Inbox
# =====================================================================================================


func _poll() -> void:
	if _busy:
		return
	var kit := _root().path_join("ReviewKit")
	var inbox := kit.path_join("inbox")
	if not DirAccess.dir_exists_absolute(inbox):
		return
	if not FileAccess.file_exists(kit.path_join(".gdignore")):
		# Keeps Godot from importing the pages, captures and feedback the review kit keeps there.
		var f := FileAccess.open(kit.path_join(".gdignore"), FileAccess.WRITE)
		if f:
			f.close()
	var names := Array(DirAccess.get_files_at(inbox))
	names.sort()
	for file_name: String in names:
		if not file_name.ends_with(".json"):
			continue
		var path := inbox.path_join(file_name)
		var cmd: Variant = JSON.parse_string(FileAccess.get_file_as_string(path))
		if typeof(cmd) != TYPE_DICTIONARY:
			continue  # half written: next poll
		DirAccess.remove_absolute(path)
		_busy = true
		var result: Dictionary = await run_command(cmd)
		_write(kit.path_join("outbox").path_join(file_name), result)
		print("%s%s -> %s" % [LOG, file_name, result.get("summary", result.get("error", ""))])
		_busy = false
		return


func _write(path: String, result: Dictionary) -> void:
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	var f := FileAccess.open(path + ".tmp", FileAccess.WRITE)
	if f == null:
		push_warning(LOG + "can't write " + path)
		return
	f.store_string(JSON.stringify(result, " ", false))
	f.close()
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
	DirAccess.rename_absolute(path + ".tmp", path)


## Runs one command and returns its answer: {"ok": true, "summary": ...} or {"ok": false, "error": ...}.
func run_command(cmd: Dictionary) -> Dictionary:
	var scene := str(cmd.get("scene", ""))
	if scene != "":
		var path := scene if scene.begins_with("res://") else "res://" + scene
		if _open_scene(path) == null:
			return {"ok": false, "error": "could not open the scene " + path}
	match str(cmd.get("cmd", "")):
		"ping":
			var root := EditorInterface.get_edited_scene_root()
			return {
				"ok": true,
				"summary": "pong",
				"godot": Engine.get_version_info().get("string", ""),
				"root": _root(),
				"scene": root.scene_file_path if root else ""
			}
		"export":
			return _cmd_export(cmd)
		"apply":
			return await _cmd_apply(cmd)
		"capture":
			return await _cmd_capture(cmd)
	return {"ok": false, "error": "unknown cmd %s: use ping, export, capture or apply" % JSON.stringify(cmd.get("cmd"))}


# =====================================================================================================
# Finding what a path points at
# =====================================================================================================


func _open_scene(path: String) -> Node:
	var root := EditorInterface.get_edited_scene_root()
	if root == null or root.scene_file_path != path:
		if not ResourceLoader.exists(path):
			return null
		EditorInterface.open_scene_from_path(path)
		root = EditorInterface.get_edited_scene_root()
	return root if root != null and root.scene_file_path == path else null


## A sub-resource of a scene or resource file is loaded with the path "res://file.tscn::Id".
func _find_sub_resource(from: Array, wanted: String) -> Resource:
	var seen := {}
	var queue := from.duplicate()
	var steps := 0
	while not queue.is_empty() and steps < 5000:
		steps += 1
		var obj: Object = queue.pop_front()
		if obj == null or seen.has(obj.get_instance_id()):
			continue
		seen[obj.get_instance_id()] = true
		if obj is Resource and (obj as Resource).resource_path == wanted:
			return obj
		for info in obj.get_property_list():
			if info.get("type") != TYPE_OBJECT or not (info.get("usage", 0) & PROPERTY_USAGE_STORAGE):
				continue
			var v: Variant = obj.get(info.name)
			if v is Resource:
				queue.append(v)
	return null


## {obj, file} for a file and target, opening the scene in the editor when the file is a scene; {why} if not found.
func _resolve(file: String, target: String) -> Dictionary:
	var path := "res://" + file
	if file.ends_with(".tscn") or file.ends_with(".scn"):
		var root := _open_scene(path)
		if root == null:
			return {"why": "no scene at " + path}
		if target == "." or target == "":
			return {"obj": root, "context": root}
		var node := root.get_node_or_null(NodePath(target))
		if node != null:
			return {"obj": node, "context": root}
		var nodes: Array = [root]
		nodes.append_array(root.find_children("*", "", true, false))
		var sub := _find_sub_resource(nodes, path + "::" + target)
		return (
			{"obj": sub, "context": root}
			if sub != null
			else {"why": "no node or sub-resource %s in %s" % [target, file]}
		)
	if file.ends_with(".tres") or file.ends_with(".res"):
		if not ResourceLoader.exists(path):
			return {"why": "no resource at " + path}
		var res := load(path)
		if target == "resource" or target == "":
			return {"obj": res, "save": res}
		var sub2 := _find_sub_resource([res], path + "::" + target)
		return {"obj": sub2, "save": res} if sub2 != null else {"why": "no sub-resource %s in %s" % [target, file]}
	return {"why": "not a Godot scene or resource: for JSON files run node tools/review.mjs apply"}


# =====================================================================================================
# For the Review dock
# =====================================================================================================


## Opens and selects what a note is about: a node, a sub-resource, a resource, a script, any file of the project.
## Returns "" or a sentence that says why it couldn't.
func show_place(place: String) -> String:
	var hash := place.find("#")
	var file := Bridge.dec_path(place if hash < 0 else place.left(hash)).trim_prefix("res://")
	var target := "" if hash < 0 else Bridge.dec_path(place.substr(hash + 1))
	var path := "res://" + file
	if not FileAccess.file_exists(path) and not ResourceLoader.exists(path):
		return (
			"%s isn't in this project." % file
			if file.get_extension() != ""
			else 'The page says "%s", which is not a file of this project.' % place
		)
	EditorInterface.select_file(path)
	var ext := file.get_extension()
	if not (ext in ["tscn", "scn", "tres", "res"]):
		var other: Variant = load(path) if ext in ["gd", "cs"] else null
		if other is Script:
			EditorInterface.edit_script(other)
		return ""
	var key := ""
	var found := _resolve(file, target)
	var colon := target.rfind(":")
	if found.has("why") and colon > 0:
		key = target.substr(colon + 1)
		target = target.left(colon)
		found = _resolve(file, target)
	if found.has("why"):
		if not (ext in ["tscn", "scn"]) or EditorInterface.get_edited_scene_root() == null:
			return found.why + "."
		return "%s is open, but it has no %s any more." % [file.get_file(), target]
	var info := Bridge.find_property(found.obj, key) if key != "" else {}
	if found.obj is Node:
		var root := EditorInterface.get_edited_scene_root()
		while found.obj != root and found.obj.owner != root and not root.is_editable_instance(found.obj.owner):
			found.obj = found.obj.get_parent()  # inside an instanced scene: the instance is what can be selected here
			info = {}
		var selection := EditorInterface.get_selection()
		selection.clear()
		selection.add_node(found.obj)
		EditorInterface.edit_node(found.obj)
		if found.obj is CanvasItem:
			EditorInterface.set_main_screen_editor("2D")
		elif found.obj is Node3D:
			EditorInterface.set_main_screen_editor("3D")
	else:
		EditorInterface.edit_resource(found.obj)
	if not info.is_empty():
		EditorInterface.inspect_object(found.obj, info.name)
	return ""


## What applying these values would do, without doing it: [{src, was, now}], or {src, why} for one that can't be.
func preview_values(values: Dictionary) -> Array:
	var out := []
	for src: String in values:
		var at := Bridge.split_src(src)
		if at.is_empty():
			out.append({"src": src, "why": "not a place in this project"})
			continue
		var found := _resolve(at.file, at.target)
		if found.has("why"):
			out.append({"src": src, "why": found.why})
			continue
		var info := Bridge.find_property(found.obj, at.key)
		if info.is_empty():
			out.append({"src": src, "why": "%s has no %s" % [at.target, at.key]})
			continue
		var was: Variant = found.obj.get(info.name)
		var conv := Bridge.convert_value(str(values[src]), was, info)
		if conv[0]:
			out.append({"src": src, "was": Bridge.text_of(was), "now": Bridge.text_of(conv[1])})
		else:
			out.append({"src": src, "why": conv[1]})
	return out


## A picture of the open scene -> {ok, version: {file, size, scene, parts}} or {ok: false, error}. as_seen: what the
## editor's view shows, instead of what the game would show.
func take_picture(folder: String, id: String, as_seen: bool) -> Dictionary:
	var root := EditorInterface.get_edited_scene_root()
	if root == null:
		return {"ok": false, "error": "Open the scene you want a picture of first."}
	var file := folder.path_join(id + ".png")
	var parts := {}
	if not as_seen:
		var r := await _cmd_capture({"out": folder, "options": {id: {}}, "parts": parts})
		if not r.ok:
			return {"ok": false, "error": r.error.left(1).to_upper() + r.error.substr(1) + "."}
	else:
		var view_3d := EditorInterface.get_editor_viewport_3d(0)
		var is_3d := (view_3d.get_parent() as Control).is_visible_in_tree()
		var view := view_3d if is_3d else EditorInterface.get_editor_viewport_2d()
		if DisplayServer.get_name() == "headless":
			return {"ok": false, "error": "This editor has no window, so there is nothing to take a picture of."}
		if not (view.get_parent() as Control).is_visible_in_tree():
			return {"ok": false, "error": "Switch to the 2D or 3D view first."}
		var img := view.get_texture().get_image()  # already drawn: an idle editor draws nothing new to wait for
		if img == null or img.save_png(file) != OK:
			return {"ok": false, "error": "The picture can't be saved in %s." % folder}
		_parts_of(root, root, view_3d.get_camera_3d() if is_3d else null, view.get_visible_rect().size, parts)
	var size := Image.load_from_file(file).get_size()
	return {
		"ok": true,
		"version":
		{
			"file": file,
			"size": [size.x, size.y],
			"scene": root.scene_file_path.trim_prefix("res://"),
			"parts": parts
		}
	}


## Where each thing of the scene is in a picture: {node path: [x, y, width, height]} into `parts`, so a note drawn there
## finds its node again. `copy` is the scene that was drawn, `edited` the one in the editor.
func _parts_of(copy: Node, edited: Node, camera: Camera3D, size: Vector2, parts: Dictionary) -> void:
	var picture := Rect2(Vector2.ZERO, size)
	for node in copy.find_children("*", "", true, false):
		var path := copy.get_path_to(node)
		if not edited.has_node(path):
			continue  # made by a script
		var r := Rect2()
		if node is CanvasItem:
			if node.is_visible_in_tree():
				r = node.get_global_transform_with_canvas() * _rect_of(node)
				if r.encloses(picture) and _draws_nothing(node):
					continue  # the empty layer that holds a HUD: a note beside the HUD is about what's behind it
		elif node is VisualInstance3D and camera != null and node.is_visible_in_tree():
			var box: AABB = node.global_transform * node.get_aabb()
			for i in 8:
				if camera.is_position_behind(box.get_endpoint(i)):
					r = Rect2()
					break
				var p := camera.unproject_position(box.get_endpoint(i))
				r = Rect2(p, Vector2.ZERO) if i == 0 else r.expand(p)
		r = r.intersection(picture)
		if r.has_area():
			var at := Vector2i(r.position.round())
			var wide := Vector2i(r.size.ceil())
			parts[str(path)] = [at.x, at.y, wide.x, wide.y]


func _rect_of(node: CanvasItem) -> Rect2:
	if node is Control:
		return Rect2(Vector2.ZERO, node.size)
	if node is Sprite2D or node is AnimatedSprite2D or node is Polygon2D or node is TouchScreenButton:
		return node.call("_edit_get_rect")  # what the editor draws around it; there is no other way for an AnimatedSprite2D
	if node.has_method("get_used_rect") and node.get("tile_set") is TileSet:
		var cells: Rect2i = node.call("get_used_rect")
		var tile: Vector2i = node.get("tile_set").tile_size
		return Rect2(cells.position * tile, cells.size * tile)
	return Rect2()


func _draws_nothing(node: CanvasItem) -> bool:
	if node.has_method("_draw"):
		return false
	return (
		node.get_class() == "Control"
		or (node is Container and not (node is PanelContainer or node is TabContainer or node is ScrollContainer))
	)


# =====================================================================================================
# export
# =====================================================================================================


func _cmd_export(cmd: Dictionary) -> Dictionary:
	var target := str(cmd.get("target", "")).trim_prefix("res://")
	if target == "":
		var root := EditorInterface.get_edited_scene_root()
		if root == null or root.scene_file_path == "":
			return {"ok": false, "error": "give a target (ui/hud.tscn, ui/hud.tscn#Node/Path or ui/theme.tres)"}
		target = root.scene_file_path.trim_prefix("res://")
	var hash := target.find("#")
	var file := target if hash < 0 else target.left(hash)
	var at := "" if hash < 0 else target.substr(hash + 1)
	var fields: Array = cmd.get("fields", []) if cmd.get("fields") is Array else []
	var prefix := str(cmd.get("prefix", ""))
	var group := str(cmd.get("group", ""))
	var tokens := {}
	var is_scene := file.ends_with(".tscn") or file.ends_with(".scn")
	if is_scene and at == "":
		var root2 := _open_scene("res://" + file)
		if root2 == null:
			return {"ok": false, "error": "no scene at res://" + file}
		var nodes: Array = [root2]
		nodes.append_array(root2.find_children("*", "", true, false))
		for node in nodes:
			if node.owner != root2 and node != root2:
				continue  # inside an instanced scene: its values live in that scene's file
			Bridge.export_tokens(
				node, file, "." if node == root2 else str(root2.get_path_to(node)), fields, prefix, group, tokens
			)
	else:
		var found := _resolve(file, at if at != "" else "resource")
		if found.has("why"):
			return {"ok": false, "error": found.why}
		Bridge.export_tokens(
			found.obj, file, at if at != "" else ("." if is_scene else "resource"), fields, prefix, group, tokens
		)
	return {"ok": true, "summary": "%d tokens from %s" % [tokens.size(), target], "tokens": tokens}


# =====================================================================================================
# apply
# =====================================================================================================


func _cmd_apply(cmd: Dictionary) -> Dictionary:
	var fb: Variant = cmd.get("feedback")
	if fb == null and cmd.has("file"):
		var p := _abs(str(cmd.file))
		if not FileAccess.file_exists(p):
			return {"ok": false, "error": "no file at " + p}
		fb = FileAccess.get_file_as_string(p)
	var parsed := Bridge.feedback_values(fb if fb != null else {})
	var values: Dictionary = parsed.values
	if values.is_empty():
		var loose: Array = parsed.loose
		return {
			"ok": false,
			"error":
			(
				"no values with a ~path to apply"
				+ (
					" (no path: %s)" % ", ".join(loose)
					if not loose.is_empty()
					else ". The developer has to pick an option on the page."
				)
			)
		}
	if cmd.get("confirm", true) != false and _ask():
		var lines := []
		for src in values.keys().slice(0, 12):
			lines.append("%s = %s" % [String(src).get_file(), values[src]])
		var more := "\n...and %d more" % (values.size() - 12) if values.size() > 12 else ""
		var review := " of " + str(parsed.review) if str(parsed.review) != "" else ""
		if not await _confirm(
			(
				"Write option %s%s into the project?\n\n%s%s\n\nEach file changed is one undo step."
				% [parsed.option, review, "\n".join(lines), more]
			)
		):
			return {"ok": false, "error": "the developer cancelled the apply in the editor"}
	var done := apply_values(values, "Apply review option " + str(parsed.option))
	var skipped: Array = done.skipped
	for t in parsed.loose:
		skipped.append({"token": t, "why": "no ~path"})
	var result := {
		"ok": true,
		"summary":
		(
			"applied option %s%s: %d values, %d skipped"
			% [
				parsed.option,
				(" of " + str(parsed.review)) if str(parsed.review) != "" else "",
				done.applied.size(),
				skipped.size()
			]
		),
		"applied": done.applied,
		"skipped": skipped
	}
	var twice: Array = parsed.get("twice", [])
	if not twice.is_empty():
		result["summary"] += ". Two values for one field, the later one written: " + ", ".join(twice)
		result["twice"] = twice
	return result


## values: {"ui/hud.tscn#Health:modulate": "#ff4040", ...}. Each file is one undo step and is saved.
func apply_values(values: Dictionary, action := "Apply review feedback") -> Dictionary:
	var applied := []
	var skipped := []
	var by_file := {}
	for src in values:
		var at := Bridge.split_src(src)
		if at.is_empty():
			skipped.append({"src": src, "why": "not a Godot path (file#target:property)"})
			continue
		if not by_file.has(at.file):
			by_file[at.file] = []
		by_file[at.file].append([src, at.target, at.key, str(values[src])])
	var ur := get_undo_redo()
	for file in by_file:
		var changes := []
		var context: Object = null
		var save: Resource = null
		for entry in by_file[file]:
			var found := _resolve(file, entry[1])
			if found.has("why"):
				skipped.append({"src": entry[0], "why": found.why})
				continue
			var obj: Object = found.obj
			context = found.get("context", context)
			save = found.get("save", save)
			var info := Bridge.find_property(obj, entry[2])
			if info.is_empty():
				skipped.append({"src": entry[0], "why": "%s has no property %s" % [entry[1], entry[2]]})
				continue
			var key: String = info.name
			var was: Variant = obj.get(key)
			var conv := Bridge.convert_value(entry[3], was, info)
			if not conv[0]:
				skipped.append({"src": entry[0], "why": conv[1]})
				continue
			if typeof(conv[1]) == typeof(was) and conv[1] == was:
				continue
			changes.append([obj, key, was, conv[1], entry[0]])
		if changes.is_empty():
			continue
		ur.create_action("%s (%s)" % [action, file], UndoRedo.MERGE_DISABLE, context if context != null else save)
		for c in changes:
			ur.add_do_property(c[0], c[1], c[3])
			ur.add_undo_property(c[0], c[1], c[2])
		ur.commit_action()
		var err := OK
		if save != null:
			err = ResourceSaver.save(save)
		elif context != null:
			# not save_scene(): it also draws a thumbnail, and in the middle of a frame that can crash Godot 4.7
			var path: String = (context as Node).scene_file_path
			if FileAccess.open(path, FileAccess.READ_WRITE) == null:  # neither of them says that it couldn't write
				err = ERR_FILE_CANT_WRITE
			else:
				EditorInterface.save_scene_as(path, false)
		for c in changes:
			if err == OK:
				applied.append({"src": c[4], "was": Bridge.text_of(c[2]), "now": Bridge.text_of(c[3])})
			else:
				skipped.append(
					{
						"src": c[4],
						"why": "set in the editor, but saving %s failed (error %d): save it by hand" % [file, err]
					}
				)
	return {"applied": applied, "skipped": skipped}


# =====================================================================================================
# capture
# =====================================================================================================


func _cmd_capture(cmd: Dictionary) -> Dictionary:
	var out := _abs(str(cmd.get("out", "ReviewKit/captures")))
	DirAccess.make_dir_recursive_absolute(out)
	var size := Vector2i(
		int(cmd.get("width", ProjectSettings.get_setting("display/window/size/viewport_width", 1152))),
		int(cmd.get("height", ProjectSettings.get_setting("display/window/size/viewport_height", 648)))
	)
	if DisplayServer.get_name() == "headless":
		# The headless editor has no renderer: frames are never drawn, so a capture would wait forever.
		return {"ok": false, "error": "this editor runs headless and draws nothing: open it with a window to capture"}
	var edited := EditorInterface.get_edited_scene_root()
	if edited == null:
		return {"ok": false, "error": 'open a scene in the editor first (or add "scene": "res://...tscn")'}
	var file := edited.scene_file_path.trim_prefix("res://")
	var options: Dictionary = cmd.get("options", {"today": {}}) if cmd.get("options") is Dictionary else {"today": {}}
	var files := []
	var failed := []
	var skipped := []
	for id in options:
		var values: Dictionary = options[id] if options[id] is Dictionary else {}
		var view := SubViewport.new()
		view.size = size
		view.own_world_3d = true
		view.transparent_bg = false
		view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		_draw_like_the_game(view)
		var copy := edited.duplicate()
		view.add_child(copy)
		var restore := []  # shared resources changed for this shot, put back after it
		for src in values:
			var at := Bridge.split_src(src)
			var obj: Object = null
			if at.is_empty():
				skipped.append({"src": src, "why": "not a Godot path"})
				continue
			if at.file == file and at.target != "" and (at.target == "." or copy.has_node(NodePath(at.target))):
				obj = copy if at.target == "." else copy.get_node(NodePath(at.target))
			else:
				var found := _resolve(at.file, at.target)
				if found.has("why"):
					skipped.append({"src": src, "why": found.why})
					continue
				obj = found.obj
			var info := Bridge.find_property(obj, at.key)
			if info.is_empty():
				skipped.append({"src": src, "why": "no property " + at.key})
				continue
			var was: Variant = obj.get(info.name)
			var conv := Bridge.convert_value(str(values[src]), was, info)
			if not conv[0]:
				skipped.append({"src": src, "why": conv[1]})
				continue
			if obj is Resource:
				restore.append([obj, info.name, was])
			obj.set(info.name, conv[1])
		# in the 2D view and not beside the editor's own buttons: there, the game's would get the editor's font and colors
		EditorInterface.get_editor_viewport_2d().add_child(view)
		_look_through_2d(view, copy, str(cmd.get("camera", "")))
		_pick_camera(view, copy, str(cmd.get("camera", "")))
		for _i in 3:
			await get_tree().process_frame
			RenderingServer.force_draw(false)  # an editor nobody touches draws nothing by itself
		var path := out.path_join("%s.png" % id)
		var tex := view.get_texture()
		var img: Image = tex.get_image() if tex != null else null
		var err := img.save_png(path) if img != null and not img.is_empty() else ERR_CANT_CREATE
		if cmd.get("parts") is Dictionary:
			_parts_of(copy, edited, view.get_camera_3d(), Vector2(size), cmd.parts)
		for r in restore:
			r[0].set(r[1], r[2])
		view.queue_free()
		if err == OK:
			files.append(path)
		else:
			failed.append(path)
	var result := {
		"ok": failed.is_empty(),
		"summary": "%d captures in %s" % [files.size(), out],
		"files": files,
		"skipped": skipped
	}
	if not failed.is_empty():
		result.error = "no file for " + ", ".join(failed)
	return result


## A new viewport smooths pixel art and has no anti-aliasing, whatever the project says.
func _draw_like_the_game(view: SubViewport) -> void:
	for pair: Array in [
		["textures/canvas_textures/default_texture_filter", "canvas_item_default_texture_filter"],
		["textures/canvas_textures/default_texture_repeat", "canvas_item_default_texture_repeat"],
		["2d/snap/snap_2d_transforms_to_pixel", "snap_2d_transforms_to_pixel"],
		["2d/snap/snap_2d_vertices_to_pixel", "snap_2d_vertices_to_pixel"],
		["anti_aliasing/quality/msaa_2d", "msaa_2d"],
		["anti_aliasing/quality/msaa_3d", "msaa_3d"],
		["anti_aliasing/quality/screen_space_aa", "screen_space_aa"],
		["anti_aliasing/quality/use_debanding", "use_debanding"],
		["lights_and_shadows/positional_shadow/atlas_size", "positional_shadow_atlas_size"]
	]:
		var v: Variant = ProjectSettings.get_setting("rendering/" + pair[0])
		if v != null:
			view.set(pair[1], v)


## What the scene's Camera2D shows (the first one that's on, as in the game, or the one named). Cameras do nothing in
## the editor, so this is Camera2D::get_camera_transform again, without the smoothing and the drag margins.
func _look_through_2d(view: SubViewport, copy: Node, camera_name: String) -> void:
	var cams := copy.find_children("*", "Camera2D", true, false)
	if copy is Camera2D:
		cams.push_front(copy)
	cams = cams.filter(func(c: Camera2D) -> bool: return c.name == camera_name if camera_name != "" else c.enabled)
	if cams.is_empty():
		return
	var cam: Camera2D = cams[0]
	var wide := Vector2(view.size) / cam.zoom
	var angle := 0.0 if cam.ignore_rotation else cam.global_rotation
	var from := cam.global_position
	if cam.anchor_mode == Camera2D.ANCHOR_MODE_DRAG_CENTER:
		from -= (wide / 2.0).rotated(angle)
	if cam.get("limit_enabled") != false:  # Godot 4.5 and newer can switch the limits off
		from.x = minf(maxf(from.x, cam.limit_left), cam.limit_right - wide.x)
		from.y = minf(maxf(from.y, cam.limit_top), cam.limit_bottom - wide.y)
	view.canvas_transform = Transform2D(angle, Vector2.ONE / cam.zoom, 0.0, from + cam.offset).affine_inverse()


## 3D scenes need a camera: the one named in the command, else the scene's first Camera3D, else one placed where
## the editor's 3D view looks from.
func _pick_camera(view: SubViewport, copy: Node, camera_name: String) -> void:
	var cams := copy.find_children("*", "Camera3D", true, false)
	if copy is Camera3D:
		cams.push_front(copy)
	if camera_name != "":
		var named := copy.get_node_or_null(NodePath(camera_name))
		if named == null:
			named = copy.find_child(camera_name, true, false)
		if named is Camera3D:
			cams.push_front(named)
	if not cams.is_empty():
		(cams[0] as Camera3D).current = true
		return
	if copy.find_children("*", "VisualInstance3D", true, false).is_empty() and not (copy is VisualInstance3D):
		return  # 2D or UI: the viewport shows it as the game would
	var editor_cam := EditorInterface.get_editor_viewport_3d(0).get_camera_3d()
	var cam := Camera3D.new()
	view.add_child(cam)
	if editor_cam:
		cam.global_transform = editor_cam.global_transform
		cam.fov = editor_cam.fov
		cam.near = editor_cam.near
		cam.far = editor_cam.far
	cam.current = true
