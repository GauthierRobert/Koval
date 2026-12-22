class_name Props
## Everything that stands by the road and is not a plant: animals, houses, stones, ice, odd
## things, modelled in the round in the same painted matter as the land. One mesh a kind (a few
## variants for houses and rocks), feet at y = 0, facing -Z, in metres.

static var made := {}
static var matter: ShaderMaterial

const VARIANTS := {"rock": 5, "lavarock": 4, "house": 5, "cottage": 4, "serac": 4, "barn": 2, "villa": 3, "chalet": 3, "hut": 2, "fan": 6, "cow": 3, "sheep": 2, "tent": 2, "iceberg": 2, "coral": 4}


static func of(kind: String, pick: int) -> ArrayMesh:
	var v: int = posmod(pick, VARIANTS.get(kind, 1))
	var key := "%s%d" % [kind, v]
	if not made.has(key):
		var b := Builder.new()
		var rng := RandomNumberGenerator.new()
		rng.seed = kind.hash() + v * 101
		if not _make(b, kind, v, rng):
			made[key] = null
		else:
			var m := b.mesh()
			m.surface_set_material(0, matter)
			made[key] = m
	return made[key]


static func k(hex: String) -> Color:
	return Paint.k(hex)


## Four legs, a barrel, a neck and a head: size m at the shoulder, proportions, colours.
static func beast(b: Builder, tall: float, long: float, girth: float, neck: Vector3, head: float, coat: Color, legs: Color, patch: Color, spots: int, rng: RandomNumberGenerator) -> Vector3:
	var leg := tall - girth * 1.15
	var mid := Vector3(0, leg + girth * 0.62, 0)
	b.ball(mid + Vector3(0, 0, long * 0.20), Vector3(girth * 0.56, girth * 0.60, long * 0.34), coat, 9, 14)
	b.ball(mid + Vector3(0, girth * 0.03, -long * 0.20), Vector3(girth * 0.54, girth * 0.62, long * 0.33), coat, 9, 14)
	b.ball(mid + Vector3(0, -girth * 0.04, 0), Vector3(girth * 0.57, girth * 0.56, long * 0.36), coat, 9, 14)
	for x: float in [-1.0, 1.0]:
		for z: float in [-1.0, 1.0]:
			var hip := Vector3(x * girth * 0.32, leg + girth * 0.30, z * long * 0.36)
			var knee := Vector3(x * girth * 0.31, leg * 0.52, z * long * 0.37 + rng.randf_range(-0.04, 0.07) * tall)
			var foot := Vector3(x * girth * 0.31, 0.0, z * long * 0.36 + rng.randf_range(-0.05, 0.05) * tall)
			b.tube(hip, knee, girth * 0.20, girth * 0.105, coat, 7, false)
			b.tube(knee, foot, girth * 0.10, girth * 0.095, legs, 6)
	var base := mid + Vector3(0, girth * 0.16, -long * 0.42)
	var crown := base + neck
	b.tube(base, crown, girth * 0.34, girth * 0.19, coat, 9, false)
	b.ball(crown + Vector3(0, -head * 0.06, -head * 0.32), Vector3(head * 0.27, head * 0.30, head * 0.58), coat, 8, 11)
	b.tube(mid + Vector3(0, girth * 0.42, long * 0.50), mid + Vector3(0, -girth * 0.45, long * 0.60), girth * 0.05, girth * 0.035, coat, 5)
	for i in spots:
		var a := i * 2.4 + rng.randf()
		var z := rng.randf_range(-0.42, 0.46) * long
		b.ball(mid + Vector3(cos(a) * girth * 0.44, absf(sin(a)) * girth * 0.36, z), Vector3(girth * 0.17, girth * 0.24, long * rng.randf_range(0.08, 0.17)), patch, 6, 9)
	return crown


static func ears(b: Builder, at: Vector3, wide: float, size: float, col: Color) -> void:
	for x: float in [-1.0, 1.0]:
		b.ball(at + Vector3(x * wide, 0, 0), Vector3(size, size * 0.45, size * 0.3), col, 5, 7)


## A stone: a ball knocked about by noise, flat facets.
static func stone(b: Builder, at: Vector3, r: Vector3, col: Color, rng: RandomNumberGenerator, rough := 0.34) -> void:
	var n := FastNoiseLite.new()
	n.seed = rng.randi() % 9999
	n.frequency = 0.9
	var p := func(i: int, j: int) -> Vector3:
		var a := PI * i / 6.0
		var c := TAU * (j % 9) / 9.0
		var e := Vector3(sin(a) * cos(c), cos(a), sin(a) * sin(c))
		return at + e * r * (1.0 + rough * 1.8 * n.get_noise_3dv(e * 1.4))
	for i in 6:
		for j in 9:
			var q: Array[Vector3] = [p.call(i, j), p.call(i, j + 1), p.call(i + 1, j + 1), p.call(i + 1, j)]
			var out := (q[0] + q[2]) * 0.5 - at
			if i > 0:
				b.quad(q[0], q[1], q[2], q[2], col.lerp(Color(col, 1.0) * 1.12, rng.randf()), out)
			if i < 5:
				b.quad(q[0], q[2], q[3], q[3], col.lerp(Color(col, 1.0) * 0.88, rng.randf()), out)


