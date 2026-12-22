// The moon hare: light more than flesh. Blue and deep at the heart, pale at the edge, slow stars in it.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_back;
#include "country.gdshaderinc"
varying vec3 wp;
varying vec3 nn;
void vertex() { wp = VERTEX; nn = NORMAL; }
void fragment() {
	vec3 n = normalize(nn);
	float rim = 1.0 - max(dot(n, normalize(CAMERA_POSITION_WORLD - wp)), 0.0);
	float s = texture(noise_tex, wp.xy / 5.0 + vec2(TIME * 0.03, -TIME * 0.05)).r;
	// Moonlight from above, dusk from below; no edge inside it, so that it is one body.
	vec3 c = mix(vec3(0.26, 0.42, 0.66), vec3(0.98, 1.02, 0.98), smoothstep(-0.75, 0.85, n.y + (s - 0.5) * 0.5));
	ALBEDO = film(c + vec3(0.10, 0.12, 0.13) * rim);
}
