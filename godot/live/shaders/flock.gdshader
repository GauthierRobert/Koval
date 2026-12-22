// A few white birds that were feeding in the grass and take off as the riders come by.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform vec3 start;
uniform vec3 way = vec3(0.0, 0.0, -1.0); // where they fly to
uniform float age = 100.0;
varying vec3 wp;
varying float under;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec3 rel = VERTEX - o;
	float id = fract(o.x * 0.713);
	float t = max(age - id * 1.3, 0.0);
	vec3 side = vec3(-way.z, 0.0, way.x);
	vec2 spread = (vec2(fract(id * 7.3), fract(id * 13.7)) - 0.5) * 2.0;
	vec3 at = start + side * spread.x * (2.6 + t * 1.1) + way * spread.y * 3.4;
	at.y = near_grid(at.xz).r + 0.15;
	float go = t * t / (t + 0.9);
	at += way * go * (6.5 + 1.5 * id) + side * sin(t * 0.8 + id * 9.0) * go * 0.35;
	at.y += go * (1.9 + 0.9 * fract(id * 5.1)) + sin(t * 5.0 + id * 20.0) * 0.12 * min(t, 1.0);
	vec3 fwd = normalize(way + side * cos(t * 0.8 + id * 9.0) * 0.28 + vec3(0.0, 0.22, 0.0));
	vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
	float beat = t > 0.0 ? sin(TIME * mix(15.0, 9.0, min(t / 4.0, 1.0)) + id * 30.0) * 0.95 : -1.2;
	float span = t > 0.0 ? 1.0 : 0.35;
	rel.y += abs(rel.x) * (0.15 + beat);
	float s = 1.75 * smoothstep(14.0, 10.0, t) * step(age, 14.0);
	VERTEX = at + (right * rel.x * span - fwd * rel.z + vec3(0.0, rel.y, 0.0)) * s;
	wp = VERTEX;
	under = clamp(0.5 - beat * 0.4, 0.0, 1.0);
}
void fragment() { ALBEDO = film(air(lit(vec3(0.80, 0.80, 0.76), mix(0.35, 1.0, under)), wp, CAMERA_POSITION_WORLD)); }
