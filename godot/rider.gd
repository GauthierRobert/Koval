class_name Rider
extends Node3D
## A rider on a bicycle: a painted figure of adult build, one skin over each limb, whose legs
## follow the cranks. The young rider leans on a light road bicycle; grandma sits upright on
## her town bicycle, straw hat, cardigan and a scarf in the wind, bread and flowers in front.

const WHEEL := 0.34
const CRANK := 0.17
const THIGH := 0.46
const SHIN := 0.46
const BB := Vector3(0, 0.30, 0.06) # bottom bracket

const CARDIGAN := [[Vector3(0, 0.930, 0.250), 0.172, 0.150], [Vector3(0, 0.985, 0.248), 0.170, 0.148], [Vector3(0, 1.060, 0.242), 0.152, 0.134], [Vector3(0, 1.160, 0.228), 0.146, 0.126], [Vector3(0, 1.265, 0.206), 0.158, 0.122], [Vector3(0, 1.345, 0.180), 0.160, 0.106], [Vector3(0, 1.398, 0.158), 0.118, 0.084], [Vector3(0, 1.432, 0.144), 0.066, 0.060], [Vector3(0, 1.462, 0.134), 0.048, 0.046]]

static var kit := Callable() # makes a material (the live scene has its own light)

var grandma := false
var flame: MeshInstance3D
var bike_paint := Color.WHITE
var extras: Node3D
var solid: ShaderMaterial
var cast: ShaderMaterial
var wheels: Array[Node3D] = []
var crank: Node3D
var body: Node3D
var head: Node3D
var legs: Array = [] # [thigh, shin, foot] for each side
var turn := 0.0
var light := 1.0
var hip := Vector3(0, 0.99, 0.24)


func setup(is_grandma: bool) -> void:
	grandma = is_grandma
	solid = kit.call("solid", {"brush": 0.45, "figure": 1.0, "drop": 0.0, "moss": 0.0}) if kit.is_valid() else Paint.mat("solid", {"brush": 0.25, "figure": 1.0})
	var line := Paint.mat("outline")
	cast = Paint.mat("cast")
	solid.next_pass = line
	line.next_pass = cast
	_bicycle()
	body = Node3D.new()
	add_child(body)
	head = Node3D.new()
	body.add_child(head)
	if grandma:
		_grandma()
	else:
		_young()


func _part(b: Builder, parent: Node3D) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = b.mesh()
	mi.material_override = solid
	mi.extra_cull_margin = 4.0
	parent.add_child(mi)
	return mi


