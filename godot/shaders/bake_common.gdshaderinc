// Noise for the bakes (canvas shaders). Baked once: cost does not matter here.
uniform vec2 full;   // size of the whole picture
uniform vec2 origin; // corner of the tile being drawn
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec2 p, float per) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec2 a = mod(i, per); vec2 b = mod(i + 1.0, per);
	return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y);
}
float fbm(vec2 p, float per, int oct) {
	float s = 0.0; float a = 0.5; float t = 0.0;
	for (int i = 0; i < oct; i++) { s += a * vn(p, per); t += a; p = p * 2.0; per *= 2.0; a *= 0.5; p += 17.0; }
	return s / t;
}
float vn3(vec3 p) {
	vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Rounded heaps: distance to the nearest of scattered points, 1 at the centres.
float worley(vec3 p) {
	vec3 i = floor(p); vec3 f = fract(p); float d = 1.0;
	for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
		vec3 o = vec3(float(x), float(y), float(z));
		vec3 r = o + vec3(h31(i + o), h31(i + o + 57.0), h31(i + o + 113.0)) - f;
		d = min(d, dot(r, r));
	}
	return 1.0 - sqrt(d);
}
