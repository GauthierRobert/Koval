// Tiling noise: r soft clouds, g brush strokes, b grain.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
void fragment() {
	vec2 uv = (origin + FRAGCOORD.xy) / full;
	float r = fbm(uv * 5.0, 5.0, 6);
	r = clamp((r - 0.5) * 1.7 + 0.5, 0.0, 1.0);
	// Strokes: many short dabs laid over each other, each one tone.
	float g = 0.5;
	for (int l = 0; l < 7; l++) {
		float n = 9.0 + float(l) * 4.0;
		vec2 p = uv * n;
		for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
			vec2 id = floor(p) + vec2(float(x), float(y));
			vec2 w = mod(id, n) + float(l) * 71.0;
			vec2 o = p - id - vec2(h21(w), h21(w + 9.0));
			float a = (vn(mod(id, n) / n * 4.0, 4.0) - 0.5) * 3.0 + (h21(w + 3.0) - 0.5) * 0.9;
			o = vec2(o.x * cos(a) + o.y * sin(a), o.y * cos(a) - o.x * sin(a));
			float bristle = vn(vec2(o.x * 3.0, o.y * 26.0) + w, 4096.0) * 0.12;
			float m = 1.0 - smoothstep(0.32, 0.46, length(o * vec2(0.75, 2.4)) + bristle);
			g = mix(g, h21(w + 5.0), m * 0.62);
		}
	}
	float b = fbm(uv * 48.0, 48.0, 3) * 0.7 + vn(uv * 190.0, 190.0) * 0.3;
	COLOR = vec4(r, g, b, 1.0);
}
