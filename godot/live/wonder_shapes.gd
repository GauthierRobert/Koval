class_name WonderShapes
## The models of the wonders (see wonders.gd): islands, colossus, great tree, airship, whale,
## lantern fish, moon hare, light bearers, ring of stones. Metres, facing -Z, feet at y = 0.
## `made` holds the parts of each by name; what shines is apart from what the sun lights.

static var made := {}


## The things to make before a ride, one a call, so that the loading screen keeps moving.
static func recipes() -> Array[Callable]:
	return [
		func() -> void: _isle(0), func() -> void: _isle(1), func() -> void: _isle(2),
		_colossus, _great_tree, _airship, _whale, _fish, _hare,
		func() -> void: _folk(0), func() -> void: _folk(1), func() -> void: _folk(2), _signs,
	]


static func _k(hex: String) -> Color:
	return Paint.k(hex)


## A boulder worn round: a ball knocked about by noise, smooth, paler and mossed on top.
static func _boulder(b: Builder, at: Vector3, r: Vector3, col: Color, rng: RandomNumberGenerator, rough := 0.14) -> void:
	var n := FastNoiseLite.new()
	n.seed = rng.randi() % 9999
	n.frequency = 0.8
	var rows := 12
	var sides := 18
	var place := func(i: int, j: int) -> Vector3:
		var a := PI * i / rows
		var c := TAU * (j % sides) / sides
		var e := Vector3(sin(a) * cos(c), cos(a), sin(a) * sin(c))
		return at + e * r * (1.0 + rough * 1.9 * n.get_noise_3dv(e * 1.5) + rough * 0.6 * n.get_noise_3dv(e * 4.0))
	var facing := func(i: int, j: int) -> Vector3:
		var e: Vector3 = ((place.call(i, j) as Vector3) - at) / (r * r)
		if i > 0 and i < rows:
			var u: Vector3 = place.call(i, j + 1) - place.call(i, j + sides - 1)
			var v: Vector3 = place.call(i + 1, j) - place.call(i - 1, j)
			var m := u.cross(v).normalized()
			return m if m.dot(e) > 0.0 else -m
		return e.normalized()
	for i in rows:
		for j in sides:
			var p: Array[Vector3] = []
			var q: Array[Vector3] = []
			for k: Vector2i in [Vector2i(i, j), Vector2i(i, j + 1), Vector2i(i + 1, j + 1), Vector2i(i + 1, j)]:
				p.append(place.call(k.x, k.y))
				q.append(facing.call(k.x, k.y))
			var up := (q[0].y + q[2].y) * 0.5
			var c := col * (0.90 + 0.16 * smoothstep(-0.6, 0.8, up)) * rng.randf_range(0.97, 1.03)
			c = c.lerp(_k("6f7f45"), 0.75 * smoothstep(0.55, 0.92, up + 0.35 * n.get_noise_3dv(p[0] * 0.9)))
			c.a = 1.0
			if i > 0:
				b.tri(p[0], p[1], p[2], q[0], q[1], q[2], c)
			if i < rows - 1:
				b.tri(p[0], p[2], p[3], q[0], q[2], q[3], c)


## A long body along Z: rings of [z, y, half width, half height]; `hue` colours each facet.
static func _body(b: Builder, rings: Array, sides: int, hue: Callable) -> void:
	for i in rings.size() - 1:
		var p: Array = rings[i]
		var q: Array = rings[i + 1]
		for j in sides:
			var pts: Array[Vector3] = []
			var nn: Array[Vector3] = []
			for c: Array in [[p, j], [p, j + 1], [q, j + 1], [q, j]]:
				var r: Array = c[0]
				var a: float = TAU * c[1] / sides
				pts.append(Vector3(cos(a) * r[2], r[1] + sin(a) * r[3], r[0]))
				var slope: float = (p[2] + p[3] - q[2] - q[3]) / (2.0 * maxf(absf(q[0] - p[0]), 0.01))
				nn.append(Vector3(cos(a) / maxf(r[2], 0.05), sin(a) / maxf(r[3], 0.05), 0).normalized() + Vector3(0, 0, slope))
			var col: Color = hue.call(float(i) / (rings.size() - 1), (j + 0.5) / sides)
			b.tri(pts[0], pts[1], pts[2], nn[0].normalized(), nn[1].normalized(), nn[2].normalized(), col)
			b.tri(pts[0], pts[2], pts[3], nn[0].normalized(), nn[2].normalized(), nn[3].normalized(), col)


## Lights: [place, radius, colour] each; the shader turns them to the eye.
static func _lights(list: Array) -> ArrayMesh:
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var uv := PackedVector2Array()
	var uv2 := PackedVector2Array()
	var col := PackedColorArray()
	for l: Array in list:
		for c: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 0), Vector2(1, 1), Vector2(0, 1)]:
			v.append(l[0])
			n.append(Vector3.UP)
			uv.append(c)
			uv2.append(Vector2(l[1], 0))
			col.append(Color((l[2] as Color).r, (l[2] as Color).g, (l[2] as Color).b, 1.0))
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_NORMAL] = n
	a[Mesh.ARRAY_TEX_UV] = uv
	a[Mesh.ARRAY_TEX_UV2] = uv2
	a[Mesh.ARRAY_COLOR] = col
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


static func _leafage(puffs: Array, cards: int, size: float, cell: int, salt: int) -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = salt
	var m := ArrayMesh.new()
	Flora._foliage(m, puffs, cards, size, cell, rng, 1)
	return m


