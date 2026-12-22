class_name WorldMap
## The game's whole world (data/world.json: 21 regions, their places and roads) and the picture
## of it: a diorama built, lit and photographed once by --bake into baked/world.bin. The same
## camera arithmetic then finds where any place lies on the picture.

const SCALE := 8.6 # diorama units per kilometre
const PITCH := 0.96 # how steeply the camera looks down, radians
const SPAN := Vector2(1244, 700) # units the picture covers, across and up
const PIXELS := Vector2i(5120, 2880)

static var regions: Array = []
static var nodes: Array = [] # [id, x km, y km, height m, region id, name]
static var roads: Array = []
static var by_id := {}
static var ways: Array[PackedVector2Array] = [] # the roads as drawn, km
static var rivers: Array[PackedVector2Array] = []
static var heights := PackedFloat32Array()
static var road_km := PackedFloat32Array()
static var kind := PackedInt32Array()


static func read() -> void:
	if not regions.is_empty():
		return
	var d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/world.json"))
	regions = d.regions
	nodes = d.nodes
	roads = d.roads
	var ridden: Dictionary = {}
	if FileAccess.file_exists("res://data/ways.json"):
		ridden = JSON.parse_string(FileAccess.get_file_as_string("res://data/ways.json"))
	for r: Dictionary in regions:
		r["km"] = ridden.get(r.id, r.km)
		var mid := Vector2.ZERO
		var top := 0.0
		var count := 0
		for n: Array in nodes:
			if n[4] == r.id:
				mid += Vector2(n[1], n[2])
				top = maxf(top, n[3])
				count += 1
		r["mid"] = mid / count
		r["top"] = top
		r["places"] = count
		by_id[r.id] = r


static func unit(km: Vector2, metres := 0.0) -> Vector3:
	return Vector3((km.x - 30.0) * SCALE, maxf(metres, 0.0) * 0.0085, (20.0 - km.y) * SCALE)


## Where a place lies on the picture, 0..1 from its top left corner.
static func on_picture(km: Vector2, metres := 0.0) -> Vector2:
	var p := unit(km, metres)
	var up := p.y * cos(PITCH) - p.z * sin(PITCH)
	return Vector2(p.x / SPAN.x + 0.5, 0.5 - up / SPAN.y)


# --- Bake -----------------------------------------------------------------------------------

