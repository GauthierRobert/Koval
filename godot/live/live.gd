extends Node3D
## The ride as the Koval app plays it: the app (TypeScript) owns the road, the race, the workout
## and the numbers; this draws them. Messages come through `window.koval` (see web/bridge.js):
## a stretch of road, the state of the ride a few times a second, settings, a photo.
##
## Without a browser it rides a recorded stretch by itself, to work on the picture:
##   godot --path . res://live/live.tscn -- --course=C:/…/alpine.json [--at=800] [--hour=golden]
##     [--shots=dir --stops=200,900] [--frames=N --free] [--rain]
##     [--near=30 [--her] [--away=2.6] [--outfits=7]]: a close look at a rider, 30 degrees off straight behind
##     [--wonder=airship [--age=12] [--side=-1]]: a visitor, so many seconds into its visit; [--slots]: where the others stand;
##     [--look=6,30]: a close look at the nearest, at a height of 6 m from 30 m

var scene: LiveScene
var cam: Camera3D
var you: Rider
var her: Rider
var ghost: Rider
var web: Object # window.koval, in a browser
var bubble: Label
var banner: Node3D
var banner_label := ""

var state := {}
var dist := 0.0 # what is drawn: carried on from the last report
var speed := 0.0
var lead := 4.0
var time := 0.0
var lean := 0.0
var back := 6.0
var preparing := 0 # which preparation runs; 0: none, the ride is on
var asked := 0
var fps_cap := 60
var gaze := 0.0 # the camera looks up at who passes, 0..1
var shown := true
var events := {} # id -> Node3D
var calm := 0.0 # the camera draws back to let the country be seen, 0..1
var calm_due := 38.0
var calm_for := 0.0
var gust := 0.0 # a gust passes, 0..1
var gust_due := 14.0
var gust_for := 0.0
var wave_due := 24.0
var wave_for := 0.0
var dare_due := 11.0
var dare_for := 0.0

var opts := {}
var frame_ms := PackedFloat32Array()
var last_us := 0
var perf := false
var second := [0.0, 0, 0.0, 0.0, 0.0] # time, frames, longest, work, longest work
var hitches := 0.0 # long frames of the last second or so
var rested := 0.0 # seconds since a pause: frames are slow there on purpose
var slow := 0.0 # how far frames run late, smoothed (ms)
var target_ms := 16.7
var scale_3d := 1.0
var most_pixels := 1.6e6


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		opts[a.get_slice("=", 0).trim_prefix("--")] = a.get_slice("=", 1) if "=" in a else "1"
	get_viewport().msaa_3d = Viewport.MSAA_8X # halves what still shimmers; given up first (see _pace)
	if opts.has("ssaa"): # --ssaa=2: four times the pixels, to know what the picture ought to be
		get_viewport().scaling_3d_scale = float(opts.ssaa)
	if opts.has("free"):
		Engine.max_fps = 0
	Paint.load_live()
	Ui.ready()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("9fb4bd")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_DISABLED
	env.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	scene = LiveScene.new()
	add_child(scene)
	scene.ready_casts()
	scene.wonders.seen = func(kind: String) -> void: _tell({"type": "wonder", "kind": kind})
	cam = Camera3D.new()
	cam.near = 0.12
	cam.far = 6000.0
	cam.cull_mask = 1
	add_child(cam)
	cam.make_current()
	Rider.kit = scene.mat
	var t := Time.get_ticks_msec()
	you = Rider.new()
	add_child(you)
	you.setup(false)
	her = Rider.new()
	add_child(her)
	her.setup(true)
	her.turn = 1.3
	ghost = Rider.new()
	add_child(ghost)
	ghost.setup(false)
	ghost.fade()
	ghost.visible = false
	if opts.has("frames") or opts.has("shots"):
		print("riders made in %d ms" % (Time.get_ticks_msec() - t))
	var layer := CanvasLayer.new()
	add_child(layer)
	bubble = Label.new()
	bubble.add_theme_font_override("font", Ui.serif_plain)
	bubble.add_theme_font_size_override("font_size", 19)
	bubble.add_theme_color_override("font_color", Ui.WHITE)
	bubble.add_theme_color_override("font_outline_color", Color(Ui.INK, 0.85))
	bubble.add_theme_constant_override("outline_size", 9)
	bubble.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bubble.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bubble.visible = false
	layer.add_child(bubble)
	if OS.has_feature("web"):
		web = JavaScriptBridge.get_interface("koval")
		_tell({"type": "awake"})
	elif opts.has("course"):
		_alone()


