// The boughs of a conifer: painted sprays that turn to the eye. Seen from the side a bough
// reaches out and hangs; towards you it falls like a fan. Layer over layer round a dark heart.
// COLOR: r tone, g height in the tree, b size / 4, a over 0.95 the heart.
#include "country.gdshaderinc"
#include "edge.gdshaderinc"
uniform sampler2D bough_tex : filter_linear_mipmap, repeat_disable;
varying vec3 dark;
varying vec3 light;
varying vec3 glow;
varying float base_k;
varying float heart;
varying vec2 luv;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float s = length(MODEL_MATRIX[1].xyz);
	VERTEX.y += near_grid(root.xz).r - root.y;
	float up = COLOR.g;
	float r = COLOR.r;
	vec3 n = normalize(NORMAL);
	vec3 eye = CAMERA_POSITION_WORLD;
	heart = step(0.95, COLOR.a);
	float v = fract(r * 7.7);
	float deep = 0.0;
	if (heart < 0.5) {
		float size = COLOR.b * 4.0 * s;
		vec3 right = INV_VIEW_MATRIX[0].xyz;
		vec2 out2 = normalize(n.xz + vec2(0.0001));
		vec2 to_eye = normalize(eye.xz - VERTEX.xz);
		float facing = dot(out2, to_eye);
		float across = dot(out2, normalize(right.xz + vec2(0.0001)));
		VERTEX.xz += out2 * size * (0.10 + 0.34 * max(facing, 0.0)); // those towards you stand out
		float blow = gust(VERTEX.xz, TIME);
		float roll = across * mix(1.02, 0.60, up) + (r - 0.5) * 0.30 + (sin(TIME * 1.1 + r * 20.0 + root.x) * 0.035 + blow * 0.10) * gust_k;
		vec2 q = vec2(UV.x - 0.5, 0.06 - UV.y) * size * vec2(1.06, 1.0);
		q = vec2(q.x * cos(roll) - q.y * sin(roll), q.x * sin(roll) + q.y * cos(roll));
		if (facing < -0.45) { q = vec2(0.0); } // behind the tree
		VERTEX += right * q.x + INV_VIEW_MATRIX[1].xyz * q.y;
		VERTEX += vec3(0.92, 0.0, -0.39) * blow * 0.35 * up * up * s;
		luv = vec2((UV.x + step(0.5, v)) * 0.5, UV.y);
		deep = 1.0 - smoothstep(-0.45, 0.25, facing);
	}
	float sun = cloud_light(root.xz, TIME) * (1.0 - 0.75 * shaded(root.xz) * (1.0 - up));
	vec3 tint = INSTANCE_CUSTOM.rgb * mix(vec3(0.86, 0.97, 0.98), vec3(1.14, 1.06, 0.84), v);
	base_k = (dot(n, SUN) * 0.62 + 0.24 * n.y + 0.10) * mix(0.35, 1.0, sun) - 0.20 * deep;
	dark = air(lit(tint * vec3(0.52, 0.72, 0.84) * mix(0.62, 1.0, up), 0.0), VERTEX, eye);
	light = air(lit(tint * vec3(1.06, 1.02, 0.66) * mix(0.90, 1.06, up), 1.0), VERTEX, eye);
	glow = tint * sun_colour * vec3(1.0, 1.0, 0.40) * pow(max(dot(normalize(VERTEX - eye), SUN), 0.0), 3.0) * sun * exp(-distance(VERTEX, eye) * air_mix.x);
}
void fragment() {
	if (heart > 0.5) {
		HEART
		ALBEDO = film(dark * 0.80);
	} else {
		vec4 c = texture(bough_tex, luv);
		CUT(edge(c.a, luv * vec2(textureSize(bough_tex, 0))))
		// Light gathers on the tips and on the bough's back; the root stays deep.
		float k = smoothstep(0.24, 0.50, base_k + (c.r - 0.48) * 0.85) * 0.66 + 0.34 * smoothstep(0.56, 0.80, base_k + (c.r - 0.48) * 0.85);
		ALBEDO = film(mix(dark * (0.62 + 0.72 * c.r), light, k) + glow * c.r * 0.6);
	}
}
