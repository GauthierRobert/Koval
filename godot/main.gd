extends Node3D
## The grandma ride drawn by Godot, in the manner of a hand-painted animated film. See README.md.
##
## The whole valley is a closed lap built at load from baked pictures (bake.gd); during the ride
## nothing is created, loaded or freed, so a frame costs the same from start to finish.
##
## Options (after `--`): --bake paints baked/ again; --frames=N rides N frames, prints frame
## times and quits; --at=0.3 starts at that share of the lap; --cam=chase|side|front|high|low
## keeps one camera; --shots=dir saves a tour of the lap; --shot=file saves the last frame;
## --try plays the interface with real key and mouse events and checks what happens; --map measures
## with the map open; --ui=dir saves every screen of the interface;
## --stops=0.12,0.23 gives --shots other places to stop at; --found=N opens the notebook with N stamps;
## --lap spreads one whole lap over those N frames; --free lifts the
## 60 frames a second cap (to see what a frame really costs); --nohud.

const CAMS := ["chase", "side", "front", "low", "high"]
const TOUR := [[0.03, "chase"], [0.085, "high"], [0.155, "chase"], [0.19, "low"], [0.25, "chase"], [0.285, "front"], [0.36, "chase"], [0.40, "side"], [0.44, "high"], [0.52, "chase"], [0.635, "chase"], [0.685, "high"], [0.735, "high"], [0.79, "side"], [0.87, "chase"], [0.95, "front"]]

# The light of each country: [stretch of the lap, tint].
const MOODS := [[Course.MEADOW, Vector3(1.02, 1.01, 0.97)], [Course.BLOSSOM, Vector3(1.05, 0.98, 1.00)], [Course.VILLAGE, Vector3(1.03, 1.00, 0.95)], [Course.SHORE, Vector3(0.96, 1.01, 1.05)], [Course.FOREST, Vector3(0.90, 1.02, 0.95)], [Course.WHEAT, Vector3(1.07, 1.00, 0.88)], [Course.LAVENDER, Vector3(1.01, 0.97, 1.05)]]

var scenery: Scenery
var you: Rider
var her: Rider
var cam: Camera3D
var hud: Hud
var map: MapScreen
var title: Menu
var pause: Menu
var cover: ColorRect
var mode := "ride" # title, ride, map, pause
var map_back := "ride" # where closing the map leads
var meadows: Array[Node3D] = [] # hidden from the map, where no blade shows
var road_pose := Transform3D.IDENTITY
var road_fov := 55.0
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
var eye := Vector3.ZERO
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
		await b.run(opts.get("bake", "") == "world")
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
	Ui.ready()
	await Ui.portraits(self)
	Places.read()
	if opts.has("found") or opts.has("shots") or opts.has("ui") or opts.has("try") or opts.has("frames"):
		Places.keep = false
		Places.found.clear()
		for i in int(opts.get("found", "5")):
			Places.found[Places.ALL[i].stamp] = true
	hud = Hud.new()
	hud.visible = not opts.has("nohud")
	var layer := CanvasLayer.new()
	layer.add_child(hud)
	add_child(layer)
	_screens(layer)
	dist = float(opts.get("at", "0.03")) * Course.length
	if opts.has("cam"):
		cam_kind = opts["cam"]
		cam_fixed = true
	cam = Camera3D.new()
	cam.near = 0.1
	cam.far = 6000.0
	add_child(cam)
	cam.make_current()
	map.cam = cam
	print("loaded in %d ms, lap %.0f m" % [Time.get_ticks_msec() - t, Course.length])
	if not OS.has_feature("movie"):
		await _warm_up()
	if opts.has("shots"):
		_tour(opts["shots"])
	elif opts.has("film"):
		_film()
	elif opts.has("try"):
		_try()
	elif opts.has("map"):
		_to("map")
	elif opts.has("ui"):
		_ui_tour(opts["ui"])
	elif not opts.has("frames") and not opts.has("at") and not OS.has_feature("movie"):
		_to("title")


