class_name Rider
extends Node3D
## A rider on a bicycle: a drawn figure (flat colours in two tones, a fine outline) whose legs
## follow the cranks. The young rider leans on a light road bicycle; grandma sits upright on
## her town bicycle, straw hat, cardigan and a scarf in the wind, bread and flowers in front.

const WHEEL := 0.34
const CRANK := 0.17
const THIGH := 0.46
const SHIN := 0.46
const BB := Vector3(0, 0.30, 0.06) # bottom bracket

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
	var paint := Paint.k("4f8f8c" if grandma else "f0ead8")
	var steel := Paint.k("c9c6bf")
	var dark := Paint.k("3a3438")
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
	b.ball(seat + Vector3(0, 0.08, 0.03), Vector3(0.10, 0.045, 0.15) if grandma else Vector3(0.075, 0.035, 0.15), Paint.k("7a4b34"), 6, 10)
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
		b.box(rear + Vector3(0, 0.52, 0.06), Vector3(0.26, 0.17, 0.30), Paint.k("c99a63"))
		b.box(rear + Vector3(0, 0.52, 0.06), Vector3(0.27, 0.18, 0.03), Paint.k("b8483c"))
	else:
		var top := stem + Vector3(0, 0.09, -0.06)
		b.tube(stem + Vector3(0, 0.06, 0), top, 0.014, 0.014, steel, 6)
		b.tube(top - Vector3(0.20, 0, 0), top + Vector3(0.20, 0, 0), 0.014, 0.014, dark, 6)
		for sg: float in [-1.0, 1.0]:
			b.tube(top + Vector3(sg * 0.20, 0, 0), top + Vector3(sg * 0.20, 0.01, -0.10), 0.017, 0.019, dark, 6)
			b.tube(top + Vector3(sg * 0.20, 0.01, -0.10), top + Vector3(sg * 0.20, -0.11, -0.11), 0.017, 0.015, dark, 6)
			b.tube(top + Vector3(sg * 0.20, -0.11, -0.11), top + Vector3(sg * 0.20, -0.13, 0.02), 0.015, 0.015, dark, 6)
		b.tube(Vector3(0, 0.42, 0.0), Vector3(0, 0.62, -0.10), 0.034, 0.034, Paint.k("d8b25a"), 8)
	_part(b, self)
	for at: Vector3 in [rear, front]:
		var w := Builder.new()
		w.ring(Vector3.ZERO, WHEEL - 0.018, 0.020 if grandma else 0.015, dark if not grandma else Paint.k("e9dcc0"))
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


func _arm(b: Builder, sg: float, sh: Vector3, el: Vector3, hand: Vector3, sleeve: Color, skin: Color, thick: float, long: bool) -> void:
	var m := Vector3(sg, 1, 1)
	b.ball(sh * m, Vector3.ONE * thick * 1.12, sleeve, 6, 10)
	b.tube(sh * m, el * m, thick, thick * 0.82, sleeve, 9, false)
	b.ball(el * m, Vector3.ONE * thick * 0.82, sleeve if long else skin, 6, 9)
	b.tube(el * m, hand * m, thick * 0.80, thick * 0.60, sleeve if long else skin, 9)
	b.ball(hand * m, Vector3(0.040, 0.036, 0.052), skin, 6, 9)


