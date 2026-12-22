// The solid part; the fringe (bough_edge) softens its outline.
shader_type spatial;
render_mode unshaded, world_vertex_coords, cull_disabled;
#define CUT(a) if (a < 0.9) { discard; }
#define HEART
#include "bough.gdshaderinc"
