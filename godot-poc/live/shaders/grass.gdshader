// Standing grass: a fixed set of tufts wrapped around the rider, each at its own place in the
// world, coloured by the ground it grows from. Blades differ in hue; some carry seed.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform vec2 centre;
uniform float span = 40.0;
uniform float inner = 0.0;
uniform float plant = 0.0; // 1: broad plants and flower heads instead of blades
varying vec3 col;
void vertex() {
	vec2 o = MODEL_MATRIX[3].xz;
	vec2 root = o + span * floor((centre - o) / span + 0.5);
	vec3 rel = VERTEX - MODEL_MATRIX[3].xyz;
	vec4 a = near_grid(root);
	vec4 b = road_grid(root);
	vec4 g = land(root, a, b);
	vec3 w = mixing(a.b, 0.5);
	vec4 t0 = trait(0, w);
	vec3 n = textureLod(noise_tex, root / 23.0, 0.0).rgb;
	float id = hash(floor(root * 8.0));
	vec2 e = abs(root - centre) / (span * 0.5);
	float d = distance(root, CAMERA_POSITION_WORLD.xz);
	float keep = (1.0 - smoothstep(0.74, 0.98, max(e.x, e.y))) * smoothstep(inner, inner * 1.35 + 0.01, d);
	keep *= smoothstep(2.7, 3.7, abs(a.g) + (n.r - 0.5) * 1.1) * (1.0 - step(0.02, b.g) * step(abs(a.g), 5.0));
	keep *= step(id, clamp(g.a * 1.5, 0.0, 1.0));
	float t = UV.y;
	float h = t0.x * (0.45 + 0.75 * g.a) * (0.55 + 0.9 * n.r) * mix(0.5, 1.0, smoothstep(3.0, 7.5, abs(a.g))) * keep;
	vec3 c;
	if (plant > 0.5) {
		// Plants: ferns and dock under the trees, flowers where the country has them, in drifts.
		float drift = textureLod(noise_tex, root / 31.0 + 0.7, 0.0).g;
		float flower = step(0.52, drift + (id - 0.5) * 0.35) * step(id, t0.z) * (1.0 - a.a);
		float fern = clamp(step(0.25, a.a) + step(0.78, fract(id * 7.3)) * 0.8, 0.0, 1.0);
		h *= mix(fern * 1.05, 1.25, flower);
		vec3 leaf = mix(g.rgb * 0.62, mix(hue(8, w), g.rgb, 0.4) * 1.05, t);
		vec3 petal = hue(13 + int(fract(drift * 3.0 + id * 0.6) * 2.99), w) * (0.85 + 0.3 * fract(id * 13.0));
		c = mix(leaf, mix(leaf, petal, COLOR.r), flower);
		if (flower < 0.5 && COLOR.r > 0.5) { h = 0.0; }
	} else {
		float straw = step(0.86, fract(id * 5.7));
		vec3 tip = g.rgb * mix(vec3(1.35, 1.28, 0.95), vec3(1.55, 1.40, 1.05), n.b) + vec3(0.012, 0.012, 0.0);
		tip = mix(tip, hue(2, w) * 1.12, straw * 0.55 + 0.25 * smoothstep(0.55, 0.8, n.g));
		c = mix(g.rgb * 0.46, tip, pow(t, 0.85));
		h *= 1.0 + 0.45 * straw;
	}
	float wind = gust(root, TIME);
	float sway = sin(TIME * 1.35 + root.x * 0.7 + root.y * 0.43 + id * 6.0) * 0.09 * gust_k;
	float bend = (sway + 0.07 + wind * 0.40) * t * t * h * 1.5;
	VERTEX = vec3(root.x, a.r, root.y) + rel * vec3(h * 1.5, h, h * 1.5);
	VERTEX.xz += vec2(0.92, -0.39) * bend;
	VERTEX.y -= bend * 0.35 * t;
	if (h < 0.03) { VERTEX = vec3(root.x, a.r - 2.0, root.y); }
	float sun = (1.0 - shaded(root)) * cloud_light(root, TIME);
	// Light comes through the blades when looking towards the sun.
	float through = pow(max(dot(normalize(VERTEX - CAMERA_POSITION_WORLD), SUN), 0.0), 3.0) * t * sun;
	vec3 o3 = lit(c, sun * mix(0.35, 1.0, t)) + c * sun_colour * vec3(0.9, 1.0, 0.35) * through * 0.9;
	o3 += c * wind * t * sun * 0.5;
	col = air(o3, VERTEX, CAMERA_POSITION_WORLD);
}
void fragment() { ALBEDO = film(col); }