func _bicycle() -> void:
	var paint := Paint.k("47695c" if grandma else "d8d2c2")
	var steel := Paint.k("a9a8a6")
	var dark := Paint.k("26262b")
	var rear := Vector3(0, WHEEL, 0.50)
	var front := Vector3(0, WHEEL, -0.56)
	var seat := Vector3(0, 0.86, 0.26)
	var stem := Vector3(0, 0.88, -0.36)
	var b := Builder.new()
	b.tube(BB, seat, 0.021, 0.021, paint)
	if grandma: # a low swan-neck frame
		b.tube(BB + Vector3(0, 0.05, 0), Vector3(0, 0.44, -0.16), 0.026, 0.026, paint)
		b.tube(Vector3(0, 0.44, -0.16), stem - Vector3(0, 0.14, 0), 0.026, 0.026, paint)
	else:
		b.tube(BB, stem - Vector3(0, 0.12, 0), 0.026, 0.026, paint)
		b.tube(seat - Vector3(0, 0.06, 0), stem, 0.021, 0.021, paint)
	b.tube(stem - Vector3(0, 0.16, 0.01), stem + Vector3(0, 0.10, 0.02), 0.026, 0.024, paint)
	for sg: float in [-1.0, 1.0]:
		var o := Vector3(sg * 0.05, 0, 0)
		b.tube(BB + o * 0.6, rear + o, 0.013, 0.012, paint, 6)
		b.tube(seat - Vector3(0, 0.08, 0) + o * 0.3, rear + o, 0.012, 0.012, paint, 6)
		b.tube(stem - Vector3(0, 0.14, 0) + o * 0.7, front + o, 0.016, 0.012, paint if grandma else steel, 6)
	b.ball(seat + Vector3(0, 0.08, 0.03), Vector3(0.10, 0.045, 0.15) if grandma else Vector3(0.068, 0.028, 0.14), Paint.k("5f3b2a" if grandma else "2a2a2e"), 7, 12)
	b.tube(seat, seat + Vector3(0, 0.06, 0.02), 0.014, 0.014, steel, 6)
	var grip := Paint.k("7a4b34")
	if grandma:
		var top := stem + Vector3(0, 0.20, 0.0)
		b.tube(stem, top, 0.014, 0.014, steel, 6)
		for sg: float in [-1.0, 1.0]:
			b.tube(top, top + Vector3(sg * 0.24, 0.04, 0.02), 0.013, 0.013, steel, 6)
			b.tube(top + Vector3(sg * 0.24, 0.04, 0.02), top + Vector3(sg * 0.27, 0.0, 0.24), 0.013, 0.02, grip, 6)
		_basket(b, Vector3(0, 0.98, -0.62))
		# Mudguards and a rack with a parcel.
		for w: Vector3 in [rear, front]:
			for i in 9:
				var a0 := lerpf(-1.4, 1.5, i / 9.0)
				var a1 := lerpf(-1.4, 1.5, (i + 1) / 9.0)
				b.tube(w + Vector3(0, cos(a0), sin(a0)) * 0.375, w + Vector3(0, cos(a1), sin(a1)) * 0.375, 0.022, 0.022, paint, 5, false)
		b.box(rear + Vector3(0, 0.42, 0.06), Vector3(0.16, 0.025, 0.36), steel)
		b.box(rear + Vector3(0, 0.52, 0.06), Vector3(0.26, 0.17, 0.30), Paint.k("a57f55"))
		b.box(rear + Vector3(0, 0.52, 0.06), Vector3(0.27, 0.18, 0.03), Paint.k("8a4438"))
	else:
		var top := stem + Vector3(0, 0.09, -0.06)
		b.tube(stem + Vector3(0, 0.06, 0), top, 0.014, 0.014, steel, 6)
		b.tube(top - Vector3(0.20, 0, 0), top + Vector3(0.20, 0, 0), 0.014, 0.014, dark, 6)
		for sg: float in [-1.0, 1.0]:
			b.tube(top + Vector3(sg * 0.20, 0, 0), top + Vector3(sg * 0.20, 0.01, -0.10), 0.017, 0.019, dark, 6)
			b.tube(top + Vector3(sg * 0.20, 0.01, -0.10), top + Vector3(sg * 0.20, -0.11, -0.11), 0.017, 0.015, dark, 6)
			b.tube(top + Vector3(sg * 0.20, -0.11, -0.11), top + Vector3(sg * 0.20, -0.13, 0.02), 0.015, 0.015, dark, 6)
		b.tube(Vector3(0, 0.42, 0.0), Vector3(0, 0.62, -0.10), 0.034, 0.034, Paint.k("b9b4a4"), 10)
		# Sprockets, chain, brakes, a red lamp under the saddle.
		for i in 5:
			b.tube(rear + Vector3(0.022 + i * 0.004, 0, 0), rear + Vector3(0.025 + i * 0.004, 0, 0), 0.052 - i * 0.006, 0.052 - i * 0.006, steel if i % 2 else dark, 16)
		b.tube(BB + Vector3(0.050, 0.084, 0), rear + Vector3(0.036, 0.044, 0), 0.0045, 0.0045, dark, 4, false)
		b.tube(BB + Vector3(0.050, -0.084, 0), rear + Vector3(0.036, -0.100, -0.030), 0.0045, 0.0045, dark, 4, false)
		b.tube(rear + Vector3(0.036, -0.030, 0), rear + Vector3(0.036, -0.112, -0.030), 0.010, 0.008, dark, 6)
		b.box(Vector3(0, 0.700, 0.318), Vector3(0.060, 0.030, 0.026), dark)
		b.box(seat + Vector3(0, -0.055, 0.042), Vector3(0.026, 0.042, 0.020), Paint.k("a83a30"))
		b.tube(seat + Vector3(0, 0.03, 0.07), seat + Vector3(0, 0.02, 0.17), 0.036, 0.030, dark, 10) # a tool bag
	_part(b, self)
	for at: Vector3 in [rear, front]:
		var w := Builder.new()
		w.ring(Vector3.ZERO, WHEEL - 0.018, 0.019 if grandma else 0.0135, dark if not grandma else Paint.k("cfc3a8"))
		w.ring(Vector3.ZERO, WHEEL - 0.048, 0.010, steel, 24)
		w.tube(Vector3(-0.04, 0, 0), Vector3(0.04, 0, 0), 0.022, 0.022, steel, 6)
		for i in 14:
			var a := TAU * i / 14.0
			w.tube(Vector3(0.018 if i % 2 else -0.018, 0, 0), Vector3(0, cos(a), sin(a)) * (WHEEL - 0.045), 0.0028, 0.0028, steel, 3, false)
		var node := Node3D.new()
		node.position = at
		add_child(node)
		_part(w, node)
		wheels.append(node)
	crank = Node3D.new()
	crank.position = BB
	add_child(crank)
	var c := Builder.new()
	c.ring(Vector3(0.05, 0, 0), 0.085, 0.007, steel, 18)
	for i in 5:
		var a := TAU * i / 5.0
		c.tube(Vector3(0.05, 0, 0), Vector3(0.05, cos(a) * 0.085, sin(a) * 0.085), 0.008, 0.008, steel, 4, false)
	c.tube(Vector3(0.075, 0, 0), Vector3(0.085, CRANK, 0), 0.012, 0.010, steel, 6)
	c.tube(Vector3(-0.075, 0, 0), Vector3(-0.085, -CRANK, 0), 0.012, 0.010, steel, 6)
	_part(c, crank)


func _basket(b: Builder, at: Vector3) -> void:
	var wick := Paint.k("c79a5c")
	var deep := Paint.k("a67c46")
	b.lathe(at, PackedVector2Array([Vector2(0.0, 0.0), Vector2(0.15, 0.0), Vector2(0.17, 0.07), Vector2(0.185, 0.14), Vector2(0.20, 0.21), Vector2(0.215, 0.23)]), wick, 14, Vector3(1.0, 1.0, 0.72), [deep, wick, deep, wick, deep])
	for i in 3:
		var x := -0.09 + i * 0.05
		b.ball(at + Vector3(x - 0.03, 0.30 + i * 0.015, -0.01), Vector3(0.033, 0.235, 0.033), Paint.k(["dda35c", "d2954c", "e2ad6a"][i]), 10, 9, Basis(Vector3.BACK, 0.22 - i * 0.12) * Basis(Vector3.RIGHT, -0.12))
	for i in 9:
		var a := i * 2.4
		var p := at + Vector3(0.09 + cos(a) * 0.075, 0.27 + 0.03 * (i % 3), sin(a) * 0.08)
		b.tube(at + Vector3(0.08, 0.12, 0), p, 0.006, 0.006, Paint.k("5f8a45"), 3, false)
		b.ball(p, Vector3.ONE * (0.034 + 0.008 * (i % 2)), Paint.k(["e2553a", "f6e9c8", "f0b84a"][i % 3]), 5, 8)
	b.ball(at + Vector3(0.10, 0.22, 0), Vector3(0.10, 0.05, 0.09), Paint.k("6f9648"), 5, 8)


