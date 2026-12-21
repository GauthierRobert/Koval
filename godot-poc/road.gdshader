// A white gravel road (strade bianche): warm cream, darker ruts, scattered stones.
shader_type spatial;
render_mode diffuse_toon, specular_disabled;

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
	vec3 c = vec3(0.46, 0.38, 0.26);
	float rut = smoothstep(0.35, 0.0, abs(abs(wp.x) - 0.9));
	c *= 1.0 - 0.12 * rut;
	c *= 0.92 + 0.12 * noise(wp.xz * vec2(1.5, 0.4));
	c = mix(c, vec3(0.26, 0.22, 0.18), step(0.985, hash(floor(wp.xz * 6.0))) * 0.8);
	ALBEDO = c;
}
