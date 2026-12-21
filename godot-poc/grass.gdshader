// Grass blades, one instance each (MultiMesh): real geometry fixed in the world, bent by the
// wind from the tip, painted from a deep root to a sunlit tip, in two tones of light.
shader_type spatial;
render_mode cull_disabled, diffuse_toon, specular_disabled;

uniform vec3 root_col : source_color = vec3(0.10, 0.26, 0.17);
uniform vec3 tip_col : source_color = vec3(0.44, 0.6, 0.27);
uniform float wind = 0.3;

varying float h;
varying vec3 tint;

void vertex() {
	h = UV.y;
	tint = COLOR.rgb;
	vec3 w = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	// A slow breeze of its own, and broad gusts rolling over the field across the road.
	float breeze = sin(TIME * 1.3 + w.x * 0.45 + w.z * 0.3) * 0.22 + sin(TIME * 0.7 + w.z * 0.13) * 0.18;
	float gust = smoothstep(0.55, 1.0, sin(w.x * 0.06 + w.z * 0.035 - TIME * 0.55) * 0.5 + 0.5);
	float bend = (breeze + gust * 0.9) * wind * h * h;
	VERTEX.x += bend;
	VERTEX.y -= bend * bend * 0.35;
}

void fragment() {
	vec3 c = mix(root_col, tip_col, smoothstep(0.0, 1.0, h)) * tint;
	ALBEDO = c;
	// (lit as the ground under it, not as a thin card: one normal, straight up)
	NORMAL = (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
}