## A limb or a trunk as one skin: rings [centre, half width, half depth] joined by a smooth curve.
## `paint` gives the colour at (place along the rings, angle), `swell` what muscle or a fold adds
## there. Angle: 0 the right, PI / 2 the back (or the top).
func _skin(b: Builder, keys: Array, paint: Callable, swell := Callable(), sides := 18, sub := 4) -> void:
	var rows := (keys.size() - 1) * sub
	var pts: Array[PackedVector3Array] = []
	var right := Vector3.RIGHT
	var mids := PackedVector3Array()
	for r in rows + 1:
		mids.append(_ring_at(keys, float(r) / sub)[0])
	for r in rows + 1:
		var u := float(r) / sub
		var k := _ring_at(keys, u)
		var along := (mids[mini(r + 1, rows)] - mids[maxi(r - 1, 0)]).normalized()
		right = (right - along * right.dot(along)).normalized()
		var up := along.cross(right)
		if r == 0 and absf(up.z) > absf(up.y) and up.z < 0.0 or r == 0 and absf(up.y) >= absf(up.z) and up.y < 0.0:
			up = -up
		elif r > 0 and up.dot(pts[r - 1][sides / 4] - mids[r - 1]) < 0.0:
			up = -up
		var line := PackedVector3Array()
		for j in sides:
			var a := TAU * j / sides
			var more: float = swell.call(u, a) if swell.is_valid() else 0.0
			line.append(mids[r] + right * cos(a) * (float(k[1]) + more) + up * sin(a) * (float(k[2]) + more))
		pts.append(line)
	var nrm: Array[PackedVector3Array] = []
	for r in rows + 1:
		var line := PackedVector3Array()
		for j in sides:
			var n := (pts[mini(r + 1, rows)][j] - pts[maxi(r - 1, 0)][j]).cross(pts[r][(j + 1) % sides] - pts[r][(j + sides - 1) % sides]).normalized()
			line.append(n if n.dot(pts[r][j] - mids[r]) > 0.0 else -n)
		nrm.append(line)
	for r in rows:
		for j in sides:
			var q := (j + 1) % sides
			var c: Color = paint.call((r + 0.5) / sub, TAU * (j + 0.5) / sides)
			b.tri(pts[r][j], pts[r][q], pts[r + 1][q], nrm[r][j], nrm[r][q], nrm[r + 1][q], c)
			b.tri(pts[r][j], pts[r + 1][q], pts[r + 1][j], nrm[r][j], nrm[r + 1][q], nrm[r + 1][j], c)
	for end: Array in [[0, 0.0, mids[0] - mids[1]], [rows, float(keys.size() - 1), mids[rows] - mids[rows - 1]]]:
		var out: Vector3 = (end[2] as Vector3).normalized()
		for j in sides:
			var q := (j + 1) % sides
			b.tri(mids[end[0]], pts[end[0]][j], pts[end[0]][q], out, (out + nrm[end[0]][j]).normalized(), (out + nrm[end[0]][q]).normalized(), paint.call(end[1], TAU * (j + 0.5) / sides))


func _ring_at(keys: Array, u: float) -> Array:
	var i := mini(int(u), keys.size() - 2)
	var t := u - i
	var a: Array = keys[maxi(i - 1, 0)]
	var p: Array = keys[i]
	var q: Array = keys[i + 1]
	var d: Array = keys[mini(i + 2, keys.size() - 1)]
	return [(p[0] as Vector3).cubic_interpolate(q[0], a[0], d[0], t), maxf(cubic_interpolate(p[1], q[1], a[1], d[1], t), 0.002), maxf(cubic_interpolate(p[2], q[2], a[2], d[2], t), 0.002)]


## How near angle `a` is to `to` (1 there, 0 beyond `wide`).
static func _by(a: float, to: float, wide: float) -> float:
	return maxf(1.0 - absf(angle_difference(a, to)) / wide, 0.0)


static func _plain(c: Color) -> Callable:
	return func(_u: float, _a: float) -> Color: return c


