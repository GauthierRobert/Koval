class_name Scenery
extends Node3D
## Everything that stands still in the valley, built once at load: land, lane, lake, woods,
## flowers, village, windmills, the great tree and the isles in the sky. Woods and flowers are
## gathered in square cells so that what the camera cannot see costs nothing.

const CELL := 100.0

var leaves: ShaderMaterial
var solid: ShaderMaterial
var flower_mat: ShaderMaterial
var spinning: Array[Node3D] = []
var species: Array = [] # [near mesh, far mesh]
var plants := {} # Vector3i(cell x, cell z, species) -> [[Transform3D, Color], ...]
var flowers := {}
var props := {} # chunk of lane -> Builder
var casting := false # bake: only what casts a shadow, laid flat


func build(for_shadows := false) -> void:
	casting = for_shadows
	if casting:
		leaves = Paint.mat("flatten", {"leaf": 1.0})
		solid = Paint.mat("flatten")
	else:
		leaves = Paint.mat("leaves")
		solid = Paint.mat("solid", {"brush": 0.55})
		flower_mat = Paint.mat("flower")
		_land()
		_mountains()
		_lane()
		_lake()
		_birds()
	_species()
	_woods()
	_blossom()
	_village()
	_roadside()
	_windmills()
	_great_tree()
	_isles()
	if not casting:
		_flowers()
	_plant_all()
	for key in props:
		_solid(props[key])


