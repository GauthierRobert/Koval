class_name Flora
## The trees of the 21 regions, grown rather than drawn: a trunk that bends, limbs that fork and
## carry their leaves at the end, so every crown has holes, layers and its own outline. Three
## meshes a kind, near, middle and far, the same tree each time.

const BARK := {"oak": "5a4a3c", "beech": "7b766c", "birch": "cfc9bd", "poplar": "6d6354", "willow": "5f5344", "spruce": "7a6351", "pine": "7d5741", "larch": "5e4c3e", "cypress": "5c4e40", "olive": "6e6454", "umbrella": "76523f", "cherry": "4a3a38", "maple": "5a4b40", "kapok": "857c6c", "acacia": "6a5644", "charred": "221e1e", "bush": "5a4a3c", "apple": "5d4d40"}
# sRGB leaf tints: from, to. The game's countries lend theirs to the oak and the beech.
const LEAF := {"birch": ["7c9448", "a3a94f"], "poplar": ["66803c", "8c994a"], "willow": ["7d9050", "a3aa66"], "spruce": ["345440", "50704c"], "pine": ["3f5a3c", "5f7447"], "larch": ["6b8244", "93954a"], "cypress": ["3b5636", "566f42"], "olive": ["75806a", "959a78"], "umbrella": ["425f38", "617a40"], "cherry": ["e2a9b8", "f1cfd4"], "maple": ["9c4a2e", "c57a3a"], "acacia": ["5f7038", "7f8842"], "bush": ["4f6a38", "7a8c46"], "palm": ["4c6a38", "76883f"], "banana": ["47743a", "79983f"], "bamboo": ["64823e", "95a052"], "fern": ["3f6335", "6b8742"], "kelp": ["5a6a30", "8c8a3c"], "coral": ["c4685a", "d99a6a"], "apple": ["55743a", "7c9148"], "charred": ["2a2624", "3a3230"]}

static var made := {}
static var leaves: ShaderMaterial
static var frond: ShaderMaterial
static var bough: ShaderMaterial
static var bark: ShaderMaterial


## [near, middle, far] meshes of a kind.
static func of(kind: String) -> Array:
	if not made.has(kind):
		made[kind] = _grow(kind)
	return made[kind]


static func has(kind: String) -> bool:
	return BARK.has(kind) or kind in ["palm", "banana", "bamboo", "fern", "kelp"]


static func tint(kind: String, land: Dictionary, r: float) -> Color:
	# Alpha: how much of the leaves' colour the bark takes.
	if LEAF.has(kind):
		return Color(Color(LEAF[kind][0]).lerp(Color(LEAF[kind][1]), r).srgb_to_linear(), 0.35)
	var a: Vector3 = land.pal[8]
	var b: Vector3 = land.pal[9]
	var c := a.lerp(b, r)
	return Color(c.x, c.y, c.z, 0.35)


