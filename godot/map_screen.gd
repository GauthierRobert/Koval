class_name MapScreen
extends Control
## The map, on two pages. The valley: the ride's own land seen from high above, live, the
## camera lifting off from the riders; places not yet visited lie under cloud. The world: the
## painted diorama of the game's 21 regions (world_map.gd). Drag, wheel, arrows, Tab, Enter.

signal leave
signal travel(share: float)

const FOV := 30.0
const TILT := 0.88
const START := Vector2(4, 4)

var cam: Camera3D
var page := "valley"
var ink: Control
var picture: Texture2D
var strokes := {}
var clouds: Array[MultiMeshInstance3D] = []
var you_at := 0.0
var her_at := 0.0

# The valley's camera: what it looks at and from how far, eased towards the wanted ones.
var focus := START
var far := 1330.0
var want_focus := START
var want_far := 1330.0
var lift := 0.0 # 0 on the road, 1 up here
var rising := false
var from_pose := Transform3D.IDENTITY
var from_fov := 55.0
# The world's view: the point of the picture in the middle, and how much it is enlarged.
var mid := Vector2(0.5, 0.5)
var zoom := 1.0
var want_mid := Vector2(0.5, 0.5)
var want_zoom := 1.0
var fade := 0.0 # 0 the valley, 1 the world

var place := -1
var region := -1
var held := false
var moved := 0.0
var card_t := 0.0
var time := 0.0


func setup(scenery: Scenery) -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	WorldMap.read()
	picture = Paint.mipped(Paint.webp("world"))
	strokes["card"] = Ui.swash(self, 0.37, Color(Ui.INK, 0.90))
	strokes["go"] = Ui.swash(self, 0.71, Ui.POPPY)
	strokes["tab"] = Ui.swash(self, 0.19, Ui.POPPY)
	strokes["head"] = Ui.swash(self, 0.52, Color(Ui.INK, 0.86))
	strokes["book"] = Ui.swash(self, 0.83, Color(Ui.INK, 0.86))
	move_child(strokes.tab, strokes.head.get_index())
	move_child(strokes.head, 0)
	ink = Control.new()
	ink.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ink.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ink.draw.connect(_paint)
	add_child(ink)
	var rng := RandomNumberGenerator.new()
	rng.seed = 4
	for i in Places.ALL.size():
		var puffs := []
		for q in 15:
			var a := q * 2.4
			var r := sqrt(q / 15.0) * 48.0
			puffs.append([Vector3(cos(a) * r, rng.randf_range(-4, 7), sin(a) * r * 0.8), Vector3(1.0, 0.62, 1.0) * rng.randf_range(15, 23)])
		var mesh := ArrayMesh.new()
		scenery._foliage(puffs, 30, 3.0, rng, mesh)
		var p := Places.spot(i)
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = scenery._multimesh(mesh, [[Transform3D(Basis(), Vector3(p.x, p.y + 26.0, p.z)), Color.WHITE]], 90.0)
		mi.material_override = Paint.mat("cloudlet", {"grow": 3.6, "gone": 1.0 if Places.found.has(Places.ALL[i].stamp) else 0.0})
		mi.visible = false
		scenery.add_child(mi)
		clouds.append(mi)
	visible = false


func open(on_page := "valley") -> void:
	page = on_page
	visible = true
	rising = true
	from_pose = cam.global_transform
	from_fov = cam.fov
	want_focus = START
	want_far = 1330.0
	var here := Course.at(you_at)
	focus = Vector2(here.x, here.z)
	far = 260.0
	place = -1
	region = -1
	want_mid = Vector2(0.5, 0.5)
	want_zoom = 1.0
	mid = want_mid
	zoom = 1.12
	fade = 1.0 if page == "world" else 0.0
	for i in clouds.size():
		var gone := Places.found.has(Places.ALL[i].stamp)
		var m := clouds[i].material_override as ShaderMaterial
		clouds[i].visible = not gone or m.get_shader_parameter("gone") < 1.0


