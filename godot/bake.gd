class_name Bake
extends Node
## `-- --bake`: paints everything that would be dear to compute in a frame (volumetric clouds,
## brushwork, the land's colours, the sun's shadows) once, into baked/*.bin. The ride only
## reads them.

const TILE := 512


func run(world_only := false) -> void:
	var t := Time.get_ticks_msec()
	if OS.get_cmdline_user_args().has("--bake=leaf4"):
		var one := await _draw("../live/shaders/bake_leaf4", Vector2i(512, 512), {}, Image.FORMAT_RGBA8)
		_save("leaf4", one.save_webp_to_buffer(false))
		await _boughs()
		return
	if world_only:
		Paint.load_all()
		await WorldMap.bake(self)
		print("world ", Time.get_ticks_msec() - t, " ms")
		return
	DirAccess.make_dir_recursive_absolute("res://baked")
	Course.compute()
	print("grid ", Time.get_ticks_msec() - t, " ms")
	_save("grid", Course.data.to_byte_array().compress(FileAccess.COMPRESSION_ZSTD))
	_save("zones", Course.zones.to_byte_array().compress(FileAccess.COMPRESSION_ZSTD))
	Paint.set_height()
	var noise := await _draw("bake_noise", Vector2i(512, 512), {}, Image.FORMAT_RGB8)
	_save("noise", noise.save_webp_to_buffer(false))
	var leaf := await _draw("bake_leaf", Vector2i(256, 256), {}, Image.FORMAT_RGBA8)
	_save("leaf", leaf.save_webp_to_buffer(false))
	var four := await _draw("../live/shaders/bake_leaf4", Vector2i(512, 512), {}, Image.FORMAT_RGBA8)
	_save("leaf4", four.save_webp_to_buffer(false))
	await _boughs()
	Paint.load_small()
	print("small ", Time.get_ticks_msec() - t, " ms")
	var grid := ImageTexture.create_from_image(Image.create_from_data(Course.GRID, Course.GRID, false, Image.FORMAT_RGBAF, Course.data.to_byte_array()))
	var land := await _draw("bake_land", Vector2i(2048, 2048), {"grid_tex": grid, "zone_tex": ImageTexture.create_from_image(Image.create_from_data(Course.ZONES, Course.ZONES, false, Image.FORMAT_RGBAF, Course.zones.to_byte_array()))}, Image.FORMAT_RGBA8)
	land = await _draw("bake_paint", Vector2i(2048, 2048), {"src": ImageTexture.create_from_image(land), "radius": 3}, Image.FORMAT_RGBA8)
	_save("land", land.save_webp_to_buffer(true, 0.86))
	print("land ", Time.get_ticks_msec() - t, " ms")
	_heap()
	var sky := await _draw("bake_sky", Vector2i(4096, 1536), {}, Image.FORMAT_RGB8, _tile_puffs)
	sky = await _draw("bake_paint", Vector2i(4096, 1536), {"src": ImageTexture.create_from_image(sky), "radius": 5}, Image.FORMAT_RGB8)
	_save("sky", sky.save_webp_to_buffer(true, 0.9))
	print("sky ", Time.get_ticks_msec() - t, " ms")
	var cast := await _shadows()
	cast = await _draw("bake_shadow", Vector2i(4096, 4096), {"src": ImageTexture.create_from_image(cast), "grid_tex": grid}, Image.FORMAT_RGB8)
	_save("shadow", cast.save_webp_to_buffer(true, 0.8))
	Paint.load_all()
	var plan := await _plan()
	plan.resize(1024, 1024, Image.INTERPOLATE_LANCZOS)
	plan = await _draw("bake_paint", Vector2i(1024, 1024), {"src": ImageTexture.create_from_image(plan), "radius": 2}, Image.FORMAT_RGB8)
	_save("plan", plan.save_webp_to_buffer(true, 0.9))
	print("plan ", Time.get_ticks_msec() - t, " ms")
	await WorldMap.bake(self)
	print("done ", Time.get_ticks_msec() - t, " ms")


func _save(name: String, bytes: PackedByteArray) -> void:
	var f := FileAccess.open("res://baked/%s.bin" % name, FileAccess.WRITE)
	f.store_buffer(bytes)
	f.close()
	print("  %s: %.0f kB" % [name, bytes.size() / 1024.0])