func _solid(b: Builder, parent: Node3D = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = b.mesh()
	mi.material_override = solid
	if casting:
		mi.extra_cull_margin = 200.0
	parent.add_child(mi)
	return mi


# --- Land -----------------------------------------------------------------------------------

func _grid_mesh(size: float, cells: int) -> ArrayMesh:
	# A flat grid with a skirt hanging from its rim, which hides the seams between details.
	var v := PackedVector3Array()
	var idx := PackedInt32Array()
	var n := cells + 3
	for j in n:
		for i in n:
			var x := clampi(i - 1, 0, cells)
			var z := clampi(j - 1, 0, cells)
			var rim := i == 0 or j == 0 or i == n - 1 or j == n - 1
			v.append(Vector3(x * size / cells, -4.0 if rim else 0.0, z * size / cells))
	for j in n - 1:
		for i in n - 1:
			var a := j * n + i
			idx.append_array([a, a + 1, a + n, a + 1, a + n + 1, a + n])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	m.custom_aabb = AABB(Vector3(0, -10, 0), Vector3(size, 260, size))
	return m


func _land() -> void:
	var mat := Paint.mat("ground")
	var near := _grid_mesh(CELL, 48)
	var far := _grid_mesh(CELL, 14)
	var n := int(Course.WORLD / CELL)
	for j in n:
		for i in n:
			var at := Vector3(i * CELL - Course.WORLD * 0.5, 0, j * CELL - Course.WORLD * 0.5)
			for lod in 2:
				var mi := MeshInstance3D.new()
				mi.mesh = near if lod == 0 else far
				mi.material_override = mat
				mi.position = at
				if lod == 0:
					mi.visibility_range_end = 190.0
				else:
					mi.visibility_range_begin = 190.0
				add_child(mi)


func _mountains() -> void:
	var rings := 46
	var spokes := 300
	var pos := PackedVector3Array()
	for j in rings:
		var r := 560.0 * pow(4600.0 / 560.0, float(j) / (rings - 1))
		for i in spokes:
			var a := TAU * i / spokes
			var p := Vector3(cos(a) * r, 0, sin(a) * r)
			p.y = Course.wild(p.x, p.z)
			if maxf(absf(p.x), absf(p.z)) < 610.0:
				p.y -= 14.0
			pos.append(p)
	var nor := PackedVector3Array()
	var idx := PackedInt32Array()
	for j in rings:
		for i in spokes:
			var du := pos[j * spokes + (i + 1) % spokes] - pos[j * spokes + posmod(i - 1, spokes)]
			var dv := pos[mini(j + 1, rings - 1) * spokes + i] - pos[maxi(j - 1, 0) * spokes + i]
			var nn := du.cross(dv).normalized()
			nor.append(nn if nn.y > 0.0 else -nn)
			if j < rings - 1:
				var a := j * spokes + i
				var b := j * spokes + (i + 1) % spokes
				idx.append_array([a, b, a + spokes, b, b + spokes, a + spokes])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = pos
	arr[Mesh.ARRAY_NORMAL] = nor
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	var mi := MeshInstance3D.new()
	mi.mesh = m
	mi.material_override = Paint.mat("mountain")
	add_child(mi)


func _lane() -> void:
	# Strips of 80 m; the village part (COLOR.r = 1) is paved.
	var mat := Paint.mat("road")
	var lats := [-2.7, -1.9, -0.9, 0.0, 0.9, 1.9, 2.7]
	var n := Course.pts.size()
	var i := 0
	while i < n:
		var v := PackedVector3Array()
		var uv := PackedVector2Array()
		var col := PackedColorArray()
		var idx := PackedInt32Array()
		var count := mini(40, n - i)
		for k in count + 1:
			var d := (i + k) * Course.length / n
			var s := fposmod(d / Course.length, 1.0)
			var set_k := Course.band(s, Vector2(0.233, 0.315), 0.009)
			for l: float in lats:
				var p := Course.at(d, l)
				p.y += 0.03 - 0.2 * smoothstep(1.9, 2.7, absf(l)) + 0.03 * (1.0 - absf(l) / 2.7)
				v.append(p)
				uv.append(Vector2(l, d))
				col.append(Color(set_k, 0, 0))
			if k < count:
				for l in lats.size() - 1:
					var a := k * lats.size() + l
					idx.append_array([a, a + 1, a + lats.size(), a + 1, a + lats.size() + 1, a + lats.size()])
		var arr := []
		arr.resize(Mesh.ARRAY_MAX)
		arr[Mesh.ARRAY_VERTEX] = v
		arr[Mesh.ARRAY_TEX_UV] = uv
		arr[Mesh.ARRAY_COLOR] = col
		arr[Mesh.ARRAY_INDEX] = idx
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		var mi := MeshInstance3D.new()
		mi.mesh = m
		mi.material_override = mat
		add_child(mi)
		i += count


func _lake() -> void:
	var pm := PlaneMesh.new()
	pm.size = Vector2(420, 420)
	var mi := MeshInstance3D.new()
	mi.mesh = pm
	mi.position = Vector3(Course.LAKE.x, Course.WATER, Course.LAKE.y)
	mi.material_override = Paint.mat("water")
	add_child(mi)


func _birds() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for sg: float in [-1.0, 1.0]:
		for t: Array in [[Vector3(0, 0, -0.35), Vector3(sg * 0.75, 0, -0.12), Vector3(0, 0, 0.18)], [Vector3(sg * 0.75, 0, -0.12), Vector3(sg * 1.55, 0, 0.18), Vector3(sg * 0.35, 0, 0.1)]]:
			for p: Vector3 in t:
				st.add_vertex(p)
	for p: Vector3 in [Vector3(-0.09, 0, -0.6), Vector3(0.09, 0, -0.6), Vector3(0, 0, 0.65)]:
		st.add_vertex(p)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = st.commit()
	mm.instance_count = 26
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	for i in 26:
		mm.set_instance_transform(i, Transform3D(Basis(), Vector3(rng.randf_range(0, 60) + (i % 3) * 105.0, rng.randf_range(20, 46), rng.randf_range(-30, 40))))
	mm.custom_aabb = AABB(Vector3(-400, 0, -300), Vector3(700, 120, 700))
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = Paint.mat("bird")
	add_child(mi)


# --- Trees ----------------------------------------------------------------------------------

## Foliage as brushed cards scattered over round masses. Each card is one point: the shader
## opens it towards the eye. Normals come from the masses, so light falls on volumes.
func _foliage(puffs: Array, per_puff: int, size: float, rng: RandomNumberGenerator, into: ArrayMesh) -> void:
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
	for p: Array in puffs:
		for i in per_puff:
			var y := 1.0 - 2.0 * (i + 0.5) / per_puff
			var a := i * 2.39996 + rng.randf() * 0.7
			var d := Vector3(cos(a) * sqrt(1.0 - y * y), y, sin(a) * sqrt(1.0 - y * y))
			var at: Vector3 = p[0] + d * p[1] * rng.randf_range(0.72, 1.0)
			# Cards buried in another mass never show.
			var hidden := false
			for q: Array in puffs:
				if q != p and ((at - q[0]) / q[1]).length() < 0.72:
					hidden = true
					break
			if hidden:
				continue
			var n := (d + (at - mid).normalized() * 0.7).normalized()
			var up := clampf((at.y - low) / (top - low), 0.0, 1.0)
			var c := Color(rng.randf(), clampf(up * 0.75 + (d.y * 0.5 + 0.5) * 0.25, 0.0, 1.0), size * rng.randf_range(0.8, 1.2) / 4.0)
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
	into.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	into.surface_set_material(into.get_surface_count() - 1, leaves)


func _tree(puffs: Array, trunk: Builder, cards: int, size: float, noise_seed: int) -> void:
	var out: Array = []
	for lod in 2:
		var rng := RandomNumberGenerator.new()
		rng.seed = noise_seed
		var m := ArrayMesh.new()
		if trunk:
			trunk.mesh(m)
			m.surface_set_material(0, solid)
		_foliage(puffs, cards if lod == 0 else maxi(5, cards / 5), size if lod == 0 else size * 1.9, rng, m)
		out.append(m)
	species.append(out)


func _species() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	var bark := Paint.k("6b5444")
	# 0, 1: broad old trees, their crowns in several round masses.
	for kind in 2:
		var b := Builder.new()
		var lean := Vector3(0.3, 0, 0.2) * (1 if kind == 0 else -1)
		b.tube(Vector3(0, -0.4, 0), Vector3(0, 1.0, 0) + lean * 0.2, 0.52, 0.34, bark, 8, false)
		b.tube(Vector3(0, 1.0, 0) + lean * 0.2, Vector3(0, 3.6, 0) + lean, 0.34, 0.26, bark, 7, false)
		var puffs := [[Vector3(0, 6.6, 0) + lean, Vector3(2.5, 2.1, 2.5)]]
		for i in 6:
			var a := TAU * i / 6.0 + rng.randf() * 0.6
			var r := rng.randf_range(1.9, 2.6)
			var p := Vector3(cos(a) * r, rng.randf_range(4.3, 6.0), sin(a) * r) + lean
			puffs.append([p, Vector3(1.0, 0.78, 1.0) * rng.randf_range(1.5, 2.1)])
			if i % 2 == 0:
				b.tube(Vector3(0, 3.2, 0) + lean * 0.9, p - Vector3(0, 0.5, 0), 0.18, 0.07, bark, 5, false)
		if kind == 1:
			puffs.append([Vector3(0.4, 8.2, 0.3), Vector3(1.7, 1.4, 1.7)])
		_tree(puffs, b, 46, 1.25, 11 + kind)
	# 2: a blossoming cherry, low and wide, its limbs showing.
	var c := Builder.new()
	var dark := Paint.k("5a4442")
	c.tube(Vector3(0, -0.3, 0), Vector3(0.1, 1.5, 0), 0.30, 0.20, dark, 7, false)
	var pf := []
	for i in 7:
		var a := TAU * i / 7.0 + rng.randf() * 0.5
		var r := rng.randf_range(1.3, 2.5)
		var p := Vector3(cos(a) * r, rng.randf_range(3.0, 4.3), sin(a) * r)
		c.tube(Vector3(0.1, 1.4, 0), p * Vector3(0.6, 0.8, 0.6), 0.13, 0.07, dark, 5, false)
		c.tube(p * Vector3(0.6, 0.8, 0.6), p, 0.07, 0.03, dark, 4, false)
		pf.append([p, Vector3(1.35, 0.85, 1.35) * rng.randf_range(0.8, 1.1)])
	pf.append([Vector3(0, 4.7, 0), Vector3(1.6, 1.0, 1.6)])
	_tree(pf, c, 34, 0.95, 17)
	# 3: a cedar, tiers of dark boughs.
	var e := Builder.new()
	e.tube(Vector3(0, -0.4, 0), Vector3(0, 9.5, 0), 0.34, 0.07, Paint.k("5d4437"), 7, false)
	var tiers := []
	for i in 7:
		var t := i / 6.0
		var r := lerpf(2.3, 0.45, t)
		tiers.append([Vector3(rng.randf_range(-0.2, 0.2), lerpf(2.6, 11.4, t), rng.randf_range(-0.2, 0.2)), Vector3(r, lerpf(1.0, 0.9, t), r)])
	_tree(tiers, e, 34, 1.15, 23)
	# 4: a poplar, a tall flame of leaves.
	var g := Builder.new()
	g.tube(Vector3(0, -0.4, 0), Vector3(0, 5.0, 0), 0.24, 0.12, bark, 6, false)
	var fl := []
	for i in 7:
		var t := i / 6.0
		var r := 1.15 * sin(PI * lerpf(0.22, 0.93, t))
		fl.append([Vector3(rng.randf_range(-0.15, 0.15), lerpf(2.2, 11.6, t), rng.randf_range(-0.15, 0.15)), Vector3(r, 1.25, r)])
	_tree(fl, g, 28, 0.95, 29)
	# 5: a bush.
	_tree([[Vector3(0, 0.6, 0), Vector3(1.0, 0.75, 1.0)], [Vector3(0.8, 0.45, 0.3), Vector3(0.7, 0.55, 0.7)], [Vector3(-0.7, 0.45, -0.3), Vector3(0.75, 0.6, 0.7)]], null, 26, 0.72, 31)


func _leaf_tint(kind: int, rng: RandomNumberGenerator) -> Color:
	var a := Color("6f8f45")
	var b := Color("8fa84e")
	match kind:
		2:
			a = Color("eeb6c4")
			b = Color("f8d8da")
		3:
			a = Color("3f6a4c")
			b = Color("54794a")
		4:
			a = Color("7f9a4c")
			b = Color("a0aa55")
		5:
			a = Color("66883f")
			b = Color("8a9f4d")
		1:
			a = Color("587f47")
			b = Color("7b9b47")
	return a.lerp(b, rng.randf()).srgb_to_linear()


func plant(kind: int, x: float, z: float, scale_by: float, rng: RandomNumberGenerator) -> void:
	if absf(Course.lane_distance(x, z)) < 3.4 or (kind != 5 and Vector2(x, z).distance_to(Course.GREAT_TREE) < 34.0):
		return
	var key := Vector3i(int(floor(x / CELL)), int(floor(z / CELL)), kind)
	if not plants.has(key):
		plants[key] = []
	var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * scale_by)
	plants[key].append([Transform3D(b, Course.ground(x, z)), _leaf_tint(kind, rng)])