# --- The app's messages ---------------------------------------------------------------------

func _tell(m: Dictionary) -> void:
	if web:
		web.tell(JSON.stringify(m))


func _listen() -> void:
	while true:
		var raw: Variant = web.take()
		if raw == null or str(raw) == "":
			return
		var m: Variant = JSON.parse_string(str(raw))
		if m is Dictionary:
			_take(m)


func _take(m: Dictionary) -> void:
	match m.type:
		"course":
			if scene.road == null or scene.road.id != m.course.id:
				_prepare(m.course, float(m.get("at", 0.0)))
			else:
				scene.set_course(m.course, dist)
		"state":
			state = m.state
			if absf(float(state.riderD) - dist) > 30.0:
				dist = float(state.riderD)
		"settings":
			var s: Dictionary = m.settings
			scene.hour = s.get("ambiance", "day")
			target_ms = 1000.0 / maxf(float(s.get("maxFps", 60)), 5.0)
			fps_cap = int(s.get("maxFps", 60))
			most_pixels = float(s.get("pixels", 1.6e6))
			you.dress(0)
			her.dress(int(s.get("outfits", 0)))
			perf = bool(s.get("perf", false))
			shown = bool(s.get("visible", true))
			if preparing == 0:
				Engine.max_fps = fps_cap
				RenderingServer.render_loop_enabled = shown
		"capture":
			_capture(int(m.id))


const LETTERS := "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 .,;:!?’«»()-…% ÀÂÇÉÈÊËÎÏÔÙÛÜŒ àâçéèêëîïôùûüœ"
const TURN_US := 30000 # work between two frames while the loading screen is up


## Makes ready all that a ride can meet, behind the app's loading screen: every shape of the world,
## then the country around the start, then each of them drawn once. A little at a time, telling
## how far it is, so that the screen keeps living.
func _prepare(course: Dictionary, at: float) -> void:
	asked += 1
	var mine := asked
	preparing = mine
	Engine.max_fps = 0
	RenderingServer.render_loop_enabled = false
	dist = at
	lead = 4.0
	var t := Time.get_ticks_usec()
	var began := t
	var todo := LiveScene.shapes()
	for i in todo.size():
		todo[i].call()
		if Time.get_ticks_usec() - t > TURN_US:
			_tell({"type": "progress", "step": "world", "done": float(i) / todo.size()})
			await get_tree().process_frame
			if mine != preparing:
				return
			t = Time.get_ticks_usec()
	_note("shapes", began)
	scene.set_course(course, at)
	while not scene.settled():
		scene.tend(at, TURN_US)
		_tell({"type": "progress", "step": "road", "done": scene.built()})
		await get_tree().process_frame
		if mine != preparing:
			return
	_note("country", began)
	RenderingServer.render_loop_enabled = true
	her.boost(true)
	var told := state
	state = _cruise()
	# Her words and a banner too: every letter, so that none is drawn for the first time on the road.
	state["speech"] = LETTERS
	state["banner"] = {"ahead": 14.0, "label": LETTERS.substr(0, 26), "paint": "0123456789 %→"}
	# Twice: a little smaller with four samples an edge, as the ride may fall back to (see `_pace`),
	# then as it starts. A graphics card prepares its programs for each.
	var parts := LiveScene.REHEARSALS
	for i in parts * 2 + 3:
		get_viewport().msaa_3d = Viewport.MSAA_4X if i < parts else Viewport.MSAA_8X
		get_viewport().scaling_3d_scale = scale_3d * 0.9 if i < parts else scale_3d
		_follow(0.016)
		ghost.visible = true
		_place(ghost, dist + 6.0, 1.9, 0.016)
		if i < parts * 2:
			scene.rehearse(cam.position - cam.global_basis.z * 6.0, i % parts)
		else:
			scene.rehearsed()
			state = _cruise()
		_tell({"type": "progress", "step": "light", "done": float(i) / (parts * 2 + 3)})
		await RenderingServer.frame_post_draw
		if mine != preparing:
			return
	_note("rehearsal", began)
	her.boost(false)
	ghost.visible = false
	state = told
	dist = at
	preparing = 0
	Engine.max_fps = fps_cap
	RenderingServer.render_loop_enabled = shown
	_tell({"type": "drawn"})


