// What stands near the road, laid flat along the sun and seen from above: the shadow picture.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform sampler2D leaf_tex : filter_linear_mipmap;
uniform float leaf = 0.0;
varying vec2 luv;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	VERTEX.y += near_grid(root.xz).r - root.y;
	luv = vec2(-1.0);
	if (leaf > 0.5 && COLOR.a < 0.95) {
		vec2 q = (UV - 0.5) * COLOR.b * 4.0 * length(MODEL_MATRIX[1].xyz);
		vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), SUN));
		VERTEX += r * q.x + cross(SUN, r) * q.y;
		int cell = int(COLOR.a * 4.0);
		luv = (UV + vec2(float(cell % 2), float(cell / 2))) * 0.5;
	}
	vec3 p = VERTEX;
	for (int i = 0; i < 4; i++) { p -= SUN * (p.y - near_grid(p.xz).r) / SUN.y * 0.85; }
	VERTEX = vec3(p.x, 0.0, p.z);
}
void fragment() {
	if (luv.x >= 0.0 && texture(leaf_tex, luv).a < 0.40) { discard; }
	ALBEDO = vec3(1.0);
}