static func bake(b: Bake) -> void:
	read()
	var ids := {}
	for i in regions.size():
		ids[regions[i].id] = i
	var a := PackedFloat32Array()
	for n: Array in nodes:
		a.append_array([n[1], n[2], n[3], ids[n[4]]])
	for n: Array in nodes:
		var c := Color(by_id[n[4]].ground)
		a.append_array([c.r, c.g, c.b, 1.0])
	var segs := PackedFloat32Array()
	for r: Dictionary in roads:
		var p: Array = r.pts
		for i in range(0, p.size() - 3, 2):
			segs.append_array([p[i], p[i + 1], p[i + 2], p[i + 3]])
	var y5 := _node("volcano", true)
	var k := _node("sakura", true)
	var params := {
		"nodes_tex": ImageTexture.create_from_image(Image.create_from_data(nodes.size(), 2, false, Image.FORMAT_RGBAF, a.to_byte_array())),
		"segs_tex": _pack(segs),
		"node_count": nodes.size(), "seg_count": segs.size() / 4, "way_count": 0, "river_count": 0,
		"cones": [Vector4(y5.x + 2.6, y5.y + 1.2, -34.0, 5.4), Vector4(k.x + 2.0, k.y + 2.6, 36.0, 5.8), Vector4(-100, -100, 1, 1), Vector4(-100, -100, 1, 1)],
	}
	# The land as it would be without roads; then rivers and roads find their way over it.
	await _survey(b, params)
	WorldWays.trace()
	var w := PackedFloat32Array()
	for line in ways:
		for i in line.size() - 1:
			w.append_array([line[i].x, line[i].y, line[i + 1].x, line[i + 1].y])
	params["ways_tex"] = _pack(w)
	params["way_count"] = w.size() / 4
	var ends := PackedFloat32Array()
	var wide := PackedFloat32Array()
	for line in rivers:
		for i in line.size() - 1:
			ends.append_array([line[i].x, line[i].y, line[i + 1].x, line[i + 1].y])
			wide.append_array([lerpf(0.03, 0.17, float(i) / line.size()), 0, 0, 0])
	params["river_count"] = ends.size() / 4
	params["rivers_tex"] = _pack(ends, wide)
	print("  %d stretches of road, %d of river" % [w.size() / 4, ends.size() / 4])
	await _survey(b, params)
	_count_km()
	var out := FileAccess.open("res://data/painted-ways.json", FileAccess.WRITE)
	out.store_string(JSON.stringify(WorldWays.follow()))
	out.close()
	var size := Course.GRID * Course.GRID
	var grid := PackedFloat32Array()
	grid.resize(size * 4)
	for i in size:
		grid[i * 4] = heights[i]
		grid[i * 4 + 1] = 100.0
	var img := Image.create_from_data(Course.GRID, Course.GRID, false, Image.FORMAT_RGBAF, grid.to_byte_array())
	var land := await b._draw("bake_world_land", Vector2i(4096, 4096), params, Image.FORMAT_RGBA8)
	print("  world painted")
	# The valley's materials, wearing the world's maps for the time of a photograph.
	Paint.height = ImageTexture.create_from_image(img)
	Paint.land = Paint.mipped(land)
	RenderingServer.global_shader_parameter_set("air_k", 0.0)
	RenderingServer.global_shader_parameter_set("drift_k", 0.0)
	var cast := await b._photograph(func(into: Node) -> void: _build(into, true), Vector2i(4096, 4096), func(cam: Camera3D) -> void:
		cam.size = Course.WORLD
		cam.position = Vector3(0, 400, 0)
		cam.rotation = Vector3(-PI * 0.5, 0, 0), Color.WHITE)
	cast = await b._draw("bake_shadow", Vector2i(4096, 4096), {"src": ImageTexture.create_from_image(cast), "grid_tex": Paint.height}, Image.FORMAT_R8)
	Paint.shadow = Paint.mipped(cast)
	var shot := await b._photograph(func(into: Node) -> void: _build(into, false), PIXELS, func(cam: Camera3D) -> void:
		cam.size = SPAN.y
		cam.position = Vector3(0, sin(PITCH), cos(PITCH)) * 900.0
		cam.rotation = Vector3(-PITCH, 0, 0), Color("1b5f86"))
	shot = await b._draw("bake_paint", PIXELS, {"src": ImageTexture.create_from_image(shot), "radius": 2}, Image.FORMAT_RGB8)
	b._save("world", shot.save_webp_to_buffer(true, 0.88))
	RenderingServer.global_shader_parameter_set("air_k", 1.0)
	RenderingServer.global_shader_parameter_set("drift_k", 1.0)


static func _pack(row: PackedFloat32Array, second := PackedFloat32Array()) -> ImageTexture:
	var n := maxi(1, ceili(row.size() / 4 / 512.0))
	var all := PackedFloat32Array()
	row = row.duplicate()
	row.resize(n * 512 * 4)
	if second.is_empty():
		return ImageTexture.create_from_image(Image.create_from_data(512, n, false, Image.FORMAT_RGBAF, row.to_byte_array()))
	second = second.duplicate()
	second.resize(n * 512 * 4)
	for i in n:
		all.append_array(row.slice(i * 2048, i * 2048 + 2048))
		all.append_array(second.slice(i * 2048, i * 2048 + 2048))
	return ImageTexture.create_from_image(Image.create_from_data(512, n * 2, false, Image.FORMAT_RGBAF, all.to_byte_array()))


static func _survey(b: Bake, params: Dictionary) -> void:
	var bytes := (await b._draw("bake_world_grid", Vector2i(1024, 1024), params, Image.FORMAT_RGBA8)).get_data()
	var size := Course.GRID * Course.GRID
	heights.resize(size)
	road_km.resize(size)
	kind.resize(size)
	for i in size:
		heights[i] = (bytes[i * 4] * 256.0 + bytes[i * 4 + 1]) / 65535.0 * 64.0
		road_km[i] = bytes[i * 4 + 2] / 255.0 * 8.0
		kind[i] = bytes[i * 4 + 3] / 8 - 1


