// Foliage: small clumps of leaves turned to the eye. Each clump has its own hue; the sun
// shines through those it stands behind; the heart of the tree stays deep and cool.
#include "country.gdshaderinc"
#include "edge.gdshaderinc"
uniform sampler2D leaf_tex : filter_linear_mipmap, repeat_disable; // 2 x 2: broad, needles, blossom, small
uniform float drop = 1.0; // 0: not on the ground (an island in the sky, the limbs of a giant)
varying vec3 dark;
varying vec3 light;
varying vec3 glow;
varying float base_k;
varying vec2 luv;
varying float grain; // how much leaf stands out from leaf: far off a crown is one mass
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float s = length(MODEL_MATRIX[1].xyz);
	if (drop > 0.5) { VERTEX.y += near_grid(root.xz).r - root.y; }
	vec3 n = normalize(NORMAL);
	float r = COLOR.r;
	float up = COLOR.g;
	float ang = (r - 0.5) * 2.4 + sin(TIME * 1.3 + VERTEX.x * 0.6 + r * 9.0) * 0.09 * gust_k;
	vec2 q = (UV - 0.5) * COLOR.b * 4.0 * s;
	q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang));
	float blow = gust(VERTEX.xz, TIME);
	VERTEX += vec3(0.92, 0.0, -0.39) * (blow * 0.30 + sin(TIME * 0.9 + root.x + up * 2.0) * 0.05 * gust_k) * up * s;
	VERTEX += INV_VIEW_MATRIX[0].xyz * q.x + INV_VIEW_MATRIX[1].xyz * q.y;
	int cell = int(COLOR.a * 4.0);
	luv = (UV + vec2(float(cell % 2), float(cell / 2))) * 0.5;
	vec3 tint = INSTANCE_CUSTOM.rgb;
	float pink = smoothstep(0.0, 0.10, tint.r - tint.g);
	// Hue wanders from clump to clump: a tree is never one green.
	float v = fract(r * 7.7);
	tint *= mix(mix(vec3(0.84, 0.96, 0.90), vec3(1.18, 1.05, 0.78), v), vec3(1.0), pink);
	vec3 eye = CAMERA_POSITION_WORLD;
	grain = mix(0.52, 0.16, smoothstep(8.0, 48.0, distance(root, eye)));
	float sun = cloud_light(root.xz, TIME) * mix(1.0 - 0.8 * shaded(root.xz), 1.0, up);
	glow = tint * sun_colour * vec3(1.15, 1.10, 0.35) * pow(max(dot(normalize(VERTEX - eye), SUN), 0.0), 2.5) * sun * mix(0.4, 1.0, up);
	base_k = (dot(n, SUN) * 0.60 + 0.30 * n.y + 0.08) * mix(0.70, 1.0, up) * mix(0.35, 1.0, sun);
	dark = lit(tint * mix(vec3(0.62, 0.80, 0.92), vec3(0.88, 0.78, 0.98), pink) * mix(0.40, 0.95, up), 0.0) * 1.05;
	light = lit(tint * mix(vec3(1.30, 1.20, 0.80), vec3(1.10, 1.04, 1.00), pink) * mix(0.85, 1.12, v), 1.0);
	dark = air(dark, VERTEX, eye);
	light = air(light, VERTEX, eye);
	glow *= exp(-distance(VERTEX, eye) * air_mix.x);
}
void fragment() {
	vec4 t = texture(leaf_tex, luv);
	CUT(edge(t.a, luv * vec2(textureSize(leaf_tex, 0))))
	float k = smoothstep(0.10, 0.34, base_k + (t.r - 0.5) * grain) * 0.62;
	k += 0.38 * smoothstep(0.42, 0.66, base_k + (t.r - 0.5) * grain * 1.1);
	ALBEDO = film(mix(dark, light, k) + glow * (0.25 + 0.75 * t.r));
}
