class_name Town
## The houses of the villages: lived in, none quite straight. A few ways of building (cut stone and
## lime, timber frames, field stone, balconies of the south, a shop) by number of floors; walls
## take the colour the game gives each house. All made while the loading screen is up.
##
## COLOR.a 0.6 marks what is painted with the house's own colour (see shaders/solid).

const STYLES := 5 # 0 lime and cut stone, 1 timber frame, 2 field stone, 3 the south, 4 a shop
const W := 8.0
const D := 7.0
const FLOOR := 2.75

static var made := {} # Vector3i(style, floors, flat) -> [near, far] meshes
static var plain := false # the far one: no flowers, larger tiles, no small ironwork
static var line: ArrayMesh
static var smoke: ArrayMesh
static var smoke_mat: ShaderMaterial


## How they build there.
static func style(region: String, pick: int) -> int:
	var ways: Array = [0, 1, 4]
	match region:
		"toscana", "riviera", "lario", "mesa", "dunes", "savanna", "reef":
			ways = [3, 0, 3, 4, 3]
		"highlands", "fjord", "volcano", "moon":
			ways = [2, 2, 1, 4]
		"alpine", "ardennes", "glacier", "icefield", "sakura", "jungle":
			ways = [1, 2, 1, 4]
		"flanders", "polder", "nord":
			ways = [0, 1, 4, 0, 1]
	return ways[pick % ways.size()]


## Every house there is, one a call.
static func recipes() -> Array[Callable]:
	var out: Array[Callable] = [of.bind(0, 2, true), of.bind(0, 3, true)]
	for s in STYLES:
		for f in range(1, 6):
			out.append(of.bind(s, f, false))
	return out


static func of(s: int, floors: int, flat: bool) -> Array:
	floors = clampi(floors, 1, 5)
	if flat:
		s = 0
		floors = clampi(floors, 2, 3)
	var key := Vector3i(s, floors, int(flat))
	if not made.has(key):
		made[key] = []
		for far: bool in [false, true]:
			plain = far
			var b := Builder.new()
			var rng := RandomNumberGenerator.new()
			rng.seed = s * 31 + floors * 7 + 3
			_house(b, s, floors, flat, rng)
			var m := b.mesh()
			m.surface_set_material(0, Props.matter)
			made[key].append(m)
		plain = false
	return made[key]


static func _house(b: Builder, s: int, floors: int, flat: bool, rng: RandomNumberGenerator) -> void:
	var own := Color(1, 1, 1, 0.6) # the house's colour
	var stone := Paint.k(["bdb095", "aba08b", "b5a78c", "c8b998", "b9ac93"][s])
	var beam := Paint.k("5b4232")
	var wall := FLOOR * floors + 0.3
	var hw := W * 0.5
	var hd := D * 0.5
	var jut := 0.28 if s == 1 and floors > 1 else 0.0 # timber floors stand out over the street
	# A foot of rough stone, then the walls.
	b.box(Vector3(0, 0.0, 0), Vector3(W + 0.10, 1.3, D + 0.10), stone * 0.86)
	if s == 2: # courses of field stone all the way up
		b.box(Vector3(0, wall * 0.5, 0), Vector3(W, wall, D), stone)
		_courses(b, rng, stone, wall)
	elif jut > 0.0:
		b.box(Vector3(0, FLOOR * 0.5, 0), Vector3(W, FLOOR + 0.1, D), own)
		b.box(Vector3(0, FLOOR + (wall - FLOOR) * 0.5, 0), Vector3(W, wall - FLOOR, D + jut * 2.0), own)
		for x in 9: # the ends of the floor beams
			for sg: float in [-1.0, 1.0]:
				b.box(Vector3(-hw + 0.3 + x * (W - 0.6) / 8.0, FLOOR - 0.04, sg * (hd + jut * 0.5)), Vector3(0.17, 0.2, jut + 0.12), beam)
	else:
		b.box(Vector3(0, wall * 0.5, 0), Vector3(W, wall, D), own)
		_bare(b, rng, wall, s)
	if s == 0 or s == 4:
		for x: float in [-1.0, 1.0]:
			for z: float in [-1.0, 1.0]:
				for i in 0 if plain else int((wall - 0.7) / 0.40):
					var a := 0.52 if i % 2 else 0.30
					var c := 0.30 if i % 2 else 0.52
					b.box(Vector3(x * (hw - a * 0.5 + 0.025), 0.86 + i * 0.40, z * (hd - c * 0.5 + 0.025)), Vector3(a, 0.34, c), stone * rng.randf_range(0.90, 1.12))
	if s == 1:
		_timber(b, rng, wall, hd + jut, beam, floors)
	elif s != 2 and not flat:
		b.box(Vector3(0, wall - 0.10, 0), Vector3(W + 0.16, 0.16, D + 0.16), stone * 1.05)
	var rise := 0.0 if flat else [3.3, 4.1, 3.5, 2.1, 3.4][s] as float
	if flat:
		b.box(Vector3(0, wall + 0.10, 0), Vector3(W + 0.2, 0.34, D + 0.2), stone * 1.1)
	else:
		_roof(b, rng, wall, rise, hd + jut, s, own if s != 2 else stone, beam)
	for face: float in [-1.0, 1.0]:
		_front(b, rng, s, floors, face, hd, jut, stone, beam)
	for sg: float in [-1.0, 1.0]: # one or two windows on the sides
		for f in floors:
			if rng.randf() < 0.55:
				_window(b, Transform3D(Basis(Vector3.UP, sg * PI * 0.5), Vector3(sg * hw, f * FLOOR + 1.65, rng.randf_range(-1.4, 1.4))), rng, s, stone, beam, 0.72, 1.05)


