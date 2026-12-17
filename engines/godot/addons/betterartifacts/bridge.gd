@tool
extends RefCounted
## BetterArtifacts review kit, Godot side: the parts that need no editor (tokens, values, feedback parsing).
##
## A value's address is `<file>#<target>:<property>`, the same as `tools/godot.mjs` writes and `review.mjs apply`
## reads: the file is relative to res://, the target is a node path in a scene (`.` for the root, `HUD/Health`),
## a sub-resource id (`StyleBoxFlat_1`), or `resource` for a .tres file's own properties. Spaces are written %20.

const MAX_TOKENS := 40
const TYPES := [TYPE_BOOL, TYPE_INT, TYPE_FLOAT, TYPE_COLOR, TYPE_STRING, TYPE_STRING_NAME]

static var _defaults := {}  # class -> {property: default}, for Godot 4.2 (see default_value)

# ---------- names and paths ----------


static func enc_path(p: String) -> String:
	return p.replace("%", "%25").replace(" ", "%20")


static func dec_path(p: String) -> String:
	return p.replace("%20", " ").replace("%25", "%")


## "Health/Label font_color" -> "health-label-font-color" (as tools/godot.mjs names tokens).
static func kebab(s: String) -> String:
	var out := ""
	var dash := false
	for c: String in s.to_lower():
		if (c >= "a" and c <= "z") or (c >= "0" and c <= "9"):
			out += c
			dash = false
		elif not dash and out != "":
			out += "-"
			dash = true
	return out.trim_suffix("-")


## "ui/hud.tscn#Health/Label:text" -> {file, target, key}; {} when it isn't a Godot address.
static func split_src(src: String) -> Dictionary:
	var hash := src.find("#")
	if hash < 1:
		return {}
	var field := dec_path(src.substr(hash + 1))
	var colon := field.rfind(":")
	if colon < 1:
		return {}
	return {
		"file": dec_path(src.left(hash)).trim_prefix("res://"),
		"target": field.left(colon),
		"key": field.substr(colon + 1)
	}


# ---------- values ----------


## A number as the page writes it: at most 4 decimals, no trailing ".0".
static func num(v: float) -> String:
	var r := snappedf(v, 0.0001)
	if r == floorf(r) and absf(r) < 1e15:
		return str(int(r))
	return String.num(r, 4)


## A property value as the text the page uses.
static func text_of(value: Variant) -> String:
	match typeof(value):
		TYPE_BOOL:
			return "true" if value else "false"
		TYPE_COLOR:
			var c: Color = value
			return "#" + c.to_html(c.a < 1.0)
		TYPE_INT:
			return str(value)
		TYPE_FLOAT:
			return num(value)
	return str(value)


## "Left,Center,Right" or "Low:1,High:5" -> [["Left", 0], ["Center", 1], ...]
static func enum_items(hint_string: String) -> Array:
	var out := []
	var next := 0
	for part: String in hint_string.split(","):
		var kv := part.split(":")
		var label := kv[0].strip_edges()
		if label == "":
			continue
		var val := next
		if kv.size() > 1 and kv[1].strip_edges().is_valid_int():
			val = kv[1].strip_edges().to_int()
		out.append([label, val])
		next = val + 1
	return out


static func _loose(s: String) -> String:
	return s.replace(" ", "").replace("_", "").replace("-", "").to_lower()


