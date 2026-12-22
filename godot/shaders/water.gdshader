// The lake: the painted sky mirrored in slow swells, clear and green along the shore, a line
// of foam, and glints under the sun.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform sampler2D sky_tex : source_color, filter_linear, repeat_enable;
varying vec3 wp;
void vertex() { wp = VERTEX; }
void fragment() {
	vec3 a = texture(noise_tex, wp.xz / 21.0 + vec2(TIME * 0.012, TIME * 0.007)).rgb;
	vec3 b = texture(noise_tex, wp.zx / 9.0 - vec2(TIME * 0.017, TIME * 0.006)).rgb;
	float depth = 2.0 - texture(height_tex, wuv(wp.xz)).r;
	vec3 v = normalize(wp - CAMERA_POSITION_WORLD);
	vec3 n = normalize(vec3((a.r - 0.5) * 0.16 + (b.r - 0.5) * 0.1, 1.0, (a.g - 0.5) * 0.12 + (b.g - 0.5) * 0.08));
	vec3 r = reflect(v, n);
	r.y = abs(r.y);
	vec2 suv = vec2(atan(r.z, r.x) / 6.2831853 + 0.5, 1.0 - pow(clamp((asin(clamp(r.y, 0.0, 1.0)) + 0.05) / 1.62, 0.0, 1.0), 1.0 / 1.35));
	vec3 sky = from_picture(textureLod(sky_tex, suv, 0.0).rgb);
	vec3 deep = mix(vec3(0.10, 0.42, 0.38), vec3(0.015, 0.13, 0.24), smoothstep(0.2, 4.0, depth));
	float fres = 0.16 + 0.74 * pow(1.0 - max(-v.y, 0.0), 4.0);
	vec3 c = mix(deep * mix(0.6, 1.15, cloud_light(wp.xz, TIME)), sky, fres);
	float wave = sin(depth * 9.0 - TIME * 0.9 + a.r * 5.0) * 0.5 + 0.5;
	float foam = smoothstep(0.55, 0.05, depth + (b.g - 0.5) * 0.4) * smoothstep(0.35, 0.75, wave + (b.b - 0.4) * 0.6);
	c = mix(c, vec3(0.92, 0.96, 0.95), foam * 0.8);
	float gl = pow(max(dot(r, SUN), 0.0), 40.0);
	c += vec3(1.0, 0.86, 0.6) * smoothstep(0.5, 0.65, b.b * 0.6 + a.g * 0.4) * gl * 1.6;
	ALBEDO = to_screen(air(c, wp, CAMERA_POSITION_WORLD));
}
