// One stroke of a flat brush: the ground every number and word of the interface is written on.
// Bristles run along x, ends are dry and ragged; `reveal` lays the stroke from left to right.
// `round` paints a blot instead.
shader_type canvas_item;
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable;
uniform vec4 ink : source_color = vec4(0.09, 0.19, 0.27, 0.86);
uniform vec2 size = vec2(300.0, 80.0);
uniform float seed = 0.0;
uniform float reveal = 1.0;
uniform bool round = false;
void fragment() {
	vec2 p = UV * size;
	float bristle = texture(noise_tex, vec2(p.x / 900.0 + seed, p.y / 70.0 + seed * 3.7)).g;
	float edge = texture(noise_tex, p / 210.0 + seed * 1.3).r;
	float a;
	if (round) {
		vec2 c = (UV - 0.5) * 2.0;
		float ang = atan(c.y, c.x);
		float rim = texture(noise_tex, vec2(ang / 6.2831853 * 2.0, seed)).r;
		float drag = texture(noise_tex, vec2(ang / 6.2831853 * 1.0 + seed, length(c) * 1.2)).g;
		a = smoothstep(1.0, 0.965, length(c) + (rim - 0.4) * 0.12 + (drag - 0.5) * 0.05);
	} else {
		float along = UV.x * 2.0 - 1.0;
		float bow = min(size.y * 0.10, 9.0);
		p.y += bow * (along * along - 0.35) + sin(UV.x * 7.0 + seed * 20.0) * bow * 0.25;
		float taper = min(size.y * 0.16, 12.0) * smoothstep(0.55, 1.0, abs(along + 0.06));
		float dy = min(p.y - bow * 0.65, size.y - bow * 0.35 - p.y) - taper;
		float dx = min(p.x, size.x - p.x) + max(0.0, dy - 8.0) * 0.12;
		a = smoothstep(0.0, 2.2, dy - 2.0 - edge * 9.0 - bristle * 2.0);
		a *= smoothstep(0.0, 5.0, dx - 3.0 - bristle * 30.0 - edge * 8.0);
		a *= smoothstep(0.0, 0.10, reveal * 1.2 - UV.x - bristle * 0.12);
	}
	COLOR = vec4(ink.rgb * (0.92 + 0.16 * bristle), ink.a * a * (0.94 + 0.06 * bristle) * COLOR.a);
}
