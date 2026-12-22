class_name Land
extends RefCounted
## The land around the rider: heights, distance to the road, which country, how wooded, on a
## square grid that slides with the ride. The grid wraps (like tiles on a drum): riding on only
## computes the strip that comes into view, a little each frame. Shaders read it as a texture.
##
## near: 256 cells of 4 m (what is ridden through); far: 96 cells of 64 m (up to the horizon).

const N := 256
const CELL := 4.0
const FN := 96
const FCELL := 64.0

var road: Road
var a := PackedFloat32Array() # N x N x (height, signed distance to the road, country, wood)
var b := PackedFloat32Array() # N x N x (road height, tunnel, paved, crop)
var f := PackedFloat32Array() # FN x FN x (height, distance, country, wood)
var tex_a: ImageTexture
var tex_b: ImageTexture
var tex_f: ImageTexture
var mid := Vector2i(1 << 20, 0) # cell under the rider when the grid was last asked for
var fmid := Vector2i(1 << 20, 0)
var jobs: Array = [] # strips still to compute: [far?, x0, z0, count, along x?]
var dirty := false
var fdirty := false
var sample := 0 # road sample under the rider
var hills: FastNoiseLite
var fine: FastNoiseLite
var ridge: FastNoiseLite
var woods: FastNoiseLite
var water := {} # country index -> {side, from, level}
var hint := 0


func _init() -> void:
	a.resize(N * N * 4)
	b.resize(N * N * 4)
	f.resize(FN * FN * 4)
	hills = _noise(4, 0.0042, 2)
	fine = _noise(9, 0.016, 2)
	ridge = _noise(21, 0.00105, 4, true)
	woods = _noise(33, 0.0085, 2)
	tex_a = ImageTexture.create_from_image(_image(a, N))
	tex_b = ImageTexture.create_from_image(_image(b, N))
	tex_f = ImageTexture.create_from_image(_image(f, FN))


static func _noise(s: int, freq: float, oct: int, ridged := false) -> FastNoiseLite:
	var n := FastNoiseLite.new()
	n.seed = s
	n.frequency = freq
	n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.fractal_type = FastNoiseLite.FRACTAL_RIDGED if ridged else FastNoiseLite.FRACTAL_FBM
	n.fractal_octaves = oct
	return n


static func _image(data: PackedFloat32Array, side: int) -> Image:
	return Image.create_from_data(side, side, false, Image.FORMAT_RGBAF, data.to_byte_array())


## A new stretch of road. When it only goes on from the last one (`further`) the land already laid
## stays; else everything the change can reach is computed again, nearest first (see `work`).
func set_road(r: Road, d: float, further := false) -> void:
	road = r
	_near_at = -1e9
	water.clear()
	for z: Dictionary in r.course.zones:
		var look: Dictionary = r.course.looks[int(z.look)]
		var u := roundi(r.country(float(z.from) + 1.0))
		if look.get("water") != null and not water.has(u):
			water[u] = look.water
	sample = clampi(int((d - r.origin) / Road.STEP), 0, r.pts.size() - 1)
	hint = clampi(hint, 0, r.pts.size() - 1)
	if not further:
		mid = Vector2i(1 << 20, 0)
		fmid = mid
		jobs.clear()
	follow(d)


func follow(d: float) -> void:
	var p := road.at(d)
	sample = clampi(int((d - road.origin) / Road.STEP), 0, road.pts.size() - 1)
	mid = _slide(false, mid, Vector2i(floori(p.x / CELL), floori(p.z / CELL)), N)
	fmid = _slide(true, fmid, Vector2i(floori(p.x / FCELL), floori(p.z / FCELL)), FN)


func _slide(is_far: bool, was: Vector2i, now: Vector2i, n: int) -> Vector2i:
	if was == now:
		return was
	var h := n / 2
	if absi(now.x - was.x) >= n or absi(now.y - was.y) >= n:
		for k in n: # all of it, from the middle out
			var o := (k + 1) / 2 * (1 if k % 2 else -1)
			jobs.append([is_far, now.x - h, now.y + (o if o < h else -h), n, true])
		return now
	for x in absi(now.x - was.x):
		var gx := was.x + h + x if now.x > was.x else was.x - h - 1 - x
		jobs.append([is_far, gx, now.y - h, n, false])
	for z in absi(now.y - was.y):
		var gz := was.y + h + z if now.y > was.y else was.y - h - 1 - z
		jobs.append([is_far, now.x - h, gz, n, true])
	return now


