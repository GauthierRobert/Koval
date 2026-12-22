// A light seen in the air: a soft round, warm at the heart, added to what is behind.
// Built as a quad at a point (COLOR.rgb the light, COLOR.a its breath); UV its corners.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled, blend_add, depth_draw_never;
#include "country.gdshaderinc"
uniform float power = 1.0;
varying vec3 col;
void vertex() {
	vec3 at = VERTEX;
	float r = length(NORMAL) * UV2.x * length(MODEL_MATRIX[1].xyz);
	vec2 q = UV * 2.0 - 1.0;
	float far = distance(at, CAMERA_POSITION_WORLD);
	r = max(r, far * 0.004); // never finer than the eye can hold
	VERTEX = at + (INV_VIEW_MATRIX[0].xyz * q.x + INV_VIEW_MATRIX[1].xyz * q.y) * r + (CAMERA_POSITION_WORLD - at) / max(far, 0.1) * min(r * 0.5, 0.4);
	col = COLOR.rgb * power * (1.0 - 0.25 * COLOR.a * (0.5 + 0.5 * sin(TIME * 2.1 + at.x + at.z * 1.7))) * exp(-far * air_mix.x * 0.6);
}
void fragment() {
	float d = length(UV * 2.0 - 1.0);
	float k = pow(max(1.0 - d, 0.0), 2.4) * 0.75 + smoothstep(0.26, 0.10, d) * 0.9;
	ALBEDO = to_screen(col * k * k);
}
