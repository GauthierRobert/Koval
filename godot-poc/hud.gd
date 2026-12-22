class_name Hud
extends Control
## What the rider reads while pedalling, written on brush strokes over the picture: the power
## dial and its target, the workout, the little map, the lap's hills, Mamie's words and the name
## of each place as it is reached. The values are simulated: the POC has no trainer.

const FTP := 240.0
# The workout: [name, seconds, share of FTP].
const BLOCKS := [["Échauffement", 150.0, 0.55], ["Tempo", 180.0, 0.82], ["Récupération", 75.0, 0.50], ["Seuil", 150.0, 0.98], ["Récupération", 75.0, 0.50], ["Seuil", 150.0, 0.98], ["Retour au calme", 160.0, 0.50]]
# What she says on the way to each place.
const SAYS := ["Regardez les coquelicots, mon chou. Quelle année !", "Respirez par le nez, ça sent la cerise. Presque.", "Le pain est encore chaud. On ne traîne pas !", "Vous boirez au ponton, mon poussin. Pas avant.", "Chut. Mistigri dort dans le panier.", "Ça tourne, ça grimpe, j'adore. Changez de vitesse !", "Le Grand Arbre était déjà là pour ma grand-mère.", "À mon âge, on ne freine plus. On klaxonne."]
const DIAL := 74.0

var watts := 132.0
var pulse := 118.0
var kmh := 0.0
var rpm := 0.0
var slope := 0.0
var gap := 0.0
var dist := 0.0
var time := 0.0
var target := 132.0
var block := 0
var block_left := 0.0
var clock := 0.0

var strokes := {}
var mini_map: ColorRect
var live: Control # redrawn every frame: tokens and needle
var words: Control # redrawn a few times a second
var card: Control
var wait := 0.0
var profile := PackedVector2Array()
var place := -1
var awake := false # true once riding: the warm-up lap earns no stamp
var card_t := 99.0
var card_new := false


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	strokes["dial"] = Ui.swash(self, 0.12, Color(Ui.INK, 0.84), true)
	strokes["side"] = Ui.swash(self, 0.42, Color(Ui.INK, 0.78))
	strokes["work"] = Ui.swash(self, 0.63, Color(Ui.INK, 0.80))
	strokes["hills"] = Ui.swash(self, 0.87, Color(Ui.INK, 0.80))
	strokes["rim"] = Ui.swash(self, 0.25, Color(Ui.INK, 0.92), true)
	strokes["next"] = Ui.swash(self, 0.55, Color(Ui.INK, 0.82))
	strokes["say"] = Ui.swash(self, 0.08, Color(Ui.INK, 0.84))
	strokes["card"] = Ui.swash(self, 0.95, Color(Ui.INK, 0.84))
	mini_map = ColorRect.new()
	mini_map.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/minimap.gdshader")
	m.set_shader_parameter("plan", Paint.plan)
	m.set_shader_parameter("noise_tex", Paint.noise)
	mini_map.material = m
	add_child(mini_map)
	words = _layer(_words)
	live = _layer(_live)
	card = _layer(_card)
	var low := 1e9
	var high := -1e9
	for i in 181:
		var y := Course.at(Course.length * i / 180.0).y
		low = minf(low, y)
		high = maxf(high, y)
		profile.append(Vector2(i / 180.0, y))
	for i in 181:
		profile[i].y = (profile[i].y - low) / (high - low)


func _layer(paint: Callable) -> Control:
	var c := Control.new()
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	c.draw.connect(paint)
	add_child(c)
	return c


func _dial_at() -> Vector2:
	return Vector2(112, get_viewport_rect().size.y - 112)


func _map_at() -> Vector2:
	return Vector2(get_viewport_rect().size.x - 122, 122)


func _hills() -> Rect2:
	var s := get_viewport_rect().size
	var w := clampf(s.x - 660.0, 420.0, 760.0)
	return Rect2(s.x * 0.5 - w * 0.5 + 60.0, s.y - 104, w, 80)


