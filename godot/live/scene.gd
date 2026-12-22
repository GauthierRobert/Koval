class_name LiveScene
extends Node3D
## The country being ridden through: ground, road, woods, meadows, water, sky and the light on
## them, kept ready around the rider. Work is done a little each frame (`tend`), never in one go.

const TREE_CELL := 64.0
const TREE_REACH := 7 # cells each way
const CELLS := 150 # woods within reach: the ride may start
const ROAD_PART := 100.0
const SHADE_SPAN := 170.0
const SHADE_STEP := 14.0

# The hours: sun, shade, haze, haze towards the sun, (haze per m, most, mist, -), sky zenith, sky
# rim, cloud cover (colour, how much).
const HOURS := {
	"day": [Vector3(1.85, 1.62, 1.18), Vector3(0.36, 0.43, 0.54), Vector3(0.46, 0.62, 0.72), Vector3(0.95, 0.88, 0.70), Vector4(0.00055, 0.90, 0.10, 0), Vector3(0.96, 0.98, 1.0), Vector3(1.0, 0.98, 0.94), Vector3(0.62, 0.66, 0.70), 0.0],
	"morning": [Vector3(1.62, 1.28, 0.92), Vector3(0.36, 0.44, 0.60), Vector3(0.60, 0.66, 0.70), Vector3(1.25, 1.02, 0.74), Vector4(0.00065, 0.92, 0.30, 0), Vector3(0.88, 0.92, 1.0), Vector3(1.08, 0.96, 0.86), Vector3(0.70, 0.68, 0.66), 0.10],
	"golden": [Vector3(1.95, 1.22, 0.62), Vector3(0.34, 0.38, 0.56), Vector3(0.66, 0.56, 0.50), Vector3(1.65, 1.02, 0.50), Vector4(0.00070, 0.92, 0.28, 0), Vector3(0.90, 0.84, 0.92), Vector3(1.28, 0.94, 0.66), Vector3(0.80, 0.62, 0.50), 0.0],
	"overcast": [Vector3(0.78, 0.80, 0.80), Vector3(0.50, 0.56, 0.62), Vector3(0.56, 0.62, 0.66), Vector3(0.66, 0.69, 0.70), Vector4(0.00120, 0.95, 0.42, 0), Vector3(0.8, 0.84, 0.88), Vector3(0.9, 0.92, 0.94), Vector3(0.48, 0.53, 0.58), 0.90],
	"dusk": [Vector3(0.92, 0.52, 0.46), Vector3(0.20, 0.25, 0.44), Vector3(0.36, 0.32, 0.48), Vector3(1.05, 0.50, 0.36), Vector4(0.00080, 0.93, 0.40, 0), Vector3(0.36, 0.38, 0.62), Vector3(0.96, 0.58, 0.54), Vector3(0.36, 0.30, 0.42), 0.12],
}

var land := Land.new()
var road: Road
var mats: Array[ShaderMaterial] = []
var ground: MeshInstance3D
var far: MeshInstance3D
var sky: MeshInstance3D
var sky_mat: ShaderMaterial
var water: MeshInstance3D
var road_mat: ShaderMaterial
var stone_mat: ShaderMaterial
var lifted_mat: ShaderMaterial
var meadows: Array = [] # [material, span]
var motes: Array[ShaderMaterial] = []
var birds: MultiMeshInstance3D
var flock: MultiMeshInstance3D
var flock_age := 100.0
var flock_due := 30.0
var parts := {} # stretches of road: index -> Node3D
var cells := {} # Vector2i -> Node3D
var placed := {} # Vector2i -> scenery of the course standing in that cell
var shade: SubViewport
var shade_cam: Camera3D
var shade_at := Vector2(1e9, 0)
var shade_due := false
var first := -1
var hour := "day"
var rain := 0.0
var gust := 0.0 # a gust passing, 0..1
var detail := 1.0 # share of the meadows drawn
var here := 0.0
var wonders: Wonders


func _ready() -> void:
	Flora.leaves = mat("leaves", {"leaf_tex": Paint.leaf4})
	Flora.leaves.next_pass = mat("leaves_edge", {"leaf_tex": Paint.leaf4})
	Flora.frond = mat("frond")
	Flora.bough = mat("bough", {"bough_tex": Paint.bough})
	Flora.bough.next_pass = mat("bough_edge", {"bough_tex": Paint.bough})
	Flora.bark = mat("solid", {"moss": 0.9})
	Props.matter = mat("solid")
	Town.smoke_mat = mat("smoke")
	lifted_mat = mat("solid", {"drop": 0.0, "moss": 0.0})
	stone_mat = mat("solid", {"drop": 0.0, "moss": 0.22})
	road_mat = mat("road")
	_ground()
	_sky()
	_water()
	_meadows()
	_motes()
	_birds()
	_shade()
	wonders = Wonders.new()
	add_child(wonders)
	wonders.setup(self)


func mat(kind: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://%s/%s.gdshader" % ["shaders" if kind == "figure" else "live/shaders", kind])
	m.set_shader_parameter("grid_a", land.tex_a)
	m.set_shader_parameter("grid_b", land.tex_b)
	m.set_shader_parameter("grid_f", land.tex_f)
	m.set_shader_parameter("noise_tex", Paint.noise)
	m.set_shader_parameter("sky_tex", Paint.sky)
	if shade and kind != "cast":
		m.set_shader_parameter("shadow_tex", shade.get_texture())
	for p: String in params:
		m.set_shader_parameter(p, params[p])
	mats.append(m)
	if first >= 0:
		_dye(m)
	return m


func _dye(m: ShaderMaterial) -> void:
	var pal := PackedVector3Array()
	var par := PackedVector4Array()
	for i in 3:
		var c := road.region(first + i)
		pal.append_array(c.pal)
		par.append(c.grass)
		par.append(c.kind)
	m.set_shader_parameter("pal", pal)
	m.set_shader_parameter("par", par)
	m.set_shader_parameter("first", float(first))


# --- Built once -----------------------------------------------------------------------------

func _grid(half: int, size: float, hole: int, low: float) -> ArrayMesh:
	# A flat square of (2 half)² cells, open in the middle where a finer one lies.
	var v := PackedVector3Array()
	var idx := PackedInt32Array()
	var n := half * 2 + 1
	for j in n:
		for i in n:
			v.append(Vector3((i - half) * size, low, (j - half) * size))
	for j in n - 1:
		for i in n - 1:
			if absi(i * 2 - half * 2 + 1) < hole * 2 and absi(j * 2 - half * 2 + 1) < hole * 2:
				continue
			var a := j * n + i
			idx.append_array([a, a + 1, a + n, a + 1, a + n + 1, a + n])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	m.custom_aabb = AABB(Vector3(-3000, -4000, -3000), Vector3(6000, 9000, 6000))
	return m


func _add(mesh: Mesh, m: Material, parent: Node = self) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = m
	parent.add_child(mi)
	return mi


func _ground() -> void:
	var m := mat("ground")
	ground = MeshInstance3D.new()
	add_child(ground)
	_add(_grid(40, 4.0, 0, 0.0), m, ground)
	_add(_grid(60, 8.0, 19, -0.05), m, ground)
	# The far land: rings that widen towards the horizon.
	var v := PackedVector3Array()
	var idx := PackedInt32Array()
	var rings := 40
	var spokes := 192
	for j in rings:
		var r := 400.0 * pow(2950.0 / 400.0, float(j) / (rings - 1))
		for i in spokes:
			v.append(Vector3(cos(TAU * i / spokes) * r, 0, sin(TAU * i / spokes) * r))
			if j < rings - 1:
				var a := j * spokes + i
				var b := j * spokes + (i + 1) % spokes
				idx.append_array([a, b, a + spokes, b, b + spokes, a + spokes])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_INDEX] = idx
	var fm := ArrayMesh.new()
	fm.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	fm.custom_aabb = AABB(Vector3(-3000, -4000, -3000), Vector3(6000, 9000, 6000))
	far = _add(fm, mat("far"))


