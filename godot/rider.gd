class_name Rider
extends Node3D
## A rider on a bicycle. The figures are modelled once (sculpt/, baked/figures.bin): one soft
## skin, moved here by a few bones that follow the cranks, the bars and the breath. You: a
## professional racer, low on a carbon machine. Grandma: small, round and fearless, in a flying
## jacket and goggles; bread in front, a rocket on each side, her cat in the back.

const WHEEL := 0.34
const CRANK := 0.17
const BB := Vector3(0, 0.30, 0.06) # bottom bracket
enum { BIKE, HIPS, CHEST, HEAD, ARM, FORE = 6, THIGH = 8, SHIN = 10, FOOT = 12, PET = 14, HAND, BONES = 17 }

static var kit := Callable() # makes a material (the live scene has its own light)
static var figures := {} # name -> [mesh, joints and the rest]

var grandma := false
var flame: MeshInstance3D
var extras: Node3D
var solid: ShaderMaterial
var line: ShaderMaterial
var cast: ShaderMaterial
var wheels: Array[Node3D] = []
var spokes: Array[MeshInstance3D] = []
var spin: ShaderMaterial
var crank: Node3D
var bones: Skeleton3D
var j := {} # the joints as modelled
var rest: Array[Transform3D] = [] # each bone's frame as modelled, undone
var more := {}
var turn := 0.0
var light := 1.0
var gale := 0.0
var stood := 0.0 # out of the saddle, 0..1
var gust := 0.0 # how hard the wind blows on top of the ride's own, 0..1
var braces := 0.0 # she puts her head down into the wind, 0..1
var dares := 0.0 # she looks back at you, one eyebrow up, 0..1
var waves := 0.0 # she turns round and waves, 0..1
var climbs := false # the road asks for it: out of the saddle now and then
var size := 1.0


## Reads the modelled figures: plain arrays, laid out by sculpt/kit.mjs.
static func load_figures() -> void:
	var raw := FileAccess.get_file_as_bytes("res://baked/figures.bin")
	var all := raw.slice(4).decompress(raw.decode_u32(0), FileAccess.COMPRESSION_ZSTD)
	var at := 4 + all.decode_u32(0)
	var head: Dictionary = JSON.parse_string(all.slice(4, at).get_string_from_utf8())
	for name: String in head:
		var f: Dictionary = head[name]
		var part := func(k: String) -> PackedByteArray: return all.slice(at + int(f[k][0]), at + int(f[k][0]) + int(f[k][1]))
		var a := []
		a.resize(Mesh.ARRAY_MAX)
		a[Mesh.ARRAY_VERTEX] = (part.call("p") as PackedByteArray).to_vector3_array()
		a[Mesh.ARRAY_NORMAL] = (part.call("n") as PackedByteArray).to_vector3_array()
		a[Mesh.ARRAY_COLOR] = (part.call("c") as PackedByteArray).to_color_array()
		a[Mesh.ARRAY_TEX_UV] = (part.call("uv") as PackedByteArray).to_vector2_array()
		a[Mesh.ARRAY_TEX_UV2] = (part.call("uv2") as PackedByteArray).to_vector2_array()
		a[Mesh.ARRAY_BONES] = (part.call("b") as PackedByteArray).to_int32_array()
		a[Mesh.ARRAY_WEIGHTS] = (part.call("w") as PackedByteArray).to_float32_array()
		a[Mesh.ARRAY_INDEX] = (part.call("i") as PackedByteArray).to_int32_array()
		var m := ArrayMesh.new()
		m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
		m.custom_aabb = AABB(Vector3(-1.2, -0.4, -1.5), Vector3(2.4, 2.6, 3.2))
		figures[name] = [m, f.more]


func setup(is_grandma: bool) -> void:
	grandma = is_grandma
	size = 0.95 if grandma else 1.0
	if figures.is_empty():
		load_figures()
	solid = kit.call("figure") if kit.is_valid() else Paint.mat("figure")
	line = Paint.mat("outline")
	cast = Paint.mat("cast")
	solid.next_pass = line
	line.next_pass = cast
	spin = Paint.mat("spin")
	_bicycle()
	var f: Array = figures["grandma" if grandma else "young"]
	more = f[1]
	for k: String in more.joints:
		if more.joints[k] is Array:
			j[k] = _v(more.joints[k])
	bones = Skeleton3D.new()
	for i in BONES:
		bones.add_bone(str(i))
		rest.append(Transform3D.IDENTITY)
	add_child(bones)
	for i in 2:
		var m := Vector3(-1.0 if i == 0 else 1.0, 1, 1)
		rest[ARM + i] = _frame(j.shoulder * m, j.elbow * m, j.hand * m).affine_inverse()
		rest[FORE + i] = _frame(j.elbow * m, j.hand * m, j.shoulder * m, true).affine_inverse()
		rest[THIGH + i] = _frame(j.hip * m, j.knee * m, j.ankle * m).affine_inverse()
		rest[SHIN + i] = _frame(j.knee * m, j.ankle * m, j.hip * m, true).affine_inverse()
	var skin := Skin.new()
	for i in BONES:
		skin.add_bind(i, Transform3D.IDENTITY)
	var mi := MeshInstance3D.new()
	mi.mesh = f[0]
	mi.skin = skin
	mi.material_override = solid
	bones.add_child(mi)
	mi.skeleton = NodePath("..")


