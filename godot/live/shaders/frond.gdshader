// Palm and banana leaves, big ferns, kelp: long blades that arch and sway.
// COLOR: r tone, g share of the length, b 1 when cut into leaflets.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "country.gdshaderinc"
varying vec3 col;
varying vec3 wp;
varying float sunny;
varying float cut;
void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float s = length(MODEL_MATRIX[1].xyz);
	float ground = near_grid(root.xz).r;
	VERTEX.y += ground - root.y;
	float t = COLOR.g;
	VERTEX += (vec3(0.92, 0.0, -0.39) * gust(VERTEX.xz, TIME) * 0.5 + vec3(0.0, 1.0, 0.0) * sin(TIME * 1.4 + COLOR.r * 20.0) * 0.12 * gust_k) * t * t * s;
	vec3 n = normalize(NORMAL);
	vec3 look = normalize(VERTEX - CAMERA_POSITION_WORLD);
	if (dot(n, look) > 0.0) { n = -n; }
	float sun = cloud_light(root.xz, TIME) * (1.0 - 0.7 * shaded(root.xz) * step(VERTEX.y, ground + 2.5));
	sunny = smoothstep(-0.05, 0.45, dot(n, SUN)) * sun;
	vec3 tint = INSTANCE_CUSTOM.rgb * mix(0.55, 1.20, t) * mix(vec3(0.9, 1.0, 0.9), vec3(1.15, 1.05, 0.8), COLOR.r);
	col = tint + tint * vec3(1.1, 1.1, 0.4) * pow(max(dot(look, SUN), 0.0), 2.0) * sun;
	cut = COLOR.b;
	wp = VERTEX;
}
void fragment() {
	float x = abs(UV.x - 0.5) * 2.0;
	float row = UV.y * 15.0 + x * 1.6;
	float fine = smoothstep(0.12, 0.45, fwidth(row)); // leaflets close up before they get finer than a pixel
	float leaflet = mix(fract(row), 0.4, fine);
	if (cut > 0.5 && leaflet > mix(0.72 - 0.35 * x, 1.0, fine) && x > 0.10) { discard; }
	vec3 c = col * (0.82 + 0.30 * leaflet) * mix(1.0, 1.25, smoothstep(0.12, 0.0, x));
	ALBEDO = film(air(lit(c, sunny), wp, CAMERA_POSITION_WORLD));
}