## Rough stones let into a wall, a tone apart.
static func _courses(b: Builder, rng: RandomNumberGenerator, stone: Color, wall: float) -> void:
	for side in 0 if plain else 4:
		var wide := W if side % 2 == 0 else D
		var out := (D if side % 2 == 0 else W) * 0.5
		var turn := Basis(Vector3.UP, side * PI * 0.5)
		for i in int(wall * wide * 0.85):
			var w := rng.randf_range(0.28, 0.75)
			var h := rng.randf_range(0.16, 0.34)
			var at := Vector3(rng.randf_range(-wide * 0.5 + w * 0.5, wide * 0.5 - w * 0.5), rng.randf_range(0.7, wall - 0.3), out + 0.012)
			_plate(b, Transform3D(turn, turn * at), w, h, stone * rng.randf_range(0.78, 1.22), rng)


## A flat shape with its corners off, laid on a wall (facing +Z of its frame).
static func _plate(b: Builder, t: Transform3D, w: float, h: float, col: Color, rng: RandomNumberGenerator) -> void:
	var p: Array[Vector3] = []
	for i in 6:
		var a := TAU * (i + 0.5) / 6.0
		p.append(t * Vector3(signf(cos(a)) * minf(absf(cos(a)) * 0.75, 0.5) * w * rng.randf_range(0.86, 1.1), clampf(sin(a), -0.5, 0.5) * h * rng.randf_range(0.86, 1.1), 0))
	col.a = 1.0
	var n := t.basis.z
	for i in range(1, 5):
		b.tri(p[0], p[i], p[i + 1], n, n, n, col)


## Where the lime has fallen, the bricks show.
static func _bare(b: Builder, rng: RandomNumberGenerator, wall: float, s: int) -> void:
	if plain:
		return
	for q in 3 if s != 4 else 2:
		var side: int = [0, 2, 1][q]
		var wide := W if side % 2 == 0 else D
		var out := (D if side % 2 == 0 else W) * 0.5
		var turn := Basis(Vector3.UP, side * PI * 0.5)
		var mid := Vector2(rng.randf_range(-wide * 0.36, wide * 0.36), rng.randf_range(0.9, wall * 0.75))
		var brick := Paint.k(["a8644a", "b0744f", "9a8a74", "b87a55", "a8644a"][s])
		for r in 7:
			for i in 6:
				var at := Vector2((i - 2.5 + (0.5 if r % 2 else 0.0)) * 0.27, (r - 3) * 0.125)
				if Vector2(at.x / 0.85, at.y / 0.46).length() * rng.randf_range(0.75, 1.3) > 1.0:
					continue
				var p := Vector3(clampf(mid.x + at.x, -wide * 0.5 + 0.2, wide * 0.5 - 0.2), mid.y + at.y, out + 0.010)
				_plate(b, Transform3D(turn, turn * p), 0.25, 0.10, brick * rng.randf_range(0.80, 1.18), rng)