static func _v(a: Array) -> Vector3:
	return Vector3(a[0], a[1], a[2])


func _part(b: Builder, parent: Node3D) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = b.mesh()
	mi.material_override = solid
	mi.extra_cull_margin = 4.0
	parent.add_child(mi)
	return mi


## A bone's frame: from one joint to the next, hinged across the plane of the limb.
static func _frame(from: Vector3, to: Vector3, other: Vector3, lower := false) -> Transform3D:
	var y := (from - to).normalized()
	var x := (y.cross(other - to) if not lower else (other - from).cross(-y)).normalized()
	return Transform3D(Basis(x, y, x.cross(y)), from)


## Where the middle joint of a limb goes, bent towards `way`.
static func _bend(a: Vector3, c: Vector3, la: float, lb: float, way: Vector3) -> Vector3:
	var d := c - a
	var l := clampf(d.length(), absf(la - lb) + 0.01, la + lb - 0.002)
	var z := d.normalized()
	var x := (la * la - lb * lb + l * l) / (2.0 * l)
	return a + z * x + (way - z * way.dot(z)).normalized() * sqrt(maxf(la * la - x * x, 0.0))


static func _about(p: Vector3, b: Basis) -> Transform3D:
	return Transform3D(b, p - b * p)


func _town_bicycle() -> void:
	var paint := Paint.k("2f5f5c")
	var cream := Paint.k("d9a94a")
	var steel := Paint.k("c4c4bf")
	var hide := Paint.k("8a5530")
	var rear := Vector3(0, WHEEL, 0.50)
	var front := Vector3(0, WHEEL, -0.56)
	var seat := Vector3(0, 0.84, 0.255)
	var stem := Vector3(0, 0.87, -0.365)
	var b := Builder.new()
	b.tube(BB, seat, 0.0165, 0.0165, paint, 10)
	b.tube(seat - Vector3(0, 0.035, 0), seat, 0.0205, 0.0205, cream, 10)
	# A low swan-neck frame, bent like a branch.
	for off in 2:
		var last := BB + Vector3(0, 0.02 + off * 0.10, 0.0 if off == 0 else 0.022)
		for i in 9:
			var t := (i + 1) / 9.0
			var q := (BB + Vector3(0, 0.02 + off * 0.10, 0.022 * off)).lerp(stem - Vector3(0, 0.17 - off * 0.09, 0), t) - Vector3(0, sin(PI * t) * 0.085, 0)
			b.tube(last, q, 0.0165, 0.0165, paint, 9)
			last = q
	b.tube(stem - Vector3(0, 0.17, 0.018), stem + Vector3(0, 0.03, 0.004), 0.0195, 0.0195, paint, 10)
	b.tube(stem - Vector3(0, 0.17, 0.018), stem - Vector3(0, 0.155, 0.016), 0.0225, 0.0225, cream, 10)
	for sg: float in [-1.0, 1.0]:
		var o := Vector3(sg * 0.05, 0, 0)
		b.tube(BB + o * 0.6, rear + o, 0.010, 0.0085, paint, 7)
		b.tube(seat - Vector3(0, 0.05, 0) + o * 0.3, rear + o, 0.0085, 0.0085, paint, 7)
		var last := stem - Vector3(0, 0.175, 0.018) + o * 0.7 # the fork, raked forward
		for i in 6:
			var t := (i + 1) / 6.0
			var q := (stem - Vector3(0, 0.175, 0.018) + o * 0.7).lerp(front + o, t) + Vector3(0, 0, sin(PI * t) * 0.022)
			b.tube(last, q, 0.0125 - 0.0008 * i, 0.0118 - 0.0008 * i, paint, 7)
			last = q
	# A leather saddle, sprung, its nose forward.
	var wide := 0.088
	b.ball(seat + Vector3(0, 0.075, 0.075), Vector3(wide, 0.034, 0.085), hide, 8, 14)
	b.ball(seat + Vector3(0, 0.078, -0.015), Vector3(wide * 0.42, 0.026, 0.125), hide, 8, 12)
	b.tube(seat, seat + Vector3(0, 0.06, 0.02), 0.011, 0.011, steel, 7)
	for sg: float in [-1.0, 1.0]:
		b.tube(seat + Vector3(sg * 0.038, 0.012, 0.095), seat + Vector3(sg * 0.038, 0.055, 0.095), 0.013, 0.013, steel, 7)
	var top := stem + Vector3(0, 0.17, 0.02)
	b.tube(stem, top, 0.0115, 0.0115, steel, 8)
	for sg: float in [-1.0, 1.0]: # wide bars that sweep back to her hands
		var last := top
		for i in 8:
			var t := (i + 1) / 8.0
			var q := top + Vector3(sg * 0.262 * smoothstep(0.0, 0.8, t), 0.045 * sin(PI * minf(t * 1.1, 1.0)), 0.30 * t * t)
			b.tube(last, q, 0.0115 if t < 0.7 else 0.0175, 0.0115 if t < 0.6 else 0.0175, steel if t < 0.7 else hide, 8)
			last = q
	b.ball(top + Vector3(0.09, 0.055, 0.035), Vector3(0.024, 0.021, 0.024), steel, 7, 12) # the bell
	b.ball(stem + Vector3(0, -0.05, -0.085), Vector3(0.042, 0.042, 0.05), steel, 8, 14) # a lamp
	b.ball(stem + Vector3(0, -0.05, -0.108), Vector3(0.036, 0.036, 0.034), Paint.k("fff0bd"), 8, 14)
	for sg: float in [-1.0, 1.0]: # what bears the basket
		b.tube(front + Vector3(sg * 0.055, 0, 0), Vector3(sg * 0.10, 0.965, -0.64), 0.006, 0.006, steel, 5)
	_guard(b, rear, paint, cream, -0.75, 1.75)
	_guard(b, front, paint, cream, -1.05, 1.35)
	for sg: float in [-1.0, 1.0]: # the rack under the cat's basket
		b.tube(rear + Vector3(sg * 0.055, 0, 0), Vector3(sg * 0.075, 0.745, 0.60), 0.0065, 0.0065, steel, 5)
		b.tube(Vector3(sg * 0.075, 0.745, 0.40), Vector3(sg * 0.075, 0.745, 0.78), 0.008, 0.008, steel, 6)
	for i in 5:
		b.tube(Vector3(-0.075, 0.745, 0.42 + i * 0.085), Vector3(0.075, 0.745, 0.42 + i * 0.085), 0.006, 0.006, steel, 5)
	b.box(Vector3(0, 0.487, 0.872), Vector3(0.045, 0.055, 0.026), Paint.k("c23a2c"))
	_drive(b, rear, Paint.k("3a3438"), steel)
	_part(b, self)


