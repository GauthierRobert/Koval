// The riders' shadow: the same mesh laid flat on the lane along the sun. The stencil lets
// each pixel darken once. In the shade of a cloud there is none.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled, blend_mul, depth_draw_never;
#include "res://live/shaders/country.gdshaderinc"
#include "figure.gdshaderinc"
stencil_mode read, write, compare_not_equal, 1;
uniform vec3 plane_at;
uniform vec3 plane_n = vec3(0.0, 1.0, 0.0);
uniform float strength = 1.0;
varying float sun;
void vertex() {
	vec3 n = NORMAL;
	flutter(VERTEX, n, UV.y, MODEL_MATRIX, TIME);
	float h = dot(VERTEX - plane_at, plane_n);
	VERTEX -= SUN * h / dot(SUN, plane_n);
	VERTEX += plane_n * 0.05;
	sun = cloud_light(MODEL_MATRIX[3].xz, TIME) * strength;
}
void fragment() { ALBEDO = to_screen(mix(vec3(1.0), vec3(0.32, 0.45, 0.76), sun)); }
