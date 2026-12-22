// Her rockets' fire: a tongue that licks and thins out, pale at the heart, orange at the edge.
// UV.x: 0 at the nozzle, 1 at the tip.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_back, blend_mix, depth_draw_never;
#include "space.gdshaderinc"
varying float along;
varying vec3 nn;
varying vec3 wp;
void vertex() {
	along = UV.x;
	float lick = sin(TIME * 41.0 + along * 9.0) * 0.5 + sin(TIME * 63.0 + along * 14.0) * 0.5;
	VERTEX += MODEL_MATRIX[2].xyz * lick * 0.05 * along + MODEL_MATRIX[1].xyz * sin(TIME * 29.0 + along * 8.0) * 0.022 * along;
	VERTEX += NORMAL * lick * 0.010;
	nn = NORMAL;
	wp = VERTEX;
}
void fragment() {
	float core = max(dot(normalize(nn), normalize(CAMERA_POSITION_WORLD - wp)), 0.0);
	float heat = core * (1.0 - along * 0.85);
	vec3 c = mix(vec3(0.95, 0.20, 0.03), vec3(1.0, 0.55, 0.08), smoothstep(0.10, 0.42, heat));
	c = mix(c, vec3(1.0, 0.95, 0.70), smoothstep(0.45, 0.62, heat));
	ALBEDO = to_screen(c);
	ALPHA = smoothstep(0.05, 0.50, core) * smoothstep(1.0, 0.45, along) * 0.95;
}