func _sky() -> void:
	var dome := SphereMesh.new()
	dome.radius = 5200.0
	dome.height = 10400.0
	dome.radial_segments = 48
	dome.rings = 24
	sky_mat = mat("sky")
	sky = _add(dome, sky_mat)
	sky.sorting_offset = -9000.0


func _water() -> void:
	var pm := PlaneMesh.new()
	pm.size = Vector2(5600, 5600)
	pm.subdivide_width = 24
	pm.subdivide_depth = 24
	water = _add(pm, mat("water"))
	water.visible = false


func _tuft(blades: int, wide: float, rng: RandomNumberGenerator, parts: int) -> ArrayMesh:
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	for i in blades:
		var a := TAU * i / blades + rng.randf() * 0.9
		var o := Vector3(cos(a), 0, sin(a))
		var side := Vector3(-o.z, 0, o.x).rotated(Vector3.UP, rng.randf_range(-0.7, 0.7))
		var root := o * rng.randf_range(0.02, 0.17)
		var h := rng.randf_range(0.45, 1.15)
		var lean := rng.randf_range(0.10, 0.55)
		var w0 := wide * rng.randf_range(0.7, 1.25)
		var b := v.size()
		for s in parts:
			var t := float(s) / parts
			var p := root + o * lean * t * t + Vector3.UP * h * (t - 0.16 * t * t)
			var w := w0 * (1.0 - t * t * 0.75) * (0.8 if s == 0 else 1.0)
			v.append(p - side * w)
			v.append(p + side * w)
			uv.append(Vector2(0, t))
			uv.append(Vector2(1, t))
			if s < parts - 1:
				idx.append_array([b + s * 2, b + s * 2 + 1, b + s * 2 + 2, b + s * 2 + 1, b + s * 2 + 3, b + s * 2 + 2])
		v.append(root + o * lean + Vector3.UP * h * 0.84)
		uv.append(Vector2(0.5, 1))
		idx.append_array([b + parts * 2 - 2, b + parts * 2 - 1, b + parts * 2])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m


## A wild plant: arching leaves low down, and a few stems with small heads (COLOR.r = 1).
func _plant(rng: RandomNumberGenerator) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var put := func(p: Vector3, head: float, out := Vector3.ZERO, far := 0.0) -> void:
		st.set_normal(out) # how the head opens
		st.set_color(Color(head, 0, 0))
		st.set_uv(Vector2(far, clampf(p.y, 0, 1)))
		st.add_vertex(p)
	for i in 7:
		var a := i * 2.4 + rng.randf() * 0.5
		var o := Vector3(cos(a), 0, sin(a))
		var side := Vector3(-o.z, 0, o.x)
		var prev := Vector3.ZERO
		var pw := 0.02
		for s in 3:
			var t := (s + 1) / 3.0
			var p := o * 0.62 * t + Vector3.UP * (1.05 * t - 0.62 * t * t)
			var w: float = [0.085, 0.075, 0.0][s]
			for q: Vector3 in [prev - side * pw, prev + side * pw, p + side * w, prev - side * pw, p + side * w, p - side * w]:
				put.call(q, 0.0)
			prev = p
			pw = w
	for i in 4:
		var a := rng.randf() * TAU
		var o := Vector3(cos(a), 0, sin(a))
		var side := Vector3(-o.z, 0, o.x) * 0.010
		var top := o * rng.randf_range(0.12, 0.34) + Vector3.UP * rng.randf_range(0.78, 1.10)
		for q: Vector3 in [o * 0.05 - side, o * 0.05 + side, top]:
			put.call(q, 0.0)
		for s in 5: # five petals: from the heart to the notch between two, out to the tip, back
			var b := s * TAU / 5.0
			for q: Array in [[0.0, 0.62, 0.62, 1.0], [0.62, 1.0, 1.26, 0.62]]:
				put.call(top, 1.0, Vector3.DOWN)
				for k in 2:
					put.call(top, 1.0, Vector3(cos(b + q[k * 2]), 0, sin(b + q[k * 2])), q[k * 2 + 1])
	return st.commit()


func _meadows() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2
	# [span, a side, mesh, inner radius, plant?]
	for r: Array in [[26.0, 104, _tuft(6, 0.017, rng, 3), 0.0, 0.0], [92.0, 128, _tuft(4, 0.044, rng, 2), 9.5, 0.0], [44.0, 74, _plant(rng), 0.0, 1.0]]:
		var n: int = r[1]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = r[2]
		mm.instance_count = n * n
		var step: float = r[0] / n
		var order := range(n * n) # shuffled, so that drawing fewer thins the meadow evenly
		for i in range(n * n - 1, 0, -1):
			var j := rng.randi() % (i + 1)
			var t: int = order[i]
			order[i] = order[j]
			order[j] = t
		for i in n * n:
			var c: int = order[i]
			mm.set_instance_transform(i, Transform3D(Basis(Vector3.UP, rng.randf() * TAU), Vector3((c % n + rng.randf()) * step, 0, (c / n + rng.randf()) * step)))
		mm.custom_aabb = AABB(Vector3(-1e5, -5000, -1e5), Vector3(2e5, 12000, 2e5))
		var m := mat("grass", {"span": r[0], "inner": r[3], "plant": r[4]})
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = m
		add_child(mi)
		meadows.append([m, r[0], mm])


func _motes() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 6
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for p: Vector3 in [Vector3(-0.03, 0, 0), Vector3(0, 0.018, 0.010), Vector3(0.03, 0, 0), Vector3(-0.03, 0, 0), Vector3(0.03, 0, 0), Vector3(0, -0.018, 0.010)]:
		st.add_vertex(p)
	var mesh := st.commit()
	for i in 2: # midges and seeds in the light; what the country lets fall
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = mesh
		mm.instance_count = 420
		for q in 420:
			mm.set_instance_transform(q, Transform3D(Basis(), Vector3(rng.randf() * 30.0, rng.randf() * 11.0, rng.randf() * 30.0)))
		mm.custom_aabb = AABB(Vector3(-1e5, -5000, -1e5), Vector3(2e5, 12000, 2e5))
		var m := mat("mote")
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = m
		add_child(mi)
		motes.append(m)


