extends Node3D
## The grandma ride drawn by Godot, in the manner of a hand-painted animated film. See README.md.
##
## The whole valley is a closed lap built at load from baked pictures (bake.gd); during the ride
## nothing is created, loaded or freed, so a frame costs the same from start to finish.
##
## Options (after `--`): --bake paints baked/ again; --frames=N rides N frames, prints frame
## times and quits; --at=0.3 starts at that share of the lap; --cam=chase|side|front|high|low
## keeps one camera; --shots=dir saves a tour of the lap; --shot=file saves the last frame;
## --lap spreads one whole lap over those N frames; --free lifts the
## 60 frames a second cap (to see what a frame really costs); --nohud.

const CAMS := ["chase", "side", "front", "low", "high"]
const TOUR := [[0.03, "chase"], [0.075, "side"], [0.17, "chase"], [0.21, "low"], [0.30, "chase"], [0.325, "front"], [0.44, "chase"], [0.47, "side"], [0.50, "high"], [0.62, "chase"], [0.76, "chase"], [0.80, "side"], [0.91, "chase"], [0.95, "front"]]

var scenery: Scenery
var you: Rider
var her: Rider
var cam: Camera3D
var hud: Hud
var fields: Array = [] # [material, span] of each ring of grass
var drift: ShaderMaterial
var sky: MeshInstance3D

var dist := 0.0
var speed := 7.6
var gap := 4.2
var time := 0.0
var cam_kind := "chase"
var cam_fixed := false
var cam_left := 24.0
var look := Vector3.ZERO
var snap := true
var warmed := false

var opts := {}
var frame_ms := PackedFloat32Array()
var last_us := 0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		opts[a.get_slice("=", 0).trim_prefix("--")] = a.get_slice("=", 1) if "=" in a else "1"
	if opts.has("free"):
		Engine.max_fps = 0
	Course.setup()
	if opts.has("bake") or not Paint.ready():
		var b := Bake.new()
		add_child(b)
		await b.run()
		b.queue_free()
		if opts.has("bake"):
			get_tree().quit()
			return
	var t := Time.get_ticks_msec()
	Paint.load_all()
	_environment()
	scenery = Scenery.new()
	add_child(scenery)
	scenery.build()
	_grass()
	_drift()
	you = Rider.new()
	add_child(you)
	you.setup(false)
	her = Rider.new()
	add_child(her)
	her.setup(true)
	her.turn = 1.3
	hud = Hud.new()
	hud.visible = not opts.has("nohud")
	var layer := CanvasLayer.new()
	layer.add_child(hud)
	add_child(layer)
	dist = float(opts.get("at", "0.03")) * Course.length
	if opts.has("cam"):
		cam_kind = opts["cam"]
		cam_fixed = true
	cam = Camera3D.new()
	cam.near = 0.1
	cam.far = 6000.0
	add_child(cam)
	cam.make_current()
	print("loaded in %d ms, lap %.0f m" % [Time.get_ticks_msec() - t, Course.length])
	if not OS.has_feature("movie"):
		await _warm_up()
	if opts.has("shots"):
		_tour(opts["shots"])


## Shows every part of the lap once behind the title, so that no material or mesh is met for the
## first time during the ride (each first meeting would cost a long frame).
func _warm_up() -> void:
	var title := Title.new()
	hud.get_parent().add_child(title)
	var from := dist
	var kind := cam_kind
	for i in 72:
		dist = Course.length * i / 72.0
		cam_kind = CAMS[i % CAMS.size()]
		snap = true
		await get_tree().process_frame
	dist = from
	cam_kind = kind
	snap = true
	time = 0.0
	warmed = true
	if opts.has("shots"):
		title.queue_free()
	else:
		title.leave()


func _environment() -> void:
	# Colours are painted as they should look: no tone mapping, no lights, no sky lighting.
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.7, 0.86, 0.93)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var dome := SphereMesh.new()
	dome.radius = 5200.0
	dome.height = 10400.0
	dome.radial_segments = 48
	dome.rings = 24
	sky = MeshInstance3D.new()
	sky.mesh = dome
	sky.material_override = Paint.mat("sky")
	sky.sorting_offset = -9000.0 # opaque things go front to back: the sky last
	add_child(sky)


