class_name Country
## The 21 regions of the game as living land: colours, what grows, how the ground rises.
## Colours are written as painters name them (sRGB): few, muted, told apart by warmth.

# col: grass low, grass high, dry, soil, rock, top (snow or bare crest), road, road worn,
#      leaf, leaf 2, water deep, water shallow, haze, bloom, bloom 2, bloom 3
# grass: height m, density, blooms, share of crops
# land: rolling m, mountains m, ridged 0..1, snow cover 0..1
# kind: sand, lava, road surface (0 tarmac, 1 earth, 2 snow, 3 slabs), sky (0 air, 1 space, 2 sea)
# wood: density, then [species, weight] (see Flora)
const ALL := {
	"polder": {"col": ["4a6638", "8b9a55", "b3a868", "66563f", "8a877c", "8a877c", "8f8a80", "a59f92", "64803f", "8b9b50", "2f4f52", "6f8f82", "b9ccd0", "cf5a42", "e2bd52", "dfa3b4"], "grass": [0.55, 1.0, 0.8, 0.8], "land": [0.6, 0.0, 0.0, 0.0], "kind": [0, 0, 0, 0], "wood": [0.10, ["poplar", 3], ["willow", 3], ["oak", 2]]},
	"flanders": {"col": ["48663a", "8a9a50", "b7a562", "6e5a42", "8b867a", "8b867a", "8d877c", "a39b8c", "5f7d3d", "8a994c", "2f4d50", "6c8a7c", "bccbcb", "cc5a44", "efe7d2", "5e78b0"], "grass": [0.60, 1.0, 0.7, 0.8], "land": [9.0, 26.0, 0.0, 0.0], "kind": [0, 0, 0, 0], "wood": [0.22, ["oak", 4], ["poplar", 2], ["beech", 2]]},
	"ardennes": {"col": ["33502e", "6b8543", "8f8a4e", "4c3d2c", "74746c", "7c7b72", "85807a", "9b958a", "47693a", "708a42", "243f3e", "56766a", "a9bdbb", "e9e2cf", "7a6cae", "d9b44e"], "grass": [0.65, 1.0, 0.5, 0.0], "land": [15.0, 150.0, 0.1, 0.0], "kind": [0, 0, 0, 0], "wood": [0.80, ["beech", 4], ["oak", 3], ["spruce", 4], ["birch", 1]]},
	"nord": {"col": ["5b6639", "9b9753", "bda566", "76593f", "87807a", "87807a", "8a837a", "9f978a", "6d7d3f", "93984c", "35494a", "73867a", "c3cbc6", "c8553f", "e8dfc8", "8c9a4a"], "grass": [0.55, 1.0, 0.5, 0.9], "land": [3.5, 14.0, 0.0, 0.0], "kind": [0, 0, 0, 0], "wood": [0.10, ["poplar", 3], ["oak", 2]]},
	"fjord": {"col": ["38563c", "768c52", "93905a", "4b4336", "74787a", "e2e9ed", "82807d", "98948c", "436a48", "7d9450", "163b4a", "3f7a80", "a4bfcb", "efe9da", "b07fb0", "e0bd55"], "grass": [0.55, 1.0, 0.6, 0.0], "land": [15.0, 620.0, 0.9, 0.35], "kind": [0, 0, 0, 0], "wood": [0.50, ["spruce", 4], ["birch", 3]]},
	"highlands": {"col": ["4a5534", "858449", "a1875a", "4d3e30", "716f6b", "8a8985", "827f7c", "98938b", "54693c", "808248", "20343c", "4c6a6c", "aebcc2", "87608f", "a77ba8", "d8c98a"], "grass": [0.60, 1.0, 1.0, 0.0], "land": [19.0, 420.0, 0.6, 0.05], "kind": [0, 0, 0, 0], "wood": [0.14, ["pine", 4], ["birch", 2]]},
	"toscana": {"col": ["64693a", "9f9854", "c9b06a", "98744c", "a39882", "a39882", "a49682", "b9ab94", "5f6f3a", "8f8f4c", "35564f", "7c9484", "d2cdb6", "cf5a3f", "e6c152", "f0e6cf"], "grass": [0.60, 1.0, 0.9, 0.6], "land": [16.0, 130.0, 0.0, 0.0], "kind": [0, 0, 1, 0], "wood": [0.20, ["cypress", 4], ["olive", 4], ["oak", 2]]},
	"riviera": {"col": ["586a3e", "929356", "bfab72", "9a7d58", "b5a98f", "c0b59c", "9b948a", "b3aa9b", "567243", "86924c", "0f4a66", "3f94a0", "bcd2d6", "d05f8a", "e2b84e", "efe6d4"], "grass": [0.45, 0.9, 0.9, 0.1], "land": [13.0, 230.0, 0.3, 0.0], "kind": [0, 0, 0, 0], "wood": [0.34, ["umbrella", 4], ["olive", 3], ["cypress", 2], ["palm", 1]]},
	"lario": {"col": ["3b5a36", "778b4c", "9a9356", "54463a", "82837e", "d5dce0", "8a867f", "a09a90", "46683a", "7b8f48", "133f50", "3b7f84", "aac3ca", "efe6d8", "a072b0", "dcae4c"], "grass": [0.55, 1.0, 0.7, 0.0], "land": [15.0, 560.0, 0.7, 0.12], "kind": [0, 0, 0, 0], "wood": [0.55, ["beech", 4], ["cypress", 2], ["spruce", 2], ["oak", 2]]},
	"alpine": {"col": ["3b633a", "829850", "a39c58", "5a4c3c", "83858a", "eef3f7", "86837f", "9d998f", "35583e", "5f7d45", "1f5560", "5aa0a0", "a9c3d4", "f0eadb", "5f78c0", "e2bf50"], "grass": [0.45, 1.0, 1.0, 0.0], "land": [17.0, 880.0, 1.0, 0.45], "kind": [0, 0, 0, 0], "wood": [0.46, ["spruce", 6], ["larch", 2]]},
	"mesa": {"col": ["7d6440", "ad8653", "c39a63", "a9653f", "b0603c", "c67a4e", "94806e", "ab9580", "6b7444", "8c8a52", "4a5f58", "8a9a84", "d8c3a4", "d98a3e", "c8543a", "e0c070"], "grass": [0.40, 0.35, 0.3, 0.0], "land": [8.0, 240.0, 0.0, 0.0], "kind": [0.35, 0, 0, 0], "wood": [0.05, ["bush", 4], ["cactus", 3]]},
	"dunes": {"col": ["c09a60", "dcbb80", "e4c68c", "b98f58", "b28f62", "e6ca92", "a8977c", "c2ad8a", "6f8245", "9a9a52", "2f6a62", "76a890", "e6d6b4", "d9a050", "e6d2a0", "c87850"], "grass": [0.45, 0.05, 0.1, 0.0], "land": [13.0, 62.0, 0.0, 0.0], "kind": [1, 0, 1, 0], "wood": [0.02, ["palm", 4], ["bush", 2]]},
	"savanna": {"col": ["857a3e", "b79d54", "cfb36a", "93683f", "94755a", "a98a68", "96745a", "b38d68", "66743c", "8d8c46", "4d5f4c", "8a937a", "d9c9a2", "d6a048", "c96a3c", "efe0b8"], "grass": [0.95, 1.0, 0.4, 0.0], "land": [5.0, 110.0, 0.2, 0.0], "kind": [0, 0, 1, 0], "wood": [0.09, ["acacia", 6], ["bush", 3]]},
	"sakura": {"col": ["3f623a", "7e984e", "a09a58", "56463a", "7c7e7a", "e6ebee", "858079", "9c968c", "d9a0b0", "efc8cf", "244a4c", "5a8a84", "bccad0", "efc0cb", "f3e6e0", "a883c0"], "grass": [0.55, 1.0, 0.8, 0.1], "land": [12.0, 380.0, 0.6, 0.25], "kind": [0, 0, 0, 0], "wood": [0.42, ["cherry", 6], ["maple", 2], ["spruce", 3], ["bamboo", 2]]},
	"jungle": {"col": ["284a2c", "557f39", "7c8443", "44352a", "5f665a", "5f665a", "6f5d4a", "86725a", "33602f", "628c38", "1f3f34", "4f7a5c", "9fbfae", "d9503c", "e6a93e", "b05fa0"], "grass": [0.90, 1.0, 0.6, 0.0], "land": [10.0, 170.0, 0.2, 0.0], "kind": [0, 0, 1, 0], "wood": [1.00, ["kapok", 4], ["beech", 3], ["palm", 3], ["banana", 3]]},
	"volcano": {"col": ["332f2c", "554a43", "6d5a4b", "3b3431", "443d3a", "5a504b", "57504d", "6c635d", "4f5236", "6f6a40", "5a1c10", "e8652a", "b7a59a", "e07a3a", "d8a24a", "9a5a4a"], "grass": [0.35, 0.16, 0.2, 0.0], "land": [13.0, 480.0, 0.5, 0.0], "kind": [0, 1, 1, 0], "wood": [0.06, ["charred", 5], ["bush", 1]]},
	"glacier": {"col": ["aebfcb", "dfe8ee", "d2dde4", "8f9aa2", "7f8a94", "f3f7fa", "bccad4", "d6e0e7", "4a6a5e", "6a8674", "1d5a74", "6fb8c8", "bcd3e2", "e8eef2", "c4d6e4", "ffffff"], "grass": [0.25, 0.03, 0.0, 0.0], "land": [15.0, 820.0, 1.0, 1.0], "kind": [0, 0, 2, 0], "wood": [0.05, ["spruce", 4]]},
	"icefield": {"col": ["b6c6d0", "e3ebf0", "d6e0e7", "93a0a8", "8c98a2", "f4f8fa", "c2cfd8", "dae4ea", "4a6a5e", "6a8674", "1a4f68", "6ab4c6", "c4d8e4", "e8eef2", "c4d6e4", "ffffff"], "grass": [0.20, 0.0, 0.0, 0.0], "land": [2.6, 45.0, 0.6, 1.0], "kind": [0, 0, 2, 0], "wood": [0.0, ["spruce", 1]]},
	"reef": {"col": ["4f7f78", "94b495", "c2bd90", "a59a72", "5f7f80", "8fb0a0", "b8b088", "cfc69c", "4f8a5c", "8aa850", "0f4a5c", "3f98a0", "3f8f9c", "e07a68", "d99ac0", "f0c060"], "grass": [0.85, 0.7, 1.0, 0.0], "land": [9.0, 90.0, 0.2, 0.0], "kind": [0.6, 0, 1, 2], "wood": [0.22, ["kelp", 5], ["coral", 4]]},
	"clouds": {"col": ["b9b7cc", "ece4ea", "f1e2cf", "cfc4cc", "c9c3d0", "fbf6f4", "d9c49a", "ead9b4", "a9b98a", "e6c0cc", "86a8d0", "c8dcec", "dfe6f2", "f0c0cc", "f4dc9c", "c8b0e0"], "grass": [0.35, 0.55, 0.9, 0.0], "land": [12.0, 130.0, 0.1, 0.0], "kind": [0, 0, 1, 0], "wood": [0.14, ["cherry", 2], ["birch", 2]]},
	"moon": {"col": ["6f6f74", "a09fa1", "b4b2b0", "7f7e80", "87868a", "c4c3c4", "8b8a8c", "a5a4a4", "6f6f74", "a09fa1", "505058", "8a8a90", "2a2c38", "c4c3c4", "a09fa1", "ffffff"], "grass": [0.1, 0.0, 0.0, 0.0], "land": [7.0, 150.0, 0.4, 0.0], "kind": [1, 0, 3, 1], "wood": [0.0, ["rock", 1]]},
}

static var made := {}


## A region's numbers ready for the shaders: linear colours and its parameters.
static func of(id: String) -> Dictionary:
	if not made.has(id):
		var c: Dictionary = ALL.get(id, ALL["toscana"])
		var pal := PackedVector3Array()
		for hex: String in c.col:
			var k := Color(hex).srgb_to_linear()
			pal.append(Vector3(k.r, k.g, k.b))
		var g: Array = c.grass
		var k: Array = c.kind
		made[id] = {"id": id, "pal": pal, "grass": Vector4(g[0], g[1], g[2], g[3]), "kind": Vector4(k[0], k[1], k[2], k[3]),
			"roll": float(c.land[0]), "mount": float(c.land[1]), "ridged": float(c.land[2]), "snow": float(c.land[3]), "wood": float(c.wood[0]), "species": c.wood.slice(1)}
	return made[id]
