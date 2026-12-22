// Two sprays of a conifer side by side, hanging from the middle of their upper edge: fingers that
// part from the root and droop, laid on with a loaded brush. Few tones, broad strokes: from afar
// a spray is one soft shape, and nothing in it is fine enough to flicker.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "res://shaders/bake_common.gdshaderinc"
void fragment() {
	vec2 q = (origin + FRAGCOORD.xy) / full;
	float kind = floor(q.x * 2.0);
	vec2 p = vec2(fract(q.x * 2.0) * 2.0 - 1.0, q.y * 2.0 - 0.10); // x -1..1, y 0 the root, 1.9 the foot
	float a = 0.0; float tone = 0.42;
	for (int f = 0; f < 15; f++) {
		// From the outer fingers to the middle ones, which lie on top.
		float o = 1.0 - float(f / 2) / 7.0;
		float side = (f % 2 == 0) ? -1.0 : 1.0;
		vec2 id = vec2(float(f), 3.0 + kind * 11.0);
		float th = side * o * 1.12 + (h21(id) - 0.5) * 0.22;
		float len = mix(1.62, 1.02, o * o) * mix(0.82, 1.04, h21(id + 7.0));
		float own = h21(id + 19.0);
		vec2 at = vec2(side * o * 0.05, 0.0);
		for (int i = 0; i < 15; i++) {
			float t = float(i) / 14.0;
			float an = th * (1.0 - 0.42 * t);
			vec2 dir = vec2(sin(an), cos(an));
			at += dir * len / 15.0;
			for (int s = 0; s < 2; s++) {
				float w = s == 0 ? -1.0 : 1.0;
				vec2 k = id + vec2(float(i) * 1.7, float(s) * 5.0 + 40.0);
				float turn = an + w * mix(0.62, 0.25, t) + (h21(k) - 0.5) * 0.35;
				vec2 d = vec2(sin(turn), cos(turn));
				float long = mix(0.215, 0.120, t) * mix(0.80, 1.15, h21(k + 3.0));
				vec2 r = p - at - d * long * 0.55;
				vec2 e = vec2(dot(r, vec2(d.y, -d.x)), dot(r, d)) / vec2(long * 0.33, long);
				e.x += e.y * e.y * 0.25 * w;
				float m = 1.0 - smoothstep(0.86, 1.0, length(vec2(e.x / (1.0 - 0.55 * max(e.y, 0.0)), e.y)));
				if (m > 0.0) {
					float v = 0.26 + 0.34 * t + 0.16 * (own - 0.5) + 0.12 * (h21(k + 9.0) - 0.5) + 0.10 * (1.0 - o) + 0.08 * step(0.0, e.x * side);
					tone = mix(tone, clamp(v, 0.05, 0.95), m);
					a = max(a, m);
				}
			}
		}
	}
	COLOR = vec4(tone, tone, tone, a);
}
