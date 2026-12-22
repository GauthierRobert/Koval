// The painted sky (baked/sky.bin) on a dome that follows the camera, turning very slowly.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
#include "space.gdshaderinc"
global uniform vec3 mood;
uniform sampler2D sky_tex : source_color, filter_linear, repeat_enable;
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774);
varying vec3 dir;
void vertex() { dir = VERTEX; }
void fragment() {
	vec3 d = normalize(dir);
	float v = 1.0 - pow(clamp((asin(d.y) + 0.05) / 1.62, 0.0, 1.0), 1.0 / 1.35);
	float u = atan(d.z, d.x) / 6.2831853 + 0.5 + TIME * 0.00012;
	vec3 c = from_picture(textureLod(sky_tex, vec2(u, clamp(v, 0.002, 0.998)), 0.0).rgb);
	float s = max(dot(d, SUN), 0.0);
	ALBEDO = to_screen((c + vec3(1.0, 0.82, 0.5) * (pow(s, 9.0) * 0.16 + pow(s, 260.0) * 0.7)) * mix(vec3(1.0), mood, 0.6));
}