func _young() -> void:
	hip = Vector3(0, 0.97, 0.24)
	var jersey := Paint.k("d9573f")
	var cream := Paint.k("f3e6c8")
	var skin := Paint.k("e8b48e")
	var shorts := Paint.k("3b4660")
	var b := Builder.new()
	# A bent back: rings of an oval trunk along a curve from the hips to the neck.
	var line := [[Vector3(0, 0.95, 0.27), 0.150, 0.125, shorts], [Vector3(0, 1.05, 0.21), 0.152, 0.125, jersey], [Vector3(0, 1.17, 0.11), 0.155, 0.120, jersey], [Vector3(0, 1.27, 0.0), 0.168, 0.118, cream], [Vector3(0, 1.335, -0.09), 0.172, 0.108, jersey], [Vector3(0, 1.375, -0.165), 0.125, 0.085, jersey], [Vector3(0, 1.41, -0.21), 0.058, 0.055, jersey]]
	_trunk(b, line)
	for sg: float in [-1.0, 1.0]:
		_arm(b, sg, Vector3(0.165, 1.325, -0.115), Vector3(0.215, 1.13, -0.23), Vector3(0.20, 0.995, -0.46), jersey, skin, 0.050, false)
	# Three pockets on the small of the back, a banana showing.
	b.tube(Vector3(0.06, 1.13, 0.27), Vector3(0.075, 1.21, 0.255), 0.017, 0.013, Paint.k("f0cc4a"), 6)
	_part(b, body)
	head.position = Vector3(0, 1.41, -0.21)
	var h := Builder.new()
	h.tube(Vector3(0, -0.03, 0.02), Vector3(0, 0.09, -0.03), 0.050, 0.046, skin, 9)
	h.ball(Vector3(0, 0.17, -0.055), Vector3(0.100, 0.114, 0.108), skin, 12, 18)
	_face(h, Vector3(0, 0.165, -0.055), Vector3(0.100, 0.114, 0.108), Paint.k("4a3630", 0.75), skin)
	for sg: float in [-1.0, 1.0]:
		h.ball(Vector3(sg * 0.093, 0.155, -0.04), Vector3(0.016, 0.030, 0.022), skin, 5, 7)
	# Dark hair under a round cream helmet, its three bands.
	h.ball(Vector3(0, 0.155, -0.012), Vector3(0.106, 0.10, 0.100), Paint.k("4a3630"), 8, 12)
	h.ball(Vector3(0, 0.215, -0.045), Vector3(0.119, 0.092, 0.144), cream, 9, 14)
	for x: float in [-0.055, 0.0, 0.055]:
		h.ball(Vector3(x, 0.222, -0.045), Vector3(0.012, 0.092 - absf(x) * 0.2, 0.140 - absf(x) * 0.25), jersey, 8, 10)
	_part(h, head)
	_legs(shorts, skin, Paint.k("f3e6c8"), Paint.k("4a3a3a"), 0.074, 0.46)


func _grandma() -> void:
	hip = Vector3(0, 0.97, 0.25)
	var dress := Paint.k("4d6596")
	var cardigan := Paint.k("e0a849")
	var skin := Paint.k("f0c3a0")
	var white := Paint.k("e6e2dc")
	var b := Builder.new()
	var line := [[Vector3(0, 0.90, 0.24), 0.215, 0.20, dress], [Vector3(0, 1.02, 0.24), 0.205, 0.19, cardigan], [Vector3(0, 1.14, 0.22), 0.19, 0.175, cardigan], [Vector3(0, 1.27, 0.19), 0.188, 0.165, cardigan], [Vector3(0, 1.38, 0.165), 0.175, 0.135, cardigan], [Vector3(0, 1.45, 0.15), 0.115, 0.10, cardigan], [Vector3(0, 1.49, 0.14), 0.06, 0.06, white]]
	_trunk(b, line)
	# The skirt over the knees, spotted, its hem lifted by the wind.
	b.lathe(Vector3(0, 0.62, 0.10), PackedVector2Array([Vector2(0.255, 0.0), Vector2(0.262, 0.05), Vector2(0.245, 0.18), Vector2(0.20, 0.36)]), dress, 18, Vector3(0.86, 1.0, 1.35), [white, dress, dress])
	for i in 26:
		var a := i * 2.4
		var y := 0.09 + 0.24 * fposmod(i * 0.37, 1.0)
		var r := lerpf(0.262, 0.215, y / 0.33)
		b.ball(Vector3(cos(a) * r * 0.865, 0.62 + y, 0.10 + sin(a) * r * 1.36), Vector3.ONE * 0.015, white, 4, 6)
	for sg: float in [-1.0, 1.0]:
		_arm(b, sg, Vector3(0.185, 1.375, 0.15), Vector3(0.265, 1.17, 0.05), Vector3(0.262, 1.10, -0.16), cardigan, skin, 0.058, true)
	# The scarf: a knot at the neck, two tails that flutter behind.
	var red := Paint.k("cf4a3c")
	b.ring(Vector3(0, 0, 0), 0.001, 0.0005, red, 3)
	b.lathe(Vector3(0, 1.44, 0.145), PackedVector2Array([Vector2(0.105, 0.0), Vector2(0.115, 0.035), Vector2(0.080, 0.08)]), red, 14)
	for tail in 2:
		var p := Vector3(0.03 - tail * 0.06, 1.46, 0.25)
		var first := b.v.size()
		for i in 8:
			var q := p + Vector3(-0.012 + tail * 0.03, 0.014 - i * 0.007, 0.082)
			var c := red
			c.a = lerpf(0.5, 0.0, i / 7.0) if i > 0 else 0.5
			var wd := 0.045 + i * 0.004
			for f: float in [-1.0, 1.0]:
				b.quad(p + Vector3(-wd, f * 0.004, 0), p + Vector3(wd, f * 0.004, 0), q + Vector3(wd, f * 0.004, 0), q + Vector3(-wd, f * 0.004, 0), c, Vector3(0, f, 0))
			p = q
		for i in range(first, b.v.size()): # looser towards the end, without a break between folds
			var c := red
			c.a = 0.499 * (1.0 - clampf((b.v[i].z - 0.25) / 0.66, 0.0, 1.0))
			b.c[i] = c
	_part(b, body)
	head.position = Vector3(0, 1.49, 0.13)
	var h := Builder.new()
	h.tube(Vector3(0, -0.04, 0.01), Vector3(0, 0.08, 0), 0.048, 0.046, skin, 9)
	h.ball(Vector3(0, 0.165, -0.015), Vector3(0.116, 0.116, 0.112), skin, 12, 18)
	_face(h, Vector3(0, 0.160, -0.015), Vector3(0.116, 0.116, 0.112), Paint.k("8a8078", 0.75), skin)
	var hair := Paint.k("cfcbc8")
	h.ball(Vector3(0, 0.190, 0.040), Vector3(0.121, 0.112, 0.105), hair, 9, 13)
	h.ball(Vector3(0, 0.155, 0.150), Vector3(0.062, 0.060, 0.056), hair, 8, 11) # her bun
	h.tube(Vector3(-0.075, 0.185, 0.155), Vector3(0.075, 0.135, 0.150), 0.006, 0.006, red, 5)
	for sg: float in [-1.0, 1.0]:
		h.ball(Vector3(sg * 0.066, 0.130, -0.092), Vector3(0.022, 0.015, 0.016), Paint.k("eda58c", 0.75), 5, 8)
		h.ring_z(Vector3(sg * 0.044, 0.166, -0.134), 0.032, 0.0032, Paint.k("9a6a3a", 0.75))
	# A wide straw hat and its ribbon.
	var straw := Paint.k("e9cd8a")
	h.lathe(Vector3(0, 0.235, 0.01), PackedVector2Array([Vector2(0.0, 0.0), Vector2(0.24, -0.028), Vector2(0.252, -0.020), Vector2(0.13, 0.018), Vector2(0.126, 0.062), Vector2(0.112, 0.112), Vector2(0.062, 0.140), Vector2(0.0, 0.146)]), straw, 20, Vector3.ONE, [Paint.k("c9a866"), straw, straw, red, straw, straw, straw])
	_part(h, head)
	_legs(dress, Paint.k("e9dcc8"), Paint.k("e9dcc8"), Paint.k("8a4a38"), 0.066, 0.0)