## A racing machine: flat carbon tubes, deep rims, bars and stem in one piece.
func _race_bicycle() -> void:
	var paint := Paint.k("2a2d38")
	var red := Paint.k("d6402f")
	var cream := Paint.k("f3ecdc")
	var steel := Paint.k("a9abb0")
	var dark := Paint.k("222329")
	var rear := Vector3(0, WHEEL, 0.50)
	var front := Vector3(0, WHEEL, -0.56)
	var seat := Vector3(0, 0.872, 0.262)
	var stem := Vector3(0, 0.845, -0.365)
	var b := Builder.new()
	b.xf = Transform3D(Basis.from_scale(Vector3(0.52, 1, 1)), Vector3.ZERO) # tubes as blades
	var low := stem - Vector3(0, 0.145, 0.014)
	b.tube(BB, low, 0.041, 0.036, paint, 14)
	b.tube(BB.lerp(low, 0.34), BB.lerp(low, 0.66), 0.0420, 0.0402, red, 14, false)
	b.tube(BB.lerp(low, 0.665), BB.lerp(low, 0.70), 0.0402, 0.0400, cream, 14, false)
	b.tube(BB, seat - Vector3(0, 0.115, 0.014), 0.034, 0.028, paint, 14)
	b.tube(seat - Vector3(0, 0.115, 0.014), seat, 0.023, 0.021, dark, 12)
	b.tube(seat - Vector3(0, 0.165, 0.02), stem - Vector3(0, 0.022, 0), 0.025, 0.028, paint, 14)
	b.tube(low, stem + Vector3(0, 0.02, 0.002), 0.036, 0.033, paint, 14)
	b.tube(stem - Vector3(0, 0.055, 0.004), stem - Vector3(0, 0.040, 0.003), 0.0365, 0.0360, red, 14, false)
	b.ball(BB, Vector3(0.075, 0.046, 0.046), paint, 9, 14)
	b.xf = Transform3D.IDENTITY
	for sg: float in [-1.0, 1.0]:
		var o := Vector3(sg * 0.048, 0, 0)
		b.tube(BB + o * 0.7, rear + o, 0.0135, 0.0095, paint, 8)
		b.tube(seat - Vector3(0, 0.26, 0.04) + o * 0.3, rear + o, 0.0095, 0.0085, paint, 8) # stays set low
		b.tube(low + o * 0.75, front + o + Vector3(0, 0.02, 0.004), 0.0195, 0.0105, paint, 9)
		b.tube((low + o * 0.75).lerp(front + o, 0.62), (low + o * 0.75).lerp(front + o, 0.80), 0.0150, 0.0132, red, 9, false)
	# A short flat saddle on two rails.
	b.ball(seat + Vector3(0, 0.042, 0.055), Vector3(0.066, 0.019, 0.075), dark, 8, 14)
	b.ball(seat + Vector3(0, 0.042, -0.035), Vector3(0.026, 0.017, 0.105), dark, 8, 12)
	b.box(seat + Vector3(0, 0.012, 0.012), Vector3(0.030, 0.030, 0.045), dark)
	# Bars and stem in one, hoods turned in a little.
	var top := Vector3(0, 0.905, -0.468)
	b.xf = Transform3D(Basis.from_scale(Vector3(1.0, 0.62, 1.0)), Vector3(0, top.y * 0.38, 0))
	b.tube(Vector3(0, stem.y + 0.035, stem.z), top, 0.027, 0.023, dark, 10)
	b.tube(top - Vector3(0.14, 0, 0), top + Vector3(0.14, 0, 0), 0.0225, 0.0225, dark, 10)
	b.xf = Transform3D.IDENTITY
	for sg: float in [-1.0, 1.0]:
		var last := top + Vector3(sg * 0.13, 0, 0)
		for p: Vector3 in [Vector3(0.175, 0.002, -0.004), Vector3(0.192, 0.004, -0.030), Vector3(0.196, 0.0, -0.075), Vector3(0.198, -0.034, -0.108), Vector3(0.202, -0.078, -0.102), Vector3(0.206, -0.112, -0.064), Vector3(0.208, -0.118, 0.004)]:
			var q := top + Vector3(sg * p.x, p.y, p.z)
			b.tube(last, q, 0.0150, 0.0150, cream if p.y > -0.02 and p.z < -0.02 else dark, 9)
			b.ball(q, Vector3.ONE * 0.0150, dark, 5, 9)
			last = q
		b.tube(top + Vector3(sg * 0.196, 0.022, -0.070), top + Vector3(sg * 0.196, 0.050, -0.142), 0.0165, 0.0150, dark, 10) # hood
		b.ball(top + Vector3(sg * 0.196, 0.054, -0.142), Vector3(0.014, 0.024, 0.016), dark, 7, 10)
		b.tube(top + Vector3(sg * 0.198, 0.030, -0.146), top + Vector3(sg * 0.204, -0.070, -0.146), 0.0070, 0.0050, steel, 6)
	b.box(top + Vector3(0, 0.024, -0.052), Vector3(0.046, 0.012, 0.070), dark) # the computer
	b.box(top + Vector3(0, 0.031, -0.052), Vector3(0.036, 0.002, 0.052), Color(Paint.k("9fc7bd"), 0.8))
	for p: Array in [[BB.lerp(low, 0.27), BB.lerp(low, 0.70), "f3ecdc"], [BB + Vector3(0, 0.12, 0.018), BB + Vector3(0, 0.29, 0.060), "d6402f"]]:
		var up: Vector3 = Vector3(0, 0.030, 0.046) if p[2] == "f3ecdc" else Vector3(0, 0.022, -0.056)
		b.tube(p[0] + up, (p[1] as Vector3) + up, 0.034, 0.034, Paint.k(p[2]), 14)
		var end: Vector3 = ((p[1] as Vector3) - (p[0] as Vector3)).normalized()
		b.tube((p[1] as Vector3) + up, (p[1] as Vector3) + up + end * 0.028, 0.020, 0.015, dark, 10)
	b.tube(rear + Vector3(0.030, -0.03, 0), rear + Vector3(0.034, -0.105, -0.028), 0.012, 0.009, dark, 7) # derailleur
	b.box(seat + Vector3(0, -0.060, 0.030), Vector3(0.022, 0.050, 0.016), Paint.k("c23a2c"))
	_drive(b, rear, dark, steel)
	_part(b, self)