## Shoulder, sleeve, forearm, wrist, a hand closed on the bars.
func _arm(b: Builder, sg: float, sh: Vector3, el: Vector3, hand: Vector3, sleeve: Color, hem: Color, skin: Color, glove: Color, thick: float, long: bool) -> void:
	var m := Vector3(sg, 1, 1)
	var s := sh * m
	var e := el * m
	var h := hand * m
	var fore := (h - e).normalized()
	var keys := [[s + Vector3(-sg * 0.030, 0.012, 0.004), thick * 0.70, thick * 0.80], [s + (e - s) * 0.10, thick * 1.10, thick * 1.16], [s.lerp(e, 0.36), thick * 1.02, thick * 1.10], [s.lerp(e, 0.68), thick * 0.90, thick * 0.96], [e, thick * 0.74, thick * 0.78], [e.lerp(h, 0.28), thick * 0.78, thick * 0.80], [e.lerp(h, 0.66), thick * 0.60, thick * 0.60], [h - fore * 0.035, thick * 0.47, thick * 0.44]]
	var cut := 6.3 if long else 2.75
	_skin(b, keys, func(u: float, _a: float) -> Color: return skin if u > cut else (hem if u > cut - 0.25 else sleeve),
		func(u: float, a: float) -> float:
			var cloth := 0.0045 if u < cut else 0.0 # the sleeve stands off the arm
			var fold := sin(u * 9.0 + cos(a + sg) * 2.4) * (0.0035 if u < cut else 0.0) * (1.4 if long else 0.8)
			return cloth + fold, 14, 5)
	# The hand: a palm, four fingers folded round the grip, a thumb.
	b.ball(h, Vector3(0.036, 0.024, 0.046), glove, 7, 10, Basis.looking_at(fore, Vector3.UP))
	for i in 4:
		var f := h + fore * (0.030 - i * 0.002) + Vector3(sg * (0.024 - i * 0.016), -0.004, 0)
		b.tube(f, f + fore * 0.022 + Vector3(0, -0.026, 0), 0.0105, 0.0095, glove if i % 4 == 9 else skin, 6)
	b.tube(h + Vector3(-sg * 0.028, 0.0, 0), h + Vector3(-sg * 0.040, -0.014, 0) + fore * 0.034, 0.012, 0.009, skin, 6)


func _young() -> void:
	hip = Vector3(0, 0.97, 0.24)
	var jersey := Paint.k("a94638")
	var deep := Paint.k("8d382f")
	var cream := Paint.k("dfd3b8")
	var skin := Paint.k("cf9a76")
	var shorts := Paint.k("2b3240")
	var b := Builder.new()
	var keys := [[Vector3(0, 0.900, 0.285), 0.085, 0.080], [Vector3(0, 0.955, 0.275), 0.150, 0.118], [Vector3(0, 1.040, 0.232), 0.150, 0.110], [Vector3(0, 1.130, 0.158), 0.134, 0.098], [Vector3(0, 1.225, 0.070), 0.150, 0.106], [Vector3(0, 1.310, -0.020), 0.172, 0.102], [Vector3(0, 1.362, -0.092), 0.160, 0.084], [Vector3(0, 1.392, -0.142), 0.094, 0.066], [Vector3(0, 1.412, -0.178), 0.055, 0.053]]
	_skin(b, keys, func(u: float, a: float) -> Color:
		if u < 2.05:
			return shorts
		if u > 7.3:
			return deep
		if u > 4.55 and u < 5.15:
			return cream
		if absf(cos(a)) > 0.93 and u < 4.5:
			return deep # side panels
		if sin(a) > 0.30 and u < 3.2 and (u > 3.05 or absf(absf(cos(a)) - 0.36) < 0.05):
			return deep # the three pockets
		return jersey,
		func(u: float, a: float) -> float:
			var back := _by(a, PI * 0.5, 0.55)
			var spine := -0.010 * back * back * smoothstep(1.6, 3.0, u) * smoothstep(7.0, 5.4, u)
			var blades := 0.010 * (_by(a, PI * 0.5 - 0.72, 0.5) + _by(a, PI * 0.5 + 0.72, 0.5)) * exp(-pow(u - 5.3, 2.0) * 1.4)
			var seat := 0.012 * (_by(a, PI * 0.5 - 0.62, 0.7) + _by(a, PI * 0.5 + 0.62, 0.7)) * exp(-pow(u - 1.1, 2.0) * 1.8) - 0.012 * back * exp(-pow(u - 0.9, 2.0) * 2.0)
			var folds := (0.0050 * sin(u * 10.0 + cos(a) * 3.0) + 0.0030 * sin(u * 17.0 - cos(a) * 5.0)) * exp(-pow(u - 2.9, 2.0) * 0.9)
			var pockets := 0.008 * smoothstep(0.2, 0.5, sin(a)) * smoothstep(2.1, 2.4, u) * smoothstep(3.25, 3.05, u)
			return spine + blades + seat + folds + pockets, 30, 6)
	for sg: float in [-1.0, 1.0]:
		_arm(b, sg, Vector3(0.162, 1.332, -0.098), Vector3(0.232, 1.128, -0.232), Vector3(0.200, 1.002, -0.478), jersey, cream, skin, Paint.k("2f2c30"), 0.050, false)
	b.tube(Vector3(0.055, 1.165, 0.236), Vector3(0.062, 1.222, 0.190), 0.016, 0.014, Paint.k("5b6f58"), 7) # a rolled cape
	_part(b, body)
	head.position = Vector3(0, 1.400, -0.165)
	var h := Builder.new()
	_head(h, Vector3.ONE * 0.97, skin, Paint.k("3a2c26", 0.75))
	var hair := Paint.k("3a2a24")
	h.ball(Vector3(0, 0.168, 0.012), Vector3(0.079, 0.078, 0.076), hair, 9, 14)
	h.ball(Vector3(0, 0.108, 0.030), Vector3(0.056, 0.038, 0.040), hair, 7, 12) # the nape
	# A road helmet: long, low, open in long vents.
	var shell := Paint.k("ddd6c4")
	var hollow := Paint.k("33343a")
	var hk := [[Vector3(0, 0.200, -0.158), 0.030, 0.014], [Vector3(0, 0.212, -0.138), 0.066, 0.040], [Vector3(0, 0.222, -0.080), 0.090, 0.066], [Vector3(0, 0.226, -0.010), 0.096, 0.072], [Vector3(0, 0.218, 0.055), 0.088, 0.066], [Vector3(0, 0.202, 0.104), 0.064, 0.048], [Vector3(0, 0.190, 0.130), 0.034, 0.024]]
	var vent := func(u: float, a: float) -> float:
		if sin(a) < 0.18 or u < 0.9 or u > 5.5 or absf(u - 3.15) < 0.16:
			return 0.0
		return 1.0 if absf(fposmod(cos(a) * 3.4 + 0.5, 1.0) - 0.5) < 0.24 * smoothstep(0.7, 1.8, u) * smoothstep(5.8, 4.6, u) else 0.0
	_skin(h, hk, func(u: float, a: float) -> Color:
		return hollow if vent.call(u, a) > 0.5 else (jersey if sin(a) < 0.05 and sin(a) > -0.3 else shell),
		func(u: float, a: float) -> float: return -0.034 * smoothstep(0.0, -0.7, sin(a)) - 0.007 * float(vent.call(u, a)), 40, 7)
	for sg: float in [-1.0, 1.0]: # its straps
		h.tube(Vector3(sg * 0.082, 0.190, 0.010), Vector3(sg * 0.066, 0.070, -0.040), 0.0035, 0.0035, Color(hollow, 0.8), 4)
	_part(h, head)
	_legs(shorts, skin, Paint.k("ded4c0"), Paint.k("35322f"), 1.0, true)


