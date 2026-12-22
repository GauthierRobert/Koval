// The land near by: a grid that follows the rider, raised by the sliding heights.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
varying vec3 wp;
varying vec3 nn;
void vertex() {
	vec2 p = VERTEX.xz;
	vec4 a = near_grid(p);
	float d = distance(p, CAMERA_POSITION_WORLD.xz);
	float h = mix(a.r, far_grid(p).r, smoothstep(380.0, 470.0, d));
	float hx = near_grid(p + vec2(4.0, 0.0)).r - near_grid(p - vec2(4.0, 0.0)).r;
	float hz = near_grid(p + vec2(0.0, 4.0)).r - near_grid(p - vec2(0.0, 4.0)).r;
	nn = normalize(vec3(-hx, 8.0, -hz));
	VERTEX.y += h;
	wp = VERTEX;
}
void fragment() {
	vec4 a = texture(grid_a, (wp.xz / 4.0 + 0.5) / 256.0);
	vec4 b = texture(grid_b, (wp.xz / 4.0 + 0.5) / 256.0);
	if (b.g > 0.02 && abs(a.g) < 4.7 && wp.y < b.r + 6.4) { discard; } // the mouth of a tunnel
	vec4 g = land(wp.xz, a, b);
	vec3 st = texture(noise_tex, wp.xz / 4.6).rgb;
	vec3 n = normalize(nn);
	vec3 w = mixing(a.b, 0.5);
	vec3 c = g.rgb * (0.80 + 0.40 * st.g);
	// Rock breaks through where it is steep.
	float steep = smoothstep(0.80, 0.62, n.y + (st.r - 0.5) * 0.14);
	c = mix(c, hue(4, w) * (0.66 + 0.62 * texture(noise_tex, (abs(n.x) > abs(n.z) ? vec2(wp.z, wp.y * 1.3) : vec2(wp.x, wp.y * 1.3)) / 17.0).g), steep);
	float k = smoothstep(0.20, 0.56, dot(n, SUN) + (st.g - 0.5) * 0.16);
	k *= (1.0 - shaded(wp.xz)) * cloud_light(wp.xz, TIME);
	k *= 1.0 - 0.55 * a.a * smoothstep(60.0, 120.0, distance(wp, CAMERA_POSITION_WORLD));
	ALBEDO = film(air(lit(c, k), wp, CAMERA_POSITION_WORLD));
}
