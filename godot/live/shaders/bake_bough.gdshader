// Two boughs of a conifer side by side, seen from above, root at the top of the picture: twigs
// that leave the stem and close over each other, thick at the heart, ragged only at the edge.
// So a bough far away is still a bough: nothing in it is finer than its mipmaps can carry.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "res://shaders/bake_common.gdshaderinc"
void fragment() {
	vec2 q = (origin + FRAGCOORD.xy) / full;
	float kind = floor(q.x * 2.0);
	vec2 p = vec2((fract(q.x * 2.0) - 0.5) * 1.0, q.y * 2.0); // the bough is twice as long as wide
	float a = 0.0; float tone = 0.35;
	for (int i = 0; i < 46; i++) {
		float t = float(i) / 45.0;
		for (int s = 0; s < 2; s++) {
			float side = s == 0 ? -1.0 : 1.0;
			vec2 id = vec2(float(i) + 70.0 * float(s), 5.0 + kind * 9.0);
			float r1 = h21(id); float r2 = h21(id + 31.0); float r3 = h21(id + 57.0);
			// How far twigs reach: quickly wide, then tapering to the tip.
			float reach = 0.50 * smoothstep(-0.10, 0.22, t) * pow(1.0 - t * 0.93, 0.72) * mix(0.70, 1.06, r1) + 0.05;
			float an = mix(1.02, 0.30, t * t) + (r2 - 0.5) * 0.30; // away from the stem's course
			vec2 root = vec2(sin(t * 5.0 + kind * 2.0) * 0.012, 0.02 + t * 1.66);
			vec2 dir = vec2(side * sin(an), cos(an));
			vec2 o = p - root;
			float along = dot(o, dir) / (reach * 1.12);
			float over = dot(o, vec2(dir.y, -dir.x)) * side;
			over += along * along * reach * 0.20; // each twig sweeps forward
			if (along < -0.05 || along > 1.0) { continue; }
			// Needles: a brush of coarse points on both sides of the twig.
			float teeth = abs(fract(along * reach * 21.0 + abs(over) * 9.0 * sign(over) + r3) - 0.5) * 2.0;
			float w = 0.062 * pow(max(1.0 - along, 0.0), 0.45) * smoothstep(-0.05, 0.12, along) * mix(0.62, 1.12, teeth);
			float m = 1.0 - smoothstep(w - 0.006, w, abs(over));
			if (m > 0.0) {
				float lit_side = smoothstep(-0.03, 0.03, over * side);
				float k = 0.16 + 0.34 * along + 0.24 * r3 + 0.20 * lit_side * teeth - 0.16 * smoothstep(0.55, 1.0, abs(over) / w);
				tone = mix(tone, clamp(k, 0.03, 0.97), m);
				a = max(a, m);
			}
		}
	}
	COLOR = vec4(tone, tone, tone, a);
}
