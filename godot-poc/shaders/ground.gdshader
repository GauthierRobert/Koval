// The land: one shared grid, raised by the height texture, wearing its painted map.
shader_type spatial;
render_mode unshaded, world_vertex_coords;
#include "paint.gdshaderinc"
varying vec3 wp;
varying float slope;
void vertex() {
	float skirt = VERTEX.y;
	vec2 uv = wuv(VERTEX.xz);
	float h = textureLod(height_tex, uv, 0.0).r;
	float e = 2.4 / WORLD;
	float hx = textureLod(height_tex, uv + vec2(e, 0.0), 0.0).r - textureLod(height_tex, uv - vec2(e, 0.0), 0.0).r;
	float hz = textureLod(height_tex, uv + vec2(0.0, e), 0.0).r - textureLod(height_tex, uv - vec2(0.0, e), 0.0).r;
	slope = dot(normalize(vec3(-hx, 4.8, -hz)), SUN);
	VERTEX.y = h + skirt;
	wp = VERTEX;
}
void fragment() {
	vec3 land = from_picture(texture(land_tex, wuv(wp.xz)).rgb);
	vec3 st = texture(noise_tex, wp.xz / 7.0).rgb;
	vec3 st2 = texture(noise_tex, wp.zx / 31.0).rgb;
	vec3 c = land * (0.74 + 0.34 * st.g + 0.18 * st2.g);
	float k = smoothstep(0.28, 0.52, slope + (st2.g - 0.5) * 0.12);
	k *= texture(shadow_tex, wuv(wp.xz)).r * cloud_light(wp.xz, TIME);
	ALBEDO = to_screen(air(lit(c, k), wp, CAMERA_POSITION_WORLD));
}