func _multimesh(mesh: Mesh, list: Array, margin: float) -> MultiMesh:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true # left out, the vertex colours read as black
	mm.use_custom_data = true
	mm.mesh = mesh
	mm.instance_count = list.size()
	var box := AABB(list[0][0].origin, Vector3.ZERO)
	for i in list.size():
		mm.set_instance_transform(i, list[i][0])
		mm.set_instance_color(i, Color.WHITE)
		mm.set_instance_custom_data(i, list[i][1])
		box = box.expand(list[i][0].origin)
	mm.custom_aabb = box.grow(margin)
	return mm


func _plant_all() -> void:
	for key: Vector3i in plants:
		var kind := key.z
		for lod in 2:
			if casting and lod == 1:
				continue
			var mi := MultiMeshInstance3D.new()
			mi.multimesh = _multimesh(species[kind][lod], plants[key], 14.0 if kind != 5 else 2.0)
			if not casting:
				var swap := 120.0 if kind != 5 else 70.0
				if lod == 0:
					mi.visibility_range_end = swap
				else:
					mi.visibility_range_begin = swap
					if kind == 5:
						mi.visibility_range_end = 320.0
			add_child(mi)
	if casting:
		return
	for key in flowers:
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = _multimesh(flowers[key][0], flowers[key][1], 1.5)
		mi.material_override = flower_mat
		mi.visibility_range_end = 105.0
		add_child(mi)


func _woods() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 71
	var step := 5.6
	var n := int(Course.WORLD / step)
	for j in n:
		for i in n:
			var x := (i + rng.randf()) * step - 600.0
			var z := (j + rng.randf()) * step - 600.0
			var roll := rng.randf()
			var pick := rng.randf()
			var sc := rng.randf_range(0.8, 1.35)
			var w := Course.woods(x, z)
			var d := absf(Course.lane_distance(x, z))
			var s := Course.share(x, z)
			var zone := Course.zone(x, z)
			var deep := zone.a
			if d < lerpf(7.0, 4.6, smoothstep(0.2, 0.6, deep)) or Course.height(x, z) < Course.WATER + 0.8:
				continue
			if roll < w * (0.62 if d < 220.0 else 0.4):
				var kind := 0 if pick < 0.36 else (1 if pick < 0.72 else 3)
				plant(kind, x, z, sc * (lerpf(1.0, 1.25, deep) if kind != 3 else 1.0) * lerpf(0.72, 1.0, smoothstep(0.1, 0.55, w)), rng)
			elif roll > 0.9965 + 0.0035 * maxf(zone.g, zone.b) and d > 14.0 and not Course.within(s, Course.SHORE):
				plant(4 if pick < 0.4 else 0, x, z, sc * 1.1, rng) # lone trees in the fields
			elif roll > 0.984 - 0.075 * smoothstep(0.06, 0.2, w) * (1.0 - smoothstep(0.4, 0.7, w)) + 0.016 * maxf(zone.r, zone.g) and d > 5.0 and d < 160.0:
				plant(5, x, z, sc, rng) # and a belt of bushes where the wood begins


func _blossom() -> void:
	# An avenue of cherries over the lane, then strays in the grass.
	var rng := RandomNumberGenerator.new()
	rng.seed = 90
	# It begins with a tree here and there, small ones, and thins out again before the village.
	var d := Course.BLOSSOM.x * Course.length - 110.0
	while d < Course.BLOSSOM.y * Course.length + 24.0:
		var full := Course.band(d / Course.length, Course.BLOSSOM + Vector2(0.004, -0.002), 0.024)
		for sg: float in [-1.0, 1.0]:
			if rng.randf() > full * 1.15:
				continue
			var p := Course.at(d + rng.randf_range(-1.5, 1.5), sg * (rng.randf_range(4.6, 5.8) + (1.0 - full) * rng.randf() * 12.0))
			plant(2, p.x, p.z, rng.randf_range(1.05, 1.4) * lerpf(0.66, 1.0, full), rng)
			if rng.randf() < 0.55:
				p = Course.at(d + rng.randf_range(-3, 3), sg * rng.randf_range(12, 34))
				plant(2, p.x, p.z, rng.randf_range(0.8, 1.25), rng)
		d += 10.5
	# Poplars along the lake, one line.
	d = Course.SHORE.x * Course.length - 40.0
	while d < Course.SHORE.y * Course.length + 60.0:
		if rng.randf() < 0.78 * Course.band(d / Course.length, Course.SHORE, 0.020):
			var p := Course.at(d, -rng.randf_range(6.5, 7.5))
			plant(4, p.x, p.z, rng.randf_range(0.9, 1.2) * lerpf(0.7, 1.0, Course.band(d / Course.length, Course.SHORE, 0.020)), rng)
		d += 9.0


# --- Flowers --------------------------------------------------------------------------------

