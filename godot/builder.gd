class_name Builder
## Small mesh kit: boxes, tubes, balls and turned shapes gathered into one mesh, coloured by
## vertex. COLOR.a under 0.5 marks cloth that flutters in the wind (0 the loosest).

var v := PackedVector3Array()
var n := PackedVector3Array()
var c := PackedColorArray()
var xf := Transform3D.IDENTITY


func tri(a: Vector3, b: Vector3, d: Vector3, na: Vector3, nb: Vector3, nd: Vector3, col: Color) -> void:
	# Front faces are clockwise in Godot: turn the triangle to match its normals.
	if (b - a).cross(d - a).dot(na + nb + nd) > 0.0:
		var t := b
		b = d
		d = t
		t = nb
		nb = nd
		nd = t
	v.append(xf * a)
	v.append(xf * b)
	v.append(xf * d)
	n.append((xf.basis * na).normalized())
	n.append((xf.basis * nb).normalized())
	n.append((xf.basis * nd).normalized())
	c.append(col)
	c.append(col)
	c.append(col)


func quad(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, col: Color, out := Vector3.ZERO) -> void:
	var nn := (p1 - p0).cross(p2 - p0).normalized()
	if out != Vector3.ZERO and nn.dot(out) < 0.0:
		nn = -nn
	tri(p0, p1, p2, nn, nn, nn, col)
	tri(p0, p2, p3, nn, nn, nn, col)


func box(at: Vector3, size: Vector3, col: Color) -> void:
	var h := size * 0.5
	for ax in 3:
		for sg: float in [-1.0, 1.0]:
			var nn := Vector3.ZERO
			nn[ax] = sg
			var u := Vector3.ZERO
			u[(ax + 1) % 3] = h[(ax + 1) % 3]
			var w := Vector3.ZERO
			w[(ax + 2) % 3] = h[(ax + 2) % 3]
			var o := at + nn * h[ax]
			quad(o - u - w, o + u - w, o + u + w, o - u + w, col, nn)


func tube(a: Vector3, b: Vector3, ra: float, rb: float, col: Color, sides := 8, caps := true) -> void:
	var ax := (b - a).normalized()
	var u := ax.cross(Vector3.UP if absf(ax.y) < 0.9 else Vector3.RIGHT).normalized()
	var w := ax.cross(u)
	for i in sides:
		var t0 := TAU * i / sides
		var t1 := TAU * (i + 1) / sides
		var n0 := u * cos(t0) + w * sin(t0)
		var n1 := u * cos(t1) + w * sin(t1)
		tri(a + n0 * ra, a + n1 * ra, b + n1 * rb, n0, n1, n1, col)
		tri(a + n0 * ra, b + n1 * rb, b + n0 * rb, n0, n1, n0, col)
		if caps:
			tri(a, a + n0 * ra, a + n1 * ra, -ax, (n0 - ax).normalized(), (n1 - ax).normalized(), col)
			tri(b, b + n0 * rb, b + n1 * rb, ax, (n0 + ax).normalized(), (n1 + ax).normalized(), col)


func ball(at: Vector3, r: Vector3, col: Color, rings := 8, sides := 12, tilt := Basis.IDENTITY) -> void:
	for i in rings:
		for j in sides:
			var nn: Array[Vector3] = []
			var pp: Array[Vector3] = []
			for k: Vector2i in [Vector2i(i, j), Vector2i(i, j + 1), Vector2i(i + 1, j + 1), Vector2i(i + 1, j)]:
				var a := PI * k.x / rings
				var b := TAU * k.y / sides
				var e := Vector3(sin(a) * cos(b), cos(a), sin(a) * sin(b))
				nn.append((tilt * (e / r)).normalized())
				pp.append(at + tilt * (e * r))
			if i > 0:
				tri(pp[0], pp[1], pp[2], nn[0], nn[1], nn[2], col)
			if i < rings - 1:
				tri(pp[0], pp[2], pp[3], nn[0], nn[2], nn[3], col)


## A turned shape around +Y: profile of (radius, height), an optional colour per ring.
func lathe(at: Vector3, profile: PackedVector2Array, col: Color, sides := 14, squash := Vector3.ONE, cols: Array[Color] = []) -> void:
	for i in profile.size() - 1:
		var p := profile[i]
		var q := profile[i + 1]
		var sl := (q - p).normalized()
		var k := cols[i] if cols.size() > i else col
		for j in sides:
			var t0 := TAU * j / sides
			var t1 := TAU * (j + 1) / sides
			var d0 := Vector3(cos(t0), 0, sin(t0))
			var d1 := Vector3(cos(t1), 0, sin(t1))
			var n0 := (d0 * sl.y + Vector3.UP * -sl.x).normalized()
			var n1 := (d1 * sl.y + Vector3.UP * -sl.x).normalized()
			var a := at + (d0 * p.x + Vector3.UP * p.y) * squash
			var b := at + (d1 * p.x + Vector3.UP * p.y) * squash
			var e := at + (d1 * q.x + Vector3.UP * q.y) * squash
			var f := at + (d0 * q.x + Vector3.UP * q.y) * squash
			if p.x > 0.001:
				tri(a, b, e, n0, n1, n1, k)
			if q.x > 0.001:
				tri(a, e, f, n0, n1, n0, k)


func ring(at: Vector3, r: float, thick: float, col: Color, sides := 28) -> void:
	# A wheel's rim or tyre, in the YZ plane.
	for i in sides:
		var t0 := TAU * i / sides
		var t1 := TAU * (i + 1) / sides
		var d0 := Vector3(0, cos(t0), sin(t0))
		var d1 := Vector3(0, cos(t1), sin(t1))
		for k in 6:
			var s0 := TAU * k / 6.0
			var s1 := TAU * (k + 1) / 6.0
			var n00 := d0 * cos(s0) + Vector3.RIGHT * sin(s0)
			var n01 := d0 * cos(s1) + Vector3.RIGHT * sin(s1)
			var n10 := d1 * cos(s0) + Vector3.RIGHT * sin(s0)
			var n11 := d1 * cos(s1) + Vector3.RIGHT * sin(s1)
			tri(at + d0 * r + n00 * thick, at + d1 * r + n10 * thick, at + d1 * r + n11 * thick, n00, n10, n11, col)
			tri(at + d0 * r + n00 * thick, at + d1 * r + n11 * thick, at + d0 * r + n01 * thick, n00, n11, n01, col)


func mesh(into: ArrayMesh = null) -> ArrayMesh:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = v
	a[Mesh.ARRAY_NORMAL] = n
	a[Mesh.ARRAY_COLOR] = c
	var m := into if into else ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	return m


func ring_z(at: Vector3, r: float, thick: float, col: Color) -> void:
	# A small hoop facing the front (spectacles).
	var keep := xf
	xf = xf * Transform3D(Basis(Vector3.UP, PI * 0.5), at)
	ring(Vector3.ZERO, r, thick, col, 14)
	xf = keep