## Swallows low over the fields, and a few larger birds wheeling high.
func _birds() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for sg: float in [-1.0, 1.0]:
		for t: Array in [[Vector3(0, 0, -0.10), Vector3(sg * 0.17, 0, -0.06), Vector3(0, 0, 0.06)], [Vector3(sg * 0.17, 0, -0.06), Vector3(sg * 0.40, 0, 0.08), Vector3(sg * 0.10, 0, 0.03)]]:
			for p: Vector3 in t:
				st.add_vertex(p)
	for p: Vector3 in [Vector3(-0.03, 0, -0.16), Vector3(0.03, 0, -0.16), Vector3(0, 0, 0.24)]:
		st.add_vertex(p)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = st.commit()
	mm.instance_count = 22
	for i in 22:
		mm.set_instance_transform(i, Transform3D(Basis(), Vector3(i * 1.37, 0, i * 0.73)))
	mm.custom_aabb = AABB(Vector3(-1e5, -5000, -1e5), Vector3(2e5, 12000, 2e5))
	birds = MultiMeshInstance3D.new()
	birds.multimesh = mm
	birds.material_override = mat("bird")
	add_child(birds)
	flock = MultiMeshInstance3D.new()
	flock.multimesh = mm
	flock.material_override = mat("flock")
	add_child(flock)


func _shade() -> void:
	shade = SubViewport.new()
	shade.size = Vector2i(1024, 1024)
	shade.world_3d = get_world_3d()
	shade.render_target_update_mode = SubViewport.UPDATE_DISABLED
	shade.msaa_3d = Viewport.MSAA_DISABLED
	add_child(shade)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color.BLACK
	shade_cam = Camera3D.new()
	shade_cam.environment = env
	shade_cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	shade_cam.size = SHADE_SPAN
	shade_cam.near = 1.0
	shade_cam.far = 9000.0
	shade_cam.rotation = Vector3(-PI * 0.5, 0, 0)
	shade_cam.cull_mask = 2
	shade.add_child(shade_cam)
	for m in mats:
		m.set_shader_parameter("shadow_tex", shade.get_texture())


# --- The ride's road ------------------------------------------------------------------------

## A stretch of road to ride. What stands on the last one stays where the road only goes on.
## The first of a ride is only laid out here: `shapes` and `tend` then build it.
func set_course(c: Dictionary, d: float) -> void:
	var before := road
	road = Road.from(c, before)
	var fresh := before == null or before.id != road.id
	var further := road.goes_on(before)
	land.set_road(road, d, further)
	here = d
	first = -1
	_countries(d)
	placed.clear()
	for i in road.course.scenery.size():
		var s: Dictionary = road.course.scenery[i]
		if s.d > road.origin + road.pts.size() * Road.STEP:
			continue
		_put(s, float(s.d), float(s.lateral), i)
	for i in road.course.get("houses", []).size():
		var h: Dictionary = road.course.houses[i]
		_put({"kind": "home", "house": h, "size": 1.0}, float(h.d) + float(h.length) * 0.5, float(h.side) * (float(h.out) + float(h.depth) * 0.5), i)
	wonders.lay_out(d, further)
	if further:
		return
	for k in parts:
		parts[k].queue_free()
	parts.clear()
	if fresh:
		for k in cells:
			cells[k].queue_free()
		cells.clear()
	else: # only what stands ahead can have changed
		for k: Vector2i in cells.keys():
			var p := road.at(d)
			if Vector2((k.x + 0.5) * TREE_CELL - p.x, (k.y + 0.5) * TREE_CELL - p.z).length() > 200.0:
				cells[k].queue_free()
				cells.erase(k)


## Every tree, house, animal and wonder of the world, one a call: made before the ride starts, so
## that none costs a long frame on the road, however far it goes.
static func shapes() -> Array[Callable]:
	var out: Array[Callable] = []
	for kind: String in Flora.BARK.keys() + Flora.LEAF.keys():
		if Flora.has(kind):
			out.append(Flora.of.bind(kind))
	for kind: String in Props.ALL:
		for v in Props.VARIANTS.get(kind, 1):
			out.append(Props.of.bind(kind, v))
	out.append_array(Town.recipes())
	out.append(Town.washing)
	out.append(Town.puffs)
	out.append_array(WonderShapes.recipes())
	return out


var rehearsal: Node3D
const REHEARSALS := 6


## Draws every shape once, all sizes of it, in front of the camera while the loading screen is
## up: a browser prepares a mesh the first time it is drawn, and that takes a while. In
## `REHEARSALS` parts, a frame each.
func rehearse(at: Vector3, part: int) -> void:
	rehearsed()
	rehearsal = Node3D.new()
	add_child(rehearsal)
	var spot := [[Transform3D(Basis.from_scale(Vector3.ONE * 0.2), at), Color(1, 1, 1, 0)]]
	if part == 0:
		wonders.rehearse(rehearsal, at)
		flock.visible = true
		water.visible = true
		water.position = at - Vector3.UP * 2.0
		var stones := Builder.new()
		stones.box(Vector3.ZERO, Vector3.ONE, Color.GRAY)
		_add(stones.mesh(), stone_mat, rehearsal).position = at
		shade_due = true
		return
	var solids: Array[Mesh] = [Town.washing(), Town.puffs()]
	for key: String in Props.made:
		if Props.made[key]:
			solids.append(Props.made[key])
	for two: Array in Town.made.values():
		for mesh: Mesh in two:
			solids.append(mesh)
	for i in solids.size():
		if i % (REHEARSALS - 1) == part - 1:
			_batch(rehearsal, solids[i], spot, 50.0, 0.0, 0.0, true, false)
			_add(solids[i], lifted_mat, rehearsal).transform = spot[0][0]
	var kinds := Flora.made.keys()
	for i in kinds.size():
		if i % (REHEARSALS - 1) == part - 1:
			for mesh: Mesh in Flora.made[kinds[i]]:
				_batch(rehearsal, mesh, spot, 50.0, 0.0, 0.0, true, true)


## True when all that can be seen from here is built.
func settled() -> bool:
	return land.jobs.is_empty() and cells.size() >= CELLS


## How much of it is, 0..1.
func built() -> float:
	return clampf(1.0 - land.jobs.size() / float(Land.N + Land.FN), 0.0, 1.0) * 0.6 + minf(cells.size() / float(CELLS), 1.0) * 0.4


func rehearsed() -> void:
	if rehearsal:
		rehearsal.queue_free()
		rehearsal = null


func _put(s: Dictionary, d: float, lat: float, i: int) -> void:
	var p := road.side(d, lat)
	var f := road.dir(d)
	var k := Vector2i(floori(p.x / TREE_CELL), floori(p.z / TREE_CELL))
	if not placed.has(k):
		placed[k] = []
	placed[k].append([s, p, atan2(-f.x, -f.z), lat, i])


func _countries(d: float) -> void:
	var want := maxi(0, int(road.country(d - 300.0)))
	if want == first:
		return
	first = want
	for m in mats:
		_dye(m)