func _flower_mesh(kind: int) -> ArrayMesh:
	# kind 0 open flowers (poppy, daisy), 1 lavender, 2 ears of wheat, 3 tall bells.
	var rng := RandomNumberGenerator.new()
	rng.seed = 40 + kind
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var put := func(p: Vector3, r: float, g: float) -> void:
		st.set_color(Color(r, g, 0))
		st.set_uv(Vector2(0, clampf(p.y / 0.6, 0, 1)))
		st.add_vertex(p)
	var stems: int = [4, 8, 7, 3][kind]
	for i in stems:
		var a := rng.randf() * TAU
		var r := rng.randf_range(0.02, [0.34, 0.12, 0.3, 0.25][kind])
		var foot := Vector3(cos(a) * r, 0, sin(a) * r)
		var h: float = rng.randf_range(0.8, 1.15) * [0.46, 0.5, 0.78, 0.7][kind]
		var head := foot + Vector3(cos(a) * h * 0.28, h, sin(a) * h * 0.28)
		var side := Vector3(-sin(a + 0.8), 0, cos(a + 0.8))
		for p: Array in [[foot - side * 0.008, 0.0], [foot + side * 0.008, 0.0], [head, 0.0]]:
			put.call(p[0], p[1], 0.5)
		var g := rng.randf()
		if kind == 0:
			var up := (Vector3.UP + Vector3(cos(a), 0, sin(a)) * 0.7).normalized()
			var u := up.cross(Vector3.RIGHT).normalized()
			var w := up.cross(u)
			for q in 5: # five round petals, each a kite
				var rim := func(turn: float, far: float) -> Vector3:
					return head + (u * cos(turn) + w * sin(turn)) * far + up * far * 0.42
				var t0 := TAU * q / 5.0
				var tone := g * 0.5 + 0.1 * (q % 3)
				for p: Array in [[head, 0.0], [rim.call(t0 - 0.62, 0.036), tone], [rim.call(t0 - 0.24, 0.056), tone + 0.3], [head, 0.0], [rim.call(t0 - 0.24, 0.056), tone + 0.3], [rim.call(t0 + 0.24, 0.056), tone + 0.3], [head, 0.0], [rim.call(t0 + 0.24, 0.056), tone + 0.3], [rim.call(t0 + 0.62, 0.036), tone]]:
					put.call(p[0], 1.0, p[1])
		elif kind == 3: # a spire of small bells, narrowing to its tip
			for q in 9:
				var t := q / 9.0
				var at := foot.lerp(head, 0.36 + t * 0.64)
				var turn := q * 2.4
				var o := Vector3(cos(turn), 0.25, sin(turn)) * 0.034 * (1.0 - t * 0.75)
				var up := Vector3.UP * 0.038 * (1.0 - t * 0.5)
				var sd := Vector3(-sin(turn), 0, cos(turn)) * 0.022 * (1.0 - t * 0.6)
				for p: Vector3 in [at - up, at + o - sd, at + o + sd, at + up, at + o - sd, at + o + sd, at + up * 1.2 - o * 0.6, at - up, at + o * 1.3]:
					put.call(p, 1.0, 0.15 + t * 0.6 + 0.2 * (q % 2))
		else:
			var thick: float = [0.0, 0.026, 0.024, 0.04][kind]
			var from := foot.lerp(head, [0.0, 0.42, 0.72, 0.4][kind])
			for turn in 2:
				var sd := side if turn == 0 else side.cross(Vector3.UP)
				var m := from.lerp(head, 0.45)
				for p: Vector3 in [from, m - sd * thick, m + sd * thick, m - sd * thick, head, m + sd * thick]:
					put.call(p, 1.0, g * 0.6 + (p.y / h) * 0.5)
	return st.commit()


func _flowers() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 55
	var kinds: Array[ArrayMesh] = []
	for i in 4:
		kinds.append(_flower_mesh(i))
	var put := func(kind: int, x: float, z: float, tint: String, sc: float) -> void:
		var key := Vector3i(int(floor(x / 40.0)), int(floor(z / 40.0)), kind)
		if not flowers.has(key):
			flowers[key] = [kinds[kind], []]
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * sc)
		flowers[key][1].append([Transform3D(b, Course.ground(x, z)), Paint.k(tint)])
	var spread := func(part: Vector2, count: int, reach: float, kind: int, tints: Array, clump: float) -> void:
		for i in count:
			var share := rng.randf_range(part.x - 0.022, part.y + 0.022) # each reaches into the next
			if rng.randf() > Course.band(share, part, 0.022):
				continue
			var d := share * Course.length
			var lat := (2.5 + pow(rng.randf(), 1.7) * reach) * (-1.0 if rng.randf() < 0.5 else 1.0)
			var p := Course.at(d, lat)
			if not Course.clear(p, lat) or Course.n2.get_noise_2d(p.x * 3.0, p.z * 3.0) < clump or Course.height(p.x, p.z) < Course.WATER + 0.7:
				continue
			put.call(kind, p.x, p.z, tints[rng.randi() % tints.size()], rng.randf_range(0.8, 1.3))
	spread.call(Course.MEADOW, 13000, 40.0, 0, ["d8432f", "e2553a", "cf3a34", "e2553a", "f6efe0"], -0.05)
	spread.call(Course.MEADOW, 1500, 30.0, 3, ["7f8fd6", "93a0e0"], 0.0)
	spread.call(Course.BLOSSOM, 4200, 26.0, 0, ["f7f2e6", "f7f2e6", "f3d667"], -0.05)
	spread.call(Course.SHORE, 3600, 20.0, 0, ["f3d667", "f7f2e6", "efc24a"], 0.0)
	spread.call(Course.SHORE, 1600, 16.0, 3, ["8a86d0", "c58ac4"], 0.0)
	spread.call(Course.FOREST, 2600, 16.0, 3, ["7487d8", "8f9be6"], 0.02)
	spread.call(Course.WHEAT, 3000, 14.0, 0, ["d8432f", "5f7fd0", "e2553a"], -0.05)
	spread.call(Vector2(0.228, 0.325), 1100, 12.0, 0, ["f7f2e6", "e88aa2", "f3d667"], -0.1)
	# Lavender in rows, and the first ears of the wheat.
	for sg: float in [-1.0, 1.0]:
		var lat := 5.5
		while lat < 42.0:
			var d := (Course.LAVENDER.x - 0.014) * Course.length
			while d < (Course.LAVENDER.y + 0.014) * Course.length:
				var p := Course.at(d + rng.randf_range(-0.1, 0.1), sg * lat)
				var much := Course.zone(p.x, p.z).g
				if rng.randf() < smoothstep(0.22, 0.62, much) and Course.clear(p, lat):
					put.call(1, p.x, p.z, ["7a5fb8", "8a6cc6", "9a80d2"][rng.randi() % 3], rng.randf_range(1.15, 1.5) * lerpf(0.6, 1.0, much))
				d += 0.62
			lat += 2.2
	for i in 18000:
		var d := rng.randf_range(Course.WHEAT.x - 0.014, Course.WHEAT.y + 0.014) * Course.length
		var lat := (5.4 + pow(rng.randf(), 1.4) * 30.0) * (-1.0 if rng.randf() < 0.5 else 1.0)
		var p := Course.at(d, lat)
		var much := Course.zone(p.x, p.z).r
		if rng.randf() < smoothstep(0.22, 0.62, much) and Course.clear(p, lat):
			put.call(2, p.x, p.z, ["d9ad55", "e6c06a", "cf9c48"][rng.randi() % 3], rng.randf_range(0.9, 1.25) * lerpf(0.7, 1.0, much))


