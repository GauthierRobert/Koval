// The scenery's flat shadows and the hills' own, softened together.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
uniform sampler2D src : filter_linear, repeat_disable;
uniform sampler2D grid_tex : filter_linear, repeat_disable;
void fragment() {
	vec2 at = origin + FRAGCOORD.xy;
	float s = 0.0;
	for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { s += textureLod(src, (at + vec2(float(x), float(y)) * 1.1) / full, 0.0).r; }
	s = smoothstep(0.12, 0.88, s / 25.0);
	vec2 uv = at / full;
	float h = textureLod(grid_tex, uv, 0.0).r;
	float open = 1.0;
	for (int i = 1; i < 90; i++) {
		float d = float(i) * 3.0;
		vec2 q = uv + vec2(-0.70711, 0.70711) * d / 1200.0;
		float over = textureLod(grid_tex, q, 0.0).r - (h + d * 0.70711);
		open = min(open, smoothstep(2.0, -2.0, over));
	}
	COLOR = vec4(vec3(s * open), 1.0);
}