func _grandma() -> void:
	hip = Vector3(0, 0.96, 0.25)
	var dress := Paint.k("3f4f73")
	var hem := Paint.k("55668c")
	var wool := Paint.k("b98a40")
	var rib := Paint.k("a37835")
	var skin := Paint.k("dcae8c")
	var white := Paint.k("d8d3ca")
	var b := Builder.new()
	var keys := CARDIGAN
	_skin(b, keys, func(u: float, a: float) -> Color:
		if u > 7.2:
			return white
		if u < 0.9:
			return rib if int(a * 40.0 / TAU) % 2 else wool
		return rib if absf(u - 5.35) < 0.10 and sin(a) > 0.0 else wool,
		func(u: float, a: float) -> float:
			var loose := 0.010 * smoothstep(1.2, 2.2, u) * exp(-pow(u - 1.9, 2.0)) # wool gathers over the waist
			return loose + (0.0060 * sin(u * 8.0 + cos(a) * 2.6) + 0.0035 * sin(u * 13.0 - cos(a) * 4.0)) * exp(-pow(u - 2.6, 2.0) * 0.5), 30, 5)
	# The skirt falls from the saddle in pleats, over the knees in front.
	var sk := [[Vector3(0, 0.985, 0.245), 0.150, 0.130], [Vector3(0, 0.910, 0.240), 0.182, 0.190], [Vector3(0, 0.800, 0.190), 0.202, 0.262], [Vector3(0, 0.690, 0.150), 0.222, 0.292], [Vector3(0, 0.590, 0.130), 0.246, 0.306]]
	_skin(b, sk, func(u: float, a: float) -> Color:
		var c := hem if u > 3.55 and u < 3.80 else (dress if sin(a * 13.0) > -0.72 else dress * Color(0.86, 0.86, 0.90))
		return c,
		func(u: float, a: float) -> float: return (0.012 * sin(a * 13.0) + 0.012 * sin(a * 5.0 + 1.0)) * smoothstep(0.6, 3.6, u), 78, 4)
	for i in 44: # small sprigs
		var a := i * 2.39996
		var u := 0.7 + 2.7 * fposmod(i * 0.377, 1.0)
		var k := _ring_at(sk, u)
		b.ball((k[0] as Vector3) + Vector3(cos(a) * (float(k[1]) + 0.004), 0, sin(a) * (float(k[2]) + 0.004)), Vector3.ONE * 0.0075, Color(hem.lerp(white, 0.55), 0.8), 4, 5)
	for sg: float in [-1.0, 1.0]:
		_arm(b, sg, Vector3(0.148, 1.352, 0.166), Vector3(0.232, 1.152, 0.090), Vector3(0.262, 1.100, -0.140), wool, rib, skin, skin, 0.050, true)
	# The scarf: wound at the neck, two tails that flutter behind.
	var red := Paint.k("9e4438")
	_skin(b, [[Vector3(0, 1.408, 0.152), 0.080, 0.072], [Vector3(0, 1.425, 0.150), 0.100, 0.090], [Vector3(0, 1.452, 0.142), 0.094, 0.084], [Vector3(0, 1.478, 0.134), 0.062, 0.058]], _plain(red), func(u: float, a: float) -> float: return 0.006 * sin(u * 7.0 + a * 2.0), 20, 5)
	for tail in 2:
		var p := Vector3(0.022 - tail * 0.050, 1.435, 0.225)
		var first := b.v.size()
		var count := 9 - tail * 2
		for i in count:
			var q := p + Vector3(-0.008 + tail * 0.020, -0.002 - i * 0.006, 0.062)
			var wd := 0.026 + i * 0.0022
			for f: float in [-1.0, 1.0]:
				b.quad(p + Vector3(-wd, f * 0.003, 0), p + Vector3(wd, f * 0.003, 0), q + Vector3(wd + 0.002, f * 0.003, 0), q + Vector3(-wd - 0.002, f * 0.003, 0), red, Vector3(0, f, 0))
			p = q
		for i in range(first, b.v.size()): # looser towards the end, without a break between folds
			var c := red
			c.a = 0.499 * (1.0 - clampf((b.v[i].z - 0.225) / 0.62, 0.0, 1.0))
			b.c[i] = c
	_part(b, body)
	head.position = Vector3(0, 1.428, 0.132)
	var h := Builder.new()
	_head(h, Vector3(1.0, 0.94, 0.98), skin, Paint.k("8a8078", 0.75))
	var hair := Paint.k("bdb8b2")
	h.ball(Vector3(0, 0.160, 0.014), Vector3(0.084, 0.084, 0.082), hair, 10, 16)
	h.ball(Vector3(0, 0.112, 0.040), Vector3(0.062, 0.040, 0.042), hair, 8, 12)
	h.ball(Vector3(0, 0.122, 0.098), Vector3(0.040, 0.037, 0.034), Paint.k("c9c4bd"), 8, 12) # her bun
	h.ring_z(Vector3(0, 0.122, 0.074), 0.027, 0.0045, red)
	for sg: float in [-1.0, 1.0]:
		h.ring_z(Vector3(sg * 0.033, 0.142, -0.131), 0.021, 0.0022, Paint.k("8a6238", 0.75))
	# A straw hat with a soft brim, plaited, and its ribbon.
	var straw := Paint.k("cfb277")
	var plait := Paint.k("bb9c62")
	var brim := PackedVector2Array([Vector2(0.075, 0.018)])
	var weave: Array[Color] = [plait]
	for i in 8: # it dips, and turns up a little at the edge
		var t := i / 7.0
		brim.append(Vector2(lerpf(0.095, 0.208, t), 0.016 - 0.030 * t + 0.022 * t * t * t))
		weave.append(straw if i % 2 else plait)
	for p: Array in [[0.204, 0.012, straw], [0.150, 0.010, plait], [0.099, 0.026, red], [0.096, 0.052, red], [0.094, 0.056, straw], [0.090, 0.082, plait], [0.080, 0.102, straw], [0.056, 0.118, plait], [0.0, 0.122, straw]]:
		brim.append(Vector2(p[0], p[1]))
		weave.append(p[2])
	h.lathe(Vector3(0, 0.186, 0.004), brim, straw, 30, Vector3(1.0, 1.0, 1.10), weave)
	_part(h, head)
	_legs(dress, Paint.k("cdb9a4"), Paint.k("cdb9a4"), Paint.k("5f3a2c"), 0.88, false)


