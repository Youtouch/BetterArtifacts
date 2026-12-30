@tool
extends RefCounted
## Godot's side of the review window's contract (docs/ENGINE-CONTRACT.md), as far as the test needs it: effects made of
## GPU particles, and the open scene. Written to find out whether the contract fits Godot; it is not a review window.

const FPS := 60.0
const HAS := [
	"project",
	"log",
	"ask",
	"selected",
	"exists",
	"level",
	"view",
	"cameras",
	"mark",
	"uses",
	"not_saved",
	"stage",
	"stage.open",
	"stage.close",
	"stage.know",
	"stage.settle",
	"stage.go",
	"stage.cameras",
	"stage.usual",
	"stage.view_of",
	"stage.look",
	"stage.picture",
	"stage.drawn",
	"stage.values",
	"stage.read",
	"stage.now",
	"stage.try_values",
	"stage.restore",
	"stage.write",
	"bench.undo",
	"bench.scene",
	"bench.felt",
]

var plugin: EditorPlugin
var problem := ""  # a sentence for the person, instead of an answer
var stages := {}
var looked := {}  # what a resource's history stood at when it was last as on the disk


func _init(from: EditorPlugin) -> void:
	plugin = from


func hello() -> Dictionary:
	return {
		"name": "Godot",
		"example": "res://fx/feel.tres#resource:speed",
		"sources": ["effect", "level", "data"],
		"has": HAS,
		"bench":
		{
			"answers": true,
			"samples":
			{
				"effect":
				{
					"asset": "res://fx/trail.tscn",
					"own": "User.width",
					"outside": "res://fx/feel.tres#resource:speed",
					"at": [0.0, 0.0, 0.0]
				},
				"level": {"asset": "res://main.tscn"},
				"data": {"asset": "res://fx/feel.tres", "outside": "res://fx/feel.tres#resource:speed"},
			}
		},
	}


func take(what: String, on: int, args: Array, n: int) -> Variant:
	problem = ""
	if what == "ask":
		ask(args[0], args[1], n)
		return null
	if what.begins_with("stage."):
		return stages[on].callv(what.trim_prefix("stage."), args)
	return callv("note" if what == "log" else what.trim_prefix("bench."), args)


# ---------- the editor ----------
func project() -> Dictionary:
	var name: String = ProjectSettings.get_setting("application/config/name")
	return {
		"name": name,
		"folder": ProjectSettings.globalize_path("res://"),
		"saved": ProjectSettings.globalize_path("res://.godot/review")
	}


func note(text: String, bad := false) -> void:
	if bad:
		push_error(text)
	else:
		print(text)


func ask(title: String, text: String, then: int) -> void:
	var dialog := ConfirmationDialog.new()
	dialog.title = title
	dialog.dialog_text = text
	dialog.confirmed.connect(func() -> void: plugin.say({"then": then, "with": [true]}))
	dialog.canceled.connect(func() -> void: plugin.say({"then": then, "with": [false]}))
	EditorInterface.popup_dialog_centered(dialog)
	plugin.get_tree().create_timer(0.1).timeout.connect(
		func() -> void:  # nobody sits here: the test says yes
			dialog.get_ok_button().pressed.emit()
			dialog.queue_free()
	)


# ---------- what there is ----------
func scene_root() -> Node:
	return EditorInterface.get_edited_scene_root()


func level() -> Dictionary:
	return {"asset": scene_root().scene_file_path, "name": String(scene_root().name)}


func selected() -> Dictionary:
	for path in EditorInterface.get_selected_paths():
		if path.ends_with(".tscn"):
			var name := path.get_file().get_basename()
			return {
				"source": "effect",
				"asset": path,
				"name": name,
				"title": name,
				"at": [0.0, 0.0, 0.0],
				"turn": [0.0, 0.0, 0.0],
				"more": {}
			}
	return level().merged(
		{"source": "level", "title": level()["name"], "at": [0.0, 0.0, 0.0], "turn": [0.0, 0.0, 0.0], "more": {}}
	)


func exists(asset: String) -> bool:
	return ResourceLoader.exists(asset)


func seen_by(camera: Camera3D) -> Dictionary:
	var p := camera.global_position
	var r := camera.global_rotation_degrees
	return {"at": [p.x, p.y, p.z], "turn": [r.x, r.y, r.z], "fov": camera.fov}


func view() -> Dictionary:
	return seen_by(EditorInterface.get_editor_viewport_3d(0).get_camera_3d())