## The token spec for a value ("0..100/1 =40", "bool =true", "color =#ff0000", "a|b|c =b"), or "" when the page
## can't tweak it.
static func spec_for(value: Variant, info: Dictionary) -> String:
	var hint: int = info.get("hint", PROPERTY_HINT_NONE)
	var hint_string: String = info.get("hint_string", "")
	match typeof(value):
		TYPE_BOOL:
			return "bool =" + text_of(value)
		TYPE_COLOR:
			return "color =" + text_of(value)
		TYPE_STRING, TYPE_STRING_NAME:
			var t := String(value)
			if hint == PROPERTY_HINT_ENUM:
				var names := []
				for n in hint_string.split(","):
					if n.strip_edges() != "":
						names.append(n.strip_edges().replace(" ", "_"))
				if names.size() >= 2 and t.replace(" ", "_") in names:
					return "|".join(names) + " =" + t.replace(" ", "_")
			if (
				t.length() > 60
				or t.contains("\n")
				or t.contains("_")
				or (
					hint != PROPERTY_HINT_NONE
					and hint != PROPERTY_HINT_PLACEHOLDER_TEXT
					and hint != PROPERTY_HINT_MULTILINE_TEXT
				)
			):
				return ""
			return "text =" + (t.replace(" ", "_") if t != "" else "_")
		TYPE_INT, TYPE_FLOAT:
			var is_int := typeof(value) == TYPE_INT
			if is_int and hint == PROPERTY_HINT_ENUM:
				var items := enum_items(hint_string)
				var names := []
				var current := ""
				for it in items:
					names.append(String(it[0]).replace(" ", "_"))
					if it[1] == value:
						current = String(it[0]).replace(" ", "_")
				if names.size() >= 2 and current != "":
					return "|".join(names) + " =" + current
				return ""
			if (
				is_int and hint == PROPERTY_HINT_FLAGS
				or hint == PROPERTY_HINT_LAYERS_2D_PHYSICS
				or hint == PROPERTY_HINT_LAYERS_3D_PHYSICS
				or hint == PROPERTY_HINT_LAYERS_2D_RENDER
				or hint == PROPERTY_HINT_LAYERS_3D_RENDER
			):
				return ""
			var x := float(value)
			if hint == PROPERTY_HINT_RANGE:
				var parts := hint_string.split(",")
				if parts.size() >= 2 and parts[0].is_valid_float() and parts[1].is_valid_float():
					var lo := minf(parts[0].to_float(), x)
					var hi := maxf(parts[1].to_float(), x)
					var step := 1.0 if is_int else 0.0
					if parts.size() >= 3 and parts[2].strip_edges().is_valid_float():
						step = parts[2].strip_edges().to_float()
					if step > 0.0:
						return "%s..%s/%s =%s" % [num(lo), num(hi), num(step), num(x)]
					return "%s..%s =%s" % [num(lo), num(hi), num(x)]
			var lo2 := minf(0.0, x * 2.0)
			var hi2 := maxf(10.0 if is_int else 1.0, absf(x) * 3.0)
			var span := hi2 - lo2
			var step2 := 1.0 if is_int else (0.01 if span <= 2.0 else (0.1 if span <= 20.0 else 1.0))
			return "%s..%s/%s =%s" % [num(lo2), num(roundf(hi2) if is_int else hi2), num(step2), num(x)]
	return ""


## The page sends every value as text: turn it into the type the property has now. Returns [true, value] or
## [false, why].
static func convert_value(text: String, current: Variant, info: Dictionary) -> Array:
	var hint: int = info.get("hint", PROPERTY_HINT_NONE)
	match typeof(current):
		TYPE_BOOL:
			if text in ["true", "false", "1", "0"]:
				return [true, text == "true" or text == "1"]
		TYPE_INT:
			if hint == PROPERTY_HINT_ENUM:
				for it in enum_items(info.get("hint_string", "")):
					if _loose(String(it[0])) == _loose(text):
						return [true, int(it[1])]
			if text.is_valid_float():
				return [true, int(roundf(text.to_float()))]
		TYPE_FLOAT:
			if text.is_valid_float():
				return [true, text.to_float()]
		TYPE_COLOR:
			var h := text.strip_edges().trim_prefix("#")
			if (h.length() == 6 or h.length() == 8) and h.is_valid_hex_number(false):
				var c := Color.html(h)
				if h.length() == 6:
					c.a = (current as Color).a  # the page picks rgb only: keep the alpha the value has
				return [true, c]
		TYPE_STRING:
			if hint == PROPERTY_HINT_ENUM:
				for n in String(info.get("hint_string", "")).split(","):
					if _loose(n) == _loose(text):
						return [true, n.strip_edges()]
			return [true, text]
		TYPE_STRING_NAME:
			return [true, StringName(text)]
	return [false, '"%s" doesn\'t fit a %s' % [text, type_string(typeof(current))]]


# ---------- export ----------


## The properties of obj worth reviewing: shown in the Inspector, saved, of a type the page can tweak, and either a
## script variable (@export) or changed from the engine's default.
static func candidates(obj: Object) -> Array:
	var out := []
	for info in obj.get_property_list():
		var usage: int = info.get("usage", 0)
		if not (usage & PROPERTY_USAGE_EDITOR) or not (usage & PROPERTY_USAGE_STORAGE):
			continue
		if not (info.get("type", TYPE_NIL) in TYPES):
			continue
		var name: String = info.get("name", "")
		if name.begins_with("metadata/") or name == "script" or name.begins_with("_"):
			continue
		if usage & PROPERTY_USAGE_SCRIPT_VARIABLE:
			out.append(info)
			continue
		var def: Variant = default_value(obj.get_class(), name)
		if def != null and typeof(def) == typeof(obj.get(name)) and def == obj.get(name):
			continue
		out.append(info)
	return out


## The engine's default for a property of a built-in class. ClassDB has it from Godot 4.3; on 4.2 a fresh object of
## the class is asked, once per class.
static func default_value(cls: String, prop: String) -> Variant:
	if ClassDB.has_method("class_get_property_default_value"):
		return ClassDB.call("class_get_property_default_value", cls, prop)
	if not _defaults.has(cls):
		var values := {}
		if ClassDB.can_instantiate(cls):
			var fresh: Object = ClassDB.instantiate(cls)
			for info in fresh.get_property_list():
				var n: String = info.get("name", "")
				if typeof(fresh.get(n)) in TYPES:
					values[n] = fresh.get(n)
			if not (fresh is RefCounted):
				fresh.free()
		_defaults[cls] = values
	return _defaults[cls].get(prop)


