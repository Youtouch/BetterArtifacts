@tool
extends TabContainer
## The Review dock, for people without an agent: the notes that came back (click one to select what it's about, tick it,
## answer it), and a second tab that makes a review page from pictures of the scene. The plugin (plugin.gd) does what
## needs the editor: selecting, applying, taking pictures.

const Notes := preload("notes.gd")
const Bridge := preload("bridge.gd")
const FEEDBACK_END := ".feedback.json"
const LOOK_EVERY := 3.0
const KEEP_PAGES := 30

var plugin: EditorPlugin
## Where ReviewKit/ is; the tests put another folder here.
var home := ""

var _docs: Array = []
var _notes: Array = []
var _picks: Array = []
var _state := {"files": [], "answers": {}, "versions": [], "title": "", "question": "", "round": 1, "pages": {}}
var _fresh: Array = []  # feedback in ReviewKit/ that isn't open yet
var _read := {}  # path -> [when it was saved, its review and round, or "" for a file that is none]
var _at := -1
var _filling := false
var _next_look := 0.0
var _save_in := -1.0  # seconds until what was typed is saved

var _new_button: Button
var _summary: Label
var _pick_rows: VBoxContainer
var _hide_done: CheckBox
var _tree: Tree
var _detail: VBoxContainer
var _words: Label
var _about: Label
var _show_button: Button
var _done: CheckBox
var _answer: LineEdit
var _write_button: Button
var _status: Label
var _version_rows: VBoxContainer
var _view: OptionButton
var _title: LineEdit
var _question: LineEdit
var _round: SpinBox
var _make_button: Button
var _open_button: Button
var _send_status: Label


func _init() -> void:
	name = "Review"


func _ready() -> void:
	if home == "":
		home = ProjectSettings.globalize_path("res://").path_join("ReviewKit")
	_build_notes()
	_build_send()
	_read_state()
	_fill()
	_fill_versions()


func _exit_tree() -> void:
	if _save_in >= 0.0:
		_save_state()


func _process(delta: float) -> void:
	if _save_in >= 0.0:
		_save_in -= delta
		if _save_in < 0.0:
			_save_state()
	if not is_visible_in_tree():
		return
	_next_look -= delta
	if _next_look <= 0.0:
		_next_look = LOOK_EVERY
		look_for_new()


# =====================================================================================================
# Layout
# =====================================================================================================


func _page(title: String) -> VBoxContainer:
	var margin := MarginContainer.new()
	margin.name = title
	for side: String in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, _px(6))
	add_child(margin)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", _px(6))
	margin.add_child(box)
	return box


func _px(n: int) -> int:
	return roundi(n * EditorInterface.get_editor_scale())


