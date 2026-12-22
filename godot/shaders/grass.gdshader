// The meadow: a fixed set of tufts that wraps around the camera. Each tuft stands at a place
// fixed in the world; one that leaves the square behind comes back in front, at zero height.
// Nothing is computed on the CPU, so a frame costs the same all along the ride.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform vec2 centre;
uniform float span = 40.0;
uniform float inner = 0.0; // no tufts nearer than this (the dense field covers it)
uniform float tall = 0.5;
varying vec3 col;
void vertex() {
	vec2 o = MODEL_MATRIX[3].xz;
	vec2 root = o + span * floor((centre - o) / span + 0.5);
	vec3 rel = VERTEX - MODEL_MATRIX[3].xyz;
	vec2 uv = wuv(root);
	vec2 hd = textureLod(height_tex, uv, 0.0).rg;
	vec4 land = textureLod(land_tex, uv, 0.0);
	land.rgb = from_picture(land.rgb);
	vec4 n = textureLod(noise_tex, root / 23.0, 0.0);
	vec2 e = abs(root - centre) / (span * 0.5);
	float d = distance(root, CAMERA_POSITION_WORLD.xz);
	float keep = (1.0 - smoothstep(0.78, 0.98, max(e.x, e.y))) * smoothstep(inner, inner * 1.3 + 0.01, d);
	keep *= smoothstep(1.75, 2.9, abs(hd.g) + (n.r - 0.5) * 1.2) * smoothstep(0.08, 0.25, land.a);
	float h = tall * land.a * (0.55 + 0.9 * n.r) * keep * mix(0.55, 1.0, smoothstep(2.0, 5.0, abs(hd.g)));
	float t = UV.y;
	// Wind: a slow sway of its own, and gusts that run over the field as a lighter wave.
	float gust = textureLod(noise_tex, (root + vec2(-TIME * 5.0, TIME * 2.2)) / 85.0, 1.0).r;
	gust = smoothstep(0.46, 0.68, gust);
	float sway = sin(TIME * 1.25 + root.x * 0.6 + root.y * 0.37 + n.b * 5.0) * 0.10;
	float bend = (sway + 0.10 + gust * 0.42) * t * t * h * 1.5;
	VERTEX = vec3(root.x, hd.r, root.y) + rel * vec3(h * 1.6, h, h * 1.6);
	VERTEX.xz += vec2(0.92, -0.39) * bend;
	VERTEX.y -= bend * 0.35 * t;
	if (h < 0.02) { VERTEX = vec3(root.x, hd.r - 1.0, root.y); }
	vec3 base = land.rgb;
	vec3 tip = base * vec3(1.60, 1.46, 1.02) + vec3(0.02, 0.025, 0.0);
	vec3 c = mix(base * 0.58, tip, t * (0.72 + 0.5 * n.b));
	c += vec3(0.09, 0.10, 0.03) * gust * t;
	float k = textureLod(shadow_tex, uv, 1.0).r * cloud_light(root, TIME);
	col = air(lit(c, k * mix(0.62, 1.0, t)), VERTEX, CAMERA_POSITION_WORLD);
}
void fragment() { ALBEDO = to_screen(col); }
