// Turns a picture into brushwork: every pixel takes the calmest of the eight strokes around it
// (a Kuwahara filter), so colour gathers in flat touches with crisp edges.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
uniform sampler2D src : filter_nearest, repeat_enable;
uniform int radius = 6;
void fragment() {
	vec2 at = origin + FRAGCOORD.xy;
	vec4 best = vec4(0.0);
	float low = 1e9;
	float turn = (vn(at / 26.0, 4096.0) - 0.5) * 1.6;
	for (int s = 0; s < 8; s++) {
		float a = float(s) * 0.7854 + turn;
		vec2 u = vec2(cos(a), sin(a));
		vec4 m = vec4(0.0); vec3 m2 = vec3(0.0); float w = 0.0;
		for (int i = 0; i <= radius; i++) for (int j = -i; j <= i; j++) {
			vec2 o = u * float(i) + vec2(-u.y, u.x) * float(j) * 0.6;
			vec4 c = textureLod(src, (floor(at + o) + 0.5) / full, 0.0);
			m += c; m2 += c.rgb * c.rgb; w += 1.0;
		}
		m /= w; m2 = m2 / w - m.rgb * m.rgb;
		float v = m2.r + m2.g + m2.b;
		if (v < low) { low = v; best = m; }
	}
	COLOR = vec4(best.rgb, best.a);
}
