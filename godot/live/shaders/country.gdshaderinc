// The living country: one light, one film, one land, shared by every material of the ride.
#include "res://shaders/space.gdshaderinc"
uniform sampler2D grid_a : filter_linear, repeat_enable; // height, signed distance to the road, country, wood
uniform sampler2D grid_b : filter_linear, repeat_enable; // road height, tunnel, paved, town
uniform sampler2D grid_f : filter_linear, repeat_enable; // the same as grid_a, coarse, to the horizon
uniform sampler2D shadow_tex : filter_linear, repeat_disable; // 1 where the ground is in shade
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable; // r clouds, g strokes, b grain
uniform vec3 pal[48];  // three countries, 16 colours each (see country.gd)
uniform vec4 par[6];   // for each: (grass height, density, blooms, crops), (sand, lava, road, sky)
uniform float first = 0.0; // the first of the three, as the grid counts them
global uniform vec3 shadow_at;   // middle (x, z) and span of the shadow picture
global uniform vec3 sun_colour;
global uniform vec3 shade_colour;
global uniform vec3 haze_far;
global uniform vec3 haze_sun;
global uniform vec4 air_mix;     // haze per metre, most haze, mist, height of the mist
global uniform float gust_k;     // strength of the wind
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774);

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 near_grid(vec2 p) { return textureLod(grid_a, (p / 4.0 + 0.5) / 256.0, 0.0); }
vec4 road_grid(vec2 p) { return textureLod(grid_b, (p / 4.0 + 0.5) / 256.0, 0.0); }
vec4 far_grid(vec2 p) { return textureLod(grid_f, (p / 64.0 + 0.5) / 96.0, 0.0); }

// How much of each of the three countries a place is; borders reach into each other.
vec3 mixing(float u, float tongue) {
	float c = clamp(u - first, 0.0, 2.0);
	float k = fract(c);
	c = clamp(c + (tongue - 0.5) * 4.4 * k * (1.0 - k), 0.0, 2.0);
	return vec3(max(1.0 - c, 0.0), 1.0 - abs(c - 1.0), max(c - 1.0, 0.0));
}
vec3 hue(int i, vec3 w) { return pal[i] * w.x + pal[16 + i] * w.y + pal[32 + i] * w.z; }
vec4 trait(int i, vec3 w) { return par[i] * w.x + par[2 + i] * w.y + par[4 + i] * w.z; }

float cloud_light(vec2 p, float t) {
	float n = textureLod(noise_tex, (p + vec2(t * 5.0, -t * 3.0)) / 820.0, 1.0).r;
	return 1.0 - 0.78 * smoothstep(0.57, 0.72, n);
}
float gust(vec2 p, float t) {
	return smoothstep(0.42, 0.72, textureLod(noise_tex, (p + vec2(-t * 6.5, t * 2.8)) / 110.0, 1.0).r) * gust_k;
}
float shaded(vec2 p) { // 0 in the sun, 1 in the shade of what stands around
	vec2 uv = (p - shadow_at.xy) / shadow_at.z + 0.5;
	vec2 e = abs(uv - 0.5);
	return textureLod(shadow_tex, uv, 0.0).r * smoothstep(0.5, 0.46, max(e.x, e.y));
}
vec3 lit(vec3 c, float k) { return c * mix(shade_colour, sun_colour, k); }
vec3 air(vec3 c, vec3 wp, vec3 eye) {
	vec3 d = wp - eye;
	float l = length(d);
	float to_sun = max(dot(d / max(l, 0.01), SUN), 0.0);
	vec3 haze = mix(haze_far, haze_sun, pow(to_sun, 4.0) * 0.85 + 0.10);
	float f = (1.0 - exp(-l * air_mix.x)) * air_mix.y;
	// Mist lies in the low ground.
	float low = exp(-max(wp.y - air_mix.w, 0.0) / 16.0);
	f = max(f, air_mix.z * low * (1.0 - exp(-l * 0.010)));
	return mix(c, haze, f);
}
// The film every picture is taken on: a soft shoulder, colours held back, warm lights over
// cool darks. It is what keeps the greens from shouting.
vec3 film(vec3 c) {
	c = max(c, vec3(0.0));
	float y = dot(c, vec3(0.25, 0.62, 0.13));
	c = mix(vec3(y), c, 0.90);
	c = c * (1.0 + 0.10 * c) / (1.0 + 0.34 * c);
	c = mix(c * vec3(0.93, 0.98, 1.09), c * vec3(1.05, 1.00, 0.93), smoothstep(0.02, 0.42, y));
	return to_screen(c * 1.16);
}

