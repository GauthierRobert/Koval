// The ink around the riders: the mesh again, swollen, its back faces only; each colour's line is
// its own dark, never black.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_front;
#include "space.gdshaderinc"
#include "figure.gdshaderinc"
void vertex() {
	vec3 n = NORMAL;
	flutter(VERTEX, n, UV.y, MODEL_MATRIX, TIME);
	// Small features (COLOR.a under 0.9) are drawn without a line.
	VERTEX += normalize(NORMAL) * step(0.9, COLOR.a) * clamp(distance(VERTEX, CAMERA_POSITION_WORLD) * 0.00062, 0.0013, 0.009);
}
void fragment() { ALBEDO = to_screen(COLOR.rgb * vec3(0.20, 0.14, 0.17) + vec3(0.006, 0.004, 0.008)); }
