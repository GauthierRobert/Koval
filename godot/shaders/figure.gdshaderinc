// What the riders' skin, line and shadow share: cloth and hair that travel in the wind.
// UV: x shade of the figure's own folds, y how loose; UV2.x: 0 cloth, 0.5 skin, 1 hair and straw.
uniform float gale = 1.0; // the wind of the ride
void flutter(inout vec3 v, inout vec3 n, float loose, mat4 m, float t) {
	if (loose < 0.01) { return; }
	vec3 o = transpose(mat3(m)) * (v - m[3].xyz);
	float a = t * 8.5 - o.z * 13.0 + o.x * 5.0 + o.y * 4.0;
	float b = t * 6.1 - o.z * 9.0 + o.y * 7.0 + 1.3;
	float k = loose * loose * gale;
	vec3 x = normalize(m[0].xyz);
	vec3 y = normalize(m[1].xyz);
	v += (x * sin(b) * 0.045 + y * (sin(a) * 0.034 + sin(a * 0.43 + 1.0) * 0.022)) * k;
	n = normalize(n + (x * cos(b) * 0.40 + y * cos(a) * 0.45) * loose * gale * 0.8);
}
