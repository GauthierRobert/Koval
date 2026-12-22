// The land seen from above, painted: meadows in drifts of green and gold, field parcels, the
// woods' floor, shores. a = how high the grass stands.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
uniform sampler2D grid_tex : filter_linear, repeat_disable; // height, distance, share, wood
bool part(float s, float a, float b) { return s >= a && s <= b; }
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
	// Wheat and lavender on either side of their stretches, mown strips between the parcels.
	float field = smoothstep(4.0, 5.5, d + (n2 - 0.5) * 2.0) * smoothstep(84.0, 76.0, d + (n1 - 0.5) * 30.0);
	float parcel = floor((s * 3000.0) / 62.0);
	float gap = smoothstep(0.0, 0.03, abs(fract((s * 3000.0) / 62.0) - 0.5) * 2.0 * -1.0 + 0.97);
	field *= gap;
	if (part(s, 0.615, 0.80)) {
		vec3 wheat = mix(vec3(0.80, 0.62, 0.27), vec3(0.91, 0.76, 0.40), n2);
		if (mod(parcel, 3.0) > 1.5 && g.g > 0.0) { wheat = mix(vec3(0.47, 0.60, 0.27), vec3(0.62, 0.68, 0.33), n2); }
		c = mix(c, wheat, field); a = mix(a, 1.0, field);
	}
	if (part(s, 0.815, 0.985)) {
		float row = smoothstep(0.25, 0.7, abs(fract(d / 2.2) - 0.5) * 2.0);
		vec3 lav = mix(vec3(0.56, 0.45, 0.76), vec3(0.50, 0.48, 0.55), row * smoothstep(60.0, 20.0, d));
		c = mix(c, lav, field); a = mix(a, 0.18, field);
	}
	if (part(s, 0.232, 0.318)) { // village: short grass, trodden yards
		float yard = smoothstep(26.0, 14.0, d + (n2 - 0.5) * 16.0);
		c = mix(c, vec3(0.66, 0.57, 0.41), yard * 0.75 * smoothstep(0.38, 0.55, n2));
		a *= mix(1.0, 0.30, smoothstep(40.0, 24.0, d));
	}
	if (part(s, 0.0, 0.13)) { c = mix(c, vec3(0.80, 0.36, 0.25), smoothstep(0.56, 0.70, vn(p / 1.1, 4096.0)) * smoothstep(0.42, 0.56, n1) * smoothstep(46.0, 30.0, d) * 0.42); }
	// Under the trees: moss, fallen leaves, little grass.
	vec3 floor_ = mix(vec3(0.16, 0.30, 0.17), vec3(0.34, 0.40, 0.19), smoothstep(0.42, 0.62, n2));
	c = mix(c, floor_, g.a * 0.9);
	a *= mix(1.0, 0.42, g.a);
	// Shores: damp sand, then the lake's bed.
	float sh = g.r + (n2 - 0.5) * 0.9;
	c = mix(vec3(0.76, 0.68, 0.49), c, smoothstep(2.35, 3.1, sh));
	a *= smoothstep(2.4, 3.2, sh);
	c = mix(vec3(0.30, 0.46, 0.38), c, smoothstep(1.0, 2.2, g.r));
	// Verges, worn and dry where the grass meets the lane.
	c = mix(c, mix(vec3(0.55, 0.56, 0.32), c, 0.45), smoothstep(4.2, 1.8, d));
	COLOR = vec4(c, clamp(a, 0.004, 1.0));
}
