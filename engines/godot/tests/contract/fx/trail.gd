@tool
extends Node3D
## A trail of sparks: how wide they are is its own, how fast they fly is in another resource.

@export var width := 0.2
@export var feel: Feel


## Reads the values again, as the game does when the shot is fired.
func fire() -> void:
	($Sparks.draw_pass_1 as QuadMesh).size = Vector2(width, width)
	$Sparks.process_material.initial_velocity_min = feel.speed * 0.5
	$Sparks.process_material.initial_velocity_max = feel.speed
