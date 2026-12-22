// A fine warm-dark line around the riders: the mesh again, swollen, its back faces only.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_front;
#include "space.gdshaderinc"
void vertex() {
	if (COLOR.a < 0.5) {
		float f = 1.0 - COLOR.a * 2.0;
		VERTEX += vec3(0.6, 0.5, 0.6) * sin(TIME * 7.0 + f * 5.0) * f * 0.09;
	}
	// Cloth and small features (COLOR.a under 0.9) are drawn without a line.
	VERTEX += normalize(NORMAL) * step(0.9, COLOR.a) * clamp(distance(VERTEX, CAMERA_POSITION_WORLD) * 0.0006, 0.0012, 0.008);
}
void fragment() { ALBEDO = to_screen(COLOR.rgb * vec3(0.26, 0.21, 0.25) + vec3(0.004, 0.003, 0.006)); }