# --- Built things ---------------------------------------------------------------------------

func _prop(d: float) -> Builder:
	var key := int(d / 70.0)
	if not props.has(key):
		props[key] = Builder.new()
	props[key].xf = Transform3D.IDENTITY
	return props[key]


## A frame standing on the land at the lane's `d`, `lat`, its -Z looking at the lane.
func _stand(d: float, lat: float, turn := 0.0) -> Transform3D:
	var p := Course.at(d, lat)
	p.y = Course.height(p.x, p.z)
	var face := -Course.right(d) * signf(lat)
	return Transform3D(Basis.looking_at(face, Vector3.UP) * Basis(Vector3.UP, turn), p)


func _window(b: Builder, at: Vector3, w: float, h: float, shutter: Color, rng: RandomNumberGenerator) -> void:
	b.box(at, Vector3(w + 0.16, h + 0.16, 0.08), Paint.k("efe6d2"))
	b.box(at + Vector3(0, 0, -0.03), Vector3(w, h, 0.06), Paint.k("40586b"))
	b.box(at + Vector3(0, 0, -0.06), Vector3(0.05, h, 0.04), Paint.k("efe6d2"))
	b.box(at + Vector3(0, h * 0.12, -0.06), Vector3(w, 0.05, 0.04), Paint.k("efe6d2"))
	for sg: float in [-1.0, 1.0]:
		b.box(at + Vector3(sg * (w * 0.75 + 0.1), 0, -0.05), Vector3(w * 0.48, h + 0.12, 0.05), shutter)
	if rng.randf() < 0.65:
		b.box(at + Vector3(0, -h * 0.5 - 0.17, -0.17), Vector3(w + 0.2, 0.16, 0.22), Paint.k("8a5a3c"))
		for i in 6:
			var c: String = ["e0503f", "f0a0b0", "f5ead8", "5f8a45"][rng.randi() % 4]
			b.ball(at + Vector3((i / 5.0 - 0.5) * w, -h * 0.5 - 0.02 + rng.randf() * 0.07, -0.18), Vector3.ONE * 0.11, Paint.k(c), 4, 6)


func _house(b: Builder, xf: Transform3D, rng: RandomNumberGenerator) -> void:
	b.xf = xf
	var w := rng.randf_range(6.0, 8.6)
	var dp := rng.randf_range(5.2, 6.4)
	var h := 2.9 if rng.randf() < 0.35 else rng.randf_range(4.9, 5.5)
	var wall := Paint.k(["f1e4c8", "ecd6ac", "e8c9a8", "f3ecda", "dfc6a0"][rng.randi() % 5])
	var roof_c: Array = [["d08058", "c4744f", "dc9468"], ["be7257", "cb8263", "b2674e"], ["8296a6", "90a4b2", "768b9c"]][rng.randi() % 5 % 3]
	var shutter := Paint.k(["5f8f8a", "4f7390", "7f9a5c", "a8483c", "d6a04a"][rng.randi() % 5])
	var stone := Paint.k("a99a86")
	var beam := Paint.k("7a5a42")
	b.box(Vector3(0, 0.1, 0), Vector3(w + 0.16, 1.3, dp + 0.16), stone)
	b.box(Vector3(0, h * 0.5, 0), Vector3(w, h, dp), wall)
	# The gables, then the roof: two slopes laid in rows of tiles, each with its lip.
	var rise := dp * rng.randf_range(0.42, 0.55)
	for sg: float in [-1.0, 1.0]:
		var x := sg * w * 0.5
		b.tri(Vector3(x, h, -dp * 0.5), Vector3(x, h, dp * 0.5), Vector3(x, h + rise, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), Vector3(sg, 0, 0), wall)
		var rows := 9
		var eave := Vector3(0, h - 0.28, sg * (dp * 0.5 + 0.55))
		var top := Vector3(0, h + rise + 0.12, 0)
		var out := Vector3(0, dp * 0.5, sg * rise).normalized()
		for r in rows:
			var p0 := eave.lerp(top, r / float(rows))
			var p1 := eave.lerp(top, (r + 1.12) / float(rows)) if r < rows - 1 else top
			var hw := w * 0.5 + 0.42
			var cols := 5
			for q in cols:
				var x0 := lerpf(-hw, hw, q / float(cols))
				var x1 := lerpf(-hw, hw, (q + 1) / float(cols))
				var tone := Paint.k(roof_c[rng.randi() % 3])
				b.quad(Vector3(x0, 0, 0) + p0 + out * 0.10, Vector3(x1, 0, 0) + p0 + out * 0.10, Vector3(x1, 0, 0) + p1 + out * 0.03, Vector3(x0, 0, 0) + p1 + out * 0.03, tone, out)
			b.quad(Vector3(-hw, 0, 0) + p0 + out * 0.10, Vector3(hw, 0, 0) + p0 + out * 0.10, Vector3(hw, 0, 0) + p0 - out * 0.04, Vector3(-hw, 0, 0) + p0 - out * 0.04, Paint.k(roof_c[1]), Vector3(0, -0.3, sg))
	b.tube(Vector3(-w * 0.5 - 0.45, h + rise + 0.12, 0), Vector3(w * 0.5 + 0.45, h + rise + 0.12, 0), 0.13, 0.13, Paint.k(roof_c[1]), 6)
	b.box(Vector3(w * 0.27, h + rise * 0.9, dp * 0.12), Vector3(0.7, 1.6, 0.6), stone)
	b.box(Vector3(w * 0.27, h + rise * 0.9 + 0.85, dp * 0.12), Vector3(0.84, 0.14, 0.74), Paint.k("8f7f6e"))
	# Timbers on some upper floors.
	if h > 4.0 and rng.randf() < 0.55:
		b.box(Vector3(0, 2.65, -dp * 0.5 - 0.03), Vector3(w + 0.1, 0.2, 0.1), beam)
		for i in 5:
			b.box(Vector3((i / 4.0 - 0.5) * (w - 0.2), 3.8, -dp * 0.5 - 0.03), Vector3(0.16, 2.3, 0.08), beam)
	var fz := -dp * 0.5 - 0.02
	var door_x: float = [-0.28, 0.0, 0.28][rng.randi() % 3] * w
	b.box(Vector3(door_x, 1.15, fz), Vector3(1.24, 2.4, 0.12), stone)
	b.box(Vector3(door_x, 1.1, fz - 0.05), Vector3(0.98, 2.15, 0.08), shutter)
	b.ball(Vector3(door_x + 0.36, 1.05, fz - 0.11), Vector3.ONE * 0.05, Paint.k("d9b050"), 4, 6)
	b.box(Vector3(door_x, 0.1, fz - 0.4), Vector3(1.5, 0.24, 0.7), stone)
	for lv in (2 if h > 4.0 else 1):
		for i in 3:
			var x := (i - 1) * w * 0.31
			if lv == 0 and absf(x - door_x) < 1.35:
				continue
			_window(b, Vector3(x, 1.55 + lv * 2.35, fz), 0.78, 1.12, shutter, rng)
	for sg: float in [-1.0, 1.0]: # a window in each end wall
		var keep := b.xf
		b.xf = xf * Transform3D(Basis(Vector3.UP, sg * PI * 0.5), Vector3.ZERO)
		_window(b, Vector3(0, h - 1.4, -w * 0.5 - 0.02), 0.78, 1.1, shutter, rng)
		b.xf = keep