## Keeps the country ready around distance `d`, spending about `usec` on it.
func tend(d: float, usec: int) -> void:
	here = d
	_countries(d)
	var t := Time.get_ticks_usec()
	land.follow(d)
	land.work(usec)
	var p := road.at(d)
	var g := Vector3(roundf(p.x / 8.0) * 8.0, 0, roundf(p.z / 8.0) * 8.0)
	ground.position = g
	far.position = Vector3(p.x, 0, p.z)
	_water_level(d, p)
	# Road.
	var a := int(floor((d - 60.0) / ROAD_PART))
	var b := int(floor((d + 460.0) / ROAD_PART))
	for k in parts.keys():
		if k < a or k > b:
			parts[k].queue_free()
			parts.erase(k)
	for k in range(a, b + 1):
		if not parts.has(k):
			parts[k] = _part(k)
			if Time.get_ticks_usec() - t > usec:
				return
	# Woods: the nearest missing cell first.
	if land.jobs.size() > 40:
		return
	var c := Vector2i(floori(p.x / TREE_CELL), floori(p.z / TREE_CELL))
	for k: Vector2i in cells.keys():
		if maxi(absi(k.x - c.x), absi(k.y - c.y)) > TREE_REACH + 1:
			cells[k].queue_free()
			cells.erase(k)
	for ring in TREE_REACH + 1:
		for dz in range(-ring, ring + 1):
			for dx in range(-ring, ring + 1):
				if maxi(absi(dx), absi(dz)) != ring or dx * dx + dz * dz > (TREE_REACH + 0.4) * (TREE_REACH + 0.4):
					continue
				var k := c + Vector2i(dx, dz)
				if not cells.has(k):
					cells[k] = _cell(k)
					shade_due = shade_due or ring < 3
					if Time.get_ticks_usec() - t > usec:
						return


func _water_level(d: float, p: Vector3) -> void:
	var u := roundi(road.country(d))
	var wet: bool = land.water.has(u) and road.region(u).kind.w != 2.0 # the reef lies under it all
	var y := land.level_at(d) if wet else 0.0
	if not wet: # a river under the next bridge
		for e: Dictionary in road.course.get("features", []):
			if e.kind in ["bridge", "viaduct"] and float(e.to) > d - 150.0 and float(e.from) < d + 500.0:
				y = road.at((float(e.from) + float(e.to)) * 0.5).y - (15.5 if e.kind == "viaduct" else 3.6)
				wet = true
				break
	water.visible = wet
	(water.material_override as ShaderMaterial).set_shader_parameter("molten", 1.0 if road.region(u).kind.y > 0.5 else 0.0)
	if wet:
		water.position = Vector3(roundf(p.x / 64.0) * 64.0, y, roundf(p.z / 64.0) * 64.0)


# --- Stretches of road ----------------------------------------------------------------------

func _part(k: int) -> Node3D:
	var root := Node3D.new()
	add_child(root)
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	var lats := [-4.4, -3.1, -2.3, -1.0, 0.0, 1.0, 2.3, 3.1, 4.4]
	var n := int(ROAD_PART / 4.0)
	for i in n + 1:
		var d := k * ROAD_PART + i * 4.0
		var p := road.at(d)
		var r := road.right(d)
		for l: float in lats:
			var y := 0.05 * (1.0 - absf(l) / 3.0) if absf(l) < 3.0 else -0.02 - (absf(l) - 3.0) * 0.16
			v.append(p + r * l + Vector3.UP * y)
			uv.append(Vector2(l, d))
		if i < n:
			for q in lats.size() - 1:
				var a := i * lats.size() + q
				idx.append_array([a, a + 1, a + lats.size(), a + 1, a + lats.size() + 1, a + lats.size()])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	_add(m, road_mat, root)
	var b := Builder.new()
	for f: Dictionary in road.course.get("features", []):
		if float(f.to) + 1.0 >= k * ROAD_PART and float(f.from) < (k + 1) * ROAD_PART:
			_built(b, f, maxf(f.from, k * ROAD_PART), minf(f.to, (k + 1) * ROAD_PART))
	if not b.v.is_empty():
		var mi := _add(b.mesh(), stone_mat, root)
		mi.extra_cull_margin = 40.0
	return root


func _frame(d: float) -> Transform3D:
	return Transform3D(Basis.looking_at(road.dir(d), Vector3.UP), road.at(d))