func close(at_once := false) -> void:
	rising = false
	if at_once:
		lift = 0.0


## Each frame while the map is up (or folding away); `ride` is where the road camera would be.
## True once back on the road.
func step(delta: float, ride: Transform3D, ride_fov: float) -> bool:
	time += delta
	card_t += delta
	lift = move_toward(lift, 1.0 if rising else 0.0, delta / (1.25 if rising else 0.75))
	if not rising and fade > 0.0:
		fade = move_toward(fade, 0.0, delta * 4.0)
	elif rising:
		fade = move_toward(fade, 1.0 if page == "world" else 0.0, delta * 3.2)
	var e := 1.0 - exp(-delta * 7.0)
	focus = focus.lerp(want_focus, e)
	far = lerpf(far, want_far, e)
	mid = mid.lerp(want_mid, e)
	zoom = lerpf(zoom, want_zoom, e)
	var g := Vector3(focus.x, Course.height(focus.x, focus.y), focus.y)
	var eye := Transform3D(Basis(Vector3.RIGHT, -TILT), g + Vector3(0, sin(TILT), cos(TILT)) * far)
	var k := smoothstep(0.0, 1.0, lift)
	# Up and back from the riders, never losing sight of them.
	var at := ride.origin.lerp(eye.origin, k * k)
	var seen := (ride.origin - ride.basis.z * 14.0).lerp(g, minf(k * 1.6, 1.0))
	cam.global_transform = Transform3D(Basis.looking_at(seen - at, Vector3.UP), at) if lift < 1.0 else eye
	cam.fov = lerpf(ride_fov, FOV, k)
	RenderingServer.global_shader_parameter_set("air_k", lerpf(1.0, 0.14, k))
	for i in clouds.size():
		if Places.found.has(Places.ALL[i].stamp) and clouds[i].visible and lift > 0.9:
			var m := clouds[i].material_override as ShaderMaterial
			var gone := minf(float(m.get_shader_parameter("gone")) + delta * 0.7, 1.0)
			m.set_shader_parameter("gone", gone)
			clouds[i].visible = gone < 1.0
	modulate.a = smoothstep(0.55, 1.0, lift)
	_layout()
	ink.queue_redraw()
	queue_redraw()
	if lift <= 0.0 and not rising:
		visible = false
		for c in clouds:
			c.visible = false
		RenderingServer.global_shader_parameter_set("air_k", 1.0)
		return true
	return false


# --- Drawing --------------------------------------------------------------------------------

func _frame() -> Rect2: # where the world's picture lies on the screen
	var s := get_viewport_rect().size
	var w := maxf(s.x, s.y * WorldMap.SPAN.x / WorldMap.SPAN.y) * zoom
	var full := Vector2(w, w * WorldMap.SPAN.y / WorldMap.SPAN.x)
	return Rect2(s * 0.5 - mid * full, full)


func _draw() -> void:
	if fade > 0.0 and picture:
		draw_rect(Rect2(Vector2.ZERO, get_viewport_rect().size), Color(Color("1f5f88"), fade))
		draw_texture_rect(picture, _frame(), false, Color(1, 1, 1, fade))
	if page == "valley" and lift > 0.5:
		_valley()
	elif page == "world":
		_world()


func _card_box() -> Rect2:
	var s := get_viewport_rect().size
	return Rect2(s.x - 392, s.y * 0.5 - 170, 366, 330)


func _go_box() -> Rect2:
	var b := _card_box()
	return Rect2(b.position.x + 34, b.end.y - 78, 210, 48)


func _tab_box(i: int) -> Rect2:
	return Rect2(56 + i * 152, 34, 140, 46)


