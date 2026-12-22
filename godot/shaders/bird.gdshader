// A flock of white birds gliding in wide circles over the lake.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
varying vec3 wp;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec3 rel = VERTEX - o;
	float id = fract(o.x * 0.713);
	float beat = sin(TIME * (5.0 + id * 2.0) + id * 30.0) * smoothstep(-0.2, 0.6, sin(TIME * 0.4 + id * 12.0));
	rel.y += abs(rel.x) * (0.18 + beat * 0.45);
	float a = TIME * 0.055 + o.x * 0.02;
	float r = 95.0 + o.z;
	vec3 p = vec3(-125.0 + cos(a) * r, o.y + sin(TIME * 0.3 + id * 9.0) * 3.0, 30.0 + sin(a) * r);
	vec3 side = vec3(cos(a), 0.0, sin(a));
	VERTEX = p + side * rel.x + vec3(0.0, rel.y + rel.x * 0.25, 0.0) + vec3(-sin(a), 0.0, cos(a)) * rel.z;
	wp = VERTEX;
}
void fragment() { ALBEDO = to_screen(air(vec3(0.92, 0.93, 0.95), wp, CAMERA_POSITION_WORLD)); }