static func _timber(b: Builder, rng: RandomNumberGenerator, wall: float, out: float, beam: Color, floors: int) -> void:
	var low := FLOOR if floors > 1 else 0.75
	for face: float in [-1.0, 1.0]:
		var z := face * (out + 0.02)
		var levels := maxi(floors - 1, 1)
		for f in levels:
			var y0 := low + f * FLOOR if floors > 1 else low
			var y1 := minf(y0 + FLOOR, wall)
			b.box(Vector3(0, y0 + 0.09, z), Vector3(W + 0.04, 0.18, 0.07), beam)
			b.box(Vector3(0, y1 - 0.06, z), Vector3(W + 0.04, 0.15, 0.07), beam)
			for x in 7:
				var at := -W * 0.5 + 0.09 + x * (W - 0.18) / 6.0
				b.box(Vector3(at, (y0 + y1) * 0.5, z), Vector3(0.16, y1 - y0, 0.06), beam * rng.randf_range(0.88, 1.12) if x else beam)
			for x: float in [-1.0, 1.0]: # braces
				var at := x * (W * 0.5 - 0.09)
				var from := Vector3(at, y0 + 0.2, z)
				var to := Vector3(at - x * 1.1, y1 - 0.15, z)
				b.tube(from, to, 0.075, 0.075, beam, 4, false)
	for sg: float in [-1.0, 1.0]:
		for f in floors:
			b.box(Vector3(sg * (W * 0.5 + 0.01), (f + 1) * FLOOR, 0), Vector3(0.07, 0.17, out * 2.0), beam)
		for z in 4:
			b.box(Vector3(sg * (W * 0.5 + 0.01), wall * 0.5 + 0.4, lerpf(-out + 0.1, out - 0.1, z / 3.0)), Vector3(0.07, wall - 0.8, 0.16), beam)


