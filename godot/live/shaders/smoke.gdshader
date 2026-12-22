// Smoke from the chimneys: rounds that climb, swell, lean with the wind and thin out.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled, blend_mix, depth_draw_never;
#include "country.gdshaderinc"
varying float life;
varying vec3 wp;
varying float seed;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	seed = COLOR.g;
	life = fract(COLOR.r + TIME * 0.085 + fract(root.x * 0.37));
	float up = life * 8.5;
	vec3 at = root + vec3(0.92, 0.0, -0.39) * (life * life * 6.5 * (0.5 + 0.5 * gust_k)) + vec3(0.0, up, 0.0);
	at += vec3(sin(TIME * 0.7 + seed * 40.0), 0.0, cos(TIME * 0.6 + seed * 23.0)) * 0.35 * life;
	float r = mix(0.28, 1.75, sqrt(life)) * (0.8 + 0.4 * seed);
	vec2 q = (UV - 0.5) * 2.0 * r;
	VERTEX = at + INV_VIEW_MATRIX[0].xyz * q.x + INV_VIEW_MATRIX[1].xyz * q.y;
	wp = VERTEX;
}
void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float n = texture(noise_tex, p * 0.16 + seed * 7.0 + TIME * 0.01).r;
	float a = smoothstep(1.0, 0.55, length(p) + (n - 0.5) * 0.9);
	float k = smoothstep(-0.35, 0.35, dot(p, vec2(-0.6, -0.6)) + (n - 0.5) * 0.8);
	ALBEDO = film(air(lit(vec3(0.74, 0.76, 0.80), k * 0.8), wp, CAMERA_POSITION_WORLD));
	ALPHA = a * 0.42 * smoothstep(0.0, 0.10, life) * smoothstep(1.0, 0.45, life);
}
