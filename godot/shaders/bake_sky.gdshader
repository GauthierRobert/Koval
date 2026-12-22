// The sky: a deep blue wash, pale at the horizon, and cumulus heaped up the way they are painted:
// round puffs laid over round puffs (bake.gd places them), each lit by the ride's sun, warm
// white on its side, lilac in shade, flat and ragged at the base.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_common.gdshaderinc"
uniform sampler2D puffs : filter_nearest; // per puff: (az, el, r, z) (parent az, el, r, haze) (base, height, 0, 0)
uniform int count;
const vec3 SUN = vec3(-0.5774, 0.5774, 0.5774);
float wrap(float a) { return a - 6.2831853 * floor(a / 6.2831853 + 0.5); }
void fragment() {
	vec2 uv = (origin + FRAGCOORD.xy) / full;
	float az = (uv.x - 0.5) * 6.2831853;
	float el = pow(1.0 - uv.y, 1.35) * 1.62 - 0.05;
	vec3 dir = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
	float e = clamp(el / 1.4, 0.0, 1.0);
	float wash = (fbm(vec2(uv.x * 9.0, uv.y * 7.0), 9.0, 4) - 0.5) * 0.06;
	vec3 sky = mix(vec3(0.80, 0.92, 0.93), vec3(0.47, 0.76, 0.92), smoothstep(0.0, 0.14, e + wash));
	sky = mix(sky, vec3(0.20, 0.52, 0.85), smoothstep(0.10, 0.42, e + wash));
	sky = mix(sky, vec3(0.09, 0.35, 0.74), smoothstep(0.36, 1.0, e + wash));
	// High thin cirrus, combed by the wind.
	if (el > 0.02) {
		vec2 cp = dir.xz / dir.y;
		cp = vec2(cp.x * 0.8 + cp.y * 0.6, cp.y * 0.8 - cp.x * 0.6);
		float ci = fbm(vec2(cp.x * 0.9, cp.y * 3.6) + 40.0, 512.0, 6);
		float where_ = fbm(cp * 0.5 + 90.0, 512.0, 3);
		sky = mix(sky, vec3(0.93, 0.97, 1.0), smoothstep(0.52, 0.85, ci) * smoothstep(0.45, 0.65, where_) * smoothstep(0.05, 0.3, el) * 0.55);
	}
	vec2 p = vec2(az, el);
	p += (vec2(fbm(p * 34.0 + 300.0, 8192.0, 5), fbm(p * 34.0 + 700.0, 8192.0, 5)) - 0.5) * 0.030;
	p += (vec2(vn(p * 260.0 + 300.0, 8192.0), vn(p * 260.0 + 700.0, 8192.0)) - 0.5) * 0.0042;
	float top = -1e9;
	int who = -1;
	vec2 off = vec2(0.0);
	for (int i = 0; i < count; i++) {
		vec4 a = texelFetch(puffs, ivec2(i, 0), 0);
		vec2 d = vec2(wrap(p.x - a.x), p.y - a.y);
		float q = dot(d, d);
		if (q < a.z * a.z) {
			float z = a.w + sqrt(a.z * a.z - q);
			if (z > top) { top = z; who = i; off = d / a.z; }
		}
	}
	if (who >= 0) {
		vec4 a = texelFetch(puffs, ivec2(who, 0), 0);
		vec4 b = texelFetch(puffs, ivec2(who, 1), 0);
		vec4 g = texelFetch(puffs, ivec2(who, 2), 0);
		vec3 n = vec3(off, sqrt(max(1.0 - dot(off, off), 0.0)));
		vec2 po = vec2(wrap(p.x - b.x), p.y - b.y) / b.z;
		vec3 np = normalize(vec3(po, sqrt(max(1.0 - dot(po, po), 0.08))));
		vec3 l = vec3(dot(SUN, vec3(-sin(az), 0.0, cos(az))), SUN.y, dot(SUN, vec3(-cos(az), 0.0, -sin(az))));
		float k = dot(normalize(n * 0.34 + np * 0.90), l) * 0.5 + 0.5;
		float up = clamp((p.y - g.x) / g.y, 0.0, 1.0);
		k = k * 0.86 + up * 0.36 - 0.17;
		k -= 0.20 * smoothstep(0.55, 1.0, length(off)) + 0.10 * smoothstep(0.6, 1.0, length(po)); // creases between puffs
		k += (fbm(p * 60.0, 8192.0, 4) - 0.5) * 0.16;
		vec3 deep = mix(vec3(0.53, 0.64, 0.84), vec3(0.62, 0.72, 0.89), up);
		vec3 mid = vec3(0.80, 0.87, 0.95);
		vec3 white = vec3(1.0, 0.985, 0.945);
		vec3 c = mix(deep, mid, smoothstep(0.38, 0.52, k));
		c = mix(c, white, smoothstep(0.58, 0.70, k));
		c = mix(c, vec3(0.74, 0.88, 0.95), b.w);
		float al = smoothstep(0.0, 0.10, up + (fbm(vec2(p.x * 26.0, p.y * 120.0), 8192.0, 4) - 0.5) * 0.12);
		sky = mix(sky, c, al);
	}
	COLOR = vec4(sky, 1.0);
}