static func _roof(b: Builder, rng: RandomNumberGenerator, wall: float, rise: float, hd: float, s: int, gable: Color, beam: Color) -> void:
	var tile := Paint.k(["b5654a", "8a5f4c", "6f7472", "c27a50", "7c6a5e"][s])
	var over := [0.45, 0.62, 0.35, 0.60, 0.50][s] as float
	var hw := W * 0.5 + (0.45 if s != 2 else 0.18)
	var bow := func(t: float) -> float: return -0.16 * sin(PI * t) # old ridges sag
	for sg: float in [-1.0, 1.0]:
		b.tri(Vector3(sg * W * 0.5, wall, -hd), Vector3(sg * W * 0.5, wall, hd), Vector3(sg * W * 0.5, wall + rise, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), gable)
		if s == 1:
			b.box(Vector3(sg * (W * 0.5 + 0.02), wall + rise * 0.42, 0), Vector3(0.07, rise * 0.84, 0.16), beam)
			b.box(Vector3(sg * (W * 0.5 + 0.02), wall + rise * 0.40, 0), Vector3(0.07, 0.15, hd * 1.15), beam)
		else: # a little round window
			b.xf = Transform3D(Basis(Vector3.UP, sg * PI * 0.5), Vector3(sg * W * 0.5, wall + rise * 0.36, 0))
			b.tube(Vector3(0, 0, -0.02), Vector3(0, 0, 0.05), 0.34, 0.34, tile * 0.8, 12)
			b.tube(Vector3(0, 0, 0.0), Vector3(0, 0, 0.065), 0.25, 0.25, Paint.k("3b5058"), 12)
			b.xf = Transform3D.IDENTITY
		var eave := Vector3(0, wall - rise / hd * over, sg * (hd + over))
		var top := Vector3(0, wall + rise + 0.10, 0)
		var out := Vector3(0, hd, sg * rise).normalized()
		var rows := 5 if plain else 11
		var cols := 6 if plain else 15
		for r in rows:
			# The slope eases towards the eave, tile over tile.
			var t0 := float(r) / rows
			var t1 := (r + 1.12) / rows
			var p0 := eave.lerp(top, t0) - out * 0.13 * sin(PI * t0)
			var p1 := eave.lerp(top, minf(t1, 1.0)) - out * 0.13 * sin(PI * minf(t1, 1.0))
			for q in cols:
				var x0 := lerpf(-hw, hw, float(q) / cols)
				var x1 := lerpf(-hw, hw, (q + 1.0) / cols)
				var tone := tile * rng.randf_range(0.80, 1.18)
				if rng.randf() < 0.07:
					tone = tone.lerp(Paint.k("7f8a55"), 0.6) # moss
				tone.a = 1.0
				var y0: Vector3 = Vector3.UP * (bow.call(float(q) / cols) * (0.35 + 0.65 * t0))
				var y1: Vector3 = Vector3.UP * (bow.call((q + 1.0) / cols) * (0.35 + 0.65 * t0))
				var lift := out * (0.10 + rng.randf() * 0.03)
				b.quad(Vector3(x0, 0, 0) + y0 + p0 + lift, Vector3(x1, 0, 0) + y1 + p0 + lift, Vector3(x1, 0, 0) + y1 + p1 + out * 0.03, Vector3(x0, 0, 0) + y0 + p1 + out * 0.03, tone, out)
		b.quad(Vector3(-hw, 0, 0) + eave, Vector3(hw, 0, 0) + eave, Vector3(hw, 0, 0) + eave + out * 0.13, Vector3(-hw, 0, 0) + eave + out * 0.13, tile * 0.55, Vector3(0, 0, sg))
		for x in 0 if plain else 12: # rafters under the eave
			var at := lerpf(-hw + 0.15, hw - 0.15, x / 11.0)
			b.box(Vector3(at, eave.y + 0.03 + rise / hd * over * 0.5, sg * (hd + over * 0.5)), Vector3(0.10, 0.12, over), beam)
		for x: float in [-1.0, 1.0]: # verge boards
			b.tube(eave + Vector3(x * hw, 0.02, 0), top + Vector3(x * hw, -0.06, 0), 0.07, 0.07, beam if s != 3 else tile * 0.8, 4, false)
	for i in 0 if plain else 18: # ridge tiles
		var x := lerpf(-hw, hw, (i + 0.5) / 18.0)
		b.ball(Vector3(x, wall + rise + 0.10 + (bow.call((i + 0.5) / 18.0) as float), 0), Vector3(hw / 16.0, 0.12, 0.17), tile * rng.randf_range(0.86, 1.1), 4, 6)
	var cx := W * 0.27
	b.box(Vector3(cx, wall + rise * 0.90, hd * 0.12), Vector3(0.66, 1.7, 0.58), Paint.k("a87a62"))
	b.box(Vector3(cx, wall + rise * 0.90 + 0.88, hd * 0.12), Vector3(0.80, 0.12, 0.72), Paint.k("bdb09a"))
	for x: float in [-0.16, 0.16]:
		b.tube(Vector3(cx + x, wall + rise * 0.90 + 0.9, hd * 0.12), Vector3(cx + x, wall + rise * 0.90 + 1.28, hd * 0.12), 0.11, 0.09, Paint.k("b5654a"), 8)
	if s != 3 and s != 2: # dormers
		for x: float in [-1.7, 0.9]:
			var y := wall + rise * 0.34
			var z := -hd * 0.68
			b.box(Vector3(x, y, z + 0.5), Vector3(1.0, 1.05, 1.4), gable)
			_window(b, Transform3D(Basis(Vector3.UP, PI), Vector3(x, y + 0.02, z - 0.2)), rng, 9, Paint.k("d9cdb4"), beam, 0.52, 0.66)
			for sg: float in [-1.0, 1.0]:
				b.quad(Vector3(x, y + 1.08, z - 0.42), Vector3(x, y + 1.08, z + 1.5), Vector3(x + sg * 0.74, y + 0.42, z + 1.5), Vector3(x + sg * 0.74, y + 0.42, z - 0.42), tile * 1.05, Vector3(sg, 1.0, 0))
			b.tri(Vector3(x - 0.5, y + 0.5, z - 0.205), Vector3(x + 0.5, y + 0.5, z - 0.205), Vector3(x, y + 0.98, z - 0.205), Vector3.FORWARD, Vector3.FORWARD, Vector3.FORWARD, gable)