## A head from chin to crown, its neck, ears and face, around (0, 0.15, -0.035).
func _head(h: Builder, k: Vector3, skin: Color, brow: Color) -> void:
	h.xf = Transform3D(Basis.IDENTITY.scaled(k), Vector3.ZERO)
	_skin(h, [[Vector3(0, -0.050, 0.030), 0.056, 0.056], [Vector3(0, 0.0, 0.010), 0.047, 0.050], [Vector3(0, 0.070, -0.010), 0.045, 0.050]], _plain(skin), Callable(), 14, 3)
	_skin(h, [[Vector3(0, 0.040, -0.062), 0.020, 0.026], [Vector3(0, 0.054, -0.054), 0.043, 0.056], [Vector3(0, 0.090, -0.042), 0.063, 0.078], [Vector3(0, 0.140, -0.034), 0.074, 0.091], [Vector3(0, 0.190, -0.028), 0.077, 0.097], [Vector3(0, 0.236, -0.022), 0.066, 0.085], [Vector3(0, 0.264, -0.018), 0.026, 0.034]], _plain(skin), Callable(), 20, 4)
	for sg: float in [-1.0, 1.0]:
		h.ball(Vector3(sg * 0.076, 0.138, -0.012), Vector3(0.009, 0.026, 0.017), skin, 7, 9)
	_face(h, Vector3(0, 0.150, -0.034), Vector3(0.077, 0.112, 0.093), brow, skin)
	h.xf = Transform3D.IDENTITY


