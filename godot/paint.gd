class_name Paint
## The baked pictures and the materials that wear them. Every material shares the same light
## (shaders/paint.gdshaderinc); this hands each one the maps it reads.

static var height: Texture2D
static var land: Texture2D
static var shadow: Texture2D
static var noise: Texture2D
static var leaf: Texture2D
static var sky: Texture2D
static var leaf4: Texture2D # four clumps of leaves (live/shaders/bake_leaf4)
static var bough: Texture2D # two boughs of a conifer (live/shaders/bake_bough)
static var plan: Texture2D # the valley from straight above, for the little map
static var shadow_img: Image


static func _bytes(name: String) -> PackedByteArray:
	return FileAccess.get_file_as_bytes("res://baked/%s.bin" % name)


static func webp(name: String) -> Image:
	var img := Image.new()
	img.load_webp_from_buffer(_bytes(name))
	return img


static func ready() -> bool:
	for f: String in ["grid", "land", "shadow", "noise", "leaf", "sky", "plan", "world", "zones"]:
		if not FileAccess.file_exists("res://baked/%s.bin" % f):
			return false
	return true


static func load_grid() -> void:
	var size := Course.GRID * Course.GRID * 16
	Course.data = _bytes("grid").decompress(size, FileAccess.COMPRESSION_ZSTD).to_float32_array()
	Course.zones = _bytes("zones").decompress(Course.ZONES * Course.ZONES * 16, FileAccess.COMPRESSION_ZSTD).to_float32_array()
	set_height()


static func set_height() -> void:
	var img := Image.create_from_data(Course.GRID, Course.GRID, false, Image.FORMAT_RGBAF, Course.data.to_byte_array())
	img.convert(Image.FORMAT_RGF)
	height = ImageTexture.create_from_image(img)


static func mipped(img: Image) -> ImageTexture:
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


static func load_all() -> void:
	load_grid()
	load_small()
	land = mipped(webp("land"))
	shadow_img = webp("shadow")
	shadow_img.convert(Image.FORMAT_R8)
	shadow = mipped(shadow_img)
	sky = ImageTexture.create_from_image(webp("sky"))
	if FileAccess.file_exists("res://baked/plan.bin"):
		plan = ImageTexture.create_from_image(webp("plan"))


## What the ride in the app needs, and no more.
static func load_live() -> void:
	noise = mipped(webp("noise"))
	leaf4 = mipped(webp("leaf4"))
	bough = mipped(webp("bough"))
	sky = ImageTexture.create_from_image(webp("sky"))


static func load_small() -> void:
	noise = mipped(webp("noise"))
	leaf = mipped(webp("leaf"))


## Is this place in the sun (0..1)?
static func sun_at(x: float, z: float) -> float:
	var w := shadow_img.get_width()
	var px := clampi(int((x / Course.WORLD + 0.5) * w), 0, w - 1)
	var pz := clampi(int((z / Course.WORLD + 0.5) * w), 0, w - 1)
	return shadow_img.get_pixel(px, pz).r


static func mat(name: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/%s.gdshader" % name)
	m.set_shader_parameter("height_tex", height)
	m.set_shader_parameter("land_tex", land)
	m.set_shader_parameter("shadow_tex", shadow)
	m.set_shader_parameter("noise_tex", noise)
	m.set_shader_parameter("leaf_tex", leaf)
	m.set_shader_parameter("sky_tex", sky)
	for k: String in params:
		m.set_shader_parameter(k, params[k])
	return m


## A colour as painters name it (sRGB), in the linear space the shaders light in.
static func k(hex: String, cloth := 1.0) -> Color:
	var c := Color(hex).srgb_to_linear()
	c.a = cloth
	return c