## An island in the sky: strata of rock hanging down to a point, a meadow, a grove, somebody's
## house, a stream that leaves by the edge.
static func _isle(v: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 40 + v * 17
	var b := Builder.new()
	var wide: float = [34.0, 20.0, 13.0][v]
	var deep: float = [40.0, 30.0, 17.0][v]
	var sides := 26
	var rough := FastNoiseLite.new()
	rough.seed = 5 + v
	rough.frequency = 0.9
	var rim := func(a: float) -> float:
		return wide * (1.0 + 0.34 * rough.get_noise_2d(cos(a) * 1.3, sin(a) * 1.3))
	var top := func(a: float, r: float) -> float: # the meadow rises to a knoll
		return 3.4 * (1.0 - r * r) + 1.4 * rough.get_noise_2d(cos(a) * r * 2.0 + 7.0, sin(a) * r * 2.0)
	var rock := [_k("8c8272"), _k("a0927c"), _k("776e62"), _k("948670")]
	var steps := 9
	for i in steps:
		var t0 := float(i) / steps
		var t1 := float(i + 1) / steps
		for j in sides:
			var q: Array[Vector3] = []
			for c: Array in [[t0, j], [t0, j + 1], [t1, j + 1], [t1, j]]:
				var a := TAU * (int(c[1]) % sides) / sides
				var t: float = c[0]
				# Broad shoulders, then a taper with ledges; ribs run down it.
				var r: float = rim.call(a) * pow(1.0 - t, 0.62) * (1.0 + 0.22 * rough.get_noise_2d(a * 2.2 + 30.0, t * 5.0) * signf(t))
				if t >= 1.0:
					r = 0.0
				var y: float = -deep * t * (1.0 + 0.40 * rough.get_noise_2d(cos(a) * 1.6 + 4.0, sin(a) * 1.6 + 4.0)) + (top.call(a, 1.0) if t == 0.0 else 0.0)
				q.append(Vector3(cos(a) * r, y, sin(a) * r))
			var col: Color = rock[(i * 3 + rng.randi() % 2) % 4] * rng.randf_range(0.88, 1.10)
			if i == 0:
				col = col.lerp(_k("5f7a42"), 0.55) # turf hangs over the edge
			col.a = 1.0
			b.quad(q[0], q[1], q[2], q[3], col, (q[0] + q[2]) * Vector3(1, 0, 1) + Vector3(0, -wide * 0.3, 0))
	for i in 5: # the meadow
		for j in sides:
			var q: Array[Vector3] = []
			for c: Array in [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]:
				var a := TAU * (int(c[1]) % sides) / sides
				var r: float = c[0] / 5.0
				q.append(Vector3(cos(a) * rim.call(a) * r, top.call(a, r), sin(a) * rim.call(a) * r))
			b.quad(q[0], q[1], q[2], q[3], _k("7f9a4c").lerp(_k("a9ac58"), rng.randf()), Vector3.UP)
	for i in [7, 5, 3][v]: # stones shaken loose keep it company
		var a := rng.randf() * TAU
		var r := wide * rng.randf_range(0.9, 1.45)
		var s := rng.randf_range(0.7, 2.4)
		Props.stone(b, Vector3(cos(a) * r, -deep * rng.randf_range(0.15, 0.75), sin(a) * r), Vector3(s, s * 1.3, s), rock[i % 4], rng)
	var lights: Array = []
	if v < 2:
		b.xf = Transform3D(Basis(Vector3.UP, 2.4 + v), Vector3(wide * 0.18, 2.3, -wide * 0.12))
		Props.house(b, 7.5, 6.0, 5.2, 3.4, _k("e3d8bf"), _k("b0573c") if v == 0 else _k("5f7480"), rng)
		if v == 0: # and a watch tower with a lamp
			b.lathe(Vector3(7.2, -0.5, 1.0), PackedVector2Array([Vector2(2.1, 0), Vector2(1.7, 12.5), Vector2(2.4, 13.2), Vector2(2.4, 14.4), Vector2(0, 19.5)]), _k("d3c6aa"), 12, Vector3.ONE, [_k("d3c6aa"), _k("a89a80"), _k("4f463c"), _k("5f7480")])
			lights.append([b.xf * Vector3(7.2, 13.8, 1.0), 6.0, Color(1.0, 0.72, 0.34)])
		lights.append([b.xf * Vector3(0, 2.5, 0), 4.0, Color(0.7, 0.45, 0.2)])
		b.xf = Transform3D.IDENTITY
	var puffs: Array = []
	for i in [16, 9, 6][v]: # the grove: masses of leaves on short trunks
		var a := rng.randf_range(1.6, 5.6)
		var r := rng.randf_range(0.25, 0.86)
		var at := Vector3(cos(a) * rim.call(a) * r, top.call(a, r), sin(a) * rim.call(a) * r)
		var h := rng.randf_range(3.5, 8.5)
		b.tube(at - Vector3.UP, at + Vector3(0.3, h, 0.2), 0.45, 0.22, _k("6a5846"), 6, false)
		for q in 4:
			puffs.append([at + Vector3(rng.randf_range(-2.4, 2.4), h + rng.randf_range(-0.6, 2.6), rng.randf_range(-2.4, 2.4)), Vector3(2.6, 2.0, 2.6) * rng.randf_range(0.75, 1.2)])
	for i in 20: # creepers trail from the rim
		var a := rng.randf() * TAU
		for q in rng.randi_range(1, 4):
			puffs.append([Vector3(cos(a), 0, sin(a)) * rim.call(a) * (1.0 - 0.03 * q) + Vector3.UP * (-0.8 - q * 1.7), Vector3(1.3, 1.3, 1.3) * (1.2 - q * 0.16)])
	var out := {"rock": b.mesh(), "leaves": _leafage(puffs, 8, 2.1, 0, 3 + v), "tint": Color(0.16, 0.24, 0.05, 0.35)}
	if v < 2: # the stream
		var a := 0.55
		var lip := Vector3(cos(a), 0, sin(a)) * (rim.call(a) as float) + Vector3.UP * 0.6
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var side := Vector3(-sin(a), 0, cos(a)) * (2.3 if v == 0 else 1.4)
		for i in 10:
			for c: Array in [[0, i], [1, i], [1, i + 1], [0, i], [1, i + 1], [0, i + 1]]:
				var t: float = c[1] / 10.0
				st.set_uv(Vector2(c[0], t))
				st.add_vertex(lip + Vector3(cos(a), 0, sin(a)) * (0.4 + 3.2 * sqrt(t)) + side * (c[0] * 2.0 - 1.0) * (1.0 + t * 1.3) + Vector3.DOWN * deep * 1.5 * t)
		out["fall"] = st.commit()
	if not lights.is_empty():
		out["lights"] = _lights(lights)
	made["isle%d" % v] = out


## Somebody sat down here to rest, a few thousand years ago: boulders settled into knees, back
## and bowed head, moss over all of it, a rowan on one shoulder. It opens its eyes at bells.
static func _colossus() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 8
	var b := Builder.new()
	var s1 := _k("8f8a7c")
	var s2 := _k("7f7b70")
	var s3 := _k("9c9584")
	var rock := func(at: Vector3, r: Vector3, c: Color, rough := 0.16) -> void:
		_boulder(b, at, r, c, rng, rough)
	# Facing -Z: a heavy seat, a round back, arms round the knees.
	rock.call(Vector3(0, 2.2, 1.4), Vector3(4.9, 3.4, 4.1), s2)
	rock.call(Vector3(0, 6.2, 1.9), Vector3(4.4, 4.1, 3.4), s1)
	rock.call(Vector3(0, 8.6, 1.2), Vector3(4.7, 2.5, 2.9), s3)
	for sg: float in [-1.0, 1.0]:
		rock.call(Vector3(sg * 4.3, 8.0, 0.8), Vector3(1.9, 1.9, 1.9), s1)
		rock.call(Vector3(sg * 5.0, 5.8, -0.6), Vector3(1.35, 2.5, 1.45), s2)
		rock.call(Vector3(sg * 3.7, 3.9, -3.1), Vector3(1.2, 1.2, 2.5), s1)
		rock.call(Vector3(sg * 1.3, 4.0, -4.9), Vector3(1.5, 0.95, 0.95), s3)
		rock.call(Vector3(sg * 2.5, 3.3, -2.7), Vector3(1.75, 3.0, 1.9), s1)
		rock.call(Vector3(sg * 2.5, 0.7, -4.6), Vector3(1.6, 1.1, 2.4), s2)
		for q in 3:
			rock.call(Vector3(sg * (1.8 + q * 0.75), 0.35, -6.6), Vector3(0.5, 0.55, 0.6), s3, 0.1)
	for i in 9: # what fell from it
		var a := rng.randf() * TAU
		var r := rng.randf_range(0.4, 1.2)
		rock.call(Vector3(cos(a) * rng.randf_range(6.5, 9.5), 0.2, sin(a) * rng.randf_range(6.0, 8.5)), Vector3(r, r * 0.8, r), s2, 0.3)
	for sg: float in [-1.0, 1.0]: # rings cut in the arms by those who came first
		for q in 7:
			b.xf = Transform3D(Basis(Vector3.FORWARD, q * TAU / 7.0), Vector3(sg * 5.2, 6.2, -2.02))
			b.box(Vector3(0, 0.62, 0), Vector3(0.30, 0.12, 0.10), _k("5d594f"))
	b.xf = Transform3D.IDENTITY
	b.tube(Vector3(-4.3, 9.4, 1.0), Vector3(-4.6, 13.0, 1.3), 0.26, 0.12, _k("6a5846"), 6, false)
	var rock_mesh := b.mesh()
	b = Builder.new()
	rng.seed = 21
	_boulder(b, Vector3(0, 0.4, 0), Vector3(2.75, 2.45, 2.5), s3, rng, 0.10)
	_boulder(b, Vector3(0, 1.30, -1.35), Vector3(2.3, 0.55, 1.0), s1, rng, 0.08) # brow
	_boulder(b, Vector3(0, -0.20, -2.45), Vector3(0.42, 0.55, 0.42), s1, rng, 0.08) # nose
	_boulder(b, Vector3(0, -1.15, -0.75), Vector3(2.15, 0.95, 1.45), s1, rng, 0.10) # jaw
	for sg: float in [-1.0, 1.0]:
		b.ball(Vector3(sg * 1.08, 0.18, -2.18), Vector3(0.56, 0.44, 0.30), _k("4f4b44"), 7, 12)
		_boulder(b, Vector3(sg * 2.7, 0.2, 0.0), Vector3(0.42, 0.85, 0.65), s2, rng, 0.12)
	for i in 8: # a smile worn into the stone
		var x := lerpf(-0.62, 0.62, i / 7.0)
		b.ball(Vector3(x, -1.12 + x * x * 0.45, -2.10 - 0.10 * (1.0 - x * x)), Vector3(0.13, 0.055, 0.12), _k("4f4b44"), 4, 7)
	var eyes := Builder.new()
	for sg: float in [-1.0, 1.0]:
		eyes.ball(Vector3(sg * 1.08, 0, 0), Vector3(0.44, 0.34, 0.20), Color(1.0, 0.74, 0.28), 8, 14)
	var puffs: Array = []
	for i in 26: # moss and fern in the folds, a small tree on the shoulder
		var a := rng.randf() * TAU
		puffs.append([Vector3(cos(a) * rng.randf_range(2.0, 4.6), rng.randf_range(9.2, 10.6), 1.4 + sin(a) * 2.0), Vector3.ONE * rng.randf_range(0.5, 1.0)])
	for i in 9:
		puffs.append([Vector3(-4.4 + rng.randf_range(-1.5, 1.5), 13.2 + rng.randf_range(-0.8, 1.6), 1.2 + rng.randf_range(-1.5, 1.5)), Vector3.ONE * rng.randf_range(0.9, 1.4)])
	for i in 16:
		var a := rng.randf() * TAU
		puffs.append([Vector3(cos(a) * 6.2, 0.6, sin(a) * 5.6), Vector3(1.1, 0.8, 1.1) * rng.randf_range(0.7, 1.2)])
	made["colossus"] = {"rock": rock_mesh, "head": b.mesh(), "eyes": eyes.mesh(), "leaves": _leafage(puffs, 12, 0.85, 3, 5),
		"shine": _lights([[Vector3(-1.08, 0, -0.3), 1.5, Color(1.0, 0.62, 0.2)], [Vector3(1.08, 0, -0.3), 1.5, Color(1.0, 0.62, 0.2)]]), "tint": Color(0.13, 0.21, 0.045, 0.35)}


## Older than the villages: a bole one could live in, and somebody does; lamps hang from it.
static func _great_tree() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 77
	var b := Builder.new()
	var bark := _k("6b5a48")
	var line: Array[Vector3] = [Vector3(0, -1.5, 0), Vector3(0.3, 4.5, 0.2), Vector3(-0.5, 9.5, 0.6), Vector3(0.4, 14.0, -0.2), Vector3(-0.3, 18.5, 0.3), Vector3(0.5, 23.0, 0.0)]
	var girth := [3.5, 2.7, 2.35, 2.05, 1.55, 0.9]
	for i in 5:
		b.tube(line[i], line[i + 1], girth[i], girth[i + 1], bark, 16, false)
		for q in 5: # the bole is many stems grown together
			var a := q * TAU / 5.0 + i * 0.22
			var a1 := a + 0.22
			b.tube(line[i] + Vector3(cos(a), 0, sin(a)) * girth[i] * 0.78, line[i + 1] + Vector3(cos(a1), 0, sin(a1)) * girth[i + 1] * 0.78, girth[i] * 0.42, girth[i + 1] * 0.42, bark * rng.randf_range(0.86, 1.1), 7, false)
	for i in 11: # roots wander off
		var a := i * TAU / 11.0 + rng.randf() * 0.3
		var o := Vector3(cos(a), 0, sin(a))
		var mid := o * rng.randf_range(4.2, 5.6) + Vector3.UP * rng.randf_range(0.5, 1.2)
		b.tube(o * 2.2 + Vector3.UP * 3.0, mid, 1.15, 0.62, bark, 7, false)
		b.tube(mid, o.rotated(Vector3.UP, rng.randf_range(-0.4, 0.4)) * rng.randf_range(8.0, 11.0) - Vector3.UP * 0.7, 0.62, 0.16, bark, 6, false)
	var puffs: Array = []
	var lights: Array = []
	var lamps := Builder.new()
	for i in 15:
		var a := i * 2.39996
		var o := Vector3(cos(a), 0, sin(a))
		var t := (i + 0.5) / 15.0
		var from := line[2].lerp(line[5], t)
		var reach := lerpf(16.0, 7.5, t) * rng.randf_range(0.85, 1.1)
		var knee := from + o * reach * 0.5 + Vector3.UP * reach * 0.20
		var tip := from + o * reach + Vector3.UP * reach * lerpf(0.26, 0.75, t)
		b.tube(from, knee, lerpf(1.15, 0.6, t), lerpf(0.75, 0.4, t), bark, 8, false)
		b.tube(knee, tip, lerpf(0.75, 0.4, t), 0.16, bark, 6, false)
		for q in 6:
			var c := knee.lerp(tip, rng.randf_range(0.35, 1.1)) + Vector3(rng.randf_range(-3, 3), rng.randf_range(0.4, 3.0), rng.randf_range(-3, 3))
			puffs.append([c, Vector3(3.0, 2.1, 3.0) * rng.randf_range(0.8, 1.25)])
		if i < 11:
			for q in 2: # a lamp on a cord
				var at := knee.lerp(tip, 0.25 + 0.5 * q)
				var low := at - Vector3.UP * rng.randf_range(2.6, 6.0)
				b.tube(at, low, 0.035, 0.035, _k("4a3f34"), 4, false)
				lamps.lathe(low - Vector3.UP * 0.62, PackedVector2Array([Vector2(0.10, 0), Vector2(0.30, 0.16), Vector2(0.33, 0.42), Vector2(0.10, 0.62)]), Color(1.0, 0.70, 0.30), 9)
				b.lathe(low - Vector3.UP * 0.08, PackedVector2Array([Vector2(0.24, 0), Vector2(0.0, 0.2)]), _k("5c4a3a"), 9)
				lights.append([low - Vector3.UP * 0.32, 2.0, Color(1.0, 0.60, 0.22)])
	for i in 7:
		puffs.append([line[5] + Vector3(rng.randf_range(-4, 4), rng.randf_range(0, 5.0), rng.randf_range(-4, 4)), Vector3(3.2, 2.6, 3.2)])
	# The door, two round windows, a stair of slabs, a letter box. Facing -Z.
	b.xf = Transform3D(Basis(), Vector3(0.1, 0, -3.55))
	b.box(Vector3(0, 1.1, 0.05), Vector3(1.5, 2.6, 0.5), _k("57473a"))
	b.box(Vector3(0, 1.0, -0.22), Vector3(1.15, 2.1, 0.14), _k("4f7a78"))
	for i in 4:
		b.box(Vector3(0, -0.15 - i * 0.12, -0.8 - i * 0.55), Vector3(1.9 + i * 0.2, 0.3, 0.6), _k("9a907c"))
	b.box(Vector3(1.35, 1.2, -0.5), Vector3(0.12, 1.6, 0.12), _k("6a5442"))
	b.box(Vector3(1.35, 2.0, -0.5), Vector3(0.45, 0.35, 0.35), _k("b0573c"))
	for w: Vector3 in [Vector3(-1.5, 4.3, 0.35), Vector3(1.2, 6.2, 0.60)]:
		b.ring_z(w + Vector3(0, 0, -0.12), 0.58, 0.12, _k("57473a"))
		lamps.ball(w + Vector3(0.1, 0, -3.62), Vector3(0.52, 0.52, 0.10), Color(1.0, 0.72, 0.32), 6, 12)
		lights.append([w + Vector3(0.1, 0, -3.8), 1.7, Color(0.8, 0.45, 0.16)])
	b.xf = Transform3D.IDENTITY
	made["greatTree"] = {"rock": b.mesh(), "leaves": _leafage(puffs, 17, 1.55, 0, 9), "lamps": lamps.mesh(), "lights": _lights(lights), "tint": Color(0.13, 0.22, 0.05, 0.35)}


## The airship on its rounds: a patched envelope, a boat for a hull, washing at the stern.
## Nose towards -Z; the propellers and what shines are meshes of their own.
static func _airship() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 31
	var b := Builder.new()
	var cloth := [_k("e6d9ba"), _k("d9c69c"), _k("e6d9ba"), _k("c2674a"), _k("e6d9ba"), _k("d9c69c"), _k("5f8a8a"), _k("d9c69c")]
	var rings: Array = []
	for i in 19:
		var t := i / 18.0
		var r := 6.0 * pow(sin(PI * pow(t, 0.80)), 0.72) if i > 0 and i < 18 else 0.05
		rings.append([-19.0 + 38.0 * t, 0.0, r, r * 0.94])
	var patch := {}
	for i in 22:
		patch[Vector2i(rng.randi() % 18, rng.randi() % 24)] = [_k("a9765a"), _k("8aa08a"), _k("cbb07a"), _k("7f95a0")][rng.randi() % 4]
	_body(b, rings, 24, func(t: float, a: float) -> Color:
		var key := Vector2i(roundi(t * 18.0), int(a * 24.0))
		return patch.get(key, cloth[(key.y / 3) % 8] * (0.94 + 0.10 * ((key.x * 7 + key.y * 3) % 5) / 5.0)))
	for i: int in [3, 6, 9, 12, 15]: # hoops
		var r: Array = rings[i]
		for j in 24:
			var a0 := TAU * j / 24.0
			var a1 := TAU * (j + 1) / 24.0
			b.tube(Vector3(cos(a0) * r[2] * 1.012, sin(a0) * r[3] * 1.012, r[0]), Vector3(cos(a1) * r[2] * 1.012, sin(a1) * r[3] * 1.012, r[0]), 0.09, 0.09, _k("7a6248"), 4, false)
	b.ball(Vector3(0, 0, -19.0), Vector3(0.8, 0.8, 0.7), _k("b08a4a"), 6, 10)
	for a: float in [PI * 0.5, PI * 1.12, PI * 1.88]: # tail fins, ribs and cloth
		var o := Vector3(cos(a), sin(a), 0)
		var p0 := o * 3.4 + Vector3(0, 0, 11.5)
		var p1 := o * 8.6 + Vector3(0, 0, 16.5)
		var p2 := o * 8.2 + Vector3(0, 0, 20.5)
		var p3 := o * 1.0 + Vector3(0, 0, 18.4)
		b.quad(p0, p1, p2, p3, _k("c2674a"))
		b.tube(p0, p1, 0.12, 0.09, _k("7a6248"), 5)
		b.tube(p1, p2, 0.09, 0.09, _k("7a6248"), 5)
		b.tube(o * 3.0 + Vector3(0, 0, 15.0), p1.lerp(p2, 0.5), 0.08, 0.08, _k("7a6248"), 5)
	# The hull.
	var wood := _k("8a6544")
	var hull: Array = []
	for i in 13:
		var t := i / 12.0
		var w := 2.15 * pow(sin(PI * lerpf(0.10, 0.90, t)), 0.6)
		hull.append([-7.6 + 14.4 * t, -9.6 + 1.5 * pow(absf(t - 0.55) * 2.0, 2.4), w, 1.75])
	for i in 12: # planks, the lower half only
		for j in range(12, 24):
			var pts: Array[Vector3] = []
			for c: Array in [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]:
				var r: Array = hull[c[0]]
				var a: float = TAU * c[1] / 24.0
				pts.append(Vector3(cos(a) * r[2], r[1] + sin(a) * r[3], r[0]))
			b.quad(pts[0], pts[1], pts[2], pts[3], wood * (0.80 + 0.30 * float((j * 5) % 4) / 4.0) if j % 6 != 2 else _k("5f8a8a"), pts[0] - Vector3(0, -9.0, pts[0].z))
		var p: Array = hull[i]
		var q: Array = hull[i + 1]
		b.quad(Vector3(-p[2], p[1], p[0]), Vector3(p[2], p[1], p[0]), Vector3(q[2], q[1], q[0]), Vector3(-q[2], q[1], q[0]), _k("a98a60"), Vector3.UP)
		for sg: float in [-1.0, 1.0]: # rail
			b.tube(Vector3(sg * p[2], p[1], p[0]), Vector3(sg * p[2], p[1] + 0.95, p[0]), 0.05, 0.05, wood, 4)
			b.tube(Vector3(sg * p[2], p[1] + 0.95, p[0]), Vector3(sg * q[2], q[1] + 0.95, q[0]), 0.07, 0.07, _k("6a4c34"), 5, false)
			if i % 2 == 1:
				b.tube(Vector3(sg * p[2], p[1] + 0.9, p[0]), Vector3(sg * 3.6, -4.6, p[0] * 1.15), 0.045, 0.045, _k("5a4c3c"), 4, false)
	b.xf = Transform3D(Basis(Vector3.UP, PI * 0.5), Vector3(0, -9.5, -0.4)) # the cabin, with a stove pipe
	Props.house(b, 6.0, 2.9, 2.3, 1.0, _k("d8c7a0"), _k("5f7480"), rng, {"foot": wood, "over": 0.3, "shut": false})
	b.xf = Transform3D.IDENTITY
	b.tube(Vector3(0.8, -7.0, 1.6), Vector3(0.8, -5.4, 1.6), 0.14, 0.14, _k("4a4642"), 7)
	for i in 5: # washing between two lines at the stern
		var x := -1.2 + i * 0.6
		var c: Color = [_k("efe8d8"), _k("c2674a"), _k("efe8d8"), _k("7f95a0"), _k("e2bd62")][i]
		var h := 0.8 + 0.25 * (i % 2)
		b.quad(Vector3(x, -7.35, 5.2), Vector3(x + 0.48, -7.35, 5.2), Vector3(x + 0.48, -7.35 - h, 5.25), Vector3(x, -7.35 - h, 5.25), Color(c, 0.30))
	b.tube(Vector3(-1.6, -7.33, 5.2), Vector3(1.8, -7.33, 5.2), 0.02, 0.02, _k("5a4c3c"), 3)
	for sg: float in [-1.0, 1.0]: # the engines on their outriggers
		b.tube(Vector3(sg * 1.8, -8.6, 3.4), Vector3(sg * 5.0, -7.4, 4.0), 0.12, 0.12, _k("6a4c34"), 5)
		b.ball(Vector3(sg * 5.2, -7.4, 4.0), Vector3(0.62, 0.62, 1.3), _k("b08a4a"), 8, 12)
	for i in 14: # little flags from nose to bow
		var p := Vector3(0, -1.5, -18.0).lerp(Vector3(0, -8.0, -7.4), i / 14.0)
		var c: Color = [_k("c2674a"), _k("e2bd62"), _k("5f8a8a"), _k("efe8d8")][i % 4]
		b.tri(p, p + Vector3(0, -0.29, 0.5), p + Vector3(0, -0.85, 0.12), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, Color(c, 0.35))
	var prop := Builder.new()
	for i in 4:
		prop.xf = Transform3D(Basis(Vector3.BACK, i * PI * 0.5) * Basis(Vector3.UP, 0.5), Vector3.ZERO)
		prop.ball(Vector3(0, 1.15, 0), Vector3(0.30, 1.15, 0.06), _k("8a6544"), 6, 8)
	prop.xf = Transform3D.IDENTITY
	prop.ball(Vector3.ZERO, Vector3(0.22, 0.22, 0.35), _k("b08a4a"), 6, 8)
	made["airship"] = {"rock": b.mesh(), "prop": prop.mesh(), "lights": _lights([[Vector3(0, -8.7, -8.4), 3.2, Color(1.0, 0.70, 0.32)], [Vector3(1.7, -8.0, 0.6), 1.8, Color(0.9, 0.55, 0.2)], [Vector3(-1.7, -8.0, -1.2), 1.8, Color(0.9, 0.55, 0.2)], [Vector3(0, -8.0, 7.0), 1.8, Color(0.9, 0.35, 0.2)]])}


## A whale that carries a garden: it has swum above the clouds long enough for one to grow.
static func _whale() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 12
	var b := Builder.new()
	# [z, y, half width, half height]
	var rings := [[-13.0, -0.3, 0.05, 0.05], [-12.6, -0.3, 1.5, 0.95], [-11.4, -0.25, 2.7, 1.9], [-9.4, -0.1, 3.5, 2.7], [-6.8, 0.0, 3.95, 3.25], [-3.6, 0.1, 4.05, 3.45], [-0.4, 0.15, 3.75, 3.2], [2.8, 0.2, 3.05, 2.65], [5.6, 0.3, 2.2, 1.95], [8.2, 0.4, 1.35, 1.25], [10.4, 0.5, 0.75, 0.75], [12.0, 0.5, 0.42, 0.40], [12.6, 0.5, 0.05, 0.05]]
	_body(b, rings, 30, func(t: float, a: float) -> Color:
		var up := sin(a * TAU)
		if up < -0.22: # the pleats of the throat
			return _k("e8e2d4") * (0.86 if t < 0.52 and int(a * 60.0) % 2 == 0 else 1.0)
		if up > 0.72 and t > 0.22 and t < 0.62:
			return _k("7f9a4c")
		return _k("54718a").lerp(_k("6d8ba0"), 0.5 + 0.5 * sin(t * 40.0 + a * 23.0) * sin(a * 31.0)))
	for sg: float in [-1.0, 1.0]:
		b.ball(Vector3(sg * 7.0, -1.6, -4.0), Vector3(4.0, 0.22, 1.25), _k("54718a"), 6, 14, Basis(Vector3.UP, sg * -0.45) * Basis(Vector3.BACK, sg * -0.22))
		b.ball(Vector3(sg * 2.3, 0.55, 13.0), Vector3(2.7, 0.16, 1.05), _k("54718a"), 6, 14, Basis(Vector3.UP, sg * -0.50))
		b.ball(Vector3(sg * 3.28, -0.35, -8.6), Vector3(0.16, 0.24, 0.30), _k("1c2126"), 6, 8)
		b.ball(Vector3(sg * 3.36, -0.24, -8.68), Vector3(0.08, 0.08, 0.08), Color(1, 1, 1), 4, 6)
	for i in 26: # the garden
		var z := rng.randf_range(-7.0, 1.6)
		var x := rng.randf_range(-1.9, 1.9)
		var r := rng.randf_range(0.35, 0.95)
		b.ball(Vector3(x, 3.35 - x * x * 0.14 - absf(z + 3.0) * 0.05 + r * 0.35, z), Vector3(r, r * 0.8, r), _k(["6f8f48", "8aa050", "5f7f42", "d9a0b0", "e2bd62"][rng.randi() % 5]), 5, 8)
	b.tube(Vector3(0.2, 3.0, -4.6), Vector3(0.5, 6.4, -4.4), 0.24, 0.10, _k("6a5846"), 6)
	for q in 5:
		b.ball(Vector3(0.5 + cos(q * 1.3) * 0.9, 6.6 + (q % 2) * 0.7, -4.4 + sin(q * 1.3) * 0.9), Vector3(1.2, 0.95, 1.2), _k("6f8f48") * (0.9 + 0.06 * q), 6, 9)
	b.xf = Transform3D(Basis(Vector3.UP, 0.4).scaled(Vector3.ONE * 0.36), Vector3(-0.3, 3.1, -0.9))
	Props.house(b, 5.0, 4.4, 3.0, 2.4, _k("e3d8bf"), _k("b0573c"), rng)
	b.xf = Transform3D.IDENTITY
	made["whales"] = {"rock": b.mesh()}


## A lantern fish: a carp of paper and light, fins like scarves.
static func _fish() -> void:
	var b := Builder.new()
	var rings := [[-0.85, 0.0, 0.02, 0.02], [-0.74, 0.0, 0.13, 0.14], [-0.50, 0.01, 0.20, 0.25], [-0.20, 0.02, 0.21, 0.29], [0.12, 0.02, 0.16, 0.23], [0.42, 0.01, 0.09, 0.14], [0.62, 0.0, 0.03, 0.06]]
	_body(b, rings, 12, func(t: float, a: float) -> Color:
		return Color(0.95, 0.30, 0.05) if int(t * 5.0 + a * 3.0) % 2 == 0 else Color(1.0, 0.66, 0.26))
	var veil := Color(1.0, 0.45, 0.13)
	for sg: float in [-1.0, 1.0]:
		b.tri(Vector3(sg * 0.18, -0.05, -0.38), Vector3(sg * 0.66, -0.20, 0.08), Vector3(sg * 0.16, -0.08, -0.05), Vector3.UP, Vector3.UP, Vector3.UP, veil)
		b.tri(Vector3(0, sg * 0.04, 0.58), Vector3(0, sg * 0.48, 1.18), Vector3(0, 0.0, 0.86), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, veil)
		b.ball(Vector3(sg * 0.15, 0.06, -0.62), Vector3(0.03, 0.045, 0.045), Color(0.05, 0.04, 0.04), 4, 6)
	b.tri(Vector3(0, 0.26, -0.36), Vector3(0, 0.62, 0.18), Vector3(0, 0.18, 0.22), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, veil)
	var fish := MultiMesh.new()
	fish.transform_format = MultiMesh.TRANSFORM_3D
	fish.use_colors = true
	fish.use_custom_data = true
	fish.mesh = b.mesh()
	fish.instance_count = 42
	for i in fish.instance_count:
		fish.set_instance_color(i, Color.WHITE)
		fish.set_instance_custom_data(i, Color(fposmod(i * 0.618, 1.0), 0, 0, 0))
		fish.set_instance_transform(i, Transform3D())
	fish.custom_aabb = AABB(Vector3(-1e5, -5000, -1e5), Vector3(2e5, 12000, 2e5))
	made["lanternFish"] = {"shoal": fish, "spark": _lights([[Vector3.ZERO, 5.5, Color(0.10, 0.035, 0.006)]])}


## The moon hare, tall as a house, made of light: body, hind legs, fore legs, ears.
static func _hare() -> void:
	var one := Color(1, 1, 1)
	var plain := func(_t: float, _a: float) -> Color: return one
	var b := Builder.new()
	_body(b, [[-1.55, 2.05, 0.02, 0.02], [-1.38, 2.10, 0.34, 0.42], [-0.85, 2.05, 0.60, 0.74], [-0.10, 2.00, 0.68, 0.82], [0.70, 2.05, 0.82, 0.96], [1.25, 1.95, 0.72, 0.86], [1.70, 1.85, 0.40, 0.50], [1.95, 1.85, 0.03, 0.03]], 18, plain)
	_body(b, [[-2.95, 2.72, 0.02, 0.02], [-2.82, 2.74, 0.22, 0.22], [-2.45, 2.86, 0.40, 0.42], [-2.00, 2.92, 0.46, 0.50], [-1.55, 2.70, 0.42, 0.50], [-1.10, 2.35, 0.44, 0.56], [-0.7, 2.15, 0.05, 0.05]], 14, plain)
	b.ball(Vector3(0, 2.15, 1.90), Vector3(0.28, 0.30, 0.28), one, 9, 12)
	var hind := Builder.new()
	var fore := Builder.new()
	for sg: float in [-1.0, 1.0]: # both hang from their own hip at the origin
		hind.ball(Vector3(sg * 0.50, -0.18, 0.02), Vector3(0.36, 0.72, 0.66), one, 12, 16)
		hind.tube(Vector3(sg * 0.60, -0.45, 0.20), Vector3(sg * 0.60, -1.32, 0.66), 0.30, 0.12, one, 12)
		hind.ball(Vector3(sg * 0.60, -1.33, 0.66), Vector3.ONE * 0.13, one, 7, 10)
		hind.tube(Vector3(sg * 0.60, -1.33, 0.66), Vector3(sg * 0.60, -1.62, -0.30), 0.13, 0.11, one, 12)
		hind.ball(Vector3(sg * 0.60, -1.62, -0.34), Vector3(0.13, 0.10, 0.20), one, 7, 10)
		fore.tube(Vector3(sg * 0.32, 0.25, 0.05), Vector3(sg * 0.36, -0.80, 0.10), 0.34, 0.13, one, 12)
		fore.tube(Vector3(sg * 0.36, -0.80, 0.10), Vector3(sg * 0.36, -1.60, -0.08), 0.13, 0.09, one, 12)
		fore.ball(Vector3(sg * 0.36, -1.61, -0.12), Vector3(0.11, 0.09, 0.16), one, 7, 10)
	var ears := Builder.new()
	for sg: float in [-1.0, 1.0]:
		ears.ball(Vector3(sg * 0.20, 0.85, 0.18), Vector3(0.15, 0.95, 0.09), one, 9, 10, Basis(Vector3.BACK, sg * -0.12))
	made["moonHare"] = {"body": b.mesh(), "hind": hind.mesh(), "fore": fore.mesh(), "ears": ears.mesh(),
		"shine": _lights([[Vector3(0, 2.0, 0.3), 5.5, Color(0.10, 0.15, 0.20)], [Vector3(0, 2.8, -2.0), 2.4, Color(0.12, 0.16, 0.18)]])}


## The light bearers: a hazelnut of a body, an acorn's cap, a dandelion clock held up like a lamp.
static func _folk(v: int) -> void:
	var b := Builder.new()
	var coat: Color = [_k("a98a5c"), _k("8a9a62"), _k("b57f62")][v]
	b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(0.10, 0.06), Vector2(0.21, 0.14), Vector2(0.25, 0.30), Vector2(0.21, 0.48), Vector2(0.11, 0.62), Vector2(0.0, 0.66)]), coat, 14)
	b.ball(Vector3(0, 0.40, -0.155), Vector3(0.125, 0.115, 0.075), _k("ead9b8"), 7, 12) # face
	for sg: float in [-1.0, 1.0]:
		b.ball(Vector3(sg * 0.050, 0.415, -0.225), Vector3(0.017, 0.026, 0.012), _k("2a2420"), 5, 7)
		b.ball(Vector3(sg * 0.082, 0.375, -0.212), Vector3(0.022, 0.012, 0.012), _k("d98f78"), 4, 6)
		b.tube(Vector3(sg * 0.10, 0.10, 0), Vector3(sg * 0.11, 0.0, -0.03), 0.035, 0.045, _k("5a4636"), 6)
	var cap: Color = [_k("7a5a3c"), _k("6a5038"), _k("86643e")][v]
	b.lathe(Vector3(0, 0.50, 0), PackedVector2Array([Vector2(0.245, 0.0), Vector2(0.255, 0.05), Vector2(0.20, 0.15), Vector2(0.10, 0.21), Vector2(0.025, 0.23), Vector2(0.018, 0.33), Vector2(0, 0.34)]), cap, 14)
	b.tube(Vector3(-0.20, 0.34, -0.02), Vector3(-0.32, 0.27, -0.06), 0.028, 0.024, coat, 5)
	b.tube(Vector3(0.20, 0.34, -0.04), Vector3(0.31, 0.44, -0.12), 0.028, 0.024, coat, 5)
	b.tube(Vector3(0.31, 0.18, -0.12), Vector3(0.33, 0.98, -0.13), 0.013, 0.010, _k("7f9a4c"), 5)
	for i in 30: # the clock's seeds
		var z := 1.0 - 2.0 * (i + 0.5) / 30.0
		var a := i * 2.39996
		var o := Vector3(cos(a) * sqrt(1.0 - z * z), z, sin(a) * sqrt(1.0 - z * z))
		b.tube(Vector3(0.33, 1.02, -0.13), Vector3(0.33, 1.02, -0.13) + o * 0.125, 0.003, 0.012, _k("f4ecd6"), 3)
	made["folk%d" % v] = {"rock": b.mesh(), "lights": _lights([[Vector3(0.33, 1.02, -0.13), 0.42, Color(0.75, 0.45, 0.16)]])}


