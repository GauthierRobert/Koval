// Clouds made like foliage: soft brushed heaps, white in the sun, lilac under. They cover what
// has not been visited yet on the map, and part when `gone` goes from 0 to 1.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform sampler2D leaf_tex : filter_linear_mipmap, repeat_disable;
uniform float gone = 0.0;
uniform float grow = 1.0; // card sizes are stored up to 4 m: big clouds need more
varying float k;
varying float id;
void vertex() {
	float s = length(MODEL_MATRIX[1].xyz);
	float ang = COLOR.r * 6.283;
	vec2 q = (UV - 0.5) * COLOR.b * 4.6 * grow * s;
	q = vec2(q.x * cos(ang) - q.y * sin(ang), q.x * sin(ang) + q.y * cos(ang));
	VERTEX.y += sin(TIME * 0.5 + COLOR.r * 20.0) * 0.05 * s;
	VERTEX += normalize(VERTEX - MODEL_MATRIX[3].xyz) * gone * 1.4 * grow * s;
	VERTEX += INV_VIEW_MATRIX[0].xyz * q.x + INV_VIEW_MATRIX[1].xyz * q.y;
	k = dot(normalize(NORMAL), SUN) * 0.5 + 0.42 + COLOR.g * 0.25;
	id = COLOR.r;
}
void fragment() {
	vec4 t = texture(leaf_tex, UV);
	if (t.a < 0.42 + gone * 0.6 || id < gone * 1.1 - 0.05) { discard; }
	vec3 c = mix(vec3(0.40, 0.52, 0.76), vec3(0.72, 0.82, 0.94), smoothstep(0.25, 0.5, k));
	ALBEDO = to_screen(mix(c, vec3(1.0, 0.98, 0.93), smoothstep(0.52, 0.72, k + (t.r - 0.5) * 0.12)));
}
