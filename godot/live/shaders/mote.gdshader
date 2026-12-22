// What lives in the air around the rider: seeds and midges in the light, petals, falling
// leaves, snow, embers, bubbles. A fixed set wrapped around the camera.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform vec3 centre;
uniform vec3 drift = vec3(1.2, -0.2, -0.5); // metres a second
uniform vec3 tint = vec3(1.0);
uniform vec3 tint2 = vec3(1.0);
uniform float amount = 1.0;
uniform float size = 1.0;
uniform float flutter = 1.0;
uniform float shine = 0.0;
uniform float pulse = 0.0; // fireflies: each lights up in its own time
uniform float streak = 0.0; // rain: long thin lines along the fall
varying vec3 col;
void vertex() {
	vec3 o = MODEL_MATRIX[3].xyz;
	vec3 rel = VERTEX - o;
	float id = fract(o.x * 7.13 + o.z * 3.77);
	vec3 p = o + drift * TIME * (0.7 + 0.6 * id);
	p += vec3(sin(TIME * 0.9 + id * 40.0), sin(TIME * 1.3 + id * 71.0) * 0.6, cos(TIME * 0.7 + id * 23.0)) * 0.6 * flutter;
	vec3 box = vec3(30.0, 11.0, 30.0);
	p += box * floor((centre - p) / box + 0.5);
	float a = TIME * (1.0 + 2.0 * id) * flutter + id * 20.0;
	rel = vec3(rel.x * cos(a) - rel.y * sin(a), rel.x * sin(a) + rel.y * cos(a), rel.z);
	if (streak > 0.0) {
		vec3 fall = normalize(drift);
		rel = normalize(cross(fall, p - CAMERA_POSITION_WORLD)) * rel.x * 0.14 + fall * rel.y * 9.0;
	}
	vec3 e = abs(p - centre) / (box * 0.5);
	float keep = (1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)))) * step(id, amount) * smoothstep(1.0, 3.0, distance(p, CAMERA_POSITION_WORLD));
	float lamp = pow(max(sin(TIME * (0.9 + id) + id * 90.0), 0.0), 3.0);
	VERTEX = p + rel * keep * size * mix(1.0, lamp, pulse);
	float to_sun = pow(max(dot(normalize(p - CAMERA_POSITION_WORLD), SUN), 0.0), 3.0);
	float sun = 1.0 - shaded(p.xz) * 0.8;
	col = mix(lit(mix(tint, tint2, fract(id * 9.7)), sun) * (1.0 + 1.6 * to_sun * sun), mix(tint, tint2, fract(id * 9.7)) * 2.2, max(shine, pulse));
}
void fragment() { ALBEDO = film(col); }