func _legs(cloth: Color, skin: Color, sock: Color, shoe: Color, k: float, shorts: bool) -> void:
	# Each piece is modelled along -Y from its joint, then turned by the cranks (see pose).
	for sg: float in [-1.0, 1.0]:
		var t := Builder.new()
		_skin(t, [[Vector3(0, 0.050, 0.010), 0.050 * k, 0.056 * k], [Vector3(0, 0.0, 0.004), 0.080 * k, 0.088 * k], [Vector3(0, -0.110, 0.0), 0.080 * k, 0.090 * k], [Vector3(0, -0.230, -0.004), 0.069 * k, 0.078 * k], [Vector3(0, -0.350, -0.004), 0.055 * k, 0.060 * k], [Vector3(0, -THIGH, -0.002), 0.048 * k, 0.051 * k], [Vector3(0, -THIGH - 0.030, 0.0), 0.034 * k, 0.036 * k]],
			func(u: float, _a: float) -> Color: return cloth if not shorts or u < 3.55 else skin,
			func(u: float, a: float) -> float: return (0.004 if shorts and u < 3.55 else 0.0) + 0.005 * _by(a, -PI * 0.5 + sg * 0.5, 0.8) * exp(-pow(u - 3.7, 2.0)), 18, 5)
		var s := Builder.new()
		_skin(s, [[Vector3(0, 0.024, -0.002), 0.034 * k, 0.036 * k], [Vector3(0, -0.020, -0.004), 0.048 * k, 0.050 * k], [Vector3(0, -0.090, 0.006), 0.048 * k, 0.053 * k], [Vector3(0, -0.170, 0.012), 0.050 * k, 0.057 * k], [Vector3(0, -0.280, 0.008), 0.038 * k, 0.043 * k], [Vector3(0, -0.385, 0.002), 0.028 * k, 0.033 * k], [Vector3(0, -SHIN - 0.010, 0.0), 0.030 * k, 0.036 * k]],
			func(u: float, _a: float) -> Color: return sock if u > 4.35 else skin,
			func(u: float, a: float) -> float: return 0.007 * k * (_by(a, PI * 0.5 - 0.55, 0.7) + _by(a, PI * 0.5 + 0.55, 0.6)) * exp(-pow(u - 2.7, 2.0) * 1.2) + (0.003 if u > 4.35 else 0.0), 18, 5)
		var f := Builder.new()
		_skin(f, [[Vector3(0, -0.018, 0.066), 0.020, 0.030], [Vector3(0, -0.022, 0.046), 0.033, 0.043], [Vector3(0, -0.024, 0.004), 0.036, 0.047], [Vector3(0, -0.038, -0.050), 0.039, 0.034], [Vector3(0, -0.050, -0.110), 0.042, 0.024], [Vector3(0, -0.055, -0.150), 0.030, 0.017], [Vector3(0, -0.056, -0.166), 0.010, 0.008]],
			func(u: float, a: float) -> Color: return Paint.k("1f1e22") if sin(a) < -0.55 else (Color(shoe * 1.7, 1.0) if shorts and absf(u - 2.6) < 0.10 else shoe), Callable(), 16, 4)
		f.box(Vector3(0, -0.079, -0.062), Vector3(0.085, 0.014, 0.060), Paint.k("4b4a50"))
		var set_: Array = []
		for b: Builder in [t, s, f]:
			var node := Node3D.new()
			add_child(node)
			_part(b, node)
			set_.append(node)
		legs.append(set_)


func _aim(node: Node3D, from: Vector3, to: Vector3) -> void:
	var y := (from - to).normalized()
	var x := Vector3.RIGHT
	node.transform = Transform3D(Basis(x, y, x.cross(y)).orthonormalized(), from)


## Turns wheels and cranks and bends the legs. `cadence` in turns per second.
func pose(delta: float, speed: float, cadence: float, t: float) -> void:
	for w in wheels:
		w.rotate_x(-speed / WHEEL * delta)
	turn = fposmod(turn - cadence * TAU * delta, TAU)
	crank.rotation.x = turn
	var beat := sin(turn * 2.0)
	body.position = Vector3(0, beat * 0.006, 0)
	body.rotation = Vector3(0, 0, sin(turn) * (0.018 if grandma else 0.028))
	head.rotation = Vector3(-0.04 + sin(t * 0.9) * 0.03, sin(t * 0.43 + (2.0 if grandma else 0.0)) * 0.16, 0)
	for i in 2:
		var sg := -1.0 if i == 0 else 1.0
		var a := turn + (PI if i == 0 else 0.0)
		var pedal := BB + Vector3(sg * 0.135, cos(a) * CRANK, sin(a) * CRANK)
		var ankle := pedal + Vector3(0, 0.085, 0.055)
		var h := hip + Vector3(sg * 0.085, 0, 0)
		ankle.x = h.x + sg * 0.03
		var d := ankle - h
		var l := minf(d.length(), THIGH + SHIN - 0.002)
		var along := d.normalized()
		var x := (THIGH * THIGH - SHIN * SHIN + l * l) / (2.0 * l)
		var fwd := (Vector3.FORWARD - along * Vector3.FORWARD.dot(along)).normalized()
		var knee := h + along * x + fwd * sqrt(maxf(THIGH * THIGH - x * x, 0.0))
		_aim(legs[i][0], h, knee)
		_aim(legs[i][1], knee, ankle)
		legs[i][2].transform = Transform3D(Basis(Vector3.RIGHT, 0.18 + sin(a) * 0.16), ankle)


## Sets the rider on the lane, in its light.
func place(d: float, lat: float, delta: float) -> void:
	var p := Course.at(d, lat) + Vector3.UP * 0.05
	var fwd := Course.dir(d)
	var side := Course.right(d)
	var up := side.cross(fwd).normalized()
	var bend := Course.dir(d + 6.0).signed_angle_to(fwd, Vector3.UP)
	transform = Transform3D(Basis.looking_at(fwd, up) * Basis(Vector3.BACK, -clampf(bend * 0.8, -0.2, 0.2)), p)
	var want := Paint.sun_at(p.x + 0.4, p.z - 0.4)
	light = lerpf(light, want, 1.0 - exp(-delta * 9.0))
	solid.set_shader_parameter("figure_light", light)
	cast.set_shader_parameter("plane_at", p)
	cast.set_shader_parameter("plane_n", up)
	cast.set_shader_parameter("strength", light)


