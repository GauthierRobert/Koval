// Water that falls from an island in the sky and is mist before it lands. UV.y: 0 at the lip.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled, blend_mix, depth_draw_never;
#include "country.gdshaderinc"
varying vec3 wp;
void vertex() { VERTEX.x += sin(TIME * 0.6 + UV.y * 5.0) * UV.y * UV.y * 1.2; wp = VERTEX; }
void fragment() {
	float s = texture(noise_tex, vec2(UV.x * 0.42, UV.y * 1.3 - TIME * 0.16)).g;
	float e = 1.0 - abs(UV.x * 2.0 - 1.0);
	float a = smoothstep(0.0, 0.5, e + (s - 0.5) * 0.5) * smoothstep(1.0, 0.25, UV.y + (s - 0.5) * 0.4) * mix(0.9, 0.5, UV.y);
	ALBEDO = film(air(lit(mix(vec3(0.62, 0.76, 0.82), vec3(0.95, 0.97, 0.98), smoothstep(0.42, 0.62, s)), 0.9), wp, CAMERA_POSITION_WORLD));
	ALPHA = a;
}
