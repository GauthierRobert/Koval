// The valley's one light, shared by every material. Nothing uses Godot's lights: the sun is
// fixed, so its shadows are baked (shadow_tex) and each surface is drawn once, in one pass.
#include "space.gdshaderinc"
uniform sampler2D height_tex : filter_linear, repeat_disable; // height, distance to the lane
uniform sampler2D land_tex : source_color, filter_linear_mipmap, repeat_disable; // painted land, a = grass
uniform sampler2D shadow_tex : filter_linear_mipmap, repeat_disable; // 1 lit, 0 in shade
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable; // r clouds, g strokes, b grain

global uniform float air_k; // 1 on the road; less for the maps, seen from far above
global uniform vec3 mood; // the light of the country being ridden through, close to white
global uniform float drift_k; // 1: the clouds' shadows cross the land

const float WORLD = 1200.0;
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774); // towards the sun: 35 degrees up
const vec3 LIT = vec3(1.34, 1.20, 0.86);
const vec3 SHADE = vec3(0.35, 0.48, 0.72);

vec2 wuv(vec2 p) { return p / WORLD + 0.5; }

// Slow shadows of the clouds over the land.
float cloud_light(vec2 p, float t) {
	float n = textureLod(noise_tex, (p + vec2(t * 4.0, -t * 2.5)) / 760.0, 1.0).r;
	return 1.0 - 0.72 * drift_k * smoothstep(0.62, 0.76, n);
}

// Two tones with a soft edge: k 0 in shade, 1 in the sun.
vec3 lit(vec3 c, float k) { return c * mix(SHADE, LIT, k); }

// Air between the eye and things: blue with distance, golden towards the sun.
vec3 air(vec3 c, vec3 wp, vec3 eye) {
	vec3 d = wp - eye;
	float l = length(d);
	float to_sun = max(dot(d / l, SUN), 0.0);
	vec3 haze = mix(vec3(0.46, 0.70, 0.88), vec3(0.88, 0.78, 0.60), pow(to_sun, 3.0) * 0.8);
	float f = 1.0 - exp(-l * 0.00068);
	return mix(c, haze, f * 0.93 * air_k) * mood;
}