func cameras() -> Array:
	var out := []
	for c: Camera3D in scene_root().find_children("*", "Camera3D"):
		out.append(
			{
				"id": String(c.name).to_kebab_case(),
				"name": String(c.name),
				"from": "camera in the scene",
				"on": true,
				"actor": String(scene_root().get_path_to(c)),
				"view": seen_by(c)
			}
		)
	return out


## What the editor holds in memory. A running game is another program, and would hear of it through the debugger.
func felt(address: String) -> Variant:
	return load(address.get_slice("#", 0)).get(address.get_slice("#resource:", 1))


func scene() -> Array:
	return scene_root().get_children().map(func(n: Node) -> String: return String(n.name))


# ---------- the same on two computers? ----------
func uses(asset: String) -> Array:
	var all := [asset]
	var todo := [asset]
	while todo:
		for text in ResourceLoader.get_dependencies(todo.pop_back()):
			var path := text.get_slice("::", 2) if "::" in text else text
			if path not in all:
				all.append(path)
				todo.append(path)
	return all


func history(asset: String) -> int:
	var undo := EditorInterface.get_editor_undo_redo()
	return undo.get_history_undo_redo(undo.get_object_history_id(load(asset))).get_version()


func not_saved(asset: String) -> Array:
	return (
		uses(asset)
		. filter(func(a: String) -> bool: return a in looked and history(a) != looked[a])
		. map(func(a: String) -> String: return a.get_file())
	)


func mark(asset: String, here := false) -> Variant:
	if not_saved(asset):
		return null
	var text := level()["asset"] as String if here else ""
	for a in uses(asset):
		text += FileAccess.get_sha256(a)
	return text.sha256_text().left(24)


# ---------- the project ----------
## One undo step of the editor. Returns what did not get in.
func put(values: Dictionary, title: String) -> Array:
	var undo := EditorInterface.get_editor_undo_redo()
	var left := []
	undo.create_action(title)
	for address: String in values:
		var asset := address.get_slice("#", 0)
		var property := address.get_slice("#resource:", 1)
		if not "#resource:" in address or not exists(asset) or load(asset).get(property) == null:
			left.append(address)
			continue
		var resource := load(asset)
		looked.get_or_add(asset, history(asset))
		undo.add_do_property(resource, property, values[address])
		undo.add_undo_property(resource, property, resource.get(property))
	undo.commit_action()
	return left


func undo() -> void:
	var all := EditorInterface.get_editor_undo_redo()
	for asset: String in looked:
		if history(asset) != looked[asset]:
			all.get_history_undo_redo(all.get_object_history_id(load(asset))).undo()


func stage(setup: Dictionary) -> Dictionary:
	stages[stages.size() + 1] = Stage.new(self, setup)
	return {"it": stages.size()}