func _note(what: String, since: int) -> void:
	if perf or not web:
		print("%s ready after %d ms" % [what, (Time.get_ticks_usec() - since) / 1000])


func _capture(id: int) -> void:
	rested = 0.0 # taking a picture holds a few frames up
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	_tell({"type": "capture", "id": id, "data": Marshalls.raw_to_base64(img.save_jpg_to_buffer(0.92))})


# --- Each frame -----------------------------------------------------------------------------

func _process(delta: float) -> void:
	if web:
		_listen()
	if scene == null or scene.road == null or preparing > 0 or not shown:
		return
	delta = minf(delta, 0.1)
	time += delta
	if state.is_empty():
		state = _cruise()
		if not opts.has("still"):
			dist += float(state.speed) * delta
			state.riderD = dist
		_follow(delta)
		state = {}
	else:
		_follow(delta)
	_pace(delta)
	_tell_perf(delta)
	_measure()


## A quiet ride, when nobody tells how it goes.
func _cruise() -> Dictionary:
	return {"riderD": dist, "speed": 7.8, "grandmaLead": 4.0 + sin(time * 0.2) * 1.6, "leadRate": 0.0, "cadence": 84.0, "paused": false}


func _follow(delta: float) -> void:
	# The ride goes on at its speed between two reports, and slides onto each new one.
	speed = lerpf(speed, float(state.speed), 1.0 - exp(-delta * 4.0))
	state.riderD = float(state.riderD) + (float(state.speed) * delta if web else 0.0)
	dist = lerpf(dist + speed * delta if web else dist, float(state.riderD), 1.0 - exp(-delta * 3.0))
	state.grandmaLead = float(state.grandmaLead) + float(state.get("leadRate", 0.0)) * delta
	lead = lerpf(lead, float(state.grandmaLead), 1.0 - exp(-delta * 4.0))
	if opts.has("rain") and opts.has("shots"):
		scene.rain = 1.0
	scene.rain = move_toward(scene.rain, 1.0 if _on("rain") or opts.has("rain") else 0.0, delta * 0.3)
	scene.tend(dist, 1800)
	scene.light(dist)
	_breathe(delta)
	_riders(delta)
	_camera(delta)
	scene.look(cam, dist)
	_events()
	_speech()
	_gantry()