## A drawn face on the ball `r` at `c`: small dark eyes, brows, a small nose, a
## smile. Small features carry no outline (alpha under 0.9).
func _face(h: Builder, c: Vector3, r: Vector3, brow: Color, skin: Color) -> void:
	var on := func(x: float, y: float, out: float) -> Vector3:
		var z := sqrt(maxf(1.0 - x * x - y * y, 0.0))
		return c + Vector3(x, y, -z) * r * out
	var ink := Paint.k("2e2428", 0.75)
	for sg: float in [-1.0, 1.0]:
		h.ball(on.call(sg * 0.37, 0.05, 0.985), Vector3(0.0080, 0.0085, 0.004), ink, 6, 10)
		h.tube(on.call(sg * 0.24, 0.36, 1.0), on.call(sg * 0.50, 0.34, 1.0), 0.0045, 0.003, brow, 5)
	h.ball(on.call(0.0, -0.10, 1.0), Vector3(0.011, 0.018, 0.017), Color(skin, 0.75), 5, 8)
	var mouth := Paint.k("a8483c", 0.75)
	for i in 6:
		var a := lerpf(-0.22, 0.22, i / 6.0)
		var b := lerpf(-0.22, 0.22, (i + 1) / 6.0)
		h.tube(on.call(a, -0.44 + a * a * 2.2, 1.005), on.call(b, -0.44 + b * b * 2.2, 1.005), 0.0026, 0.0026, mouth, 5)


## Stands the rider at a place (the live ride's road), leaning into its bends.
func stand(p: Vector3, fwd: Vector3, bend: float, sun: float, delta: float) -> void:
	var up := Vector3(-fwd.z, 0, fwd.x).normalized().cross(fwd).normalized()
	transform = Transform3D(Basis.looking_at(fwd, up) * Basis(Vector3.BACK, -bend), p)
	light = lerpf(light, sun, 1.0 - exp(-delta * 7.0))
	solid.set_shader_parameter("figure_light", light)
	cast.set_shader_parameter("plane_at", p)
	cast.set_shader_parameter("plane_n", up)
	cast.set_shader_parameter("strength", light * 0.9)


var worn := -1


## What grandma has earned over the kilometres: 1 a hat full of flowers, 2 a spotted cardigan,
## 4 a golden bicycle.
func dress(bits: int) -> void:
	if bits == worn:
		return
	worn = bits
	if extras:
		extras.queue_free()
	extras = Node3D.new()
	head.add_child(extras)
	if not grandma:
		return
	if bits & 1:
		var b := Builder.new()
		for i in 14:
			var a := i * TAU / 14.0
			b.ball(Vector3(cos(a) * 0.104, 0.216 + 0.010 * (i % 2), 0.004 + sin(a) * 0.116), Vector3.ONE * (0.017 + 0.004 * (i % 3)), Paint.k(["c9604f", "e6d9b8", "d9a24a", "a97aa8"][i % 4]), 5, 7)
		_part(b, extras)
	if bits & 2:
		var b := Builder.new()
		for row in 7:
			for i in 11:
				var u := 1.3 + row * 0.58
				var a := (i + 0.5 * (row % 2)) * TAU / 11.0
				var k := _ring_at(CARDIGAN, u)
				var out := Vector3(cos(a), 0, sin(a))
				b.ball((k[0] as Vector3) + out * Vector3(float(k[1]) + 0.004, 0, float(k[2]) + 0.004), Vector3.ONE * 0.0135, Paint.k("5a3f2a", 0.8), 5, 7)
		var mi := _part(b, body)
		extras.tree_exiting.connect(mi.queue_free)
	if bits & 4:
		var b := Builder.new()
		var gold := Paint.k("c2953c")
		for p: Array in [[BB, Vector3(0, 0.86, 0.26)], [BB + Vector3(0, 0.05, 0), Vector3(0, 0.44, -0.16)], [Vector3(0, 0.44, -0.16), Vector3(0, 0.74, -0.36)]]:
			b.tube(p[0], p[1], 0.029, 0.029, gold)
		for w: Vector3 in [Vector3(0, WHEEL, 0.50), Vector3(0, WHEEL, -0.56)]:
			for i in 9:
				var a0 := lerpf(-1.4, 1.5, i / 9.0)
				var a1 := lerpf(-1.4, 1.5, (i + 1) / 9.0)
				b.tube(w + Vector3(0, cos(a0), sin(a0)) * 0.375, w + Vector3(0, cos(a1), sin(a1)) * 0.375, 0.025, 0.025, gold, 6, false)
			for sg: float in [-1.0, 1.0]:
				var o := Vector3(sg * 0.05, 0, 0)
				if w.z > 0.0:
					b.tube(BB + o * 0.6, w + o, 0.016, 0.015, gold, 6)
					b.tube(Vector3(0, 0.78, 0.26) + o * 0.3, w + o, 0.015, 0.015, gold, 6)
				else:
					b.tube(Vector3(0, 0.74, -0.36) + o * 0.7, w + o, 0.019, 0.015, gold, 6)
		var mi := _part(b, self)
		extras.tree_exiting.connect(mi.queue_free)


## Her rockets.
func boost(on: bool) -> void:
	if on and flame == null:
		var b := Builder.new()
		for sg: float in [-1.0, 1.0]:
			b.tube(Vector3(sg * 0.17, 0.80, 0.42), Vector3(sg * 0.17, 0.80, 0.86), 0.055, 0.065, Paint.k("8c4434"), 9)
			b.tube(Vector3(sg * 0.17, 0.80, 0.86), Vector3(sg * 0.17, 0.80, 1.55), 0.055, 0.004, Color(Color(6.0, 2.6, 0.6), 0.3), 8)
		flame = _part(b, self)
	if flame:
		flame.visible = on


## A pale rider: your best ride, going along with you.
func fade() -> void:
	for n in find_children("*", "MeshInstance3D", true, false):
		(n as MeshInstance3D).transparency = 0.0
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(0.85, 0.93, 1.0, 0.30)
	for n in find_children("*", "MeshInstance3D", true, false):
		(n as MeshInstance3D).material_override = m
