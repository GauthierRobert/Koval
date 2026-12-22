// The lane: pale packed earth, two worn tracks, a grassy crown; setts in the village. Its
// edges are eaten by the grass, following the painted land.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "paint.gdshaderinc"
varying vec3 wp;
void vertex() {
	VERTEX.y += min(distance(VERTEX, CAMERA_POSITION_WORLD) * 0.0022, 0.6);
	wp = VERTEX;
}
void fragment() {
	float lat = UV.x;
	float al = UV.y;
	vec3 st = texture(noise_tex, vec2(lat / 2.2, al / 9.0)).rgb;
	vec3 gr = texture(noise_tex, vec2(lat, al) / 1.7).rgb;
	vec3 c = mix(vec3(0.50, 0.41, 0.28), vec3(0.72, 0.62, 0.45), st.g);
	float track = smoothstep(0.45, 0.1, abs(abs(lat) - 0.78));
	c *= (0.88 + 0.18 * track) * (0.86 + 0.24 * gr.b);
	// Village setts: rounded stones, each its own tone, melting into one tone far off.
	vec2 q = vec2(lat / 0.21, al / 0.15);
	q.x += 0.5 * mod(floor(q.y), 2.0);
	vec2 f = abs(fract(q) - 0.5);
	float joint = smoothstep(0.5, 0.36, max(f.x, f.y));
	float tone = fract(sin(dot(mod(floor(q), 512.0), vec2(12.99, 78.23))) * 437.58);
	float far = smoothstep(0.35, 0.8, fwidth(al / 0.15));
	vec3 sett = mix(vec3(0.38, 0.34, 0.30), vec3(0.62, 0.54, 0.43), mix(tone, 0.5, far) * 0.7 + st.g * 0.3);
	sett *= mix(mix(0.52, 1.0, joint), 0.86, far);
	// The paving ends stone by stone: some are missing, some sunk in the earth.
	float paved = smoothstep(0.42, 0.58, COLOR.r + (st.r - 0.5) * 0.55 + (tone - 0.5) * 0.65 * (1.0 - far) * step(0.01, COLOR.r) * step(COLOR.r, 0.99));
	paved = COLOR.r < 0.01 ? 0.0 : (COLOR.r > 0.99 ? 1.0 : paved);
	c = mix(c, sett, paved);
	vec3 land = from_picture(texture(land_tex, wuv(wp.xz)).rgb) * (0.83 + 0.34 * texture(noise_tex, wp.xz / 7.0).g);
	float crown = smoothstep(0.34, 0.06, abs(lat) + (st.r - 0.42) * 0.9) * (1.0 - paved);
	c = mix(c, land * 1.1, crown * 0.75);
	c = mix(c, land, smoothstep(1.55, 1.95, abs(lat) + (st.r - 0.5) * 1.1 + (gr.g - 0.5) * 0.25));
	float k = texture(shadow_tex, wuv(wp.xz)).r * cloud_light(wp.xz, TIME);
	ALBEDO = to_screen(air(lit(c, k), wp, CAMERA_POSITION_WORLD));
}
