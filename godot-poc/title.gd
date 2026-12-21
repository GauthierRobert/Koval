class_name Title
extends Control
## The cream page shown while the valley warms up; it fades into the ride.


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func leave() -> void:
	var t := create_tween()
	t.tween_property(self, "modulate:a", 0.0, 0.9)
	t.tween_callback(queue_free)


func _draw() -> void:
	var full := get_viewport_rect().size
	var k := full.y / 720.0
	draw_rect(Rect2(Vector2.ZERO, full), Color("f8f0dc"))
	var f := FontVariation.new()
	f.base_font = ThemeDB.fallback_font
	f.variation_embolden = 0.7
	var ink := Color("3d3a4a")
	draw_string(f, Vector2(0, full.y * 0.50), "En route avec grand-mère", HORIZONTAL_ALIGNMENT_CENTER, full.x, int(46 * k), ink)
	draw_string(ThemeDB.fallback_font, Vector2(0, full.y * 0.57), "Le pain est au panier, on y va.", HORIZONTAL_ALIGNMENT_CENTER, full.x, int(20 * k), Color("7d776f"))
	draw_line(Vector2(full.x * 0.5 - 60 * k, full.y * 0.60), Vector2(full.x * 0.5 + 60 * k, full.y * 0.60), Color("cf4a3c"), 3.0 * k)
