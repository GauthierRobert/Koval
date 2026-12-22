// The Compatibility renderer (the web one) hands unshaded materials their pictures as stored and
// writes their colour as given; the others decode and encode sRGB. Light is computed in linear
// space in both: pictures go through from_picture, final colours through to_screen.
#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
vec3 from_picture(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
vec3 to_screen(vec3 c) { return pow(max(c, vec3(0.0)), vec3(0.4545)); }
#else
vec3 from_picture(vec3 c) { return c; }
vec3 to_screen(vec3 c) { return c; }
#endif
