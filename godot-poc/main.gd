extends Node3D
## Proof of concept: the grandma ride drawn by Godot (GL Compatibility, the renderer Godot
## exports to the web). Everything is built here in code: a straight white road through
## fields of real grass blades (instanced, fixed to the world, bent by slow gusts), trees and
## hills in two tones of light, clouds, and two riders followed by the camera.
##
## Command-line options (after `--`): --frames=N runs N frames then prints the frame times
## (mean, p95) and quits; --shot=path.png saves the last frame.

const SPEED := 7.8 # m/s, about 28 km/h
const CHUNK := 20.0 # metres of road per chunk
const AHEAD := 9 # chunks kept ahead of the riders
const BEHIND := 1
const FIELD := 45.0 # metres of fields on each side
const ROAD_HALF := 1.8

var grass_mat: ShaderMaterial
var ground_mat: ShaderMaterial
var road_mat: ShaderMaterial
var blade: ArrayMesh
var chunks := {}
var riders: Node3D
var cam: Camera3D
var dist := 0.0

var frames_wanted := 0
var shot_path := ""
var frame_ms: Array[float] = []
var last_us := 0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--frames="):
			frames_wanted = int(a.get_slice("=", 1))
		elif a.begins_with("--shot="):
			shot_path = a.get_slice("=", 1)
	grass_mat = _mat("res://grass.gdshader")
	ground_mat = _mat("res://ground.gdshader")
	road_mat = _mat("res://road.gdshader")
	blade = _blade_mesh()
	_environment()
	_hills()
	_clouds()
	riders = Node3D.new()
	add_child(riders)
	_rider(Vector3(0.55, 0, 0), Color(0.86, 0.36, 0.3), Color(0.95, 0.8, 0.2))
	_rider(Vector3(-0.6, 0, -1.2), Color(0.62, 0.55, 0.78), Color(0.9, 0.9, 0.86))
	cam = Camera3D.new()
	cam.fov = 62.0
	add_child(cam)
	_update_chunks()
	last_us = Time.get_ticks_usec()


func _process(delta: float) -> void:
	dist += SPEED * delta
	riders.position = Vector3(0, 0, -dist)
	cam.position = riders.position + Vector3(0.9, 1.75, 4.6)
	cam.look_at(riders.position + Vector3(0, 0.9, -9.0))
	_update_chunks()
	if frames_wanted > 0:
		var now := Time.get_ticks_usec()
		frame_ms.append((now - last_us) / 1000.0)
		last_us = now
		if frame_ms.size() >= frames_wanted:
			_report()


func _report() -> void:
	var s := frame_ms.slice(30) # the first frames compile shaders
	s.sort()
	var mean := 0.0
	for v in s:
		mean += v
	mean /= s.size()
	print("GPU: %s" % RenderingServer.get_video_adapter_name())
	print("frames %d  mean %.1f ms  p95 %.1f ms" % [s.size(), mean, s[int(s.size() * 0.95)]])
	if shot_path != "":
		get_viewport().get_texture().get_image().save_png(shot_path)
	get_tree().quit()


func _mat(path: String) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load(path)
	return m


func _toon(c: Color, rim := 0.25) -> ShaderMaterial:
	var m := _mat("res://toon.gdshader")
	m.set_shader_parameter("col", c)
	m.set_shader_parameter("rim", rim)
	return m


# --- World ----------------------------------------------------------------------------------

func _environment() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.16, 0.38, 0.78)
	sky_mat.sky_horizon_color = Color(0.72, 0.84, 0.95)
	sky_mat.ground_horizon_color = Color(0.72, 0.84, 0.95)
	sky_mat.ground_bottom_color = Color(0.3, 0.45, 0.3)
	sky_mat.sun_angle_max = 20.0
	var sky := Sky.new()
	sky.sky_material = sky_mat
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.4
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.fog_enabled = true
	env.fog_light_color = Color(0.72, 0.82, 0.92)
	env.fog_density = 0.0005
	env.fog_sky_affect = 0.0
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-38, -35, 0)
	sun.light_color = Color(1.0, 0.95, 0.84)
	sun.light_energy = 1.0
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 80.0
	add_child(sun)