func _village() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 204
	for sg: float in [-1.0, 1.0]:
		var d := (Course.VILLAGE.x + 0.004) * Course.length
		while d < (Course.VILLAGE.y - 0.006) * Course.length:
			var back := rng.randf_range(8.2, 9.8)
			if sg > 0.0 and absf(d - 0.275 * Course.length) < 13.0:
				d += 4.0 # the church has its square
				continue
			_house(_prop(d), _stand(d, sg * back, rng.randf_range(-0.1, 0.1)), rng)
			if rng.randf() < 0.7:
				_house(_prop(d), _stand(d + rng.randf_range(-3, 3), sg * rng.randf_range(21, 27), rng.randf_range(-0.6, 0.6)), rng)
			for i in 2:
				var p := Course.at(d + 5.6 + rng.randf(), sg * rng.randf_range(5.0, 9.0))
				plant(5, p.x, p.z, rng.randf_range(0.5, 0.9), rng)
			if rng.randf() < 0.4:
				var p := Course.at(d + 6.0, sg * rng.randf_range(13, 16))
				plant(rng.randi() % 3, p.x, p.z, rng.randf_range(0.7, 1.0), rng)
			d += rng.randf_range(11.0, 13.5)
	# Farms stand apart before the first houses and after the last.
	for farm: Array in [[-22.0, -25.0], [-58.0, 19.0], [20.0, -16.0], [52.0, -22.0]]:
		var fd: float = (Course.VILLAGE.x if farm[0] < 0.0 else Course.VILLAGE.y) * Course.length + farm[0]
		_house(_prop(fd), _stand(fd, farm[1], rng.randf_range(-0.7, 0.7)), rng)
		for i in 3:
			var p := Course.at(fd + rng.randf_range(-7, 7), farm[1] + signf(farm[1]) * rng.randf_range(-6, 7))
			plant(5 if i else 0, p.x, p.z, rng.randf_range(0.7, 1.0), rng)
	# The church: a square tower with its clock, a steep blue roof.
	var cd := 0.275 * Course.length
	var b := _prop(cd)
	b.xf = _stand(cd, 12.0)
	var stone := Paint.k("e6dac0")
	var slate := Paint.k("55708a")
	b.box(Vector3(0, 6.5, 0), Vector3(4.4, 13.0, 4.4), stone)
	for y: float in [4.2, 8.6, 13.0]:
		b.box(Vector3(0, y, 0), Vector3(4.8, 0.3, 4.8), Paint.k("b9a98c"))
	b.lathe(Vector3(0, 13.1, 0), PackedVector2Array([Vector2(3.6, 0), Vector2(2.2, 1.6), Vector2(0.9, 5.2), Vector2(0.0, 8.4)]), slate, 4)
	b.ball(Vector3(0, 21.6, 0), Vector3.ONE * 0.22, Paint.k("e0b750"), 5, 8)
	b.box(Vector3(0, 11.0, -2.24), Vector3(2.0, 2.0, 0.1), Paint.k("f6efdc"))
	b.box(Vector3(0, 11.35, -2.32), Vector3(0.1, 0.8, 0.06), Paint.k("3a3540"))
	b.box(Vector3(0.25, 11.0, -2.32), Vector3(0.6, 0.1, 0.06), Paint.k("3a3540"))
	b.box(Vector3(0, 6.4, -2.24), Vector3(0.7, 2.0, 0.1), Paint.k("4a6072"))
	b.box(Vector3(0, 1.4, -2.26), Vector3(1.6, 2.8, 0.12), Paint.k("7c5338"))
	b.box(Vector3(0, 3.0, 7.0), Vector3(6.6, 6.0, 10.0), stone)
	for sg: float in [-1.0, 1.0]:
		b.quad(Vector3(sg * 3.8, 5.6, 1.6), Vector3(sg * 3.8, 5.6, 12.4), Vector3(0, 9.4, 12.4), Vector3(0, 9.4, 1.6), slate, Vector3(sg, 1, 0))
	b.tri(Vector3(-3.3, 6, 12), Vector3(3.3, 6, 12), Vector3(0, 9.3, 12), Vector3.BACK, Vector3.BACK, Vector3.BACK, stone)