static func find_property(obj: Object, key: String) -> Dictionary:
	var loose := {}
	for info in obj.get_property_list():
		if info.get("name", "") == key:
			return info
		if loose.is_empty() and _loose(info.get("name", "")) == _loose(key):
			loose = info
	return loose


## Tokens for one object: {name: "spec @Group ~file#target:key"}. fields: property names to take (all candidates
## when empty). Names already in `into` get a "-2" suffix, as tools/godot.mjs does.
static func export_tokens(
	obj: Object, rel: String, target: String, fields: Array = [], prefix := "", group := "", into := {}
) -> Dictionary:
	var infos := []
	if fields.is_empty():
		infos = candidates(obj)
	else:
		for f in fields:
			var info := find_property(obj, String(f))
			if not info.is_empty():
				infos.append(info)
	var root := target == "." or target == "resource"
	var g := group if group != "" else ("" if root else target.get_file())
	for info in infos:
		if into.size() >= MAX_TOKENS:
			break
		var key: String = info.get("name", "")
		var spec := spec_for(obj.get(key), info)
		if spec == "":
			continue
		var name := prefix + kebab(("" if root else target.get_file() + "-") + key.get_file())
		while into.has(name):
			name += "-2"
		var at := (" @" + g.replace(" ", "_")) if g != "" else ""
		into[name] = "%s%s ~%s" % [spec, at, enc_path("%s#%s:%s" % [rel, target, key])]
	return into


## Tokens as one JSON object, one token per line, ready to paste into review.json's "tokens".
static func tokens_text(tokens: Dictionary) -> String:
	var lines := []
	for k in tokens:
		lines.append("  %s: %s" % [JSON.stringify(k), JSON.stringify(tokens[k])])
	return "{\n" + ",\n".join(lines) + "\n}"


# ---------- feedback ----------


## Puts one picked value in values. A field given two different values keeps the later one, and twice names it.
static func put_value(values: Dictionary, twice: Array, src: String, value: String) -> void:
	if values.has(src) and str(values[src]) != value:
		twice.append("%s (%s then %s)" % [src.get_file(), values[src], value])
	values[src] = value


## The digest's APPLY line -> {review, option, values: {src: value}, loose: ["token=value", ...], twice: [...]}.
## "APPLY b: ui/hud.tscn#Health:modulate=#ff0000; #Health/Label:text=HP" - an entry that starts with "#" is in the
## file of the entry before it.
static func parse_apply_line(text: String) -> Dictionary:
	var result := {"review": "", "option": "", "values": {}, "loose": [], "twice": []}
	var apply := ""
	for raw_line: String in text.split("\n"):
		var line := raw_line.strip_edges()
		if line.begins_with("REVIEW ") and result.review == "":
			var parts := line.split(" ", false)
			if parts.size() > 1:
				result.review = parts[1]
		elif line.begins_with("APPLY ") and apply == "":
			apply = line
	var colon := apply.find(": ")
	if colon < 0:
		return result
	result.option = apply.substr(6, colon - 6).strip_edges()
	var file := ""
	for entry: String in apply.substr(colon + 2).split("; "):
		var eq := entry.find("=")
		if eq < 1:
			continue
		var key := entry.left(eq)
		var value := entry.substr(eq + 1)
		if (key.begins_with("#") or key.begins_with(".")) and file != "":
			key = file + ("#" + key.substr(1) if key.begins_with(".") else key)
		var hash := key.find("#")
		if hash > 0:
			file = key.left(hash)
			put_value(result.values, result.twice, key, value)
		else:
			result.loose.append(entry)
	return result


## Any form of feedback (the feedback JSON as text or Dictionary, its "apply" block, or the digest text) ->
## {review, option, values, loose}.
static func feedback_values(feedback: Variant) -> Dictionary:
	if typeof(feedback) == TYPE_STRING:
		var text := String(feedback).strip_edges()
		var parsed: Variant = JSON.parse_string(text) if text.begins_with("{") else null
		if typeof(parsed) != TYPE_DICTIONARY:
			return parse_apply_line(text)
		feedback = parsed
	if typeof(feedback) != TYPE_DICTIONARY:
		return {"review": "", "option": "", "values": {}, "loose": [], "twice": []}
	var fb: Dictionary = feedback
	var block: Dictionary = {}
	if fb.get("apply") is Dictionary:
		block = fb.apply
	elif fb.has("set"):
		block = fb
	var values := {}
	var loose := []
	var twice := []
	for item in block.get("set", []):
		if not (item is Dictionary):
			continue
		if String(item.get("src", "")) != "":
			put_value(values, twice, String(item.src), text_of(item.get("value", "")))
		else:
			loose.append("%s=%s" % [item.get("token", "?"), text_of(item.get("value", ""))])
	if values.is_empty() and typeof(fb.get("digest")) == TYPE_STRING:
		return parse_apply_line(fb.digest)
	return {
		"review": str(fb.get("review", "")),
		"option": str(block.get("option", "")),
		"values": values,
		"loose": loose,
		"twice": twice
	}