func tell(delta: float, t: float, d: float, speed: float, ahead: float, climb: float) -> void:
	time = t
	dist = d
	gap = ahead
	slope = climb * 100.0
	kmh = speed * 3.6
	rpm = clampf(speed / 5.4, 1.0, 1.7) * 60.0
	clock += delta
	# Where the workout stands.
	var total := 0.0
	for b: Array in BLOCKS:
		total += b[1]
	var c := fposmod(clock, total)
	for i in BLOCKS.size():
		if c < BLOCKS[i][1]:
			block = i
			block_left = BLOCKS[i][1] - c
			break
		c -= BLOCKS[i][1]
	target = roundf(BLOCKS[block][2] * FTP)
	watts = lerpf(watts, target + sin(t * 1.7) * 5.0 + sin(t * 0.61) * 7.0 + climb * 60.0, 1.0 - exp(-delta * 0.8))
	pulse = lerpf(pulse, 92.0 + watts * 0.29, 1.0 - exp(-delta * 0.05))
	var s := fposmod(d / Course.length, 1.0)
	var now := Places.here(s)
	if now != place:
		place = now
		if now >= 0 and awake:
			card_new = Places.find(now)
			card_t = 0.0
	card_t += delta
	_layout()
	live.queue_redraw()
	if card_t < 6.0:
		card.queue_redraw()
	elif card_t - delta < 6.0:
		card.queue_redraw()
	wait -= delta
	if wait <= 0.0:
		wait = 0.15
		words.queue_redraw()


func _saying() -> String:
	var turn := fposmod(time, 24.0)
	return SAYS[Places.next(fposmod(dist / Course.length, 1.0))[0]] if turn > 7.0 and turn < 14.0 else ""


func _layout() -> void:
	var s := get_viewport_rect().size
	Ui.lay(strokes.dial, Rect2(_dial_at() - Vector2(100, 100), Vector2(200, 200)))
	Ui.lay(strokes.side, Rect2(_dial_at() + Vector2(84, -40), Vector2(176, 112)))
	Ui.lay(strokes.work, Rect2(s.x * 0.5 - 238, 4, 476, 106))
	Ui.lay(strokes.hills, _hills().grow_individual(34, 10, 132, 14))
	Ui.lay(strokes.rim, Rect2(_map_at() - Vector2(108, 108), Vector2(216, 216)))
	Ui.lay(strokes.next, Rect2(s.x - 276, 218, 268, 82))
	mini_map.position = _map_at() - Vector2(94, 94)
	mini_map.size = Vector2(188, 188)
	var p := Course.at(dist)
	(mini_map.material as ShaderMaterial).set_shader_parameter("centre", Vector2(p.x, p.z))
	var said := _saying()
	strokes.say.visible = said != ""
	if said != "":
		var turn := fposmod(time, 24.0)
		Ui.lay(strokes.say, Rect2(52, 112, Ui.width(said, 19, Ui.serif_plain) + 100, 66))
		(strokes.say.material as ShaderMaterial).set_shader_parameter("reveal", ease(clampf((turn - 7.0) * 3.0, 0, 1), 0.4))
	strokes.card.visible = place >= 0 and card_t < 5.4
	if strokes.card.visible:
		var w := Ui.width(Places.ALL[place].name, 48, Ui.serif)
		Ui.lay(strokes.card, Rect2(s.x * 0.5 - w * 0.5 - 110, s.y * 0.235, w + 190, 104))
		(strokes.card.material as ShaderMaterial).set_shader_parameter("reveal", ease(clampf(card_t * 2.6, 0, 1), 0.4))
		strokes.card.modulate.a = clampf((5.2 - card_t) * 2.5, 0, 1)


func _heat(share: float) -> Color:
	if share < 0.6:
		return Ui.LAKE
	if share < 0.9:
		return Ui.LEAF.lerp(Ui.SUN, clampf((share - 0.75) / 0.15, 0, 1))
	return Ui.SUN.lerp(Ui.POPPY, clampf((share - 0.9) / 0.12, 0, 1))


