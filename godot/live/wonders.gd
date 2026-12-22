class_name Wonders
extends Node3D
## What makes this country more than a country, and is never announced: islands in the sky, a
## colossus of stone asleep by the road, a tree as old as the hills, small people who carry
## lights; and, now and then, a visitor: an airship on its rounds, whales with gardens on their
## backs, a shoal of lantern fish, the moon hare. All of our own making (wonder_shapes.gd).
##
## Those that stand have their place along the road, the same each time it is ridden; visitors
## come when nothing else happens. `seen` is called once a ride for each kind.

const SLOT := 460.0 # one place in so many metres
const LASTS := {"airship": 46.0, "whales": 62.0, "lanternFish": 34.0, "moonHare": 24.0}

var scene: LiveScene
var seen: Callable
var met := {}
var waiting := true # the ride has not begun, or stands still: nothing is met yet
var slots := {} # number -> [kind, distance, side, away, seed]
var stands := {} # number -> Node3D
var visit := "" # who is passing
var visit_node: Node3D
var visit_age := 0.0
var visit_side := 1.0
var visit_due := 70.0
var last_visit := ""
var time := 0.0
var salt := 0 # where the ride started: other wonders on another road

var lifted: ShaderMaterial
var mossy: ShaderMaterial
var leaves: ShaderMaterial
var ember: ShaderMaterial
var glow: ShaderMaterial
var glow_far: ShaderMaterial
var whale_mat: ShaderMaterial
var fish_mat: ShaderMaterial
var hare_mat: ShaderMaterial
var fall_mat: ShaderMaterial


func setup(s: LiveScene) -> void:
	scene = s
	lifted = s.lifted_mat
	mossy = s.mat("solid", {"drop": 0.0, "moss": 1.15})
	leaves = s.mat("leaves", {"leaf_tex": Paint.leaf4, "drop": 0.0})
	leaves.next_pass = s.mat("leaves_edge", {"leaf_tex": Paint.leaf4, "drop": 0.0})
	ember = s.mat("ember", {"power": 2.2})
	glow = s.mat("glow")
	glow_far = s.mat("glow")
	whale_mat = s.mat("swim", {"beat": 0.75, "bend": 1.7, "long": 26.0, "upright": 1.0})
	fish_mat = s.mat("swim", {"beat": 5.0, "bend": 0.16, "long": 1.7, "own": 0.75})
	hare_mat = s.mat("spirit")
	fall_mat = s.mat("fall")


# --- Those that stand -----------------------------------------------------------------------

## The places along a stretch of road, worked out from the road alone: the same every time.
func lay_out(d: float, further: bool) -> void:
	var road := scene.road
	for k: int in stands.keys():
		if not further and (k + 1) * SLOT > d + 200.0: # the road ahead has changed
			stands[k].queue_free()
			stands.erase(k)
	slots.clear()
	salt = absi(str(road.order[0]).hash()) % 9973
	for k in range(int(road.origin / SLOT) - 1, int((road.origin + road.pts.size() * Road.STEP) / SLOT)):
		var at := (k + 0.35 + 0.4 * _roll(k, 1)) * SLOT
		if at < 90.0 or at < road.origin:
			continue
		var u := roundi(road.country(at))
		var reg := road.region(u)
		var kind := _pick(reg, _roll(k, 2), _pick(reg, _roll(k - 1, 2), ""))
		if kind != "isles" and _taken(at):
			kind = "isles" if _roll(k, 7) < 0.5 and reg.kind.w == 0.0 else ""
		if kind == "":
			continue
		var side := 1.0 if _roll(k, 3) < 0.5 else -1.0
		if kind != "isles" and scene.land.water.has(u) and (float(scene.land.water[u].side) >= 0.0) == (side >= 0.0):
			side = -side
		var out: float = {"isles": 150.0 + 150.0 * _roll(k, 4), "colossus": 24.0, "greatTree": 27.0, "folk": 4.7, "signs": 19.0}[kind]
		slots[k] = [kind, at, side, out, int(_roll(k, 5) * 9999.0)]