func _hills() -> void:
	# Long rolling hills on both sides, beyond the fields, low-poly in two tones.
	var noise := FastNoiseLite.new()
	noise.seed = 4
	noise.frequency = 0.004
	for side in [-1.0, 1.0]:
		var pm := PlaneMesh.new()
		pm.size = Vector2(500, 4000)
		pm.subdivide_width = 60
		pm.subdivide_depth = 200
		var st := SurfaceTool.new()
		st.create_from(pm, 0)
		var arr := st.commit_to_arrays()
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		for i in verts.size():
			var v := verts[i]
			var x := v.x + 250.0
			var h := maxf(0.0, noise.get_noise_2d(x * side, v.z) * 0.5 + 0.5) * 70.0 * smoothstep(0.0, 160.0, x)
			verts[i] = Vector3(v.x, h - 0.05, v.z)
		arr[Mesh.ARRAY_VERTEX] = verts
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		var st2 := SurfaceTool.new()
		st2.create_from(m, 0)
		st2.generate_normals()
		var mi := MeshInstance3D.new()
		mi.mesh = st2.commit()
		mi.material_override = _toon(Color(0.3, 0.48, 0.26), 0.0)
		mi.position = Vector3(side * (FIELD + 250.0 - 2.0), 0, -1500)
		add_child(mi)


func _clouds() -> void:
	# Big cumulus heaped from spheres, far off, white lit and lilac in shade.
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var mat := _toon(Color(1.0, 1.0, 1.0), 0.0)
	for c in 9:
		var root := Node3D.new()
		root.position = Vector3(rng.randf_range(-900, 900), rng.randf_range(160, 260), rng.randf_range(-1800, -900))
		for i in 7:
			var s := MeshInstance3D.new()
			var sm := SphereMesh.new()
			var r := rng.randf_range(40, 80)
			sm.radius = r
			sm.height = r * 1.6
			s.mesh = sm
			s.material_override = mat
			s.position = Vector3(rng.randf_range(-110, 110), rng.randf_range(-20, 40), rng.randf_range(-40, 40))
			root.add_child(s)
		add_child(root)


func _rider(at: Vector3, jersey: Color, helmet: Color) -> void:
	var r := Node3D.new()
	r.position = at
	var parts := [
		[CylinderMesh.new(), Vector3(0, 1.12, 0.12), Vector3(0.34, 0.36, 0.3), jersey, Vector3(-55, 0, 0)],
		[SphereMesh.new(), Vector3(0, 1.38, -0.32), Vector3(0.24, 0.24, 0.26), Color(0.93, 0.78, 0.62), Vector3.ZERO],
		[SphereMesh.new(), Vector3(0, 1.47, -0.32), Vector3(0.28, 0.18, 0.3), helmet, Vector3.ZERO],
		[CylinderMesh.new(), Vector3(0, 0.62, 0.0), Vector3(0.26, 0.42, 0.26), Color(0.15, 0.15, 0.17), Vector3.ZERO],
	]
	for p in parts:
		var mi := MeshInstance3D.new()
		mi.mesh = p[0]
		mi.scale = p[2]
		mi.position = p[1]
		mi.rotation_degrees = p[4]
		mi.material_override = _toon(p[3], 0.3)
		r.add_child(mi)
	for z in [-0.55, 0.5]:
		var w := MeshInstance3D.new()
		var tm := TorusMesh.new()
		tm.inner_radius = 0.3
		tm.outer_radius = 0.34
		w.mesh = tm
		w.rotation_degrees = Vector3(0, 0, 90)
		w.position = Vector3(0, 0.34, z)
		w.material_override = _toon(Color(0.12, 0.12, 0.12), 0.0)
		r.add_child(w)
	riders.add_child(r)


# --- Chunks of road and fields --------------------------------------------------------------

func _update_chunks() -> void:
	var here := int(floor(dist / CHUNK))
	for i in range(here - BEHIND, here + AHEAD + 1):
		if not chunks.has(i):
			chunks[i] = _chunk(i)
	for k in chunks.keys():
		if k < here - BEHIND or k > here + AHEAD:
			chunks[k].queue_free()
			chunks.erase(k)