## What nothing in the ride asks for, and that makes it a place: a gust now and then that lays
## the grass and sends grandma's hand to her hat, a wave over her shoulder, and long quiet
## moments when the camera rises and leaves the riders small in the land.
func _breathe(delta: float) -> void:
	gust_due -= delta
	gust_for -= delta
	if gust_due <= 0.0:
		gust_for = randf_range(4.0, 7.0)
		gust_due = randf_range(28.0, 55.0)
		_tell({"type": "gust", "seconds": gust_for})
	gust = move_toward(gust, 1.0 if gust_for > 0.0 or opts.has("gust") else 0.0, delta * 0.7)
	scene.gust = gust
	if opts.has("birds"):
		scene.flock_due = minf(scene.flock_due, 0.6) if scene.flock_age > 7.0 else 9.0
	scene.start_birds(dist, delta)
	var busy: bool = bubble.visible or state.get("banner") != null or bool(state.get("boosting", false)) or bool(state.get("paused", false)) or not events.is_empty()
	wave_due -= delta
	wave_for -= delta
	if wave_due <= 0.0 and gust < 0.1 and lead > 1.0 and lead < 22.0:
		wave_for = 3.4
		wave_due = randf_range(45.0, 90.0)
	dare_due -= delta
	dare_for -= delta
	if dare_due <= 0.0 and wave_for <= 0.0 and lead > 0.5 and lead < 22.0:
		dare_for = 2.2
		dare_due = randf_range(18.0, 40.0)
	var flying := bool(state.get("boosting", false)) or opts.has("boost")
	her.braces = move_toward(her.braces, 1.0 if flying or gust > 0.45 else 0.0, delta * 1.8)
	her.climbs = flying or opts.has("stand")
	her.waves = move_toward(her.waves, 1.0 if wave_for > 0.0 and not flying or opts.has("wave") else 0.0, delta * 2.0)
	her.dares = move_toward(her.dares, 1.0 if dare_for > 0.0 and not flying or opts.has("dare") else 0.0, delta * 2.4)
	her.gust = gust
	you.gust = gust * 0.5
	var rise := (scene.road.at(dist + 12.0).y - scene.road.at(dist - 4.0).y) / 16.0
	you.climbs = opts.has("stand") or rise > 0.055 and sin(time * 0.16) > 0.25
	calm_due -= delta
	calm_for -= delta
	var here := scene.road.at(dist)
	var open := scene.land.tunnel(here.x, here.z) < 0.02 and scene.land.town(here.x, here.z) < 0.4 and scene.land.wooded(here.x, here.z) < 0.35 and lead > -3.0 and lead < 16.0
	if calm_due <= 0.0 and open and not busy:
		calm_for = randf_range(11.0, 16.0)
		calm_due = randf_range(65.0, 110.0)
	if busy or not open:
		calm_for = minf(calm_for, 0.0)
	if opts.has("wonder") and scene.wonders.visit == "":
		scene.wonders.start(opts.wonder, dist, float(opts.get("age", "0")), float(opts.get("side", "0")))
	scene.wonders.waiting = preparing > 0 or bool(state.get("paused", false))
	scene.wonders.follow(dist, delta, busy or calm_for > 0.0, scene.dark)
	var guest := scene.wonders.visit
	var up: bool = guest in ["airship", "whales"] and scene.wonders.visit_age > 5.0 and scene.wonders.visit_age < Wonders.LASTS[guest] * 0.72
	if up and open and not busy: # room to look at it
		calm_for = maxf(calm_for, 1.0)
	gaze = move_toward(gaze, 1.0 if up else 0.0, delta * 0.22)
	calm = move_toward(calm, 1.0 if calm_for > 0.0 or opts.has("calm") else 0.0, delta * (0.24 if calm_for > 0.0 else 0.34))


func _riders(delta: float) -> void:
	var beat: float = float(state.get("cadence", 0.0)) / 60.0
	if beat <= 0.0 and speed > 1.0:
		beat = clampf(speed / 5.4, 0.9, 1.7)
	_place(you, dist, 0.70, delta)
	you.pose(delta, speed, beat if speed > 0.3 else 0.0, time)
	var near: bool = absf(lead) < 420.0
	her.visible = near
	if near:
		_place(her, dist + lead, -0.75, delta)
		her.pose(delta, speed, clampf(speed / 6.4, 0.7, 1.5) if speed > 0.3 else 0.0, time)
		her.boost(bool(state.get("boosting", false)) or opts.has("boost"))
	var g: Variant = state.get("ghostGap")
	ghost.visible = g != null and absf(float(g)) < 250.0
	if ghost.visible:
		_place(ghost, dist + float(g), 1.9, delta)
		ghost.pose(delta, speed, beat, time)


func _place(r: Rider, d: float, lat: float, delta: float) -> void:
	var road := scene.road
	var p := road.side(d, lat)
	var f := road.dir(d)
	var bend := road.dir(d + 8.0).signed_angle_to(f, Vector3.UP)
	var tunnel := scene.land.tunnel(p.x, p.z)
	var w := scene.land.wooded(p.x - 4.0, p.z + 4.0) + scene.land.wooded(p.x + 4.0, p.z + 4.0)
	var dapple := smoothstep(0.35, 0.7, scene.land.fine.get_noise_2d(p.x * 4.0, p.z * 4.0) * 0.5 + 0.5)
	var lamp := fposmod(d, 20.0)
	lamp = minf(lamp, 20.0 - lamp)
	var light := tunnel * 0.55 * exp(-lamp * lamp / 26.0) + (1.0 - tunnel) * lerpf(1.0, dapple * 0.7, clampf(w * 0.6, 0.0, 0.85))
	r.stand(p + Vector3.UP * 0.06, f, clampf(bend * 0.7, -0.22, 0.22), light, delta)