## A house as they are built there: stone foot, limewashed wall, uneven tiled roof, deep windows.
static func house(b: Builder, w: float, d: float, wall: float, rise: float, walls: Color, roof: Color, rng: RandomNumberGenerator, opt := {}) -> void:
	var foot: Color = opt.get("foot", k("8d8474"))
	var wood: Color = opt.get("wood", k("6a5442"))
	b.box(Vector3(0, 0.05, 0), Vector3(w + 0.2, 1.5, d + 0.2), foot)
	b.box(Vector3(0, wall * 0.5, 0), Vector3(w, wall, d), walls)
	for x: float in [-1.0, 1.0]: # corner stones, a string course, a cornice under the eaves
		for z: float in [-1.0, 1.0]:
			for i in int(wall / 0.62):
				b.box(Vector3(x * (w * 0.5 - 0.10), 0.95 + i * 0.62, z * (d * 0.5 - 0.10)), Vector3(0.62 if i % 2 else 0.38, 0.30, 0.38 if i % 2 else 0.62), foot * 1.12)
	for i in range(1, int(wall / 2.6)):
		b.box(Vector3(0, i * 2.5 + 0.42, 0), Vector3(w + 0.12, 0.14, d + 0.12), foot * 1.15)
	b.box(Vector3(0, wall - 0.12, 0), Vector3(w + 0.22, 0.24, d + 0.22), foot * 1.1)
	if rise > 0.0:
		var over: float = opt.get("over", 0.5)
		for sg: float in [-1.0, 1.0]:
			b.tri(Vector3(sg * w * 0.5, wall, -d * 0.5), Vector3(sg * w * 0.5, wall, d * 0.5), Vector3(sg * w * 0.5, wall + rise, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), opt.get("gable", walls))
			var eave := Vector3(0, wall - rise / (d * 0.5) * over, sg * (d * 0.5 + over))
			var top := Vector3(0, wall + rise + 0.10, 0)
			var out := Vector3(0, d * 0.5, sg * rise).normalized()
			var hw := w * 0.5 + 0.40
			var rows := 8
			for r in rows:
				var p0 := eave.lerp(top, float(r) / rows)
				var p1 := eave.lerp(top, minf((r + 1.15) / rows, 1.0))
				for q in 7:
					var x0 := lerpf(-hw, hw, q / 7.0)
					var x1 := lerpf(-hw, hw, (q + 1) / 7.0)
					var sag := -0.10 * sin(PI * (q + 0.5) / 7.0)
					var tone := roof * rng.randf_range(0.80, 1.16)
					tone.a = 1.0
					b.quad(Vector3(x0, sag, 0) + p0 + out * 0.10, Vector3(x1, sag, 0) + p0 + out * 0.10, Vector3(x1, sag, 0) + p1 + out * 0.03, Vector3(x0, sag, 0) + p1 + out * 0.03, tone, out)
			b.quad(Vector3(-hw, 0, 0) + eave, Vector3(hw, 0, 0) + eave, Vector3(hw, 0, 0) + eave + out * 0.12, Vector3(-hw, 0, 0) + eave + out * 0.12, roof * 0.6, Vector3(0, 0, sg))
		b.box(Vector3(w * 0.28, wall + rise * 0.92, d * 0.10), Vector3(0.62, 1.5, 0.55), foot)
	else:
		b.box(Vector3(0, wall + 0.18, 0), Vector3(w + 0.15, 0.42, d + 0.15), walls * 0.92)
	var shut: Color = opt.get("shutters", k(["5c7a74", "7b8a6a", "6f7f8c", "8c5a48"][rng.randi() % 4]))
	for face: float in [-1.0, 1.0]:
		var z := face * d * 0.5
		var door := rng.randi_range(0, 2) if face < 0.0 else -1
		for lv in maxi(1, int(wall / 2.6)):
			for i in 3:
				var x := (i - 1) * w * 0.31
				if lv == 0 and i == door:
					b.box(Vector3(x, 1.08, z), Vector3(1.12, 2.16, 0.14), wood)
					b.box(Vector3(x, 2.25, z + face * 0.05), Vector3(1.4, 0.2, 0.3), foot)
					continue
				if rng.randf() < 0.14:
					continue
				var y := 1.55 + lv * 2.5
				b.box(Vector3(x, y, z), Vector3(0.80, 1.12, 0.05), k("2c3a40"))
				b.box(Vector3(x, y, z + face * 0.03), Vector3(0.06, 1.12, 0.05), k("cfc6b2"))
				b.box(Vector3(x, y - 0.62, z + face * 0.08), Vector3(1.0, 0.10, 0.22), foot)
				b.box(Vector3(x, y + 0.64, z + face * 0.05), Vector3(1.05, 0.16, 0.12), foot * 1.1)
				if rng.randf() < 0.45: # geraniums, a box of green
					for q in 5:
						b.ball(Vector3(x - 0.36 + q * 0.18, y - 0.46 + rng.randf() * 0.06, z + face * 0.20), Vector3(0.13, 0.11, 0.11), k(["5f7a42", "6f8a48", "b5523f", "c9705a"][rng.randi() % 4]), 4, 6)
				if opt.get("shut", true):
					for sg: float in [-1.0, 1.0]:
						b.box(Vector3(x + sg * 0.62, y, z + face * 0.05), Vector3(0.40, 1.16, 0.05), shut)