func _layout() -> void:
	var s := get_viewport_rect().size
	Ui.lay(strokes.head, Rect2(20, 14, 360, 84))
	Ui.lay(strokes.tab, _tab_box(0 if page == "valley" else 1).grow_individual(12, 0, 8, 0))
	Ui.lay(strokes.book, Rect2(20, s.y - 128, 560, 108))
	strokes.book.visible = page == "valley"
	var open_card := place >= 0 if page == "valley" else region >= 0
	strokes.card.visible = open_card
	strokes.go.visible = open_card and page == "valley" and Places.found.has(Places.ALL[maxi(place, 0)].stamp)
	Ui.lay(strokes.card, _card_box())
	(strokes.card.material as ShaderMaterial).set_shader_parameter("reveal", ease(clampf(card_t * 3.0, 0, 1), 0.4))
	Ui.lay(strokes.go, _go_box())


func _paint() -> void:
	var s := get_viewport_rect().size
	if page == "valley":
		_book()
	for i in 2:
		var b := _tab_box(i)
		var on := (page == "valley") == (i == 0)
		Ui.text(ink, Vector2(b.position.x, b.position.y + 32), ["La vallée", "Le monde"][i], 25, Ui.WHITE if on else Ui.MIST, Ui.serif if on else Ui.serif_plain, HORIZONTAL_ALIGNMENT_CENTER, b.size.x)
	var x := s.x - 452.0
	x = Ui.hint(ink, Vector2(x, s.y - 32), "Tab", "Changer de carte")
	x = Ui.hint(ink, Vector2(x, s.y - 32), "Molette", "Zoom")
	Ui.hint(ink, Vector2(x, s.y - 32), "M", "Fermer")
	if page == "valley" and place >= 0:
		_place_card()
	if page == "world" and region >= 0:
		_region_card()


func _seen(p: Vector3) -> Vector2:
	return cam.unproject_position(p)


func _valley() -> void:
	# The lane, as thick as a finger, the part of the lap already ridden in yellow.
	var line := PackedVector2Array()
	var n := 420
	for i in n + 1:
		line.append(_seen(Course.at(Course.length * i / n) + Vector3.UP * 1.5))
	draw_polyline(line, Color(Ui.INK, 0.80), 11.0, true)
	draw_polyline(line, Ui.WHITE, 6.5, true)
	var done := int(fposmod(you_at / Course.length, 1.0) * n)
	if done > 1:
		var ridden := line.slice(0, done + 1)
		ridden.append(_seen(Course.at(you_at) + Vector3.UP * 1.5))
		draw_polyline(ridden, Ui.SUN, 6.5, true)
	for i in range(4, n - 4, 20): # which way it runs
		var d := (line[i + 3] - line[i]).normalized()
		var c := line[i]
		if d.length() > 0.5:
			draw_colored_polygon(PackedVector2Array([c + d * 5.0, c - d * 3.0 + d.orthogonal() * 4.0, c - d * 3.0 - d.orthogonal() * 4.0]), Color(Ui.INK, 0.85))
	for i in Places.ALL.size():
		var p: Dictionary = Places.ALL[i]
		var at := _seen(Places.spot(i))
		var got := Places.found.has(p.stamp)
		var foot := _seen(Places.spot(i) - Vector3.UP * (30.0 if i == 6 else 8.0))
		draw_line(foot, at - Vector2(0, 20), Color(Ui.INK, 0.7), 3.0, true)
		var r := 30.0 if i == place else 24.0
		if i == place:
			r += sin(time * 4.0) * 1.2
			draw_circle(at - Vector2(0, 36), r + 5.0, Ui.SUN, true, -1, true)
		Ui.stamp(self, at - Vector2(0, 36), r, p.stamp, got, Color(p.tint))
		Ui.text(self, Vector2(at.x - 130, at.y + 12), p.name if got else "Lieu inconnu", 19, Ui.WHITE if got else Color(Ui.WHITE, 0.8), Ui.serif if got else Ui.serif_plain, HORIZONTAL_ALIGNMENT_CENTER, 260, 8)
	Ui.token(self, _seen(Course.at(her_at) + Vector3.UP * 2.0) - Vector2(0, 14), 15, Ui.her, Ui.SUN)
	Ui.token(self, _seen(Course.at(you_at) + Vector3.UP * 2.0) - Vector2(0, 14), 19 + sin(time * 3.0), Ui.you, Ui.POPPY)