func _roadside() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 12
	# Wooden poles with their slack wires, all the way but the woods and the village.
	var last := Vector3.ZERO
	var last_r := Vector3.ZERO
	var d := 12.0
	var pole := Paint.k("7d6452")
	while d < Course.length - 20.0:
		var s := d / Course.length
		var ok := s < 0.12 or Course.within(s, Vector2(0.325, 0.47)) or s > 0.83
		if ok:
			var b := _prop(d)
			var p := Course.at(d, -7.4)
			p.y = Course.height(p.x, p.z)
			var r := Course.right(d)
			b.tube(p, p + Vector3(0.06, 7.2, 0), 0.13, 0.09, pole, 7)
			b.tube(p + Vector3.UP * 6.6 - r * 0.8, p + Vector3.UP * 6.6 + r * 0.8, 0.05, 0.05, pole, 4)
			b.tube(p + Vector3.UP * 6.1 - r * 0.55, p + Vector3.UP * 6.1 + r * 0.55, 0.045, 0.045, pole, 4)
			for x: float in [-0.7, 0.7]:
				b.ball(p + Vector3.UP * 6.74 + r * x, Vector3(0.06, 0.1, 0.06), Paint.k("e8e4d8"), 4, 6)
			if last != Vector3.ZERO and not casting:
				for x: float in [-0.7, 0.7]:
					var a := last + Vector3.UP * 6.8 + last_r * x
					var e := p + Vector3.UP * 6.8 + r * x
					var prev := a
					for i in range(1, 9):
						var t := i / 8.0
						var q := a.lerp(e, t) - Vector3.UP * sin(PI * t) * 0.75
						b.tube(prev, q, 0.014, 0.014, Paint.k("3f3a40"), 3, false)
						prev = q
			last = p
			last_r = r
		else:
			last = Vector3.ZERO
		d += 36.0
	# A rail fence by the meadow and the cherries, dry stone walls by the wheat and village ends.
	var wood_c := Paint.k("a48a6c")
	for part: Array in [[Vector2(0.02, 0.125), 1.0], [Vector2(0.14, 0.222), -1.0], [Vector2(0.335, 0.47), 1.0]]:
		d = part[0].x * Course.length
		var lat: float = part[1] * 3.5
		var prev := Vector3.ZERO
		while d < part[0].y * Course.length:
			var b := _prop(d)
			var p := Course.at(d, lat)
			p.y = Course.height(p.x, p.z)
			b.tube(p - Vector3.UP * 0.1, p + Vector3(rng.randf_range(-0.04, 0.04), 1.02, 0), 0.055, 0.05, wood_c, 6)
			if prev != Vector3.ZERO:
				for h: float in [0.5, 0.86]:
					b.tube(prev + Vector3.UP * (h + rng.randf_range(-0.04, 0.04)), p + Vector3.UP * h, 0.035, 0.035, wood_c, 5)
			prev = p
			d += 2.4
	for part: Array in [[Vector2(0.62, 0.70), -1.0], [Vector2(0.71, 0.79), 1.0], [Vector2(0.228, 0.234), 1.0], [Vector2(0.314, 0.324), -1.0]]:
		d = part[0].x * Course.length
		while d < part[0].y * Course.length:
			var b := _prop(d)
			b.xf = _stand(d, part[1] * 3.7)
			for lay in 2:
				b.box(Vector3(rng.randf_range(-0.05, 0.05), 0.12 + lay * 0.3, 0), Vector3(rng.randf_range(0.55, 0.75), 0.31, rng.randf_range(0.34, 0.46)), Paint.k(["a89c8a", "958a7c", "b8ab95", "8a8578"][rng.randi() % 4]))
			d += 0.62
	# A jetty and its boat on the lake.
	var jd := 0.40 * Course.length
	var jb := _prop(jd)
	var plank := Paint.k("a5876a")
	var at := Course.at(jd, 14.0)
	var out := Course.right(jd)
	var far := 14.0
	while Course.height(at.x, at.z) > 1.4 and far < 120.0:
		far += 2.0
		at = Course.at(jd, far)
	jb.xf = Transform3D(Basis.looking_at(out, Vector3.UP), Vector3(at.x, 2.55, at.z) - out * 5.0)
	for i in 26:
		jb.box(Vector3(0, 0, -i * 0.5), Vector3(1.9, 0.09, 0.44), plank if i % 3 else Paint.k("93775c"))
	for i in 5:
		for sg: float in [-1.0, 1.0]:
			jb.tube(Vector3(sg * 0.95, -3.0, -i * 3.0), Vector3(sg * 0.95, 0.7, -i * 3.0), 0.09, 0.09, pole, 6)
	jb.xf = jb.xf * Transform3D(Basis(Vector3.UP, 0.25), Vector3(2.7, -0.42, -9.5))
	jb.ball(Vector3.ZERO, Vector3(0.8, 0.42, 2.1), Paint.k("b8503f"), 8, 14)
	jb.ball(Vector3(0, 0.16, 0), Vector3(0.66, 0.33, 1.85), Paint.k("e2cfa8"), 6, 14)
	jb.box(Vector3(0, 0.42, 0.3), Vector3(1.3, 0.08, 0.35), plank)


func _windmills() -> void:
	for place: Array in [[Vector2(-22, -324), 0.5, 1.0], [Vector2(82, -328), -0.7, 1.15], [Vector2(178, -368), 0.2, 0.9]]:
		var xf := Transform3D(Basis(Vector3.UP, place[1] + PI), Course.ground(place[0].x, place[0].y))
		xf.basis = xf.basis.scaled(Vector3.ONE * place[2])
		var b := Builder.new()
		b.xf = xf
		b.lathe(Vector3(0, -1, 0), PackedVector2Array([Vector2(3.3, 0), Vector2(3.1, 1.6), Vector2(2.4, 9.0), Vector2(2.6, 9.3), Vector2(2.5, 9.6)]), Paint.k("efe4cc"), 16, Vector3.ONE, [Paint.k("a99a86"), Paint.k("efe4cc"), Paint.k("8a6a4e"), Paint.k("8a6a4e")])
		b.lathe(Vector3(0, 8.6, 0), PackedVector2Array([Vector2(2.8, 0), Vector2(2.2, 1.4), Vector2(1.0, 2.6), Vector2(0, 3.0)]), Paint.k("a9503a"), 16)
		b.box(Vector3(0, 0.4, -3.1), Vector3(1.2, 2.4, 0.3), Paint.k("4f7390"))
		for y: float in [3.8, 6.4]:
			b.box(Vector3(0, y, -2.72 + (y - 3.8) * 0.09), Vector3(0.7, 0.95, 0.2), Paint.k("40586b"))
		b.tube(Vector3(0, 9.9, -1.5), Vector3(0, 9.9, -3.7), 0.2, 0.16, Paint.k("6b5444"), 6)
		_solid(b)
		var sails := Node3D.new()
		sails.transform = xf * Transform3D(Basis(), Vector3(0, 9.9, -3.5))
		add_child(sails)
		var s := Builder.new()
		for i in 4:
			s.xf = Transform3D(Basis(Vector3.BACK, i * PI * 0.5 + 0.35), Vector3.ZERO)
			s.box(Vector3(0, 3.6, 0), Vector3(0.16, 7.2, 0.14), Paint.k("6b5444"))
			for q in 7:
				s.box(Vector3(0.62, 1.6 + q * 0.85, 0.02), Vector3(1.2, 0.07, 0.06), Paint.k("8a6a4e"))
			s.box(Vector3(0.66, 4.2, 0.05), Vector3(1.05, 5.4, 0.03), Paint.k("f4ead4"))
		_solid(s, sails)
		spinning.append(sails)


func _wood_mass(center: Vector3, reach: float, count: int, rng: RandomNumberGenerator) -> Array:
	var out := []
	for i in count:
		var a := i * 2.4 + rng.randf() * 0.4
		var r := reach * sqrt((i + 0.4) / count)
		var y := (1.0 - pow(r / reach, 2.0)) * reach * 0.52 + rng.randf_range(-0.08, 0.08) * reach
		out.append([center + Vector3(cos(a) * r, y, sin(a) * r), Vector3(1.0, 0.72, 1.0) * reach * rng.randf_range(0.27, 0.36)])
	return out