## Kilometres of road in each region, for its card.
static func _count_km() -> void:
	var out := {}
	for line in ways:
		for i in line.size() - 1:
			var u := unit((line[i] + line[i + 1]) * 0.5)
			var k := kind[_i(u.x, u.z)]
			if k >= 0:
				var id: String = regions[k].id
				out[id] = out.get(id, 0.0) + line[i].distance_to(line[i + 1])
	for id: String in out:
		out[id] = roundi(out[id])
		by_id[id].km = out[id]
	var f := FileAccess.open("res://data/ways.json", FileAccess.WRITE)
	f.store_string(JSON.stringify(out))
	f.close()
	print("  km ", out)


static func _node(region: String, top := false) -> Vector2:
	var best: Array = []
	for n: Array in nodes:
		if n[4] == region and (best.is_empty() or (top and n[3] > best[3])):
			best = n
	return Vector2(best[1], best[2])


static func _i(x: float, z: float) -> int:
	return clampi(int((z / Course.WORLD + 0.5) * Course.GRID), 0, Course.GRID - 1) * Course.GRID + clampi(int((x / Course.WORLD + 0.5) * Course.GRID), 0, Course.GRID - 1)


static func _build(into: Node, casting: bool) -> void:
	var s := Scenery.new()
	into.add_child(s)
	s.casting = casting
	s.leaves = Paint.mat("flatten", {"leaf": 1.0, "cut": 0.16}) if casting else Paint.mat("leaves", {"cut": 0.16})
	s.solid = Paint.mat("flatten") if casting else Paint.mat("solid", {"brush": 0.35})
	if not casting:
		var ground := Paint.mat("ground")
		var mesh := s._grid_mesh(100.0, 64)
		for j in range(-1, 13):
			for i in range(-1, 13):
				var mi := MeshInstance3D.new()
				mi.mesh = mesh
				mi.material_override = ground
				mi.position = Vector3(i * 100.0 - 600.0, 0, j * 100.0 - 600.0)
				s.add_child(mi)
	s._species()
	_trees(s)
	_towns(s)
	_wonders(s)


