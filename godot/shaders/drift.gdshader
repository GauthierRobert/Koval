// Petals and seeds on the air: a fixed set wrapped around the camera, like the grass.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform vec3 centre;
uniform vec3 petal = vec3(1.0, 0.8, 0.86);
uniform float amount = 1.0;
varying vec3 col;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec3 rel = VERTEX - o;
	float id = fract(o.x * 7.13 + o.z * 3.77);
	vec3 p = o + vec3(TIME * 1.5, -TIME * (0.25 + 0.2 * id), -TIME * 0.7);
	p.x += sin(TIME * 0.9 + id * 40.0) * 0.6;
	vec3 box = vec3(26.0, 9.0, 26.0);
	p += box * floor((centre - p) / box + 0.5);
	float a = TIME * (1.0 + id) + id * 20.0;
	rel = vec3(rel.x * cos(a) - rel.y * sin(a), rel.x * sin(a) + rel.y * cos(a), rel.z);
	vec3 e = abs(p - centre) / (box * 0.5);
	float keep = 1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)));
	keep *= step(id, amount) * smoothstep(1.2, 3.0, distance(p, CAMERA_POSITION_WORLD));
	VERTEX = p + rel * keep;
	col = lit(petal, mix(0.5, 1.0, textureLod(shadow_tex, wuv(p.xz), 2.0).r));
}
void fragment() { ALBEDO = to_screen(col); }