## Draws a canvas shader tile by tile (a whole picture at once could hang the GPU).
func _draw(shader: String, size: Vector2i, params: Dictionary, format: Image.Format, before := Callable()) -> Image:
	var vp := SubViewport.new()
	vp.size = Vector2i(mini(TILE, size.x), mini(TILE, size.y))
	vp.transparent_bg = true
	vp.disable_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	var rect := ColorRect.new()
	rect.size = vp.size
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % shader)
	m.set_shader_parameter("full", Vector2(size))
	for k: String in params:
		m.set_shader_parameter(k, params[k])
	rect.material = m
	vp.add_child(rect)
	add_child(vp)
	var out := Image.create(size.x, size.y, false, Image.FORMAT_RGBA8)
	for y in range(0, size.y, TILE):
		for x in range(0, size.x, TILE):
			m.set_shader_parameter("origin", Vector2(x, y))
			if before.is_valid():
				before.call(m, Rect2(x, y, TILE, TILE), Vector2(size))
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			var img := vp.get_texture().get_image()
			img.convert(Image.FORMAT_RGBA8)
			out.blit_rect(img, Rect2i(Vector2i.ZERO, img.get_size()), Vector2i(x, y))
	vp.queue_free()
	out.convert(format)
	return out


## Trees, houses and poles laid flat along the sun, seen from straight above.
func _shadows() -> Image:
	return await _photograph(func(into: Node) -> void:
		var s := Scenery.new()
		into.add_child(s)
		s.build(true), Vector2i(4096, 4096), _from_above, Color.WHITE)


## The valley itself from straight above, for the little map.
func _plan() -> Image:
	RenderingServer.global_shader_parameter_set("air_k", 0.0)
	RenderingServer.global_shader_parameter_set("drift_k", 0.0)
	var img := await _photograph(func(into: Node) -> void:
		var s := Scenery.new()
		into.add_child(s)
		s.build(), Vector2i(2048, 2048), _from_above, Color.WHITE)
	RenderingServer.global_shader_parameter_set("air_k", 1.0)
	RenderingServer.global_shader_parameter_set("drift_k", 1.0)
	return img


func _from_above(cam: Camera3D) -> void:
	cam.size = Course.WORLD
	cam.position = Vector3(0, 400, 0)
	cam.rotation = Vector3(-PI * 0.5, 0, 0)


## Builds a scene of its own, takes one orthogonal picture of it and throws it away.
func _photograph(build: Callable, size: Vector2i, aim: Callable, back: Color) -> Image:
	var vp := SubViewport.new()
	vp.size = size
	vp.own_world_3d = true
	vp.msaa_3d = Viewport.MSAA_4X
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(vp)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = back
	var cam := Camera3D.new()
	cam.environment = env
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.near = 1.0
	cam.far = 2400.0
	aim.call(cam)
	vp.add_child(cam)
	build.call(vp)
	for i in 6:
		await RenderingServer.frame_post_draw
	var img := vp.get_texture().get_image()
	vp.queue_free()
	return img


# --- Clouds ---------------------------------------------------------------------------------

var puffs: Array = [] # [az, el, r, z, parent az, parent el, parent r, haze, base, height]


