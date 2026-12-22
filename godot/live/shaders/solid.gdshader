// Bark, stone, walls, roofs: colours per vertex, weathered: strokes, damp at the foot, moss on
// what faces up in the shade. `drop` sets things on the ground of their own place.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
uniform float drop = 1.0;
uniform float brush = 1.0;
uniform float moss = 0.6;
uniform float figure = 0.0;
uniform float figure_light = 1.0;
varying vec3 wp;
varying vec3 nn;
varying float foot;
varying vec3 tone;
varying vec3 home; // where the thing stands
varying vec3 own; // the place on the thing itself: a figure carries its grain along
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	own = figure > 0.5 ? transpose(mat3(MODEL_MATRIX)) * (VERTEX - root) : vec3(0.0);
	if (drop > 0.5) { VERTEX.y += near_grid(root.xz).r - root.y; }
	foot = VERTEX.y - near_grid(VERTEX.xz).r;
	if (COLOR.a < 0.5) {
		float f = 1.0 - COLOR.a * 2.0;
		VERTEX += vec3(0.6, 0.5, 0.6) * sin(TIME * 7.0 + f * 5.0) * f * 0.09;
	}
	// COLOR.a 0.6: painted in the house's own colour (INSTANCE_CUSTOM, alpha 2: those parts only).
	bool painted = abs(COLOR.a - 0.6) < 0.04;
	tone = drop > 0.5 ? (painted ? INSTANCE_CUSTOM.rgb : (INSTANCE_CUSTOM.a > 1.5 ? vec3(1.0) : mix(vec3(1.0), INSTANCE_CUSTOM.rgb, INSTANCE_CUSTOM.a))) : vec3(1.0);
	home = root;
	wp = VERTEX;
	nn = NORMAL;
}
void fragment() {
	vec3 n = normalize(nn);
	vec3 lp = wp - home;
	vec2 uv = (abs(n.y) > 0.8 ? lp.xz : vec2(dot(lp.xz, normalize(vec2(-n.z, n.x) + 0.0001)), lp.y)) + fract(home.xz * 0.137) * 3.0;
	if (figure > 0.5) { uv = vec2(own.x + own.z * 0.7, own.y + own.z * 0.3) * 3.0; }
	vec3 st = texture(noise_tex, uv / 3.1).rgb;
	vec3 st2 = texture(noise_tex, uv / 0.9).rgb;
	if (figure > 0.5) { n = normalize(n + (st - 0.5) * 0.34 + (st2 - 0.5) * 0.12); }
	vec3 c = COLOR.rgb * tone * mix(1.0, (0.80 + 0.30 * st.g) * (0.86 + 0.28 * st2.b), brush);
	if (figure < 0.5) {
		c *= mix(0.62, 1.0, smoothstep(-0.1, 1.3, foot + (st.r - 0.5) * 1.2)); // damp
		vec3 w = mixing(near_grid(wp.xz).b, 0.5);
		c = mix(c, hue(0, w) * 1.1, moss * smoothstep(0.50, 0.68, st.r * 0.6 + st.g * 0.4 + n.y * 0.16) * smoothstep(-0.2, 0.7, n.y + (1.6 - foot) * 0.3) * 0.75);
	}
	float d = dot(n, SUN);
	float k = smoothstep(0.02, 0.34, d + (st.g - 0.5) * 0.14 * brush);
	k = mix(k, 0.70 * smoothstep(-0.08, 0.26, d) + 0.30 * smoothstep(0.35, 0.80, d), figure);
	k *= mix(cloud_light(wp.xz, TIME) * (1.0 - shaded(wp.xz) * smoothstep(3.5, 0.4, foot)), figure_light, figure);
	vec3 o = lit(c, k);
	o += c * figure * (vec3(0.10, 0.12, 0.15) * max(n.y, 0.0) + vec3(0.16, 0.05, 0.02) * smoothstep(0.30, 0.0, abs(d - 0.10)) * figure_light); // sky from above, warmth where light turns
	o += c * vec3(0.07, 0.09, 0.03) * max(-n.y, 0.0);
	float rim = pow(1.0 - max(dot(n, normalize(CAMERA_POSITION_WORLD - wp)), 0.0), 3.0);
	o += sun_colour * vec3(0.55, 0.46, 0.30) * rim * figure * 0.5 * smoothstep(-0.4, 0.5, d) * figure_light;
	ALBEDO = film(air(o, wp, CAMERA_POSITION_WORLD));
}
