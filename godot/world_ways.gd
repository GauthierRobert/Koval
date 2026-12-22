class_name WorldWays
## Draws the world's roads the way roads come to be (bake only). The game joins its villages by
## near-straight lines, which reads as a mesh of triangles from above. Here:
## - only some pairs of villages are joined: enough to reach every one, plus the links that close
##   a long loop worth riding; short cuts that would close a triangle are left out;
## - each road looks for its way over the land, along soft ground and valleys, around summits and
##   bays, and joins a road already there when one goes its way (hence forks and shared passes);
## - it is then smoothed, given sweeping bends, and switchbacks where it climbs hard.
## Rivers run from the high ground to the sea the same way.

const CELLS := 480
const LOOP := 1.35 # a link is drawn when the way round is this many times longer

const SHARED := 9.0 # what riding along a road already there costs: the less, the more they merge

static var grid: AStarGrid2D
static var used := {}
static var beside := {}


static func _cell(km: Vector2) -> Vector2i:
	var u := WorldMap.unit(km)
	return Vector2i(clampi(int((u.x / Course.WORLD + 0.5) * CELLS), 0, CELLS - 1), clampi(int((u.z / Course.WORLD + 0.5) * CELLS), 0, CELLS - 1))


static func _km(c: Vector2i) -> Vector2:
	var u := ((Vector2(c) + Vector2(0.5, 0.5)) / CELLS - Vector2(0.5, 0.5)) * Course.WORLD
	return Vector2(u.x / WorldMap.SCALE + 30.0, 20.0 - u.y / WorldMap.SCALE)


static func _at(c: Vector2i) -> int: # the survey's cell under a path cell
	var g := Course.GRID
	return clampi(int((c.y + 0.5) / CELLS * g), 0, g - 1) * g + clampi(int((c.x + 0.5) / CELLS * g), 0, g - 1)


static func _ground(noise_seed: int, river: bool) -> void:
	var broad := FastNoiseLite.new()
	broad.seed = noise_seed
	broad.frequency = 0.021
	broad.fractal_octaves = 2
	var fine := FastNoiseLite.new()
	fine.seed = noise_seed + 7
	fine.frequency = 0.055
	fine.fractal_octaves = 1
	grid = AStarGrid2D.new()
	grid.region = Rect2i(0, 0, CELLS, CELLS)
	grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ALWAYS
	grid.update()
	for y in CELLS:
		for x in CELLS:
			var c := Vector2i(x, y)
			var i := _at(c)
			# Soft ground lies along the noise's level lines: long natural corridors.
			var w := 1.5 + 7.0 * minf(absf(broad.get_noise_2d(x, y)) * 3.2, 1.0) + 3.0 * minf(absf(fine.get_noise_2d(x, y)) * 2.6, 1.0)
			w += WorldMap.heights[i] * (0.55 if river else 0.32)
			if WorldMap.road_km[i] <= 0.0: # the sea
				w = 1.0 if river else (2.5 if WorldMap.kind[i] == 18 else 26.0)
			grid.set_point_weight_scale(c, w)


static func trace() -> void:
	WorldMap.ways.clear()
	WorldMap.rivers.clear()
	_rivers()
	_ground(5, false)
	used.clear()
	beside.clear()
	var high := {}
	var spot := {}
	for n: Array in WorldMap.nodes:
		spot[n[0]] = Vector2(n[1], n[2])
		high[n[0]] = n[3]
	# Shortest links first; one is kept only if the way round is much longer.
	var links := []
	for r: Dictionary in WorldMap.roads:
		links.append([spot[r.from].distance_to(spot[r.to]), r.from, r.to, r.climb])
	links.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	var near := {}
	for n: Array in WorldMap.nodes:
		near[n[0]] = []
	var kept := 0
	for l: Array in links:
		if _way_round(near, l[1], l[2], l[0] * LOOP) <= l[0] * LOOP:
			continue
		near[l[1]].append([l[2], l[0]])
		near[l[2]].append([l[1], l[0]])
		_road(spot[l[1]], spot[l[2]], absf(high[l[1]] - high[l[2]]) / (l[0] * 1000.0))
		kept += 1
	print("  %d roads kept of %d" % [kept, links.size()])


