@tool
extends EditorPlugin
## The line to the review process (engines/window/review_kit_core/wire.py): takes one JSON a line, asks driver.gd
## and answers.
## It does nothing unless the test started this editor.

const Driver := preload("driver.gd")

var line := StreamPeerTCP.new()
var rest := PackedByteArray()
var driver: Driver
var greeted := false
var busy := false


func _enter_tree() -> void:
	var port := OS.get_environment("RK_ENGINE_PORT")
	set_process(port != "")
	if port != "":
		driver = Driver.new(self)
		line.connect_to_host("127.0.0.1", int(port))


func _process(_delta: float) -> void:
	line.poll()
	if (
		line.get_status() == StreamPeerTCP.STATUS_ERROR
		or (greeted and line.get_status() == StreamPeerTCP.STATUS_NONE)
	):
		get_tree().quit()
	if line.get_status() != StreamPeerTCP.STATUS_CONNECTED or EditorInterface.get_resource_filesystem().is_scanning():
		return
	if not greeted:
		if EditorInterface.get_edited_scene_root() == null:
			EditorInterface.open_scene_from_path("res://main.tscn")
			return
		greeted = true
		say(driver.hello().merged({"hello": 1, "key": OS.get_environment("RK_ENGINE_KEY")}))
	if line.get_available_bytes() > 0:
		rest.append_array(line.get_data(line.get_available_bytes())[1])
	if busy:  # a question on screen runs the editor's loop inside this one
		return
	busy = true
	while rest.has(10):
		var at := rest.find(10)
		var call: Dictionary = JSON.parse_string(rest.slice(0, at).get_string_from_utf8())
		rest = rest.slice(at + 1)
		answer(call)
	busy = false


func answer(call: Dictionary) -> void:
	var out: Variant = driver.take(
		call["do"], int(call["on"]) if call["on"] != null else 0, call["with"], int(call["n"])
	)
	var reply := {"n": int(call["n"])}
	if driver.problem != "":
		reply["problem"] = driver.problem
	else:
		reply["out"] = out
	say(reply)


func say(what: Dictionary) -> void:
	line.put_data((JSON.stringify(what) + "\n").to_utf8_buffer())