func _book() -> void:
	# The notebook of stamps.
	var y := get_viewport_rect().size.y - 72.0
	Ui.text(ink, Vector2(58, y - 6), "Carnet", 22, Ui.WHITE, Ui.serif)
	Ui.text(ink, Vector2(58, y + 18), "%d sur %d" % [Places.found.size(), Places.ALL.size()], 16, Ui.SUN, Ui.sans_bold)
	for i in Places.ALL.size():
		Ui.stamp(ink, _book_spot(i), 21, Places.ALL[i].stamp, Places.found.has(Places.ALL[i].stamp), Color(Places.ALL[i].tint))


func _book_spot(i: int) -> Vector2:
	return Vector2(172 + i * 49, get_viewport_rect().size.y - 74.0)


func _place_card() -> void:
	var b := _card_box()
	var p: Dictionary = Places.ALL[place]
	var got := Places.found.has(p.stamp)
	var a := smoothstep(0.1, 0.35, card_t)
	var x := b.position.x + 36
	Ui.stamp(ink, Vector2(x + 34, b.position.y + 68), 36, p.stamp, got, Color(p.tint))
	Ui.text(ink, Vector2(x + 84, b.position.y + 64), (p.name if got else "Lieu inconnu").trim_prefix("Le "), 23, Color(Ui.WHITE, a), Ui.serif, HORIZONTAL_ALIGNMENT_LEFT, 226)
	var off := fposmod(p.at * Course.length - you_at, Course.length)
	Ui.text(ink, Vector2(x + 84, b.position.y + 90), "à %d m d'ici" % (roundi(off / 10.0) * 10), 17, Color(Ui.SUN, a), Ui.sans_bold)
	var t: String = p.text if got else "Les nuages cachent encore cet endroit. Roulez jusque-là pour gagner son tampon."
	ink.draw_multiline_string(Ui.sans, Vector2(x, b.position.y + 142), t, HORIZONTAL_ALIGNMENT_LEFT, 292, 19, -1, Color(Ui.WHITE, a))
	if got:
		var g := _go_box()
		Ui.text(ink, Vector2(g.position.x, g.position.y + 32), "Partir d'ici", 22, Color(Ui.WHITE, a), Ui.serif, HORIZONTAL_ALIGNMENT_CENTER, g.size.x)


func _on_screen(km: Vector2, metres: float) -> Vector2:
	var f := _frame()
	return f.position + WorldMap.on_picture(km, metres) * f.size


func _world() -> void:
	var view := Rect2(Vector2.ZERO, get_viewport_rect().size)
	var taken: Array[Rect2] = [Rect2(20, 14, 360, 84)]
	if region >= 0:
		taken.append(_card_box())
	var near := smoothstep(1.7, 2.2, zoom)
	if near > 0.0: # each village by its name
		for n: Array in WorldMap.nodes:
			var p := _on_screen(Vector2(n[1], n[2]), n[3])
			if not view.grow(40).has_point(p):
				continue
			draw_circle(p, 6.0, Color(Ui.INK, near), true, -1, true)
			draw_circle(p, 3.8, Color(Ui.SUN if region >= 0 and WorldMap.regions[region].id == n[4] else Ui.WHITE, near), true, -1, true)
			var w := Ui.width(n[5], 15, Ui.sans_bold)
			for off: Vector2 in [Vector2(10, 5), Vector2(-w - 10, 5), Vector2(-w * 0.5, -12), Vector2(-w * 0.5, 22)]:
				var box := Rect2(p + off - Vector2(2, 14), Vector2(w + 4, 19))
				if taken.any(func(r: Rect2) -> bool: return r.intersects(box)):
					continue
				taken.append(box)
				Ui.text(self, p + off, n[5], 15, Color(Ui.WHITE, near), Ui.sans_bold, HORIZONTAL_ALIGNMENT_LEFT, -1, 6)
				break
	var a := 1.0 - near
	if a > 0.0:
		for i in WorldMap.regions.size():
			var r: Dictionary = WorldMap.regions[i]
			var on := i == region
			var size := 23 if on else 19
			var w := Ui.width(r.name, size, Ui.serif)
			var p := _on_screen(r.mid, 0.0)
			for dy: float in [0.0, 24.0, -24.0, 46.0, -46.0, 70.0]:
				var box := Rect2(p.x - w * 0.5 - 4, p.y + dy - size, w + 8, size + 6)
				if taken.any(func(q: Rect2) -> bool: return q.intersects(box)):
					continue
				taken.append(box)
				Ui.text(self, Vector2(p.x - w * 0.5, p.y + dy), r.name, size, Color(Ui.SUN if on else (Ui.LILAC if r.dream else Ui.WHITE), a), Ui.serif, HORIZONTAL_ALIGNMENT_LEFT, -1, 9)
				break


