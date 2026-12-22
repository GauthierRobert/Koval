// A clump of leaves as a few brush dabs: a the shape, r the tone of each leaf.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
void fragment() {
	vec2 p = (origin + FRAGCOORD.xy) / full * 2.0 - 1.0;
	float a = 0.0; float tone = 0.5;
	for (int i = 0; i < 74; i++) {
		float k = float(i);
		float an = h21(vec2(k, 1.0)) * 6.2831853;
		float r = sqrt(h21(vec2(k, 2.0))) * 0.74;
		vec2 c = vec2(cos(an), sin(an)) * r;
		float t = an + (h21(vec2(k, 3.0)) - 0.5) * 2.2;
		vec2 o = p - c;
		o = vec2(o.x * cos(t) + o.y * sin(t), o.y * cos(t) - o.x * sin(t));
		float s = mix(0.21, 0.13, r);
		o /= vec2(s, s * 0.46);
		o.y += o.x * o.x * 0.25;
		float w = 1.0 - 0.55 * max(o.x, 0.0);
		float m = 1.0 - smoothstep(0.86, 1.0, length(vec2(o.x, o.y / w)));
		if (m > 0.0) { tone = mix(tone, h21(vec2(k, 4.0)) * 0.75 + 0.12 + 0.12 * step(0.0, o.y), m); a = max(a, m); }
	}
	COLOR = vec4(tone, tone, tone, a);
}