func _lone(puffs: Array, cards: int, size: float, noise_seed: int, xf: Transform3D, tint: Color) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = noise_seed
	var m := ArrayMesh.new()
	_foliage(puffs, cards, size, rng, m)
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = _multimesh(m, [[xf, tint]], 40.0 * xf.basis.get_scale().x)
	add_child(mi)


func _great_tree() -> void:
	# The valley's heart, seen from everywhere: a tree as tall as a hill, a cabin in its fork.
	var rng := RandomNumberGenerator.new()
	rng.seed = 8
	var xf := Transform3D(Basis(Vector3.UP, 0.6), Course.ground(Course.GREAT_TREE.x, Course.GREAT_TREE.y))
	var b := Builder.new()
	b.xf = xf
	var bark := Paint.k("6a5343")
	b.lathe(Vector3(0, -2, 0), PackedVector2Array([Vector2(7.2, 0), Vector2(4.6, 3.0), Vector2(3.4, 8.0), Vector2(2.9, 15.0), Vector2(2.3, 21.0)]), bark, 13)
	for i in 9: # roots
		var a := TAU * i / 9.0 + rng.randf() * 0.4
		var o := Vector3(cos(a), 0, sin(a))
		b.tube(o * 3.0 + Vector3.UP * 3.4, o * 8.0 + Vector3.UP * 0.4, 1.1, 0.7, bark, 7, false)
		b.tube(o * 8.0 + Vector3.UP * 0.4, o * 13.0 - Vector3.UP * 1.4, 0.7, 0.25, bark, 7, false)
	var puffs := _wood_mass(Vector3(0, 25, 0), 23.0, 22, rng)
	for i in 9:
		var p: Vector3 = puffs[i * 2 + 3][0]
		var knee := Vector3(p.x * 0.45, 17.0 + rng.randf() * 4.0, p.z * 0.45)
		b.tube(Vector3(p.x * 0.05, 13.0 + rng.randf() * 4.0, p.z * 0.05), knee, 1.3, 0.8, bark, 7, false)
		b.tube(knee, p, 0.8, 0.25, bark, 6, false)
	_solid(b)
	_lone(puffs, 64, 3.6, 3, xf, Color("6d9147").srgb_to_linear())
	var cab := Builder.new()
	_house(cab, xf * Transform3D(Basis(Vector3.UP, 0.5).scaled(Vector3.ONE * 0.62), Vector3(-3.6, 13.6, -3.2)), rng)
	cab.xf = xf * Transform3D(Basis(Vector3.UP, 0.5), Vector3(-3.6, 13.5, -3.2))
	cab.box(Vector3(0, 0, 0), Vector3(7.0, 0.3, 6.0), Paint.k("8a6a4e"))
	_solid(cab)


func _isles() -> void:
	# Three small isles adrift over the lake, each with its wood; one lets a stream fall.
	if casting:
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = 61
	for spec: Array in [[Vector3(-150, 92, 20), 21.0, true], [Vector3(-70, 122, -60), 13.0, false], [Vector3(-215, 128, 75), 11.0, false]]:
		var at: Vector3 = spec[0]
		var r: float = spec[1]
		var b := Builder.new()
		var sides := 22
		var prof := [[1.0, 0.0], [1.02, -0.12], [0.84, -0.36], [0.60, -0.68], [0.36, -1.02], [0.14, -1.36], [0.0, -1.55]]
		var pt := func(i: int, j: int) -> Vector3:
			var a := TAU * (j % sides) / sides
			var w := 1.0 + 0.22 * Course.n2.get_noise_3d(cos(a) * 90.0 + at.x, i * 40.0, sin(a) * 90.0)
			w += 0.10 * sin(a * 3.0 + at.x)
			return at + Vector3(cos(a) * r * prof[i][0] * w, r * prof[i][1] + (0.06 * r * sin(a * 5.0 + i) if i > 1 else 0.0), sin(a) * r * prof[i][0] * w)
		for j in sides:
			b.tri(at + Vector3(0, r * 0.13, 0), pt.call(0, j), pt.call(0, j + 1), Vector3.UP, Vector3.UP, Vector3.UP, Paint.k("86a552"))
			for i in prof.size() - 1:
				var c := Paint.k(["7f9d4e", "8d7862", "9c8a78", "85776c", "766b66", "6a6262"][i])
				var p0: Vector3 = pt.call(i, j)
				var p1: Vector3 = pt.call(i, j + 1)
				var p2: Vector3 = pt.call(i + 1, j + 1)
				var p3: Vector3 = pt.call(i + 1, j)
				var out := (p0 + p2) * 0.5 - (at - Vector3.UP * r * 0.4)
				b.quad(p0, p1, p2, p3, c, out)
		if spec[2]:
			var lip := at + Vector3(r * 0.96, -0.3, r * 0.2)
			for strand in 7: # threads of water, each thinning away into the air
				var fall := rng.randf_range(34.0, 74.0)
				var o := (strand - 3) * 0.55
				var prev := lip + Vector3(0, 0, o)
				for i in 10:
					var t := (i + 1) / 10.0
					var q := lip + Vector3(t * 1.6 + sin(i * 1.3 + strand) * 0.14, -fall * pow(t, 1.25), o * (1.0 + t * 1.3))
					var w0 := 0.50 * (1.0 - pow(i / 10.0, 2.0))
					var w1 := 0.50 * (1.0 - t * t)
					b.quad(prev - Vector3(0, 0, w0), prev + Vector3(0, 0, w0), q + Vector3(0, 0, w1), q - Vector3(0, 0, w1), Paint.k("eef8fa").lerp(Paint.k("b4d8e8"), t), Vector3(-0.58, 0.58, 0.58))
					prev = q
			_house(b, Transform3D(Basis(Vector3.UP, 2.4), at + Vector3(-r * 0.3, 1.6, r * 0.45)), rng)
		_solid(b)
		for t in (4 if spec[2] else 2):
			var a := t * 1.9 + 0.7
			var o := at + Vector3(cos(a) * r * 0.45, r * 0.06, sin(a) * r * 0.45)
			var th := r * 0.55
			var tb := Builder.new()
			tb.tube(o, o + Vector3.UP * th, r * 0.045, r * 0.025, Paint.k("6b5444"), 7, false)
			_solid(tb)
			_lone(_wood_mass(Vector3(0, th, 0), r * 0.42, 6, rng), 26, r * 0.16, 70 + t, Transform3D(Basis(), o), Color("7fa04c").srgb_to_linear())