func _trunk(b: Builder, line: Array) -> void:
	var sides := 16
	for i in line.size() - 1:
		var p: Array = line[i]
		var q: Array = line[i + 1]
		var tp: Vector3 = ((line[i + 1][0] as Vector3) - (line[maxi(i - 1, 0)][0] as Vector3)).normalized()
		var tq: Vector3 = ((line[mini(i + 2, line.size() - 1)][0] as Vector3) - (p[0] as Vector3)).normalized()
		var up := tp.cross(Vector3.RIGHT).normalized()
		var uq := tq.cross(Vector3.RIGHT).normalized()
		for j in sides:
			var a := TAU * j / sides
			var e := TAU * (j + 1) / sides
			var n0: Vector3 = (Vector3.RIGHT * cos(a) * p[2] + up * sin(a) * p[1]).normalized()
			var n1: Vector3 = (Vector3.RIGHT * cos(e) * p[2] + up * sin(e) * p[1]).normalized()
			var n2: Vector3 = (Vector3.RIGHT * cos(e) * q[2] + uq * sin(e) * q[1]).normalized()
			var n3: Vector3 = (Vector3.RIGHT * cos(a) * q[2] + uq * sin(a) * q[1]).normalized()
			var p0: Vector3 = p[0] + Vector3.RIGHT * cos(a) * p[1] + up * sin(a) * p[2]
			var p1: Vector3 = p[0] + Vector3.RIGHT * cos(e) * p[1] + up * sin(e) * p[2]
			var p2: Vector3 = q[0] + Vector3.RIGHT * cos(e) * q[1] + uq * sin(e) * q[2]
			var p3: Vector3 = q[0] + Vector3.RIGHT * cos(a) * q[1] + uq * sin(a) * q[2]
			b.tri(p0, p1, p2, n0, n1, n2, p[3])
			b.tri(p0, p2, p3, n0, n2, n3, p[3])
	b.ball(line[0][0], Vector3(line[0][1], line[0][2] * 0.9, line[0][2]), line[0][3], 8, 16)


