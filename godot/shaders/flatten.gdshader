// Bake only: scenery laid flat along the sun, seen from above, gives the land's shadows.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
uniform sampler2D leaf_tex : filter_linear_mipmap;
uniform sampler2D height_tex : filter_linear, repeat_disable;
uniform float leaf = 0.0;
uniform float cut = 0.4;
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774);
void vertex() {
	if (leaf > 0.5) {
		vec2 q = (UV - 0.5) * COLOR.b * 4.0 * length(MODEL_MATRIX[1].xyz);
		vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), SUN));
		VERTEX += r * q.x + cross(SUN, r) * q.y;
	}
	// Down the ray to the land, in a few steps.
	vec3 p = VERTEX;
	for (int i = 0; i < 6; i++) {
		p -= SUN * (p.y - textureLod(height_tex, p.xz / 1200.0 + 0.5, 0.0).r) / SUN.y * 0.8;
	}
	VERTEX = vec3(p.x, 0.0, p.z);
}
void fragment() {
	if (leaf > 0.5 && texture(leaf_tex, UV).a < cut) { discard; }
	ALBEDO = vec3(0.0);
}
