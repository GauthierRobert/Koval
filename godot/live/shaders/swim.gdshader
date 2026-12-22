// Bodies that swim in the air: a wave runs from head (-Z) to tail (+Z). Lit like the land, with a
// light of their own (`own`). Several in one drawing: each keeps its own time (INSTANCE_CUSTOM.x).
shader_type spatial;
render_mode unshaded, cull_disabled;
#include "country.gdshaderinc"
uniform float beat = 1.0;
uniform float bend = 0.1;     // metres at the tail
uniform float long = 10.0;    // head to tail
uniform float upright = 0.0;  // 1: the tail beats up and down (whales), 0: side to side (fish)
uniform float own = 0.0;
uniform float shown = 1.0;    // melts into the haze at either end of the visit
varying vec3 wp;
varying vec3 nn;
varying vec3 tone;
void vertex() {
	vec3 p = VERTEX;
	float t = clamp(p.z / long + 0.5, 0.0, 1.0);
	float w = sin(TIME * beat - t * 3.6 + INSTANCE_CUSTOM.x * 6.28) * bend * t * t + sin(TIME * beat * 0.5 + INSTANCE_CUSTOM.x * 9.0) * bend * 0.10;
	float fin = smoothstep(0.16, 0.42, abs(p.x) / long) * sin(TIME * beat * 0.8 - 0.9 + INSTANCE_CUSTOM.x * 6.28) * long * 0.05;
	p += mix(vec3(w, 0.0, 0.0), vec3(0.0, w + fin, 0.0), upright);
	VERTEX = p;
	wp = (MODEL_MATRIX * vec4(p, 1.0)).xyz;
	nn = normalize(mat3(MODEL_MATRIX) * NORMAL);
	tone = COLOR.rgb;
}
void fragment() {
	vec3 n = normalize(nn);
	vec3 eye = normalize(CAMERA_POSITION_WORLD - wp);
	float k = smoothstep(-0.03, 0.07, dot(n, SUN));
	float rim = pow(1.0 - abs(dot(n, eye)), 2.0);
	vec3 o = lit(tone, k) + tone * vec3(0.12, 0.15, 0.20) * max(n.y, 0.0) + sun_colour * rim * 0.10;
	o = mix(o, tone * (0.72 + rim * 0.75), own);
	vec3 seen = air(o, wp, CAMERA_POSITION_WORLD);
	ALBEDO = film(mix(haze_far, seen, shown));
}
