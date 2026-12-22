// The outline alone, blended over what is behind: no pixel jumps from sky to needle.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled, blend_mix, depth_draw_never;
#define CUT(a) float e = a; if (e >= 0.9 || e < 0.04) { discard; } ALPHA = e;
#define HEART discard;
#include "bough.gdshaderinc"