## Heaps the sky's cumulus: big puffs under a swelling outline, small ones on their shoulders,
## smaller ones on those. Angles in radians.
func _heap() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 19
	var z := 0.0
	var put := func(az: float, base: float, wide: float, tall: float, haze: float) -> void:
		z += 10.0
		var n := maxi(6, int(wide * 26.0))
		var domes: Array = []
		for q in rng.randi_range(2, 4):
			domes.append([rng.randf_range(-0.6, 0.6), rng.randf_range(0.34, 0.60), rng.randf_range(0.45, 0.85)])
		domes[0][2] = 1.0
		for i in n:
			var x := (i + rng.randf()) / n * 2.0 - 1.0
			var env := 0.30
			for q: Array in domes:
				env = maxf(env, sqrt(maxf(1.0 - pow((x - q[0]) / q[1], 2.0), 0.0)) * q[2])
			env *= 1.0 - pow(absf(x), 6.0)
			var y := 0.0
			var r := tall * lerpf(0.20, 0.32, rng.randf()) * (0.45 + 0.55 * env)
			while y < maxf(env * tall - r, 0.01):
				_puff(rng, az + x * wide * 0.5 + rng.randf_range(-0.3, 0.3) * r, base + y + r * 0.35, r, z + rng.randf_range(0.0, 0.6) * r - y * 0.4, haze, base, tall)
				y += r * rng.randf_range(0.7, 1.0)
				r *= rng.randf_range(0.82, 1.02)
	# Low banks far off, great towers before them, then small fair-weather clouds overhead.
	for i in 16:
		put.call(TAU * i / 16.0 + rng.randf_range(-0.15, 0.15), rng.randf_range(0.03, 0.06), rng.randf_range(0.35, 0.6), rng.randf_range(0.07, 0.13), 0.42)
	for i in 7:
		put.call(TAU * i / 7.0 + rng.randf_range(-0.25, 0.25), rng.randf_range(0.07, 0.12), rng.randf_range(0.75, 1.15), rng.randf_range(0.22, 0.42), 0.08)
	for i in 13:
		var tall := rng.randf_range(0.05, 0.11)
		put.call(rng.randf() * TAU, rng.randf_range(0.36, 0.95), tall * rng.randf_range(2.4, 3.6), tall, 0.0)
	print("  %d puffs" % puffs.size())


func _puff(rng: RandomNumberGenerator, x: float, y: float, r: float, z: float, haze: float, base: float, tall: float) -> void:
	puffs.append([x, y, r, z, x, y, r, haze, base, tall])
	for i in 7:
		var a := lerpf(-0.35, PI + 0.35, (i + rng.randf()) / 7.0)
		var q := r * rng.randf_range(0.34, 0.52)
		var far := rng.randf_range(0.62, 0.92)
		var cx := x + cos(a) * r * far
		var cy := y + sin(a) * r * far
		var cz := z + r * sqrt(1.0 - minf(far * far, 0.96)) * 0.8
		puffs.append([cx, cy, q, cz, x, y, r * 1.35, haze, base, tall])
		for j in 4:
			var b := a + rng.randf_range(-1.5, 1.5)
			var s := q * rng.randf_range(0.36, 0.55)
			puffs.append([cx + cos(b) * q * 0.86, cy + sin(b) * q * 0.86, s, cz + q * 0.4, x, y, r * 1.35, haze, base, tall])


## Hands the sky shader the puffs that touch one tile.
func _tile_puffs(m: ShaderMaterial, tile: Rect2, full: Vector2) -> void:
	var az := (tile.get_center().x / full.x - 0.5) * TAU
	var half := tile.size.x / full.x * PI
	var high := pow(1.0 - tile.position.y / full.y, 1.35) * 1.62 - 0.05
	var low := pow(maxf(1.0 - tile.end.y / full.y, 0.0), 1.35) * 1.62 - 0.05
	var rows: Array[PackedFloat32Array] = [PackedFloat32Array(), PackedFloat32Array(), PackedFloat32Array()]
	for p: Array in puffs:
		if absf(wrapf(p[0] - az, -PI, PI)) < half + p[2] + 0.03 and p[1] + p[2] + 0.03 > low and p[1] - p[2] - 0.03 < high:
			rows[0].append_array([p[0], p[1], p[2], p[3]])
			rows[1].append_array([p[4], p[5], p[6], p[7]])
			rows[2].append_array([p[8], p[9], 0.0, 0.0])
	var n := rows[0].size() / 4
	if n == 0:
		m.set_shader_parameter("count", 0)
		return
	var all := rows[0] + rows[1] + rows[2]
	m.set_shader_parameter("puffs", ImageTexture.create_from_image(Image.create_from_data(n, 3, false, Image.FORMAT_RGBAF, all.to_byte_array())))
	m.set_shader_parameter("count", n)


func _boughs() -> void:
	var b := await _draw("../live/shaders/bake_bough", Vector2i(1024, 512), {}, Image.FORMAT_RGBA8)
	_save("bough", b.save_webp_to_buffer(false))
