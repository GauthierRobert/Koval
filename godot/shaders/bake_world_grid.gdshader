// The diorama's heights, packed in 8 bits a channel: rg height (0..64), b road (0..8 km) or sea,
// a region.
shader_type canvas_item;
render_mode unshaded, blend_disabled;
#include "bake_world.gdshaderinc"
void fragment() {
	Land l = survey(to_km((origin + FRAGCOORD.xy) / full));
	float h = clamp(l.h / 64.0, 0.0, 1.0) * 65535.0;
	COLOR = vec4(floor(h / 256.0) / 255.0, mod(floor(h), 256.0) / 255.0, l.shore < 0.1 ? 0.0 : clamp(min(l.road, max(l.river, 0.0) + 0.05) / 8.0, 0.004, 1.0), (float(l.region) + 1.0) * 8.0 / 255.0);
}
