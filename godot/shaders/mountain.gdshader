// Beyond the world: forested slopes, then blue rock and snow.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
varying vec3 wp;
varying vec3 nn;
void vertex() { wp = VERTEX; nn = NORMAL; }
void fragment() {
	vec3 st = texture(noise_tex, wp.xz / 230.0).rgb;
	vec3 st2 = texture(noise_tex, vec2(wp.x + wp.z, wp.y * 2.0) / 420.0).rgb;
	vec3 n = normalize(nn);
	vec3 wood = mix(vec3(0.045, 0.15, 0.075), vec3(0.13, 0.27, 0.09), st.g);
	vec3 rock = mix(vec3(0.17, 0.20, 0.27), vec3(0.30, 0.30, 0.34), st2.g);
	vec3 c = mix(wood, rock, smoothstep(210.0, 300.0, wp.y + (st.r - 0.5) * 160.0));
	c = mix(c, vec3(0.86, 0.90, 0.97), smoothstep(330.0, 370.0, wp.y + (st2.r - 0.5) * 190.0) * smoothstep(0.42, 0.62, n.y));
	float k = smoothstep(0.30, 0.55, dot(n, SUN) + (st2.g - 0.5) * 0.25);
	ALBEDO = to_screen(air(lit(c, k * cloud_light(wp.xz, TIME)), wp, CAMERA_POSITION_WORLD));
}