func busy() -> bool:
	return not jobs.is_empty()


## Computes waiting strips for about `usec`, then hands the textures over.
func work(usec: int) -> void:
	if jobs.is_empty():
		return
	var t := Time.get_ticks_usec()
	while not jobs.is_empty():
		var j: Array = jobs.pop_front()
		_strip(j[0], j[1], j[2], j[3], j[4])
		if j[0]:
			fdirty = true
		else:
			dirty = true
		if Time.get_ticks_usec() - t > usec:
			break
	if dirty:
		tex_a.update(_image(a, N))
		tex_b.update(_image(b, N))
		dirty = false
	if fdirty:
		tex_f.update(_image(f, FN))
		fdirty = false

func _strip(is_far: bool, x0: int, z0: int, count: int, along_x: bool) -> void:
	var size := FCELL if is_far else CELL
	var reach := 700 if is_far else 240
	var from := maxi(0, sample - reach)
	var to := mini(road.pts.size() - 1, sample + reach)
	var h := hint
	for k in count:
		var gx := x0 + (k if along_x else 0)
		var gz := z0 + (0 if along_x else k)
		var x := gx * size
		var z := gz * size
		h = road.near(x, z, h, k % (2 if is_far else 6) == 0, from, to)
		_cell(is_far, gx, gz, x, z, h)
	hint = h


func _cell(is_far: bool, gx: int, gz: int, x: float, z: float, i: int) -> void:
	var p := road.pts[i]
	var t := road.dirs[i]
	var fx := t.x
	var fz := t.z
	var fl := sqrt(fx * fx + fz * fz)
	fx /= fl
	fz /= fl
	var rx := x - p.x
	var rz := z - p.z
	var along := rx * fx + rz * fz
	var lat := rx * -fz + rz * fx
	if absf(along) > 4.0:
		lat = (1.0 if lat >= 0.0 else -1.0) * sqrt(rx * rx + rz * rz)
	along = clampf(along, -2.5, 2.5)
	var away := absf(lat)
	var d := road.origin + i * Road.STEP + along
	var lane := p.y + t.y / fl * along
	var u := road.country(d)
	var ka := road.region(int(u))
	var kb := road.region(int(u) + 1)
	var m := u - int(u)
	var roll := lerpf(ka.roll, kb.roll, m)
	var mount := lerpf(ka.mount, kb.mount, m)
	var ridged := lerpf(ka.ridged, kb.ridged, m)
	var wood := lerpf(ka.wood, kb.wood, m)
	var n := hills.get_noise_2d(x, z)
	var town := 0.0
	var tunnel := 0.0
	var paved := 0.0
	var dig := 0.0
	var hill := 0.0
	for e: Array in _features(d):
		var inside: float = minf(d - e[1], e[2] - d) # metres in from the nearer end
		match e[0]:
			"town":
				town = maxf(town, smoothstep(-40.0, 5.0, inside))
			"tunnel":
				if inside > -14.0:
					hill = maxf(hill, (9.5 + n * 4.0 + minf(inside, 45.0) * 0.55) * smoothstep(120.0, 34.0, away) * smoothstep(-1.5, 2.0, inside))
					if inside > -0.5:
						tunnel = 1.0
			"bridge", "viaduct":
				var span: float = maxf((e[2] - e[1]) * 0.5, 6.0)
				var over: float = clampf(1.0 - absf(d - (e[1] + e[2]) * 0.5) / (span + 10.0), 0.0, 1.0)
				dig = maxf(dig, smoothstep(0.0, 0.45, over) * (18.0 if e[0] == "viaduct" else 5.5) * smoothstep(420.0, 160.0, away))
			"flyover":
				dig = maxf(dig, smoothstep(-6.0, 4.0, inside) * 6.5 * smoothstep(300.0, 120.0, away))
	var flat := lerpf(5.5, 30.0, town)
	var k := smoothstep(flat, flat + 24.0, away)
	var far_z := road.soft[i]
	var h := lerpf(lane, far_z, smoothstep(50.0, 420.0, away))
	h += (n * roll * 1.5 + fine.get_noise_2d(x, z) * roll * 0.35 + roll * 0.30) * k
	if mount > 1.0 and away > 90.0:
		var r := ridge.get_noise_2d(x, z) * 0.5 + 0.5
		var s := hills.get_noise_2d(x * 0.31 + 900.0, z * 0.31) * 0.5 + 0.5
		h += lerpf(s * s, r * r, ridged) * mount * smoothstep(110.0, 1500.0, away) * 1.25
	h = lerpf(lane - 0.16, h, k)
	h += hill
	h -= dig
	var uk := roundi(u)
	if water.has(uk):
		var sea: Dictionary = water[uk]
		if (lat >= 0.0) == (float(sea.side) >= 0.0):
			var edge: float = float(sea.from) + n * 14.0
			var behind := maxf(42.0 - edge, 0.0) * town # past the houses of a village, not under them
			edge += behind
			var level := level_at(d)
			var out := smoothstep(edge - 8.0, edge + 16.0, away)
			if sea.get("to") != null:
				out *= smoothstep(float(sea.to) + behind + 24.0, float(sea.to) + behind + 4.0, away)
			h = lerpf(h, level - 3.5, out)
			wood *= 1.0 - out
	var o := 0
	var grown := wood * clampf((woods.get_noise_2d(x, z) * 1.5 + 0.35 + wood * 0.5) * 1.6, 0.0, 1.0) * smoothstep(5.0, 22.0, away) * (1.0 - town * smoothstep(90.0, 40.0, away)) * (1.0 - tunnel * 0.4)
	if is_far:
		o = (posmod(gz, FN) * FN + posmod(gx, FN)) * 4
		f[o] = h
		f[o + 1] = lat
		f[o + 2] = u
		f[o + 3] = grown
		return
	if town > 0.0:
		paved = town
	for c: Array in road.course.cobbles:
		if d >= c[0] and d <= c[1]:
			paved = maxf(paved, 1.0)
	o = (posmod(gz, N) * N + posmod(gx, N)) * 4
	a[o] = h
	a[o + 1] = lat
	a[o + 2] = u
	a[o + 3] = grown
	b[o] = lane
	b[o + 1] = tunnel
	b[o + 2] = paved
	b[o + 3] = town


