extends Control
## The add-on's demo: a health bar that pulses when health is low.
## Its values are what the demo review changes.

@export_range(1, 500) var max_health := 100
@export_range(0, 500) var health := 72
@export_range(0.0, 1.0, 0.05) var warn_below := 0.3
@export_range(0.0, 10.0, 0.1) var pulse_speed := 2.0

var _time := 0.0
var _full := 0.0

@onready var _bar: ColorRect = $Health/Bar
@onready var _label: Label = $Health/Label


func _ready() -> void:
	_full = _bar.size.x


func _process(delta: float) -> void:
	_time += delta
	var share := clampf(float(health) / float(max_health), 0.0, 1.0)
	_bar.size.x = _full * share
	_label.text = "%d HP" % health
	_bar.modulate.a = 0.55 + 0.45 * absf(sin(_time * pulse_speed * PI)) if share < warn_below else 1.0