func _screens(layer: CanvasLayer) -> void:
	map = MapScreen.new()
	layer.add_child(map)
	map.setup(scenery)
	map.leave.connect(func() -> void:
		map.close()
		if map_back == "title":
			_to("title"))
	map.travel.connect(func(share: float) -> void:
		dist = share * Course.length
		hud.place = -1
		cam_kind = "chase"
		cam_left = 26.0
		snap = true
		map_back = "ride"
		map.close())
	title = Menu.new()
	layer.add_child(title)
	title.setup("En route\navec Mamie", "Prototype Godot. Les données de la séance sont simulées.", [["ride", "Partir en balade"], ["map", "Ouvrir la carte"], ["quit", "Quitter"]], true)
	pause = Menu.new()
	layer.add_child(pause)
	pause.setup("Pause", "Mamie souffle un peu. Elle dit que non.", [["resume", "Reprendre"], ["map", "Ouvrir la carte"], ["title", "Retour à l'accueil"], ["quit", "Quitter"]], false)
	for m: Menu in [title, pause]:
		m.chosen.connect(_choose)
	cover = ColorRect.new()
	cover.color = Ui.INK
	cover.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	cover.draw.connect(func() -> void:
		var s := cover.get_viewport_rect().size
		Ui.text(cover, Vector2(0, s.y * 0.52), "Mamie gonfle les pneus…", 34, Ui.WHITE, Ui.serif, HORIZONTAL_ALIGNMENT_CENTER, s.x))
	cover.visible = false
	layer.add_child(cover)


func _choose(what: String) -> void:
	match what:
		"ride":
			hud.clock = 0.0
			cam_kind = "chase"
			cam_left = 26.0
			snap = true
			_to("ride")
		"resume":
			_to("ride")
		"map":
			map_back = mode if mode == "title" else "ride"
			_to("map")
		"title":
			_to("title")
		"quit":
			get_tree().quit()


func _to(what: String) -> void:
	mode = what
	title.visible = false
	pause.visible = false
	match what:
		"title":
			title.open()
		"pause":
			pause.open()
		"map":
			map.open()
	if what == "title":
		cam_kind = "title"
		cam_left = 1e9
		if not Course.within(fposmod(dist / Course.length, 1.0), Vector2(0.34, 0.44)):
			dist = 0.345 * Course.length
		snap = true


## Shows every part of the lap once behind the title, so that no material or mesh is met for the
## first time during the ride (each first meeting would cost a long frame).
func _warm_up() -> void:
	cover.visible = true
	var from := dist
	var kind := cam_kind
	for i in 72:
		dist = Course.length * i / 72.0
		cam_kind = CAMS[i % CAMS.size()]
		snap = true
		await get_tree().process_frame
	for i in 10: # and both pages of the map
		if i == 0:
			map.open()
		map.lift = 1.0
		map.page = "valley" if i < 5 else "world"
		await get_tree().process_frame
	map.close(true)
	await get_tree().process_frame
	dist = from
	cam_kind = kind
	snap = true
	time = 0.0
	warmed = true
	hud.awake = true
	hud.clock = 0.0
	hud.card_t = 99.0
	hud.place = Places.here(fposmod(dist / Course.length, 1.0))
	if opts.has("shots") or opts.has("ui"):
		cover.visible = false
	else:
		var t := create_tween()
		t.tween_property(cover, "modulate:a", 0.0, 0.8)
		t.tween_callback(cover.hide)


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
		meadows.append(mi)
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
	if mode == "pause":
		hud.visible = false
		_measure()
		return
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
	if map.visible:
		map.you_at = dist
		map.her_at = dist + gap
		road_pose = cam.global_transform
		road_fov = cam.fov
		if map.step(delta, road_pose, road_fov) and mode == "map":
			mode = "ride"
	var up := map.visible and map.lift > 0.35
	for g in meadows:
		g.visible = not up
	hud.visible = warmed and mode == "ride" and not map.visible and not opts.has("nohud")
	var f := -cam.global_basis.z
	var flat := Vector2(f.x, f.z).normalized()
	var here := Vector2(cam.position.x, cam.position.z)
	for g: Array in fields:
		g[0].set_shader_parameter("centre", here + flat * g[1] * 0.40)
	sky.position = cam.position
	var s := fposmod(dist / Course.length, 1.0)
	var bloom := Course.band(s, Course.BLOSSOM, 0.025)
	var golden := Course.band(s, Course.WHEAT, 0.030)
	var lilac := Course.band(s, Course.LAVENDER, 0.030)
	# The light turns slowly from one country to the next.
	var tone := Vector3.ZERO
	var all := 0.001
	for m: Array in MOODS:
		var k := Course.band(s, m[0], 0.038)
		tone += m[1] * k
		all += k
	tone = (tone + Vector3.ONE * 0.001) / all
	RenderingServer.global_shader_parameter_set("mood", tone.lerp(Vector3.ONE, map.lift if map.visible else 0.0))
	drift.set_shader_parameter("centre", cam.position + f * 10.0)
	drift.set_shader_parameter("amount", clampf(0.10 + bloom * 0.9 + golden * 0.18 + lilac * 0.14, 0.0, 1.0))
	drift.set_shader_parameter("petal", Paint.k("fff3d2").lerp(Paint.k("f2cf7c"), golden * 0.8).lerp(Paint.k("d9c4f0"), lilac * 0.8).lerp(Paint.k("fbd3dd"), bloom))
	for sails in scenery.spinning:
		sails.rotate_object_local(Vector3.BACK, delta * 0.5)
	if mode != "title":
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
	var tight := Course.within(s, Vector2(0.228, 0.32)) or Course.within(s, Course.FOREST)
	match cam_kind:
		"title": # the lake behind them, room for the words on the left
			at = Course.at(mid + 1.7, -6.6) + Vector3.UP * 1.25
			to = Course.at(mid + 3.3, 0.0) + Vector3.UP * 1.75
			fov = 62.0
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
		eye = at
		look = to
		snap = false
	else:
		eye = eye.lerp(at, 1.0 - exp(-delta * 9.0))
		look = look.lerp(to, 1.0 - exp(-delta * 6.0))
	cam.position = eye
	cam.fov = fov
	cam.look_at(look)


