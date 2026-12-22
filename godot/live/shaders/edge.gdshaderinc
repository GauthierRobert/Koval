// The edge of what is cut out of a picture, a pixel wide at any distance. Mipmaps wash a cut-out
// thin and make it blink: what they take is given back as the picture shrinks.
float edge(float a, vec2 texel) {
	vec2 dx = dFdx(texel);
	vec2 dy = dFdy(texel);
	float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
	a *= 1.0 + mip * 0.14;
	return clamp((a - 0.42) / max(fwidth(a), 0.0001) + 0.5, 0.0, 1.0);
}
