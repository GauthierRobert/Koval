class_name Course
## The ride's world, computed once: a closed lane of 3 km around a lake, the height of
## the land everywhere (carved flat along the lane), and which part of the valley is where.
## Everything else (meshes, scatter, bakes) reads it.

const WORLD := 1200.0 # metres on a side, centred on the origin
const GRID := 1024
const WATER := 2.0
const LAKE := Vector2(-150, 30)
const STEP := 2.0 # metres between two samples of the lane

# Parts of the lap, as shares of it.
const MEADOW := Vector2(0.0, 0.13)
const BLOSSOM := Vector2(0.13, 0.225)
const VILLAGE := Vector2(0.235, 0.312)
const SHORE := Vector2(0.33, 0.475)
const FOREST := Vector2(0.48, 0.60)
const WHEAT := Vector2(0.615, 0.80)
const LAVENDER := Vector2(0.815, 0.985)
const GREAT_TREE := Vector2(12, -165)

# The lane's bends (x, z), drawn for the pleasure of riding them: esses through the poppies,
# the lake shore, the winding wood, then six switchbacks up the mill hill and down again.
const BENDS := [Vector2(352, -20), Vector2(322, 40), Vector2(352, 105), Vector2(300, 150), Vector2(316, 215), Vector2(250, 228), Vector2(196, 268), Vector2(128, 250), Vector2(76, 296), Vector2(8, 286), Vector2(-58, 308), Vector2(-124, 292), Vector2(-182, 300), Vector2(-248, 262), Vector2(-262, 206), Vector2(-318, 168), Vector2(-312, 96), Vector2(-340, 30), Vector2(-316, -40), Vector2(-352, -98), Vector2(-306, -150), Vector2(-344, -214), Vector2(-268, -236), Vector2(-232, -300), Vector2(-172, -268), Vector2(-150, -338), Vector2(-78, -352), Vector2(-62, -286), Vector2(-14, -262), Vector2(34, -300), Vector2(22, -362), Vector2(88, -384), Vector2(136, -336), Vector2(112, -268), Vector2(56, -216), Vector2(104, -168), Vector2(178, -196), Vector2(222, -262), Vector2(292, -240), Vector2(296, -166), Vector2(242, -120), Vector2(262, -66), Vector2(326, -82)]

static var pts := PackedVector3Array()
static var dirs := PackedVector3Array()
static var length := 0.0
static var data := PackedFloat32Array() # GRID x GRID x (height, signed distance, lap share, wood)
static var n1: FastNoiseLite
static var n2: FastNoiseLite
static var ridge: FastNoiseLite
static var wood: FastNoiseLite


static func _noise(noise_seed: int, freq: float, ridged := false) -> FastNoiseLite:
	var n := FastNoiseLite.new()
	n.seed = noise_seed
	n.frequency = freq
	n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.fractal_type = FastNoiseLite.FRACTAL_RIDGED if ridged else FastNoiseLite.FRACTAL_FBM
	n.fractal_octaves = 5 if ridged else 2
	return n


static func setup() -> void:
	n1 = _noise(4, 0.0034)
	n2 = _noise(9, 0.012)
	ridge = _noise(21, 0.0011, true)
	wood = _noise(33, 0.008)
	_lane()


## The land before the lane is carved into it (also used by the mountains beyond the world).
static func wild(x: float, z: float) -> float:
	var r := sqrt(x * x + z * z)
	var h := 15.0 + n1.get_noise_2d(x, z) * 24.0 + n2.get_noise_2d(x, z) * 5.0
	h = maxf(h, 5.0 + h * 0.15)
	h += 30.0 * exp(-(pow(x - 45.0, 2.0) + pow(z + 312.0, 2.0)) / 13000.0) # the mill hill
	var m := smoothstep(420.0, 2600.0, r)
	h += m * (70.0 + (ridge.get_noise_2d(x, z) * 0.5 + 0.5) * 560.0)
	var shore := Vector2(x, z).distance_to(LAKE) + n2.get_noise_2d(x * 0.7, z * 0.7) * 34.0
	return lerpf(-7.0, h, smoothstep(108.0, 172.0, shore))


static func _plan(t: float) -> Vector3: # t from 0 to 1 around the bends
	var n := BENDS.size()
	var f := t * n
	var i := int(f) % n
	var p: Vector2 = BENDS[i].cubic_interpolate(BENDS[(i + 1) % n], BENDS[posmod(i - 1, n)], BENDS[(i + 2) % n], f - floorf(f))
	return Vector3(p.x, 0, p.y)


static func _lane() -> void:
	var fine := PackedVector3Array()
	var cum := PackedFloat32Array()
	var total := 0.0
	for i in 6001:
		var p := _plan(i / 6000.0)
		if i > 0:
			total += p.distance_to(fine[i - 1])
		fine.append(p)
		cum.append(total)
	var n := int(total / STEP)
	length = total
	pts.clear()
	var j := 0
	for i in n:
		var want := total * i / n
		while cum[j + 1] < want:
			j += 1
		var p := fine[j].lerp(fine[j + 1], (want - cum[j]) / (cum[j + 1] - cum[j]))
		p.y = maxf(wild(p.x, p.z), WATER + 1.6)
		pts.append(p)
	# Its climbs and descents: the land smoothed along the lane, four times.
	for pass_i in 5:
		var out := PackedFloat32Array()
		var w := 30
		var acc := 0.0
		for k in range(-w, w + 1):
			acc += pts[posmod(k, n)].y
		for i in n:
			out.append(acc / (2 * w + 1))
			acc += pts[(i + w + 1) % n].y - pts[posmod(i - w, n)].y
		for i in n:
			pts[i].y = out[i]
	dirs.clear()
	for i in n:
		dirs.append((pts[(i + 1) % n] - pts[posmod(i - 1, n)]).normalized())