static func _make(b: Builder, kind: String, v: int, rng: RandomNumberGenerator) -> bool:
	match kind:
		# --- Animals ---
		"cow", "cows":
			var coat := k(["d9d2c4", "7a4e36", "3a3230"][v])
			var c := beast(b, 1.45, 1.75, 0.78, Vector3(0, -0.02, -0.50) if v != 1 else Vector3(0, -0.62, -0.42), 0.62, coat, k("cfc7b8") if v != 1 else coat, k("35302e"), 6 if v == 0 else 0, rng)
			ears(b, c + Vector3(0, 0.10, 0.02), 0.22, 0.13, coat)
			b.ball(c + Vector3(0, -0.08, -0.50), Vector3(0.12, 0.11, 0.12), k("c9a294"), 6, 8)
			for x: float in [-1.0, 1.0]:
				b.tube(c + Vector3(x * 0.10, 0.16, 0), c + Vector3(x * 0.24, 0.32, -0.04), 0.03, 0.01, k("d8cfb8"), 5)
		"highlandcow":
			var coat := k("9a5f34")
			var c := beast(b, 1.30, 1.55, 0.86, Vector3(0, 0.0, -0.44), 0.62, coat, coat * 0.85, coat, 0, rng)
			for i in 26: # a long coat, a fringe over the eyes
				var a := i * 2.4
				var z := rng.randf_range(-0.75, 0.75)
				b.tube(Vector3(cos(a) * 0.40, 0.78, z), Vector3(cos(a) * 0.45, 0.36 + rng.randf() * 0.12, z + 0.05), 0.10, 0.02, coat * rng.randf_range(0.8, 1.15), 4, false)
			for x: float in [-1.0, 1.0]:
				b.tube(c + Vector3(x * 0.12, 0.14, 0), c + Vector3(x * 0.55, 0.16, -0.06), 0.045, 0.03, k("d8cdb4"), 6, false)
				b.tube(c + Vector3(x * 0.55, 0.16, -0.06), c + Vector3(x * 0.72, 0.46, -0.10), 0.03, 0.008, k("4a4038"), 5)
				b.tube(c + Vector3(x * 0.07, 0.20, -0.18), c + Vector3(x * 0.08, -0.16, -0.42), 0.09, 0.02, coat * 1.12, 5, false)
		"sheep":
			var wool := k("d8d1c1" if v == 0 else "cfc6b2")
			for i in 13:
				var a := i * 2.4
				b.ball(Vector3(cos(a) * 0.17, 0.62 + sin(a * 1.3) * 0.12, (i / 12.0 - 0.5) * 0.85), Vector3(0.25, 0.26, 0.24), wool * rng.randf_range(0.92, 1.06), 6, 8)
			for x: float in [-1.0, 1.0]:
				for z: float in [-1.0, 1.0]:
					b.tube(Vector3(x * 0.15, 0.45, z * 0.30), Vector3(x * 0.15, 0, z * 0.30), 0.045, 0.035, k("3a3432"), 5)
			var down := -0.32 if v == 1 else 0.0
			b.ball(Vector3(0, 0.76 + down, -0.62), Vector3(0.10, 0.12, 0.19), k("3a3432"), 7, 9)
			ears(b, Vector3(0, 0.80 + down, -0.53), 0.14, 0.09, k("3a3432"))
		"camel":
			var coat := k("b48c5c")
			var c := beast(b, 1.95, 1.75, 0.80, Vector3(0, 0.62, -0.72), 0.58, coat, coat * 0.9, coat, 0, rng)
			b.ball(Vector3(0, 2.02, 0.10), Vector3(0.30, 0.42, 0.42), coat * 0.94, 8, 11)
			b.box(Vector3(0, 1.72, 0.10), Vector3(0.92, 0.30, 0.66), k("8c3f32"))
			ears(b, c + Vector3(0, 0.14, 0.04), 0.13, 0.07, coat)
		"elephant", "elephants":
			var coat := k("7d7873")
			var c := beast(b, 2.95, 3.0, 1.75, Vector3(0, 0.10, -0.55), 1.15, coat, coat * 0.92, coat, 0, rng)
			var p := c + Vector3(0, -0.10, -0.85)
			for i in 6:
				var q := p + Vector3(0, -0.38, -0.12 + i * 0.045)
				b.tube(p, q, 0.24 - i * 0.03, 0.21 - i * 0.03, coat, 8, false)
				p = q
			for x: float in [-1.0, 1.0]:
				b.ball(c + Vector3(x * 0.62, 0.02, 0.10), Vector3(0.46, 0.66, 0.10), coat * 0.9, 7, 10, Basis(Vector3.UP, x * 0.5))
				b.tube(c + Vector3(x * 0.20, -0.42, -0.72), c + Vector3(x * 0.26, -0.72, -1.25), 0.07, 0.025, k("ded5bf"), 6)
		"giraffe":
			var c := beast(b, 2.9, 1.85, 0.95, Vector3(0, 2.05, -0.95), 0.72, k("c79a58"), k("d8c090"), k("7d5030"), 16, rng)
			for i in 9:
				b.ball(Vector3(0, 2.75, -0.78).lerp(c, i / 9.0) + Vector3(0.13 if i % 2 else -0.13, 0, 0.02), Vector3(0.09, 0.14, 0.11), k("7d5030"), 5, 7)
			ears(b, c + Vector3(0, 0.14, 0.04), 0.18, 0.10, k("c79a58"))
		"penguin", "penguins":
			b.ball(Vector3(0, 0.46, 0), Vector3(0.22, 0.44, 0.20), k("2b2e36"), 10, 14)
			b.ball(Vector3(0, 0.44, -0.055), Vector3(0.17, 0.37, 0.17), k("e8e4da"), 9, 13)
			b.ball(Vector3(0, 0.90, -0.01), Vector3(0.13, 0.13, 0.14), k("2b2e36"), 8, 11)
			b.tube(Vector3(0, 0.89, -0.12), Vector3(0, 0.86, -0.25), 0.03, 0.006, k("d08a3a"), 5)
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(x * 0.19, 0.66, 0), Vector3(x * 0.29, 0.30, 0.04), 0.05, 0.02, k("2b2e36"), 5)
				b.ball(Vector3(x * 0.08, 0.02, -0.08), Vector3(0.07, 0.03, 0.11), k("d08a3a"), 4, 7)
		"marmot", "marmots":
			b.ball(Vector3(0, 0.24, 0), Vector3(0.14, 0.25, 0.13), k("8a6a48"), 8, 11)
			b.ball(Vector3(0, 0.23, -0.05), Vector3(0.10, 0.20, 0.10), k("b89868"), 7, 10)
			b.ball(Vector3(0, 0.52, -0.03), Vector3(0.095, 0.09, 0.12), k("7a5c40"), 7, 10)
			ears(b, Vector3(0, 0.59, 0.0), 0.07, 0.03, k("5a4432"))
		"cat":
			var c := beast(b, 0.27, 0.36, 0.13, Vector3(0, 0.07, -0.06), 0.15, k("c07a3c"), k("d8c8b0"), k("9a5a2a"), 5, rng)
			ears(b, c + Vector3(0, 0.05, 0), 0.03, 0.022, k("c07a3c"))
			b.tube(Vector3(0, 0.22, 0.18), Vector3(0.04, 0.44, 0.27), 0.022, 0.016, k("c07a3c"), 6)
		"geese", "seagull":
			b.ball(Vector3(0, 0.38, 0.04), Vector3(0.15, 0.15, 0.29), k("dcd8cc"), 8, 11)
			b.tube(Vector3(0, 0.44, -0.18), Vector3(0, 0.76, -0.28), 0.05, 0.04, k("e6e2d8"), 6)
			b.ball(Vector3(0, 0.79, -0.31), Vector3(0.05, 0.05, 0.08), k("e6e2d8"), 6, 8)
			b.tube(Vector3(0, 0.78, -0.37), Vector3(0, 0.76, -0.47), 0.022, 0.008, k("d08a3a"), 5)
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(x * 0.07, 0.26, 0.04), Vector3(x * 0.07, 0, 0.0), 0.016, 0.016, k("d08a3a"), 4)
		"fish":
			b.ball(Vector3(0, 0, 0), Vector3(0.10, 0.20, 0.36), k("c8743a"), 8, 12)
			b.tri(Vector3(0, 0, 0.30), Vector3(0, 0.20, 0.56), Vector3(0, -0.20, 0.56), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, k("d99a50"))
		"jellyfish":
			b.lathe(Vector3(0, 0.6, 0), PackedVector2Array([Vector2(0.55, 0.0), Vector2(0.62, 0.12), Vector2(0.48, 0.42), Vector2(0.20, 0.58), Vector2(0, 0.62)]), k("d8a8c4"), 14)
			for i in 9:
				var a := i * TAU / 9.0
				var c := Color(k("c48ab0"), 0.35)
				b.tube(Vector3(cos(a) * 0.40, 0.62, sin(a) * 0.40), Vector3(cos(a) * 0.30, -0.9 - 0.4 * (i % 3), sin(a) * 0.30), 0.035, 0.008, c, 4, false)
		"fan", "spectators": # people by the road
			var cloth := k(["5f7488", "a8583f", "6f7d50", "c19a4a", "7d6480", "4f6a68"][v])
			var skin := k("c99a78")
			var up := v % 3 == 0
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(x * 0.09, 0.86, 0), Vector3(x * 0.12, 0.03, 0.02), 0.085, 0.06, k(["3e4450", "5a5044", "6a6458"][v % 3]), 7)
				b.ball(Vector3(x * 0.12, 0.04, -0.06), Vector3(0.05, 0.05, 0.13), k("3a302a"), 5, 7)
				var hand := Vector3(x * 0.30, 1.86, -0.08) if up else Vector3(x * 0.24, 0.92, -0.14)
				b.tube(Vector3(x * 0.19, 1.38, 0), hand, 0.055, 0.04, cloth, 6)
				b.ball(hand, Vector3.ONE * 0.05, skin, 5, 7)
			b.lathe(Vector3(0, 0.82, 0), PackedVector2Array([Vector2(0.15, 0), Vector2(0.17, 0.2), Vector2(0.20, 0.48), Vector2(0.15, 0.62), Vector2(0.06, 0.68)]), cloth, 11, Vector3(1.1, 1, 0.75))
			b.ball(Vector3(0, 1.64, -0.01), Vector3(0.10, 0.125, 0.11), skin, 8, 11)
			b.ball(Vector3(0, 1.70, 0.02), Vector3(0.112, 0.10, 0.112), k(["4a3830", "8a7a68", "2e2826", "a07a48"][v % 4]), 7, 10)
		# --- Homes ---
		"house":
			house(b, rng.randf_range(7, 9.5), rng.randf_range(6, 7), [5.4, 3.1, 5.6, 5.2, 7.6][v], rng.randf_range(2.6, 3.4), k(["d8cbb0", "cdbd9c", "c9ad8c", "d9d2c2", "bfae94"][v]), k(["8c5442", "7a4a3c", "6a6e74", "96604a", "5f6468"][v]), rng)
		"cottage", "hobbithole":
			house(b, rng.randf_range(6, 7.5), 5.2, 2.7, 2.7, k(["d9d0bc", "cbbda2", "b9b1a0", "d2c4a4"][v]), k(["6b5a42", "7f6e4c", "5e6266", "8a5642"][v]), rng)
		"barn":
			house(b, 11.0, 7.5, 4.2, 3.6, k("7d5f48" if v == 0 else "8f8676"), k("6a4a3c" if v == 0 else "5a5a58"), rng, {"shut": false, "wood": k("4f3d30")})
		"chalet":
			house(b, 8.5, 7.0, 4.9, 2.2, k("6e4f38" if v < 2 else "84684c"), k("5a5048" if v == 0 else "6a6258"), rng, {"over": 1.2, "foot": k("a09a8e"), "gable": k("5f4430"), "shutters": k("4e6048")})
			b.box(Vector3(0, 2.72, -4.1), Vector3(8.0, 0.14, 1.2), k("5a4230"))
			b.box(Vector3(0, 3.20, -4.65), Vector3(8.0, 0.55, 0.08), k("6a4c36"))
		"villa":
			house(b, 10.0, 7.5, 5.8, 1.6, k(["d6ad7a", "d9c096", "c98f6c"][v]), k("9c5a42"), rng, {"over": 0.8, "shutters": k("55705c")})
			b.box(Vector3(-4.0, 4.2, 1.0), Vector3(2.8, 8.4, 2.8), k(["cfa674", "d2b98e", "c08866"][v]))
			b.lathe(Vector3(-4.0, 8.4, 1.0), PackedVector2Array([Vector2(2.3, 0), Vector2(0, 1.1)]), k("96563f"), 4)
		"hut":
			b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(1.9, 0), Vector2(1.95, 1.9)]), k("a8825c" if v == 0 else "94704e"), 14)
			for i in 4:
				b.lathe(Vector3(0, 1.65 + i * 0.52, 0), PackedVector2Array([Vector2(2.65 - i * 0.66, 0), Vector2(maxf(2.05 - i * 0.70, 0.0), 0.72)]), k("a58c58") * (1.0 - i * 0.06), 14)
			b.box(Vector3(0, 0.85, -1.9), Vector3(0.9, 1.7, 0.2), k("3a2c22"))
		"tent":
			for sg: float in [-1.0, 1.0]:
				b.quad(Vector3(-2.6, 0, sg * 2.1), Vector3(2.6, 0, sg * 2.1), Vector3(2.4, 2.3, 0), Vector3(-2.4, 2.3, 0), k("c8b48c" if v == 0 else "8a5a44"), Vector3(0, 1, sg))
			b.tube(Vector3(-2.8, 2.32, 0), Vector3(2.8, 2.32, 0), 0.05, 0.05, k("5f4a38"), 5)
		"igloo":
			b.ball(Vector3.ZERO, Vector3(2.1, 1.9, 2.1), k("dfe8ee"), 9, 16)
			b.ball(Vector3(0, 0, -2.0), Vector3(0.8, 0.95, 0.9), k("cfdce6"), 7, 11)
			b.ball(Vector3(0, 0, -2.75), Vector3(0.5, 0.62, 0.3), k("4a6078"), 6, 9)
		"bakery":
			house(b, 8.0, 6.5, 4.8, 2.6, k("d9c6a0"), k("8c5442"), rng, {"shutters": k("7a4a3a")})
			b.box(Vector3(0, 1.25, -3.3), Vector3(6.4, 2.1, 0.12), k("3a4a4e"))
			for i in 7:
				b.quad(Vector3(-3.4 + i * 0.97, 2.75, -3.3), Vector3(-2.43 + i * 0.97, 2.75, -3.3), Vector3(-2.43 + i * 0.97, 2.25, -4.6), Vector3(-3.4 + i * 0.97, 2.25, -4.6), k("b5523f" if i % 2 else "e6dcc6"), Vector3(0, 1, -0.4))
		"church":
			var stone_ := k("b9ae98")
			b.box(Vector3(0, 7.0, 0), Vector3(4.6, 14.0, 4.6), stone_)
			for y: float in [4.6, 9.2, 14.0]:
				b.box(Vector3(0, y, 0), Vector3(5.0, 0.3, 5.0), k("9a8f7c"))
			b.lathe(Vector3(0, 14.1, 0), PackedVector2Array([Vector2(3.7, 0), Vector2(2.2, 1.7), Vector2(0.9, 5.6), Vector2(0.0, 9.0)]), k("56626c"), 4)
			b.box(Vector3(0, 11.8, 0), Vector3(1.0, 2.0, 4.72), k("2c3438"))
			b.box(Vector3(0, 11.8, 0), Vector3(4.72, 2.0, 1.0), k("2c3438"))
			b.box(Vector3(0, 1.5, -2.33), Vector3(1.7, 3.0, 0.14), k("5a4232"))
			b.xf = Transform3D(Basis(Vector3.UP, PI * 0.5), Vector3(0, 0, 8.4))
			house(b, 12.0, 8.0, 5.8, 4.2, stone_, k("646c70"), rng, {"shut": false})
			b.xf = Transform3D.IDENTITY
		"castle", "skycastle":
			var st := k("a39b8c") if kind == "castle" else k("e6dccb")
			var rf := k("5a6470") if kind == "castle" else k("8f7a98")
			b.box(Vector3(0, 4.0, 0), Vector3(18, 8, 13), st)
			for i in 9:
				b.box(Vector3(-8 + i * 2.0, 8.4, -6.5), Vector3(1.0, 0.9, 0.6), st * 0.95)
			b.box(Vector3(0, 2.0, -6.6), Vector3(3.0, 4.0, 0.4), k("3c3028"))
			for c: Array in [[-9, -6.5, 13.0, 2.3], [9, -6.5, 12.0, 2.3], [-9, 6.5, 15.0, 2.5], [9, 6.5, 12.5, 2.3], [2, 1, 19.0, 2.9]]:
				b.lathe(Vector3(c[0], -1, c[1]), PackedVector2Array([Vector2(c[3], 0), Vector2(c[3] * 0.94, c[2]), Vector2(c[3] * 1.15, c[2] + 0.3), Vector2(c[3] * 1.15, c[2] + 1.1), Vector2(0, c[2] + 6.0)]), st, 14, Vector3.ONE, [st, st, st, rf])
		"windmill":
			b.lathe(Vector3(0, -0.5, 0), PackedVector2Array([Vector2(3.0, 0), Vector2(2.8, 1.6), Vector2(2.1, 10.0), Vector2(2.4, 10.3), Vector2(2.3, 10.7), Vector2(1.7, 12.2), Vector2(0, 13.0)]), k("8a6f58"), 14, Vector3.ONE, [k("8f8676"), k("6f5c4a"), k("5a4a3c"), k("5a4a3c"), k("4a4440"), k("4a4440")])
			var keep := b.xf
			for i in 4:
				b.xf = Transform3D(Basis(Vector3.BACK, i * PI * 0.5 + 0.5), Vector3(0, 10.9, -2.7))
				b.box(Vector3(0, 4.6, 0), Vector3(0.18, 9.2, 0.16), k("5a4838"))
				b.box(Vector3(0.80, 5.2, 0.05), Vector3(1.4, 7.4, 0.04), k("cfc2a6"))
				for q in 8:
					b.box(Vector3(0.80, 1.8 + q * 0.97, 0), Vector3(1.5, 0.07, 0.08), k("6a5644"))
			b.xf = keep
		"lighthouse":
			b.lathe(Vector3(0, -0.5, 0), PackedVector2Array([Vector2(3.2, 0), Vector2(2.7, 5), Vector2(2.4, 9.5), Vector2(2.1, 14), Vector2(1.9, 18), Vector2(2.6, 18.3), Vector2(2.6, 18.8), Vector2(1.5, 18.9), Vector2(1.5, 21.0), Vector2(1.9, 21.1), Vector2(0, 23.0)]), k("ddd6c6"), 18, Vector3.ONE, [k("ddd6c6"), k("a84c3c"), k("ddd6c6"), k("a84c3c"), k("6a6460"), k("6a6460"), k("6a6460"), k("e8c878"), k("8c4032"), k("8c4032")])
		"pagoda":
			for i in 5:
				var w := 5.6 - i * 0.75
				b.box(Vector3(0, 1.4 + i * 3.0, 0), Vector3(w * 0.72, 2.4, w * 0.72), k("9c4a38"))
				b.box(Vector3(0, 1.4 + i * 3.0, 0), Vector3(w * 0.74, 1.4, w * 0.50), k("d8cbb0"))
				b.lathe(Vector3(0, 2.5 + i * 3.0, 0), PackedVector2Array([Vector2(w * 0.98, 0.0), Vector2(w * 0.72, 0.42), Vector2(w * 0.42, 1.0)]), k("4a545c"), 4)
			b.tube(Vector3(0, 15.4, 0), Vector3(0, 19.0, 0), 0.10, 0.03, k("a8884a"), 6)
		"torii":
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(x * 4.4, -0.3, 0), Vector3(x * 4.0, 6.6, 0), 0.30, 0.26, k("a8452f"), 10)
			b.box(Vector3(0, 5.5, 0), Vector3(9.2, 0.42, 0.36), k("a8452f"))
			b.box(Vector3(0, 6.8, 0), Vector3(11.0, 0.50, 0.60), k("a8452f"))
			b.box(Vector3(0, 7.16, 0), Vector3(11.8, 0.24, 0.80), k("3a3634"))
		"ruin":
			for i in 6:
				b.box(Vector3(rng.randf_range(-0.2, 0.2), 0.9 + i * 1.7, 0), Vector3(13.0 - i * 2.1, 1.75, 13.0 - i * 2.1), k("7d7a68") * (0.92 + 0.05 * (i % 3)))
			b.box(Vector3(0, 11.4, 0), Vector3(3.4, 2.2, 3.0), k("8a8672"))
			b.box(Vector3(0, 5.2, -5.6), Vector3(2.6, 11.0, 2.4), k("8f8b76"))
		"pyramid":
			b.lathe(Vector3(0, -2, 0), PackedVector2Array([Vector2(74, 0), Vector2(0, 62)]), k("c4a06c"), 4)
		# --- Stone, ice, fire ---
		"rock":
			stone(b, Vector3(0, 0.30, 0), Vector3(rng.randf_range(0.7, 1.1), rng.randf_range(0.5, 0.95), rng.randf_range(0.7, 1.0)), k("85827a"), rng)
			if v % 2:
				stone(b, Vector3(0.95, 0.12, 0.35), Vector3(0.45, 0.32, 0.40), k("7c796f"), rng)
		"lavarock":
			stone(b, Vector3(0, 0.3, 0), Vector3(1.0, 0.85, 0.9), k("3d3634"), rng, 0.6)
		"monolith":
			b.box(Vector3(0, 2.2, 0), Vector3(2.0, 4.5, 0.5), k("17181c"))
		"stones":
			for i in 7:
				var a := i * TAU / 7.0
				b.xf = Transform3D(Basis(Vector3.UP, -a) * Basis(Vector3.RIGHT, rng.randf_range(-0.10, 0.10)), Vector3(cos(a) * 6.0, 0, sin(a) * 6.0))
				stone(b, Vector3(0, 1.5, 0), Vector3(0.5, rng.randf_range(1.6, 2.4), 0.85), k("77766e"), rng, 0.22)
			b.xf = Transform3D.IDENTITY
		"serac", "iceberg":
			var big := 1.0 if kind == "serac" else 2.2
			for i in 4:
				stone(b, Vector3(rng.randf_range(-1.4, 1.4), 1.8, rng.randf_range(-1.0, 1.0)) * big, Vector3(rng.randf_range(0.8, 1.3), rng.randf_range(2.2, 4.6), rng.randf_range(0.8, 1.3)) * big, k(["b9d2e0", "d4e3ec", "9cc4da"][i % 3]), rng, 0.5)
		"icearch", "coralarch":
			var c := k("b9d4e2") if kind == "icearch" else k("8f7a78")
			for i in 11:
				var a := PI * i / 10.0
				stone(b, Vector3(cos(a) * 6.4, sin(a) * 7.0 - 0.3, 0), Vector3(1.4, 1.3, 1.5), c * (0.9 + 0.1 * (i % 3)), rng, 0.4)
		"crater":
			b.lathe(Vector3(0, -0.5, 0), PackedVector2Array([Vector2(4.6, 0.3), Vector2(3.7, 1.15), Vector2(3.1, 1.1), Vector2(2.2, 0.62), Vector2(0.0, 0.52)]), k("8f8e90"), 18)
		"fumarole":
			stone(b, Vector3(0, 0.2, 0), Vector3(1.5, 0.7, 1.4), k("6a5c44"), rng, 0.4)
			for i in 5:
				b.ball(Vector3(sin(i * 1.7) * 0.25, 1.2 + i * 0.85, cos(i * 2.1) * 0.2), Vector3.ONE * (0.42 + i * 0.16), Color(k("cfc8c2"), 0.42), 7, 10)
		"coral":
			var c := k(["b8604f", "c98a58", "a86a8c", "c9a85c"][v])
			for i in 9:
				var a := i * 2.4
				var p := Vector3(cos(a) * 0.35, 0, sin(a) * 0.35)
				for q in 4:
					var e := p + Vector3(cos(a + q * 0.7) * 0.18, 0.42, sin(a + q * 0.7) * 0.18)
					b.tube(p, e, 0.12 - q * 0.02, 0.10 - q * 0.02, c * (0.85 + q * 0.09), 6)
					p = e
		"volcano", "terril", "peak":
			var c := k("443a37" if kind != "peak" else "8c9096")
			b.lathe(Vector3(0, -6, 0), PackedVector2Array([Vector2(90, 0), Vector2(58, 18), Vector2(30, 44), Vector2(10, 66), Vector2(7, 64), Vector2(0, 60)]), c, 20)
		# --- By the road ---
		"milestone":
			b.box(Vector3(0, 0.36, 0), Vector3(0.36, 0.72, 0.26), k("d9d2c2"))
			b.lathe(Vector3(0, 0.70, 0), PackedVector2Array([Vector2(0.19, 0), Vector2(0.16, 0.10), Vector2(0, 0.17)]), k("c9a040"), 10, Vector3(1, 1, 0.72))
		"pole":
			b.tube(Vector3(0, -0.3, 0), Vector3(0.05, 7.6, 0), 0.13, 0.09, k("6a5a4a"), 8)
			b.tube(Vector3(0, 7.0, -0.8), Vector3(0, 7.0, 0.8), 0.05, 0.05, k("6a5a4a"), 5)
			for x: float in [-0.7, 0.7]:
				b.ball(Vector3(0, 7.14, x), Vector3(0.05, 0.09, 0.05), k("cfcabd"), 4, 6)
		"bale":
			b.tube(Vector3(-0.62, 0.72, 0), Vector3(0.62, 0.72, 0), 0.74, 0.74, k("b99a58"), 18)
			b.tube(Vector3(-0.64, 0.72, 0), Vector3(0.64, 0.72, 0), 0.36, 0.36, k("a4864a"), 12)
		"flag":
			b.tube(Vector3.ZERO, Vector3(0, 3.0, 0), 0.03, 0.025, k("8a7a66"), 5)
			for i in 6:
				b.quad(Vector3(i * 0.2, 2.95, 0), Vector3((i + 1) * 0.2, 2.95, 0), Vector3((i + 1) * 0.2, 2.25, 0), Vector3(i * 0.2, 2.25, 0), Color(k("c9a040"), lerpf(0.5, 0.1, i / 5.0)), Vector3.BACK)
		"lantern":
			b.box(Vector3(0, 0.2, 0), Vector3(0.7, 0.4, 0.7), k("85837a"))
			b.tube(Vector3(0, 0.4, 0), Vector3(0, 1.2, 0), 0.14, 0.12, k("85837a"), 8)
			b.box(Vector3(0, 1.42, 0), Vector3(0.5, 0.42, 0.5), k("d9b26a"))
			b.lathe(Vector3(0, 1.62, 0), PackedVector2Array([Vector2(0.56, 0), Vector2(0.12, 0.34), Vector2(0, 0.5)]), k("77756c"), 6)
		"umbrella":
			b.tube(Vector3.ZERO, Vector3(0.12, 2.3, 0), 0.03, 0.03, k("cfc6b4"), 5)
			b.lathe(Vector3(0.12, 1.95, 0), PackedVector2Array([Vector2(1.35, 0), Vector2(0.75, 0.34), Vector2(0, 0.5)]), k("c9705a"), 10, Vector3.ONE)
		"boat":
			b.ball(Vector3(0, 0.25, 0), Vector3(0.85, 0.62, 2.4), k("7d4f3c"), 8, 14)
			b.ball(Vector3(0, 0.52, 0), Vector3(0.70, 0.42, 2.1), k("b89c74"), 6, 13)
			b.tube(Vector3(0, 0.4, -0.3), Vector3(0, 5.6, -0.2), 0.07, 0.04, k("6a5442"), 6)
			b.tri(Vector3(0, 5.4, -0.15), Vector3(0, 1.1, -0.15), Vector3(0, 1.1, 2.2), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, k("d9cfb8"))
			b.tri(Vector3(0, 5.0, -0.30), Vector3(0, 1.0, -0.35), Vector3(0, 0.95, -2.1), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, k("c9bda2"))
		"tractor":
			b.box(Vector3(0, 1.15, -0.7), Vector3(0.85, 0.75, 1.7), k("8c4434"))
			b.box(Vector3(0, 1.75, 0.75), Vector3(1.25, 1.35, 1.1), k("8c4434"))
			b.box(Vector3(0, 1.95, 0.75), Vector3(1.29, 0.75, 0.9), k("3a4a50"))
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(x * 0.55, 0.78, 0.85), Vector3(x * 1.0, 0.78, 0.85), 0.78, 0.78, k("2c2a2a"), 16)
				b.tube(Vector3(x * 0.98, 0.78, 0.85), Vector3(x * 1.03, 0.78, 0.85), 0.36, 0.36, k("b89a4a"), 12)
				b.tube(Vector3(x * 0.45, 0.45, -1.2), Vector3(x * 0.75, 0.45, -1.2), 0.45, 0.45, k("2c2a2a"), 13)
		"cactus":
			b.tube(Vector3(0, -0.2, 0), Vector3(0, 3.6, 0), 0.26, 0.21, k("5f7a4a"), 10)
			b.ball(Vector3(0, 3.6, 0), Vector3(0.21, 0.24, 0.21), k("5f7a4a"), 6, 10)
			for x: float in [-1.0, 1.0]:
				b.tube(Vector3(0, 1.4 + x * 0.3, 0), Vector3(x * 0.75, 1.55 + x * 0.3, 0), 0.15, 0.15, k("5f7a4a"), 8)
				b.tube(Vector3(x * 0.75, 1.5 + x * 0.3, 0), Vector3(x * 0.78, 2.6 + x * 0.2, 0), 0.15, 0.12, k("688450"), 8)
		"snowman":
			b.ball(Vector3(0, 0.42, 0), Vector3.ONE * 0.52, k("e6edf1"), 9, 13)
			b.ball(Vector3(0, 1.10, 0), Vector3.ONE * 0.37, k("e6edf1"), 8, 12)
			b.ball(Vector3(0, 1.62, 0), Vector3.ONE * 0.25, k("e6edf1"), 8, 11)
			b.tube(Vector3(0, 1.62, -0.22), Vector3(0, 1.60, -0.50), 0.04, 0.008, k("c9743a"), 5)
		"headframe":
			for x: float in [-1.0, 1.0]:
				for z: float in [-1.0, 1.0]:
					b.tube(Vector3(x * 4.5, 0, z * 4.0), Vector3(x * 1.4, 22, z * 1.2), 0.30, 0.22, k("5a4a46"), 5)
			for y: float in [6.0, 12.0, 18.0]:
				b.box(Vector3(0, y, 0), Vector3(9.0 - y * 0.33, 0.28, 8.0 - y * 0.30), k("63524c"))
			b.box(Vector3(0, 22.4, 0), Vector3(4.6, 0.5, 4.0), k("5a4a46"))
			b.ring(Vector3(0, 24.4, 0), 2.0, 0.13, k("4a3c3a"), 24)
			b.xf = Transform3D(Basis(), Vector3(12, 0, 3))
			house(b, 12, 9, 6, 3, k("8f5e4a"), k("5a5450"), rng, {"shut": false})
			b.xf = Transform3D.IDENTITY
		"skilift":
			b.tube(Vector3.ZERO, Vector3(0, 9, 0), 0.28, 0.20, k("6a7074"), 9)
			b.box(Vector3(0, 9.0, 0), Vector3(5.0, 0.3, 0.3), k("6a7074"))
			for x: float in [-2.3, 2.3]:
				b.tube(Vector3(x, 9.0, 0), Vector3(x, 6.6, 0), 0.03, 0.03, k("4a4e52"), 4)
				b.box(Vector3(x, 6.3, 0), Vector3(1.3, 0.12, 0.6), k("8c4434"))
		"rocket":
			b.lathe(Vector3(0, 1.6, 0), PackedVector2Array([Vector2(1.0, 0), Vector2(1.7, 3.0), Vector2(1.75, 7.0), Vector2(1.2, 11.0), Vector2(0, 14.0)]), k("cfcac0"), 16, Vector3.ONE, [k("8c4434"), k("cfcac0"), k("cfcac0"), k("8c4434")])
			for i in 3:
				var a := i * TAU / 3.0
				b.tube(Vector3(cos(a) * 1.2, 4.0, sin(a) * 1.2), Vector3(cos(a) * 3.3, 0, sin(a) * 3.3), 0.35, 0.16, k("8c4434"), 7)
		"rover":
			b.box(Vector3(0, 0.85, 0), Vector3(1.4, 0.35, 2.2), k("bfb9ac"))
			b.tube(Vector3(0.3, 1.0, -0.7), Vector3(0.3, 2.1, -0.7), 0.05, 0.05, k("8a8578"), 6)
			b.box(Vector3(0.3, 2.2, -0.75), Vector3(0.45, 0.26, 0.2), k("d0c9ba"))
			for x: float in [-0.8, 0.8]:
				for z: float in [-0.9, 0.0, 0.9]:
					b.tube(Vector3(x - 0.12, 0.34, z), Vector3(x + 0.12, 0.34, z), 0.34, 0.34, k("4a4844"), 12)
		"floatisle":
			var sides := 16
			for i in 5:
				b.lathe(Vector3.ZERO, PackedVector2Array([Vector2([9.0, 7.6, 5.4, 3.2, 1.4][i], -[0.0, 2.6, 5.6, 8.8, 11.6][i]), Vector2([9.0, 7.6, 5.4, 3.2, 1.4, 0.0][i + 1] if i < 4 else 0.0, -[0.0, 2.6, 5.6, 8.8, 11.6, 13.6][i + 1])]), k("756a5e") * (1.0 - i * 0.05), sides)
			b.ball(Vector3(0, -0.4, 0), Vector3(9.0, 1.3, 9.0), k("5f7a44"), 6, sides)
		"balloon":
			b.lathe(Vector3(0, 3.4, 0), PackedVector2Array([Vector2(0.7, 0), Vector2(2.6, 2.4), Vector2(4.2, 5.4), Vector2(4.0, 8.4), Vector2(2.4, 10.8), Vector2(0, 11.8)]), k("b5523f"), 18, Vector3.ONE, [k("8c3f32"), k("c9a04a"), k("b5523f"), k("c9a04a"), k("8c3f32")])
			b.box(Vector3(0, 0.6, 0), Vector3(1.4, 1.1, 1.4), k("7a5c40"))
			for x: float in [-0.6, 0.6]:
				for z: float in [-0.6, 0.6]:
					b.tube(Vector3(x, 1.1, z), Vector3(x, 3.5, z), 0.02, 0.02, k("4a3c30"), 3)
		"shipwreck":
			for i in 11:
				var z := (i - 5) * 1.5
				var r := 2.6 * sqrt(maxf(1.0 - pow(z / 9.0, 2.0), 0.05))
				for q in 6:
					var a0 := PI + PI * q / 6.0
					var a1 := PI + PI * (q + 1) / 6.0
					if rng.randf() < 0.75:
						b.tube(Vector3(cos(a0) * r, 2.2 + sin(a0) * 2.0, z), Vector3(cos(a1) * r, 2.2 + sin(a1) * 2.0, z), 0.12, 0.12, k("4f4032"), 5, false)
			b.tube(Vector3(0, 0.4, 1), Vector3(1.6, 9.0, 0.4), 0.22, 0.10, k("4f4032"), 7)
		"bench":
			b.box(Vector3(0, 0.45, 0), Vector3(1.7, 0.07, 0.45), k("7a5f46"))
			b.box(Vector3(0, 0.80, 0.22), Vector3(1.7, 0.34, 0.06), k("7a5f46"))
			for x: float in [-0.75, 0.75]:
				b.box(Vector3(x, 0.4, 0.1), Vector3(0.07, 0.85, 0.5), k("3a3836"))
		"iceCream", "cart":
			b.box(Vector3(0, 0.85, 0), Vector3(1.5, 0.75, 0.8), k("d9cdb6"))
			b.box(Vector3(0, 0.95, -0.41), Vector3(1.5, 0.22, 0.04), k("a8584a"))
			for x: float in [-0.6, 0.6]:
				b.tube(Vector3(x - 0.04, 0.36, 0), Vector3(x + 0.04, 0.36, 0), 0.36, 0.36, k("4a4038"), 14)
			b.tube(Vector3(0, 1.2, 0), Vector3(0, 2.6, 0), 0.03, 0.03, k("8a7c6a"), 5)
			b.lathe(Vector3(0, 2.4, 0), PackedVector2Array([Vector2(1.2, 0), Vector2(0.65, 0.30), Vector2(0, 0.44)]), k("c4705c"), 10)
		_:
			return false
	return true
