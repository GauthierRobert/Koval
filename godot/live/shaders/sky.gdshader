// The sky's dome: the painted cumulus sky, tinted by the hour; black and starry on the Moon;
// lit from above under the sea.
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;
#include "res://shaders/space.gdshaderinc"
uniform sampler2D sky_tex : source_color, filter_linear, repeat_enable;
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable;
uniform vec3 zenith = vec3(1.0);
uniform vec3 rim = vec3(1.0);
uniform vec3 cover = vec3(0.5);
uniform float covered = 0.0;
uniform float space = 0.0;
uniform float sea = 0.0;
global uniform vec3 haze_far;
global uniform vec3 haze_sun;
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774);
varying vec3 dir;
void vertex() { dir = VERTEX; }
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void fragment() {
	vec3 d = normalize(dir);
	float el = asin(d.y);
	float v = 1.0 - pow(clamp((el + 0.05) / 1.62, 0.0, 1.0), 1.0 / 1.35);
	float u = atan(d.z, d.x) / 6.2831853 + 0.5 + TIME * 0.00012;
	vec3 c = from_picture(textureLod(sky_tex, vec2(u, clamp(v, 0.002, 0.998)), 0.0).rgb);
	float y = dot(c, vec3(0.3, 0.6, 0.1));
	c = mix(vec3(y), c, 0.88) * mix(rim, zenith, smoothstep(0.0, 0.8, el));
	float n = textureLod(noise_tex, d.xz / (abs(d.y) + 0.25) * 0.16 + TIME * 0.0006, 1.0).r;
	c = mix(c, cover * (0.80 + 0.40 * n), covered);
	c = mix(haze_far, c, smoothstep(-0.02, 0.13, el) * 0.85 + 0.15);
	float s = max(dot(d, SUN), 0.0);
	c += haze_sun * (pow(s, 7.0) * 0.20 + pow(s, 300.0) * 1.2) * (1.0 - covered * 0.85);
	if (space > 0.0) {
		vec3 g = d * 170.0;
		float star = step(0.9965, h31(floor(g))) * smoothstep(0.55, 0.1, length(fract(g) - 0.5));
		vec3 k = vec3(0.004, 0.005, 0.012) + vec3(0.9, 0.95, 1.0) * star * 0.9 + vec3(0.05, 0.045, 0.08) * pow(n, 4.0);
		k += vec3(1.0, 0.97, 0.9) * smoothstep(0.9994, 0.9997, s) * 3.0;
		vec3 e = normalize(vec3(0.62, 0.42, -0.66)); // the Earth, half lit
		vec3 r = d - e * dot(d, e);
		float disc = length(r) / 0.10;
		if (disc < 1.0 && dot(d, e) > 0.0) {
			vec3 nn = normalize(r / 0.10 - e * sqrt(1.0 - disc * disc));
			vec3 q = mix(vec3(0.03, 0.16, 0.42), vec3(0.18, 0.28, 0.10), smoothstep(0.50, 0.56, textureLod(noise_tex, nn.xy * 0.35 + 0.2, 0.0).r));
			q = mix(q, vec3(0.85), smoothstep(0.56, 0.68, textureLod(noise_tex, nn.yx * 0.5 + 0.6, 0.0).r));
			k = q * (0.06 + 1.2 * max(dot(nn, SUN), 0.0)) + vec3(0.10, 0.25, 0.55) * pow(disc, 6.0) * 0.5;
		}
		c = mix(c, k, space);
	}
	if (sea > 0.0) {
		vec3 k = mix(haze_far, vec3(0.34, 0.80, 0.82), smoothstep(0.0, 1.1, el));
		float ray = textureLod(noise_tex, vec2(atan(d.z, d.x) * 1.6 + TIME * 0.006, TIME * 0.01), 2.0).r;
		k += vec3(0.25, 0.42, 0.36) * smoothstep(0.52, 0.80, ray) * smoothstep(0.05, 0.9, el);
		c = mix(c, k, sea);
	}
	c = c * (1.0 + 0.10 * c) / (1.0 + 0.30 * c);
	ALBEDO = to_screen(c * 1.12);
}