## Place on the lane at `d` metres, `lat` metres to its right.
static func at(d: float, lat := 0.0) -> Vector3:
	var f := fposmod(d, length) / length * pts.size()
	var i := int(f) % pts.size()
	var p := pts[i].lerp(pts[(i + 1) % pts.size()], f - floorf(f))
	return p + right(d) * lat


static func dir(d: float) -> Vector3:
	var f := fposmod(d, length) / length * dirs.size()
	var i := int(f) % dirs.size()
	return dirs[i].lerp(dirs[(i + 1) % dirs.size()], f - floorf(f)).normalized()


static func right(d: float) -> Vector3:
	var t := dir(d)
	return Vector3(-t.z, 0, t.x).normalized()


static func within(s: float, part: Vector2) -> bool:
	return s >= part.x and s <= part.y


## Computes the whole grid (bake only: it takes a while).
static func compute() -> void:
	var cell := WORLD / GRID
	var n := pts.size()
	data.resize(GRID * GRID * 4)
	var above := PackedInt32Array() # the row before knows better than a coarse search
	above.resize(GRID)
	for gz in GRID:
		var z := (gz + 0.5) * cell - WORLD * 0.5
		var guess := 0
		for gx in GRID:
			var x := (gx + 0.5) * cell - WORLD * 0.5
			var best := 1e12
			var i := 0
			# Nearest lane sample: a coarse search now and then, refined around the last one.
			if gx % 2 == 0:
				for k in range(0, n, 6):
					var q := Vector2(pts[k].x - x, pts[k].z - z).length_squared()
					if q < best:
						best = q
						guess = k
				best = 1e12
			for k in range(guess - 8, guess + 9):
				var w := posmod(k, n)
				var q := Vector2(pts[w].x - x, pts[w].z - z).length_squared()
				if q < best:
					best = q
					i = w
			if gz > 0:
				for k in range(above[gx] - 5, above[gx] + 6):
					var w := posmod(k, n)
					var q := Vector2(pts[w].x - x, pts[w].z - z).length_squared()
					if q < best:
						best = q
						i = w
			guess = i
			above[gx] = i
			var o := (gz * GRID + gx) * 4
			var t := dirs[i]
			var rel := Vector2(x - pts[i].x, z - pts[i].z)
			var flat := Vector2(t.x, t.z).normalized()
			var along := rel.dot(flat)
			var lat := rel.dot(Vector2(-flat.y, flat.x))
			if absf(along) > 3.0:
				lat = signf(lat) * rel.length()
			var lane := pts[i].y + t.y * clampf(along, -2.0, 2.0)
			var s := float(i) / n
			var a := absf(lat)
			var wide := 34.0 if within(s, VILLAGE) else 7.0
			var h := lerpf(lane - 0.1, wild(x, z), smoothstep(wide, wide + 30.0, a))
			if within(s, SHORE) and lat > 0.0 and h > WATER: # the bank falls gently to the lake
				h = minf(h, lerpf(lane - 0.1, WATER + 0.9, smoothstep(6.0, 42.0, a)))
			var w := smoothstep(0.02, 0.3, wood.get_noise_2d(x, z) + smoothstep(330.0, 520.0, Vector2(x, z).length()) * 0.45)
			if within(s, FOREST):
				w = maxf(w, smoothstep(95.0, 45.0, a))
			else:
				w *= smoothstep(18.0, 60.0, a)
			if within(s, WHEAT) or within(s, LAVENDER) or within(s, VILLAGE):
				w *= smoothstep(75.0, 110.0, a)
			if within(s, SHORE) and lat > 0.0: # the view over the lake stays open
				w = 0.0
			w *= smoothstep(WATER + 0.6, WATER + 2.0, h)
			data[o] = h
			data[o + 1] = lat
			data[o + 2] = s
			data[o + 3] = w


static func _px(x: float, z: float) -> int:
	var gx := clampi(int((x / WORLD + 0.5) * GRID), 0, GRID - 1)
	var gz := clampi(int((z / WORLD + 0.5) * GRID), 0, GRID - 1)
	return (gz * GRID + gx) * 4


static func lane_distance(x: float, z: float) -> float:
	return data[_px(x, z) + 1]


static func share(x: float, z: float) -> float:
	return data[_px(x, z) + 2]


static func woods(x: float, z: float) -> float:
	return data[_px(x, z) + 3]


static func height(x: float, z: float) -> float:
	var fx := clampf((x / WORLD + 0.5) * GRID - 0.5, 0.0, GRID - 1.01)
	var fz := clampf((z / WORLD + 0.5) * GRID - 0.5, 0.0, GRID - 1.01)
	var ix := int(fx)
	var iz := int(fz)
	var o := (iz * GRID + ix) * 4
	var row := GRID * 4
	return lerpf(lerpf(data[o], data[o + 4], fx - ix), lerpf(data[o + row], data[o + row + 4], fx - ix), fz - iz)


static func ground(x: float, z: float) -> Vector3:
	return Vector3(x, height(x, z), z)


## Is this place, `lat` metres off one stretch of the lane, clear of its other bends?
static func clear(p: Vector3, lat: float) -> bool:
	return absf(lane_distance(p.x, p.z)) > absf(lat) - 2.5