func _region_card() -> void:
	var b := _card_box()
	var r: Dictionary = WorldMap.regions[region]
	var a := smoothstep(0.1, 0.35, card_t)
	var x := b.position.x + 36
	Ui.text(ink, Vector2(x, b.position.y + 56), r.name, 25, Color(Ui.WHITE, a), Ui.serif, HORIZONTAL_ALIGNMENT_LEFT, 300)
	for i in 3: # how hard: small summits
		var o := Vector2(x + 9 + i * 25, b.position.y + 82)
		ink.draw_colored_polygon(PackedVector2Array([o + Vector2(-10, 8), o + Vector2(0, -10), o + Vector2(10, 8)]), Color(Ui.SUN if i < r.level else Color(Ui.WHITE, 0.25), a))
	Ui.text(ink, Vector2(x + 84, b.position.y + 90), ["", "facile", "vallonné", "difficile"][int(r.level)], 17, Color(Ui.SUN, a), Ui.sans_bold)
	ink.draw_multiline_string(Ui.sans, Vector2(x, b.position.y + 126), r.text, HORIZONTAL_ALIGNMENT_LEFT, 296, 18, 4, Color(Ui.WHITE, a))
	var cell := [["%d" % r.km, "km de routes"], ["%d" % r.places, "lieux"], ["%d" % r.top, "m au plus haut"]]
	var cx := x
	for c: Array in cell:
		Ui.text(ink, Vector2(cx, b.end.y - 80), c[0], 27, Color(Ui.WHITE, a), Ui.sans_bold)
		Ui.text(ink, Vector2(cx, b.end.y - 60), c[1], 14, Color(Ui.MIST, a * 0.8), Ui.sans)
		cx += [118, 78, 0][cell.find(c)]
	Ui.text(ink, Vector2(x, b.end.y - 30), "Se roule dans l'application Koval.", 15, Color(Ui.LAKE.lightened(0.3), a), Ui.sans)


# --- Hands ----------------------------------------------------------------------------------

func turn_page(to := "") -> void:
	page = to if to != "" else ("world" if page == "valley" else "valley")
	place = -1
	region = -1


func pick_place(i: int) -> void:
	place = i
	card_t = 0.0
	if i >= 0:
		var p := Places.spot(i)
		want_focus = Vector2(p.x + 60.0, p.z)
		want_far = minf(want_far, 620.0)


func pick_region(i: int) -> void:
	region = i
	card_t = 0.0
	if i >= 0:
		var r: Dictionary = WorldMap.regions[i]
		want_zoom = maxf(want_zoom, 2.5)
		want_mid = WorldMap.on_picture(r.mid, r.top * 0.5) + Vector2(0.05, 0.0)
		_hold_world()


