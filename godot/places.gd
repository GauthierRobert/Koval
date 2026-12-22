class_name Places
## The valley's eight places, and the notebook of stamps of those already ridden through.

const ALL := [
	{"name": "Pré aux Coquelicots", "at": 0.06, "stamp": "poppy", "tint": "6fa35a", "text": "On part toujours d'ici. Mamie dit que les fleurs mettent les jambes en route."},
	{"name": "Allée des Cerisiers", "at": 0.18, "stamp": "blossom", "tint": "e08fa6", "text": "Une semaine par an, on roule sous les pétales. Cette semaine-ci."},
	{"name": "Bourg-sur-Lac", "at": 0.275, "stamp": "church", "tint": "5b8fb0", "text": "Une église, quarante maisons, une boulangerie. Attention aux pavés."},
	{"name": "Ponton du Lac", "at": 0.40, "stamp": "boat", "tint": "2f86a6", "text": "Trois îles dérivent au-dessus de l'eau. Personne ne sait depuis quand."},
	{"name": "Bois aux Jacinthes", "at": 0.54, "stamp": "bell", "tint": "6a78c8", "text": "Il y fait frais, même en août. Parlez bas, les arbres écoutent."},
	{"name": "Moulins du Plateau", "at": 0.70, "stamp": "mill", "tint": "d99a3d", "text": "Une épingle, puis une autre. Mamie les compte à voix haute, et triche."},
	{"name": "Le Grand Arbre", "at": 0.795, "stamp": "tree", "tint": "5d8a4a", "text": "Une cabane dans la fourche, plus vieille que le village."},
	{"name": "Champs de Lavande", "at": 0.90, "stamp": "lavender", "tint": "8b6cc4", "text": "Dernière descente avant la boucle. On la sent avant de la voir."},
]
const FILE := "user://carnet.cfg"

static var found := {}
static var keep := true


static func read() -> void:
	var c := ConfigFile.new()
	if c.load(FILE) == OK:
		for p: Dictionary in ALL:
			if c.get_value("tampons", p.stamp, false):
				found[p.stamp] = true


## Marks a place as found; true the first time.
static func find(i: int) -> bool:
	var s: String = ALL[i].stamp
	if found.has(s):
		return false
	found[s] = true
	if keep:
		var c := ConfigFile.new()
		for k: String in found:
			c.set_value("tampons", k, true)
		c.save(FILE)
	return true


## The place at this share of the lap, or -1 between two.
static func here(s: float) -> int:
	for i in ALL.size():
		if absf(s - ALL[i].at) < 0.030:
			return i
	return -1


## The next place ahead and the metres to it.
static func next(s: float) -> Array:
	var best := 0
	var far := 2.0
	for i in ALL.size():
		var d := fposmod(ALL[i].at - s, 1.0)
		if d < far and d > 0.004:
			far = d
			best = i
	return [best, far * Course.length]


static func spot(i: int) -> Vector3:
	var p := Course.at(ALL[i].at * Course.length, 24.0 if i == 3 else 0.0)
	if i == 5:
		p = Vector3(-22, 0, -324)
	elif i == 6:
		p = Vector3(Course.GREAT_TREE.x, 0, Course.GREAT_TREE.y)
	p.y = maxf(Course.height(p.x, p.z), Course.WATER) + (30.0 if i == 6 else 8.0)
	return p