## A window in the frame `t` (looking along its +Z): panes, a curtain, a sill, shutters, flowers.
static func _window(b: Builder, t: Transform3D, rng: RandomNumberGenerator, s: int, stone: Color, beam: Color, w: float, h: float) -> void:
	b.xf = t
	var frame := Paint.k(["f0e8d4", "e8dcc2", "dfe4dc", "efe6d2", "f0e8d4"][s % 5])
	b.box(Vector3(0, 0, 0.0), Vector3(w + 0.22, h + 0.22, 0.06), stone * 1.12 if s != 1 else beam)
	b.box(Vector3(0, 0, 0.015), Vector3(w, h, 0.06), Paint.k("31474f"))
	b.quad(Vector3(-w * 0.5, h * 0.05, 0.047), Vector3(-w * 0.05, h * 0.5, 0.047), Vector3(-w * 0.32, h * 0.5, 0.047), Vector3(-w * 0.5, h * 0.32, 0.047), Paint.k("6f93a0"), Vector3.BACK) # the sky in the glass
	if rng.randf() < 0.75: # curtains drawn aside
		for sg: float in [-1.0, 1.0]:
			b.quad(Vector3(sg * w * 0.5, h * 0.5, 0.048), Vector3(sg * w * 0.18, h * 0.5, 0.048), Vector3(sg * w * 0.36, -h * 0.5, 0.048), Vector3(sg * w * 0.5, -h * 0.5, 0.048), Paint.k("ead9b8"), Vector3.BACK)
	b.box(Vector3(0, 0, 0.055), Vector3(0.055, h, 0.04), frame)
	for y: float in [-0.17, 0.17]:
		b.box(Vector3(0, y * h, 0.055), Vector3(w, 0.04, 0.035), frame)
	for sg: float in [-1.0, 1.0]:
		b.box(Vector3(sg * (w * 0.5 - 0.02), 0, 0.05), Vector3(0.06, h, 0.05), frame)
		b.box(Vector3(0, sg * (h * 0.5 - 0.02), 0.05), Vector3(w, 0.06, 0.05), frame)
	if s < 5:
		b.box(Vector3(0, -h * 0.5 - 0.10, 0.09), Vector3(w + 0.30, 0.09, 0.24), stone * 1.15)
		if s != 2 and w > 0.75 and plain:
			for sg: float in [-1.0, 1.0]:
				b.box(Vector3(sg * (w * 0.5 + 0.30), 0, 0.07), Vector3(0.34, h + 0.06, 0.045), Paint.k(["5f8a86", "7a9068", "6d86a0", "a8604a", "5f8a86"][s]))
		elif s != 2 and w > 0.75: # shutters, folded back a little
			var shut := Paint.k(["5f8a86", "7a9068", "6d86a0", "a8604a", "5f8a86"][s])
			for sg: float in [-1.0, 1.0]:
				b.xf = t * Transform3D(Basis(Vector3.UP, sg * -0.16), Vector3(sg * (w * 0.5 + 0.13), 0, 0.05))
				b.box(Vector3(sg * 0.17, 0, 0.02), Vector3(0.34, h + 0.06, 0.045), shut)
				for y in 5:
					b.box(Vector3(sg * 0.17, lerpf(-h * 0.40, h * 0.40, y / 4.0), 0.048), Vector3(0.25, 0.035, 0.02), shut * 0.72)
				b.xf = t
		var flowers := rng.randf() < 0.62
		if flowers and plain:
			b.box(Vector3(0, -h * 0.5 + 0.10, 0.24), Vector3(w + 0.08, 0.26, 0.22), Paint.k("8a7a52"))
		elif flowers: # geraniums spilling over
			b.box(Vector3(0, -h * 0.5 + 0.02, 0.22), Vector3(w + 0.08, 0.17, 0.19), Paint.k("8a5a40"))
			for q in 11:
				b.ball(Vector3(lerpf(-w * 0.52, w * 0.52, (q + rng.randf()) / 11.0), -h * 0.5 + rng.randf_range(0.05, 0.22), 0.22 + rng.randf_range(-0.05, 0.12)), Vector3.ONE * rng.randf_range(0.075, 0.12), Paint.k("5d8246" if q % 2 else "6f9450"), 4, 6)
			var bloom: String = ["d8503c", "e88a9a", "f2ead8", "e8a63e"][rng.randi() % 4]
			for q in 13:
				b.ball(Vector3(rng.randf_range(-0.55, 0.55) * w, -h * 0.5 + rng.randf_range(-0.10, 0.28), 0.29 + rng.randf_range(0.0, 0.10)), Vector3.ONE * rng.randf_range(0.032, 0.055), Paint.k(bloom), 4, 5)
	b.xf = Transform3D.IDENTITY