func _input(e: InputEvent) -> void:
	if not (e is InputEventKey and e.pressed) or cam == null or (cover.visible and cover.modulate.a > 0.5):
		return
	get_viewport().set_input_as_handled()
	match mode:
		"title":
			title.key(e.keycode)
		"pause":
			if e.keycode == KEY_ESCAPE:
				_to("ride")
			else:
				pause.key(e.keycode)
		"map":
			map.key(e.keycode)
		"ride":
			match e.keycode:
				KEY_C:
					cam_fixed = true
					cam_kind = CAMS[(CAMS.find(cam_kind) + 1) % CAMS.size()]
					snap = true
				KEY_H:
					if opts.has("nohud"):
						opts.erase("nohud")
					else:
						opts["nohud"] = "1"
				KEY_M, KEY_TAB:
					map_back = "ride"
					_to("map")
				KEY_ESCAPE, KEY_P:
					_to("pause")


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
	var when := []
	for i in frame_ms.size():
		if i >= 10 and frame_ms[i] > 20.0:
			when.append(i)
	print("over 20 ms: %d %s" % [slow, when.slice(0, 12)])
	print("frames %d  mean %.2f  p50 %.2f  p95 %.2f  p99 %.2f  max %.2f ms" % [s.size(), mean / s.size(), s[s.size() / 2], s[int(s.size() * 0.95)], s[int(s.size() * 0.99)], s[-1]])
	print("draws %d  triangles %d" % [Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME), Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)])
	if opts.has("shot"):
		get_viewport().get_texture().get_image().save_png(opts["shot"])
	set_process(false)
	get_tree().quit()


func _tour(dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(dir)
	cam_fixed = true
	var stops := TOUR.duplicate()
	if opts.has("stops"):
		stops = []
		for s: String in opts["stops"].split(","):
			stops.append([float(s), opts.get("cam", "chase")])
	for i in stops.size():
		dist = stops[i][0] * Course.length
		cam_kind = stops[i][1]
		snap = true
		for f in 40:
			await get_tree().process_frame
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png("%s/%02d-%s.png" % [dir, i, cam_kind])
	get_tree().quit()


func _shoot(dir: String, name: String, frames: int) -> void:
	for f in frames:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir, name])