static func _trees(s: Scenery) -> void:
	# What grows in each region: [species, tint from, tint to, chance per spot, size].
	var flora := {
		"polder": [[4, "7f9a4c", "a0aa55", 0.05, 0.22]], "flanders": [[0, "6f8f45", "8fa84e", 0.10, 0.22]],
		"ardennes": [[3, "3f6a4c", "54794a", 0.42, 0.24], [0, "5f8745", "7b9b47", 0.30, 0.24]], "nord": [[4, "7f9a4c", "a0aa55", 0.03, 0.2]],
		"fjord": [[3, "3f6a4c", "4c7450", 0.42, 0.24]], "highlands": [[3, "4c6f50", "5f7f52", 0.08, 0.24]],
		"toscana": [[4, "4f7343", "5f8045", 0.18, 0.27], [0, "7f9450", "98a45a", 0.10, 0.2]], "riviera": [[0, "6f8f45", "8fa84e", 0.20, 0.22], [4, "4f7343", "5f8045", 0.05, 0.25]],
		"lario": [[3, "3f6a4c", "54794a", 0.25, 0.23], [4, "4f7343", "5f8045", 0.10, 0.25]], "alpine": [[3, "3b6549", "4f7549", 0.42, 0.24]],
		"savanna": [[5, "8a9a45", "a5a54e", 0.07, 0.75]], "sakura": [[2, "eeb0c2", "f8d5da", 0.36, 0.34], [3, "3f6a4c", "54794a", 0.12, 0.23]],
		"jungle": [[1, "3f7a42", "5c9a48", 0.62, 0.27], [0, "4a8a44", "77a848", 0.30, 0.24]], "reef": [],
	}
	var rng := RandomNumberGenerator.new()
	rng.seed = 77
	var groups := {}
	var step := 3.3
	var n := int(Course.WORLD / step)
	for j in n:
		for i in n:
			var x := (i + rng.randf()) * step - 600.0
			var z := (j + rng.randf()) * step - 600.0
			var roll := rng.randf()
			var pick := rng.randf()
			var sc := rng.randf_range(0.8, 1.3)
			var o := _i(x, z)
			if kind[o] < 0 or road_km[o] < 0.30 or heights[o] > 15.0:
				continue
			var clump := clampf(Course.n2.get_noise_2d(x * 1.6, z * 1.6) * 1.6 + 0.62, 0.0, 1.4)
			# Near a border, trees of the next country stand among these.
			var beside := kind[_i(x + (rng.randf() + rng.randf() - 1.0) * 26.0, z + (rng.randf() + rng.randf() - 1.0) * 26.0)]
			if beside < 0:
				beside = kind[o]
			for f: Array in flora.get(regions[beside].id, []):
				if roll < f[3] * clump:
					if not groups.has(f[0]):
						groups[f[0]] = []
					var b := Basis(Vector3.UP, pick * TAU).scaled(Vector3.ONE * f[4] * sc * 1.75)
					groups[f[0]].append([Transform3D(b, Vector3(x, heights[o] - 0.05, z)), Color(str(f[1])).lerp(Color(str(f[2])), pick).srgb_to_linear()])
					break
				roll -= f[3] * clump
	for g: int in groups:
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = s._multimesh(s.species[g][1], groups[g], 6.0)
		s.add_child(mi)
	# Heaps of white around the isles on high.
	var puffs := []
	for i in 9000:
		var x := rng.randf_range(60, 480)
		var z := rng.randf_range(-400, -170)
		var o := _i(x, z)
		if heights[o] > 3.0:
			continue
		var rim := false
		for q in 8:
			var e := _i(x + cos(q * 0.785) * 11.0, z + sin(q * 0.785) * 11.0)
			if heights[e] > 14.0 and (regions[kind[e]].id == "clouds" or regions[kind[e]].id == "moon"):
				rim = true
		if rim and rng.randf() < 0.55:
			puffs.append([Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(1.0, 0.8, 1.0) * rng.randf_range(4.0, 8.5)), Vector3(x, rng.randf_range(2.0, 13.0), z)), Color(1.0, 0.97, 0.97)])
	if not s.casting and not puffs.is_empty():
		var white := MultiMeshInstance3D.new()
		white.multimesh = s._multimesh(s.species[5][0], puffs, 20.0)
		white.material_override = Paint.mat("cloudlet")
		s.add_child(white)


static func _hut(b: Builder, at: Vector3, turn: float, sc: float, wall: String, roof: String) -> void:
	b.xf = Transform3D(Basis(Vector3.UP, turn).scaled(Vector3.ONE * sc), at)
	b.box(Vector3(0, 0.45, 0), Vector3(1.5, 0.95, 1.05), Paint.k(wall))
	for sg: float in [-1.0, 1.0]:
		b.quad(Vector3(-0.88, 0.82, sg * 0.68), Vector3(0.88, 0.82, sg * 0.68), Vector3(0.88, 1.55, 0), Vector3(-0.88, 1.55, 0), Paint.k(roof), Vector3(0, 0.6, sg))
		b.tri(Vector3(sg * 0.75, 0.92, -0.52), Vector3(sg * 0.75, 0.92, 0.52), Vector3(sg * 0.75, 1.48, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), Paint.k(wall))
	b.box(Vector3(0, 0.3, 0.54), Vector3(0.28, 0.6, 0.04), Paint.k("6b5444"))