static func b_quad(b: Builder, p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, n: Vector3, col: Color) -> void:
	b.tri(p0, p1, p2, n, n, n, col)
	b.tri(p0, p2, p3, n, n, n, col)


func _drive(b: Builder, rear: Vector3, dark: Color, steel: Color) -> void:
	for i in 5: # sprockets and chain
		b.tube(rear + Vector3(0.022 + i * 0.004, 0, 0), rear + Vector3(0.025 + i * 0.004, 0, 0), 0.050 - i * 0.006, 0.050 - i * 0.006, steel if i % 2 else dark, 16)
	b.tube(BB + Vector3(0.050, 0.084, 0), rear + Vector3(0.036, 0.044, 0), 0.0045, 0.0045, dark, 4, false)
	b.tube(BB + Vector3(0.050, -0.084, 0), rear + Vector3(0.036, -0.046, 0), 0.0045, 0.0045, dark, 4, false)


func _bicycle() -> void:
	if grandma:
		_town_bicycle()
		_rockets()
	else:
		_race_bicycle()
	var cream := Paint.k("efe4c8")
	var steel := Paint.k("c4c4bf")
	var dark := Paint.k("26272d")
	var rear := Vector3(0, WHEEL, 0.50)
	var front := Vector3(0, WHEEL, -0.56)
	for at: Vector3 in [rear, front]:
		var w := Builder.new()
		w.ring(Vector3.ZERO, WHEEL - 0.017, 0.0175 if grandma else 0.0135, cream if grandma else dark, 40)
		if grandma:
			w.ring(Vector3.ZERO, WHEEL - 0.046, 0.0095, steel, 32)
		else: # deep carbon rims, a red line round them
			w.ring(Vector3.ZERO, WHEEL - 0.029, 0.0115, Paint.k("c79a62"), 40)
			for sg: float in [-1.0, 1.0]:
				for i in 40:
					var d0 := Vector3(0, cos(TAU * i / 40.0), sin(TAU * i / 40.0))
					var d1 := Vector3(0, cos(TAU * (i + 1) / 40.0), sin(TAU * (i + 1) / 40.0))
					for q: Array in [[0.036, 0.010, 0.082, 0.007, dark], [0.054, 0.0100, 0.061, 0.0096, Paint.k("d6402f")], [0.082, 0.007, 0.088, 0.0, dark]]:
						var x := Vector3.RIGHT * sg
						var n := (x + d0 * 0.0).normalized()
						b_quad(w, d0 * (WHEEL - q[0]) + x * q[1], d1 * (WHEEL - q[0]) + x * q[1], d1 * (WHEEL - q[2]) + x * q[3], d0 * (WHEEL - q[2]) + x * q[3], n, q[4])
		w.tube(Vector3(-0.04, 0, 0), Vector3(0.04, 0, 0), 0.018, 0.018, steel, 8)
		var fine := Builder.new()
		for i in 18:
			var a := TAU * i / 18.0
			fine.tube(Vector3(0.018 if i % 2 else -0.018, cos(a + 1.3) * 0.016, sin(a + 1.3) * 0.016), Vector3(0, cos(a), sin(a)) * (WHEEL - (0.045 if grandma else 0.085)), 0.0019, 0.0019, Color(steel, 0.8), 3, false)
		var node := Node3D.new()
		node.position = at
		add_child(node)
		_part(w, node)
		spokes.append(_part(fine, node))
		var blur := MeshInstance3D.new()
		var disc := QuadMesh.new()
		disc.size = Vector2.ONE * (WHEEL - (0.05 if grandma else 0.088)) * 2.0
		blur.mesh = disc
		blur.rotation.y = PI * 0.5
		blur.material_override = spin
		node.add_child(blur)
		wheels.append(node)
	crank = Node3D.new()
	crank.position = BB
	add_child(crank)
	var c := Builder.new()
	c.ring(Vector3(0.05, 0, 0), 0.083, 0.0065, steel, 24)
	for i in 5:
		var a := TAU * i / 5.0
		c.tube(Vector3(0.05, 0, 0), Vector3(0.05, cos(a) * 0.083, sin(a) * 0.083), 0.008, 0.006, steel, 5, false)
	for sg: float in [-1.0, 1.0]:
		c.tube(Vector3(sg * 0.070, 0, 0), Vector3(sg * 0.078, sg * CRANK, 0), 0.012, 0.0095, steel, 7)
		c.tube(Vector3(sg * 0.078, sg * CRANK, 0), Vector3(sg * 0.165, sg * CRANK, 0), 0.0075, 0.0075, dark, 6)
	_part(c, crank)


