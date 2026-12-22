// Flowers and lavender: small plants standing in the world, coloured per instance.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
varying vec3 col;
varying flat vec3 petal;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	petal = INSTANCE_CUSTOM.rgb;
	float t = UV.y;
	float gust = smoothstep(0.46, 0.68, textureLod(noise_tex, (root.xz + vec2(-TIME * 5.0, TIME * 2.2)) / 85.0, 1.0).r);
	VERTEX.xz += vec2(0.92, -0.39) * (sin(TIME * 1.4 + root.x * 0.8 + root.z) * 0.05 + gust * 0.16) * t * t;
	vec3 c = mix(vec3(0.06, 0.17, 0.05), petal, COLOR.r) * (0.8 + 0.35 * COLOR.g);
	float k = textureLod(shadow_tex, wuv(root.xz), 1.0).r * cloud_light(root.xz, TIME);
	col = air(lit(c, k * mix(0.7, 1.0, t)), VERTEX, CAMERA_POSITION_WORLD);
}
void fragment() { ALBEDO = to_screen(col); }