func _button(parent: Node, text: String, tip: String, pressed: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.tooltip_text = tip
	b.pressed.connect(pressed)
	parent.add_child(b)
	return b


func _label(parent: Node, text := "") -> Label:
	var l := Label.new()
	l.text = text
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = _px(60)  # else a wrapping label asks for no width and all the height
	parent.add_child(l)
	return l


func _line(parent: Node, label: String, placeholder: String) -> LineEdit:
	if label != "":
		_label(parent, label)
	var e := LineEdit.new()
	e.placeholder_text = placeholder
	parent.add_child(e)
	return e


func _build_notes() -> void:
	var box := _page("Notes")
	_button(
		box, "Open feedback...", "The .feedback.json files reviewers sent you, one or several of the same round", _browse
	)
	_new_button = _button(box, "", "Feedback that came into the ReviewKit folder", func() -> void: open_files(_fresh))
	_new_button.hide()
	_summary = _label(box)
	_pick_rows = VBoxContainer.new()
	box.add_child(_pick_rows)
	_hide_done = CheckBox.new()
	_hide_done.text = "Hide the ones that are done"
	_hide_done.toggled.connect(func(_on: bool) -> void: _fill_tree())
	box.add_child(_hide_done)
	_tree = Tree.new()
	_tree.columns = 2
	_tree.hide_root = true
	_tree.select_mode = Tree.SELECT_ROW
	_tree.set_column_expand(0, true)
	_tree.set_column_expand(1, false)
	_tree.set_column_custom_minimum_width(1, _px(32))
	_tree.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_tree.custom_minimum_size.y = _px(120)
	_tree.item_selected.connect(_on_selected)
	_tree.item_edited.connect(_on_ticked)
	box.add_child(_tree)

	_detail = VBoxContainer.new()
	box.add_child(_detail)
	_words = _label(_detail)
	_about = _label(_detail)
	_about.modulate.a = 0.7
	_show_button = _button(_detail, "Show it", "Selects what this note is about", func() -> void: show_note(_at))
	_done = CheckBox.new()
	_done.text = "Done"
	_done.toggled.connect(func(_on: bool) -> void: _on_answered())
	_detail.add_child(_done)
	_answer = _line(_detail, "", "Answer, if you want to say something")
	_answer.text_changed.connect(func(_t: String) -> void: _on_answered())
	_write_button = _button(
		box, "Write replies", "Saves a reply file for each reviewer. They open it on their page to see your answers", _write
	)
	_status = _label(box)


func _build_send() -> void:
	var box := _page("Send to review")
	_label(box, "Take a picture, change something, take another. The first one is Today, the others are what you propose.")
	_view = OptionButton.new()
	_view.add_item("The scene as the game shows it")
	_view.add_item("What I see in the editor")
	_view.fit_to_longest_item = false
	box.add_child(_view)
	var row := HBoxContainer.new()
	box.add_child(row)
	_button(row, "Take a picture", "Adds the open scene, as it is now, as a version", take_picture)
	_button(row, "Add pictures...", "Adds picture files as versions", _browse_pictures)
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.custom_minimum_size.y = _px(120)
	box.add_child(scroll)
	_version_rows = VBoxContainer.new()
	_version_rows.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(_version_rows)
	_title = _line(box, "", "Title, like Health bar")
	_title.text_changed.connect(func(t: String) -> void: _keep("title", t))
	_question = _line(box, "", "What do you want to know?")
	_question.text_changed.connect(func(t: String) -> void: _keep("question", t))
	var round_row := HBoxContainer.new()
	box.add_child(round_row)
	var l := Label.new()
	l.text = "Round"
	round_row.add_child(l)
	_round = SpinBox.new()
	_round.min_value = 1
	_round.max_value = 999
	_round.value_changed.connect(func(v: float) -> void: _keep("round", int(v)))
	round_row.add_child(_round)
	row = HBoxContainer.new()
	box.add_child(row)
	_make_button = _button(
		row, "Make the page", "One HTML file with these versions. It opens in your browser; send it to anyone", make_page
	)
	_open_button = _button(
		row,
		"Show the file",
		"Opens the folder the page is in",
		func() -> void: OS.shell_show_in_file_manager(_open_button.get_meta("path"))
	)
	_open_button.hide()
	_send_status = _label(box)


# =====================================================================================================
# What is kept between sessions: ReviewKit/notes.json
# =====================================================================================================


func _read_state() -> void:
	var kept: Variant = null
	if FileAccess.file_exists(home.path_join("notes.json")):
		kept = JSON.parse_string(FileAccess.get_file_as_string(home.path_join("notes.json")))
	if kept is Dictionary:
		for k: String in _state:
			if typeof(kept.get(k)) == typeof(_state[k]) or (k == "round" and Notes.is_number(kept.get(k))):
				_state[k] = kept[k]
	_state.round = int(_state.round)
	_state.versions = _state.versions.filter(
		func(v: Variant) -> bool: return v is Dictionary and FileAccess.file_exists(str(v.get("file", "")))
	)
	_title.text = _state.title
	_question.text = _state.question
	_round.set_value_no_signal(_state.round)
	var files: Array = _state.files.filter(func(f: Variant) -> bool: return FileAccess.file_exists(str(f)))
	if not files.is_empty():
		var r := Notes.read_files(files)
		if r.has("docs"):
			_take_docs(r.docs)


func _keep(key: String, value: Variant) -> void:
	_state[key] = value
	_save_soon()


## Once the typing stops: the file knows where everything is in every picture, too much to write for each letter.
func _save_soon() -> void:
	_save_in = 0.5


func _save_state() -> void:
	_save_in = -1.0
	_write_file(home.path_join("notes.json"), JSON.stringify(_state, " ", false))


## Makes ReviewKit/ too, with the .gdignore that keeps Godot from importing what's in it. "" or what went wrong.
func _write_file(path: String, text: String) -> String:
	DirAccess.make_dir_recursive_absolute(path.get_base_dir())
	if not FileAccess.file_exists(home.path_join(".gdignore")):
		var g := FileAccess.open(home.path_join(".gdignore"), FileAccess.WRITE)
		if g:
			g.close()
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return "%s can't be saved: %s." % [path, error_string(FileAccess.get_open_error())]
	f.store_string(text)
	f.close()
	return ""


# =====================================================================================================
# Notes: opening
# =====================================================================================================


func _browse() -> void:
	_file_dialog("Open feedback", ["*.json;Feedback files"], open_files)


func _file_dialog(title: String, filters: Array, picked: Callable) -> void:
	var d := EditorFileDialog.new()
	d.file_mode = EditorFileDialog.FILE_MODE_OPEN_FILES
	d.access = EditorFileDialog.ACCESS_FILESYSTEM
	d.title = title
	d.display_mode = EditorFileDialog.DISPLAY_LIST  # as thumbnails, the long names all look the same
	for f: String in filters:
		d.add_filter(f.get_slice(";", 0), f.get_slice(";", 1))
	var downloads := OS.get_system_dir(OS.SYSTEM_DIR_DOWNLOADS)
	if downloads != "":
		d.current_dir = downloads
	d.files_selected.connect(
		func(paths: PackedStringArray) -> void:
			d.queue_free()
			picked.call(Array(paths))
	)
	d.canceled.connect(d.queue_free)
	EditorInterface.get_base_control().add_child(d)
	d.popup_centered_ratio(0.6)


## Every sent feedback file in ReviewKit/ that isn't in the list yet, of the round that came last.
func look_for_new() -> void:
	var found := []
	_find_feedback(home, 3, found)
	var known: Dictionary = {}
	for f: String in _state.files:
		known[f] = true
	var newest := {}
	var by_round := {}
	for path: String in found:
		if known.has(path):
			continue
		var when := FileAccess.get_modified_time(path)
		if _read.get(path, [0, ""])[0] != when:  # once: they can be big, and this runs often
			var r := Notes.feedback_of(FileAccess.get_file_as_string(path), path.get_file())
			var skip: bool = r.has("why") or r.doc.get("status") == "draft"
			_read[path] = [when, "" if skip else "%s r%d" % [r.doc.review, Notes.round_of(r.doc)]]
		var key: String = _read[path][1]
		if key == "":
			continue
		if not by_round.has(key):
			by_round[key] = {"files": [], "when": 0}
		by_round[key].files.append(path)
		by_round[key].when = maxi(by_round[key].when, when)
		if newest.is_empty() or by_round[key].when >= newest.when:
			newest = by_round[key]
	_fresh = newest.get("files", [])
	_new_button.visible = not _fresh.is_empty()
	_new_button.text = "Open the new feedback (%d file%s)" % [_fresh.size(), "" if _fresh.size() == 1 else "s"]


func _find_feedback(dir: String, depth: int, out: Array) -> void:
	if not DirAccess.dir_exists_absolute(dir):
		return
	var in_db := dir.ends_with("/db/feedback")  # what tools/serve.mjs saves has shorter names
	for f in DirAccess.get_files_at(dir):
		if f.ends_with(FEEDBACK_END) or (in_db and f.ends_with(".json")):
			out.append(dir.path_join(f))
	if depth > 0:
		for d in DirAccess.get_directories_at(dir):
			_find_feedback(dir.path_join(d), depth - 1, out)


## Files of the round that is open join it, so one reviewer after another can be added; another round takes its place.
func open_files(paths: Array) -> void:
	paths = paths.duplicate()
	var r := Notes.read_files(paths)
	if r.has("docs") and not _docs.is_empty():
		var now: Dictionary = _docs[0]
		if r.docs[0].review == now.review and Notes.round_of(r.docs[0]) == Notes.round_of(now):
			var before: Array = _state.files.filter(
				func(f: String) -> bool: return not (f in paths) and FileAccess.file_exists(f)
			)
			var both := Notes.read_files(before + paths)
			# not for a merged file and one it doesn't have: what you opened now takes the place of the rest
			if both.has("docs"):
				paths = before + paths
				r = both
	if r.has("why"):
		_status.text = r.why
		return
	_state.files = paths
	_status.text = ""
	_take_docs(r.docs)
	# the next page you make is the round after the one these notes are about
	if Notes.review_id(_state.title) == str(_docs[0].review) and _state.round == Notes.round_of(_docs[0]):
		_state.round += 1
		_round.set_value_no_signal(_state.round)
	_save_state()
	_fill()
	look_for_new()


func _take_docs(docs: Array) -> void:
	_docs = docs
	_notes = Notes.notes_of(docs)
	_picks = Notes.picks_of(docs)
	_at = -1
	var page: Dictionary = _state.pages.get("%s r%d" % [docs[0].review, Notes.round_of(docs[0])], {})
	for n: Dictionary in _notes:
		n.key = Notes.key_of(docs, n)
		if n.place == "" and not page.is_empty() and n.option != "":
			# a picture this panel took: it kept where each thing was
			var f: Dictionary = docs[n.doc].options[n.option]
			n.place = Notes.thing_at(page, str(f.get("from", n.option)), n.at)


# =====================================================================================================
# Notes: the list
# =====================================================================================================


func _is_done(n: Dictionary) -> bool:
	return _state.answers.get(n.key, {}).get("done", n.resolved)


func _fill() -> void:
	var some := not _docs.is_empty()
	for c: Control in [_summary, _pick_rows, _hide_done, _tree, _write_button]:
		c.visible = some
	if not some:
		_detail.hide()
		_status.text = (
			"When a reviewer presses Send on a review page, they get a feedback file. Open it here."
			+ "\n\nNo page yet? Make one under Send to review."
		)
		return
	var d: Dictionary = _docs[0]
	var who := PackedStringArray()
	for x: Dictionary in _docs:
		for person: Variant in x.get("reviewers", [x.get("reviewer")]):
			if Notes.one_line(person) != "" and not (Notes.one_line(person) in who):
				who.append(Notes.one_line(person))
	var title := Notes.one_line(d.get("title"))
	_summary.text = (
		"%s, round %d%s. %d note%s."
		% [
			title if title != "" else d.review,
			Notes.round_of(d),
			", from " + ", ".join(who) if not who.is_empty() else "",
			_notes.size(),
			"" if _notes.size() == 1 else "s"
		]
	)
	for c in _pick_rows.get_children():
		_pick_rows.remove_child(c)
		c.queue_free()
	for p: Dictionary in _picks:
		var row := HBoxContainer.new()
		_pick_rows.add_child(row)
		var l := _label(row, "%s: %s" % ["%s picked" % p.who if p.who != "" else "Picked", p.label])
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		if p.values:
			_button(row, "Apply...", "Shows what would change in the project, then writes it", apply_pick.bind(p))
	_fill_tree()


func _dot(color: Color) -> Texture2D:
	var px := _px(10)
	var img := Image.create(px, px, false, Image.FORMAT_RGBA8)
	var c := (px - 1) / 2.0
	for y in px:
		for x in px:
			var edge := clampf(px / 2.0 - Vector2(x - c, y - c).length(), 0.0, 1.0)
			img.set_pixel(x, y, Color(color, edge))
	return ImageTexture.create_from_image(img)


func _fill_tree() -> void:
	_filling = true
	_tree.clear()
	var root := _tree.create_item()
	var groups := {}
	var dots := {}
	var several := _notes.any(func(n: Dictionary) -> bool: return n.who != _notes[0].who)
	for i in _notes.size():
		var n: Dictionary = _notes[i]
		if _hide_done.button_pressed and _is_done(n):
			continue
		if not groups.has(n.option):
			var g := _tree.create_item(root)
			g.set_text(0, "On %s" % n.label if n.option != "" else "On the whole round")
			g.set_selectable(0, false)
			g.set_selectable(1, false)
			groups[n.option] = g
		if not dots.has(n.meaning):
			dots[n.meaning] = _dot(Notes.RGB[n.meaning])
		var item := _tree.create_item(groups[n.option])
		item.set_icon(0, dots[n.meaning])
		# the words first: a dock is narrow, and a name in front leaves no room for them
		var who: String = " · " + n.who if several and n.who != "" else ""
		item.set_text(0, "%s%s%s" % [n.title, " (%s priority)" % n.priority if n.priority else "", who])
		item.set_tooltip_text(0, "%s: %s" % [n.who, n.title] if n.who != "" else n.title)
		item.set_cell_mode(1, TreeItem.CELL_MODE_CHECK)
		item.set_editable(1, true)
		item.set_checked(1, _is_done(n))
		item.set_tooltip_text(1, "Done")
		item.set_metadata(0, i)
		if i == _at:
			item.select(0)
	_filling = false
	_fill_detail()


func _fill_detail() -> void:
	_detail.visible = _at >= 0
	if _at < 0:
		return
	var n: Dictionary = _notes[_at]
	var facts := PackedStringArray([Notes.WORDS[n.meaning]])
	if n.priority != "":
		facts.append(n.priority + " priority")
	facts.append_array(PackedStringArray(n.tags))
	if n.time != "":
		facts.append("at " + n.time)
	if not n.also.is_empty():
		var labels: Array = n.also.map(func(o: String) -> String: return Notes.label_of(_docs[n.doc], o))
		facts.append("also on " + ", ".join(PackedStringArray(labels)))
	var lines := PackedStringArray([n.title, ", ".join(facts) + (". From %s." % n.who if n.who != "" else ".")])
	for r: Array in n.replies:
		lines.append("%s: %s" % [r[0] if r[0] != "" else "Reply", r[1]])
	_words.text = "\n".join(lines)
	_about.text = Bridge.dec_path(n.place) if n.place != "" else "This note doesn't say what in the project it's about."
	_show_button.visible = n.place != ""
	_filling = true
	_done.button_pressed = _is_done(n)
	var kept: String = _state.answers.get(n.key, {}).get("text", "")
	if _answer.text != kept:
		_answer.text = kept
	_filling = false


func _on_selected() -> void:
	var item := _tree.get_selected()
	if _filling or item == null or item.get_metadata(0) == null:
		return
	_at = item.get_metadata(0)
	_fill_detail()
	if _notes[_at].place != "":
		show_note(_at)


func show_note(i: int) -> void:
	var why: String = plugin.show_place(_notes[i].place)
	_status.text = why


func _on_ticked() -> void:
	var item := _tree.get_edited()
	if _filling or item == null or item.get_metadata(0) == null:
		return
	var i: int = item.get_metadata(0)
	var kept: Dictionary = _state.answers.get(_notes[i].key, {})
	_answered(i, item.is_checked(1), kept.get("text", ""))


func _on_answered() -> void:
	if not _filling and _at >= 0:
		_answered(_at, _done.button_pressed, _answer.text)


func _answered(i: int, done: bool, text: String) -> void:
	_state.answers[_notes[i].key] = {"done": done, "text": text}
	_save_soon()
	if i == _at:
		_filling = true
		_done.button_pressed = done
		_filling = false
	if _hide_done.button_pressed and done:
		_fill_tree.call_deferred()  # not while the tree is still handling the click
		return
	for g in _tree.get_root().get_children():
		for item in g.get_children():
			if item.get_metadata(0) == i:
				item.set_checked(1, done)


func _write() -> void:
	var answers := []
	for n: Dictionary in _notes:
		var a: Dictionary = _state.answers.get(n.key, {})
		answers.append([n, Notes.answer_of(a.get("done", false), a.get("text", ""))])
	var replies := Notes.reply_docs(_docs, answers)
	if replies.is_empty():
		_status.text = "Tick a note as done or write an answer first."
		return
	var folder := home.path_join("replies")
	for r: Dictionary in replies:
		var why := _write_file(folder.path_join(r.name), JSON.stringify(r.doc, " ", false))
		if why != "":
			_status.text = why
			return
	_status.text = (
		(
			"%s in ReviewKit/replies. Send %s: they drop it on their review page (or use its ··· menu, "
			+ "Open a feedback file) and see your answers."
		)
		% [
			replies[0].name if replies.size() == 1 else "%d reply files" % replies.size(),
			"it back" if replies.size() == 1 else "each reviewer theirs"
		]
	)
	if DisplayServer.get_name() != "headless":
		OS.shell_show_in_file_manager(folder.path_join(replies[0].name))


# =====================================================================================================
# Notes: applying the pick
# =====================================================================================================


func apply_pick(pick: Dictionary) -> void:
	var parsed := Bridge.feedback_values(_docs[pick.doc])
	var changes: Array = plugin.preview_values(parsed.values)
	for t: String in parsed.loose:
		changes.append({"src": t, "why": "the page didn't say where this value lives"})
	var some := changes.any(func(c: Dictionary) -> bool: return not c.has("why") and c.was != c.now)
	var d := ConfirmationDialog.new()
	d.name = "ApplyThePick"
	d.title = "Apply %s" % pick.label
	d.ok_button_text = "Apply"
	d.get_ok_button().disabled = not some
	var box := VBoxContainer.new()
	d.add_child(box)
	var l := _label(
		box, "This changes the files below and saves them. Edit > Undo takes it back." if some else "Nothing would change."
	)
	l.custom_minimum_size.x = _px(560)
	var list := Tree.new()
	list.columns = 3
	list.hide_root = true
	list.column_titles_visible = true
	for i in 3:
		list.set_column_title(i, ["Value", "Now", "Becomes"][i])
		list.set_column_expand_ratio(i, [3, 1, 1][i])
	list.custom_minimum_size = Vector2(_px(560), _px(260))
	list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	box.add_child(list)
	var root := list.create_item()
	for c: Dictionary in changes:
		var item := list.create_item(root)
		var src := Bridge.dec_path(c.src)
		item.set_text(0, src.get_slice("#", 0).get_file() + src.substr(src.get_slice("#", 0).length()))
		item.set_tooltip_text(0, src)
		item.set_text(1, c.why if c.has("why") else c.was)
		item.set_text(2, "left as it is" if c.has("why") or c.was == c.now else c.now)
		item.set_tooltip_text(1, c.get("why", ""))
	d.confirmed.connect(
		func() -> void:
			d.queue_free()
			_apply(pick)
	)
	d.canceled.connect(d.queue_free)
	EditorInterface.get_base_control().add_child(d)
	d.popup_centered()


func _apply(pick: Dictionary) -> void:
	var r: Dictionary = await plugin.run_command({"cmd": "apply", "feedback": _docs[pick.doc], "confirm": false})
	if not r.ok:
		_status.text = r.error
		return
	var n: int = r.applied.size()
	_status.text = "%s is in the project: %d value%s changed." % [pick.label, n, "" if n == 1 else "s"]
	if not r.skipped.is_empty():
		_status.text += " %d left as they were:" % r.skipped.size()
		for s: Dictionary in r.skipped:
			_status.text += "\n%s: %s" % [Bridge.dec_path(str(s.get("src", s.get("token", "")))), s.why]


# =====================================================================================================
# Send to review
# =====================================================================================================


func _browse_pictures() -> void:
	_file_dialog("Add pictures", ["*.png, *.jpg, *.jpeg, *.webp;Pictures"], add_pictures)


func add_pictures(paths: Array) -> void:
	for path: String in paths:
		var img := Image.load_from_file(path)
		if img == null or img.is_empty():
			_send_status.text = "%s can't be read as a picture." % path.get_file()
			return
		_add_version(path.get_file().get_basename(), {"file": path, "size": [img.get_width(), img.get_height()]})
	_send_status.text = ""


func _add_version(version_name: String, more: Dictionary) -> void:
	var v := {"name": "Today" if _state.versions.is_empty() else version_name, "scene": "", "parts": {}}
	v.merge(more, true)
	_state.versions.append(v)
	if _title.text == "" and v.scene != "":
		_title.text = str(v.scene).get_file().get_basename().capitalize()
		_state.title = _title.text
	_save_state()
	_fill_versions()


func take_picture() -> void:
	_send_status.text = "Taking a picture..."
	DirAccess.make_dir_recursive_absolute(home.path_join("versions"))
	_write_file(home.path_join(".gdignore"), "")
	var id := Time.get_datetime_string_from_system().replace(":", "").replace("-", "").replace("T", "-")
	while FileAccess.file_exists(home.path_join("versions/%s.png" % id)):
		id += "b"
	var r: Dictionary = await plugin.take_picture(home.path_join("versions"), id, _view.selected == 1)
	_send_status.text = r.get("error", "")
	if r.ok:
		_add_version("Version %d" % (_state.versions.size() + 1), r.version)


func _fill_versions() -> void:
	for c in _version_rows.get_children():
		_version_rows.remove_child(c)
		c.queue_free()
	for i: int in _state.versions.size():
		var v: Dictionary = _state.versions[i]
		var row := HBoxContainer.new()
		_version_rows.add_child(row)
		var pic := TextureRect.new()
		pic.custom_minimum_size = Vector2(_px(80), _px(45))
		pic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		pic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		var img := Image.load_from_file(str(v.file))
		if img != null and not img.is_empty():
			var k := minf(1.0, minf(_px(160) / float(img.get_width()), _px(90) / float(img.get_height())))
			img.resize(maxi(1, int(img.get_width() * k)), maxi(1, int(img.get_height() * k)))
			pic.texture = ImageTexture.create_from_image(img)
		row.add_child(pic)
		var edit := LineEdit.new()
		edit.text = v.name
		edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		edit.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		edit.text_changed.connect(
			func(t: String) -> void:
				v.name = t
				_save_soon()
		)
		row.add_child(edit)
		if i > 0:
			var up := _button(row, "↑", "Moves it up. The first one is Today", _move_up.bind(i))
			up.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		var off := _button(row, "×", "Takes it off the list. The picture stays in its folder", _remove.bind(i))
		off.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_make_button.disabled = _state.versions.is_empty()


func _move_up(i: int) -> void:
	var v: Dictionary = _state.versions.pop_at(i)
	_state.versions.insert(i - 1, v)
	_save_state()
	_fill_versions()


func _remove(i: int) -> void:
	_state.versions.remove_at(i)
	_save_state()
	_fill_versions()


## template.html comes with the downloaded add-on; a copy from the repository doesn't have it.
func _template() -> String:
	for path: String in ["res://addons/betterartifacts/template.html", home.path_join("template.html")]:
		if FileAccess.file_exists(path):
			return FileAccess.get_file_as_string(path)
	return ""


func make_page() -> void:
	var template := _template()
	if template == "":
		_send_status.text = (
			"The empty review page (template.html) isn't in addons/betterartifacts. Install the add-on from its download,"
			+ " or run review.mjs doctor --fix."
		)
		return
	var title := _title.text.strip_edges()
	if title == "":
		title = str(ProjectSettings.get_setting("application/config/name", "Review"))
	var size := Vector2i(1, 1)
	for v: Dictionary in _state.versions:
		if v.size[0] * v.size[1] > size.x * size.y:
			size = Vector2i(int(v.size[0]), int(v.size[1]))
	var versions: Array = _state.versions.map(
		func(v: Dictionary) -> Dictionary:
			return {"name": v.name if v.name.strip_edges() != "" else "Untitled", "file": v.file}
	)
	var made := Notes.image_review(title, _question.text.strip_edges(), versions, size, _state.round)
	var r := Notes.page_html(template, made.spec, made.files)
	if r.has("why"):
		_send_status.text = r.why
		return
	var path := home.path_join("pages/%s-r%d.html" % [made.spec.review, _state.round])
	var why := _write_file(path, r.html)
	if why != "":
		_send_status.text = why
		return
	var shots := {}
	for i: int in _state.versions.size():
		var v: Dictionary = _state.versions[i]
		shots[made.spec.options[i].id] = {"scene": v.scene, "size": v.size, "parts": v.parts}
	_state.title = title
	_title.text = title
	var key := "%s r%d" % [made.spec.review, _state.round]
	_state.pages.erase(key)  # so the newest page is the last one
	_state.pages[key] = {"stage": [size.x, size.y], "options": shots}
	while _state.pages.size() > KEEP_PAGES:
		_state.pages.erase(_state.pages.keys()[0])
	_save_state()
	_open_button.set_meta("path", path)
	_open_button.show()
	_send_status.text = (
		"%s is ready (%.1f MB). Send that file to anyone; they send a feedback file back."
		% [path.get_file(), FileAccess.get_file_as_bytes(path).size() / 1000000.0]
	)
	if DisplayServer.get_name() != "headless":
		# Linux and Windows take a path with spaces, accents or a # in it as it is; macOS wants an address
		OS.shell_open("file://" + path if OS.get_name() == "macOS" else path)
