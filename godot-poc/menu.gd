class_name Menu
extends Control
## Large words to choose from; the stroke of ink runs under the chosen one. Used by the title
## and by the pause. Arrows, Enter or the mouse.

signal chosen(what: String)

var heading := ""
var under := ""
var items: Array = [] # [id, words]
var big := false
var at := 0
var plate: ColorRect
var bar: ColorRect
var ink: Control
var laid := 1.0
var shown := 0.0


func setup(title: String, subtitle: String, list: Array, large: bool) -> void:
	heading = title
	under = subtitle
	items = list
	big = large
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	plate = Ui.swash(self, 0.31, Color(Ui.INK, 0.84))
	bar = Ui.swash(self, 0.77, Ui.POPPY)
	if not large:
		var veil := ColorRect.new()
		veil.color = Color(Ui.INK, 0.38)
		veil.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(veil)
		move_child(veil, 0)
	ink = Control.new()
	ink.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ink.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ink.draw.connect(_paint)
	add_child(ink)
	visible = false


func open() -> void:
	visible = true
	at = 0
	laid = 0.0
	shown = 0.0


func _row(i: int) -> Rect2:
	var h := get_viewport_rect().size.y
	return Rect2(78, h * (0.60 if big else 0.47) + i * 54, 330, 50)


func _process(delta: float) -> void:
	if not visible:
		return
	shown = minf(shown + delta * 2.2, 1.0)
	laid = minf(laid + delta * 5.0, 1.0)
	var h := get_viewport_rect().size.y
	Ui.lay(plate, Rect2(34, h * 0.09, 660, h * 0.36) if big else Rect2(34, h * 0.25, 430, h * 0.17))
	(plate.material as ShaderMaterial).set_shader_parameter("reveal", ease(shown, 0.4))
	Ui.lay(bar, _row(at).grow_individual(26, 2, 0, 2))
	(bar.material as ShaderMaterial).set_shader_parameter("reveal", ease(laid, 0.4))
	ink.queue_redraw()


func _paint() -> void:
	var h := get_viewport_rect().size.y
	var a := smoothstep(0.35, 1.0, shown)
	if big:
		var words := heading.split("\n")
		for i in words.size():
			Ui.text(ink, Vector2(82, h * 0.10 + 104 + i * 88), words[i], 88, Color(Ui.WHITE, a), Ui.serif)
		Ui.token(ink, Vector2(640, h * 0.10 + 74), 50 * a, Ui.her, Ui.SUN)
	else:
		Ui.text(ink, Vector2(82, h * 0.25 + 66), heading, 56, Color(Ui.WHITE, a), Ui.serif)
		Ui.text(ink, Vector2(84, h * 0.25 + 96), under, 18, Color(Ui.MIST, Ui.MIST.a * a), Ui.sans)
	for i in items.size():
		var r := _row(i)
		Ui.text(ink, Vector2(r.position.x, r.position.y + 36), items[i][1], 28, Color(Ui.WHITE, a), Ui.serif if i == at else Ui.serif_plain, HORIZONTAL_ALIGNMENT_LEFT, -1, 0.0 if i == at else 8.0)
	if big:
		Ui.text(ink, Vector2(84, h - 34), under, 15, Color(Ui.WHITE, 0.85 * a), Ui.sans, HORIZONTAL_ALIGNMENT_LEFT, -1, 6)


func _go(i: int) -> void:
	if i != at:
		at = i
		laid = 0.0


func _gui_input(e: InputEvent) -> void:
	if e is InputEventMouse:
		for i in items.size():
			if _row(i).has_point(e.position):
				_go(i)
				if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT:
					chosen.emit(items[i][0])


func key(code: Key) -> void:
	match code:
		KEY_DOWN, KEY_S:
			_go((at + 1) % items.size())
		KEY_UP, KEY_W, KEY_Z:
			_go(posmod(at - 1, items.size()))
		KEY_ENTER, KEY_KP_ENTER, KEY_SPACE:
			chosen.emit(items[at][0])