static func _grow(kind: String) -> Array:
	match kind:
		"palm":
			return _palm(9, 7.5, 3.2, 0.62, 0.17, true)
		"banana":
			return _palm(8, 1.6, 2.6, 1.05, 0.12, false)
		"fern":
			return _palm(9, 0.05, 1.3, 0.42, 0.02, true)
		"kelp":
			return _kelp()
		"bamboo":
			return _bamboo()
	# height, trunk radius, limbs, first limb (share of the height), reach, rise of the limbs,
	# puff size, cards a puff, card size, leaf cell (0 broad, 1 needles, 2 blossom, 3 small), droop
	var s: Array
	match kind:
		"oak":
			s = [12.5, 0.48, 11, 0.24, 6.0, 0.42, 1.75, 17, 1.15, 0, 0.0]
		"beech":
			s = [16.5, 0.44, 13, 0.34, 5.2, 0.62, 1.70, 16, 1.10, 3, 0.0]
		"birch":
			s = [12.0, 0.17, 11, 0.36, 2.5, 0.75, 0.95, 12, 0.80, 3, 0.35]
		"poplar":
			s = [17.0, 0.30, 34, 0.10, 1.5, 1.90, 0.72, 7, 0.85, 3, 0.0]
		"willow":
			s = [9.5, 0.45, 12, 0.32, 4.2, 0.55, 1.45, 16, 1.00, 3, 1.3]
		"pine":
			s = [15.0, 0.34, 10, 0.55, 3.4, 0.30, 1.30, 14, 1.05, 1, 0.0]
		"larch":
			s = [15.5, 0.26, 34, 0.12, 2.9, -0.05, 0.62, 5, 0.95, 3, 0.1]
		"cypress":
			s = [12.5, 0.20, 46, 0.04, 0.62, 2.6, 0.50, 6, 0.80, 3, 0.0]
		"olive":
			s = [5.6, 0.34, 9, 0.30, 3.0, 0.60, 1.10, 14, 0.75, 3, 0.0]
		"umbrella":
			s = [12.0, 0.32, 13, 0.72, 4.9, 0.36, 1.45, 14, 1.00, 1, 0.0]
		"cherry":
			s = [7.2, 0.33, 11, 0.24, 4.6, 0.40, 1.20, 17, 0.80, 2, 0.1]
		"maple":
			s = [9.0, 0.28, 11, 0.26, 4.0, 0.50, 1.30, 15, 0.90, 0, 0.0]
		"apple":
			s = [5.4, 0.22, 9, 0.30, 2.6, 0.55, 1.00, 14, 0.75, 3, 0.0]
		"kapok":
			s = [24.0, 0.95, 13, 0.52, 8.6, 0.40, 2.40, 17, 1.55, 0, 0.0]
		"acacia":
			s = [7.6, 0.27, 11, 0.55, 5.2, 0.42, 1.25, 13, 0.80, 3, 0.0]
		"charred":
			s = [8.0, 0.26, 9, 0.35, 2.6, 0.75, 0.0, 0, 0.0, 0, 0.0]
		"spruce":
			return _spruce()
		_:
			return _bush()
	return _tree(kind, s)


