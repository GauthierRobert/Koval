// Foliage: brushed clumps of leaves turned to the eye, lit as the round mass they belong to.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform float cut = 0.42; // lower for trees drawn a few pixels tall (the world map)
uniform sampler2D leaf_tex : filter_linear_mipmap, repeat_disable;
varying vec3 dark;
varying vec3 light;
varying float base_k;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float s = length(MODEL_MATRIX[1].xyz);
	vec3 n = normalize(NORMAL);
	float size = COLOR.b * 4.0 * s;
	float ang = COLOR.r * 6.283 + sin(TIME * 1.1 + VERTEX.x * 0.5 + COLOR.r * 9.0) * 0.07;
	vec2 q = (UV - 0.5) * size;
	q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang));
	float gust = smoothstep(0.44, 0.7, textureLod(noise_tex, (VERTEX.xz + vec2(-TIME * 5.0, TIME * 2.2)) / 85.0, 1.0).r);
	VERTEX += vec3(0.92, 0.0, -0.39) * (gust * 0.16 + sin(TIME * 0.9 + root.x) * 0.03) * COLOR.g * s;
	VERTEX += INV_VIEW_MATRIX[0].xyz * q.x + INV_VIEW_MATRIX[1].xyz * q.y;
	vec3 tint = INSTANCE_CUSTOM.rgb;
	float up = COLOR.g;
	// Deep cool greens inside and below, warm yellow-green where the sun lands.
	// Blossom keeps its pink in the shade, lilac below.
	float pink = smoothstep(0.0, 0.12, tint.r - tint.g);
	vec3 in_shade = mix(vec3(0.30, 0.50, 0.62), vec3(0.60, 0.50, 0.74), pink) * mix(0.66, 1.08, up);
	dark = air(tint * in_shade, VERTEX, CAMERA_POSITION_WORLD);
	light = air(tint * mix(vec3(1.50, 1.38, 0.80), vec3(1.16, 1.10, 1.06), pink), VERTEX, CAMERA_POSITION_WORLD);
	base_k = (dot(n, SUN) * 0.58 + 0.34 * n.y + 0.08) * mix(0.72, 1.0, up) * mix(0.45, 1.0, cloud_light(root.xz, TIME));
}
void fragment() {
	vec4 t = texture(leaf_tex, UV);
	if (t.a < cut) { discard; }
	float k = smoothstep(0.16, 0.36, base_k + (t.r - 0.5) * 0.42);
	k += 0.35 * smoothstep(0.5, 0.72, base_k + (t.r - 0.5) * 0.5);
	ALBEDO = to_screen(mix(dark, light, k * 0.8));
}