static func _towns(s: Scenery) -> void:
	var look := {
		"polder": ["f3ecda", "c4623f"], "flanders": ["c98a68", "9c4a3a"], "ardennes": ["e6dcc6", "5f7486"], "nord": ["c07a5c", "8a4236"], "fjord": ["b8483c", "4c4a50"],
		"highlands": ["ece6da", "5a6068"], "toscana": ["ecd0a0", "c4623f"], "riviera": ["f4d9b8", "d9744e"], "lario": ["f0dcb0", "c4623f"], "alpine": ["9a7050", "6a4c3a"],
		"mesa": ["d8a070", "b0764c"], "dunes": ["f0dcb4", "e2c48c"], "savanna": ["c99a62", "a87c48"], "sakura": ["f3ecda", "4f6070"], "jungle": ["b08a5c", "7f8a48"],
		"volcano": ["8a8088", "b8483c"], "glacier": ["d8e8f2", "6f9ab8"], "icefield": ["eef4f8", "a8c8dc"], "clouds": ["fbf3e4", "e0b04a"], "moon": ["e8e6ea", "8fa0b8"], "reef": ["f0e2c0", "e08a78"],
	}
	var rng := RandomNumberGenerator.new()
	rng.seed = 31
	var b := Builder.new()
	for n: Array in nodes:
		if n[4] == "reef":
			continue
		var at := unit(Vector2(n[1], n[2]))
		var c: Array = look[n[4]]
		for i in 7:
			var a := i * 2.4 + rng.randf()
			var r := rng.randf_range(3.0, 7.0)
			var x := at.x + cos(a) * r
			var z := at.z + sin(a) * r
			var o := _i(x, z)
			if kind[o] < 0 or road_km[o] < 0.27 or heights[o] < 0.2:
				continue
			_hut(b, Vector3(x, heights[o] - 0.1, z), rng.randf() * TAU, rng.randf_range(1.5, 2.1), c[0], c[1])
	s._solid(b)


## An open spot near a region's places, clear of its roads.
static func _spot(region: String, want: float, rng: RandomNumberGenerator) -> Vector3:
	var best := Vector3.ZERO
	var score := 1e9
	for n: Array in nodes:
		if n[4] != region:
			continue
		for i in 40:
			var p := unit(Vector2(n[1], n[2])) + Vector3(rng.randf_range(-24, 24), 0, rng.randf_range(-24, 24))
			var o := _i(p.x, p.z)
			if kind[o] < 0 or regions[kind[o]].id != region:
				continue
			var k := absf(road_km[o] - want) + rng.randf() * 0.12
			if k < score:
				score = k
				best = Vector3(p.x, heights[o], p.z)
	return best


