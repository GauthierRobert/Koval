// Solids (trees, hills, riders): flat colour in two tones of light, a little rim light.
shader_type spatial;
render_mode diffuse_toon, specular_disabled;
uniform vec3 col : source_color = vec3(0.3, 0.5, 0.3);
uniform float rim = 0.25;
void fragment() {
	ALBEDO = col;
	RIM = rim;
	RIM_TINT = 0.6;
}
