// A round window on the valley's plan (baked/plan.bin), north up, centred on the rider.
shader_type canvas_item;
uniform sampler2D plan : filter_linear, repeat_disable;
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable;
uniform vec2 centre; // metres
uniform float reach = 130.0; // metres from the centre to the rim
void fragment() {
	vec2 c = (UV - 0.5) * 2.0;
	float l = length(c);
	vec2 at = (centre + c * reach) / 1200.0 + 0.5;
	vec3 m = texture(plan, at).rgb;
	m = mix(m, vec3(1.0, 0.98, 0.92), 0.08);
	float rim = texture(noise_tex, vec2(atan(c.y, c.x) / 6.2831853 * 2.0, 0.3)).r;
	m *= 1.0 - 0.35 * smoothstep(0.80, 0.98, l);
	COLOR = vec4(m, smoothstep(1.0, 0.98, l + (rim - 0.5) * 0.03) * COLOR.a);
}