## Length of the shortest way from a to b on the links kept so far, giving up past `most`.
static func _way_round(near: Dictionary, a: String, b: String, most: float) -> float:
	var best := {a: 0.0}
	var open := [[0.0, a]]
	while not open.is_empty():
		var k := 0
		for i in open.size():
			if open[i][0] < open[k][0]:
				k = i
		var here: Array = open.pop_at(k)
		if here[1] == b:
			return here[0]
		if here[0] > most:
			return INF
		for e: Array in near[here[1]]:
			var d: float = here[0] + e[1]
			if d < best.get(e[0], INF):
				best[e[0]] = d
				open.append([d, e[0]])
	return INF


static func _road(a: Vector2, b: Vector2, steep: float) -> void:
	var path := grid.get_id_path(_cell(a), _cell(b))
	if path.size() < 2:
		return
	# Only the stretches that are new are drawn; the rest is the road already there. A stretch
	# leaves and joins it where it was really laid, not where its cells are: else the shared part
	# would show twice, one line beside the other.
	var run := PackedVector2Array()
	var cells: Array[Vector2i] = []
	for i in path.size():
		var c := path[i]
		var old := used.has(c)
		run.append(a if i == 0 else (b if i == path.size() - 1 else (used[c] if old else _km(c))))
		cells.append(c)
		if old or i == path.size() - 1:
			if cells.any(func(q: Vector2i) -> bool: return not used.has(q)):
				_settle(cells, _lay(run, steep))
			run = PackedVector2Array([run[-1]])
			cells = [c]
	for c in path:
		grid.set_point_weight_scale(c, SHARED)
	for c in path: # on a road or well away from it, never alongside
		for y in range(-4, 5):
			for x in range(-4, 5):
				var o := c + Vector2i(x, y)
				if grid.is_in_boundsv(o) and not used.has(o) and not beside.has(o):
					beside[o] = true
					grid.set_point_weight_scale(o, grid.get_point_weight_scale(o) + 14.0)
	used[_cell(a)] = a
	used[_cell(b)] = b


## Remembers where a road was laid, for those that will share it.
static func _settle(cells: Array[Vector2i], line: PackedVector2Array) -> void:
	for i in cells.size():
		if used.has(cells[i]):
			continue
		var p := _km(cells[i])
		var best: Vector2 = line[0]
		for q in line:
			if q.distance_squared_to(p) < best.distance_squared_to(p):
				best = q
		used[cells[i]] = best


## Every road of the game as it goes on the picture, over the painted ones: "from-to" -> points in
## the units of its frame (SPAN). The start picker draws the ways out of a place with them.
static func follow() -> Dictionary:
	for y in CELLS:
		for x in CELLS:
			var c := Vector2i(x, y)
			grid.set_point_weight_scale(c, 1.0 if used.has(c) else 500.0)
	var spot := {}
	for n: Array in WorldMap.nodes:
		spot[n[0]] = Vector2(n[1], n[2])
	var out := {}
	for road: Dictionary in WorldMap.roads:
		var a: Vector2 = spot[road.from]
		var b: Vector2 = spot[road.to]
		var line := PackedVector2Array()
		for c in grid.get_id_path(_cell(a), _cell(b)):
			var p: Vector2 = used.get(c, _km(c))
			if line.is_empty() or line[-1].distance_to(p) > 0.05:
				line.append(p)
		var pts := []
		for p in _soft(line, 2):
			var i := _at(_cell(p))
			var at := WorldMap.on_picture(p, WorldMap.heights[i] / 0.0085) * WorldMap.SPAN
			pts.append_array([snappedf(at.x, 0.1), snappedf(at.y, 0.1)])
		out["%s-%s" % [road.from, road.to]] = pts
	return out


static func _even(line: PackedVector2Array, step: float) -> PackedVector2Array:
	var out := PackedVector2Array([line[0]])
	var left := step
	for i in line.size() - 1:
		var a := line[i]
		var d := a.distance_to(line[i + 1])
		while d >= left:
			a = a.move_toward(line[i + 1], left)
			d -= left
			left = step
			out.append(a)
		left -= d
	if out[-1].distance_to(line[-1]) < step * 0.5 and out.size() > 1:
		out[-1] = line[-1]
	else:
		out.append(line[-1])
	return out