func _roll(k: int, what: int) -> float:
	return float(hash(Vector2i(k * 31 + salt, what * 7919)) & 0xffff) / 65536.0


static func _pick(reg: Dictionary, r: float, last: String) -> String:
	var sea: bool = reg.kind.w == 2.0
	var space: bool = reg.kind.w == 1.0
	var bag := {
		"isles": 0.0 if sea or space else (3.0 if reg.id == "clouds" else 1.3),
		"colossus": 0.9,
		"folk": 0.0 if sea or space or reg.kind.y > 0.5 else 1.2,
		"greatTree": 1.0 if reg.wood > 0.15 and reg.snow < 0.9 and not sea and not space else 0.0,
		"signs": 0.8,
	}
	if bag.has(last):
		bag[last] *= 0.15
	var all := 0.0
	for k: String in bag:
		all += bag[k]
	var at := r * all
	for k: String in bag:
		at -= bag[k]
		if at <= 0.0 and bag[k] > 0.0:
			return k
	return ""


## Villages, tunnels and bridges have enough to show.
func _taken(d: float) -> bool:
	for f: Dictionary in scene.road.course.get("features", []):
		if float(f.from) - 60.0 < d and float(f.to) + 60.0 > d:
			return true
	return false


## False where one of them stands: no tree grows through it, no bale lies on its feet.
func clear_of(x: float, z: float) -> bool:
	for k: int in slots:
		var s: Array = slots[k]
		if s[0] == "isles" or s[0] == "folk" or absf(float(s[1]) - scene.here) > 700.0:
			continue
		var p := scene.road.side(s[1], float(s[2]) * float(s[3]))
		var r := 13.0 if s[0] == "greatTree" else 11.0
		if (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r:
			return false
		var q := scene.road.side(float(s[1]) - 14.0, float(s[2]) * float(s[3]) * 0.55) # and it is seen coming
		if (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < 110.0:
			return false
	return true


func _mesh(parent: Node3D, mesh: Mesh, m: Material, at := Vector3.ZERO, named := "") -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = m
	mi.position = at
	mi.extra_cull_margin = 4.0
	if named != "":
		mi.name = named
	parent.add_child(mi)
	return mi


## One of the shapes put together under a node; `tint`: the hue of its leaves (they take it from
## the drawing, so they are a set of one).
func _whole(shape: String, tint: Variant = null) -> Node3D:
	var n := Node3D.new()
	var m: Dictionary = WonderShapes.made[shape]
	if m.has("rock"):
		_mesh(n, m.rock, whale_mat if shape == "whales" else (mossy if shape in ["colossus", "signs", "greatTree"] else lifted))
	if m.has("leaves"):
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = true
		mm.use_custom_data = true
		mm.mesh = m.leaves
		mm.instance_count = 1
		mm.set_instance_transform(0, Transform3D())
		mm.set_instance_color(0, Color.WHITE)
		mm.set_instance_custom_data(0, tint if tint != null else m.tint)
		mm.custom_aabb = (m.leaves as Mesh).get_aabb().grow(6.0)
		var mi := MultiMeshInstance3D.new()
		mi.multimesh = mm
		mi.material_override = leaves
		n.add_child(mi)
	if m.has("lamps"):
		_mesh(n, m.lamps, ember)
	if m.has("fall"):
		_mesh(n, m.fall, fall_mat).extra_cull_margin = 20.0
	if m.has("lights"):
		_mesh(n, m.lights, glow)
	return n


func _raise(k: int) -> Node3D:
	var s: Array = slots[k]
	var kind: String = s[0]
	var d: float = s[1]
	var side: float = s[2]
	var road := scene.road
	var rng := RandomNumberGenerator.new()
	rng.seed = s[4]
	var n := Node3D.new()
	add_child(n)
	n.set_meta("kind", kind)
	n.set_meta("d", d)
	var f := road.dir(d)
	var facing := atan2(-f.x, -f.z) + side * PI * 0.5
	var p := road.side(d, side * float(s[3]))
	if kind == "isles":
		var reg := road.region(roundi(road.country(d)))
		n.position = Vector3(p.x, 0, p.z)
		for i in rng.randi_range(2, 4):
			var leaf: Vector3 = (reg.pal[8] as Vector3).lerp(reg.pal[9], rng.randf())
			var one := _whole("isle%d" % (0 if i == 0 else rng.randi_range(1, 2)), Color(leaf.x, leaf.y, leaf.z, 0.35))
			var a := rng.randf() * TAU
			var r := 0.0 if i == 0 else rng.randf_range(65.0, 120.0)
			var y := p.y + rng.randf_range(74.0, 96.0) + (0.0 if i == 0 else rng.randf_range(-20.0, 36.0))
			one.position = Vector3(cos(a) * r, y, sin(a) * r)
			one.rotation.y = rng.randf() * TAU
			one.scale = Vector3.ONE * rng.randf_range(0.9, 1.25)
			one.set_meta("y", y)
			n.add_child(one)
		return n
	if kind == "folk":
		for i in rng.randi_range(5, 8):
			var q := road.side(d + (i - 3.5) * rng.randf_range(1.5, 2.6), side * (float(s[3]) + rng.randf_range(-0.9, 1.3)))
			var ground := scene.land.height(q.x, q.z)
			if ground < road.at(d).y - 1.6 or scene.water.visible and ground < scene.water.position.y + 0.1:
				continue # down a bank, or in the lake
			var one := _whole("folk%d" % (i % 3))
			one.position = Vector3(q.x, ground, q.z)
			one.rotation.y = facing
			one.scale = Vector3.ONE * rng.randf_range(1.15, 1.6)
			one.set_meta("y", one.position.y)
			one.set_meta("turn", facing)
			n.add_child(one)
		return n
	var one := _whole(kind)
	n.position = Vector3(p.x, scene.land.height(p.x, p.z) - (0.6 if kind == "colossus" else 0.25), p.z)
	n.rotation.y = facing
	n.add_child(one)
	_mesh(one, WonderShapes.made[kind].rock, scene.cast_solid).layers = 2 # its shade on the land
	if kind == "colossus":
		var head := Node3D.new()
		head.name = "head"
		head.position = Vector3(0, 11.0, -1.9)
		head.rotation.x = -0.26
		n.add_child(head)
		_mesh(head, WonderShapes.made.colossus.head, mossy)
		_mesh(head, WonderShapes.made.colossus.eyes, ember, Vector3(0, 0.18, -2.34), "eyes").scale.y = 0.02
		_mesh(head, WonderShapes.made.colossus.shine, glow, Vector3(0, 0.18, -2.4), "shine").visible = false
	return n


# --- Each frame -----------------------------------------------------------------------------

## `busy`: something of the game's is on; `dark`: how much lamps show, 0 at noon, 1 at dusk.
func follow(d: float, delta: float, busy: bool, dark: float) -> void:
	time += delta
	for k: int in slots: # one a frame, well before it can be made out
		var at: float = slots[k][1]
		if not stands.has(k) and at < d + (900.0 if slots[k][0] == "isles" else 400.0) and at > d - 60.0:
			stands[k] = _raise(k)
			break
	for k: int in stands.keys():
		var n: Node3D = stands[k]
		var gap: float = n.get_meta("d") - d
		if gap < (-420.0 if n.get_meta("kind") == "isles" else -130.0):
			n.queue_free()
			stands.erase(k)
		else:
			_live(n, gap, d, delta)
	ember.set_shader_parameter("power", lerpf(0.95, 2.4, dark))
	glow.set_shader_parameter("power", lerpf(0.10, 1.0, dark))
	_visitors(d, delta, busy)


func _meet(kind: String) -> void:
	if waiting or met.has(kind):
		return
	met[kind] = true
	if seen.is_valid():
		seen.call(kind)


func _live(n: Node3D, gap: float, d: float, delta: float) -> void:
	var kind: String = n.get_meta("kind")
	match kind:
		"isles":
			for i in n.get_child_count():
				var c: Node3D = n.get_child(i)
				c.position.y = float(c.get_meta("y")) + sin(time * 0.16 + i * 2.1) * 2.6
			if gap < 330.0:
				_meet(kind)
		"folk":
			var you := scene.road.at(d)
			var near := smoothstep(26.0, 13.0, absf(gap))
			for i in n.get_child_count():
				var c: Node3D = n.get_child(i)
				var look := atan2(c.position.x - you.x, c.position.z - you.z) # they turn to look
				c.rotation.y = lerp_angle(c.rotation.y, lerp_angle(c.get_meta("turn"), look, near), 1.0 - exp(-delta * 4.0))
				c.position.y = float(c.get_meta("y")) + absf(sin(time * 4.6 + i * 1.9)) * 0.16 * near * (1.0 if i % 3 else 0.35)
				c.rotation.z = sin(time * 2.3 + i * 1.3) * 0.10 * near
			if gap < 20.0 and n.get_child_count() > 0:
				_meet(kind)
		"colossus":
			var head: Node3D = n.get_node("head")
			var wake := smoothstep(66.0, 38.0, gap) * smoothstep(-70.0, -45.0, gap)
			var you := n.global_transform.affine_inverse() * (scene.road.at(d) + Vector3.UP * 1.5) - head.position
			var yaw := clampf(atan2(-you.x, -you.z), -0.85, 0.85)
			head.rotation.y = lerpf(head.rotation.y, yaw * wake, 1.0 - exp(-delta * 0.9))
			var open := lerpf(0.02, 1.0, smoothstep(0.2, 0.8, wake)) * (0.05 if fposmod(time, 4.3) < 0.13 else 1.0)
			(head.get_node("eyes") as Node3D).scale.y = open
			(head.get_node("shine") as Node3D).visible = open > 0.5
			if wake > 0.8:
				_meet(kind)
		"greatTree":
			if gap < 60.0:
				_meet(kind)


## Somebody passes: now and then, when nothing else is happening.
func _visitors(d: float, delta: float, busy: bool) -> void:
	if visit != "":
		visit_age += delta
		if visit_age < LASTS[visit]:
			_pass(d, delta)
			return
		visit_node.queue_free()
		visit_node = null
		visit = ""
		visit_due = randf_range(100.0, 170.0)
		return
	visit_due -= delta
	if visit_due > 0.0 or busy:
		return
	var here := scene.road.at(d)
	if scene.land.tunnel(here.x, here.z) > 0.0:
		return
	var reg := scene.road.region(roundi(scene.road.country(d)))
	var some: Array = LASTS.keys()
	if reg.kind.w == 2.0:
		some = ["whales", "lanternFish"]
	elif reg.kind.w == 1.0:
		some = ["whales", "moonHare"]
	if scene.land.town(here.x, here.z) > 0.3 or scene.land.wooded(here.x, here.z) > 0.6: # out of sight
		some.erase("moonHare")
		some.erase("whales")
	some.erase(last_visit)
	var fresh := some.filter(func(k: String) -> bool: return not met.has(k))
	if not fresh.is_empty():
		some = fresh
	if not some.is_empty():
		start(some[randi() % some.size()], d)


## `age`: how far into its visit it is already (to look at it).
func start(kind: String, d: float, age := 0.0, side := 0.0) -> void:
	if visit_node:
		visit_node.queue_free()
	visit = kind
	last_visit = kind
	visit_age = age
	visit_side = side if side != 0.0 else (1.0 if randf() < 0.5 else -1.0)
	var u := roundi(scene.road.country(d))
	if scene.land.water.has(u) and kind == "moonHare":
		visit_side = -signf(float(scene.land.water[u].side))
	visit_node = _guest(kind)
	add_child(visit_node)
	_pass(d, 0.0)


func _guest(kind: String) -> Node3D:
	var n := Node3D.new()
	var m: Dictionary = WonderShapes.made[kind]
	match kind:
		"airship":
			n.add_child(_whole("airship"))
			_mesh(n, m.prop, lifted, Vector3(-5.2, -7.4, 5.5), "left")
			_mesh(n, m.prop, lifted, Vector3(5.2, -7.4, 5.5), "right")
		"whales":
			for i in 3:
				var w := _whole("whales")
				w.set_meta("size", [2.1, 1.6, 0.85][i])
				w.set_meta("off", [Vector3.ZERO, Vector3(44, 18, 40), Vector3(-26, -12, 24)][i])
				n.add_child(w)
		"lanternFish":
			var mi := MultiMeshInstance3D.new()
			mi.multimesh = m.shoal
			mi.material_override = fish_mat
			n.add_child(mi)
			for i in 5:
				_mesh(n, m.spark, glow_far)
		"moonHare":
			_mesh(n, m.body, hare_mat)
			_mesh(n, m.hind, hare_mat, Vector3(0, 1.75, 0.95), "hind")
			_mesh(n, m.fore, hare_mat, Vector3(0, 1.80, -1.0), "fore")
			_mesh(n, m.ears, hare_mat, Vector3(0, 3.15, -1.95), "ears")
			_mesh(n, m.shine, glow_far)
	return n


static func _heading(v: Vector3) -> Basis:
	return Basis.looking_at(v.normalized(), Vector3.UP) if v.length() > 0.01 else Basis()


## Where the visitor is now. `delta` 0: it has just come, and is put there at once.
func _pass(d: float, delta: float) -> void:
	var t: float = visit_age / LASTS[visit]
	match visit:
		"airship":
			_pass_airship(d, t, delta)
		"whales":
			_pass_whales(d, t, delta)
		"lanternFish":
			_pass_fish(d, t)
		"moonHare":
			_pass_hare(d, t)
	if t > 0.2:
		_meet(visit)


## Comes up from behind, keeps the riders company a while, climbs away ahead.
func _pass_airship(d: float, t: float, delta: float) -> void:
	var road := scene.road
	var ahead := -70.0 + 122.0 * smoothstep(0.0, 0.42, t) + 420.0 * pow(maxf(t - 0.55, 0.0) / 0.45, 2.0)
	var at := road.side(d + ahead, visit_side * (17.0 + 26.0 * t))
	at.y = maxf(at.y, road.at(d + 20.0).y) + 23.0 + 70.0 * pow(maxf(t - 0.5, 0.0) * 2.0, 2.0) + sin(time * 0.5) * 0.9
	var f := road.dir(d + ahead + 30.0)
	var b := Basis.looking_at(Vector3(f.x, 0.04, f.z).normalized(), Vector3.UP) * Basis(Vector3.BACK, sin(time * 0.4) * 0.03)
	var k := 1.0 - exp(-delta * 1.4) if delta > 0.0 else 1.0
	visit_node.position = visit_node.position.lerp(at, k)
	visit_node.basis = visit_node.basis.orthonormalized().slerp(b, k * 0.65 if delta > 0.0 else 1.0)
	for named: String in ["left", "right"]:
		(visit_node.get_node(named) as Node3D).rotate_z(delta * 7.0)


## Cross the sky ahead, slowly, from one side to the other.
func _pass_whales(d: float, t: float, delta: float) -> void:
	var road := scene.road
	var f := road.dir(d + 60.0) * Vector3(1, 0, 1)
	var r := Vector3(-f.z, 0, f.x)
	var mid := road.at(d) + f * 185.0
	var x := lerpf(-190.0, 190.0, t) * visit_side
	var k := 1.0 - exp(-delta * 0.8) if delta > 0.0 else 1.0
	for i in visit_node.get_child_count():
		var w: Node3D = visit_node.get_child(i)
		var o: Vector3 = w.get_meta("off")
		var at := mid + r * (x - visit_side * o.z) + f * o.x + Vector3.UP * (58.0 + o.y + sin(time * 0.22 + i) * 5.0)
		w.position = w.position.lerp(at, k)
		w.basis = _heading(r * visit_side + Vector3.UP * cos(time * 0.22 + i) * 0.10).scaled(Vector3.ONE * float(w.get_meta("size")))
	whale_mat.set_shader_parameter("shown", smoothstep(0.0, 0.14, t) * smoothstep(1.0, 0.86, t))


## A shoal that streams over the road and round the riders.
func _pass_fish(d: float, t: float) -> void:
	var road := scene.road
	var shoal: MultiMesh = WonderShapes.made.lanternFish.shoal
	var away := 60.0 * pow(1.0 - smoothstep(0.0, 0.20, t), 1.5) + 90.0 * pow(smoothstep(0.78, 1.0, t), 1.6)
	var on := road.dir(d) * 0.55
	for i in shoal.instance_count:
		var id := fposmod(i * 0.618, 1.0)
		var id2 := fposmod(i * 0.377 + 0.2, 1.0)
		var two: Array[Vector3] = []
		for s: float in [time, time + 0.12]:
			var a := s * (0.42 + 0.16 * id) + id * TAU
			var p := road.side(d + 19.0 + sin(a) * (9.0 + 5.0 * id2) + away * 0.5, cos(a) * (6.0 + 4.0 * id) * (1.0 if i % 2 else -1.0))
			two.append(p + Vector3.UP * (3.4 + 2.6 * id2 + sin(s * 0.9 + id * 9.0) * 0.8 + away * 0.55))
		shoal.set_instance_transform(i, Transform3D(_heading(two[1] - two[0] + on).scaled(Vector3.ONE * lerpf(0.65, 1.15, id2)), two[0]))
		if i < 5:
			(visit_node.get_child(i + 1) as Node3D).position = two[0]


## Bounds along the meadow beside the road, then up and away.
func _pass_hare(d: float, t: float) -> void:
	var road := scene.road
	var ahead := lerpf(-9.0, 15.0, smoothstep(0.0, 0.35, t)) + 40.0 * pow(maxf(t - 0.8, 0.0) / 0.2, 1.5)
	var leap := clampf(fposmod(time * 1.25, 1.0) / 0.72, 0.0, 1.0)
	var up := sin(PI * leap)
	var at := road.side(d + ahead, visit_side * (9.5 + 3.0 * sin(time * 0.3)))
	at.y = maxf(scene.land.height(at.x, at.z), road.at(d + ahead).y - 1.5) + up * 2.1 + 26.0 * pow(maxf(t - 0.84, 0.0) / 0.16, 2.0)
	visit_node.position = at
	visit_node.basis = _heading(road.dir(d + ahead) * Vector3(1, 0, 1)) * Basis(Vector3.RIGHT, cos(PI * leap) * 0.30)
	(visit_node.get_node("hind") as Node3D).rotation.x = lerpf(-0.5, 1.15, up)
	(visit_node.get_node("fore") as Node3D).rotation.x = lerpf(0.35, -1.10, up)
	(visit_node.get_node("ears") as Node3D).rotation.x = lerpf(0.15, 0.95, up)
	visit_node.scale = Vector3.ONE * maxf(smoothstep(0.0, 0.10, t) * smoothstep(1.0, 0.92, t), 0.01)


## Who passes, else who stands nearest to a place on the road.
func nearest(d: float) -> Node3D:
	if visit_node:
		return visit_node.get_child(0) if visit == "whales" else visit_node
	var best: Node3D = null
	for n: Node3D in stands.values():
		if best == null or absf(float(n.get_meta("d")) - d) < absf(float(best.get_meta("d")) - d):
			best = n
	return best.get_child(0) if best and best.get_meta("kind") in ["isles", "folk"] and best.get_child_count() > 0 else best


## Everything at once in front of the camera, while the loading screen is up.
func rehearse(parent: Node3D, at: Vector3) -> void:
	var all: Array[Node3D] = []
	for shape: String in ["isle0", "isle1", "isle2", "colossus", "greatTree", "folk0", "folk1", "folk2", "signs"]:
		all.append(_whole(shape))
	for kind: String in LASTS:
		all.append(_guest(kind))
	_mesh(all[3], WonderShapes.made.colossus.head, mossy)
	_mesh(all[3], WonderShapes.made.colossus.eyes, ember)
	_mesh(all[3], WonderShapes.made.colossus.shine, glow)
	for n in all:
		n.scale = Vector3.ONE * 0.04
		n.position = at
		parent.add_child(n)