func _built(b: Builder, f: Dictionary, from: float, to: float) -> void:
	var stone := Paint.k("8f8878")
	var dark := Paint.k("5f5a50")
	var rng := RandomNumberGenerator.new()
	rng.seed = int(f.seed) + int(from)
	match f.kind:
		"bridge", "viaduct", "flyover":
			var deep := 16.0 if f.kind == "viaduct" else 5.0
			var d := from
			while d < to:
				var e := minf(d + 4.0, to)
				for sg: float in [-1.0, 1.0]:
					var p := road.side(d, sg * 3.35)
					var q := road.side(e, sg * 3.35)
					var r := road.right(d) * 0.24
					var c := stone * rng.randf_range(0.88, 1.08)
					for h: Array in [[-1.3, 0.95]]:
						b.quad(p - r + Vector3.UP * h[0], q - r + Vector3.UP * h[0], q - r + Vector3.UP * h[1], p - r + Vector3.UP * h[1], c, -r)
						b.quad(p + r + Vector3.UP * h[0], q + r + Vector3.UP * h[0], q + r + Vector3.UP * h[1], p + r + Vector3.UP * h[1], c, r)
						b.quad(p - r + Vector3.UP * h[1], q - r + Vector3.UP * h[1], q + r + Vector3.UP * h[1], p + r + Vector3.UP * h[1], c * 1.12, Vector3.UP)
				b.quad(road.side(d, -3.4) - Vector3.UP * 0.6, road.side(e, -3.4) - Vector3.UP * 0.6, road.side(e, 3.4) - Vector3.UP * 0.6, road.side(d, 3.4) - Vector3.UP * 0.6, dark, Vector3.DOWN)
				d = e
			d = ceilf(from / 12.0) * 12.0
			while d < to: # piers
				if d > float(f.from) + 4.0 and d < float(f.to) - 4.0:
					b.xf = _frame(d)
					b.box(Vector3(0, -deep * 0.5 - 0.8, 0), Vector3(6.4, deep, 1.7), stone * 0.92)
					b.xf = Transform3D.IDENTITY
				d += 12.0
		"tunnel":
			var d := from
			var ribs := 15
			while d < to:
				var e := minf(d + 5.0, to)
				var f0 := _frame(d)
				# A vault of cut stone, course over course, warm under each lamp and blue between.
				for r in 4:
					var m0 := lerpf(d, e, r / 4.0)
					var m1 := lerpf(d, e, (r + 1) / 4.0)
					var g0 := _frame(m0)
					var g1 := _frame(m1)
					var z := fposmod((m0 + m1) * 0.5 + 2.5, 20.0)
					var lamp := exp(-pow((z - 2.5) / 5.0, 2.0)) + exp(-pow((z - 22.5) / 5.0, 2.0))
					for i in range(-2, ribs + 2):
						var p := func(t: Transform3D, k: float) -> Vector3:
							var w := clampf(k, 0.0, ribs)
							var a := PI * w / ribs
							return t * Vector3(cos(a) * 4.5, 1.2 + sin(a) * 4.4 - 0.82 * (maxf(-k, 0.0) + maxf(k - ribs, 0.0)), 0)
						var off := 0.22 if (i + 64) % 2 == 0 else -0.22 # the joints break from course to course
						var h0: Transform3D = g0.translated(-g0.basis.z * off)
						var h1: Transform3D = g1.translated(-g1.basis.z * off)
						var mid: Vector3 = (p.call(g0, i) + p.call(g1, i + 1)) * 0.5
						var high := clampf((mid.y - g0.origin.y) / 5.6, 0.0, 1.0)
						var c := Paint.k("8f8570") * rng.randf_range(0.86, 1.10) * (Color(0.62, 0.70, 0.92) + Color(5.4, 3.4, 1.6) * lamp * (0.30 + 0.70 * high))
						c.a = 1.0
						var gap := 0.045
						var back := f0.origin + Vector3.UP * 1.5 - mid
						b.quad(p.call(h0, i), p.call(h1, i), p.call(h1, i + 1), p.call(h0, i + 1), Color(c * 0.62, 1.0), back)
						var out := back.normalized() * 0.03
						b.quad((p.call(h0, i + gap) as Vector3).lerp(p.call(h1, i + gap), gap) + out, (p.call(h1, i + gap) as Vector3).lerp(p.call(h0, i + gap), gap) + out, (p.call(h1, i + 1 - gap) as Vector3).lerp(p.call(h0, i + 1 - gap), gap) + out, (p.call(h0, i + 1 - gap) as Vector3).lerp(p.call(h1, i + 1 - gap), gap) + out, c, back)
				if int(d / 5.0) % 4 == 0: # a lamp
					b.xf = f0
					b.box(Vector3(0, 5.42, 0), Vector3(0.5, 0.10, 0.22), Color(9.0, 6.5, 3.2))
					b.xf = Transform3D.IDENTITY
				d = e
			for end: float in [float(f.from), float(f.to)]: # the mouths, ringed with cut stone
				if end >= from - 0.1 and end <= to + 0.1:
					b.xf = _frame(end)
					for i in 13:
						var a := PI * (i + 0.5) / 13.0
						b.xf = _frame(end) * Transform3D(Basis(Vector3.BACK, a - PI * 0.5), Vector3(cos(a) * 5.0, 1.2 + sin(a) * 4.9, 0))
						b.box(Vector3.ZERO, Vector3(1.25, 1.15, 1.5), stone * rng.randf_range(0.86, 1.12))
					b.xf = _frame(end)
					for sg: float in [-1.0, 1.0]:
						b.box(Vector3(sg * 5.1, 0.2, 0), Vector3(1.2, 3.0, 1.5), stone * 0.95)
					b.xf = Transform3D.IDENTITY
		"overpass", "gate":
			var at := float(f.from)
			if at < from - 0.1 or at >= to + 0.2:
				return
			var c := Paint.k("9a907c")
			b.xf = _frame(at)
			for sg: float in [-1.0, 1.0]:
				b.box(Vector3(sg * 5.6, 3.0, 0), Vector3(3.6, 8.0, 4.6), c * 0.95)
			b.box(Vector3(0, 7.2, 0), Vector3(14.8 if f.kind == "gate" else 60.0, 1.9, 4.6), c)
			b.box(Vector3(0, 8.5, -2.1), Vector3(14.8 if f.kind == "gate" else 60.0, 0.9, 0.3), c * 0.9)
			b.box(Vector3(0, 8.5, 2.1), Vector3(14.8 if f.kind == "gate" else 60.0, 0.9, 0.3), c * 0.9)
			if f.kind == "gate":
				for sg: float in [-1.0, 1.0]:
					b.lathe(Vector3(sg * 7.6, -1, 0), PackedVector2Array([Vector2(2.4, 0), Vector2(2.2, 10.5), Vector2(2.7, 10.8), Vector2(2.7, 11.8), Vector2(0, 15.5)]), c, 13, Vector3.ONE, [c, c, c, Paint.k("5c5a58")])
			b.xf = Transform3D.IDENTITY


# --- Woods and things by the road -----------------------------------------------------------

func _cell(k: Vector2i) -> Node3D:
	var root := Node3D.new()
	add_child(root)
	var rng := RandomNumberGenerator.new()
	rng.seed = hash(k)
	var trees := {} # kind -> [[Transform3D, Color], ...]
	var things := {} # mesh -> the same
	var x0 := k.x * TREE_CELL
	var z0 := k.y * TREE_CELL
	var step := 6.4
	var n := int(TREE_CELL / step)
	for j in n:
		for i in n:
			var x := x0 + (i + rng.randf()) * step
			var z := z0 + (j + rng.randf()) * step
			var roll := rng.randf()
			var pick := rng.randf()
			var sc := rng.randf_range(0.70, 1.22)
			var w := land.wooded(x, z)
			var away := land.away(x, z)
			var c := land.country(x, z) + (rng.randf() - 0.5) * 0.5 # neighbours mingle
			var reg := road.region(roundi(c))
			if away < 6.0 or away < 45.0 and not wonders.clear_of(x, z):
				continue
			if roll < w * 0.80:
				var kind := _species(reg, pick)
				var room := 4.4 if kind in ["poplar", "cypress", "spruce", "birch", "bamboo", "palm", "banana", "kelp", "coral", "cactus", "charred", "rock"] else 6.6
				if away > room:
					_grow(trees, things, kind, x, z, sc, reg, rng)
			elif roll > 0.955 - 0.10 * smoothstep(0.05, 0.25, w) * (1.0 - smoothstep(0.5, 0.8, w)) and reg.kind.x < 0.5 and reg.kind.y < 0.5 and reg.snow < 0.9 and land.town(x, z) < 0.3:
				_grow(trees, things, "bush", x, z, sc * 1.1, reg, rng)
			elif roll > 0.945 and reg.mount > 200.0 and reg.id != "clouds":
				_thing(things, "lavarock" if reg.kind.y > 0.5 else "rock", x, z, sc * rng.randf_range(0.5, 1.5), rng.randf() * TAU, rng.randi(), 0.0, Color(reg.pal[4].x * 3.4, reg.pal[4].y * 3.4, reg.pal[4].z * 3.4, 0.55))
	for e: Array in placed.get(k, []):
		_stand(trees, things, root, e, rng)
	for kind: String in trees:
		var list: Array = trees[kind]
		var lods := Flora.of(kind)
		for lod in 3:
			_batch(root, lods[lod], list, 12.0, [0.0, 72.0, 215.0][lod], [72.0, 215.0, 0.0][lod], lod == 1, true)
	for mesh: Variant in things:
		if mesh is Array: # a house: near, far
			_batch(root, mesh[0], things[mesh], 8.0, 0.0, 85.0, false, false)
			_batch(root, mesh[1], things[mesh], 8.0, 85.0, 420.0, true, false)
		else:
			_batch(root, mesh, things[mesh], 8.0, 0.0, 330.0, true, false)
	return root


func _species(reg: Dictionary, pick: float) -> String:
	var all := 0.0
	for s: Array in reg.species:
		all += s[1]
	var at := pick * all
	for s: Array in reg.species:
		at -= s[1]
		if at <= 0.0:
			return s[0]
	return reg.species[0][0]