# ---------- one review ----------
class Stage:
	var to: RefCounted
	var setup: Dictionary
	var thing: Node3D
	var tried := {}
	var eye: SubViewport
	var done := true

	func _init(from: RefCounted, about: Dictionary) -> void:
		to = from
		setup = about

	func open() -> void:
		if setup["source"] == "effect":
			if not to.exists(setup["asset"]):
				to.problem = "%s is not in this project any more" % setup["asset"]
				return
			thing = (load(setup["asset"]) as PackedScene).instantiate()
			to.scene_root().add_child(thing)  # without an owner it is never saved with the scene
			thing.position = Vector3(setup["at"][0], setup["at"][1], setup["at"][2])
		eye = SubViewport.new()
		eye.world_3d = to.scene_root().get_world_3d()
		eye.add_child(Camera3D.new())
		to.plugin.add_child(eye)

	func close() -> void:
		restore()
		for n in [thing, eye]:
			if n:
				n.free()
		thing = null
		eye = null

	func know(about: Dictionary) -> void:
		setup = about

	func settle(fresh: bool) -> Dictionary:
		if not fresh:
			return {}
		return {"about": "GPU particles", "frames": 30, "fps": int(FPS)} if thing else {"about": "", "frames": 1}

	# ---------- a moment of it ----------
	func go(frame: int, values: Dictionary, _flight: Variant, _version: Variant) -> void:
		try_values(values)
		if not thing:
			return
		for name: String in values:
			if name.begins_with("User."):
				thing.set(name.trim_prefix("User."), values[name])
		thing.call("fire")
		for p: GPUParticles3D in thing.find_children("*", "GPUParticles3D", true, false):
			p.speed_scale = 0.0
			p.restart(true)
			p.request_particles_process(maxf(frame / FPS, 0.0001))  # with none at all the sparks from before stay

	func usual() -> Array:
		var at: Array = setup["at"]
		var place := func(id: String, name: String, x: float, y: float, z: float, turn: Array) -> Dictionary:
			return {
				"id": id,
				"name": name,
				"from": "placed for you",
				"on": true,
				"view": {"at": [at[0] + x, at[1] + y, at[2] + z], "turn": turn, "fov": 60.0}
			}
		return [
			place.call("side", "Side", 1.0, 0.0, 4.0, [0.0, 0.0, 0.0]),
			place.call("above", "Above", 1.0, 4.0, 0.0, [-90.0, 0.0, 0.0])
		]

	func cameras() -> Array:
		return (
			to.cameras()
			if not thing
			else usual() + to.cameras().map(func(c: Dictionary) -> Dictionary: return c.merged({"on": false}, true))
		)

	func view_of(camera: String) -> Variant:
		for c: Dictionary in setup["cameras"]:
			if c["id"] == camera:
				return c["view"]
		return null

	func look(_camera: Variant, _again := false) -> void:
		pass  # the editor's own camera can't be moved by a script: the page's pictures show the view

	func picture(camera: String, file: String, size: Array) -> void:
		var v: Dictionary = view_of(camera)
		var c: Camera3D = eye.get_child(0)
		eye.size = Vector2i(size[0], size[1])
		c.position = Vector3(v["at"][0], v["at"][1], v["at"][2])
		c.rotation_degrees = Vector3(v["turn"][0], v["turn"][1], v["turn"][2])
		c.fov = v["fov"]
		c.current = true
		eye.render_target_update_mode = SubViewport.UPDATE_ONCE
		done = false
		develop.call_deferred(file)

	func develop(file: String) -> void:
		for i in 2:
			EditorInterface.get_base_control().queue_redraw()  # the editor draws only when something changed
			await RenderingServer.frame_post_draw
		DirAccess.make_dir_recursive_absolute(file.get_base_dir())
		eye.get_texture().get_image().save_png(file)
		done = true

	func drawn() -> bool:
		return done

	# ---------- its values ----------
	func values(_version: Variant, _folder: String) -> Array:
		var out := []
		var from: Object = thing
		var before := "User."
		if setup["source"] == "data":
			from = load(setup["asset"])
			before = setup["asset"] + "#resource:"
		if from:
			for p in from.get_script().get_script_property_list():
				if p["usage"] & PROPERTY_USAGE_EDITOR and p["type"] in [TYPE_FLOAT, TYPE_INT, TYPE_BOOL]:
					var v: Variant = from.get(p["name"])
					out.append({"name": before + p["name"], "kind": kind(v), "value": v, "on": true})
		return out

	func kind(v: Variant) -> String:
		return {TYPE_FLOAT: "float", TYPE_INT: "int", TYPE_BOOL: "bool", TYPE_COLOR: "color"}.get(typeof(v), "text")

	func read(name: String) -> Variant:
		var v: Variant = null
		if name.begins_with("User."):
			v = as_kept(name.trim_prefix("User."))
		elif to.exists(name.get_slice("#", 0)):
			v = load(name.get_slice("#", 0)).get(name.get_slice("#resource:", 1))
		return null if v == null else [kind(v), v]

	## As the scene has it, not as this review tries it.
	func as_kept(property: String) -> Variant:
		var other := (load(setup["asset"]) as PackedScene).instantiate()
		var v: Variant = other.get(property)
		other.free()
		return v

	func now(name: String, otherwise: Variant) -> Variant:
		return tried.get(name, read(name)[1] if read(name) else otherwise)

	func try_values(values: Dictionary) -> void:
		for name: String in values:
			if "#resource:" in name:
				var resource := load(name.get_slice("#", 0))
				var property := name.get_slice("#resource:", 1)
				if not name in tried:
					tried[name] = resource.get(property)
				resource.set(property, values[name])

	func restore() -> void:
		for name: String in tried:
			load(name.get_slice("#", 0)).set(name.get_slice("#resource:", 1), tried[name])
		tried = {}

	func write(_version: Variant, values: Dictionary, title: String) -> Dictionary:
		restore()
		return {"left": to.put(values, title), "where": "on the root of", "how": " Open the scene for it."}