static func _tree(kind: String, s: Array) -> Array:
	var rng := RandomNumberGenerator.new()
	rng.seed = kind.hash()
	var h: float = s[0]
	var col := Paint.k(BARK[kind])
	var flat: bool = kind in ["acacia", "umbrella"]
	# The trunk leans one way, then corrects itself.
	var line: Array[Vector3] = [Vector3(0, -0.5, 0)]
	var lean := Vector3(rng.randf_range(-1, 1), 0, rng.randf_range(-1, 1)).normalized() * h * (0.02 if kind in ["poplar", "cypress", "larch"] else 0.07)
	for i in range(1, 7):
		var t := i / 6.0
		line.append(Vector3(0, h * (0.80 if not flat else 0.86) * t, 0) + lean * sin(t * PI * 0.9) + Vector3(rng.randf_range(-1, 1), 0, rng.randf_range(-1, 1)) * h * 0.010)
	var on := func(t: float) -> Vector3:
		var f := clampf(t, 0.0, 1.0) * 6.0
		var i := mini(int(f), 5)
		return line[i].lerp(line[i + 1], f - i)
	var near := Builder.new()
	var mid := Builder.new()
	for i in 6:
		var r0: float = s[1] * pow(1.0 - i / 6.6, 0.85) * (1.45 if i == 0 else 1.0)
		var r1: float = s[1] * pow(1.0 - (i + 1) / 6.6, 0.85)
		near.tube(line[i], line[i + 1], r0, r1, col, 9, false)
		if i < 5:
			mid.tube(line[i], line[i + 1], r0, r1, col, 5, false)
	for i in 5: # roots spread at the foot
		var a := i * TAU / 5.0 + rng.randf()
		var o := Vector3(cos(a), 0, sin(a))
		near.tube(o * s[1] * 0.5 + Vector3.UP * 0.5, o * s[1] * 2.6 - Vector3.UP * 0.25, s[1] * 0.45, s[1] * 0.14, col, 5, false)
	var puffs: Array = []
	var limbs: int = s[2]
	for i in limbs:
		var share := (i + 0.5) / limbs
		var t := lerpf(s[3], 1.0, share) if not flat else lerpf(s[3], 1.0, pow(share, 0.5))
		var a := i * 2.39996 + rng.randf_range(-0.35, 0.35)
		var out := Vector3(cos(a), 0, sin(a))
		# How far limbs reach by height gives the outline: widest below the middle, or a table top.
		var shape := sin(PI * clampf(lerpf(0.26, 0.98, share), 0, 1)) if not flat else lerpf(0.55, 1.0, rng.randf())
		if kind == "poplar" or kind == "cypress":
			shape = sin(PI * lerpf(0.18, 0.95, share))
		elif kind == "larch":
			shape = pow(1.0 - share, 0.8) + 0.10
		var reach: float = s[4] * (0.30 + 0.70 * shape) * rng.randf_range(0.72, 1.12)
		var from: Vector3 = on.call(t)
		var rise: float = s[5]
		var knee := from + out * reach * 0.50 + Vector3.UP * reach * rise * 0.32
		var tip := from + out * reach + Vector3.UP * reach * rise * rng.randf_range(0.75, 1.15)
		if flat:
			tip.y = h * rng.randf_range(0.90, 1.0)
		var r: float = s[1] * lerpf(0.42, 0.16, share)
		near.tube(from, knee, r, r * 0.66, col, 6, false)
		near.tube(knee, tip, r * 0.66, r * 0.22, col, 5, false)
		mid.tube(from, tip, r * 0.8, r * 0.25, col, 3, false)
		for q in 2: # each limb forks
			var b := a + (0.75 if q == 0 else -0.75) + rng.randf_range(-0.25, 0.25)
			var end := knee + (Vector3(cos(b), 0, sin(b)) + Vector3.UP * (rise + rng.randf_range(-0.1, 0.35))) * reach * rng.randf_range(0.38, 0.58)
			if flat:
				end.y = h * rng.randf_range(0.88, 1.0)
			near.tube(knee, end, r * 0.5, r * 0.16, col, 4, false)
			if s[6] > 0.0:
				puffs.append([end, Vector3(1.0, 0.62 if flat else 0.80, 1.0) * s[6] * rng.randf_range(0.70, 1.05)])
			elif q == 0:
				near.tube(end, end + (end - knee) * 0.5 + Vector3.UP * 0.3, r * 0.16, 0.01, col, 3, false)
		if s[6] > 0.0:
			puffs.append([tip, Vector3(1.0, 0.55 if flat else 0.82, 1.0) * s[6] * (rng.randf_range(0.80, 1.18) if not kind in ["cypress", "poplar"] else rng.randf_range(0.55, 1.45))])
			if s[10] > 0.4: # weeping: curtains of leaves under the tips
				for q in 3:
					puffs.append([tip + out * 0.35 * q * 0.5 - Vector3.UP * (0.9 + q * 1.05) * minf(s[10], 1.0), Vector3(0.62, 0.95, 0.62) * s[6] * 0.62])
	if s[6] > 0.0 and not flat:
		puffs.append([on.call(1.0) + Vector3.UP * s[6] * 0.7, Vector3.ONE * s[6]])
	return _finish(near, mid, puffs, s[7], s[8], s[9], rng.randi())