func _grow(trees: Dictionary, things: Dictionary, kind: String, x: float, z: float, sc: float, reg: Dictionary, rng: RandomNumberGenerator) -> void:
	if not Flora.has(kind):
		_thing(things, kind, x, z, sc, rng.randf() * TAU, rng.randi(), 0.0, Color(1, 1, 1, 0))
		return
	if _drowned(kind, x, z):
		return
	if not trees.has(kind):
		trees[kind] = []
	var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(sc, sc * rng.randf_range(0.88, 1.16), sc))
	trees[kind].append([Transform3D(b, Vector3(x, land.height(x, z), z)), Flora.tint(kind, reg, rng.randf())])


const AFLOAT := ["boat", "iceberg", "serac", "icearch", "lighthouse", "shipwreck", "coral", "coralarch", "jellyfish", "kelp"]


## True where the lake or the river covers the ground: nothing is built or grows there.
func _drowned(kind: String, x: float, z: float) -> bool:
	return water.visible and not kind in AFLOAT and land.height(x, z) < water.position.y - 0.10


func _thing(things: Dictionary, kind: String, x: float, z: float, sc: float, turn: float, pick: int, _lift: float, tint: Color) -> void:
	if _drowned(kind, x, z):
		return
	var mesh := Props.of(kind, pick)
	if mesh == null:
		return
	if not things.has(mesh):
		things[mesh] = []
	things[mesh].append([Transform3D(Basis(Vector3.UP, turn).scaled(Vector3.ONE * sc), Vector3(x, land.height(x, z), z)), tint])


## What the game's own scenery asks for at a place.
func _stand(trees: Dictionary, things: Dictionary, root: Node3D, e: Array, rng: RandomNumberGenerator) -> void:
	var s: Dictionary = e[0]
	var p: Vector3 = e[1]
	if not s.kind in ["arch", "sign", "home"] and not wonders.clear_of(p.x, p.z):
		return
	var turn: float = e[2]
	var lat: float = e[3]
	var kind: String = s.kind
	var reg := road.region(roundi(land.country(p.x, p.z)))
	var sc := float(s.size)
	var side := signf(lat)
	var facing := turn + side * PI * 0.5 # looking at the road
	if s.get("lift") != null and float(s.lift) > 0.5:
		var mesh := Props.of(kind, e[4])
		if mesh:
			var mi := _add(mesh, lifted_mat, root)
			mi.transform = Transform3D(Basis(Vector3.UP, facing).scaled(Vector3.ONE * sc), p + Vector3.UP * float(s.lift))
			mi.visibility_range_end = 900.0
		return
	match kind:
		"arch", "sign":
			_sign(root, s, e)
		"home":
			_home(trees, things, s.house, p, turn, side, rng)
		"oak", "tree":
			_grow(trees, things, "oak" if rng.randf() < 0.7 else "beech", p.x, p.z, sc * 0.92, reg, rng)
		"apple", "birch", "poplar", "willow", "cypress", "cherry", "acacia", "kapok", "charred", "palm", "banana", "bamboo", "fern", "kelp":
			_grow(trees, things, kind, p.x, p.z, sc * 0.92, reg, rng)
		"pine":
			_grow(trees, things, "spruce" if reg.id in ["alpine", "ardennes", "fjord", "glacier", "lario", "sakura", "icefield"] else "pine", p.x, p.z, sc * 0.85, reg, rng)
		"baobab":
			_grow(trees, things, "acacia", p.x, p.z, sc * 1.7, reg, rng)
		"bush":
			_grow(trees, things, "bush", p.x, p.z, sc * 0.95, reg, rng)
		"hedge", "vines": # a row along the fields
			var along := Vector3(-sin(turn), 0, -cos(turn))
			for i in 6:
				var q := p + along * (i - 2.5) * (1.7 if kind == "hedge" else 1.5)
				_grow(trees, things, "bush", q.x, q.z, (0.95 if kind == "hedge" else 0.52) * rng.randf_range(0.85, 1.15), reg, rng)
		"flowers", "tulips", "cumulus", "rainbow", "peak":
			pass # the meadows, the sky and the land have their own
		"cow", "highlandcow", "sheep", "camel", "elephant", "giraffe", "penguin", "marmot":
			_thing(things, kind, p.x, p.z, sc, rng.randf() * TAU, e[4], 0.0, Color(1, 1, 1, 0))
		_:
			_thing(things, kind, p.x, p.z, sc, facing + rng.randf_range(-0.2, 0.2), e[4], 0.0, Color(1, 1, 1, 0))


## A village house to the game's measures: a way of building, stretched a little, in its colour;
## ivy on some, smoke over some, washing out behind.
func _home(trees: Dictionary, things: Dictionary, h: Dictionary, p: Vector3, turn: float, side: float, _rng: RandomNumberGenerator) -> void:
	var reg := road.region(roundi(land.country(p.x, p.z)))
	var pick := hash(Vector2(roundf(float(h.d)), side)) & 0xffff
	var floors := int(h.floors)
	var mesh: Array = Town.of(Town.style(reg.id, pick), floors, h.roof == "flat")
	if not things.has(mesh):
		things[mesh] = []
	var tall := Town.FLOOR * clampi(floors, 1, 5) + 0.3
	var sc := Vector3(float(h.length) / Town.W * 0.97, clampf(float(h.wall) / tall, 0.8, 1.3), float(h.depth) / Town.D)
	var turned := Basis(Vector3.UP, turn + side * PI * 0.5)
	var at := Vector3(p.x, land.height(p.x, p.z), p.z)
	# The game's paints, a breath of lime in them. Alpha 2: only the walls take it.
	var wall := Color(h.colour).lerp(Color("efe2c4"), 0.30).srgb_to_linear() * (0.90 + 0.02 * (pick % 11))
	things[mesh].append([Transform3D(turned * Basis.from_scale(sc), at), Color(wall.r, wall.g, wall.b, 2.0)])
	var cold: bool = reg.snow > 0.9 or reg.kind.w > 0.5
	if pick % 5 < 2 and h.roof != "flat" and not cold:
		var top := turned * (Vector3(Town.W * 0.27, tall + 4.4, Town.D * 0.06) * sc)
		if not things.has(Town.puffs()):
			things[Town.puffs()] = []
		things[Town.puffs()].append([Transform3D(Basis(), at + top), Color(1, 1, 1, 0)])
	if reg.wood > 0.04 and not cold:
		var front := -float(h.depth) * 0.5
		if pick % 7 < 3: # ivy up a corner
			var c := (1.0 if pick % 2 else -1.0) * float(h.length) * 0.40
			trees["ivy"] = trees.get("ivy", [])
			var q := at + turned * Vector3(c, 0, front - 0.10)
			trees["ivy"].append([Transform3D(turned * Basis.from_scale(Vector3.ONE * clampf(tall / 8.0, 0.55, 1.15)), q), Flora.tint("ivy", reg, (pick % 97) / 97.0)])
		for i in 3: # green at the foot of the walls
			if hash(Vector2(h.d, i)) % 10 < 4:
				var q := p + turned * Vector3((i - 1) * float(h.length) * 0.33, 0, front - 0.35)
				_grow(trees, things, "bush", q.x, q.z, 0.38 + 0.05 * (hash(Vector2(i, h.d)) % 6), reg, _rng)
		if pick % 6 == 0 and rain < 0.5: # the washing is out, beside or behind
			var q := p + turned * Vector3(float(h.length) * 0.5 + 3.6, 0, front + 1.4)
			if absf(land.away(q.x, q.z)) > 5.0:
				things[Town.washing()] = things.get(Town.washing(), [])
				things[Town.washing()].append([Transform3D(turned, Vector3(q.x, land.height(q.x, q.z), q.z)), Color(1, 1, 1, 0)])