func _ui_tour(dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(dir)
	dist = 0.385 * Course.length
	_to("title")
	await _shoot(dir, "1-title", 90)
	_choose("ride")
	cam_fixed = true
	hud.clock = 260.0
	time = 7.0
	dist = 0.522 * Course.length
	hud.place = -1
	snap = true
	await _shoot(dir, "2-ride", 100)
	await _shoot(dir, "3-ride", 420)
	_to("pause")
	await _shoot(dir, "4-pause", 60)
	_to("map")
	await _shoot(dir, "5a-lift", 40)
	await _shoot(dir, "5-valley", 130)
	map.pick_place(3)
	await _shoot(dir, "6-place", 80)
	map.pick_place(6)
	await _shoot(dir, "7-unknown", 80)
	map.turn_page("world")
	map.region = -1
	await _shoot(dir, "8-world", 90)
	map.pick_region(13)
	await _shoot(dir, "9-region", 90)
	get_tree().quit()


func _press(code: Key) -> void:
	var e := InputEventKey.new()
	e.keycode = code
	e.pressed = true
	Input.parse_input_event(e)
	await get_tree().create_timer(0.1).timeout


func _tap(at: Vector2, button := MOUSE_BUTTON_LEFT) -> void:
	for down: bool in [true, false]:
		var e := InputEventMouseButton.new()
		e.button_index = button
		e.pressed = down
		e.position = get_viewport().get_screen_transform() * at
		e.global_position = e.position
		Input.parse_input_event(e)
		await get_tree().process_frame
	await get_tree().create_timer(0.1).timeout


func _try() -> void:
	var fails := [0]
	var check := func(what: String, ok: bool) -> void:
		print("  %s %s" % ["ok  " if ok else "FAIL", what])
		fails[0] += 0 if ok else 1
	_to("title")
	await get_tree().create_timer(1.2).timeout
	await _press(KEY_DOWN)
	check.call("down picks the map in the title", title.at == 1)
	await _press(KEY_ENTER)
	check.call("enter opens the map", mode == "map" and map.visible)
	await get_tree().create_timer(1.6).timeout
	await _press(KEY_ESCAPE)
	await get_tree().create_timer(1.0).timeout
	check.call("escape goes back to the title", mode == "title" and title.visible and not map.visible)
	await _tap(title._row(0).get_center())
	check.call("a click starts the ride", mode == "ride" and hud.visible)
	await _press(KEY_ESCAPE)
	var still := dist
	await get_tree().create_timer(0.4).timeout
	check.call("escape pauses, and the ride stops", mode == "pause" and is_equal_approx(still, dist))
	await _press(KEY_ESCAPE)
	await _press(KEY_M)
	await get_tree().create_timer(1.6).timeout
	check.call("the ride goes on under the map", mode == "map" and dist > still)
	await _tap(get_viewport().get_visible_rect().size * 0.5, MOUSE_BUTTON_WHEEL_UP)
	check.call("the wheel comes closer", map.want_far < 1330.0)
	await _tap(map._book_spot(3))
	await get_tree().create_timer(1.0).timeout
	check.call("a click on a stamp shows its place", map.place == 3)
	await _press(KEY_TAB)
	await get_tree().create_timer(0.8).timeout
	check.call("tab turns to the world", map.page == "world")
	await _tap(map._on_screen(WorldMap.by_id["volcano"].mid, 0.0))
	check.call("a click picks a region", map.region >= 0 and WorldMap.regions[map.region].id == "volcano")
	await _press(KEY_TAB)
	await _tap(map._book_spot(1))
	await get_tree().create_timer(1.0).timeout
	await _tap(map._go_box().get_center())
	await get_tree().create_timer(1.2).timeout
	var s := fposmod(dist / Course.length, 1.0)
	check.call("the button starts from that place", mode == "ride" and not map.visible and absf(s - Places.ALL[1].at) < 0.035)
	map_back = "ride"
	await _press(KEY_M)
	await get_tree().create_timer(1.4).timeout
	map.pick_place(7)
	await _press(KEY_ENTER)
	check.call("a place not found yet cannot be started from", mode == "map")
	print("%d failed" % fails[0])
	get_tree().quit()


## For --write-movie: a few seconds of every screen.
func _film() -> void:
	Places.keep = false
	Places.found.clear()
	for i in 5:
		Places.found[Places.ALL[i].stamp] = true
	hud.awake = true
	warmed = true
	dist = 0.35 * Course.length
	_to("title")
	await get_tree().create_timer(2.6).timeout
	_choose("ride")
	cam_fixed = true
	hud.clock = 240.0
	time = 4.0
	dist = 0.655 * Course.length
	hud.place = -1
	await get_tree().create_timer(5.0).timeout
	_to("map")
	await get_tree().create_timer(3.2).timeout
	map.pick_place(3)
	await get_tree().create_timer(2.0).timeout
	map.turn_page("world")
	await get_tree().create_timer(2.2).timeout
	map.pick_region(15)
	await get_tree().create_timer(2.4).timeout
	map.pick_region(9)
	await get_tree().create_timer(2.4).timeout
	get_tree().quit()
