class_name Road
## The ride's road laid on the ground: the stretch the game hands over (elevation and heading
## every five metres) turned into places, with the countries it crosses. A further stretch of
## the same ride starts where the last one knew that distance to be, so nothing jumps.

const STEP := 5.0

var id := ""
var origin := 0.0
var length := 0.0
var pts := PackedVector3Array()
var dirs := PackedVector3Array()
var soft := PackedFloat32Array() # elevation smoothed over some 500 m: what the far land follows
var order: Array = [] # the pure regions crossed, in order
var where := PackedVector2Array() # (ride distance, place in `order`) along the road
var course := {}


static func from(c: Dictionary, before: Road) -> Road:
	var r := Road.new()
	r.course = c
	r.id = c.id
	r.origin = c.origin
	r.length = c.length
	var z: Array = c.z
	var h: Array = c.heading
	var n := z.size()
	var at := Vector3.ZERO
	var seen: Array = []
	var start := 0
	if before and before.id == r.id:
		at = before.at(r.origin)
		seen = before.order
		start = int(before.country(r.origin))
	r.pts.resize(n)
	r.dirs.resize(n)
	for i in n:
		var a := float(h[i])
		var d := Vector3(sin(a), 0, -cos(a))
		if i > 0:
			var b := float(h[i - 1])
			at += (d + Vector3(sin(b), 0, -cos(b))) * STEP * 0.5
		r.pts[i] = Vector3(at.x, float(z[i]), at.z)
		r.dirs[i] = d
	for i in n: # with their slope
		var up := (r.pts[mini(i + 1, n - 1)].y - r.pts[maxi(i - 1, 0)].y) / (STEP * 2.0)
		r.dirs[i] = Vector3(r.dirs[i].x, up, r.dirs[i].z).normalized()
	r.soft.resize(n)
	var w := 50
	var sum := 0.0
	for k in range(-w, w + 1):
		sum += r.pts[clampi(k, 0, n - 1)].y
	for i in n:
		r.soft[i] = sum / (2 * w + 1)
		sum += r.pts[mini(i + w + 1, n - 1)].y - r.pts[maxi(i - w, 0)].y
	r._countries(c, seen, start)
	return r


## True when this stretch follows `before` and has not turned off anywhere on the way: only the
## far end is new.
func goes_on(before: Road) -> bool:
	if before == null or before.id != id:
		return false
	var last := minf(before.origin + (before.pts.size() - 1) * STEP, origin + (pts.size() - 1) * STEP)
	var d := origin
	while d < last:
		if at(d).distance_squared_to(before.at(d)) > 0.25:
			return false
		d += 60.0
	return at(last - 5.0).distance_squared_to(before.at(last - 5.0)) < 0.25


## Look keys read "polder" or "polder>flanders@38" (38 % of the way from one to the other).
## `seen`: the regions of the stretch before, so that a place keeps its number.
func _countries(c: Dictionary, seen: Array, start: int) -> void:
	order = seen.slice(0, start + 1)
	for zone: Dictionary in c.zones:
		var two: PackedStringArray = str(c.looks[int(zone.look)].key).split(">")
		var a := _name(two[0])
		if two.size() == 1:
			if order.is_empty() or order[-1] != a:
				order.append(a)
			where.append(Vector2(zone.from, order.size() - 1))
			continue
		var b := _name(two[1])
		if not (order.size() > 1 and order[-2] == a and order[-1] == b):
			if order.is_empty() or order[-1] != a:
				order.append(a)
			order.append(b)
		where.append(Vector2(zone.from, order.size() - 2 + clampf(float(two[1].get_slice("@", 1)) / 100.0, 0.0, 1.0)))


static func _name(key: String) -> String:
	for known: String in Country.ALL:
		if key.begins_with(known):
			return known
	return key


## Which countries a distance is in: 2.35 is 35 % of the way from the third to the fourth.
func country(d: float) -> float:
	var lo := 0
	var hi := where.size() - 1
	while lo < hi:
		var mid := (lo + hi + 1) >> 1
		if where[mid].x <= d:
			lo = mid
		else:
			hi = mid - 1
	if lo + 1 < where.size() and where[lo + 1].x - where[lo].x < 700.0:
		return lerpf(where[lo].y, where[lo + 1].y, clampf((d - where[lo].x) / (where[lo + 1].x - where[lo].x), 0, 1))
	return where[lo].y


func region(k: int) -> Dictionary:
	return Country.of(order[clampi(k, 0, order.size() - 1)])


func at(d: float) -> Vector3:
	var f := (d - origin) / STEP
	var n := pts.size()
	if f <= 0.0:
		return pts[0] + dirs[0] * f * STEP
	if f >= n - 1:
		return pts[n - 1] + dirs[n - 1] * (f - n + 1) * STEP
	var i := int(f)
	return pts[i].cubic_interpolate(pts[i + 1], pts[maxi(i - 1, 0)], pts[mini(i + 2, n - 1)], f - i)


func dir(d: float) -> Vector3:
	var f := clampf((d - origin) / STEP, 0.0, pts.size() - 1.001)
	var i := int(f)
	return dirs[i].lerp(dirs[i + 1], f - i).normalized()


func right(d: float) -> Vector3:
	var t := dir(d)
	return Vector3(-t.z, 0, t.x).normalized()


func side(d: float, lat: float) -> Vector3:
	return at(d) + right(d) * lat


## The sample nearest to a place, looking around `hint` then, if asked, along all the road
## within reach of the rider.
func near(x: float, z: float, hint: int, wide: bool, first: int, to: int) -> int:
	var best := 1e18
	var o := clampi(hint, first, to)
	if wide:
		for i in range(first, to, 12):
			var p := pts[i]
			var q := (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)
			if q < best:
				best = q
				o = i
	best = 1e18
	var out := o
	for i in range(maxi(o - 7, first), mini(o + 8, to + 1)):
		var p := pts[i]
		var q := (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)
		if q < best:
			best = q
			out = i
	return out