static func _spruce() -> Array:
	# Boughs in loose layers round a dark heart: each leaves the trunk, hangs, and lifts its tip.
	var out := []
	for lod in 3:
		var rng := RandomNumberGenerator.new()
		rng.seed = 12
		var b := Builder.new()
		b.tube(Vector3(0, -0.5, 0), Vector3(0.05, 3.4, 0.02), 0.27, 0.20, Paint.k(BARK["spruce"]), [9, 6, 4][lod], false)
		var m := b.mesh()
		m.surface_set_material(0, bark)
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		# The heart, so that no sky blinks through the boughs.
		var sides: int = [8, 6, 5][lod]
		for i in sides:
			var a := TAU * i / sides
			var e := TAU * (i + 1) / sides
			for q: Array in [[a, 1.0], [e, 1.0], [0.0, 0.0]]:
				var d: Vector3 = Vector3(cos(q[0]), 0, sin(q[0])) * q[1]
				st.set_normal((d + Vector3.UP * 0.3).normalized())
				st.set_uv(Vector2.ZERO)
				st.set_color(Color(0.3, 0.3, 0.0))
				st.add_vertex(d * 0.95 + Vector3.UP * (2.6 if q[1] > 0.0 else 15.4))
		var tiers: int = [29, 18, 11][lod]
		for i in tiers:
			var t := float(i) / (tiers - 1)
			var y := lerpf(2.5, 16.7, pow(t, 0.90))
			var reach := lerpf(3.35, 0.42, pow(t, 0.86)) * (1.0 + 0.13 * sin(i * 2.1) + 0.07 * sin(i * 5.3))
			var count: int = maxi([5, 4, 4][lod], int(lerpf([8.6, 7.0, 6.0][lod], 4.0, t)))
			for q in count:
				var a := q * TAU / count + i * 1.13 + rng.randf() * 0.7
				var long := reach * (rng.randf_range(0.62, 1.16) if lod < 2 else 1.0)
				_bough(st, Vector3(0, y + rng.randf_range(-0.34, 0.34), 0), Vector3(cos(a), 0, sin(a)), long, long * [0.54, 0.62, 0.78][lod] + 0.18, lerpf(0.66, 0.16, t) + rng.randf_range(-0.16, 0.20), rng.randf(), [4, 3, 2][lod], lod < 2)
		for q in 3: # the leader
			var a := q * TAU / 3.0
			_bough(st, Vector3(0, 15.6, 0), Vector3(cos(a), 0, sin(a)) * 0.10, 1.7, 0.20, -1.0, 0.6, 2, false)
		st.commit(m)
		m.surface_set_material(1, bough)
		out.append(m)
	return out


## One bough: a painted spray, folded along its stem, that falls by `drop` and lifts its tip.
static func _bough(st: SurfaceTool, from: Vector3, out: Vector3, long: float, wide: float, drop: float, tone: float, parts: int, fold: bool) -> void:
	var side := out.cross(Vector3.UP).normalized()
	var spray := 0.5 if tone < 0.5 else 0.0
	var at := func(t: float) -> Vector3:
		return from + out * long * t + Vector3.UP * long * (0.10 * t - (drop + 0.10) * pow(t, 1.35) + 0.22 * maxf(drop, 0.0) * t * t * t)
	var hang := Vector3.DOWN * wide * (0.62 if fold else 0.0)
	for i in parts:
		var t0 := float(i) / parts
		var t1 := (i + 1.0) / parts
		var p: Vector3 = at.call(t0)
		var q: Vector3 = at.call(t1)
		for sg: float in ([-1.0, 1.0] if fold else [0.0]):
			var l0: Vector3 = p + side * sg * wide + hang if fold else p - side * wide
			var l1: Vector3 = q + side * sg * wide + hang if fold else q - side * wide
			var r0: Vector3 = p if fold else p + side * wide
			var r1: Vector3 = q if fold else q + side * wide
			var ul := (0.25 + sg * 0.25) if fold else 0.0
			var ur := 0.25 if fold else 0.5
			var n := (q - p).cross(side).normalized()
			n = n if n.y > 0.0 else -n
			n = (n + side * sg * 0.55 + out.normalized() * 0.75).normalized() # round, like the tree
			for k: Array in [[l0, ul, t0], [r0, ur, t0], [r1, ur, t1], [l0, ul, t0], [r1, ur, t1], [l1, ul, t1]]:
				st.set_normal(n)
				st.set_uv(Vector2(k[1] + spray, k[2] * 0.985 + 0.005))
				st.set_color(Color(tone, k[2], 0.5))
				st.add_vertex(k[0])


static func _bush() -> Array:
	var rng := RandomNumberGenerator.new()
	rng.seed = 31
	var puffs := []
	for i in 7:
		var a := i * 2.4
		var r := 0.95 * sqrt(i / 7.0)
		puffs.append([Vector3(cos(a) * r, rng.randf_range(0.35, 0.95) * (1.2 - r * 0.6), sin(a) * r), Vector3(0.62, 0.52, 0.62) * rng.randf_range(0.75, 1.2)])
	return _finish(null, null, puffs, 13, 0.55, 3, 8)


