// What shines by itself: a lamp's glass, a window at night, a carved sign that wakes.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform float power = 1.0;
varying vec3 wp;
void vertex() { wp = VERTEX; }
void fragment() { ALBEDO = film(air(COLOR.rgb * power, wp, CAMERA_POSITION_WORLD)); }
