// Four clumps of leaves in one picture: broad leaves, needles, blossom, small leaves.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "res://shaders/bake_common.gdshaderinc"
void fragment() {
	vec2 q = (origin + FRAGCOORD.xy) / full * 2.0;
	vec2 cell = floor(q);
	int kind = int(cell.x + cell.y * 2.0);
	vec2 p = fract(q) * 2.0 - 1.0;
	float a = 0.0; float tone = 0.5;
	// Each clump is lit as a whole, its leaves differ little: broad masses, not confetti.
	int count = kind == 0 ? 120 : (kind == 1 ? 150 : (kind == 2 ? 130 : 230));
	float size = kind == 0 ? 0.150 : (kind == 1 ? 0.30 : (kind == 2 ? 0.105 : 0.092));
	float thin = kind == 0 ? 0.48 : (kind == 1 ? 0.085 : (kind == 2 ? 0.80 : 0.52));
	for (int i = 0; i < count; i++) {
		float k = float(i) + float(kind) * 300.0;
		float an = h21(vec2(k, 1.0)) * 6.2831853;
		float r = pow(h21(vec2(k, 2.0)), 0.55) * (0.86 - size * 0.6) * (0.72 + 0.28 * h21(vec2(floor(an * 2.2), float(kind) + 7.0)));
		vec2 c = vec2(cos(an), sin(an)) * r * vec2(1.0, 0.86);
		float t = kind == 1 ? an * 0.35 - 0.9 + (h21(vec2(k, 3.0)) - 0.5) * 1.3 : an + (h21(vec2(k, 3.0)) - 0.5) * 2.6;
		vec2 o = p - c;
		o = vec2(o.x * cos(t) + o.y * sin(t), o.y * cos(t) - o.x * sin(t));
		float s = size * mix(1.15, 0.72, r);
		o /= vec2(s, s * thin);
		o.y += o.x * o.x * 0.22;
		float w = kind == 2 ? 1.0 : 1.0 - 0.6 * max(o.x, 0.0);
		float m = 1.0 - smoothstep(0.82, 1.0, length(vec2(o.x, o.y / w)));
		if (m > 0.0) { tone = mix(tone, 0.5 + (h21(vec2(k, 4.0)) - 0.5) * 0.34 - c.y * 0.36 - c.x * 0.14 + 0.10 * (step(0.0, o.y) - 0.5), m); a = max(a, m); }
	}
	COLOR = vec4(tone, tone, tone, a);
}