func _chunk(i: int) -> Node3D:
	var c := Node3D.new()
	c.position = Vector3(0, 0, -i * CHUNK)
	add_child(c)
	var ground := MeshInstance3D.new()
	var gp := PlaneMesh.new()
	gp.size = Vector2(FIELD * 2.0 + 4.0, CHUNK)
	ground.mesh = gp
	ground.material_override = ground_mat
	ground.position = Vector3(0, 0, -CHUNK * 0.5)
	c.add_child(ground)
	var road := MeshInstance3D.new()
	var rp := PlaneMesh.new()
	rp.size = Vector2(ROAD_HALF * 2.0, CHUNK)
	road.mesh = rp
	road.material_override = road_mat
	road.position = Vector3(0, 0.01, -CHUNK * 0.5)
	c.add_child(road)
	var rng := RandomNumberGenerator.new()
	rng.seed = i * 7919 + 13
	c.add_child(_grass(rng))
	# A few trees along the fields.
	for t in rng.randi_range(0, 2):
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		_tree(c, Vector3(side * rng.randf_range(6, 30), 0, -rng.randf_range(0, CHUNK)), rng)
	return c


func _grass(rng: RandomNumberGenerator) -> MultiMeshInstance3D:
	# Dense by the road, thinner out in the fields; each blade at a seeded place in the world.
	var near_n := int(2.0 * 10.0 * CHUNK * 22.0)
	var far_n := int(2.0 * (FIELD - 12.0) * CHUNK * 4.0)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = blade
	mm.instance_count = near_n + far_n
	for n in mm.instance_count:
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		var x := (ROAD_HALF + 0.2 + rng.randf() * 10.0) if n < near_n else rng.randf_range(12.0, FIELD)
		var z := -rng.randf() * CHUNK
		var h := rng.randf_range(0.35, 0.75) * (1.0 if n < near_n else 0.8)
		var b := Basis(Vector3.UP, rng.randf_range(-0.6, 0.6)).scaled(Vector3(1.0, h, 1.0))
		mm.set_instance_transform(n, Transform3D(b, Vector3(side * x, 0, z)))
		var tint := Color(1, 1, 1)
		var r := rng.randf()
		if r < 0.012:
			tint = Color(1.6, 1.5, 1.6) # white flowers
		elif r < 0.02:
			tint = Color(2.2, 0.9, 1.3) # pink
		elif r < 0.03:
			tint = Color(2.0, 1.7, 0.6) # yellow
		else:
			var k := rng.randf_range(0.85, 1.15)
			tint = Color(k, k * rng.randf_range(0.95, 1.05), k * 0.95)
		mm.set_instance_color(n, tint)
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = grass_mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


func _blade_mesh() -> ArrayMesh:
	# A tapered blade, three segments, UV.y the share of its height (0 root, 1 tip).
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var w := 0.045
	var pts: Array[Vector3] = []
	var uvs: Array[Vector2] = []
	for s in 4:
		var t := s / 3.0
		var half := w * (1.0 - t * 0.85)
		var lean := t * t * 0.12
		pts.append(Vector3(-half + lean, t, 0))
		pts.append(Vector3(half + lean, t, 0))
		uvs.append(Vector2(0, t))
		uvs.append(Vector2(1, t))
	for s in 3:
		var a := s * 2
		for idx in [a, a + 1, a + 2, a + 1, a + 3, a + 2]:
			st.set_uv(uvs[idx])
			st.set_normal(Vector3.UP)
			st.add_vertex(pts[idx])
	return st.commit()


func _tree(parent: Node3D, at: Vector3, rng: RandomNumberGenerator) -> void:
	var t := Node3D.new()
	t.position = at
	var trunk := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.18
	cm.bottom_radius = 0.28
	cm.height = 3.2
	trunk.mesh = cm
	trunk.position = Vector3(0, 1.6, 0)
	trunk.material_override = _toon(Color(0.45, 0.32, 0.22), 0.1)
	t.add_child(trunk)
	var leaf := _toon(Color(0.24, 0.5, 0.26).lerp(Color(0.4, 0.58, 0.22), rng.randf()), 0.35)
	for i in 6:
		var b := MeshInstance3D.new()
		var sm := SphereMesh.new()
		var r := rng.randf_range(1.2, 2.0)
		sm.radius = r
		sm.height = r * 1.8
		b.mesh = sm
		b.position = Vector3(rng.randf_range(-1.4, 1.4), rng.randf_range(3.6, 5.6), rng.randf_range(-1.2, 1.2))
		b.material_override = leaf
		t.add_child(b)
	parent.add_child(t)