func _sign(root: Node3D, s: Dictionary, e: Array) -> void:
	var label: String = str(s.get("label", "")) if s.get("label") != null else ""
	var b := Builder.new()
	var wood := Paint.k("6e5a46")
	var arch: bool = s.kind == "arch"
	if arch:
		for sg: float in [-1.0, 1.0]:
			b.tube(Vector3(sg * 4.1, -0.3, 0), Vector3(sg * 3.9, 5.2, 0), 0.17, 0.13, wood, 8)
		b.box(Vector3(0, 5.0, 0), Vector3(8.6, 1.05, 0.14), Paint.k("d2c6ac"))
		b.box(Vector3(0, 5.6, 0), Vector3(8.9, 0.16, 0.3), wood)
		b.box(Vector3(0, 4.4, 0), Vector3(8.9, 0.16, 0.3), wood)
	else:
		for sg: float in [-1.0, 1.0]:
			b.tube(Vector3(sg * 0.8, -0.2, 0), Vector3(sg * 0.8, 1.9, 0), 0.05, 0.05, wood, 6)
		b.box(Vector3(0, 1.55, 0), Vector3(2.1, 0.85, 0.08), Paint.k("d2c6ac"))
	var n := Node3D.new()
	root.add_child(n)
	var at: Vector3 = e[1]
	n.transform = Transform3D(Basis(Vector3.UP, float(e[2]) + PI), Vector3(at.x, at.y if arch else land.height(at.x, at.z), at.z))
	_add(b.mesh(), lifted_mat, n)
	n.add_child(lettering(label, 0.62 if arch else 0.30, Vector3(0, 5.0 if arch else 1.55, -0.09), 7.8 if arch else 1.9))


## Words painted on a board (facing -Z).
func lettering(words: String, tall: float, at: Vector3, wide: float) -> Label3D:
	var l := Label3D.new()
	words = Ui.legible(words, Ui.serif)
	l.text = words
	l.font = Ui.serif
	l.font_size = 64
	l.outline_size = 0
	l.modulate = Color("3a322a")
	l.pixel_size = tall / 64.0
	var w := Ui.width(words, 64, Ui.serif) * l.pixel_size
	if w > wide:
		l.pixel_size *= wide / w
	l.position = at
	l.rotation.y = PI
	l.double_sided = false
	l.shaded = false
	return l


func _batch(root: Node3D, mesh: Mesh, list: Array, margin: float, from: float, to: float, casts: bool, leafy: bool) -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = mesh
	mm.instance_count = list.size()
	var buf := PackedFloat32Array()
	buf.resize(list.size() * 20)
	var box := AABB(list[0][0].origin, Vector3.ZERO)
	for i in list.size():
		var t: Transform3D = list[i][0]
		var c: Color = list[i][1]
		var o := i * 20
		for r in 3:
			buf[o + r * 4] = t.basis.x[r]
			buf[o + r * 4 + 1] = t.basis.y[r]
			buf[o + r * 4 + 2] = t.basis.z[r]
			buf[o + r * 4 + 3] = t.origin[r]
		for q in 4:
			buf[o + 12 + q] = 1.0
			buf[o + 16 + q] = c[q]
		box = box.expand(t.origin)
	mm.buffer = buf
	mm.custom_aabb = box.grow(margin).expand(box.position + Vector3(0, 30, 0))
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.visibility_range_begin = from
	mi.visibility_range_end = to
	root.add_child(mi)
	if casts:
		var c := MultiMeshInstance3D.new()
		c.multimesh = mm
		c.layers = 2
		c.material_override = cast_leaf if leafy else cast_solid
		root.add_child(c)


var cast_leaf: ShaderMaterial
var cast_solid: ShaderMaterial


func ready_casts() -> void:
	cast_leaf = mat("cast", {"leaf": 1.0, "leaf_tex": Paint.leaf4})
	cast_solid = mat("cast", {"leaf": 0.0})


# --- Each frame -----------------------------------------------------------------------------

func look(cam: Camera3D, d: float) -> void:
	var f := -cam.global_basis.z
	var flat := Vector2(f.x, f.z).normalized()
	var at := Vector2(cam.position.x, cam.position.z)
	for g: Array in meadows:
		g[0].set_shader_parameter("centre", at + flat * g[1] * 0.38)
	for m in motes:
		m.set_shader_parameter("centre", cam.position + f * 11.0)
	sky.position = cam.position
	(birds.material_override as ShaderMaterial).set_shader_parameter("centre", cam.position + f * 26.0)
	# The shadow picture is taken again every few metres.
	var want := (at + flat * SHADE_SPAN * 0.36).snapped(Vector2.ONE * SHADE_STEP)
	if want.distance_to(shade_at) > SHADE_STEP * 0.9 or shade_due:
		shade_at = want
		shade_due = false
		shade_cam.position = Vector3(want.x, 4500.0, want.y)
		shade.render_target_update_mode = SubViewport.UPDATE_ONCE
		RenderingServer.global_shader_parameter_set("shadow_at", Vector3(want.x, want.y, SHADE_SPAN))
	var ya := road.at(d).y
	if absf(ya - _mist) > 1.0:
		_mist = lerpf(_mist, ya, 0.02) if absf(ya - _mist) < 60.0 else ya
	var a: Vector4 = _air
	RenderingServer.global_shader_parameter_set("air_mix", Vector4(a.x, a.y, a.z, _mist - 4.0))


## Birds feeding in a meadow ahead fly up as the riders come near.
func start_birds(d: float, delta: float) -> void:
	flock_due -= delta
	flock_age += delta
	var m := flock.material_override as ShaderMaterial
	if flock_due <= 0.0:
		flock_due = 4.0
		var side := 1.0 if randf() < 0.5 else -1.0
		var p := road.side(d + 27.0, side * randf_range(6.5, 10.0))
		var reg := road.region(roundi(land.country(p.x, p.z)))
		if birds.visible and reg.grass.y > 0.3 and land.wooded(p.x, p.z) < 0.4 and land.town(p.x, p.z) < 0.3 and absf(land.height(p.x, p.z) - road.at(d + 27.0).y) < 3.0:
			flock_due = randf_range(50.0, 95.0)
			flock_age = 0.0
			m.set_shader_parameter("start", p)
			m.set_shader_parameter("way", (road.dir(d + 27.0) * Vector3(1, 0, 1) + road.right(d + 27.0) * side * 0.55).normalized())
	flock.visible = flock_age < 14.0
	m.set_shader_parameter("age", flock_age)


var dark := 0.0 # how much lamps show: 0 at noon, 1 at dusk
var _mist := 0.0
var _air := Vector4(0.0006, 0.9, 0.1, 0)