func _guard(b: Builder, at: Vector3, paint: Color, edge: Color, from: float, to: float) -> void:
	var n := 16
	for i in n:
		var a0 := lerpf(from, to, float(i) / n)
		var a1 := lerpf(from, to, float(i + 1) / n)
		var d0 := Vector3(0, cos(a0), sin(a0))
		var d1 := Vector3(0, cos(a1), sin(a1))
		for k in 4: # a shallow arch across
			var x0 := lerpf(-0.030, 0.030, k / 4.0)
			var x1 := lerpf(-0.030, 0.030, (k + 1) / 4.0)
			var h0 := 0.378 - x0 * x0 * 11.0
			var h1 := 0.378 - x1 * x1 * 11.0
			for t: float in [0.0, -0.005]:
				b.tri(at + d0 * (h0 + t) + Vector3.RIGHT * x0, at + d0 * (h1 + t) + Vector3.RIGHT * x1, at + d1 * (h1 + t) + Vector3.RIGHT * x1, d0 if t == 0.0 else -d0, d0 if t == 0.0 else -d0, d1 if t == 0.0 else -d1, edge if i == n - 1 else paint)
				b.tri(at + d0 * (h0 + t) + Vector3.RIGHT * x0, at + d1 * (h1 + t) + Vector3.RIGHT * x1, at + d1 * (h0 + t) + Vector3.RIGHT * x0, d0 if t == 0.0 else -d0, d1 if t == 0.0 else -d1, d1 if t == 0.0 else -d1, edge if i == n - 1 else paint)


