// Birds that keep the rider company: swallows skimming the fields, larger ones wheeling above.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform vec3 centre;
varying vec3 wp;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec3 rel = VERTEX - o;
	float id = fract(o.x * 0.713);
	bool high = id > 0.72;
	float r = high ? 60.0 + 70.0 * id : 14.0 + 40.0 * id;
	float w = (high ? 0.10 : 0.55) * (id > 0.45 ? 1.0 : -1.0);
	float a = TIME * w + o.x * 3.1;
	vec3 at = centre + vec3(cos(a) * r, high ? 26.0 + 22.0 * id : 1.6 + 3.4 * id + sin(TIME * 0.9 + o.x * 5.0) * 1.8, sin(a * (high ? 1.0 : 1.31)) * r * 0.8);
	vec3 fwd = normalize(vec3(-sin(a) * w, 0.0, cos(a * (high ? 1.0 : 1.31)) * w));
	vec3 side = vec3(-fwd.z, 0.0, fwd.x);
	float beat = high ? sin(TIME * 2.2 + id * 30.0) * 0.12 : sin(TIME * 17.0 + id * 30.0) * smoothstep(-0.3, 0.5, sin(TIME * 1.7 + id * 21.0)) * 0.65;
	float s = high ? 2.1 : 1.0;
	rel.y += abs(rel.x) * (0.12 + beat);
	VERTEX = at + (side * rel.x - fwd * rel.z + vec3(0.0, rel.y + rel.x * 0.35 * sign(w), 0.0)) * s;
	wp = VERTEX;
}
void fragment() { ALBEDO = film(air(vec3(0.045, 0.048, 0.062), wp, CAMERA_POSITION_WORLD)); }
