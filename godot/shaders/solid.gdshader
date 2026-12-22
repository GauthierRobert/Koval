// Houses, trunks, walls, riders: vertex colours in two tones with a brushed surface. The
// riders (`figure`) take the shade of the ground they ride on.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
uniform float brush = 1.0;
uniform float figure = 0.0;
uniform float figure_light = 1.0;
varying vec3 wp;
varying vec3 nn;
void vertex() {
	if (COLOR.a < 0.5) {
		float f = 1.0 - COLOR.a * 2.0;
		VERTEX += vec3(0.6, 0.5, 0.6) * sin(TIME * 7.0 + f * 5.0) * f * 0.09;
	}
	wp = VERTEX;
	nn = NORMAL;
}
void fragment() {
	vec3 n = normalize(nn);
	vec2 uv = abs(n.y) > 0.8 ? wp.xz : vec2(wp.x + wp.z, wp.y);
	float st = texture(noise_tex, uv / 2.6).g;
	vec3 c = COLOR.rgb * mix(1.0, 0.80 + 0.42 * st, brush);
	float d = dot(n, SUN);
	float k = smoothstep(0.10, 0.28, d + (st - 0.5) * 0.12 * brush);
	k *= mix(cloud_light(wp.xz, TIME), figure_light, figure);
	vec3 o = lit(c, k);
	o += c * vec3(0.10, 0.12, 0.05) * max(-n.y, 0.0); // light thrown back by the land
	float rim = pow(1.0 - max(dot(n, normalize(CAMERA_POSITION_WORLD - wp)), 0.0), 3.0);
	o += vec3(0.95, 0.80, 0.50) * rim * figure * 0.35 * smoothstep(-0.3, 0.5, d) * figure_light;
	ALBEDO = to_screen(air(o, wp, CAMERA_POSITION_WORLD));
}