static func _front(b: Builder, rng: RandomNumberGenerator, s: int, floors: int, face: float, hd: float, jut: float, stone: Color, beam: Color) -> void:
	var turn := Basis(Vector3.UP, 0.0 if face > 0.0 else PI)
	var street := face < 0.0
	var door := rng.randi_range(0, 2) if street else 9
	for f in floors:
		var z := hd + (jut if f > 0 else 0.0)
		if f == 0 and s == 4 and street:
			_shop(b, rng, Transform3D(turn, turn * Vector3(0, 0, z)), beam)
			continue
		for i in 3:
			var x := (i - 1) * W * 0.31 + rng.randf_range(-0.08, 0.08)
			if f == 0 and i == door:
				_door(b, rng, Transform3D(turn, turn * Vector3(x, 0, z)), s, stone, beam)
				continue
			if rng.randf() < 0.10 and i != 1:
				continue
			_window(b, Transform3D(turn, turn * Vector3(x, f * FLOOR + 1.70, z)), rng, s, stone, beam, 0.86, 1.18 if f < 3 else 0.95)
		if s == 3 and f > 0 and street and f % 2 == 1: # a balcony, its iron, its pots
			b.xf = Transform3D(turn, turn * Vector3(0, f * FLOOR + 0.62, z))
			b.box(Vector3(0, 0, 0.45), Vector3(3.0, 0.12, 0.95), stone * 1.08)
			for i in 15:
				b.tube(Vector3(-1.42 + i * 0.203, 0.05, 0.88), Vector3(-1.42 + i * 0.203, 0.88, 0.88), 0.014, 0.014, Paint.k("3b3a40"), 4, false)
			b.tube(Vector3(-1.45, 0.9, 0.88), Vector3(1.45, 0.9, 0.88), 0.028, 0.028, Paint.k("3b3a40"), 5)
			for i in 0 if plain else 5:
				var at := Vector3(-1.2 + i * 0.6 + rng.randf() * 0.1, 0.10, 0.66)
				b.tube(at, at + Vector3.UP * 0.22, 0.10, 0.13, Paint.k("b5654a"), 8)
				b.ball(at + Vector3.UP * 0.38, Vector3(0.20, 0.20, 0.20), Paint.k("5d8246"), 5, 8)
				for q in 5:
					b.ball(at + Vector3(rng.randf_range(-0.17, 0.17), rng.randf_range(0.36, 0.58), rng.randf_range(0.05, 0.18)), Vector3.ONE * 0.045, Paint.k(["d8503c", "e88a9a", "f0b446"][i % 3]), 4, 5)
			b.xf = Transform3D.IDENTITY


static func _door(b: Builder, rng: RandomNumberGenerator, t: Transform3D, s: int, stone: Color, beam: Color) -> void:
	b.xf = t
	var col := Paint.k(["4f7a74", "8a4a3a", "5f7a50", "5a78a0", "4f7a74"][s])
	if plain:
		b.box(Vector3(0, 1.10, 0.0), Vector3(1.55, 2.3, 0.08), stone)
		b.box(Vector3(0, 1.05, 0.02), Vector3(1.1, 2.1, 0.10), col)
		b.xf = Transform3D.IDENTITY
		return
	var n := 9
	for i in n: # an arch of stones round it
		var a := PI * (i + 0.5) / n
		b.xf = t * Transform3D(Basis(Vector3.BACK, a - PI * 0.5), Vector3(cos(a) * 0.68, 1.62 + sin(a) * 0.68, 0.02))
		b.box(Vector3.ZERO, Vector3(0.26, 0.24, 0.16), stone * rng.randf_range(0.95, 1.18))
	b.xf = t
	for sg: float in [-1.0, 1.0]:
		for i in 4:
			b.box(Vector3(sg * 0.68, 0.22 + i * 0.40, 0.02), Vector3(0.24, 0.37, 0.16), stone * rng.randf_range(0.95, 1.18))
	b.box(Vector3(0, 0.82, 0.0), Vector3(1.12, 1.62, 0.10), col)
	b.tube(Vector3(0, 1.62, -0.05), Vector3(0, 1.62, 0.05), 0.56, 0.56, col, 18)
	for i in 5:
		b.box(Vector3(-0.44 + i * 0.22, 0.98, 0.055), Vector3(0.018, 1.75, 0.012), col * 0.6)
	b.ball(Vector3(0.40, 1.0, 0.09), Vector3(0.04, 0.04, 0.04), Paint.k("d9b45c"), 5, 7)
	b.box(Vector3(0, 0.06, 0.32), Vector3(1.5, 0.16, 0.6), stone)
	b.box(Vector3(0, -0.06, 0.52), Vector3(1.9, 0.16, 0.8), stone * 0.92)
	# A lamp, pots by the step.
	b.tube(Vector3(0.95, 2.25, 0.0), Vector3(0.95, 2.32, 0.28), 0.018, 0.018, Paint.k("3b3a40"), 4)
	b.ball(Vector3(0.95, 2.16, 0.28), Vector3(0.09, 0.13, 0.09), Paint.k("f3dc9c"), 6, 8)
	for sg: float in [-1.0, 1.0]:
		if rng.randf() < 0.7:
			var at := Vector3(sg * 1.08, 0.0, 0.42)
			b.tube(at, at + Vector3.UP * 0.42, 0.17, 0.23, Paint.k("b5654a"), 10)
			b.ball(at + Vector3.UP * 0.68, Vector3(0.34, 0.36, 0.34), Paint.k("55793f"), 6, 9)
			for q in 9:
				var a := q * 2.4
				b.ball(at + Vector3(cos(a) * 0.26, 0.62 + 0.07 * (q % 4), sin(a) * 0.26 + 0.05), Vector3.ONE * 0.055, Paint.k("f0e3d0" if sg < 0.0 else "e0687a"), 4, 5)
	b.xf = Transform3D.IDENTITY