## Turns wheels and cranks, bends arms and legs, breathes. `cadence` in turns per second.
func pose(delta: float, speed: float, cadence: float, t: float) -> void:
	for w in wheels:
		w.rotate_x(-speed / WHEEL * delta)
	for s in spokes:
		s.visible = speed < 1.2
	spin.set_shader_parameter("speed", smoothstep(0.8, 3.0, speed))
	turn = fposmod(turn - cadence * TAU * delta, TAU)
	crank.rotation.x = turn
	gale = lerpf(gale, clampf(0.25 + speed * 0.10, 0.3, 1.25) + gust * 0.9, 1.0 - exp(-delta * 2.0))
	stood = move_toward(stood, 1.0 if climbs and cadence > 0.2 else 0.0, delta * 0.8)
	var up := smoothstep(0.0, 1.0, stood)
	for m: ShaderMaterial in [solid, line, cast]:
		m.set_shader_parameter("gale", gale)
	var push := sin(turn) # which foot is going down
	var beat := sin(turn * 2.0)
	var go := minf(cadence, 1.0)
	var hips := _about(j.hip * Vector3(0, 1, 1), Basis(Vector3.BACK, push * 0.030 * go) * Basis(Vector3.UP, push * 0.05 * go))
	hips.origin += Vector3(push * 0.006, beat * 0.004, 0) * go + Vector3(push * 0.035, 0.075 + beat * 0.012, -0.150) * up
	var breath := sin(t * 2.1) * 0.012
	var lean := (0.13 + 0.16 * braces + 0.10 * up) if grandma else 0.0 # she rides at the wind, not under it
	var chest := hips * _about(j.waist, Basis(Vector3.BACK, -push * (0.030 if grandma else 0.045) * go) * Basis(Vector3.UP, -push * 0.06 * go) * Basis(Vector3.RIGHT, breath + beat * 0.012 * go + 0.10 * up - lean) * Basis(Vector3.UP, -0.42 * waves - 0.30 * dares))
	var look := Vector3(-0.03 + sin(t * 0.9) * 0.03, sin(t * 0.43 + (2.0 if grandma else 0.0)) * 0.14 + sin(t * 0.17) * 0.10, sin(t * 0.61) * 0.03)
	look = look.lerp(Vector3(0.02, -1.55 - 0.10 * sin(t * 2.0), 0.10), waves) # over her shoulder
	look = look.lerp(Vector3(0.10, -1.30, 0.16 + 0.04 * sin(t * 1.7)), dares * (1.0 - waves))
	look.x += lean * 0.75 - 0.10 * up
	var head := chest * _about(j.neck, Basis.from_euler(look) * Basis(Vector3.BACK, push * 0.02 * go))
	bones.set_bone_pose(HIPS, hips)
	bones.set_bone_pose(CHEST, chest)
	bones.set_bone_pose(HEAD, head)
	var pet := Vector3(sin(t * 0.7) * 0.10, smoothstep(0.2, 0.5, sin(t * 0.31)) * 0.7 - smoothstep(0.3, 0.6, sin(t * 0.23 + 2.0)) * 0.6, sin(t * 0.5) * 0.10)
	bones.set_bone_pose(PET, _about(Vector3(0.012, 0.955, 0.665), Basis.from_euler(pet)))
	if extras:
		extras.transform = head
	for i in 2:
		var sg := -1.0 if i == 0 else 1.0
		var m := Vector3(sg, 1, 1)
		var a := turn + (PI if i == 0 else 0.0)
		var h: Vector3 = hips * (j.hip * m)
		var ankle := BB + Vector3(sg * j.ankle.x, cos(a) * CRANK + 0.085, sin(a) * CRANK + 0.055)
		var knee := _bend(h, ankle, more.joints.thigh, more.joints.shin, Vector3(sg * 0.12, 0, -1))
		bones.set_bone_pose(THIGH + i, _frame(h, knee, ankle) * rest[THIGH + i])
		bones.set_bone_pose(SHIN + i, _frame(knee, ankle, h, true) * rest[SHIN + i])
		var foot := Basis(Vector3.RIGHT, 0.10 + sin(a + 0.4) * 0.17)
		bones.set_bone_pose(FOOT + i, Transform3D(foot, ankle - foot * (j.ankle * m)))
		var s: Vector3 = chest * (j.shoulder * m)
		var hand: Vector3 = j.hand * m
		var grip := Transform3D.IDENTITY
		if i == 1 and grandma and waves > 0.001:
			# Her right hand leaves the bars: come on, then!
			var high: Vector3 = chest * (_v([0.40, 1.60, 0.10]) + Vector3(0.10 * sin(t * 9.0), 0.03 * cos(t * 9.0), 0))
			var turned := Basis(Vector3.BACK, -0.2 + 0.3 * sin(t * 9.0)) * Basis(Vector3.RIGHT, 1.35)
			var ease := smoothstep(0.0, 1.0, waves)
			var at := hand.lerp(high, ease) + Vector3(0.14, 0.0, -0.05) * sin(PI * ease)
			var b := Basis.IDENTITY.slerp(turned.orthonormalized(), ease)
			grip = Transform3D(b, at - b * hand)
			hand = at
		bones.set_bone_pose(HAND + i, grip)
		var e0: Vector3 = j.elbow * m
		var elbow := _bend(s, hand, j.shoulder.distance_to(j.elbow), j.elbow.distance_to(j.hand), e0 - (j.shoulder * m).lerp(j.hand * m, 0.5))
		bones.set_bone_pose(ARM + i, _frame(s, elbow, hand) * rest[ARM + i])
		bones.set_bone_pose(FORE + i, _frame(elbow, hand, s, true) * rest[FORE + i])


