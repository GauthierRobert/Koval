// A wheel's spokes at speed: a breath of light turning in the rim. Spokes finer than a pixel
// would only flicker.
shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_never;
#include "space.gdshaderinc"
uniform float speed = 0.0; // 0 still, 1 a blur
uniform vec3 tint = vec3(0.60, 0.60, 0.58);
void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float a = atan(p.y, p.x);
	float streak = 0.5 + 0.5 * sin(a * 3.0) * sin(a * 5.0 + 1.0);
	ALBEDO = to_screen(tint);
	ALPHA = speed * (0.10 + 0.16 * streak) * smoothstep(0.02, 0.12, r) * smoothstep(1.0, 0.96, r);
}