func _words() -> void:
	var s := get_viewport_rect().size
	var o := _dial_at()
	Ui.text(words, o + Vector2(-80, 14), "%d" % roundi(watts), 50, Ui.WHITE, Ui.sans_bold, HORIZONTAL_ALIGNMENT_CENTER, 160)
	Ui.text(words, o + Vector2(-80, 34), "watts", 15, Ui.MIST, Ui.sans, HORIZONTAL_ALIGNMENT_CENTER, 160)
	Ui.text(words, o + Vector2(-80, 66), "cible %d" % roundi(target), 16, Ui.SUN, Ui.sans_bold, HORIZONTAL_ALIGNMENT_CENTER, 160)
	var x := o.x + 116
	for row: Array in [[Ui.comma(kmh), "km/h", -10.0, Ui.WHITE], ["%d" % roundi(rpm), "tr/min", 20.0, Ui.WHITE], ["%d" % roundi(pulse), "bpm", 50.0, Ui.POPPY.lightened(0.25)]]:
		Ui.text(words, Vector2(x - 8, o.y + row[2]), row[0], 25, row[3], Ui.sans_bold, HORIZONTAL_ALIGNMENT_RIGHT, 58)
		Ui.text(words, Vector2(x + 58, o.y + row[2]), row[1], 15, Ui.MIST)
	# The workout.
	var left := s.x * 0.5 - 178
	Ui.text(words, Vector2(left, 47), BLOCKS[block][0], 22, Ui.WHITE, Ui.serif)
	Ui.text(words, Vector2(left, 47), "%d:%02d" % [int(block_left) / 60, int(block_left) % 60], 24, Ui.WHITE, Ui.sans_bold, HORIZONTAL_ALIGNMENT_RIGHT, 356)
	var total := 0.0
	for b: Array in BLOCKS:
		total += b[1]
	var bx := left
	for i in BLOCKS.size():
		var w: float = BLOCKS[i][1] / total * 356.0
		var h: float = BLOCKS[i][2] * 26.0
		var c := _heat(BLOCKS[i][2])
		var r := Rect2(bx + 1.5, 84 - h, w - 3, h)
		words.draw_rect(r, Color(c, 0.32 if i >= block else 0.95))
		if i == block:
			words.draw_rect(Rect2(r.position, Vector2(r.size.x * (1.0 - block_left / BLOCKS[i][1]), h)), c)
			words.draw_rect(Rect2(bx + 1.5, 86, w - 3, 2.5), Ui.WHITE)
		bx += w
	# The road ahead: next place, and Mamie.
	var nx := Places.next(fposmod(dist / Course.length, 1.0))
	Ui.text(words, Vector2(s.x - 240, 252), Places.ALL[nx[0]].name, 18, Ui.WHITE, Ui.serif)
	Ui.text(words, Vector2(s.x - 240, 277), "dans %d m" % (roundi(nx[1] / 10.0) * 10), 16, Ui.SUN, Ui.sans_bold)
	Ui.text(words, Vector2(s.x - 240, 277), "Mamie +%s m" % Ui.comma(gap), 16, Ui.MIST, Ui.sans, HORIZONTAL_ALIGNMENT_RIGHT, 206)
	# The lap's hills, coloured by how steep they are.
	var r := _hills()
	var under := PackedVector2Array([Vector2(r.end.x, r.end.y), Vector2(r.position.x, r.end.y)])
	var tops := PackedVector2Array()
	var tints := PackedColorArray()
	for p in profile:
		tops.append(Vector2(r.position.x + p.x * r.size.x, r.end.y - 14 - p.y * 40))
		under.append(tops[-1])
	words.draw_colored_polygon(under, Color(Ui.WHITE, 0.13))
	for i in 180:
		var steep := (Course.at((i + 1.5) / 180.0 * Course.length).y - Course.at((i - 0.5) / 180.0 * Course.length).y) / (Course.length / 90.0)
		var c := Ui.LEAF.lerp(Ui.SUN, smoothstep(0.02, 0.05, steep)).lerp(Ui.POPPY, smoothstep(0.05, 0.09, steep)).lerp(Ui.LAKE, smoothstep(-0.01, -0.04, steep))
		tints.append(c)
	tints.append(tints[-1])
	words.draw_polyline_colors(tops, tints, 4.5, true)
	for p: Dictionary in Places.ALL:
		Ui.stamp(words, Vector2(r.position.x + p.at * r.size.x, r.end.y - 2), 10, p.stamp, Places.found.has(p.stamp), Color(p.tint))
	Ui.text(words, Vector2(r.end.x + 8, r.end.y - 40), "%s%s %%" % ["+" if slope > 0.05 else "", Ui.comma(slope)], 20, Ui.WHITE, Ui.sans_bold, HORIZONTAL_ALIGNMENT_RIGHT, 72)
	Ui.text(words, Vector2(r.end.x + 8, r.end.y - 16), "%s km" % Ui.comma(dist / 1000.0, 2), 15, Ui.MIST, Ui.sans, HORIZONTAL_ALIGNMENT_RIGHT, 72)
	var said := _saying()
	if said != "":
		Ui.text(words, Vector2(116, 151), said, 19, Ui.WHITE, Ui.serif_plain)
	if clock < 14.0:
		var hx := Ui.hint(words, Vector2(28, s.y - 250), "M", "Carte")
		hx = Ui.hint(words, Vector2(hx, s.y - 250), "C", "Caméra")
		Ui.hint(words, Vector2(hx, s.y - 250), "Échap", "Pause")