func _legs(cloth: Color, skin: Color, sock: Color, shoe: Color, thick: float, shorts_to: float) -> void:
	# Each piece is modelled along -Y from its joint, then turned by the cranks (see pose).
	for sg: float in [-1.0, 1.0]:
		var t := Builder.new()
		t.ball(Vector3.ZERO, Vector3.ONE * thick * 1.12, cloth, 7, 10)
		if shorts_to > 0.0:
			t.tube(Vector3.ZERO, Vector3(0, -THIGH * 0.68, 0), thick * 1.12, thick * 0.92, cloth, 11)
		t.tube(Vector3.ZERO, Vector3(0, -THIGH, 0), thick * 1.02, thick * 0.70, skin if shorts_to > 0.0 else cloth, 11, false)
		t.ball(Vector3(0, -THIGH, 0), Vector3.ONE * thick * 0.71, skin if shorts_to > 0.0 else cloth, 7, 10)
		var s := Builder.new()
		s.tube(Vector3.ZERO, Vector3(0, -SHIN * 0.32, 0.012), thick * 0.70, thick * 0.74, skin if shorts_to > 0.0 else cloth, 10, false)
		s.tube(Vector3(0, -SHIN * 0.32, 0.012), Vector3(0, -SHIN * 0.72, 0.004), thick * 0.74, thick * 0.50, skin, 10, false)
		s.tube(Vector3(0, -SHIN * 0.70, 0.004), Vector3(0, -SHIN, 0), thick * 0.54, thick * 0.46, sock, 10)
		var f := Builder.new()
		f.ball(Vector3(0, -0.035, -0.05), Vector3(0.042, 0.036, 0.125), shoe, 7, 11)
		f.ball(Vector3(0, -0.005, 0.03), Vector3(0.040, 0.044, 0.050), shoe, 6, 9)
		f.box(Vector3(0, -0.075, -0.06), Vector3(0.09, 0.016, 0.07), Paint.k("55505a"))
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


## A drawn face on the ball `r` at `c`: tall dark eyes with their spark, brows, a small nose, a
## smile. Small features carry no outline (alpha under 0.9).
func _face(h: Builder, c: Vector3, r: Vector3, brow: Color, skin: Color) -> void:
	var on := func(x: float, y: float, out: float) -> Vector3:
		var z := sqrt(maxf(1.0 - x * x - y * y, 0.0))
		return c + Vector3(x, y, -z) * r * out
	var ink := Paint.k("2e2428", 0.75)
	for sg: float in [-1.0, 1.0]:
		h.ball(on.call(sg * 0.37, 0.05, 0.985), Vector3(0.0125, 0.021, 0.006), ink, 6, 10)
		h.ball(on.call(sg * 0.37 - 0.03, 0.13, 1.04), Vector3(0.0042, 0.0055, 0.003), Paint.k("fffaf0", 0.75), 4, 6)
		h.tube(on.call(sg * 0.24, 0.36, 1.0), on.call(sg * 0.50, 0.34, 1.0), 0.0045, 0.003, brow, 5)
	h.ball(on.call(0.0, -0.10, 1.0), Vector3(0.013, 0.013, 0.016), Color(skin, 0.75), 5, 8)
	var mouth := Paint.k("a8483c", 0.75)
	for i in 6:
		var a := lerpf(-0.22, 0.22, i / 6.0)
		var b := lerpf(-0.22, 0.22, (i + 1) / 6.0)
		h.tube(on.call(a, -0.44 + a * a * 2.2, 1.005), on.call(b, -0.44 + b * b * 2.2, 1.005), 0.0036, 0.0036, mouth, 5)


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
			b.ball(Vector3(cos(a) * 0.135, 0.262 + 0.012 * (i % 2), 0.01 + sin(a) * 0.135), Vector3.ONE * (0.026 + 0.006 * (i % 3)), Paint.k(["c9604f", "e6d9b8", "d9a24a", "a97aa8"][i % 4]), 5, 7)
		_part(b, extras)
	if bits & 2:
		var b := Builder.new()
		for i in 34:
			var a := i * 2.4
			var y := 1.05 + 0.32 * fposmod(i * 0.37, 1.0)
			b.ball(Vector3(cos(a) * 0.196, y, 0.21 + sin(a) * 0.180), Vector3(0.018, 0.022, 0.018), Paint.k("4a3424"), 4, 6)
		var mi := _part(b, body)
		extras.tree_exiting.connect(mi.queue_free)
	if bits & 4:
		var b := Builder.new()
		for p: Array in [[BB, Vector3(0, 0.86, 0.26)], [BB + Vector3(0, 0.05, 0), Vector3(0, 0.44, -0.16)], [Vector3(0, 0.44, -0.16), Vector3(0, 0.74, -0.36)]]:
			b.tube(p[0], p[1], 0.029, 0.029, Paint.k("d9a83a"))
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
