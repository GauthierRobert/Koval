class_name Hud
extends Control
## The ride's numbers on slips of cream paper, the lap's profile, and what grandma says. The
## values are simulated: the POC is not wired to a trainer.

const INK := Color("3d3a4a")
const SOFT := Color("7d776f")
const PAPER := Color(0.985, 0.955, 0.885, 0.93)
const RED := Color("cf4a3c")
const SAYS := ["Regardez les coquelicots, quelle année !", "Respirez, la côte n'est pas pressée.", "Sentez-moi ces cerisiers…", "Le pain est encore chaud, dépêchons-nous !", "À mon âge, on ne freine plus.", "Le grand arbre était déjà là pour ma grand-mère."]

var font: FontVariation
var bold: FontVariation
var watts := 182.0
var pulse := 138.0
var info := {}
var wait := 0.0
var profile := PackedVector2Array()
var low := 1e9
var high := -1e9


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	font = FontVariation.new()
	font.base_font = ThemeDB.fallback_font
	font.variation_embolden = 0.35
	bold = FontVariation.new()
	bold.base_font = ThemeDB.fallback_font
	bold.variation_embolden = 0.9
	for i in 121:
		var y := Course.at(Course.length * i / 120.0).y
		low = minf(low, y)
		high = maxf(high, y)
		profile.append(Vector2(i / 120.0, y))


func tell(delta: float, time: float, dist: float, speed: float, gap: float, slope: float) -> void:
	watts = lerpf(watts, 185.0 + slope * 900.0 + sin(time * 1.7) * 6.0, 1.0 - exp(-delta))
	pulse = lerpf(pulse, 118.0 + watts * 0.12, 1.0 - exp(-delta * 0.1))
	wait -= delta
	if wait > 0.0:
		return
	wait = 0.2 # five times a second is plenty for numbers
	info = {"time": time, "dist": dist, "kmh": speed * 3.6, "gap": gap, "slope": slope * 100.0, "rpm": clampf(speed / 5.4, 1.0, 1.7) * 60.0}
	queue_redraw()


func _slip(r: Rect2) -> void:
	var s := StyleBoxFlat.new()
	s.bg_color = PAPER
	s.set_corner_radius_all(14)
	s.shadow_color = Color(0.16, 0.15, 0.30, 0.22)
	s.shadow_size = 7
	s.shadow_offset = Vector2(0, 3)
	draw_style_box(s, r)


func _text(at: Vector2, t: String, size: int, col: Color, f: Font = null, align := HORIZONTAL_ALIGNMENT_LEFT, w := -1.0) -> void:
	draw_string(f if f else font, at, t, align, w, size, col)


func _draw() -> void:
	if info.is_empty():
		return
	var full := get_viewport_rect().size
	var k := full.y / 720.0
	draw_set_transform(Vector2.ZERO, 0.0, Vector2(k, k))
	var w := full.x / k
	# Power first, then the rest.
	_slip(Rect2(24, 24, 214, 116))
	_text(Vector2(42, 84), "%d" % roundi(watts), 52, INK, bold)
	_text(Vector2(148, 84), "watts", 17, SOFT)
	var zone := clampf(watts / 320.0, 0.0, 1.0)
	draw_line(Vector2(44, 98), Vector2(218, 98), Color(INK, 0.14), 6.0)
	draw_line(Vector2(44, 98), Vector2(44 + 174 * zone, 98), Color("e0a849").lerp(RED, zone), 6.0)
	_text(Vector2(42, 126), "%d tr/min" % roundi(info.rpm), 15, INK)
	_text(Vector2(140, 126), "%d bpm" % roundi(pulse), 15, RED)
	# Grandma.
	_slip(Rect2(w - 238, 24, 214, 84))
	_text(Vector2(w - 220, 50), "Grand-mère devant", 14, SOFT)
	_text(Vector2(w - 220, 90), ("%.1f m" % info.gap).replace(".", ","), 34, INK, bold)
	# The lap: where you are on its hills.
	var pw := 460.0
	var px := (w - pw) * 0.5
	_slip(Rect2(px, 628, pw, 70))
	var pts := PackedVector2Array()
	for p in profile:
		pts.append(Vector2(px + 18 + p.x * (pw - 36), 668 - (p.y - low) / (high - low) * 26.0))
	var fill := pts.duplicate()
	fill.append(Vector2(px + pw - 18, 674))
	fill.append(Vector2(px + 18, 674))
	draw_colored_polygon(fill, Color("8fa85a", 0.55))
	draw_polyline(pts, Color("5f7f45"), 2.5, true)
	for who: Array in [[info.dist + info.gap, Color("e0a849")], [info.dist, RED]]:
		var f: float = fposmod(who[0] / Course.length, 1.0)
		var p := pts[int(f * 120.0)].lerp(pts[mini(int(f * 120.0) + 1, 120)], fposmod(f * 120.0, 1.0))
		draw_circle(p, 7.0, Color("fbf4e2"))
		draw_circle(p, 5.0, who[1])
	_text(Vector2(px + 18, 692), ("%.1f km/h" % info.kmh).replace(".", ","), 14, INK)
	_text(Vector2(px, 692), ("%.2f km" % (info.dist / 1000.0)).replace(".", ","), 14, INK, null, HORIZONTAL_ALIGNMENT_CENTER, pw)
	_text(Vector2(px, 692), ("%+.1f %%" % info.slope).replace(".", ","), 14, INK, null, HORIZONTAL_ALIGNMENT_RIGHT, pw - 18)
	# What she says, now and then.
	var turn := fposmod(info.time, 21.0)
	if turn > 5.0 and turn < 11.0:
		var t: String = SAYS[int(info.time / 21.0) % SAYS.size()]
		var tw := font.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, 17).x
		_slip(Rect2((w - tw) * 0.5 - 22, 34, tw + 44, 44))
		_text(Vector2((w - tw) * 0.5, 62), t, 17, INK)