## Sets the rider on the lane, in its light.
func place(d: float, lat: float, delta: float) -> void:
	var p := Course.at(d, lat) + Vector3.UP * 0.05
	var fwd := Course.dir(d)
	var side := Course.right(d)
	var up := side.cross(fwd).normalized()
	var bend := Course.dir(d + 6.0).signed_angle_to(fwd, Vector3.UP)
	_seat(Transform3D(Basis.looking_at(fwd, up) * Basis(Vector3.BACK, -clampf(bend * 0.8, -0.2, 0.2)), p), up, Paint.sun_at(p.x + 0.4, p.z - 0.4), 1.0, 1.0 - exp(-delta * 9.0))


## Stands the rider at a place (the live ride's road), leaning into its bends.
func stand(p: Vector3, fwd: Vector3, bend: float, sun: float, delta: float) -> void:
	var up := Vector3(-fwd.z, 0, fwd.x).normalized().cross(fwd).normalized()
	_seat(Transform3D(Basis.looking_at(fwd, up) * Basis(Vector3.BACK, -bend), p), up, sun, 0.9, 1.0 - exp(-delta * 7.0))


func _seat(at: Transform3D, up: Vector3, sun: float, dark: float, k: float) -> void:
	# The bicycle rocks a little under the push.
	transform = at * Transform3D(Basis(Vector3.BACK, sin(turn) * (0.012 + 0.075 * stood)).scaled(Vector3.ONE * size), Vector3.ZERO)
	light = lerpf(light, sun, k)
	solid.set_shader_parameter("figure_light", light)
	cast.set_shader_parameter("plane_at", at.origin)
	cast.set_shader_parameter("plane_n", up)
	cast.set_shader_parameter("strength", light * dark)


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
	add_child(extras)
	if not grandma:
		return
	if bits & 1:
		var b := Builder.new()
		var hat := _v(more.hat)
		for i in 15:
			var a := i * TAU / 15.0
			var at := hat + Vector3(cos(a) * 0.128, 0.020 + 0.012 * (i % 2), sin(a) * 0.134)
			var out := Vector3(cos(a), 0.45, sin(a)).normalized()
			var big := 0.021 + 0.005 * (i % 3)
			var tilt := Basis(Quaternion(Vector3.UP, out))
			for p in 5:
				var q := TAU * p / 5.0
				b.ball(at + tilt * Vector3(cos(q) * big * 0.75, 0, sin(q) * big * 0.75), Vector3(big * 0.62, big * 0.30, big * 0.62), Paint.k(["e4573d", "f7f0dc", "f2b63c", "c98ad0"][i % 4]), 5, 7, tilt)
			b.ball(at + out * big * 0.25, Vector3.ONE * big * 0.42, Paint.k("8a4a24" if i % 4 == 2 else "f0b440", 0.8), 5, 7)
		_part(b, extras)
	if bits & 2:
		var b := Builder.new()
		for p: Array in more.spots:
			var at := _v(p)
			var out := ((at - Vector3(0, at.y, 0.225)) * Vector3(1, 0, 1)).normalized()
			b.ball(at, Vector3(0.0155, 0.0155, 0.0045), Paint.k("7a3f2a", 0.8), 5, 9, Basis.looking_at(out, Vector3.UP))
		var on := BoneAttachment3D.new()
		on.bone_name = str(CHEST)
		bones.add_child(on)
		_part(b, on)
		extras.tree_exiting.connect(on.queue_free)
	if bits & 4:
		var b := Builder.new()
		var gold := Paint.k("e0a93a")
		var pale := Paint.k("fbe6a4")
		var stem := Vector3(0, 0.87, -0.365)
		b.tube(BB, Vector3(0, 0.84, 0.255), 0.0195, 0.0195, gold, 10)
		for off in 2:
			var start := BB + Vector3(0, 0.02 + off * 0.10, 0.022 * off)
			var last := start
			for i in 9:
				var t := (i + 1) / 9.0
				var q := start.lerp(stem - Vector3(0, 0.17 - off * 0.09, 0), t) - Vector3(0, sin(PI * t) * 0.085, 0)
				b.tube(last, q, 0.0195, 0.0195, gold, 9)
				last = q
		b.tube(stem - Vector3(0, 0.17, 0.018), stem + Vector3(0, 0.03, 0.004), 0.0235, 0.0235, gold, 10)
		var rear := Vector3(0, WHEEL, 0.50)
		var front := Vector3(0, WHEEL, -0.56)
		for w: Vector3 in [rear, front]:
			for i in 14:
				var a0 := lerpf(-0.78 if w == rear else -1.08, 1.78 if w == rear else 1.38, i / 14.0)
				var a1 := lerpf(-0.78 if w == rear else -1.08, 1.78 if w == rear else 1.38, (i + 1) / 14.0)
				b.tube(w + Vector3(0, cos(a0), sin(a0)) * 0.368, w + Vector3(0, cos(a1), sin(a1)) * 0.368, 0.037, 0.037, pale if i == 13 else gold, 8, false)
		for sg: float in [-1.0, 1.0]:
			var o := Vector3(sg * 0.05, 0, 0)
			b.tube(BB + o * 0.6, rear + o, 0.013, 0.0115, gold, 7)
			b.tube(Vector3(0, 0.79, 0.255) + o * 0.3, rear + o, 0.0115, 0.0115, gold, 7)
			b.tube(stem - Vector3(0, 0.175, 0.018) + o * 0.7, front + o + Vector3(0, 0, 0.008), 0.017, 0.013, gold, 7)
		var mi := _part(b, self)
		extras.tree_exiting.connect(mi.queue_free)