## The light of the hour over the country at `d`; both change slowly.
func light(d: float) -> void:
	var u := road.country(d)
	var ka := road.region(int(u))
	var kb := road.region(int(u) + 1)
	var m := u - int(u)
	var h: Array = HOURS[hour]
	var space: float = lerpf(1.0 if ka.kind.w == 1.0 else 0.0, 1.0 if kb.kind.w == 1.0 else 0.0, m)
	var sea: float = lerpf(1.0 if ka.kind.w == 2.0 else 0.0, 1.0 if kb.kind.w == 2.0 else 0.0, m)
	var haze_c: Vector3 = (ka.pal[12] as Vector3).lerp(kb.pal[12], m)
	var haze: Vector3 = (h[2] as Vector3).lerp((h[2] as Vector3) * haze_c * 2.1, 0.45)
	var sun: Vector3 = h[0]
	var shade_c: Vector3 = h[1]
	var toward: Vector3 = h[3]
	_air = h[4]
	_air.x *= 1.0 + rain * 1.5
	_air.z = maxf(_air.z * (0.35 if ka.roll < 2.0 else 1.0), rain * 0.5)
	if space > 0.0:
		sun = sun.lerp(Vector3(1.75, 1.70, 1.62), space)
		shade_c = shade_c.lerp(Vector3(0.10, 0.11, 0.15), space)
		haze = haze.lerp(Vector3(0.008, 0.009, 0.016), space)
		toward = toward.lerp(Vector3(0.02, 0.02, 0.02), space)
		_air = _air.lerp(Vector4(0.0002, 0.7, 0, 0), space)
	if sea > 0.0:
		sun = sun.lerp(Vector3(0.75, 1.20, 1.10), sea)
		shade_c = shade_c.lerp(Vector3(0.16, 0.40, 0.46), sea)
		haze = haze.lerp(Vector3(0.05, 0.30, 0.38), sea)
		toward = toward.lerp(Vector3(0.20, 0.62, 0.62), sea)
		_air = _air.lerp(Vector4(0.0080, 0.96, 0, 0), sea)
	sun = sun.lerp(Vector3(0.62, 0.66, 0.70), rain * 0.8)
	shade_c = shade_c.lerp(sun * 0.84, rain * 0.75) # no hard shade under a grey sky
	var rs := RenderingServer
	rs.global_shader_parameter_set("sun_colour", sun)
	rs.global_shader_parameter_set("shade_colour", shade_c)
	rs.global_shader_parameter_set("haze_far", haze)
	rs.global_shader_parameter_set("haze_sun", toward)
	rs.global_shader_parameter_set("gust_k", lerpf(1.0, 0.0, space) * (1.0 + rain * 0.5) * lerpf(1.0, 0.7, sea) * (0.85 + 0.95 * gust))
	dark = {"day": 0.0, "morning": 0.10, "golden": 0.30, "overcast": 0.35, "dusk": 1.0}[hour]
	dark = maxf(dark, maxf(space, sea * 0.7))
	sky_mat.set_shader_parameter("night", (1.0 if hour == "dusk" else 0.0) * (1.0 - space) * (1.0 - sea) * (1.0 - rain))
	sky_mat.set_shader_parameter("moon", {"day": 0.30, "morning": 0.42, "golden": 0.40, "overcast": 0.0, "dusk": 1.0}[hour] * (1.0 - space) * (1.0 - sea) * (1.0 - rain))
	sky_mat.set_shader_parameter("zenith", h[5])
	sky_mat.set_shader_parameter("rim", h[6])
	sky_mat.set_shader_parameter("cover", h[7])
	sky_mat.set_shader_parameter("covered", maxf(h[8], rain * 0.92))
	sky_mat.set_shader_parameter("space", space)
	sky_mat.set_shader_parameter("sea", sea)
	road_mat.set_shader_parameter("wet", rain)
	birds.visible = space < 0.5 and sea < 0.5 and rain < 0.5
	_drift(ka if m < 0.5 else kb, space, sea)


func _drift(reg: Dictionary, space: float, sea: float) -> void:
	var g: ShaderMaterial = motes[0]
	g.set_shader_parameter("tint", Vector3(1.0, 0.92, 0.70))
	g.set_shader_parameter("tint2", Vector3(0.85, 0.80, 0.62))
	g.set_shader_parameter("size", 0.32)
	g.set_shader_parameter("drift", Vector3(0.5, 0.03, -0.25))
	g.set_shader_parameter("amount", (0.55 if reg.snow < 0.9 else 0.0) * (1.0 - space) * (1.0 - sea) * (1.0 - rain))
	if hour == "dusk" and reg.snow < 0.9: # fireflies
		for p: Array in [["tint", Vector3(0.90, 0.95, 0.35)], ["tint2", Vector3(1.0, 0.75, 0.28)], ["size", 0.75], ["drift", Vector3(0.12, 0.02, -0.08)], ["amount", 0.42 * (1.0 - space) * (1.0 - sea) * (1.0 - rain)]]:
			g.set_shader_parameter(p[0], p[1])
	g.set_shader_parameter("pulse", 1.0 if hour == "dusk" else 0.0)
	var f: ShaderMaterial = motes[1]
	var a := reg.pal[9] as Vector3
	var b := reg.pal[2] as Vector3
	var amount := 0.10
	var size := 1.0
	var drift := Vector3(1.4, -0.45, -0.6)
	var flutter := 1.0
	var shine := 0.0
	var streak := 0.0
	match reg.id:
		"sakura", "clouds":
			a = Vector3(0.86, 0.56, 0.62)
			b = Vector3(0.90, 0.74, 0.76)
			amount = 0.85
		"glacier", "icefield":
			a = Vector3(0.85, 0.90, 0.95)
			b = a
			amount = 0.9
			size = 0.65
			drift = Vector3(1.9, -1.0, -0.8)
		"alpine":
			amount = 0.12
		"volcano":
			a = Vector3(1.0, 0.35, 0.08)
			b = Vector3(0.9, 0.55, 0.15)
			amount = 0.30
			size = 0.5
			drift = Vector3(0.6, 0.8, -0.3)
			shine = 1.0
		"reef":
			a = Vector3(0.55, 0.80, 0.80)
			b = Vector3(0.75, 0.90, 0.88)
			amount = 0.5
			size = 0.7
			drift = Vector3(0.1, 0.7, 0.0)
		"moon":
			amount = 0.0
		"jungle", "ardennes":
			amount = 0.30
	if rain > 0.3:
		a = Vector3(0.62, 0.70, 0.76)
		b = a
		amount = 1.0
		size = 0.8
		drift = Vector3(1.0, -11.0, -0.5)
		flutter = 0.0
		streak = 1.0
	for p: Array in [["streak", streak], ["tint", a], ["tint2", b], ["amount", amount * (1.0 + 2.2 * gust)], ["size", size], ["drift", drift], ["flutter", flutter], ["shine", shine]]:
		f.set_shader_parameter(p[0], p[1])


func thin(share: float) -> void:
	if absf(share - detail) < 0.02:
		return
	detail = share
	for g: Array in meadows:
		var mm: MultiMesh = g[2]
		mm.visible_instance_count = int(mm.instance_count * share)
