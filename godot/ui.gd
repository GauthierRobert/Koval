class_name Ui
## The interface's hand: ink-blue brush strokes laid straight on the picture, soft-edged old
## type (Averia), white for what matters, sun yellow for what is yours to act on.

const INK := Color("17303f")
const WHITE := Color("fffaf0")
const MIST := Color(1.0, 0.98, 0.94, 0.74)
const SUN := Color("f6bd45")
const POPPY := Color("ef6a4e")
const LAKE := Color("7cc4dd")
const LEAF := Color("a5c65c")
const LILAC := Color("cdb6ee")

static var serif: Font
static var serif_plain: Font
static var sans: Font
static var sans_bold: Font
static var you: Texture2D
static var her: Texture2D


static func _font(file: String) -> Font:
	return load("res://fonts/%s.ttf" % file)


static func ready() -> void:
	serif = _font("AveriaSerifLibre-Bold")
	serif_plain = _font("AveriaSerifLibre-Regular")
	sans = _font("AveriaSansLibre-Regular")
	sans_bold = _font("AveriaSansLibre-Bold")


## Text on the picture. `at` is the baseline; with a width, aligned inside it.
static func text(ci: CanvasItem, at: Vector2, t: String, size: int, col := WHITE, font: Font = null, align := HORIZONTAL_ALIGNMENT_LEFT, w := -1.0, halo := 0.0) -> void:
	var f := font if font else sans
	if halo > 0.0:
		ci.draw_string_outline(f, at, t, align, w, size, int(halo), Color(INK, 0.72 * col.a))
	ci.draw_string(f, at, t, align, w, size, col)


## Without the signs the type does not have (a mountain, a flag): they would show as black boxes.
static func legible(t: String, font: Font) -> String:
	var out := ""
	for c in t:
		if c == "\n" or font.has_char(c.unicode_at(0)):
			out += c
	return out.strip_edges()


static func width(t: String, size: int, font: Font) -> float:
	return font.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x


static func comma(v: float, digits := 1) -> String:
	return String.num(v, digits).pad_decimals(digits).replace(".", ",")


## A key to press and what it does; returns the x after it.
static func hint(ci: CanvasItem, at: Vector2, key: String, what: String) -> float:
	var kw := maxf(width(key, 14, sans_bold) + 14.0, 26.0)
	var box := StyleBoxFlat.new()
	box.bg_color = Color(INK, 0.55)
	box.border_color = Color(WHITE, 0.8)
	box.set_border_width_all(1)
	box.border_width_bottom = 3
	box.set_corner_radius_all(6)
	ci.draw_style_box(box, Rect2(at.x, at.y - 18, kw, 25))
	text(ci, Vector2(at.x, at.y), key, 14, WHITE, sans_bold, HORIZONTAL_ALIGNMENT_CENTER, kw)
	text(ci, Vector2(at.x + kw + 8, at.y), what, 15, WHITE, sans, HORIZONTAL_ALIGNMENT_LEFT, -1, 5)
	return at.x + kw + 8 + width(what, 15, sans) + 22


static func swash(parent: Control, seed_by: float, ink := Color(INK, 0.86), round := false) -> ColorRect:
	var r := ColorRect.new()
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/swash.gdshader")
	m.set_shader_parameter("noise_tex", Paint.noise)
	m.set_shader_parameter("ink", ink)
	m.set_shader_parameter("seed", seed_by)
	m.set_shader_parameter("round", round)
	r.material = m
	parent.add_child(r)
	return r


static func lay(r: ColorRect, box: Rect2) -> void:
	r.position = box.position
	r.size = box.size
	(r.material as ShaderMaterial).set_shader_parameter("size", box.size)


## A rider's face in a ring: the mark they carry on every map.
static func token(ci: CanvasItem, at: Vector2, r: float, face: Texture2D, ring: Color) -> void:
	ci.draw_circle(at + Vector2(0, 2), r + 2.5, Color(INK, 0.45), true, -1, true)
	ci.draw_circle(at, r + 2.5, ring, true, -1, true)
	ci.draw_circle(at, r, Color("bfe0ea"), true, -1, true)
	if face:
		ci.draw_texture_rect(face, Rect2(at - Vector2(r, r), Vector2(r, r) * 2.0), false)