func _camera(delta: float) -> void:
	var road := scene.road
	# Behind the rider, backing off to keep grandma in the picture when she drops back.
	var want := 5.4 + clampf(-lead, 0.0, 7.0)
	back = lerpf(back, want, 1.0 - exp(-delta * 1.2))
	var far := smoothstep(0.0, 1.0, calm)
	var from := road.side(dist - back - 6.5 * far, 0.95 + 3.4 * far)
	var under := road.at(dist)
	from.y = clampf(from.y + 1.95, under.y + 1.15, under.y + 2.9) + 4.6 * far
	if scene.land.tunnel(from.x, from.z) < 0.02:
		from.y = maxf(from.y, scene.land.height(from.x, from.z) + 0.6)
	var to := road.side(dist + 13.0, 0.0)
	to.y = lerpf(under.y + 1.25, to.y + 1.25, 0.72) + 3.0 * far
	to.y += 5.2 * smoothstep(0.0, 1.0, gaze)
	from += Vector3(sin(time * 0.7), sin(time * 0.53) * 0.6, 0) * 0.018 # a breath of the hand
	if opts.has("near"): # --near=<degrees>: a close look at the riders
		var who := her if opts.has("her") else you
		to = who.position + Vector3.UP * 0.85
		from = to + road.dir(dist).rotated(Vector3.UP, deg_to_rad(float(opts.near) + 180.0)) * float(opts.get("away", "2.6")) + Vector3.UP * 0.5
	if opts.has("look"): # --look=<height>,<distance>: a close look at the nearest wonder, from the road's side
		var o: PackedStringArray = str(opts.look).split(",")
		var it := scene.wonders.nearest(dist)
		if it:
			to = it.global_position + Vector3.UP * float(o[0])
			from = to + ((road.at(dist) - to) * Vector3(1, 0, 1)).normalized() * float(o[1]) + Vector3.UP * float(o[1]) * 0.10
			from.y = maxf(from.y, scene.land.height(from.x, from.z) + 0.5)
	cam.position = from
	cam.look_at(to)
	cam.fov = 56.0 if get_viewport().get_visible_rect().size.aspect() > 1.0 else 74.0


func _on(kind: String) -> bool:
	for e: Dictionary in state.get("events", []):
		if e.kind == kind:
			return true
	return false


## The road's little events: animals crossing, people cheering. [mesh, how many, crossing?]
const CAST := {"cows": ["cow", 5, true], "sheep": ["sheep", 14, true], "highlandCows": ["highlandcow", 4, true], "geese": ["geese", 9, true], "elephants": ["elephant", 3, true], "camels": ["camel", 5, true], "penguins": ["penguin", 12, true], "marmots": ["marmot", 6, false], "spectators": ["fan", 22, false], "iceCream": ["cart", 1, false], "tractor": ["tractor", 1, false], "cat": ["cat", 1, true], "seagull": ["seagull", 6, false], "fish": ["fish", 26, true], "balloon": ["balloon", 1, false]}


func _events() -> void:
	var on := {}
	for e: Dictionary in state.get("events", []):
		if not CAST.has(e.kind):
			continue
		var id: int = int(e.id)
		on[id] = true
		if not events.has(id):
			events[id] = _gather(e.kind, id, dist + 46.0)
		var n: Node3D = events[id]
		var t := float(e.progress)
		var c: Array = CAST[e.kind]
		for i in n.get_child_count():
			var a: Node3D = n.get_child(i)
			var at: float = a.get_meta("at")
			var lat: float = a.get_meta("lat")
			if c[2]: # over the road from one side to the other
				lat = lerpf(-11.0, 13.0, clampf(t * 1.5 - 0.25 + lat * 0.012, 0.0, 1.0)) + lat * 0.35
			var p := scene.road.side(at, lat)
			var hop := absf(sin(time * 5.0 + i * 1.7)) * (0.05 if c[2] else (0.16 if e.kind == "spectators" else 0.0))
			var lift := 14.0 + sin(time * 0.4) if e.kind == "balloon" else (1.6 + sin(time * 1.3 + i) * 0.8 if e.kind == "fish" else hop)
			a.position = Vector3(p.x, (scene.land.height(p.x, p.z) if absf(lat) > 4.0 else p.y) + lift, p.z)
	for id: int in events.keys():
		if not on.has(id):
			events[id].queue_free()
			events.erase(id)


