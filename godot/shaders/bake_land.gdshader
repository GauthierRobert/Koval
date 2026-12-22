// The land seen from above, painted: meadows in drifts of green and gold, field parcels, the
// woods' floor, shores. a = how high the grass stands.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
uniform sampler2D grid_tex : filter_linear, repeat_disable; // height, distance, share, wood
uniform sampler2D zone_tex : filter_linear, repeat_disable; // wheat, lavender, village, wood
// Two crops or two soils do not cross-fade: they reach into each other in tongues and tufts.
float reach(float w, float broad, float fine) { return smoothstep(0.20, 0.80, w + ((broad - 0.5) * 1.1 + (fine - 0.5) * 0.9) * smoothstep(0.0, 0.25, w) * smoothstep(1.0, 0.75, w)); }
void fragment() {
	vec2 uv = (origin + FRAGCOORD.xy) / full;
	vec2 p = (uv - 0.5) * 1200.0;
	vec4 g = textureLod(grid_tex, uv, 0.0);
	float s = textureLod(grid_tex, (floor(uv * 1024.0) + 0.5) / 1024.0, 0.0).b;
	float d = abs(g.g);
	float n1 = fbm(p / 70.0 + 50.0, 4096.0, 4);
	float n2 = fbm(p / 14.0 + 20.0, 4096.0, 4);
	float n3 = fbm(vec2(p.x + p.y, (p.y - p.x) * 3.0) / 9.0 + 200.0, 4096.0, 3);
	// Few greens, muted, told apart by warmth: blue-green hollows, sap, straw on the rises.
	vec3 c = mix(vec3(0.20, 0.42, 0.24), vec3(0.42, 0.58, 0.25), smoothstep(0.34, 0.60, n1));
	c = mix(c, vec3(0.60, 0.66, 0.31), smoothstep(0.52, 0.72, n1 * 0.6 + n2 * 0.4));
	c = mix(c, c * vec3(0.78, 0.92, 0.92), smoothstep(0.52, 0.62, n3));
	float a = 0.62 + 0.38 * smoothstep(0.35, 0.65, n2);
	// Wheat and lavender run into the meadow and into each other.
	vec4 zone = textureLod(zone_tex, uv, 0.0);
	float n4 = fbm(p / 3.2 + 90.0, 4096.0, 3);
	float verge = smoothstep(4.0, 5.5, d + (n2 - 0.5) * 2.0);
	float wheat = reach(zone.r, n2, n4) * verge;
	vec3 gold = mix(vec3(0.80, 0.62, 0.27), vec3(0.91, 0.76, 0.40), n2);
	gold = mix(gold, vec3(0.70, 0.68, 0.34), smoothstep(0.54, 0.70, n1) * 0.7); // still green in places
	c = mix(c, gold, wheat); a = mix(a, 1.0, wheat);
	float lavender = reach(zone.g, n2, n4) * verge;
	float row = smoothstep(0.25, 0.7, abs(fract(d / 2.2) - 0.5) * 2.0);
	vec3 lav = mix(vec3(0.56, 0.45, 0.76), vec3(0.50, 0.48, 0.55), row * smoothstep(60.0, 20.0, d));
	c = mix(c, lav, lavender); a = mix(a, 0.18, lavender);
	// The village: grass kept short, yards trodden bare between the houses.
	c = mix(c, vec3(0.66, 0.57, 0.41), reach(zone.b * 1.1, n2, n4) * 0.75 * smoothstep(0.38, 0.55, n2) * smoothstep(34.0, 18.0, d));
	a *= mix(1.0, 0.30, smoothstep(0.15, 0.75, zone.b));
	// Poppies, seen from afar.
	float ps = s > 0.5 ? s - 1.0 : s;
	ps += (n1 - 0.5) * 0.03;
	float poppies = smoothstep(-0.030, 0.012, ps) * smoothstep(0.150, 0.095, ps);
	c = mix(c, vec3(0.80, 0.36, 0.25), smoothstep(0.56, 0.70, vn(p / 1.1, 4096.0)) * smoothstep(0.42, 0.56, n1) * smoothstep(46.0, 30.0, d) * 0.42 * poppies);
	// Under the trees: moss, fallen leaves, little grass.
	vec3 floor_ = mix(vec3(0.16, 0.30, 0.17), vec3(0.34, 0.40, 0.19), smoothstep(0.42, 0.62, n2));
	float shade = reach(g.a, n2, n4) * 0.6 + g.a * 0.4;
	c = mix(c, floor_, shade * 0.9);
	a *= mix(1.0, 0.42, shade);
	// Shores: damp sand, then the lake's bed.
	float sh = g.r + (n2 - 0.5) * 0.9;
	c = mix(vec3(0.76, 0.68, 0.49), c, smoothstep(2.35, 3.1, sh));
	a *= smoothstep(2.4, 3.2, sh);
	c = mix(vec3(0.30, 0.46, 0.38), c, smoothstep(1.0, 2.2, g.r));
	// Verges, worn and dry where the grass meets the lane.
	c = mix(c, mix(vec3(0.55, 0.56, 0.32), c, 0.45), smoothstep(4.2, 1.8, d));
	COLOR = vec4(c, clamp(a, 0.004, 1.0));
}