static func _finish(near: Builder, mid: Builder, puffs: Array, cards: int, size: float, cell: int, noise_seed: int) -> Array:
	var out := []
	for lod in 3:
		var m := ArrayMesh.new()
		var wood: Builder = near if lod == 0 else mid
		if wood and (lod < 2 or puffs.is_empty()):
			wood.mesh(m)
			m.surface_set_material(0, bark)
		if not puffs.is_empty():
			var rng := RandomNumberGenerator.new()
			rng.seed = noise_seed
			_foliage(m, puffs, [cards, maxi(3, cards / 4), 1][lod], size * [1.0, 1.75, 3.0][lod], cell, rng, 1 if lod < 2 else 2)
		out.append(m)
	return out


## Cards over round masses, each a point the shader opens towards the eye.
## COLOR: r tone, g height in the crown, b size / 4, a leaf cell.
static func _foliage(m: ArrayMesh, puffs: Array, per_puff: int, size: float, cell: int, rng: RandomNumberGenerator, skip: int) -> void:
	var v := PackedVector3Array()
	var nr := PackedVector3Array()
	var uv := PackedVector2Array()
	var col := PackedColorArray()
	var idx := PackedInt32Array()
	var mid := Vector3.ZERO
	var top := -1e9
	var low := 1e9
	for p: Array in puffs:
		mid += p[0] / puffs.size()
		top = maxf(top, p[0].y + p[1].y)
		low = minf(low, p[0].y - p[1].y)
	for k in range(0, puffs.size(), skip):
		var p: Array = puffs[k]
		for i in per_puff:
			var y := 1.0 - 2.0 * (i + 0.5) / per_puff
			var a := i * 2.39996 + rng.randf() * 0.9
			var d := Vector3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y))
			var at: Vector3 = p[0] + d * p[1] * rng.randf_range(0.45, 1.0)
			var n := (d * 0.8 + (at - mid).normalized()).normalized()
			var up := clampf((at.y - low) / (top - low), 0.0, 1.0)
			var c := Color(rng.randf(), clampf(up * 0.70 + (d.y * 0.5 + 0.5) * 0.30, 0.0, 1.0), clampf(size * rng.randf_range(0.75, 1.25) / 4.0, 0.0, 1.0), (cell + 0.5) / 4.0)
			var o := v.size()
			for q: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]:
				v.append(at)
				nr.append(n)
				uv.append(q)
				col.append(c)
			idx.append_array([o, o + 1, o + 2, o, o + 2, o + 3])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_NORMAL] = nr
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_COLOR] = col
	arr[Mesh.ARRAY_INDEX] = idx
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	m.surface_set_material(m.get_surface_count() - 1, leaves)


## A blade that leaves `from` along `out`, rises, then falls under its weight.
static func _blade(st: SurfaceTool, from: Vector3, out: Vector3, long: float, wide: float, rise: float, tone: float, cut: bool, parts: int, fall := 0.35) -> void:
	var side := out.cross(Vector3.UP).normalized()
	var prev := from
	var prev_w := wide * 0.25
	for i in parts:
		var t := (i + 1.0) / parts
		var p := from + out * long * t * (1.0 - 0.22 * t) + Vector3.UP * long * (rise * t - (rise * 0.9 + fall) * t * t)
		var w := wide * sin(PI * clampf(0.12 + 0.88 * t, 0, 1)) + 0.01
		var n := (p - prev).cross(side).normalized()
		if n.y < 0.0:
			n = -n
		var t0 := float(i) / parts
		for q: Array in [[prev - side * prev_w, 0.0, t0], [prev + side * prev_w, 1.0, t0], [p + side * w, 1.0, t], [prev - side * prev_w, 0.0, t0], [p + side * w, 1.0, t], [p - side * w, 0.0, t]]:
			st.set_normal(n)
			st.set_uv(Vector2(q[1], q[2]))
			st.set_color(Color(tone, q[2], 1.0 if cut else 0.0))
			st.add_vertex(q[0])
		prev = p
		prev_w = w


