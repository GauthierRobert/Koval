// The road: worn tarmac, packed earth, snow or slabs by country, setts in the villages; its
// edges eaten by the verge, water in its hollows, leaves blown on it.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform float wet = 0.0;
varying vec3 wp;
void vertex() { VERTEX.y += min(distance(VERTEX, CAMERA_POSITION_WORLD) * 0.0016, 0.5); wp = VERTEX; }
void fragment() {
	float lat = UV.x;
	float al = UV.y;
	vec4 a = texture(grid_a, (wp.xz / 4.0 + 0.5) / 256.0);
	vec4 b = texture(grid_b, (wp.xz / 4.0 + 0.5) / 256.0);
	vec3 s1 = texture(noise_tex, vec2(lat / 3.4, al / 13.0)).rgb;
	vec3 s2 = texture(noise_tex, vec2(lat, al) / 2.1).rgb;
	vec3 s3 = texture(noise_tex, wp.xz / 9.0).rgb;
	vec3 w = mixing(a.b, 0.5);
	vec4 kd = trait(1, w);
	float earth = 1.0 - min(abs(kd.z - 1.0), 1.0);
	float snow = 1.0 - min(abs(kd.z - 2.0), 1.0);
	float slab = clamp(kd.z - 2.0, 0.0, 1.0);
	vec3 c = mix(hue(6, w), hue(7, w), s1.g) * (0.80 + 0.34 * s2.b);
	float track = smoothstep(0.55, 0.10, abs(abs(lat) - 0.95));
	// Tarmac: cracks, a pale worn middle of each lane, a tired centre line.
	vec3 tar = c * (0.90 + 0.12 * track);
	tar *= 1.0 - 0.45 * smoothstep(0.020, 0.0, abs(s1.r - 0.5)) * smoothstep(0.45, 0.6, s2.r);
	float dash = step(fract(al / 9.0), 0.42) * smoothstep(0.075, 0.055, abs(lat)) * smoothstep(0.30, 0.50, s2.g + 0.15);
	tar = mix(tar, vec3(0.70, 0.67, 0.58), dash * 0.7 * (1.0 - b.b) * (1.0 - slab));
	// Earth: two ruts, stones.
	vec3 dirt = c * (0.84 + 0.24 * track) * mix(1.0, 0.72, smoothstep(0.62, 0.75, s2.r) * 0.6);
	c = mix(tar, dirt, earth);
	c = mix(c, hue(7, w) * mix(vec3(0.86, 0.92, 1.0), vec3(1.05), track) * (0.90 + 0.14 * s2.g), snow);
	c *= 1.0 - 0.4 * slab * smoothstep(0.05, 0.02, min(fract(al / 5.0), 1.0 - fract(al / 5.0)) * 5.0);
	// Setts.
	vec2 q = vec2(lat / 0.21, al / 0.15);
	q.x += 0.5 * mod(floor(q.y), 2.0);
	vec2 f = abs(fract(q) - 0.5);
	float joint = smoothstep(0.5, 0.35, max(f.x, f.y));
	float tone = hash(mod(floor(q), 512.0));
	float far = smoothstep(0.35, 0.8, fwidth(al / 0.15));
	vec3 sett = mix(hue(4, w) * 0.62, hue(4, w) * 1.02, mix(tone, 0.5, far) * 0.7 + s1.g * 0.3) * mix(mix(0.46, 1.0, joint), 0.84, far);
	c = mix(c, sett, smoothstep(0.42, 0.58, b.b + (s1.r - 0.5) * 0.5 + (tone - 0.5) * 0.4 * (1.0 - far)) * step(0.02, b.b));
	vec3 verge = land(wp.xz, a, b).rgb * (0.80 + 0.40 * texture(noise_tex, wp.xz / 4.6).g);
	c = mix(c, verge, earth * smoothstep(0.42, 0.08, abs(lat) + (s1.r - 0.42) * 0.9) * 0.7 * (1.0 - b.b));
	c = mix(c, verge, smoothstep(2.15, 2.75, abs(lat) + (s1.r - 0.5) * mix(0.7, 1.5, earth) + (s2.g - 0.5) * 0.3) * (1.0 - step(0.5, b.g)));
	// Fallen leaves gather under the trees.
	float litter = smoothstep(0.66, 0.72, s2.g + 0.12 * a.a) * smoothstep(0.05, 0.35, a.a) * smoothstep(0.6, 1.9, abs(lat));
	c = mix(c, mix(hue(2, w), hue(3, w), s3.b), litter * 0.8);
	float k = (1.0 - shaded(wp.xz)) * cloud_light(wp.xz, TIME);
	vec3 o = lit(c, k * (1.0 - step(0.5, b.g)));
	if (b.g > 0.5) { // lamps along the vault
		float z = min(fract(al / 20.0), 1.0 - fract(al / 20.0)) * 20.0;
		o = c * (vec3(0.20, 0.22, 0.28) + vec3(1.9, 1.15, 0.55) * exp(-z * z / 26.0) * exp(-lat * lat / 9.0));
	}
	if (wet > 0.0) {
		// Wet all over, darker; water in the ruts and hollows only, a mirror of the sky far off and
		// nearly clear at the wheel, trembling under the drops.
		vec3 eye = normalize(CAMERA_POSITION_WORLD - wp);
		float graze = pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0);
		float drops = texture(noise_tex, wp.xz / 1.3 + vec2(0.0, floor(TIME * 9.0) * 0.37)).b;
		float hollow = texture(noise_tex, vec2(lat / 5.0, al / 11.0) + 0.37).r + 0.10 * track + 0.05 * (s2.b - 0.5);
		float pool = smoothstep(0.71, 0.75, hollow) * (1.0 - smoothstep(1.7, 2.2, abs(lat)));
		o *= mix(1.0, 0.66, wet);
		o = mix(o, haze_far * (0.50 + 0.16 * drops), wet * graze * (0.16 + 0.10 * s2.g));
		o = mix(o, mix(o * 0.72, haze_far * (0.56 + 0.22 * drops), 0.18 + 0.62 * graze), pool * wet);
	}
	ALBEDO = film(air(o, wp, CAMERA_POSITION_WORLD));
}