// What the ground is at a place: colour, and how high grass stands there (0..1).
vec4 land(vec2 p, vec4 a, vec4 b) {
	vec3 n1 = textureLod(noise_tex, p / 210.0, 0.0).rgb;
	vec3 n2 = textureLod(noise_tex, p.yx / 41.0 + 0.3, 0.0).rgb;
	vec3 n3 = textureLod(noise_tex, p / 13.0, 0.0).rgb;
	vec3 w = mixing(a.b, n2.r);
	vec4 g = trait(0, w);
	vec4 k = trait(1, w);
	float away = abs(a.g);
	// Grass in drifts: hollows deep and cool, rises pale, straw where it is dry.
	float rise = n1.r * 0.55 + n2.r * 0.45;
	vec3 c = mix(hue(0, w), hue(1, w), smoothstep(0.32, 0.66, rise));
	c = mix(c, hue(2, w), smoothstep(0.50, 0.74, n1.g * 0.5 + n2.g * 0.5) * 0.55);
	c *= 0.84 + 0.32 * n3.g;
	float grass = mix(0.40, 1.0, smoothstep(0.30, 0.68, n2.r * 0.7 + n3.r * 0.3));
	// Farmed land: strips that follow the lie of the land, each its own crop.
	if (g.w > 0.02) {
		vec2 q = vec2(p.x * 0.86 + p.y * 0.51, p.y * 0.86 - p.x * 0.51) + (n1.rg - 0.5) * 46.0;
		q /= vec2(92.0, 47.0);
		q.x += hash(vec2(floor(q.y), 3.0)) * 5.0;
		vec2 id = floor(q);
		vec2 e = min(fract(q), 1.0 - fract(q)) * vec2(92.0, 47.0);
		float h = hash(id);
		vec3 crop = h < 0.34 ? hue(2, w) * vec3(1.10, 1.00, 0.78) : (h < 0.60 ? hue(1, w) * vec3(0.92, 1.04, 0.80) : (h < 0.74 ? hue(3, w) * 1.25 : c));
		float rows = 0.93 + 0.12 * step(0.5, fract((h < 0.5 ? e.x : e.y) / 2.6));
		float inside = smoothstep(1.0, 4.0, min(e.x, e.y) + (n3.r - 0.5) * 3.0) * smoothstep(9.0, 17.0, away) * (1.0 - a.a) * g.w;
		c = mix(c, crop * rows * (0.88 + 0.24 * n3.g), inside * 0.85);
		grass = mix(grass, h < 0.34 ? 0.85 : (h < 0.60 ? 0.45 : (h < 0.74 ? 0.08 : grass)), inside);
	}
	// Under the trees: leaf litter, moss, ferns rather than grass.
	float wood = smoothstep(0.12, 0.70, a.a + (n2.g - 0.5) * 0.35);
	c = mix(c, mix(hue(3, w) * 0.95, hue(0, w) * 0.80, smoothstep(0.35, 0.62, n3.r)), wood * 0.80);
	grass *= 1.0 - 0.45 * wood;
	// Sand in ripples, ash and cracks.
	float ripple = sin((p.x * 0.8 + p.y * 1.5) * 0.9 + n2.r * 9.0) * 0.5 + 0.5;
	c = mix(c, mix(hue(0, w), hue(1, w), ripple * 0.35 + rise * 0.65) * (0.94 + 0.12 * n3.g), clamp(k.x, 0.0, 1.0));
	float crack = abs(n2.r - 0.5);
	c = mix(c, hue(11, w) * 1.6, clamp(k.y, 0.0, 1.0) * smoothstep(0.010, 0.0, crack) * smoothstep(9.0, 26.0, away) * 0.9);
	// Yards of the villages, worn verges.
	c = mix(c, hue(3, w) * 1.35, b.a * smoothstep(0.42, 0.60, n3.r) * smoothstep(26.0, 12.0, away) * 0.7);
	grass *= 1.0 - 0.75 * b.a * smoothstep(30.0, 18.0, away);
	c = mix(c, mix(hue(2, w), hue(3, w), 0.45), smoothstep(5.2, 2.6, away + (n3.r - 0.5) * 2.0) * 0.55);
	return vec4(c, grass * g.y);
}