## The stamp of a place: its emblem in a ring; an empty dashed ring until it is found.
static func stamp(ci: CanvasItem, at: Vector2, r: float, kind: String, found: bool, tint: Color) -> void:
	if not found:
		ci.draw_circle(at, r, Color(INK, 0.55), true, -1, true)
		for i in 10:
			ci.draw_arc(at, r * 0.88, TAU * i / 10.0, TAU * (i + 0.55) / 10.0, 6, Color(WHITE, 0.6), r * 0.07, true)
		text(ci, at + Vector2(-r, r * 0.34), "?", int(r * 0.95), Color(WHITE, 0.75), serif, HORIZONTAL_ALIGNMENT_CENTER, r * 2.0)
		return
	ci.draw_circle(at + Vector2(0, r * 0.08), r * 1.02, Color(INK, 0.4), true, -1, true)
	ci.draw_circle(at, r, WHITE, true, -1, true)
	ci.draw_circle(at, r * 0.90, tint, true, -1, true)
	ci.draw_arc(at, r * 0.78, 0, TAU, 40, Color(WHITE, 0.55), r * 0.035, true)
	ci.draw_set_transform(at, 0.0, Vector2(r, r))
	_emblem(ci, kind)
	ci.draw_set_transform(Vector2.ZERO)


static func _dot(ci: CanvasItem, x: float, y: float, r: float, c: Color) -> void:
	var p := PackedVector2Array()
	for i in 18:
		p.append(Vector2(x, y) + Vector2.from_angle(TAU * i / 18.0) * r)
	ci.draw_colored_polygon(p, c)


static func _shape(ci: CanvasItem, c: Color, pts: Array) -> void:
	var p := PackedVector2Array()
	for i in range(0, pts.size(), 2):
		p.append(Vector2(pts[i], pts[i + 1]))
	ci.draw_colored_polygon(p, c)