## Her rockets: always there, one on each side of the cat; `boost` lights them.
func _rockets() -> void:
	var b := Builder.new()
	var red := Paint.k("a83a2c")
	var brass := Paint.k("c9983f")
	var cream := Paint.k("efe3c8")
	var soot := Paint.k("3a3230")
	for sg: float in [-1.0, 1.0]:
		var o := Vector3(sg * ROCKET.x, ROCKET.y, 0)
		var n := Vector3(0, 0, 0.30)
		b.tube(o + n, o + Vector3(0, 0, 0.80), 0.078, 0.078, red, 18)
		b.ball(o + n, Vector3(0.078, 0.078, 0.175), red, 10, 18)
		b.ball(o + Vector3(0, 0, 0.165), Vector3(0.028, 0.028, 0.050), brass, 7, 12)
		for z: float in [0.33, 0.58, 0.79]:
			b.tube(o + Vector3(0, 0, z - 0.014), o + Vector3(0, 0, z + 0.014), 0.083, 0.083, brass, 18)
		b.tube(o + Vector3(0, 0, 0.80), o + Vector3(0, 0, 0.86), 0.055, 0.055, soot, 14)
		b.tube(o + Vector3(0, 0, 0.86), o + Vector3(0, 0, 0.96), 0.052, 0.088, brass * 0.75, 18, false)
		b.tube(o + Vector3(0, 0, 0.955), o + Vector3(0, 0, 0.90), 0.082, 0.040, soot, 18)
		for i in 3: # fins
			var a := i * TAU / 3.0 + PI * 0.5
			var out := Vector3(cos(a), sin(a), 0)
			var side := Vector3(-out.y, out.x, 0) * 0.006
			for q: float in [-1.0, 1.0]:
				b.quad(o + out * 0.07 + side * q + Vector3(0, 0, 0.62), o + out * 0.155 + side * q + Vector3(0, 0, 0.80), o + out * 0.155 + side * q + Vector3(0, 0, 0.90), o + out * 0.07 + side * q + Vector3(0, 0, 0.80), brass, side * q)
		for i in 9: # teeth, painted on by hand
			var a := lerpf(-0.35, -PI + 0.35, i / 8.0)
			var at := func(da: float, z: float) -> Vector3:
				var rr := 0.0795 * sqrt(maxf(1.0 - pow((0.30 - z) / 0.175, 2.0), 0.0))
				return o + Vector3(cos(a + da) * rr, sin(a + da) * rr, z)
			var normal := Vector3(cos(a), sin(a), -0.3).normalized()
			b.tri(at.call(-0.15, 0.235), at.call(0.15, 0.235), at.call(0.0, 0.285), normal, normal, normal, cream)
		var eye := o + Vector3(sg * 0.062, 0.030, 0.235)
		b.ball(eye, Vector3(0.010, 0.020, 0.022), cream, 6, 10)
		b.ball(eye + Vector3(sg * 0.006, -0.002, -0.006), Vector3(0.007, 0.010, 0.011), soot, 5, 8)
		for z: float in [0.44, 0.70]: # what holds them
			b.tube(o + Vector3(-sg * 0.07, 0, z), Vector3(sg * 0.075, 0.735, z), 0.010, 0.010, soot, 6)
	_part(b, self)


const ROCKET := Vector2(0.245, 0.60)


func boost(on: bool) -> void:
	if on and flame == null:
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for sg: float in [-1.0, 1.0]:
			var o := Vector3(sg * ROCKET.x, ROCKET.y, 0.94)
			for i in 8:
				for q in 14:
					for k: Vector2 in [Vector2(i, q), Vector2(i + 1, q + 1), Vector2(i, q + 1), Vector2(i, q), Vector2(i + 1, q), Vector2(i + 1, q + 1)]:
						var t := k.x / 8.0
						var a := TAU * k.y / 14.0
						var r := 0.080 * (1.0 + 1.5 * t) * sqrt(maxf(1.0 - t, 0.0)) + 0.002
						st.set_normal(Vector3(cos(a), sin(a), 0.25).normalized())
						st.set_uv(Vector2(t, 0))
						st.add_vertex(o + Vector3(cos(a) * r, sin(a) * r, t * 1.45))
		flame = MeshInstance3D.new()
		flame.mesh = st.commit()
		flame.material_override = Paint.mat("flame")
		flame.extra_cull_margin = 2.0
		add_child(flame)
	if flame:
		flame.visible = on


## A pale rider: your best ride, going along with you.
func fade() -> void:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(0.85, 0.93, 1.0, 0.30)
	for n in find_children("*", "MeshInstance3D", true, false):
		(n as MeshInstance3D).material_override = m