## A shop on the street: a striped awning, a wide window, crates of fruit, a sign on its bracket.
static func _shop(b: Builder, rng: RandomNumberGenerator, t: Transform3D, beam: Color) -> void:
	b.xf = t
	var paint := Paint.k("4f7a74")
	b.box(Vector3(0, 1.28, 0.03), Vector3(6.6, 2.55, 0.16), paint)
	b.box(Vector3(-1.15, 1.42, 0.09), Vector3(3.7, 1.60, 0.10), Paint.k("38505a"))
	b.quad(Vector3(-2.9, 1.0, 0.142), Vector3(-2.0, 2.15, 0.142), Vector3(-1.4, 2.15, 0.142), Vector3(-2.3, 0.7, 0.142), Paint.k("6f93a0"), Vector3.BACK)
	for i in 5:
		b.box(Vector3(-3.0 + i * 0.925, 1.42, 0.13), Vector3(0.07, 1.65, 0.08), Paint.k("efe6d2"))
	for i in 0 if plain else 9: # loaves behind the glass
		b.ball(Vector3(-2.7 + i * 0.39, 0.80 + 0.05 * (i % 2), 0.16), Vector3(0.17, 0.10, 0.06), Paint.k("d29a52" if i % 3 else "b87838"), 5, 8)
	b.box(Vector3(2.05, 1.16, 0.09), Vector3(1.15, 2.25, 0.12), Paint.k("a8503e"))
	b.box(Vector3(2.05, 1.55, 0.16), Vector3(0.75, 1.0, 0.03), Paint.k("38505a"))
	b.ball(Vector3(1.62, 1.05, 0.2), Vector3.ONE * 0.045, Paint.k("d9b45c"), 5, 7)
	b.box(Vector3(0, 2.66, 0.12), Vector3(6.7, 0.30, 0.20), paint * 0.8)
	var n := 16
	for i in n:
		var x0 := lerpf(-3.3, 3.3, float(i) / n)
		var x1 := lerpf(-3.3, 3.3, (i + 1.0) / n)
		var col := Paint.k("f3ead6" if i % 2 else "cf5a44")
		b.quad(Vector3(x0, 2.62, 0.2), Vector3(x1, 2.62, 0.2), Vector3(x1, 2.12, 1.35), Vector3(x0, 2.12, 1.35), col, Vector3(0, 1, 0.4))
		b.quad(Vector3(x0, 2.12, 1.35), Vector3(x1, 2.12, 1.35), Vector3(x1 - 0.05, 1.90, 1.36), Vector3(x0 + 0.05, 1.90, 1.36), col, Vector3.BACK)
	for i in 0 if plain else 4: # crates
		var at := Vector3(-2.6 + i * 0.86, 0.42, 0.72)
		b.box(at, Vector3(0.74, 0.30, 0.52), Paint.k("b08a58"))
		b.box(at - Vector3(0, 0.3, 0), Vector3(0.6, 0.34, 0.42), Paint.k("8f6d44"))
		for q in 14:
			b.ball(at + Vector3(rng.randf_range(-0.30, 0.30), 0.17 + rng.randf() * 0.05, rng.randf_range(-0.19, 0.19)), Vector3.ONE * 0.075, Paint.k(["d8503c", "e8a63e", "8fa84c", "c9708a"][i]), 4, 6)
	b.tube(Vector3(3.55, 3.05, 0.0), Vector3(3.55, 3.05, 0.95), 0.025, 0.025, Paint.k("3b3a40"), 5)
	b.box(Vector3(3.55, 2.62, 0.55), Vector3(0.06, 0.62, 0.72), Paint.k("e8d6a8"))
	b.ball(Vector3(3.59, 2.62, 0.55), Vector3(0.02, 0.10, 0.25), Paint.k("b87838"), 5, 9)
	b.ball(Vector3(3.51, 2.62, 0.55), Vector3(0.02, 0.10, 0.25), Paint.k("b87838"), 5, 9)
	b.box(Vector3(0, 0.0, 0.5), Vector3(7.0, 0.14, 1.2), beam.lerp(Color.WHITE, 0.25))
	b.xf = Transform3D.IDENTITY


