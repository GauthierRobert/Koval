// The land: painted greens in broad drifts, fixed to the world.
shader_type spatial;
render_mode diffuse_toon, specular_disabled;

uniform vec3 base : source_color = vec3(0.20, 0.42, 0.22);
uniform vec3 dry : source_color = vec3(0.52, 0.56, 0.28);

varying vec3 wp;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}

void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }

void fragment() {
	float n = noise(wp.xz / 18.0) * 0.65 + noise(wp.xz / 4.0) * 0.35;
	ALBEDO = mix(base * 0.85, dry, smoothstep(0.55, 0.85, n) * 0.6) * (0.9 + 0.2 * noise(wp.xz / 1.3));
}