static func _soft(line: PackedVector2Array, times: int) -> PackedVector2Array:
	for t in times:
		var out := line.duplicate()
		for i in range(1, line.size() - 1):
			out[i] = (line[i - 1] + line[i] * 2.0 + line[i + 1]) * 0.25
		line = out
	return line


## Lays a stretch on the land and tells where it went.
static func _lay(run: PackedVector2Array, steep: float) -> PackedVector2Array:
	if run.size() < 3 or run[0].distance_to(run[-1]) < 0.35:
		WorldMap.ways.append(run)
		return run
	var line := _soft(_even(run, 0.12), 26)
	var n := line.size()
	var wander := FastNoiseLite.new()
	wander.seed = int(absf(run[0].x * 131.0 + run[-1].y * 77.0))
	wander.frequency = 0.045
	wander.fractal_octaves = 2
	var out := line.duplicate()
	for i in range(1, n - 1):
		var side := (line[mini(i + 3, n - 1)] - line[maxi(i - 3, 0)]).normalized().orthogonal()
		var ends := smoothstep(0.0, 1.0, minf(i, n - 1 - i) * 0.12 / 1.1)
		var off := wander.get_noise_1d(i) * 0.85 * ends
		# Switchbacks over the steepest part of a hard climb.
		if steep > 0.045 and n * 0.12 > 2.0:
			var t := float(i) / n
			var zone := smoothstep(0.22, 0.32, t) * (1.0 - smoothstep(0.68, 0.78, t))
			off = lerpf(off, sin(i * 0.12 * TAU / 1.3) * 0.34, zone)
		out[i] = line[i] + side * off
	WorldMap.ways.append(out)
	return out


static func _rivers() -> void:
	_ground(31, true)
	var rng := RandomNumberGenerator.new()
	rng.seed = 9
	var want := {"alpine": 4, "glacier": 1, "fjord": 2, "highlands": 2, "lario": 2, "ardennes": 3, "toscana": 2, "sakura": 3, "jungle": 3, "savanna": 2, "flanders": 1, "nord": 1, "mesa": 1}
	var shore: Array[Vector2i] = []
	for y in range(2, CELLS - 2, 2):
		for x in range(2, CELLS - 2, 2):
			var c := Vector2i(x, y)
			if WorldMap.road_km[_at(c)] <= 0.0 and WorldMap.kind[_at(c)] != 18:
				for d: Vector2i in [Vector2i(2, 0), Vector2i(-2, 0), Vector2i(0, 2), Vector2i(0, -2)]:
					if WorldMap.road_km[_at(c + d)] > 0.0 and WorldMap.kind[_at(c + d)] < 19:
						shore.append(c)
						break
	for id: String in want:
		for q in want[id]:
			# A spring on the region's higher ground, and a mouth neither next door nor far away.
			var spring := Vector2i.ZERO
			var top := -1.0
			for i in 60:
				var n: Array = WorldMap.nodes[rng.randi() % WorldMap.nodes.size()]
				if n[4] != id:
					continue
				var c := _cell(Vector2(n[1], n[2]) + Vector2(rng.randf_range(-4, 4), rng.randf_range(-4, 4)))
				var h := WorldMap.heights[_at(c)] + rng.randf() * 5.0
				if WorldMap.road_km[_at(c)] > 0.0 and h > top:
					top = h
					spring = c
			if top < 0.0:
				continue
			var mouth := Vector2i.ZERO
			var best := INF
			for c in shore:
				var d := Vector2(c - spring).length()
				d = absf(d - 48.0) + rng.randf() * 40.0
				if d < best:
					best = d
					mouth = c
			var path := grid.get_id_path(spring, mouth)
			var line := PackedVector2Array()
			for c in path:
				line.append(_km(c))
				if WorldMap.road_km[_at(c)] <= 0.0:
					break
				grid.set_point_weight_scale(c, 0.8)
			if line.size() > 8:
				var even := _soft(_even(line, 0.15), 14)
				var wind := FastNoiseLite.new()
				wind.seed = spring.x + spring.y
				wind.frequency = 0.06
				var bed := even.duplicate()
				for i in range(2, even.size() - 2):
					bed[i] += (even[i + 2] - even[i - 2]).normalized().orthogonal() * wind.get_noise_1d(i) * 0.7 * smoothstep(0.0, 8.0, i)
				WorldMap.rivers.append(bed)