func _live() -> void:
	# The dial: three quarters of a turn from 0 to 150 % of FTP, the target as a notch.
	var o := _dial_at()
	var a0 := PI * 0.75
	var sweep := PI * 1.5
	var share := clampf(watts / (FTP * 1.5), 0.0, 1.0)
	var aim := clampf(target / (FTP * 1.5), 0.0, 1.0)
	live.draw_arc(o, DIAL, a0, a0 + sweep, 64, Color(Ui.WHITE, 0.16), 11.0, true)
	live.draw_arc(o, DIAL, a0 + sweep * (aim - 0.035), a0 + sweep * (aim + 0.035), 12, Color(Ui.WHITE, 0.42), 17.0, true)
	live.draw_arc(o, DIAL, a0, a0 + sweep * share, 64, _heat(watts / FTP), 11.0, true)
	var tip := o + Vector2.from_angle(a0 + sweep * share) * DIAL
	live.draw_circle(tip, 8.5, Ui.WHITE, true, -1, true)
	# The lane on the little map, and who is where on it.
	var m := _map_at()
	var k := 94.0 / 130.0
	var c := Course.at(dist)
	for way: Array in [[-1.0, Ui.SUN], [1.0, Ui.WHITE]]: # behind you, ahead of you
		var line := PackedVector2Array()
		for i in 46:
			var q := Course.at(dist + way[0] * i * 6.0)
			var p := Vector2(q.x - c.x, q.z - c.z) * k
			if p.length() > 88.0:
				break
			line.append(m + p)
		live.draw_polyline(line, Color(Ui.INK, 0.85), 8.0, true)
		live.draw_polyline(line, way[1], 4.5, true)
	for i in Places.ALL.size():
		var q := Places.spot(i)
		var p := Vector2(q.x - c.x, q.z - c.z) * k
		if p.length() < 84.0:
			Ui.stamp(live, m + p, 12, Places.ALL[i].stamp, Places.found.has(Places.ALL[i].stamp), Color(Places.ALL[i].tint))
	var h := Course.at(dist + gap)
	Ui.token(live, m + Vector2(h.x - c.x, h.z - c.z) * k, 11, Ui.her, Ui.SUN)
	Ui.token(live, m, 13, Ui.you, Ui.POPPY)
	Ui.text(live, m + Vector2(-20, -84), "N", 15, Ui.WHITE, Ui.serif, HORIZONTAL_ALIGNMENT_CENTER, 40, 6)
	var r := _hills()
	for who: Array in [[dist + gap, Ui.her, Ui.SUN], [dist, Ui.you, Ui.POPPY]]:
		var f: float = fposmod(who[0] / Course.length, 1.0) * 180.0
		var y := lerpf(profile[int(f)].y, profile[mini(int(f) + 1, 180)].y, f - int(f))
		Ui.token(live, Vector2(r.position.x + f / 180.0 * r.size.x, r.end.y - 30 - y * 40), 13, who[1], who[2])
	if _saying() != "":
		Ui.token(live, Vector2(62, 144), 33, Ui.her, Ui.SUN)


func _card() -> void:
	if place < 0 or card_t > 5.4:
		return
	var s := get_viewport_rect().size
	var p: Dictionary = Places.ALL[place]
	var a := smoothstep(0.15, 0.6, card_t) * clampf((5.2 - card_t) * 2.5, 0, 1)
	var w := Ui.width(p.name, 48, Ui.serif)
	var y := s.y * 0.235
	Ui.text(card, Vector2(s.x * 0.5 - w * 0.5 + 12, y + (62 if not card_new else 56)), p.name, 48, Color(Ui.WHITE, a), Ui.serif)
	if card_new:
		Ui.text(card, Vector2(s.x * 0.5 - w * 0.5 + 14, y + 82), "Nouveau tampon au carnet  %d/%d" % [Places.found.size(), Places.ALL.size()], 17, Color(Ui.SUN, a), Ui.sans_bold)
	# The stamp comes down on the page.
	var hit := clampf((card_t - 0.45) * 4.0, 0.0, 1.0)
	if hit > 0.0 and a > 0.3:
		var r := lerpf(82.0, 44.0, ease(hit, 0.3))
		Ui.stamp(card, Vector2(s.x * 0.5 - w * 0.5 - 50, y + 50), r, p.stamp, true, Color(p.tint))
