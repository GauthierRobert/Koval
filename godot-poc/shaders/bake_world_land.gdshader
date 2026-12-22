// The diorama's paint: sea, shores, fields, rock, snow, and the roads as cream lines.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_world.gdshaderinc"
vec3 plots(vec2 p, vec3 a, vec3 b, vec3 c, float size) {
	p += (vec2(fbm(p / 1.6, 4096.0, 2), fbm(p / 1.6 + 30.0, 4096.0, 2)) - 0.5) * 0.9;
	size *= 0.72;
	vec2 g = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34) / size;
	g.x = g.x * (0.55 + 0.7 * h21(vec2(floor(g.y), 3.0))) + h21(vec2(floor(g.y), 8.0)) * 9.0;
	float k = h21(floor(g));
	vec2 f = fract(g);
	float hedge = smoothstep(0.0, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
	vec3 o = k < 0.4 ? a : (k < 0.72 ? b : c);
	o *= 0.95 + 0.07 * step(0.5, fract((k < 0.5 ? f.x : f.y) * 7.0));
	return mix(a * 0.72, o, hedge);
}
// What the ground of one region looks like at this place.
vec3 country(int r, Land l, vec2 p, float n1, float n2) {
	vec3 c = l.tint * vec3(0.94, 0.95, 0.90);
	c = mix(c * vec3(0.80, 0.90, 0.88), c * vec3(1.10, 1.06, 0.92), smoothstep(0.35, 0.65, n1));
	c *= 0.90 + 0.2 * n2;
	float plain = smoothstep(2.6, 0.8, l.peak);
	if (r == 0) { // tulips
		c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 1.02, 0.62), c, 0.42);
		vec3 f = plots(p, vec3(0.45, 0.67, 0.33), vec3(0.88, 0.36, 0.30), vec3(0.95, 0.79, 0.34), 0.62);
		if (h21(floor(p / 1.3)) > 0.62) { f = plots(p, vec3(0.45, 0.67, 0.33), vec3(0.93, 0.62, 0.72), vec3(0.72, 0.50, 0.78), 0.62); }
		f = mix(f, c, smoothstep(0.42, 0.56, fbm(p / 3.0 + 81.0, 4096.0, 3)));
		c = mix(c, f, 0.82 * plain);
	}
	if (r == 1) { c = mix(c, plots(p, vec3(0.44, 0.63, 0.32), vec3(0.62, 0.70, 0.36), vec3(0.82, 0.72, 0.42), 0.7), 0.8 * plain); }
	if (r == 3) { c = mix(c, plots(p, vec3(0.60, 0.66, 0.38), vec3(0.72, 0.60, 0.44), vec3(0.80, 0.73, 0.50), 0.95), 0.85 * plain); }
	if (r == 5) { c = mix(c, vec3(0.62, 0.45, 0.62), smoothstep(0.50, 0.62, fbm(p / 1.3, 4096.0, 4)) * 0.8); } // heather
	if (r == 6) { c = mix(c, plots(p, vec3(0.62, 0.66, 0.32), vec3(0.85, 0.74, 0.42), vec3(0.48, 0.58, 0.30), 0.8), 0.8 * plain); }
	if (r == 10) { float b = fract(l.h * 0.36 + n1 * 0.8); c = mix(vec3(0.80, 0.50, 0.32), vec3(0.92, 0.70, 0.46), smoothstep(0.3, 0.6, b)); }
	if (r == 11) { float w = sin((p.x * 0.8 + p.y * 1.3 + fbm(p / 2.2, 4096.0, 3) * 5.0) * 5.0); c = mix(vec3(0.95, 0.83, 0.58), vec3(0.86, 0.68, 0.42), smoothstep(0.1, 0.95, w) * 0.7); }
	if (r == 12) { c = mix(vec3(0.88, 0.76, 0.42), vec3(0.72, 0.66, 0.34), smoothstep(0.45, 0.6, n1)); }
	if (r == 15) { // lava in cooled basalt
		c = mix(vec3(0.34, 0.31, 0.34), vec3(0.47, 0.42, 0.42), n2);
		float flow = abs(fbm(p / 1.9 + 33.0, 4096.0, 4) - 0.5);
		c = mix(c, mix(vec3(1.0, 0.72, 0.25), vec3(0.90, 0.33, 0.14), smoothstep(0.0, 0.014, flow)), smoothstep(0.028, 0.014, flow) * smoothstep(0.2, 0.5, l.road));
	}
	bool cold = r == 16 || r == 17;
	if (cold) { c = mix(vec3(0.78, 0.89, 0.96), vec3(0.92, 0.94, 0.97), smoothstep(0.35, 0.6, n1)); }
	if (r == 19) { c = mix(vec3(0.86, 0.86, 0.95), vec3(0.95, 0.92, 0.92), smoothstep(0.35, 0.6, n1)); }
	if (r == 20) { c = mix(vec3(0.66, 0.66, 0.72), vec3(0.84, 0.83, 0.84), n1 * 0.6 + n2 * 0.4); }
	// Relief: bare rock, then snow.
	if (r < 19 && r != 11 && r != 10 && r != 15) {
		float up = l.h + (n2 - 0.5) * 3.0;
		c = mix(c, mix(vec3(0.55, 0.53, 0.55), vec3(0.68, 0.65, 0.62), n2), smoothstep(5.0, 9.0, l.peak + (n2 - 0.5) * 4.0));
		c = mix(c, vec3(0.97, 0.98, 1.0), smoothstep(17.0, 20.0, up) * smoothstep(4.0, 8.0, l.peak));
	}
	return c;
}
vec3 beach(int r) { return (r == 16 || r == 17) ? vec3(0.86, 0.94, 0.98) : (r == 15 ? vec3(0.36, 0.34, 0.37) : vec3(0.93, 0.85, 0.64)); }
float is(int r, int a, int b) { return (r == a || r == b) ? 1.0 : 0.0; }
void fragment() {
	vec2 p = to_km((origin + FRAGCOORD.xy) / full);
	Land l = survey(p);
	int r = l.region;
	int o = l.other;
	float n1 = fbm(p / 2.4 + 9.0, 4096.0, 4);
	float n2 = fbm(p / 0.5 + 70.0, 4096.0, 4);
	vec3 c = country(r, l, p, n1, n2);
	if (l.mine < 0.995) { c = mix(country(o, l, p, n1, n2), c, l.mine); }
	float cold = mix(is(o, 16, 17), is(r, 16, 17), l.mine);
	float high = mix(is(o, 19, 20), is(r, 19, 20), l.mine);
	float cloudy = mix(is(o, 19, 19), is(r, 19, 19), l.mine);
	float reef = mix(is(o, 18, 18), is(r, 18, 18), l.mine);
	float dry = mix(is(o, 11, 15), is(r, 11, 15), l.mine);
	// The shore, the sea.
	c = mix(c, mix(beach(o), beach(r), l.mine), smoothstep(0.30, 0.10, l.shore + (n2 - 0.5) * 0.15) * (1.0 - high));
	float sea = smoothstep(0.02, -0.02, l.shore);
	sea = max(sea, smoothstep(0.35, 0.65, reef));
	if (sea > 0.0) {
		float deep = -l.shore + (fbm(p / 3.0 + 500.0, 4096.0, 4) - 0.5) * 1.6;
		vec3 w = mix(vec3(0.55, 0.84, 0.82), vec3(0.30, 0.66, 0.76), smoothstep(0.1, 1.2, deep));
		w = mix(w, vec3(0.16, 0.47, 0.66), smoothstep(0.9, 3.4, deep));
		w = mix(w, vec3(0.10, 0.36, 0.57), smoothstep(3.0, 9.0, deep));
		w = mix(w, vec3(0.62, 0.83, 0.90), 0.45 * cold * smoothstep(2.4, 0.2, deep));
		if (reef > 0.0) { // coral gardens seen through the water
			float g = fbm(p / 0.7 + 11.0, 4096.0, 4);
			vec3 co = mix(vec3(0.62, 0.88, 0.80), vec3(0.93, 0.88, 0.68), smoothstep(0.42, 0.55, n1));
			co = mix(co, h21(floor(p * 2.0)) > 0.5 ? vec3(0.93, 0.52, 0.50) : vec3(0.70, 0.46, 0.72), smoothstep(0.58, 0.64, g) * 0.75);
			float over = smoothstep(0.9, -1.0, l.shore);
			w = mix(w, mix(co, vec3(0.35, 0.74, 0.80), 0.30), (1.0 - over) * smoothstep(0.2, 0.8, reef));
		}
		// Little painted waves, and the surf's double line.
		vec2 g = vec2(p.x / 1.5, p.y / 0.62); g.x += floor(g.y) * 0.5;
		vec2 id = floor(g); vec2 f = fract(g) - 0.5;
		vec2 rim = (origin + FRAGCOORD.xy) / full;
		if (h21(id + 3.0) > 0.60 && deep > 1.0 && min(min(rim.x, 1.0 - rim.x), min(rim.y, 1.0 - rim.y)) > 0.012) {
			f += (vec2(h21(id), h21(id + 7.0)) - 0.5) * 0.35;
			float arc = abs(f.y * 0.62 - 0.08 * cos(f.x * 13.0));
			w = mix(w, vec3(0.62, 0.86, 0.92), smoothstep(0.034, 0.012, arc) * smoothstep(0.24, 0.16, abs(f.x)) * 0.6);
		}
		if (high < 0.5 && reef < 0.5) {
			w = mix(w, vec3(0.96, 0.99, 0.98), smoothstep(0.09, 0.03, abs(l.shore + 0.05)) * 0.9);
			w = mix(w, vec3(0.88, 0.97, 0.96), smoothstep(0.05, 0.02, abs(l.shore + 0.36 + (n2 - 0.5) * 0.2)) * 0.6);
		}
		c = mix(c, w, sea);
	}
	// Rivers, from their springs to the sea, a pale bank on each side.
	if (sea < 0.5 && dry < 0.5 && high < 0.5) {
		c = mix(c, mix(c, vec3(0.93, 0.88, 0.66), 0.6), smoothstep(0.10, 0.05, l.river));
		vec3 stream = mix(vec3(0.36, 0.70, 0.80), vec3(0.62, 0.87, 0.90), smoothstep(-0.02, -0.10, l.river) * 0.4);
		c = mix(c, stream, smoothstep(0.035, 0.0, l.river));
	}
	// Roads.
	float line = l.road;
	vec3 edge = c * mix(0.58, 0.80, max(cold, cloudy));
	c = mix(c, edge, smoothstep(0.170, 0.135, line));
	c = mix(c, mix(vec3(0.99, 0.94, 0.80), vec3(0.95, 0.76, 0.52), max(cold, cloudy)), smoothstep(0.118, 0.092, line));
	COLOR = vec4(c, 1.0);
}