static func _palm(count: int, tall: float, long: float, rise: float, trunk: float, cut: bool) -> Array:
	var out := []
	for lod in 3:
		var rng := RandomNumberGenerator.new()
		rng.seed = count * 7 + int(tall * 10.0)
		var m := ArrayMesh.new()
		var top := Vector3(tall * 0.13, tall, tall * 0.05)
		if tall > 1.0:
			var b := Builder.new()
			var prev := Vector3(0, -0.4, 0)
			for i in 6:
				var t := (i + 1) / 6.0
				var p := Vector3(top.x * t * t, tall * t, top.z * t * t)
				b.tube(prev, p, trunk * (1.35 if i == 0 else 1.0), trunk * lerpf(1.0, 0.75, t), Paint.k("7a6a55" if i % 2 else "6c5d4b"), 7 if lod == 0 else 4, false)
				prev = p
			b.mesh(m)
			m.surface_set_material(0, bark)
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var n: int = int(count * [1.9, 1.3, 0.9][lod])
		for i in n:
			var a := i * 2.39996 + rng.randf() * 0.4
			var o := Vector3(cos(a), 0, sin(a))
			_blade(st, top, o, long * rng.randf_range(0.75, 1.1), long * (0.17 if cut else 0.21), rise * rng.randf_range(0.35, 1.25) * (1.0 - 0.5 * float(i) / n), rng.randf(), cut and lod < 2, [6, 4, 3][lod])
		st.commit(m)
		m.surface_set_material(m.get_surface_count() - 1, frond)
		out.append(m)
	return out


## Weed that stands in the water, waving.
static func _ribbon(st: SurfaceTool, from: Vector3, out: Vector3, long: float, wide: float, rng: RandomNumberGenerator, parts: int) -> void:
	var side := out.cross(Vector3.UP).normalized()
	var tone := rng.randf()
	var prev := from
	var turn := rng.randf() * TAU
	for i in parts:
		var t := (i + 1.0) / parts
		var p := from + Vector3.UP * long * t + (out * sin(t * 5.0 + turn) + side * cos(t * 4.0 + turn)) * 0.32 * t
		var w := wide * sin(PI * clampf(0.10 + 0.88 * t, 0, 1)) + 0.02
		for q: Array in [[prev - side * w, 0.0, t - 1.0 / parts], [prev + side * w, 1.0, t - 1.0 / parts], [p + side * w, 1.0, t], [prev - side * w, 0.0, t - 1.0 / parts], [p + side * w, 1.0, t], [p - side * w, 0.0, t]]:
			st.set_normal(out)
			st.set_uv(Vector2(q[1], q[2]))
			st.set_color(Color(tone, q[2], 0.0))
			st.add_vertex(q[0])
		prev = p


static func _kelp() -> Array:
	var out := []
	for lod in 3:
		var rng := RandomNumberGenerator.new()
		rng.seed = 5
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for i in int([9, 6, 4][lod]):
			var a := i * 2.4
			var o := Vector3(cos(a), 0, sin(a))
			var long := rng.randf_range(4.0, 8.0)
			for q in 2:
				_ribbon(st, o * (0.25 + 0.45 * q), o, long * (1.0 - 0.3 * q), 0.20, rng, [7, 5, 3][lod])
		var m := st.commit()
		m.surface_set_material(0, frond)
		out.append(m)
	return out


static func _bamboo() -> Array:
	var rng := RandomNumberGenerator.new()
	rng.seed = 14
	var near := Builder.new()
	var mid := Builder.new()
	var puffs := []
	for i in 9:
		var a := i * 2.4
		var foot := Vector3(cos(a), 0, sin(a)) * 0.95 * sqrt(i / 9.0)
		var top := foot * 1.9 + Vector3(rng.randf_range(-0.4, 0.4), rng.randf_range(7.5, 10.5), rng.randf_range(-0.4, 0.4))
		near.tube(foot, top, 0.055, 0.02, Paint.k("8a9a52" if i % 2 else "738a45"), 5, false)
		if i % 2 == 0:
			mid.tube(foot, top, 0.055, 0.02, Paint.k("7f9049"), 3, false)
		for q in 3:
			puffs.append([foot.lerp(top, 0.55 + q * 0.2), Vector3(0.75, 0.55, 0.75)])
	return _finish(near, mid, puffs, 8, 0.75, 3, 9)
