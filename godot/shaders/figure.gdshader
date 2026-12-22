// The riders, as drawn on celluloid: flat colour in two tones with a clean edge, the shade
// falling where the folds say, a third tone deep in them, a glint on hair and on the sunny rim.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#include "res://live/shaders/country.gdshaderinc"
#include "figure.gdshaderinc"
uniform float figure_light = 1.0;
varying vec3 wp;
varying vec3 nn;
varying float sun; // out of the clouds' shadow
void vertex() {
	vec3 n = NORMAL;
	flutter(VERTEX, n, UV.y, MODEL_MATRIX, TIME);
	wp = VERTEX;
	nn = n;
	sun = cloud_light(MODEL_MATRIX[3].xz, TIME) * figure_light;
}
void fragment() {
	vec3 n = normalize(nn);
	vec3 eye = normalize(CAMERA_POSITION_WORLD - wp);
	float d = dot(n, SUN);
	float fold = UV.x;
	float skin = 1.0 - min(abs(UV2.x - 0.5) * 2.0, 1.0);
	float hair = smoothstep(0.75, 1.0, UV2.x);
	float e = d - 0.10 - 1.15 * max(fold - 0.24, 0.0);
	float w = max(fwidth(e) * 0.8, 0.022);
	float k = smoothstep(-w, w, e) * sun;
	vec3 c = COLOR.rgb;
	vec3 sunny = lit(c, 1.0);
	// Shade keeps its colour: cool on cloth, warm on skin, lit a little by the sky above.
	vec3 shady = lit(c, 0.0) * mix(vec3(1.22, 1.16, 1.12), vec3(1.62, 1.16, 0.98), skin);
	float top = n.y * 0.8 + d * 0.35 - 0.7 * fold;
	shady *= mix(0.84, 1.10, smoothstep(0.06 - w * 2.0, 0.06 + w * 2.0, top)); // where the sky reaches
	shady *= mix(1.0, 0.70, smoothstep(0.50, 0.58, fold));
	float half_tone = smoothstep(0.60 - w, 0.60 + w, d - 0.75 * fold);
	sunny *= mix(vec3(0.80, 0.795, 0.83), vec3(0.97), mix(half_tone, 1.0, skin * 0.5));
	float rim = 1.0 - max(dot(n, eye), 0.0);
	vec3 o = mix(shady, sunny, k);
	o += c * sun_colour * vec3(0.42, 0.38, 0.28) * smoothstep(0.62, 0.70, rim) * smoothstep(0.0, 0.25, d) * sun * (1.0 - fold);
	float glint = smoothstep(0.80, 0.84, dot(n, normalize(SUN + eye + vec3(0.0, 0.35, 0.0))) - 0.35 * fold);
	o += (c * 0.55 + 0.025) * sun_colour * glint * hair * sun;
	ALBEDO = film(air(o, wp, CAMERA_POSITION_WORLD));
}