func _tuft(blades: int, wide: float, rng: RandomNumberGenerator) -> ArrayMesh:
	# A handful of tapered blades fanning from one root; UV.y goes from root (0) to tip (1).
	var v := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	for i in blades:
		var a := TAU * i / blades + rng.randf() * 0.8
		var o := Vector3(cos(a), 0, sin(a))
		var side := Vector3(-o.z, 0, o.x).rotated(Vector3.UP, rng.randf_range(-0.6, 0.6))
		var root := o * rng.randf_range(0.02, 0.16)
		var h := rng.randf_range(0.6, 1.1)
		var lean := rng.randf_range(0.12, 0.42)
		var b := v.size()
		for s in 3:
			var t := s / 2.0
			var p := root + o * lean * t * t + Vector3.UP * h * (t - 0.12 * t * t)
			var w := wide * (0.75 if s == 0 else 1.0)
			if s == 2:
				v.append(p)
				uv.append(Vector2(0.5, 1))
			else:
				v.append(p - side * w)
				v.append(p + side * w)
				uv.append(Vector2(0, t))
				uv.append(Vector2(1, t))
		idx.append_array([b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return m


func _grass() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2
	# [span of the square, tufts along a side, blades, blade width, height, inner radius]
	for ring: Array in [[30.0, 118, 6, 0.020, 0.50, 0.0], [96.0, 150, 4, 0.055, 0.56, 11.0]]:
		var n: int = ring[1]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = _tuft(ring[2], ring[3], rng)
		mm.instance_count = n * n
		var step: float = ring[0] / n
		for i in n * n:
			var p := Vector3((i % n + rng.randf()) * step, 0, (i / n + rng.randf()) * step)
			mm.set_instance_transform(i, Transform3D(Basis(Vector3.UP, rng.randf() * TAU), p))
		mm.custom_aabb = AABB(Vector3(-3000, -100, -3000), Vector3(6000, 800, 6000))
		var mat := Paint.mat("grass", {"span": ring[0], "tall": ring[4], "inner": ring[5]})
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = mat
		add_child(mi)
		fields.append([mat, ring[0]])


func _drift() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 6
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for p: Vector3 in [Vector3(-0.035, 0, 0), Vector3(0, 0.022, 0.012), Vector3(0.035, 0, 0), Vector3(-0.035, 0, 0), Vector3(0.035, 0, 0), Vector3(0, -0.022, 0.012)]:
		st.add_vertex(p)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = st.commit()
	mm.instance_count = 420
	for i in 420:
		mm.set_instance_transform(i, Transform3D(Basis(), Vector3(rng.randf() * 26.0, rng.randf() * 9.0, rng.randf() * 26.0)))
	mm.custom_aabb = AABB(Vector3(-3000, -100, -3000), Vector3(6000, 800, 6000))
	drift = Paint.mat("drift")
	var mi := MultiMeshInstance3D.new()
	mi.multimesh = mm
	mi.material_override = drift
	add_child(mi)


func _process(delta: float) -> void:
	if cam == null:
		return
	delta = minf(delta, 0.05)
	time += delta
	# A gentle race: you slow on climbs, she plays with the distance between you.
	var slope := Course.dir(dist).y
	speed = lerpf(speed, clampf(7.8 - slope * 38.0, 4.4, 12.5), 1.0 - exp(-delta * 0.6))
	dist += Course.length / float(opts["frames"]) if opts.has("lap") and warmed else speed * delta
	gap = 4.4 + sin(time * 0.11) * 1.9 + sin(time * 0.047 + 1.0) * 1.2
	you.place(dist, 0.62, delta)
	her.place(dist + gap, -0.62 + sin(time * 0.23) * 0.12, delta)
	you.pose(delta, speed, clampf(speed / 5.4, 1.0, 1.7), time)
	her.pose(delta, speed, clampf(speed / 6.4, 0.85, 1.4), time)
	_camera(delta)
	var f := -cam.global_basis.z
	var flat := Vector2(f.x, f.z).normalized()
	var here := Vector2(cam.position.x, cam.position.z)
	for g: Array in fields:
		g[0].set_shader_parameter("centre", here + flat * g[1] * 0.40)
	sky.position = cam.position
	var s := fposmod(dist / Course.length, 1.0)
	var bloom := smoothstep(0.125, 0.14, s) * (1.0 - smoothstep(0.26, 0.275, s))
	drift.set_shader_parameter("centre", cam.position + f * 10.0)
	drift.set_shader_parameter("amount", lerpf(0.10, 1.0, bloom))
	drift.set_shader_parameter("petal", Paint.k("fff3d2").lerp(Paint.k("fbd3dd"), bloom))
	for sails in scenery.spinning:
		sails.rotate_object_local(Vector3.BACK, delta * 0.5)
	hud.tell(delta, time, dist, speed, gap, slope)
	_measure()


func _camera(delta: float) -> void:
	if not cam_fixed:
		cam_left -= delta
		if cam_left <= 0.0:
			var i := (CAMS.find(cam_kind) + 1) % CAMS.size()
			cam_kind = CAMS[i]
			cam_left = 26.0 if i == 0 else 8.0
			snap = true
	var mid := dist + gap * 0.5
	var at := Vector3.ZERO
	var to := Vector3.ZERO
	var fov := 55.0
	var s := fposmod(mid / Course.length, 1.0)
	var tight := Course.within(s, Vector2(0.255, 0.395)) or Course.within(s, Course.FOREST)
	match cam_kind:
		"side": # rolling beside them, the valley behind
			at = Course.at(mid - 1.0, -4.3 if tight else -5.8) + Vector3.UP * 1.15
			to = Course.at(mid + 1.0, 0.0) + Vector3.UP * 1.35
			fov = 62.0 if tight else 52.0
		"front": # ahead of them, looking back
			at = Course.at(dist + gap + 5.4, 1.7) + Vector3.UP * 1.35
			to = Course.at(mid - 1.0, -0.1) + Vector3.UP * 1.15
			fov = 46.0
		"low": # by the wheels, the sky wide open
			at = Course.at(dist - 3.4, 2.0) + Vector3.UP * 0.62
			to = Course.at(dist + 7.0, -0.4) + Vector3.UP * 2.0
			fov = 62.0
		"high": # from a kite above the lane
			at = Course.at(dist - 13.0, 0.5 if tight else 8.5) + Vector3.UP * (3.4 if tight else 7.5)
			to = Course.at(dist + 16.0, 0.0 if tight else 5.0) + Vector3.UP * 1.0
			fov = 58.0
		_:
			at = Course.at(dist - 4.7, 1.15) + Vector3.UP * 1.95
			to = Course.at(dist + 9.0, -0.1) + Vector3.UP * 1.45
	at.y = maxf(at.y, Course.height(at.x, at.z) + 0.55)
	if snap or opts.has("lap"):
		cam.position = at
		look = to
		snap = false
	else:
		cam.position = cam.position.lerp(at, 1.0 - exp(-delta * 9.0))
		look = look.lerp(to, 1.0 - exp(-delta * 6.0))
	cam.fov = fov
	cam.look_at(look)


func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_C:
				cam_fixed = true
				cam_kind = CAMS[(CAMS.find(cam_kind) + 1) % CAMS.size()]
				snap = true
			KEY_H:
				hud.visible = not hud.visible
			KEY_ESCAPE:
				get_tree().quit()


# --- Measures and pictures ------------------------------------------------------------------

func _measure() -> void:
	if not opts.has("frames") or not warmed:
		return
	var now := Time.get_ticks_usec()
	if last_us > 0:
		frame_ms.append((now - last_us) / 1000.0)
	last_us = now
	if frame_ms.size() < int(opts["frames"]):
		return
	var s := frame_ms.slice(10)
	var mean := 0.0
	for v in s:
		mean += v
	s.sort()
	print("GPU: %s" % RenderingServer.get_video_adapter_name())
	var slow := 0
	for v in s:
		slow += 1 if v > 20.0 else 0
	print("over 20 ms: %d" % slow)
	print("frames %d  mean %.2f  p50 %.2f  p95 %.2f  p99 %.2f  max %.2f ms" % [s.size(), mean / s.size(), s[s.size() / 2], s[int(s.size() * 0.95)], s[int(s.size() * 0.99)], s[-1]])
	print("draws %d  triangles %d" % [Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME), Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)])
	if opts.has("shot"):
		get_viewport().get_texture().get_image().save_png(opts["shot"])
	set_process(false)
	get_tree().quit()


func _tour(dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(dir)
	cam_fixed = true
	for i in TOUR.size():
		dist = TOUR[i][0] * Course.length
		cam_kind = TOUR[i][1]
		snap = true
		for f in 40:
			await get_tree().process_frame
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png("%s/%02d-%s.png" % [dir, i, cam_kind])
	get_tree().quit()
