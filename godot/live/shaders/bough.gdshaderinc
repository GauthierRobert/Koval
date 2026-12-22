// The boughs of a conifer: painted sprays that hang in layers around a dark heart.
// COLOR: r tone, g share of the bough's length, b 0 the heart, else which of the two sprays.
#include "country.gdshaderinc"
#include "edge.gdshaderinc"
uniform sampler2D bough_tex : filter_linear_mipmap_anisotropic, repeat_disable;
varying vec3 dark;
varying vec3 light;
varying vec3 glow;
varying float base_k;
varying float heart;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float s = length(MODEL_MATRIX[1].xyz);
	float ground = near_grid(root.xz).r;
	VERTEX.y += ground - root.y;
	float t = COLOR.g;
	float up = clamp((VERTEX.y - ground) / (17.0 * s), 0.0, 1.0);
	float blow = gust(VERTEX.xz, TIME);
	VERTEX += vec3(0.92, 0.0, -0.39) * blow * (0.30 * up * up + 0.12 * t * t) * s;
	VERTEX.y += sin(TIME * 1.1 + COLOR.r * 20.0 + root.x) * 0.05 * t * t * s * gust_k;
	heart = step(COLOR.b, 0.25);
	vec3 n = normalize(NORMAL);
	vec3 eye = CAMERA_POSITION_WORLD;
	vec3 look = normalize(VERTEX - eye);
	float sun = cloud_light(root.xz, TIME) * (1.0 - 0.75 * shaded(root.xz) * (1.0 - up));
	float v = fract(COLOR.r * 7.7);
	vec3 tint = INSTANCE_CUSTOM.rgb * mix(vec3(0.88, 0.97, 0.95), vec3(1.12, 1.04, 0.86), v);
	// Deep by the trunk and low in the tree, clear at the tips.
	float open = mix(0.34, 1.0, smoothstep(0.05, 0.85, t)) * mix(0.78, 1.05, up);
	base_k = (dot(n, SUN) * 0.72 + 0.22 * n.y + 0.06) * mix(0.35, 1.0, sun) * mix(0.60, 1.0, t);
	dark = air(lit(tint * vec3(0.62, 0.78, 0.92) * open, 0.0) * 1.05, VERTEX, eye);
	light = air(lit(tint * vec3(1.32, 1.24, 0.86) * mix(open, 1.0, 0.4), 1.0), VERTEX, eye);
	glow = tint * sun_colour * vec3(1.0, 1.0, 0.40) * pow(max(dot(look, SUN), 0.0), 3.0) * sun * t * exp(-distance(VERTEX, eye) * air_mix.x);
}
void fragment() {
	if (heart > 0.5) {
		HEART
		ALBEDO = film(dark * 0.80);
	} else {
		vec4 c = texture(bough_tex, UV);
		CUT(edge(c.a, UV * vec2(textureSize(bough_tex, 0))))
		float k = smoothstep(0.08, 0.60, base_k + (c.r - 0.45) * 0.62);
		ALBEDO = film(mix(dark * (0.72 + 0.50 * c.r), light * (0.80 + 0.34 * c.r), k) + glow * c.r * 0.7);
	}
}