func _hold_world() -> void:
	want_zoom = clampf(want_zoom, 1.0, 5.0)
	var s := get_viewport_rect().size
	var full := maxf(s.x, s.y * WorldMap.SPAN.x / WorldMap.SPAN.y) * want_zoom
	var half := Vector2(s.x / full, s.y / (full * WorldMap.SPAN.y / WorldMap.SPAN.x)) * 0.5
	want_mid = want_mid.clamp(half, Vector2.ONE - half)


func _zoom(by: float, at: Vector2) -> void:
	if page == "valley":
		want_far = clampf(want_far / by, 300.0, 1400.0)
	else:
		var f := _frame()
		var u := (at - f.position) / f.size
		var before := want_zoom
		want_zoom = clampf(want_zoom * by, 1.0, 5.0)
		want_mid = u + (want_mid - u) * before / want_zoom
		_hold_world()


func _drag(by: Vector2) -> void:
	if page == "valley":
		want_focus = (want_focus - by * far * 0.00105 * Vector2(1.0, 1.3)).limit_length(380.0)
	else:
		want_mid -= by / _frame().size
		mid = want_mid
		_hold_world()


func _click(at: Vector2) -> void:
	for i in 2:
		if _tab_box(i).has_point(at):
			turn_page(["valley", "world"][i])
			return
	if page == "valley":
		if strokes.go.visible and _go_box().has_point(at):
			go()
			return
		for i in Places.ALL.size():
			if (_seen(Places.spot(i)) - Vector2(0, 36)).distance_to(at) < 34.0 or _book_spot(i).distance_to(at) < 24.0:
				pick_place(i)
				return
		if place >= 0 and not _card_box().has_point(at):
			place = -1
		return
	if region >= 0 and _card_box().has_point(at):
		return
	var best := -1
	var close_by := 90.0 if zoom < 1.8 else 70.0
	for n: Array in WorldMap.nodes:
		var d := _on_screen(Vector2(n[1], n[2]), n[3]).distance_to(at)
		if d < close_by:
			close_by = d
			for i in WorldMap.regions.size():
				if WorldMap.regions[i].id == n[4]:
					best = i
	pick_region(best)


func go() -> void:
	if page == "valley" and place >= 0 and Places.found.has(Places.ALL[place].stamp):
		travel.emit(Places.ALL[place].at - 0.022)


func _gui_input(e: InputEvent) -> void:
	if not rising:
		return
	if e is InputEventMouseButton:
		match e.button_index:
			MOUSE_BUTTON_LEFT:
				if e.pressed:
					held = true
					moved = 0.0
				elif held:
					held = false
					if moved < 6.0:
						_click(e.position)
			MOUSE_BUTTON_WHEEL_UP:
				if e.pressed:
					_zoom(1.18, e.position)
			MOUSE_BUTTON_WHEEL_DOWN:
				if e.pressed:
					_zoom(1.0 / 1.18, e.position)
	elif e is InputEventMouseMotion and held:
		moved += e.relative.length()
		_drag(e.relative)


func key(code: Key) -> void:
	match code:
		KEY_M:
			leave.emit()
		KEY_ESCAPE:
			if place >= 0 or region >= 0:
				place = -1
				region = -1
			else:
				leave.emit()
		KEY_TAB:
			turn_page()
		KEY_RIGHT, KEY_DOWN:
			_pick_by(1)
		KEY_LEFT, KEY_UP:
			_pick_by(-1)
		KEY_ENTER, KEY_KP_ENTER:
			go()
		KEY_PLUS, KEY_KP_ADD, KEY_EQUAL:
			_zoom(1.25, get_viewport_rect().size * 0.5)
		KEY_MINUS, KEY_KP_SUBTRACT:
			_zoom(0.8, get_viewport_rect().size * 0.5)


func _pick_by(way: int) -> void:
	if page == "valley":
		pick_place(posmod(place + way, Places.ALL.size()) if place >= 0 else 0)
	else:
		pick_region(posmod(region + way, WorldMap.regions.size()) if region >= 0 else 0)