## The level of open water beside the road here: the sea does not follow the climbs.
func level_at(d: float) -> float:
	var i := clampi(int((d - road.origin) / Road.STEP), 0, road.pts.size() - 1)
	var id: String = road.region(roundi(road.country(d))).id
	match id:
		"riviera", "fjord", "icefield":
			return 0.0
		"polder":
			return road.pts[i].y - 1.2
		"lario":
			return 198.0
	return road.soft[i] - 3.0


var _near_list: Array = []
var _near_at := -1e9


## Built features within a kilometre: [kind, from, to, feature].
func _features(d: float) -> Array:
	if absf(d - _near_at) > 300.0:
		_near_at = d
		_near_list.clear()
		for e: Dictionary in road.course.get("features", []):
			if e.to > d - 500.0 and e.from < d + 500.0:
				_near_list.append([e.kind, float(e.from), float(e.to), e])
	return _near_list


func _read(x: float, z: float, k: int) -> float:
	var gx := x / CELL
	var gz := z / CELL
	var ix := floori(gx)
	var iz := floori(gz)
	var u := gx - ix
	var v := gz - iz
	var x0 := posmod(ix, N)
	var x1 := posmod(ix + 1, N)
	var z0 := posmod(iz, N) * N
	var z1 := posmod(iz + 1, N) * N
	return lerpf(lerpf(a[(z0 + x0) * 4 + k], a[(z0 + x1) * 4 + k], u), lerpf(a[(z1 + x0) * 4 + k], a[(z1 + x1) * 4 + k], u), v)


func height(x: float, z: float) -> float:
	return _read(x, z, 0)


func away(x: float, z: float) -> float:
	return absf(_read(x, z, 1))


func wooded(x: float, z: float) -> float:
	return _read(x, z, 3)


func town(x: float, z: float) -> float:
	return b[(posmod(floori(z / CELL), N) * N + posmod(floori(x / CELL), N)) * 4 + 3]


func tunnel(x: float, z: float) -> float:
	return b[(posmod(floori(z / CELL), N) * N + posmod(floori(x / CELL), N)) * 4 + 1]


func country(x: float, z: float) -> float:
	return a[(posmod(floori(z / CELL), N) * N + posmod(floori(x / CELL), N)) * 4 + 2]