func _gather(kind: String, id: int, at: float) -> Node3D:
	var n := Node3D.new()
	add_child(n)
	var c: Array = CAST[kind]
	var rng := RandomNumberGenerator.new()
	rng.seed = id * 77 + 5
	for i in c[1]:
		var mesh := Props.of(c[0], rng.randi())
		if mesh == null:
			break
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.material_override = scene.lifted_mat
		var d := at + rng.randf_range(-7.0, 9.0) + (rng.randf_range(-24.0, 24.0) if kind == "spectators" else 0.0)
		var side := 1.0 if rng.randf() < 0.5 else -1.0
		var lat := rng.randf_range(-6.0, 6.0) if c[2] else side * rng.randf_range(4.2, 6.0)
		if kind == "balloon":
			lat = 38.0
		mi.set_meta("at", d)
		mi.set_meta("lat", lat)
		var f := scene.road.dir(d)
		var facing := atan2(-f.x, -f.z)
		mi.rotation.y = facing - PI * 0.5 + rng.randf_range(-0.3, 0.3) if c[2] else facing + side * PI * 0.5
		mi.scale = Vector3.ONE * rng.randf_range(0.88, 1.10)
		n.add_child(mi)
	return n


func _speech() -> void:
	var words: Variant = state.get("speech")
	bubble.visible = words != null and str(words) != "" and her.visible and not cam.is_position_behind(her.global_position)
	if not bubble.visible:
		return
	bubble.text = Ui.legible(str(words), Ui.serif_plain)
	var at := cam.unproject_position(her.global_position + Vector3.UP * 2.15)
	var s := get_viewport().get_visible_rect().size
	bubble.size = Vector2(minf(360.0, s.x - 24.0), 0)
	bubble.position = Vector2(clampf(at.x - bubble.size.x * 0.5, 12, s.x - bubble.size.x - 12), clampf(at.y - bubble.get_minimum_size().y - 6, 64, s.y * 0.6))


## The banner that closes a block of the workout, and what the next asks, painted past it.
func _gantry() -> void:
	var b: Variant = state.get("banner")
	if b == null:
		if banner:
			banner.queue_free()
			banner = null
		return
	var at := dist + float(b.ahead)
	if banner == null or banner_label != b.label:
		if banner:
			banner.queue_free()
		banner_label = b.label
		banner = Node3D.new()
		add_child(banner)
		var k := Builder.new()
		var wood := Paint.k("6e5a46")
		for sg: float in [-1.0, 1.0]:
			k.tube(Vector3(sg * 3.9, -0.3, 0), Vector3(sg * 3.8, 5.0, 0), 0.12, 0.09, wood, 7)
		k.box(Vector3(0, 4.55, 0), Vector3(7.8, 0.95, 0.06), Paint.k("8f3f32"))
		var mi := MeshInstance3D.new()
		mi.mesh = k.mesh()
		mi.material_override = scene.lifted_mat
		banner.add_child(mi)
		var l := scene.lettering(b.label, 0.52, Vector3(0, 4.55, 0.05), 7.2)
		l.modulate = Color("f0e6cf")
		l.rotation.y = 0.0
		banner.add_child(l)
		if b.get("paint") != null:
			var p := scene.lettering(str(b.paint), 1.5, Vector3(0, 0.12, -7.0), 4.2)
			p.modulate = Color("e6dfcc")
			p.rotation = Vector3(-PI * 0.5, 0, 0)
			banner.add_child(p)
	banner.transform = Transform3D(Basis.looking_at(scene.road.dir(at), Vector3.UP), scene.road.at(at))


