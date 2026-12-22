// The land to the horizon: wooded slopes, bare rock, snow, one blue behind the other.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
varying vec3 wp;
varying vec3 nn;
varying vec4 ga;
void vertex() {
	vec2 p = VERTEX.xz;
	ga = far_grid(p);
	float hx = far_grid(p + vec2(64.0, 0.0)).r - far_grid(p - vec2(64.0, 0.0)).r;
	float hz = far_grid(p + vec2(0.0, 64.0)).r - far_grid(p - vec2(0.0, 64.0)).r;
	nn = normalize(vec3(-hx, 128.0, -hz));
	VERTEX.y = ga.r - 5.0 * smoothstep(470.0, 400.0, distance(p, CAMERA_POSITION_WORLD.xz));
	wp = VERTEX;
}
void fragment() {
	vec3 s1 = texture(noise_tex, wp.xz / 390.0).rgb;
	vec3 s2 = texture(noise_tex, wp.zx / 74.0).rgb;
	vec3 s3 = mix(texture(noise_tex, vec2(wp.x, wp.y * 1.1) / 410.0).rgb, texture(noise_tex, vec2(wp.z, wp.y * 1.1) / 410.0 + 0.4).rgb, smoothstep(0.35, 0.65, abs(nn.x) / (abs(nn.x) + abs(nn.z) + 0.001)));
	vec3 n = normalize(nn + vec3((s2.r - 0.5) * 0.35, 0.0, (s2.g - 0.5) * 0.35));
	vec3 w = mixing(ga.b, s1.r);
	vec4 g = trait(0, w);
	vec4 kd = trait(1, w);
	vec3 c = mix(hue(0, w), hue(1, w), smoothstep(0.32, 0.66, s1.r * 0.5 + s2.r * 0.5));
	c = mix(c, hue(2, w), smoothstep(0.52, 0.72, s2.g) * 0.4 * (1.0 + g.w));
	// Woods as a nap of crowns.
	float wood = smoothstep(0.30, 0.55, ga.a + (s1.g - 0.5) * 0.9 + (s2.r - 0.5) * 0.4) * (1.0 - clamp(kd.x + kd.y, 0.0, 1.0));
	c = mix(c, mix(hue(8, w) * 0.42, hue(9, w) * 0.85, smoothstep(0.35, 0.75, s2.g * 0.6 + s2.b * 0.4)), wood * 0.9);
	c = mix(c, hue(4, w) * (0.62 + 0.7 * s3.g), smoothstep(0.86, 0.66, n.y + (s3.g - 0.5) * 0.18));
	// Snow, where the country's tops are white.
	float white = step(0.45, dot(hue(5, w), vec3(0.33)));
	c = mix(c, hue(5, w), white * smoothstep(230.0, 400.0, wp.y - air_mix.w + (s1.r - 0.5) * 220.0) * smoothstep(0.58, 0.78, n.y + (s3.r - 0.5) * 0.25));
	float k = smoothstep(0.24, 0.58, dot(n, SUN) + (s3.g - 0.5) * 0.24) * cloud_light(wp.xz, TIME);
	ALBEDO = film(air(lit(c, k), wp, CAMERA_POSITION_WORLD));
}