static func _emblem(ci: CanvasItem, kind: String) -> void:
	match kind:
		"poppy":
			_shape(ci, LEAF, [-0.03, 0.1, 0.04, 0.1, 0.09, 0.66, 0.02, 0.66])
			for a: float in [0.4, 1.97, 3.54, 5.1]:
				_dot(ci, cos(a) * 0.22, sin(a) * 0.20 - 0.12, 0.27, WHITE)
			for a: float in [0.4, 1.97, 3.54, 5.1]:
				_dot(ci, cos(a) * 0.21, sin(a) * 0.19 - 0.12, 0.225, POPPY)
			_dot(ci, 0, -0.12, 0.12, INK)
		"blossom":
			for i in 5:
				_dot(ci, sin(i * 1.2566) * 0.30, -cos(i * 1.2566) * 0.30, 0.25, WHITE)
			for i in 5:
				_dot(ci, sin(i * 1.2566) * 0.31, -cos(i * 1.2566) * 0.31, 0.15, Color("f9d3dc"))
			_dot(ci, 0, 0, 0.13, SUN)
		"church":
			_shape(ci, WHITE, [-0.16, -0.10, 0.16, -0.10, 0.16, 0.50, -0.16, 0.50])
			_shape(ci, INK, [-0.22, -0.08, 0.0, -0.66, 0.22, -0.08])
			_shape(ci, WHITE, [0.16, 0.12, 0.52, 0.12, 0.52, 0.50, 0.16, 0.50])
			_shape(ci, POPPY, [0.12, 0.16, 0.34, -0.10, 0.58, 0.16])
			_dot(ci, 0, 0.06, 0.075, SUN)
			_shape(ci, INK, [-0.06, 0.28, 0.06, 0.28, 0.06, 0.50, -0.06, 0.50])
		"boat":
			_shape(ci, WHITE, [-0.03, -0.60, -0.03, 0.16, -0.46, 0.16])
			_shape(ci, SUN, [0.04, -0.44, 0.40, 0.16, 0.04, 0.16])
			_shape(ci, POPPY, [-0.52, 0.22, 0.52, 0.22, 0.34, 0.44, -0.34, 0.44])
			ci.draw_polyline(PackedVector2Array([Vector2(-0.58, 0.56), Vector2(-0.3, 0.51), Vector2(0, 0.57), Vector2(0.3, 0.51), Vector2(0.58, 0.56)]), WHITE, 0.055, true)
		"bell":
			ci.draw_polyline(PackedVector2Array([Vector2(-0.30, 0.62), Vector2(-0.22, 0.1), Vector2(-0.02, -0.36), Vector2(0.28, -0.52)]), LEAF, 0.07, true)
			for q: Vector2 in [Vector2(-0.04, -0.12), Vector2(0.20, -0.30), Vector2(0.42, -0.42)]:
				_shape(ci, WHITE, [q.x - 0.07, q.y, q.x + 0.07, q.y, q.x + 0.17, q.y + 0.34, q.x + 0.06, q.y + 0.27, q.x, q.y + 0.36, q.x - 0.06, q.y + 0.27, q.x - 0.17, q.y + 0.34])
		"mill":
			_shape(ci, WHITE, [-0.15, -0.12, 0.15, -0.12, 0.25, 0.58, -0.25, 0.58])
			_shape(ci, POPPY, [-0.20, -0.10, 0.0, -0.36, 0.20, -0.10])
			for i in 4:
				var d := Vector2.from_angle(i * PI * 0.5 + 0.6)
				var s := d.orthogonal() * 0.09
				var o := Vector2(0, -0.12)
				ci.draw_colored_polygon(PackedVector2Array([o + d * 0.08, o + d * 0.60, o + d * 0.60 + s * 1.7, o + d * 0.14 + s * 1.7]), INK)
			_dot(ci, 0, -0.12, 0.07, SUN)
		"tree":
			_shape(ci, WHITE, [-0.09, 0.0, 0.09, 0.0, 0.22, 0.58, -0.22, 0.58])
			for q: Vector3 in [Vector3(-0.32, -0.06, 0.24), Vector3(0.32, -0.06, 0.24), Vector3(-0.16, -0.30, 0.26), Vector3(0.18, -0.30, 0.26), Vector3(0, -0.10, 0.28)]:
				_dot(ci, q.x, q.y, q.z, Color("dfeaa6"))
			for q: Vector3 in [Vector3(-0.30, -0.12, 0.15), Vector3(0.10, -0.38, 0.15)]:
				_dot(ci, q.x, q.y, q.z, WHITE)
		"lavender":
			for i in 3:
				var x := (i - 1) * 0.30
				ci.draw_line(Vector2(x * 0.35, 0.62), Vector2(x, -0.1), LEAF, 0.055, true)
				for q in 5:
					_dot(ci, lerpf(x * 0.80, x * 1.25, q / 4.0), 0.10 - q * 0.155, 0.115 - q * 0.013, WHITE if (q + i) % 2 else Color("e6d8fa"))


## Photographs both heads for their tokens (once, at load).
static func portraits(host: Node) -> void:
	for grandma: bool in [false, true]:
		var vp := SubViewport.new()
		vp.size = Vector2i(256, 256)
		vp.own_world_3d = true
		vp.transparent_bg = true
		vp.msaa_3d = Viewport.MSAA_4X
		vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
		host.add_child(vp)
		var r := Rider.new()
		vp.add_child(r)
		r.setup(grandma)
		r.solid.next_pass.next_pass = null
		r.rotation.y = PI + 0.5 # the sun on her cheek
		r.pose(0.0, 0.0, 0.0, 0.0)
		var cam := Camera3D.new()
		cam.fov = 21.0 if grandma else 13.5
		vp.add_child(cam)
		var eye: Vector3 = r.to_global(Vector3(0, 1.52, 0.09) if grandma else Vector3(0, 1.45, -0.23))
		cam.position = eye + Vector3(-0.25, 0.05, 1.75)
		cam.look_at(eye)
		for i in 3:
			await RenderingServer.frame_post_draw
		var img := vp.get_texture().get_image()
		img.convert(Image.FORMAT_RGBA8)
		for y in 256: # cut round
			for x in 256:
				var a := clampf(126.5 - Vector2(x - 127.5, y - 127.5).length(), 0.0, 1.0)
				if a < 1.0:
					var c := img.get_pixel(x, y)
					c.a *= a
					img.set_pixel(x, y, c)
		var t := Paint.mipped(img)
		if grandma:
			her = t
		else:
			you = t
		vp.queue_free()