static func _wonders(s: Scenery) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 13
	var b := Builder.new()
	var stand := func(region: String, want: float, sc: float) -> void:
		b.xf = Transform3D(Basis(Vector3.UP, rng.randf_range(-0.4, 0.4)).scaled(Vector3.ONE * sc * 1.7), _spot(region, want, rng))
	for i in 7: # windmills
		stand.call("polder" if i < 5 else "flanders", 0.45, 1.0)
		b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(1.2, 0), Vector2(0.8, 3.4), Vector2(0.95, 3.5), Vector2(0.0, 4.6)]), Paint.k("f1e4c8"), 10, Vector3.ONE, [Paint.k("f1e4c8"), Paint.k("8a4a38"), Paint.k("8a4a38")])
		var keep := b.xf
		for q in 4:
			b.xf = keep * Transform3D(Basis(Vector3.BACK, q * PI * 0.5 + 0.5), Vector3(0, 3.5, 1.25))
			b.box(Vector3(0.28, 1.9, 0), Vector3(0.7, 2.9, 0.08), Paint.k("fbf3e0"))
			b.box(Vector3(0, 1.7, 0), Vector3(0.12, 3.4, 0.12), Paint.k("6b5444"))
	stand.call("riviera", 0.5, 1.5) # a lighthouse
	b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(0.9, 0), Vector2(0.75, 1.5), Vector2(0.65, 3.0), Vector2(0.55, 4.5), Vector2(0.8, 4.6), Vector2(0.5, 5.4), Vector2(0, 6.0)]), Paint.k("fbf3e0"), 12, Vector3.ONE, [Paint.k("fbf3e0"), Paint.k("d9573f"), Paint.k("fbf3e0"), Paint.k("d9573f"), Paint.k("f4c95a"), Paint.k("d9573f")])
	for i in 3: # pyramids
		stand.call("dunes", 0.9 + i * 0.2, 1.7 - i * 0.4)
		b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(4.6, -0.4), Vector2(0, 5.0)]), Paint.k("e8c88c"), 4)
	for i in 9: # buttes
		stand.call("mesa", 0.8, rng.randf_range(0.8, 1.5))
		b.lathe(Vector3.ZERO, PackedVector2Array([Vector2(3.4, -0.5), Vector2(2.2, 1.6), Vector2(1.9, 5.0), Vector2(1.7, 5.5), Vector2(0, 5.6)]), Paint.k("c87a50"), 9, Vector3(1, 1, 0.8), [Paint.k("d89868"), Paint.k("bd6a44"), Paint.k("d08558"), Paint.k("e0a474")])
	for part: Array in [["highlands", 1.15, "a8a49c", "6a7078"], ["clouds", 1.5, "fdf2dc", "e8a8b8"]]: # castles
		stand.call(part[0], 0.6, part[1])
		b.box(Vector3(0, 1.0, 0), Vector3(3.4, 2.2, 2.6), Paint.k(part[2]))
		for c: Vector3 in [Vector3(-1.7, 0, -1.3), Vector3(1.7, 0, -1.3), Vector3(-1.7, 0, 1.3), Vector3(1.7, 0, 1.3), Vector3(0, 1.4, -0.4)]:
			b.lathe(c, PackedVector2Array([Vector2(0.62, 0), Vector2(0.62, 3.2), Vector2(0.80, 3.3), Vector2(0, 5.0)]), Paint.k(part[2]), 10, Vector3.ONE, [Paint.k(part[2]), Paint.k(part[3]), Paint.k(part[3])])
	stand.call("jungle", 0.6, 1.3) # a forgotten temple
	for i in 5:
		b.box(Vector3(0, 0.45 + i * 0.8, 0), Vector3(6.0 - i * 1.05, 0.85, 6.0 - i * 1.05), Paint.k("a8a184" if i % 2 else "958f74"))
	b.box(Vector3(0, 4.6, 0), Vector3(1.5, 1.1, 1.5), Paint.k("7f8a5c"))
	stand.call("sakura", 0.5, 1.2) # a pagoda
	for i in 4:
		var w := 2.4 - i * 0.42
		b.box(Vector3(0, 0.55 + i * 1.25, 0), Vector3(w, 1.0, w), Paint.k("c9503c"))
		b.lathe(Vector3(0, 1.0 + i * 1.25, 0), PackedVector2Array([Vector2(w * 1.12, 0), Vector2(w * 0.5, 0.5)]), Paint.k("4f6070"), 4)
	b.tube(Vector3(0, 5.2, 0), Vector3(0, 6.8, 0), 0.08, 0.02, Paint.k("e0b04a"), 5)
	for i in 5: # igloos
		stand.call("icefield", 0.4, 0.8)
		b.ball(Vector3.ZERO, Vector3(1.5, 1.4, 1.5), Paint.k("f4f9fc"), 7, 12)
		b.box(Vector3(0, 0.4, 1.4), Vector3(0.9, 0.9, 0.9), Paint.k("cfe2ee"))
	stand.call("moon", 0.7, 1.4) # the rocket
	b.lathe(Vector3(0, 0.8, 0), PackedVector2Array([Vector2(0.5, 0), Vector2(0.95, 1.4), Vector2(0.95, 3.0), Vector2(0.6, 4.4), Vector2(0, 5.4)]), Paint.k("fbf3e0"), 12, Vector3.ONE, [Paint.k("d9573f"), Paint.k("fbf3e0"), Paint.k("fbf3e0"), Paint.k("d9573f")])
	for q in 3:
		var a := q * TAU / 3.0
		b.tube(Vector3(cos(a) * 0.7, 1.8, sin(a) * 0.7), Vector3(cos(a) * 1.7, 0, sin(a) * 1.7), 0.18, 0.12, Paint.k("d9573f"), 5)
	stand.call("nord", 0.5, 1.2) # a pit head and its heap
	for sg: float in [-1.0, 1.0]:
		b.tube(Vector3(sg * 1.0, 0, 0.6), Vector3(0, 4.4, 0), 0.12, 0.1, Paint.k("5a4a48"), 5)
		b.tube(Vector3(sg * 1.0, 0, -0.8), Vector3(0, 4.4, 0), 0.12, 0.1, Paint.k("5a4a48"), 5)
	b.lathe(Vector3(5.0, -0.2, 1.0), PackedVector2Array([Vector2(3.6, 0), Vector2(0, 3.4)]), Paint.k("5f5a5e"), 12)
	# Boats on the open sea, and something large that minds its own business.
	var set_sail := 0
	while set_sail < 16:
		var x := rng.randf_range(-540, 540)
		var z := rng.randf_range(-400, 420)
		var o := _i(x, z)
		if kind[o] < 0 or heights[o] > 0.0 or road_km[o] > 0.0 or heights[_i(x + 12, z)] > 0.0 or heights[_i(x - 12, z)] > 0.0:
			continue
		set_sail += 1
		b.xf = Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * 1.9), Vector3(x, 0, z))
		b.ball(Vector3(0, 0.15, 0), Vector3(0.7, 0.55, 1.7), Paint.k(["b8503f", "4f7390", "e0a849"][set_sail % 3]), 6, 10)
		b.tube(Vector3(0, 0.4, 0), Vector3(0, 3.8, 0), 0.06, 0.04, Paint.k("6b5444"), 5)
		b.tri(Vector3(0, 3.7, 0.05), Vector3(0, 0.9, 0.05), Vector3(0, 0.9, 1.7), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, Paint.k("fdf6e6"))
		b.tri(Vector3(0, 3.4, -0.05), Vector3(0, 0.9, -0.05), Vector3(0, 0.9, -1.2), Vector3.RIGHT, Vector3.RIGHT, Vector3.RIGHT, Paint.k("f3e2c4"))
	b.xf = Transform3D(Basis(Vector3.UP, 0.5).scaled(Vector3.ONE * 4.2), Vector3(-520, 0, 210))
	b.ball(Vector3(0, 0, 0), Vector3(3.6, 1.5, 1.7), Paint.k("4f7390"), 9, 16)
	b.ball(Vector3(-0.6, -0.15, 0.2), Vector3(3.3, 1.2, 1.7), Paint.k("dfe8ea"), 8, 14)
	b.tube(Vector3(3.2, 0.2, 0), Vector3(4.8, 1.3, 0), 0.5, 0.22, Paint.k("4f7390"), 7)
	for sg: float in [-1.0, 1.0]:
		b.ball(Vector3(5.0, 1.6, sg * 0.6), Vector3(0.5, 0.16, 0.8), Paint.k("4f7390"), 5, 9)
	for i in 7:
		var a := i * 0.9
		b.ball(Vector3(-1.4 + cos(a) * 0.5, 2.0 + 0.32 * (i % 4), sin(a) * 0.5), Vector3.ONE * (0.42 - 0.03 * i), Paint.k("f2fafb"), 5, 8)
	s._solid(b)
	if not s.casting: # a rainbow over the clouds
		var mid := unit(by_id["clouds"].mid)
		var r := Builder.new()
		var bands := ["e0705c", "f0a860", "f4d878", "9cc878", "7cb4dc", "a890cc"]
		for q in bands.size():
			for i in 30:
				var a0 := PI * i / 30.0
				var a1 := PI * (i + 1) / 30.0
				var r0 := 34.0 - q * 1.1
				var c0 := mid + Vector3(0, 18, 6)
				r.quad(c0 + Vector3(cos(a0) * r0, sin(a0) * r0 * 0.8, 0), c0 + Vector3(cos(a1) * r0, sin(a1) * r0 * 0.8, 0), c0 + Vector3(cos(a1) * (r0 - 1.1), sin(a1) * (r0 - 1.1) * 0.8, 0), c0 + Vector3(cos(a0) * (r0 - 1.1), sin(a0) * (r0 - 1.1) * 0.8, 0), Paint.k(bands[q]), Vector3(-0.58, 0.58, 0.58))
		s._solid(r)