## Holds the frame rate: when frames run late edges are smoothed a little less (for the rest of the
## ride), then the picture is drawn a little smaller, then the meadows a little thinner; both come back when there is time to spare.
func _pace(delta: float) -> void:
	if not web and not opts.has("pace"):
		return
	slow = lerpf(slow, delta * 1000.0 - target_ms, 0.03)
	# Eight samples an edge where the machine has time for them: not in deep forest, and no more
	# once a handful of frames have run long.
	rested = 0.0 if state.is_empty() or bool(state.get("paused", false)) or target_ms > 40.0 else rested + delta
	hitches = hitches * 0.985 + (1.0 if delta * 1000.0 > target_ms * 1.3 else 0.0) if rested > 1.5 else 0.0
	if get_viewport().msaa_3d == Viewport.MSAA_8X and time > 1.5 and (hitches > 4.0 or scene.road.region(roundi(scene.road.country(dist))).wood > 0.7):
		get_viewport().msaa_3d = Viewport.MSAA_4X
		print("edges smoothed with 4 samples from here on")
	var px := get_viewport().get_visible_rect().size * get_viewport().get_screen_transform().get_scale()
	var most := minf(1.0, sqrt(most_pixels / maxf(px.x * px.y, 1.0)))
	if time > 3.0 and Engine.get_process_frames() % 20 == 0:
		if slow > target_ms * 0.12:
			scale_3d = maxf(scale_3d - 0.05, most * 0.55)
			if scale_3d <= most * 0.60:
				scene.thin(maxf(scene.detail - 0.1, 0.35))
			slow *= 0.5
		elif slow < target_ms * 0.03:
			if scene.detail < 1.0:
				scene.thin(minf(scene.detail + 0.02, 1.0))
			else:
				scale_3d = minf(scale_3d + 0.005, most)
	scale_3d = minf(scale_3d, most)
	if absf(get_viewport().scaling_3d_scale - scale_3d) > 0.02:
		get_viewport().scaling_3d_scale = scale_3d


## How the last second was drawn, for ?perf=1.
func _tell_perf(delta: float) -> void:
	if not perf:
		return
	var work := (Performance.get_monitor(Performance.TIME_PROCESS) + RenderingServer.get_frame_setup_time_cpu() / 1000.0) * 1000.0
	second[0] += delta
	second[1] += 1
	second[2] = maxf(second[2], delta * 1000.0)
	second[3] += work
	second[4] = maxf(second[4], work)
	if second[0] < 1.0:
		return
	var px := get_viewport().get_visible_rect().size * get_viewport().get_screen_transform().get_scale()
	_tell({"type": "perf", "report": {"fps": second[1] / second[0], "frameMs": second[0] * 1000.0 / second[1], "worstMs": second[2], "drawMs": second[3] / second[1], "worstDrawMs": second[4], "width": int(px.x * scale_3d), "height": int(px.y * scale_3d), "shrink": scale_3d}})
	second = [0.0, 0, 0.0, 0.0, 0.0]


# --- Without the app ------------------------------------------------------------------------

func _alone() -> void:
	scene.hour = opts.get("hour", "day")
	her.dress(int(opts.get("outfits", "0")))
	var c: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(opts["course"]))
	dist = float(opts.get("at", "60"))
	await _prepare(c, dist)
	if opts.has("free"):
		Engine.max_fps = 0
	if opts.has("slots"):
		for k: int in scene.wonders.slots:
			var s: Array = scene.wonders.slots[k]
			print("%s at %d m, %s" % [s[0], s[1], "right" if s[2] > 0 else "left"])
	if opts.has("shots"):
		DirAccess.make_dir_recursive_absolute(opts["shots"])
		opts["still"] = "1"
		for s: String in opts.get("stops", "60").split(","):
			dist = float(s)
			back = 5.4
			scene.wonders.visit = "" # comes again, here
			scene.set_course(c, dist)
			scene.tend(dist, 1 << 40)
			for i in 24:
				await get_tree().process_frame
				scene.tend(dist, 1 << 30)
			await RenderingServer.frame_post_draw
			get_viewport().get_texture().get_image().save_png("%s/%s-%s.png" % [opts["shots"], opts["course"].get_file().get_basename(), s])
		get_tree().quit()


func _measure() -> void:
	if not opts.has("frames"):
		return
	var now := Time.get_ticks_usec()
	if last_us > 0:
		frame_ms.append((now - last_us) / 1000.0)
	last_us = now
	if frame_ms.size() < int(opts["frames"]):
		return
	var s := frame_ms.slice(20)
	var sum := 0.0
	for v in s:
		sum += v
	s.sort()
	print("frames %d  mean %.2f  p50 %.2f  p95 %.2f  p99 %.2f  max %.2f ms" % [s.size(), sum / s.size(), s[s.size() / 2], s[int(s.size() * 0.95)], s[int(s.size() * 0.99)], s[-1]])
	print("draws %d  triangles %d" % [Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME), Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)])
	get_tree().quit()