## Seven stones in a ring, signs cut in them that shine as one comes by.
static func _signs() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 90
	var b := Builder.new()
	var cut := Builder.new()
	var lights: Array = []
	var light := Color(0.45, 0.95, 0.85)
	for i in 7:
		var a := i * TAU / 7.0
		var h := rng.randf_range(2.8, 4.8)
		var t := Transform3D(Basis(Vector3.UP, -a - PI * 0.5) * Basis(Vector3.RIGHT, rng.randf_range(-0.10, 0.10)), Vector3(cos(a), 0, sin(a)) * 6.5)
		b.xf = t
		_boulder(b, Vector3(0, h * 0.42, 0), Vector3(1.0, h * 0.62, 0.55), _k("8a8578") * rng.randf_range(0.9, 1.1), rng, 0.12)
		for face: float in [-1.0, 1.0]:
			cut.xf = t * Transform3D(Basis(), Vector3(0, h * 0.50, face * 0.60))
			match i % 4: # a sun, a wave, a road, a seed
				0:
					cut.ring_z(Vector3.ZERO, 0.30, 0.035, light)
				1:
					for q in 4:
						var up := 0.10 * (1 - 2 * (q % 2))
						cut.tube(Vector3(-0.36 + q * 0.18, up, 0), Vector3(-0.18 + q * 0.18, -up, 0), 0.035, 0.035, light, 5)
				2:
					cut.tube(Vector3(-0.1, -0.55, 0), Vector3(0.12, 0.0, 0), 0.035, 0.035, light, 5)
					cut.tube(Vector3(0.12, 0.0, 0), Vector3(-0.12, 0.5, 0), 0.035, 0.035, light, 5)
				3:
					cut.ball(Vector3.ZERO, Vector3(0.10, 0.26, 0.05), light, 6, 8)
		lights.append([t * Vector3(0, h * 0.5, 0), 1.5, Color(0.10, 0.34, 0.30)])
	made["signs"] = {"rock": b.mesh(), "lamps": cut.mesh(), "lights": _lights(lights)}