## Washing on a line between two posts, full of wind (COLOR.a under 0.5 flutters).
static func washing() -> ArrayMesh:
	if line:
		return line
	var b := Builder.new()
	var wood := Paint.k("7d6248")
	for sg: float in [-1.0, 1.0]:
		b.tube(Vector3(sg * 3.4, -0.3, 0), Vector3(sg * 3.4, 2.35, 0), 0.055, 0.045, wood, 6)
		b.box(Vector3(sg * 3.4, 2.25, 0), Vector3(0.07, 0.07, 0.9), wood)
	var x := -3.05
	var cols := ["f8f3e6", "f8f3e6", "8fb2cf", "f2d9a0", "f8f3e6", "d98a7c", "f8f3e6"]
	var wides := [1.15, 0.62, 0.62, 0.46, 1.25, 0.62, 0.5]
	for i in 7:
		var w: float = wides[i]
		var tall := 1.35 if w > 1.0 else 0.78
		var col := Paint.k(cols[i])
		for r in 5:
			for c in 4:
				var p: Array[Vector3] = []
				var loose: Array[float] = []
				for q: Vector2 in [Vector2(c, r), Vector2(c + 1, r), Vector2(c + 1, r + 1), Vector2(c, r + 1)]:
					var u := q.x / 4.0
					var v := q.y / 5.0
					p.append(Vector3(x + w * u, 2.18 - 0.10 * (1.0 - pow((x + w * u) / 3.4, 2.0)) - tall * v, 0.10 * sin(u * 9.0 + i) * v + 0.35 * v * v))
					loose.append(0.499 * (1.0 - v * 0.95))
				var n := (p[1] - p[0]).cross(p[2] - p[0]).normalized()
				n = n if n.z > 0.0 else -n
				var o := b.v.size()
				b.tri(p[0], p[1], p[2], n, n, n, col)
				b.tri(p[0], p[2], p[3], n, n, n, col)
				for k in range(o, b.v.size()):
					var v := clampf((2.18 - b.v[k].y) / tall, 0.0, 1.0)
					b.c[k] = Color(col, 0.499 * (1.0 - v * 0.95))
		x += w + 0.12
	b.tube(Vector3(-3.4, 2.24, 0), Vector3(0, 2.10, 0), 0.010, 0.010, wood, 3, false)
	b.tube(Vector3(0, 2.10, 0), Vector3(3.4, 2.24, 0), 0.010, 0.010, wood, 3, false)
	line = b.mesh()
	line.surface_set_material(0, Props.matter)
	return line


## Smoke from a chimney: soft rounds that climb, swell and lean with the wind (shaders/smoke).
static func puffs() -> ArrayMesh:
	if smoke:
		return smoke
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var col := PackedColorArray()
	var idx := PackedInt32Array()
	for i in 9:
		var o := v.size()
		for q: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]:
			v.append(Vector3.ZERO)
			uv.append(q)
			col.append(Color(i / 9.0, fposmod(i * 0.618, 1.0), 0, 1))
		idx.append_array([o, o + 1, o + 2, o, o + 2, o + 3])
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_COLOR] = col
	a[Mesh.ARRAY_INDEX] = idx
	smoke = ArrayMesh.new()
	smoke.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	smoke.surface_set_material(0, smoke_mat)
	return smoke
