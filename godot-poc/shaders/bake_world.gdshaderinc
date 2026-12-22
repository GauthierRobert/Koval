// The whole world as a diorama: land grows around the game's real roads and places
// (data/world.json), each region lends its colours, its relief and its way of being farmed.
#include "bake_common.gdshaderinc"
uniform sampler2D nodes_tex : filter_nearest; // row 0: x km, y km, height m, region; row 1: colour
uniform sampler2D segs_tex : filter_nearest;  // ax, ay, bx, by, in km
uniform int node_count;
uniform int seg_count;
uniform sampler2D ways_tex : filter_nearest;  // the roads as they are ridden, same packing
uniform int way_count;
uniform sampler2D rivers_tex : filter_nearest; // two rows a piece: ends, then half width in km
uniform int river_count;
uniform vec4 cones[4]; // x km, y km, height, radius km (a negative height has a crater)
const float AMP[21] = float[21](0.4, 1.2, 4.5, 1.0, 13.0, 9.0, 3.5, 5.0, 12.0, 20.0, 8.0, 2.5, 2.0, 7.0, 4.0, 6.0, 14.0, 0.3, 0.0, 1.5, 1.2);
struct Land { float h; float road; float shore; int region; vec3 tint; float peak; float river; int other; float mine; };
vec2 to_km(vec2 uv) { vec2 u = (uv - 0.5) * 1200.0; return vec2(u.x / 8.6 + 30.0, 20.0 - u.y / 8.6); }
float seg(vec2 p, vec4 s) { vec2 a = p - s.xy; vec2 b = s.zw - s.xy; return length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-6), 0.0, 1.0)); }
Land survey(vec2 p) {
	Land o;
	vec2 q = p + (vec2(fbm(p / 5.0 + 60.0, 4096.0, 4), fbm(p / 5.0 + 140.0, 4096.0, 4)) - 0.5) * 5.0;
	float sw = 0.0; float z = 0.0; float amp = 0.0; float cw = 0.0; vec3 col = vec3(0.0); float near = 1e9; float near_ = 1e9;
	for (int i = 0; i < node_count; i++) {
		vec4 n = texelFetch(nodes_tex, ivec2(i, 0), 0);
		float d2 = dot(q - n.xy, q - n.xy);
		float w = 1.0 / ((d2 + 1.0) * (d2 + 1.0));
		sw += w; z += w * n.z; amp += w * AMP[int(n.w + 0.5)];
		near_ = min(near_, d2);
		float c = w * w * w;
		cw += c; col += c * texelFetch(nodes_tex, ivec2(i, 1), 0).rgb;
		if (d2 < near) { near = d2; o.region = int(n.w + 0.5); }
	}
	// The nearest other region, and how much of this place is still ours: near a border the two
	// reach into each other in tongues.
	float far = 1e9;
	o.other = o.region;
	for (int i = 0; i < node_count; i++) {
		vec4 n = texelFetch(nodes_tex, ivec2(i, 0), 0);
		if (int(n.w + 0.5) != o.region) {
			float d2 = dot(q - n.xy, q - n.xy);
			if (d2 < far) { far = d2; o.other = int(n.w + 0.5); }
		}
	}
	float lead = (sqrt(far) - sqrt(near)) / 6.0;
	float tongue = fbm(p / 1.5 + 410.0, 4096.0, 4) - 0.5;
	o.mine = smoothstep(0.05, 0.95, 0.5 + lead * 0.5 + tongue * 1.9 * smoothstep(1.0, 0.2, lead));
	z /= sw; amp /= sw; o.tint = col / cw;
	float road = 1e9; float coast = 1e9;
	for (int i = 0; i < seg_count; i++) {
		vec4 s = texelFetch(segs_tex, ivec2(i % 512, i / 512), 0);
		coast = min(coast, seg(q, s));
	}
	coast = min(coast, max(sqrt(near_) - 1.9, 0.0)); // broad lands, not ribbons
	for (int i = 0; i < way_count; i++) { road = min(road, seg(p, texelFetch(ways_tex, ivec2(i % 512, i / 512), 0))); }
	o.river = 1e9;
	for (int i = 0; i < river_count; i++) {
		ivec2 at = ivec2(i % 512, (i / 512) * 2);
		o.river = min(o.river, seg(p, texelFetch(rivers_tex, at, 0)) - texelFetch(rivers_tex, at + ivec2(0, 1), 0).x);
	}
	o.road = road;
	float reach = 1.5 + 2.2 * fbm(p / 3.4 + 20.0, 4096.0, 4);
	if (o.region == 19 || o.region == 20) { reach = 1.5 + 1.0 * fbm(p / 1.7, 4096.0, 3); }
	o.shore = (reach - coast); // km inland, negative at sea
	float r = 1.0 - abs(fbm(p / 4.2 + 300.0, 4096.0, 5) * 2.0 - 1.0);
	r = pow(clamp(r, 0.0, 1.0), 3.0);
	o.peak = r * amp * smoothstep(0.04, 0.8, min(road, o.river)) * smoothstep(0.0, 1.3, o.shore);
	float h = max(z, 0.0) * 0.0085 * smoothstep(0.0, 1.6, o.shore) + 0.5 + o.peak;
	if (o.region == 19 || o.region == 20) { h = z * 0.0085 * smoothstep(0.0, 0.35, o.shore) + o.peak; } // isles on high
	for (int i = 0; i < 4; i++) {
		float d = distance(p, cones[i].xy) / cones[i].w;
		float c = pow(max(1.0 - d, 0.0), 1.7) * abs(cones[i].z);
		if (cones[i].z < 0.0) { c = min(c, abs(cones[i].z) * 0.62 - max(0.13 - d, 0.0) * 40.0); }
		c *= smoothstep(-0.2, 0.6, o.shore + max(1.0 - d, 0.0) * 3.0) * smoothstep(0.05, 0.6, road);
		if (c > 0.3) { o.shore = max(o.shore, 1.0); o.peak = max(o.peak, c); }
		h = max(h, c + 0.4);
	}
	if (o.region == 20) { // craters
		vec2 g = p / 1.5; vec2 id = floor(g);
		for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
			vec2 c = id + vec2(float(x), float(y)); vec2 k = c + vec2(h21(c), h21(c + 5.0));
			float e = distance(g, k) / (0.22 + 0.4 * h21(c + 9.0));
			h += (smoothstep(0.55, 0.9, e) * smoothstep(1.3, 0.95, e) * 1.3 - smoothstep(0.85, 0.3, e) * 1.2) * smoothstep(0.08, 0.5, road);
		}
	}
	h = mix(0.0, max(h, 0.0), smoothstep(-0.02, 0.05, o.shore));
	float reef = (o.region == 18 ? o.mine : 0.0) + (o.other == 18 && o.region != 18 ? 1.0 - o.mine : 0.0);
	h *= smoothstep(0.55, 0.35, reef);
	if (reef > 0.55) { h = 0.0; } // the reef lies under clear water
	o.h = h;
	return o;
}
