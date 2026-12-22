// Open water beside the road: sky in slow swells, clear at the edge, a line of foam.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform sampler2D sky_tex : source_color, filter_linear, repeat_enable;
uniform float molten = 0.0;
varying vec3 wp;
void vertex() { wp = VERTEX; }
void fragment() {
	float dist = distance(wp, CAMERA_POSITION_WORLD);
	vec4 a1 = texture(grid_a, (wp.xz / 4.0 + 0.5) / 256.0);
	vec4 a2 = texture(grid_f, (wp.xz / 64.0 + 0.5) / 96.0);
	vec4 a = dist < 440.0 ? a1 : a2;
	float depth = wp.y - a.r;
	if (depth < -0.3) { discard; }
	vec3 w = mixing(a.b, 0.5);
	vec3 r1 = texture(noise_tex, wp.xz / 27.0 + vec2(TIME * 0.011, TIME * 0.006)).rgb;
	vec3 r2 = texture(noise_tex, wp.zx / 8.0 - vec2(TIME * 0.020, TIME * 0.007)).rgb;
	vec3 v = normalize(wp - CAMERA_POSITION_WORLD);
	float calm = 1.0 / (1.0 + dist * 0.01);
	vec3 n = normalize(vec3(((r1.r - 0.5) * 0.22 + (r2.r - 0.5) * 0.14) * calm, 1.0, ((r1.g - 0.5) * 0.16 + (r2.g - 0.5) * 0.10) * calm));
	vec3 r = reflect(v, n);
	r.y = abs(r.y);
	vec2 suv = vec2(atan(r.z, r.x) / 6.2831853 + 0.5, 1.0 - pow(clamp((asin(clamp(r.y, 0.0, 1.0)) + 0.05) / 1.62, 0.0, 1.0), 1.0 / 1.35));
	vec3 sky = mix(haze_far, from_picture(textureLod(sky_tex, suv, 0.0).rgb), 0.65);
	vec3 c = mix(hue(11, w), hue(10, w), smoothstep(0.1, 3.2, depth)) * mix(0.55, 1.0, cloud_light(wp.xz, TIME));
	c = mix(c, sky, 0.12 + 0.70 * pow(1.0 - max(-v.y, 0.0), 4.0));
	float wave = sin(depth * 7.0 - TIME * 0.8 + r1.r * 6.0) * 0.5 + 0.5;
	c = mix(c, vec3(0.80, 0.86, 0.85), smoothstep(0.7, 0.05, depth + (r2.g - 0.5) * 0.5) * smoothstep(0.35, 0.8, wave + (r2.b - 0.4) * 0.6) * 0.6);
	c += sun_colour * smoothstep(0.50, 0.66, r2.b * 0.6 + r1.g * 0.4) * pow(max(dot(r, SUN), 0.0), 60.0) * 1.8;
	c = mix(c, mix(vec3(0.20, 0.03, 0.01), vec3(1.6, 0.52, 0.10), smoothstep(0.45, 0.62, r1.r)), molten);
	ALBEDO = film(air(c, wp, CAMERA_POSITION_WORLD));
}
