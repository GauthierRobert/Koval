/**
 * GLSL of the WebGL2 prototype (see gl-renderer.ts). Two stages:
 *
 * 1. The scene, drawn flat into three targets at once:
 *    - albedo: the colour of everything (rgb) and how much it is in shade (a);
 *    - aux: which object each pixel belongs to (two bytes) and its inverse depth (two bytes);
 *    - ink: pencil marks the scene draws itself (grass tufts, furrows, ripples, joints,
 *      cobbles, birds) in r, and the direction hatching should take there in g.
 *    No outlines, no paper: plain washes of colour and a few pencil marks.
 * 2. One style pass over the whole picture: ink where objects, depth or colour break, and
 *    the scene's own pencil marks, all in the same wandering hand; the wash pooled at the
 *    edges of each colour and granulated by the paper; hatching in shade; paper.
 *
 * Every pixel of every drawing goes through the same pass, so the line weight, the wobble and
 * the paper are the same on the road, the hedges, the hills and the riders.
 */
import { ISLES, ISLE_BOX, ISLE_FALL_X } from './gl-anime-paint';
import { BANDS_GLSL, HASH_GLSL, PALETTE_GLSL } from './gl-landscape';
import { RIDGE_GLSL } from './gl-panorama';
import { PLACES_GLSL } from './gl-places';

/** Where a point of the road-relative world lands, the exact maths of `placeOnRoad`. */
const PROJECT = /* glsl */ `
uniform vec2 uFocal;        // 2F/W, 2F/H
uniform float uHorizonOff;  // 1 - 2 * horizon share
uniform float uRiderD;      // ride distance of the rider, from the course origin
uniform float uRiderLat;    // the road's sideways drift under the rider
uniform float uHeadCam;     // the road's heading under the camera
uniform float uCamD;        // ride distance of the camera, from the course origin
uniform float uCamY;        // camera height over the datum, drawn metres
uniform vec2 uDepth;        // clip-space depth: a * z + b
uniform vec2 uFlatten;      // the land sinks to the datum between these distances
const float RELIEF = 1.5;

/**
 * Share of its height the land keeps at distance z: far off it settles to the datum, so the
 * ranges of the panorama (and their landmark) stand over it, as in the canvas renderer.
 */
float landShare(float d) { return 1.0 - smoothstep(uFlatten.x, uFlatten.y, d - uCamD); }

vec4 project(float d, float roadLat, float elev, float lateral, float up, out vec3 view) {
  float X = roadLat - uRiderLat - uHeadCam * (d - uRiderD) + lateral;
  float Y = elev * RELIEF + up - uCamY;
  float Z = d - uCamD;
  view = vec3(X, Y, Z);
  return vec4(X * uFocal.x, Y * uFocal.y + uHorizonOff * Z, uDepth.x * Z + uDepth.y, Z);
}
`;

/** Id and inverse depth packed into the aux target (RGBA8). */
const AUX = /* glsl */ `
vec4 aux(float id, float z) {
  float inv = clamp(0.3 / max(z, 0.3), 0.0, 1.0);
  float hi = floor(inv * 255.0) / 255.0;
  float lo = fract(inv * 255.0);
  return vec4(mod(id, 256.0) / 255.0, floor(id / 256.0) / 255.0, hi, lo);
}
`;

const NOISE = /* glsl */ `
float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fhash(i), fhash(i + vec2(1, 0)), f.x), mix(fhash(i + vec2(0, 1)), fhash(i + vec2(1, 1)), f.x), f.y);
}
/** A hash of a ground coordinate, without the sine (stays random on large coordinates). */
float hashH(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noiseH(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hashH(i), hashH(i + vec2(1, 0)), f.x), mix(hashH(i + vec2(0, 1)), hashH(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
`;

/** Lines and stripes from a continuous coordinate, anti-aliased, faded below a pixel. */
const LINES = /* glsl */ `
/** 1 on a line of half-width w around x = 0. */
float lineAt(float x, float w) {
  float aa = fwidth(x);
  return (1.0 - smoothstep(w - aa, w + aa, abs(x))) * clamp(w / max(aa, 1e-4), 0.0, 1.0);
}
/**
 * A wheel's rut across a track, x metres from its middle, w its half-width: deepest in the
 * middle and shading softly out to its lips (no ruled edge), its lips ragged by 'rag' (0..1).
 */
float rutAt(float x, float w, float rag) {
  float t = abs(x) / max(w, 1e-3) + 0.35 * (rag - 0.5);
  return 1.0 - smoothstep(0.15, 1.0, t);
}
/** Lines of half-width w (in periods) every period of t: t continuous, never a fract. */
float everyLine(float t, float w) {
  float aa = fwidth(t);
  float x = abs(fract(t + 0.5) - 0.5);
  return (1.0 - smoothstep(w - aa, w + aa, x)) * clamp(w / max(aa, 1e-4), 0.0, 1.0);
}
/** A pencil line about px scene pixels wide along x = 0, whatever the distance. */
float pxLine(float x, float px) {
  return 1.0 - smoothstep(px * 0.5, px, abs(x) / max(fwidth(x), 1e-5));
}
/** Pencil lines px wide every period of x (joints, courses, planks). */
float pxEvery(float x, float period, float px) {
  return pxLine((fract(x / period + 0.5) - 0.5) * period, px);
}
/** Alternating stripes of period p along x (0 or 1), fading to 0.5 when finer than a pixel. */
float stripes(float x, float p) {
  float t = x / p;
  float aa = fwidth(t);
  float s = smoothstep(0.5 - aa, 0.5 + aa, fract(t)) - smoothstep(1.0 - aa, 1.0, fract(t));
  return mix(s, 0.5, clamp(aa * 2.0, 0.0, 1.0));
}
`;

/** Light, shade and hatching direction from the slope of what is drawn. */
const SHADE = /* glsl */ `
uniform vec3 uLight;
/** x: how lit (1 = flat ground in the sun), y: hatching direction (share of half a turn). */
vec2 shadeN(vec3 n, vec3 view) {
  n = normalize(n);
  // The face's side turned to the lens (a wall's normal is level: its up-sign is only noise).
  if (dot(n, view) > 0.0) n = -n;
  float lit = dot(n, uLight) / uLight.y;
  // Hatching runs down the slope: leaning one way on faces turned left, the other way right.
  float dir = 0.5 + clamp(-n.x * 0.7, -0.32, 0.32);
  return vec2(lit, dir);
}
vec2 shadeOf(vec3 view) { return shadeN(cross(dFdx(view), dFdy(view)), view); }
`;

export const GROUND_VS = /* glsl */ `#version 300 es
precision highp float;
${PROJECT}
layout(location = 0) in vec4 aA; // d, road drift, road elevation, lateral
layout(location = 1) in vec4 aB; // land height, look, terrain, distance over the land across
layout(location = 2) in vec4 aC; // road drift and elevation per metre, land slope along, across
out vec3 vView;
out vec3 vNormal; // the land's normal in view space, smooth across the facets
out vec3 vTa;     // the land's tangents in view space, per metre along and across (smooth too)
out vec3 vTl;
out float vD;
out float vLat;
out float vH;
out float vArc;   // distance from the road's middle over the land, up and down its slopes
out float vArcK;  // ...per metre of lateral, here (1 on the level)
flat out int vLook;
flat out int vTerrain;
void main() {
  float share = landShare(aA.x);
  gl_Position = project(aA.x, aA.y, aA.z, aA.w, aB.x * share, vView);
  // (two points a metre off, along and across, give the surface's tangents)
  vec3 va;
  vec3 vl;
  project(aA.x + 1.0, aA.y + aC.x, aA.z + aC.y, aA.w, (aB.x + aC.z) * share, va);
  project(aA.x, aA.y, aA.z, aA.w + 1.0, (aB.x + aC.w) * share, vl);
  vTa = va - vView;
  vTl = vl - vView;
  vNormal = cross(vTa, vTl);
  vD = aA.x;
  vLat = aA.w;
  vH = aB.x;
  vArc = aB.w;
  vArcK = sqrt(1.0 + aC.w * aC.w);
  vLook = int(aB.y + 0.5);
  vTerrain = int(aB.z + 0.5);
}
`;

/**
 * The ground: the road and its surface, markings, shoulders, verges and their flowers, the
 * fields (laid out as gl-landscape's bands, so the hedges stand on their edges), rows,
 * furrows, water, slopes, rock and snow, cloud shadows, all from the place (ride distance,
 * lateral) and the look's palette.
 */
export const GROUND_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${AUX}
${HASH_GLSL}
${BANDS_GLSL}
${PALETTE_GLSL}
${NOISE}
${LINES}
${SHADE}
${PLACES_GLSL}
uniform sampler2D uPalette;      // RGBA8, one row per look (PAL in gl-landscape)
uniform highp sampler2D uParams; // RGBA32F, one row per look
uniform float uOrigin;
uniform float uDrawM;
uniform float uTime;
uniform float uSunny;            // 0 under a grey sky: no cloud shadows
uniform vec4 uSeaTint;          // the hour's sky in the water (rgb), how much (a: warm skies only)
uniform vec4 uCobbles[4];        // cobbled stretches, ride distance from the origin: (a, b, a, b)
uniform vec4 uRiverA[4];         // rivers (gl-places): middle, half-width, amplitude, wavenumber
uniform vec4 uRiverB[4];         // phase, depth, canal, dry (half-width < 0: none)
uniform vec4 uTownA[4];          // towns: from, to (from the origin), house fronts, depth
uniform vec4 uTownB[4];          // the square: middle, side, half-length, depth
uniform float uAnime;            // 1: the painted anime look (preview)
uniform sampler2D uMeadow;       // anime: painted grass blades (gl-anime-paint), R value, G warmth
in vec3 vView;
in vec3 vNormal;
in vec3 vTa;
in vec3 vTl;
in float vD;
in float vLat;
in float vH;
in float vArc;
in float vArcK;
flat in int vLook;
flat in int vTerrain;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;
layout(location = 2) out vec4 oInk;

const float ROAD_HALF = 2.6;
const float VERGE_END = 5.0;

vec3 pal(int i) { return texelFetch(uPalette, ivec2(i, vLook), 0).rgb; }
vec4 par(int i) { return texelFetch(uParams, ivec2(i, vLook), 0); }

/**
 * Anime look: brush strokes laid on the land at a steady size on the screen (about 30 px
 * across, 9 deep), however far the ground: each axis takes the octave of world-space noise
 * whose cell matches its pixel footprint, the two nearest blended, as a mipmap would. So the
 * meadow near the lens is not a few smeared blobs, nor the far one a grey shimmer: it is
 * painted all over with strokes of one brush, getting no smaller than the brush.
 */
float strokes(vec2 w, vec2 px, float seed) {
  w.x = mod(w.x, 2048.0);
  vec2 fw = max(fwidth(w), vec2(1e-5));
  vec2 lv = log2(fw * px);
  vec2 l0 = floor(lv);
  vec2 t = smoothstep(0.0, 1.0, lv - l0);
  vec2 c0 = exp2(l0);
  vec2 c1 = c0 * 2.0;
  float a = noise(w / c0 + seed);
  float b = noise(w / vec2(c1.x, c0.y) + seed + 3.1);
  float c = noise(w / vec2(c0.x, c1.y) + seed + 7.7);
  float d = noise(w / c1 + seed + 11.3);
  float v = mix(mix(a, b, t.x), mix(c, d, t.x), t.y) - 0.5;
  // (two noises blended are calmer than one: give the contrast back)
  vec2 k = sqrt((1.0 - t) * (1.0 - t) + t * t);
  return 0.5 + v / (k.x * k.y);
}

/**
 * Dabs of paint no smaller than minCell (metres) nor than a few pixels: each axis at the octave
 * its footprint fw asks for, the two nearest blended (as strokes(), from a given footprint).
 */
float dabsLod(vec2 w, vec2 fw, float minCell, float seed) {
  vec2 lv = log2(max(fw * 3.0, vec2(minCell)));
  vec2 l0 = floor(lv);
  vec2 t = smoothstep(0.0, 1.0, lv - l0);
  vec2 c0 = exp2(l0);
  vec2 c1 = c0 * 2.0;
  float a = noiseH(w / c0 + seed);
  float b = noiseH(w / vec2(c1.x, c0.y) + seed + 3.1);
  float c = noiseH(w / vec2(c0.x, c1.y) + seed + 7.7);
  float d = noiseH(w / c1 + seed + 11.3);
  float v = mix(mix(a, b, t.x), mix(c, d, t.x), t.y) - 0.5;
  vec2 k = sqrt((1.0 - t) * (1.0 - t) + t * t);
  return 0.5 + v / (k.x * k.y);
}

/** A wildflower in a grid of cells: its cover and which flower it is. */
vec2 flowerAt(vec2 q, float seed, float density) {
  vec2 c = floor(q);
  float h = fhash(c + seed);
  if (h > density) return vec2(0.0);
  vec2 at = vec2(fhash(c + seed + 3.0), fhash(c + seed + 5.0)) * 0.5 + 0.25;
  vec2 d = (fract(q) - at) * vec2(1.0, 1.25);
  float r = length(d);
  float size = 0.17 + 0.1 * fhash(c + seed + 9.0);
  return vec2(1.0 - smoothstep(size - 0.07, size + 0.05, r), fhash(c + seed + 13.0));
}

/**
 * Wildflowers at a steady size on the screen (about 7 by 8 px, never smaller than 9 cm), like
 * strokes(): each axis at the octave its footprint asks for, the nearest two blended. fw is
 * the world size of a pixel (across, away). Returns the flower's cover and its kind.
 */
vec2 flowersLod(vec2 g, vec2 fw, float seed, float density) {
  vec2 lv = log2(max(fw * vec2(7.0, 8.0), vec2(0.09, 0.09)));
  vec2 l0 = floor(lv);
  vec2 t = smoothstep(0.2, 0.8, lv - l0);
  vec2 c0 = exp2(l0);
  vec2 c1 = c0 * 2.0;
  vec2 a = flowerAt(g / c0, seed, density);
  vec2 b = flowerAt(g / vec2(c1.x, c0.y), seed + 3.1, density);
  vec2 c = flowerAt(g / vec2(c0.x, c1.y), seed + 7.7, density);
  vec2 d = flowerAt(g / c1, seed + 11.3, density);
  float m = mix(mix(a.x, b.x, t.x), mix(c.x, d.x, t.x), t.y);
  // (the kind from whichever is most present: kinds do not blend)
  vec2 best = a;
  if (b.x * (t.x) > best.x * (1.0 - t.x)) best = b;
  if (c.x * t.y > best.x * (1.0 - t.y)) best = c;
  if (d.x * t.x * t.y > best.x * 0.25) best = d;
  return vec2(m, best.y);
}

/**
 * Anime water: a deep clear blue, lighter toward the far shore where it takes the sky, with
 * the white heaps of the clouds lying in it, stretched by the distance.
 */
// (off: metres out from the near bank, large for a river seen across)
vec3 animeWater(vec3 col, vec2 w, float z, float off) {
  float fr = smoothstep(4.0, 320.0, z);
  // (the water holds the hour's sky: its blues lean to the sky's own colour, so at dusk the
  // sea is mauve and rose, not a midday blue under a pink sky)
  vec3 deep = mix(col * 0.5, vec3(0.06, 0.27, 0.62), 0.7);
  // The shallows along the bank: the water's own colour, clear and bright over the sand,
  // deepening in a wavering line a few metres out.
  vec3 shallow = mix(col, vec3(0.26, 0.74, 0.76), 0.4) * 1.06;
  deep = mix(shallow, deep, smoothstep(0.6, 5.0 + 5.0 * noise(vec2(w.x / 17.0, 2.0)), off));
  vec3 farB = vec3(0.42, 0.63, 0.88);
  vec3 c = mix(deep, farB, fr * 0.85);
  float cl = fbm(w / vec2(70.0, 26.0) + vec2(-uTime * 0.02, 0.0) + 17.0);
  // (the clouds' reflections few and soft-edged, as few as the clouds in the sky: a wide pale
  // sheet over most of the sea read as ice, its narrow edge drawn in steps)
  float cloudIn = smoothstep(0.58, 0.7, cl + (noise(w / vec2(9.0, 3.0)) - 0.5) * 0.12);
  c = mix(c, vec3(0.86, 0.91, 0.98), cloudIn * (0.5 - 0.2 * fr));
  // Ripples: thin lighter streaks across, where the water takes the sky.
  float rip = noise(vec2(w.x / 1.4, w.y / 9.0) + 5.0);
  c = mix(c, vec3(0.62, 0.8, 0.96), smoothstep(0.66, 0.72, rip) * 0.5 * (1.0 - cloudIn));
  // The sun's glitter: sparks winking on the ripples, here and gone.
  // (on the crests of the ripples only, in clusters that come and go with the swell)
  float spark = step(0.93, fhash(floor(w / vec2(0.45, 0.16)) + floor(uTime * 4.0) * 0.37))
    * smoothstep(0.6, 0.66, rip) * smoothstep(0.45, 0.6, noise(w / vec2(9.0, 4.0) + vec2(uTime * 0.15, 0.0)));
  c = mix(c, vec3(1.0, 0.97, 0.86), spark * uSunny * (1.0 - smoothstep(20.0, 90.0, z)) * 0.85);
  // (only under a warm sky: a midday blue keeps the sea's own deep blues)
  c = mix(c, uSeaTint.rgb * (dot(c, vec3(0.3, 0.59, 0.11)) * 1.75), uSeaTint.a);
  return c;
}

/**
 * The painted meadow (gl-anime-paint) laid on the ground at a steady size on the screen: each
 * axis takes the scale at which a texel is about a pixel (never smaller than a few
 * millimetres, so the grass at the lens grows), the nearest two blended, anchored to the
 * ground so it stays put as the rider moves. The blades stand up on the screen everywhere.
 * The wind sways them sideways in gusts.
 */
vec2 meadowAt(vec2 q, vec2 lvl, vec2 fw) {
  vec2 cs = exp2(lvl) * 512.0;
  // (each scale its own place on the tile, so a scale looks the same whichever pair it is in)
  vec2 off = fract(lvl * vec2(0.618, 0.382));
  float lod = max(0.0, log2(max(fw.x * 512.0 / cs.x, fw.y * 512.0 / cs.y)) + 0.4);
  return textureLod(uMeadow, q / cs + off, lod).rg;
}
// (the ground's change per pixel across and up the screen, taken in main where every pixel
// runs alike: the blades are stood up on the screen from it)
vec2 gDx = vec2(0.0);
vec2 gDy = vec2(1.0);
/**
 * The ground's change (lateral, along) per pixel across and up the screen, from the smooth
 * surface: the pixel's ray met with the plane of the interpolated normal, the step split along
 * the interpolated tangents. Not dFdx of the interpolated coordinates: those are constant over
 * each facet of the ground's mesh and jump at its rows, which changed the meadow's scale and
 * lean along straight lines across the screen.
 */
void groundSteps(out vec2 dx, out vec2 dy) {
  vec3 p = vView;
  vec3 r = p / p.z;
  vec3 n = normalize(vNormal);
  // (one pixel's turn of the ray: the ray's slope is linear on the screen, on any facet)
  vec3 rx = vec3(dFdx(r.x), 0.0, 0.0);
  vec3 ry = vec3(0.0, dFdy(r.y), 0.0);
  float nr = dot(n, r);
  nr = (nr < 0.0 ? -1.0 : 1.0) * max(abs(nr), 1e-4);
  vec3 px = p.z * (rx - r * dot(n, rx) / nr);
  vec3 py = p.z * (ry - r * dot(n, ry) / nr);
  float aa = dot(vTa, vTa);
  float ab = dot(vTa, vTl);
  float bb = dot(vTl, vTl);
  float det = max(aa * bb - ab * ab, 1e-8);
  vec2 ux = vec2(dot(vTa, px), dot(vTl, px));
  vec2 uy = vec2(dot(vTa, py), dot(vTl, py));
  dx = vec2(aa * ux.y - ab * ux.x, bb * ux.x - ab * ux.y) / det;
  dy = vec2(aa * uy.y - ab * uy.x, bb * uy.x - ab * uy.y) / det;
}
vec2 meadowSheared(vec2 g, float k, float sway) {
  // Sheared so that the tile's blades run along the ground's line that stands upright on the
  // screen here (k: lateral metres per metre away), not along the road's lines, which fan out
  // toward the horizon and would lay the grass of the side fields down in diagonal streaks.
  vec2 dx = vec2(gDx.x - k * gDx.y, gDx.y);
  vec2 dy = vec2(gDy.x - k * gDy.y, gDy.y);
  vec2 fw = max(abs(dx) + abs(dy), vec2(1e-5));
  vec2 lv = log2(max(fw * vec2(1.7, 1.5), vec2(0.0035, 0.003)));
  vec2 l0 = floor(lv);
  vec2 t = smoothstep(0.25, 0.75, lv - l0);
  // (the tile's top is away from the lens: v runs against the distance)
  // (the sway scaled by the continuous level, not its floor: a floor would jump at each level's
  // edge and slide the blades sideways there, a seam across the meadow every few metres)
  vec2 q = vec2(g.x - k * g.y + sway * exp2(lv.x), -g.y);
  vec2 a = meadowAt(q, l0, fw);
  vec2 b = meadowAt(q, l0 + vec2(1.0, 0.0), fw);
  vec2 c = meadowAt(q, l0 + vec2(0.0, 1.0), fw);
  vec2 d = meadowAt(q, l0 + 1.0, fw);
  return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
}
vec2 meadowPaint(vec2 g, vec2 fw, float sway) {
  // The upright line's slope, in steps of 1/16 (each step anchored to the ground, the two
  // nearest blended, so a patch of grass changes step softly as the rider nears it).
  // (from the ground, not the camera: the slope seen from the road some 20 m short of the
  // spot, farther for the far fields. Taken from the screen it changed as the rider moved,
  // each clump flipping to another step's grass in turn: dark patches sweeping over the
  // meadow at the rider's speed)
  float k = g.x / max(20.0, 1.3 * abs(g.x));
  float ks = clamp(k, -3.0, 3.0) * 16.0;
  float k0 = floor(ks);
  // (clump by clump, not a cross-fade: two leans blended read as wavy strands; the clumps'
  // edges wander, from a noise hashed without sine, which on the ground's large coordinates
  // repeats in strips and drew the clumps as rows of little rectangles)
  vec2 cg = g / vec2(0.35, 0.5);
  cg += (vec2(noiseH(cg * 0.45 + 3.0), noiseH(cg * 0.45 + 9.0)) - 0.5) * 1.6;
  float clump = noiseH(cg + 17.0) * 0.7 + noiseH(g / vec2(1.4, 2.0)) * 0.3;
  float kt = smoothstep(-0.06, 0.06, ks - k0 - clump);
  if (kt < 0.001) return meadowSheared(g, k0 / 16.0, sway);
  if (kt > 0.999) return meadowSheared(g, (k0 + 1.0) / 16.0, sway);
  return mix(meadowSheared(g, k0 / 16.0, sway), meadowSheared(g, (k0 + 1.0) / 16.0, sway), kt);
}

/**
 * No grass where there is no air: grey dust painted with craters, each a bowl shaded on the
 * side toward the sun (the light falls into it over the far rim), its rim catching the light.
 */
/**
 * The seabed: sand in ripples across the current, the light through the water dancing over
 * it in a net of caustics, sea grass in clumps swaying, shells near the lens.
 */
vec3 seabed(vec3 base, vec2 w, float z, float t) {
  float n0 = noise(w / vec2(14.0, 9.0));
  vec3 c = base * (0.94 + 0.1 * n0);
  float fine = 1.0 - smoothstep(15.0, 70.0, z);
  // (the ripples come and go in fields, their spacing drifting, never ruled stripes the whole
  // way: each crest lit warm, its trough a cool sea-green shade)
  float rip = sin((w.y * 1.3 + w.x * 0.35 + 2.5 * noise(w / 6.0) + 1.6 * n0) * 5.7);
  float ripK = smoothstep(0.25, 0.7, n0) * fine;
  c = mix(c, c * vec3(0.82, 0.92, 0.92), (1.0 - smoothstep(-0.6, 0.2, rip)) * 0.5 * ripK);
  c = mix(c, c * 1.08 + vec3(0.03, 0.025, 0.0), smoothstep(0.45, 0.95, rip) * 0.7 * ripK);
  vec2 cw = w / 3.0 + vec2(t * 0.25, t * 0.18);
  float net = 1.0 - smoothstep(0.0, 0.06, abs(noise(cw) - noise(cw * 1.7 + 11.0 - t * 0.2)));
  c += vec3(0.16, 0.2, 0.16) * net * (1.0 - smoothstep(30.0, 150.0, z));
  // (clumps a couple of metres across, ragged, combed by the swell: blades along the road)
  // (blades: strokes across the way, so they stand up the screen and sway with the swell, not
  // bands lying across it; each clump deep at its heart, its blades' tips lit at its edge)
  float blades = noise(vec2(w.x * 1.1, w.y * 7.0 + sin(t * 1.5 + w.x * 0.7) * 0.5));
  float clump = noise(w / vec2(3.2, 2.2) + 31.0) * 0.75 + noise(w / 0.7 + 5.0) * 0.25;
  float cv = clump + 0.22 * (blades - 0.5);
  float grassK = smoothstep(0.68, 0.71, cv);
  vec3 sea = mix(vec3(0.16, 0.36, 0.3), vec3(0.34, 0.56, 0.4), smoothstep(0.35, 0.75, blades));
  sea = mix(sea, vec3(0.62, 0.78, 0.46), (1.0 - smoothstep(0.71, 0.78, cv)) * smoothstep(0.45, 0.7, blades));
  c = mix(c, sea, grassK * 0.92);
  float h = fhash(floor(w / 0.35) + 13.0);
  vec2 f = fract(w / 0.35) - 0.5;
  float shell = step(0.985, h) * (1.0 - smoothstep(0.12, 0.18, length(f * vec2(1.0, 1.5))))
    * (1.0 - smoothstep(6.0, 25.0, z));
  return mix(c, h > 0.993 ? vec3(0.96, 0.72, 0.66) : vec3(0.97, 0.93, 0.84), shell);
}

/**
 * Desert sand: no grass, the field's own sand combed by the wind into ripples across it, each
 * crest lit warm on its sunward side, the trough behind it in a cool lilac shade; broad drifts
 * of paler and warmer sand under them. Near the lens only: farther the ripples are a shimmer.
 */
vec3 duneSand(vec3 base, vec2 w, float z) {
  vec3 c = base * (0.95 + 0.1 * noise(w / vec2(26.0, 15.0)));
  float fine = 1.0 - smoothstep(14.0, 70.0, z);
  float rip = sin((w.y * 1.05 + w.x * 0.28 + 2.2 * noise(w / 7.0)) * 4.4);
  c = mix(c, c * vec3(0.84, 0.82, 0.92), (1.0 - smoothstep(-0.7, 0.1, rip)) * 0.55 * fine);
  c = mix(c, c * 1.07 + vec3(0.03, 0.022, 0.0), smoothstep(0.55, 0.95, rip) * 0.7 * fine);
  return c;
}

vec3 moonDust(vec3 base, vec2 w, float z) {
  vec3 c = mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.25) * vec3(0.98, 0.98, 1.02);
  c *= 0.92 + 0.12 * noise(w / vec2(9.0, 5.0)) + 0.05 * noise(w / 0.6);
  float sunSide = 1.0; // (the drawings' light: from one side, always the same)
  for (int k = 0; k < 2; k++) {
    float cs = k == 0 ? 7.0 : 31.0;
    vec2 cell = floor(w / cs);
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 kc = cell + vec2(float(i), float(j));
        float h = fhash(kc + float(k) * 17.0);
        if (h > 0.35) continue;
        vec2 at = (kc + 0.5 + (vec2(fhash(kc + 3.1), fhash(kc + 7.7)) - 0.5) * 0.6) * cs;
        float r = cs * (0.12 + 0.25 * fhash(kc + 5.3));
        vec2 q = (w - at) / r;
        float d = length(q);
        if (d > 1.25) continue;
        float bowl = 1.0 - smoothstep(0.95, 1.0, d);
        float side = q.y * sunSide; // lateral, toward the sun's side
        // (painted in two values: the wall under the sun's side in a crisp crescent of cool
        // shade, the floor and the far wall lit; a bright lip on the far rim, a soft dark
        // ring of thrown-out dust round it)
        float crescent = 1.0 - smoothstep(0.96, 1.02, length(q - vec2(0.0, 0.42 * sunSide)));
        c = mix(c, c * vec3(1.04, 1.03, 1.0), bowl * 0.6);
        c = mix(c, c * vec3(0.5, 0.52, 0.7), bowl * crescent * 0.9);
        float rim = smoothstep(0.9, 0.98, d) * (1.0 - smoothstep(1.0, 1.08, d));
        c = mix(c, c * 1.2 + 0.05, rim * smoothstep(-0.2, 0.1, -side) * 0.85);
        float ejecta = smoothstep(1.05, 1.15, d) * (1.0 - smoothstep(1.15, 1.25, d));
        c *= 1.0 - 0.08 * ejecta;
      }
  }
  // Pebbles near the lens: a dark speck, its top catching the sun.
  float nearP = 1.0 - smoothstep(10.0, 35.0, z);
  if (nearP > 0.0) {
    vec2 pc = floor(w / 0.9);
    vec2 pq = (w - (pc + 0.5 + (vec2(fhash(pc + 1.3), fhash(pc + 4.1)) - 0.5) * 0.6) * 0.9) / (0.04 + 0.08 * fhash(pc + 2.7));
    float there = step(0.8, fhash(pc));
    float body = 1.0 - smoothstep(0.85, 1.0, length(pq));
    c = mix(c, c * 0.55, body * there * nearP);
    c = mix(c, c * 1.25 + 0.04, body * there * nearP * smoothstep(0.1, 0.6, -pq.y * sunSide - pq.x * 0.3));
  }
  return c;
}

// Old lava, cooled: dark basalt in crusted plates split by cracks, ropes of lava frozen on
// their tops, grey ash drifted between them; here and there a crack still glowing.
vec3 ashField(vec3 base, vec2 w, float z) {
  float l = dot(base, vec3(0.3, 0.59, 0.11));
  vec3 basalt = vec3(l) * vec3(0.46, 0.42, 0.47);
  vec3 ash = mix(vec3(l), base, 0.6) * 1.16;
  float drift = smoothstep(0.52, 0.66, noise(w / vec2(16.0, 7.0)) + 0.14 * noise(w / 2.3 + 5.0));
  vec3 c = mix(basalt, ash, drift);
  float fine = 1.0 - smoothstep(14.0, 90.0, z);
  c *= 0.88 + 0.16 * noise(w / vec2(5.0, 3.0) + 11.0) + 0.1 * (noise(w / 0.45) - 0.5) * fine;
  float cr = abs(noise(w / vec2(2.4, 1.5) + 9.0) - 0.5);
  float rock = 1.0 - drift;
  float crack = 1.0 - smoothstep(0.012, 0.03, cr);
  c *= 1.0 - 0.55 * crack * rock * fine;
  float rope = sin(w.x * 2.6 + 4.0 * noise(w / 3.0) + w.y * 0.7);
  c *= 1.0 + 0.18 * smoothstep(0.6, 1.0, rope) * rock * fine * (1.0 - crack);
  float hotZone = smoothstep(0.6, 0.72, noise(w / 27.0 + 4.0)) * rock;
  c = mix(c, vec3(0.62, 0.22, 0.1), (1.0 - smoothstep(0.0, 0.06, cr)) * hotZone * 0.35);
  c = mix(c, vec3(1.0, 0.5, 0.14), (1.0 - smoothstep(0.004, 0.014, cr)) * hotZone * fine);
  return c;
}

// A river of lava: molten orange flowing downstream, brighter where it wells up, black
// plates of crust riding on it, thicker along the banks (bankD: metres to the nearer bank).
vec3 lavaRiver(vec2 lw, float bankD, float t) {
  vec2 q = vec2((lw.x - t * 0.7) / 3.4, lw.y / 1.5);
  float n = noise(q * vec2(0.57, 0.68));
  vec3 molten = mix(vec3(0.96, 0.34, 0.06), vec3(1.0, 0.8, 0.32), smoothstep(0.45, 0.85, n));
  float plates = noise(q + 3.0) + 0.5 * (1.0 - smoothstep(0.3, 2.2, bankD));
  vec3 crust = vec3(0.2, 0.15, 0.15) * (0.8 + 0.4 * n);
  vec3 c = mix(molten, crust, smoothstep(0.56, 0.6, plates) * 0.92);
  return mix(c, vec3(1.0, 0.62, 0.2), (1.0 - smoothstep(0.0, 0.08, abs(plates - 0.55))) * 0.7);
}

vec2 hashH2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
/** Distance (cell units) to the nearest edge between the cells of a jittered grid. */
float cellEdge(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 mr = vec2(0.0);
  vec2 mg = vec2(0.0);
  float md = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      vec2 r = g + hashH2(i + g) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  md = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = mg + vec2(x, y);
      vec2 r = g + hashH2(i + g) - f;
      vec2 e = r - mr;
      if (dot(e, e) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(e)));
    }
  return md;
}
/** A fine line of width w (metres) at distance e, faded to its share of a pixel of size px. */
float fineLine(float e, float w, float px) {
  float h = 0.5 * max(w, px);
  return min(1.0, w / px) * (1.0 - smoothstep(h - 0.5 * px, h + 0.5 * px, e));
}

/** The road's sandy shoulder: worn earth, a few pebbles near the lens. */
vec3 shoulderEarth(vec3 road, vec2 w, float z) {
  vec3 earth = mix(vec3(0.7, 0.6, 0.44), road, 0.25);
  earth *= 0.92 + 0.14 * noise(w / vec2(1.3, 0.4) + 41.0);
  // (pebbles: a few round ones, lit on top and shaded below, gone before they would
  // shrink to a grid of dashes)
  vec2 q = w / 0.14;
  vec2 c = floor(q);
  float h = fhash(c + 3.0);
  vec2 f = fract(q) - 0.5 - 0.2 * (vec2(fhash(c + 7.0), fhash(c + 9.0)) - 0.5);
  float r = 0.16 + 0.14 * fhash(c + 5.0);
  float body = 1.0 - smoothstep(r * 0.75, r, length(f * vec2(1.0, 1.3)));
  float pebble = step(0.93, h) * body * (1.0 - smoothstep(4.0, 12.0, z));
  return mix(earth, earth * (f.y > 0.0 ? 1.14 : 0.8), pebble * 0.6);
}

/**
 * The earth at the road's edge, one paint whether the tarmac crumbles into it or the grass
 * gives way to it (two shades meeting would draw slivers along the blades): darker and damp
 * along the tarmac where the rain runs off, a paler dry crust farther out, scuffed in patches.
 */
vec3 edgeEarth(vec2 w, float dAbs, float al, float sgn, float z, bool track) {
  vec3 c = shoulderEarth(pal(PAL_ROAD), w, z);
  // (beside a gravel track the shoulder is the track's own dust, a shade darker)
  if (track) c = mix(c, pal(PAL_ROAD) * 0.9, 0.55);
  c *= mix(0.86, 1.0, smoothstep(0.0, 0.35 + 0.2 * noise(vec2(dAbs / 1.7, sgn + 3.0)), al - ROAD_HALF));
  c = mix(c, c * vec3(1.08, 1.06, 1.0), smoothstep(0.55, 0.75, noise(vec2(dAbs / 2.3, al / 0.6) + 19.0)) * 0.6);
  return c * (1.0 - 0.07 * smoothstep(0.6, 0.8, noise(vec2(dAbs / 5.0, al / 0.25) + sgn * 7.0)));
}

/**
 * The anime look's road, painted: tarmac a cool grey wash laid in long strokes along it,
 * polished in the wheel tracks, softly patched; earth tracks with their ruts
 * holding the sky in puddles and pebbles; snow in blue strokes. Toward the edge a sandy
 * shoulder, and the grass's shade where it leans over.
 */
vec3 animeRoad(vec3 col, int surface, bool setts, vec2 w, float dAbs, float al, float sgn, float z,
    float edgeIn, float reach, bool town) {
  float nearR = 1.0 - smoothstep(10.0, 45.0, z);
  float l = dot(col, vec3(0.3, 0.59, 0.11));
  if (setts) {
    // Setts, painted: courses laid across the way in a faint arc, each stone a rounded
    // dome lit on its far side and shaded toward the lens, its own warmth or coolness; the
    // joints between them sand, a soft warm dark, not a ruled grid. Farther off the stones
    // melt into a dappled grey, the courses only hinted.
    float cw = dAbs / 0.3 + 0.35 * (al / 3.0) * (al / 3.0) * (0.6 + 0.4 * noise(vec2(dAbs / 11.0, 5.0)));
    float ci = floor(cw);
    float cr = al / 0.24 + 0.5 * mod(ci, 2.0) + 0.25 * fhash(vec2(ci, 7.0));
    vec2 q = vec2(cw, cr);
    vec2 cell = floor(q);
    vec2 f = fract(q) - 0.5;
    float hs = fhash(cell + 3.0);
    vec2 jit = vec2(fhash(cell + 11.0), fhash(cell + 13.0)) - 0.5;
    vec2 half_ = vec2(0.5) - vec2(0.07, 0.09) - 0.05 * abs(jit);
    vec2 dd = abs(f - jit * 0.06) - half_ + 0.16;
    float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - 0.16;
    float aa = max(length(fwidth(vec2(cw, al / 0.24))), 1e-4);
    float stoneIn = 1.0 - smoothstep(-aa * 1.5 - 0.02, aa * 1.5 + 0.02, sd);
    // (the joints fade with distance, so the far street is a quiet dapple, no moiré)
    float detailS = (1.0 - smoothstep(0.14, 0.4, aa)) * (0.3 + 0.7 * nearR);
    // (warmth in broad patches over a few stones, as a brush lays it, each stone only a
    // little lighter or darker than its neighbours: a hard pick of three tints per stone
    // read as a tiled floor of cream and blue squares)
    float patchT = noise(vec2(dAbs / 1.2, al / 0.9) + 31.0);
    vec3 tintS = mix(vec3(1.0, 0.98, 0.96), vec3(1.08, 1.0, 0.86), smoothstep(0.25, 0.65, patchT));
    vec3 stoneC = col * tintS * (0.93 + 0.12 * hs);
    // (domed: lit toward the far side of the stone, a cool shade on its near face)
    float dome = clamp(-sd * 3.0, 0.0, 1.0);
    stoneC *= 0.9 + 0.16 * dome + 0.12 * smoothstep(-0.1, 0.35, f.x) * dome * nearR;
    stoneC *= 1.0 - 0.1 * smoothstep(0.0, -0.4, f.x) * (1.0 - dome) * nearR;
    vec3 sand = col * vec3(0.76, 0.67, 0.6);
    vec3 farC = col * (0.95 + 0.08 * patchT);
    col = mix(farC, mix(sand, stoneC, stoneIn), detailS);
    // (worn paler and smoother down the middle where the wheels go)
    col = mix(col, col * 1.06 + 0.02, (1.0 - smoothstep(0.6, 2.2, abs(al - 1.1))) * 0.35);
    col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.5, edgeIn));
    return col;
  }
  if (surface == 1) {
    // Earth: warm, in strokes along the way; the ruts deeper, their ridges lighter.
    // (in dabs, not ruled stripes: the strokes are short, and wander)
    col *= 0.95 + 0.08 * noise(vec2(dAbs / 1.6, al / 0.45 + 0.4 * noise(vec2(dAbs / 6.0, 2.0))) + 3.0);
    // (broad washes of the brush: dusty sunlit swathes, warmer, and cooler, deeper patches
    // where it stays damp, so a long earth road is never one flat colour)
    float sw = noise(vec2(dAbs / 9.0, al / 1.5) + 17.0);
    col = mix(col * (0.96 + 0.08 * sw), col * vec3(1.14, 1.08, 0.92), smoothstep(0.62, 0.82, sw));
    col = mix(col, col * vec3(0.78, 0.74, 0.84), smoothstep(0.45, 0.22, sw) * 0.85);
    float alR = al + 0.22 * (noise(vec2(dAbs / 7.0, sgn * 3.0)) - 0.5);
    // (the ruts come and go: deep where it was wet when the carts passed, gone on the dry
    // stretches, each side in its own time, never two ruled stripes the whole way)
    float rutOn = smoothstep(0.32, 0.68, noise(vec2(dAbs / 17.0, sgn * 4.0 + 21.0)));
    float rag = noise(vec2(dAbs / 0.9, al / 0.35 + sgn * 5.0));
    float rut = rutAt(alR - 1.05, 0.3 + 0.14 * noise(vec2(dAbs / 4.0, sgn + 2.0)), rag) * rutOn;
    col = mix(col, col * vec3(0.8, 0.78, 0.86), rut * 0.42);
    col *= 1.0 + 0.08 * rutAt(alR - 1.55, 0.22, rag) * rutOn * noise(vec2(dAbs / 5.0, sgn));
    // pebbles and dry clods near the lens
    // (scattered, not in rows: each cell's stone set off its middle, most cells empty)
    vec2 pc = vec2(dAbs / 0.4, al * sgn / 0.3);
    vec2 pcell = floor(pc);
    float ph = hashH(pcell + 13.0);
    vec2 pf = fract(pc) - 0.5 - 0.5 * (vec2(hashH(pcell + 3.0), hashH(pcell + 5.0)) - 0.5);
    float pr = 0.1 + 0.08 * hashH(pcell + 9.0);
    float stone = (1.0 - smoothstep(pr * 0.7, pr, length(pf * vec2(1.0, 1.4))))
      * (1.0 - smoothstep(8.0, 24.0, z));
    // (each lit on its far side, a cool shade toward the lens, a few more of them)
    if (ph < 0.09) col = mix(col, pf.x > 0.0 ? col * vec3(1.16, 1.12, 1.04) : col * vec3(0.72, 0.7, 0.78), stone * 0.85);
    // A white road (strade bianche, chalk): warmer, a cream in the sun.
    col = mix(col, col * vec3(1.04, 1.0, 0.9), smoothstep(0.6, 0.8, l));
    // Puddles in the ruts, in green country: the sky lying in them, a dark wet rim of earth
    // round each, a thread of light on the far edge; a line of sprouts down the crown.
    vec3 vgP = pal(PAL_VERGE);
    float lushP = smoothstep(0.02, 0.07, vgP.g - vgP.r);
    if (lushP > 0.0 && !town) {
      float pAlong = noise(vec2(dAbs / 2.2, sgn * 3.0 + 44.0)) + 0.25 * noise(vec2(dAbs / 0.5, sgn + 9.0));
      float pWide = 0.42 + 0.25 * noise(vec2(dAbs / 1.3, sgn * 7.0 + 3.0));
      // (a weak rut or a drier country shrinks the puddles, never makes them see-through)
      float px0 = (alR - 1.05) / pWide;
      float pv = pAlong - 0.6 - 0.3 * px0 * px0 + 0.03 * (noise(vec2(dAbs / 0.15, al / 0.15)) - 0.5)
        - 0.45 * (1.0 - rutOn) - 0.3 * (1.0 - lushP);
      float pud = smoothstep(0.0, 0.02, pv) * (1.0 - smoothstep(40.0, 90.0, z));
      float rim = smoothstep(-0.07, 0.0, pv) * (1.0 - smoothstep(40.0, 90.0, z));
      // (the earth round a puddle darkened by the wet, wider than the water, soft outside)
      float wet = smoothstep(-0.16, -0.02, pv) * (1.0 - smoothstep(40.0, 90.0, z));
      col = mix(col, col * vec3(0.66, 0.62, 0.64), wet * 0.45);
      col = mix(col, col * vec3(0.8, 0.78, 0.8), rim * 0.55);
      // (the sky's own blue, deep, a white cloud drifting through some of them)
      vec3 skyIn = mix(pal(PAL_SKY), vec3(0.3, 0.55, 0.88), 0.45);
      skyIn = mix(skyIn, vec3(0.94, 0.97, 1.0), smoothstep(0.55, 0.62, noise(vec2(dAbs / 3.0, al / 1.2) + 5.0)) * 0.85);
      skyIn *= 0.92 + 0.08 * sin(dAbs * 9.0 + uTime * 2.0) * (1.0 - smoothstep(4.0, 12.0, z));
      // (a golden or rose sky lies in them as it does in the sea)
      skyIn = mix(skyIn, uSeaTint.rgb * (dot(skyIn, vec3(0.3, 0.59, 0.11)) * 1.75), uSeaTint.a);
      // (looking down into it, the water holds the sky overhead near the lens, a deeper blue,
      // and the far bank's grass along its far edge, a dark green, in a ragged band)
      float pvFar = noise(vec2((dAbs + 0.22) / 2.2, sgn * 3.0 + 44.0))
        + 0.25 * noise(vec2((dAbs + 0.22) / 0.5, sgn + 9.0))
        - 0.6 - 0.3 * px0 * px0 - 0.45 * (1.0 - rutOn) - 0.3 * (1.0 - lushP);
      skyIn = mix(skyIn, skyIn * vec3(0.72, 0.82, 0.98), smoothstep(0.02, 0.2, pv) * 0.6);
      float bank = 1.0 - smoothstep(-0.03, 0.05 + 0.04 * noise(vec2(al / 0.12, dAbs / 0.4) + 61.0), pvFar);
      // (the far edge is the track's own earth, wet and dark, a thin ragged band: the green
      // of the verges is metres away)
      skyIn = mix(skyIn, col * vec3(0.5, 0.44, 0.42), bank * 0.75);
      col = mix(col, skyIn, pud);
      col = mix(col, vec3(0.97, 0.99, 1.0), pud * (1.0 - smoothstep(0.0, 0.035, pv)) * 0.6);
      // (the crown between the ruts: a few tufts of green where the wheels never go)
      float crown = 1.0 - smoothstep(0.12, 0.3, al + 0.1 * (noise(vec2(dAbs / 1.1, 4.0)) - 0.5));
      // (each a little tuft of three blades fanning up the screen from one root, dark at the
      // root and light at the tips: a step on a smooth noise drew them as soft green squares)
      vec2 sc = vec2(al * sgn / 0.2, dAbs / 0.42);
      vec2 sId = floor(sc);
      float sh = fhash(sId + 31.0);
      vec2 sm = (fract(sc) - 0.5) * vec2(0.2, 0.42) - vec2(0.05 * (sh - 0.5), -0.1);
      float sprout = 0.0;
      float sTip = 0.0;
      float sOn = step(0.55, sh) * crown * rutOn * lushP * (1.0 - smoothstep(10.0, 40.0, z));
      // (only where a tuft can stand: the rest of the road skips the blades)
      if (sOn > 0.0) for (int i = -1; i <= 1; i++) {
        vec2 tip = vec2(0.06 * float(i) + 0.02 * (fhash(sId + float(i) + 7.0) - 0.5), 0.2 - 0.045 * abs(float(i)));
        float t = clamp(dot(sm, tip) / dot(tip, tip), 0.0, 1.0);
        float bl = 1.0 - smoothstep(0.0, 0.006 + 0.018 * (1.0 - t), length(sm - t * tip));
        if (bl > sprout) { sprout = bl; sTip = t; }
      }
      sprout *= sOn;
      vec3 sCol = mix(vgP * vec3(0.5, 0.66, 0.52), vgP * vec3(0.98, 1.08, 0.78) + vec3(0.04, 0.04, 0.0), sTip);
      col = mix(col, sCol, sprout * 0.9);
    }
  } else if (surface == 2) {
    // Packed snow: blue in strokes, the ruts deeper blue.
    col *= 0.95 + 0.1 * noise(vec2(dAbs / 5.0, al / 0.3) + 9.0);
    col = mix(col, col * vec3(0.86, 0.9, 1.0), rutAt(al + 0.22 * (noise(vec2(dAbs / 7.0, sgn * 3.0)) - 0.5) - 1.05, 0.38, noise(vec2(dAbs / 0.9, al / 0.35))) * 0.3);
    return col;
  } else {
    // Tarmac: a cool grey, never black; long strokes; polished where the wheels run.
    col = mix(col, vec3(l) * vec3(0.9, 0.94, 1.04), 0.4) * 0.92;
    // (anime: a pale road is laid in a mid grey, as the backgrounds paint asphalt, never the
    // near-white of concrete; a dark road stays as dark)
    if (uAnime > 0.5) col *= min(1.0, mix(l, 0.62, 0.6) / max(l, 0.01));
    col *= 0.91 + 0.16 * noise(vec2(dAbs / 7.0, al / 0.28) + 5.0);
    col *= 0.94 + 0.1 * fbm(w / vec2(16.0, 3.5) + 21.0);
    // Far off, the tarmac at a grazing look holds the sky: paler and bluer toward the horizon,
    // a sheen the backgrounds lay along a road running away, in a few long streaks.
    float sheen = smoothstep(25.0, 220.0, z) * (0.75 + 0.25 * noise(vec2(dAbs / 30.0, al / 0.9) + 77.0));
    col = mix(col, mix(pal(PAL_SKY), vec3(0.92, 0.95, 1.0), 0.45), 0.32 * sheen);
    // (the two wheel paths of each lane polished paler; between them, where the engines
    // drip, a faint darker band, wandering)
    float wob = 0.12 * (noise(vec2(dAbs / 9.0, sgn * 2.0 + 15.0)) - 0.5);
    float ragW = noise(vec2(dAbs / 1.1, al / 0.4 + sgn));
    col *= 1.0 + 0.1 * (rutAt(al - 0.6 + wob, 0.32, ragW) + rutAt(al - 2.0 + wob, 0.32, ragW));
    col *= 1.0 - 0.08 * rutAt(al - 1.3 + wob, 0.22, noise(vec2(dAbs / 0.7, al / 0.3 + sgn * 4.0)))
      * (0.6 + 0.4 * noise(vec2(dAbs / 4.0, sgn + 81.0)));
    // Old repairs: a soft darker wash here and there, its edges lost in the strokes.
    // (from the signed lateral: seeded by the side, the two halves met in a step down the middle)
    float lat = al * sgn;
    float rep = smoothstep(0.62, 0.78, noise(vec2(dAbs / 9.0, lat / 1.4) + 40.0));
    col *= 1.0 - 0.07 * rep;
    // Near the lens, the wear a background painter puts in a lane (by the pixel's size on the
    // ground, so each fades out before it shimmers).
    vec2 fwR = abs(gDx) + abs(gDy);
    float px = max(fwR.x, fwR.y);
    if (px < 0.12) {
      // Repairs: here and there a darker, bluer oblong laid in a lane, a fine seam round it,
      // its edge ragged and soft (laid with the brush, not cut out), coming in gently.
      float pid = floor(dAbs / 13.0);
      float nearR = 1.0 - smoothstep(0.06, 0.12, px);
      if (hashH(vec2(pid, 7.0)) < 0.22) {
        float d0 = pid * 13.0 + hashH(vec2(pid, 8.0)) * 6.0;
        float len = 1.2 + hashH(vec2(pid, 9.0)) * 5.0;
        float side = hashH(vec2(pid, 10.0)) < 0.5 ? -1.0 : 1.0;
        float la = side * (0.1 + hashH(vec2(pid, 11.0)) * 1.1);
        float lb = la + side * (0.7 + hashH(vec2(pid, 12.0)) * 1.3);
        float wob = 0.14 * (noise(vec2(dAbs / 0.6, lat / 0.6) + 3.0) - 0.5)
          + 0.05 * (noise(vec2(dAbs / 0.15, lat / 0.15) + 8.0) - 0.5);
        float inside = min(min(dAbs - d0, d0 + len - dAbs), min(lat - min(la, lb), max(la, lb) - lat)) + wob;
        float cover = smoothstep(-0.06 - 0.5 * px, 0.06 + 0.5 * px, inside);
        col = mix(col, col * vec3(0.91, 0.92, 0.97), cover * 0.8 * nearR);
        col *= 1.0 - 0.14 * fineLine(abs(inside), 0.03, px) * nearR;
      }
      // Cracks: in some stretches the old tarmac crazed, a fine broken net of dark lines.
      float crazed = smoothstep(0.55, 0.7, noise(vec2(dAbs / 30.0, lat / 4.0 + 60.0)));
      if (crazed > 0.0) {
        vec2 cp = vec2(lat / 0.8, dAbs / 1.3);
        cp += 0.4 * vec2(noise(cp * 1.3 + 5.0), noise(cp * 1.3 + 9.0));
        // (jagged: the line pushed about at a few centimetres, thinner and thicker along it)
        cp += 0.06 * vec2(noise(cp * 9.0 + 2.0), noise(cp * 9.0 + 7.0)) + 0.02 * vec2(noise(cp * 31.0), noise(cp * 31.0 + 4.0));
        float e = cellEdge(cp) * 0.9;
        float keep = smoothstep(0.42, 0.58, noise(cp * 1.9 + 31.0));
        float wC = 0.003 + 0.008 * noise(cp * 4.0 + 13.0);
        col *= 1.0 - 0.45 * fineLine(e, wC, px) * keep * crazed;
      }
      // Grit near the lens: a few light and dark specks.
      vec2 gc = vec2(lat, dAbs) / 0.05;
      vec2 gi = floor(gc);
      float gh = hashH(gi + 71.0);
      if (gh < 0.05) {
        float dotG = 1.0 - smoothstep(0.05, 0.12, length((fract(gc) - 0.2 - 0.6 * hashH2(gi)) * vec2(1.0, 1.5)));
        col *= 1.0 + dotG * (gh < 0.012 ? 0.1 : -0.08) * (1.0 - smoothstep(0.004, 0.012, px));
      }
    }
    // Out in the country, stretches where the tarmac has split along its edge: a crack half a
    // metre in, broken, and weeds living in it, small rosettes of leaves, now and then a yellow
    // flower (the lanes in the backgrounds are never clean of life).
    float ecOn = smoothstep(0.55, 0.68, noise(vec2(dAbs / 16.0, sgn * 7.0 + 81.0)));
    if (uAnime > 0.5 && !town && ecOn > 0.0 && edgeIn > 0.15 && edgeIn < 1.1 && px < 0.06) {
      float cy = 0.55 + 0.22 * (noise(vec2(dAbs / 3.0, sgn * 5.0 + 3.0)) - 0.5)
        + 0.05 * (noise(vec2(dAbs / 0.22, sgn + 7.0)) - 0.5);
      float seg = smoothstep(0.32, 0.48, noise(vec2(dAbs / 1.3, sgn * 9.0 + 13.0))) * ecOn;
      col *= 1.0 - 0.3 * fineLine(abs(edgeIn - cy), 0.004 + 0.008 * noise(vec2(dAbs / 0.3, sgn)), px) * seg;
      float wc = floor(dAbs / 0.7);
      float wh = hashH(vec2(wc, sgn * 3.0 + 77.0));
      if (wh < 0.45 * seg) {
        // (each its own size, from a sprig to a clump a hand and a half across)
        float sz = 0.6 + 0.8 * hashH(vec2(wc, sgn + 19.0));
        float wd = (fract(dAbs / 0.7) - 0.5) * 0.7;
        vec2 q = vec2(wd / (0.16 * sz), (edgeIn - cy) / (0.11 * sz));
        float ang = atan(q.y, q.x);
        // (a rosette: leaves out from its heart, ragged at their tips)
        float leaves = 0.75 + 0.3 * abs(sin(ang * 2.5 + wh * 40.0));
        float rr = length(q);
        float tuft = 1.0 - smoothstep(leaves - 0.18 - px * 4.0, leaves, rr);
        vec3 vg = pal(PAL_VERGE);
        vec3 leaf = mix(vg * vec3(0.62, 0.82, 0.58), vg * vec3(1.04, 1.08, 0.78) + 0.03, smoothstep(0.1, 0.8, q.y * sgn + 0.4));
        col = mix(col, leaf, tuft * 0.95);
        if (wh < 0.14 * seg) col = mix(col, vec3(1.0, 0.84, 0.24), 1.0 - smoothstep(0.2, 0.3 + px * 3.0, rr));
      }
    }
    // Dust blown onto the tarmac along its edge, warm.
    col = mix(col, col * vec3(1.05, 1.0, 0.9), (1.0 - smoothstep(0.0, 0.7, edgeIn)) * 0.45);
  }
  // As painted: one side of the road toward the light, a touch of warm ochre laid along it,
  // the other side a cooler grey.
  col *= mix(vec3(0.96, 0.98, 1.03), vec3(1.04, 1.02, 0.95), smoothstep(-ROAD_HALF, ROAD_HALF, sgn * al));
  // The shoulder: the tarmac's edge ragged, then worn sandy earth with pebbles.
  // (both fade with the grass's reach as a town nears)
  float wild = smoothstep(0.0, 0.1, reach);
  float raw = (0.25 + 0.2 * noise(vec2(dAbs / 1.1, sgn + 30.0))) * wild;
  if (!town && surface != 1 && edgeIn < raw) col = mix(col, shoulderEarth(col, w, z), 0.85);
  // The grass leaning over shades the road just under it, in dapples, not a ruled band.
  float dapple = 0.45 + 0.55 * smoothstep(0.3, 0.6, noise(vec2(dAbs / 1.7, sgn * 6.0 + 40.0)));
  if (!town) col *= 1.0 - 0.24 * wild * dapple * (1.0 - smoothstep(reach * 0.6, reach + 0.3, edgeIn));
  return col;
}

/** Anime: how far the verge's grass wanders into the field beside it (metres, +/- 1). */
float vergeWob(float d, float sgn) {
  return 1.2 * (noise(vec2(d / 2.9, sgn * 5.0 + 50.0)) - 0.5) + 0.5 * (noise(vec2(d / 0.45, sgn * 3.0 + 9.0)) - 0.5)
    + 0.2 * (noise(vec2(d / 0.09, sgn + 4.0)) - 0.5);
}

bool cobbled(float d) {
  for (int i = 0; i < 4; i++) {
    vec4 c = uCobbles[i];
    if ((d >= c.x && d <= c.y) || (d >= c.z && d <= c.w)) return true;
  }
  return false;
}

void main() {
  float dAbs = vD + uOrigin;
  float al = abs(vLat);
  int side = vLat < 0.0 ? 0 : 1;
  float sgn = vLat < 0.0 ? -1.0 : 1.0;
  float z = vView.z;
  vec4 p0 = par(0); // water side, from, to (-1: to the horizon), rows share
  vec4 p1 = par(1); // centre line (0 none, 1 dashes, 2 double), edge lines, open count, slope count
  vec4 p2 = par(2); // rock count, row colour count, the grass's dryness (0 green, 1 straw), furrows (0/1)
  vec4 p3 = par(3); // surface (0 paved, 1 track, 2 snow, 3 slabs), ditches (+1) and a gutter (+2), bloom count, bare ground (0 grass, 1 airless, 2 seabed, 3 sand)
  vec3 col;
  float ink = 0.0;
  float detail = 1.0; // shading and cloud shadows: not on water
  float near = 1.0 - smoothstep(25.0, 90.0, z);
  bool grass = false; // painted as a meadow in the anime look
  float fieldEdge = 99.0; // metres to the side field's nearest edge (heather breaks up there)
  // (anime: a field planted in rows, tulips or lavender: their colour, laid over the meadow)
  vec3 rowC = vec3(0.0);
  float rowK = 0.0;
  bool slope = false;
  bool paved = false; // a town's pavement or square
  bool squareP = false;
  bool desertP = false; // a desert village: no fallen leaves (side tripled)
  bool earthP = false; // a forest village: its pavements beaten earth (uTownB side doubled)
  float pavedOut = 0.0; // where its pavement ends, metres from the road's middle
  float creepAt = -1.0; // how far the garden's grass creeps over the pavement's outer edge
  bool rocky = false; // anime: painted as rock or snow once the light is known
  bool snowy = false;

  bool roadPx = false;
  // (anime: the bank is not ruled, the grass hangs over the water here and there)
  float bankAt = p0.y;
  if (uAnime > 0.5 && p0.x != 0.0 && sgn == p0.x)
    bankAt += 0.5 * (noise(vec2(dAbs / 2.3, 3.0)) - 0.5) + 0.24 * (noise(vec2(dAbs / 0.3, 8.0)) - 0.5)
      + 0.1 * (noise(vec2(dAbs / 0.06, 2.0)) - 0.5);
  // (and its far shore just as ragged, never a straight cut across the meadow)
  float farAt = p0.z;
  if (uAnime > 0.5 && p0.z >= 0.0)
    farAt += 0.9 * (noise(vec2(dAbs / 3.1, 5.0)) - 0.5) + 0.35 * (noise(vec2(dAbs / 0.4, 11.0)) - 0.5)
      + 0.12 * (noise(vec2(dAbs / 0.08, 4.0)) - 0.5);
  bool water = p0.x != 0.0 && sgn == p0.x && al >= bankAt && (p0.z < 0.0 || al <= farAt);
  // (the world size of a pixel, across and away: taken here, where every pixel runs alike)
  groundSteps(gDx, gDy);
  // (the meadow is painted over the land's own distance, not the lateral: see vArc)
  gDx.x *= vArcK;
  gDy.x *= vArcK;
  vec2 fwG = max(abs(gDx) + abs(gDy), vec2(1e-5));
  // Anime: how far the verge's grass reaches over the road's edge here (ragged bays), and the
  // painted blades there, the same as the verge's so the two run together.
  // (toward a town the grass gives way over some 30 m, never at a line across the road)
  // (the grass gives way only near the town's pavements; the cobbles reach a little farther
  // out, so a village's setts leave it between grass verges)
  float townK = 0.0;
  float cobK = 0.0;
  float dustK = 0.0;
  for (int i = 0; i < 4; i++)
    if (uTownA[i].y > uTownA[i].x) {
      townK = max(townK, smoothstep(uTownA[i].x - 28.0, uTownA[i].x - 3.0, vD)
        * (1.0 - smoothstep(uTownA[i].y + 3.0, uTownA[i].y + 28.0, vD)));
      // (a village of beaten earth keeps the road's own earth or tarmac: no setts)
      float k = smoothstep(uTownA[i].x - 45.0, uTownA[i].x - 12.0, vD)
        * (1.0 - smoothstep(uTownA[i].y + 12.0, uTownA[i].y + 45.0, vD));
      if (abs(uTownB[i].y) < 1.5) cobK = max(cobK, k);
      else dustK = max(dustK, k);
    }
  bool inTown = townK > 0.97;
  // (anime: an old town's street is cobbled, the setts giving way raggedly to the tarmac
  // outside it, as patched streets do; not on snow or earth)
  int surf0 = int(p3.x + 0.5);
  // (its edge crumbled finely too: bits of tarmac broken off into the setts, a sett or two
  // showing through the tarmac)
  float settThr = 0.3 + 0.42 * noise(vec2(dAbs / 2.5, al / 1.2 + 11.0))
    + 0.07 * noise(vec2(dAbs / 0.32, al / 0.3 + 23.0));
  bool townSetts = uAnime > 0.5 && (surf0 == 0 || surf0 == 3) && cobK > settThr;
  // (a village of beaten earth: the tarmac runs out under its dust, raggedly, no lines)
  bool townDust = uAnime > 0.5 && (surf0 == 0 || surf0 == 3)
    && dustK > 0.3 + 0.45 * noise(vec2(dAbs / 4.0, al / 1.6 + 31.0));
  float reach = (0.12 + 0.42 * noise(vec2(dAbs / 1.9, sgn * 3.0 + 5.0)) + 0.18 * noise(vec2(dAbs / 0.45, sgn * 7.0)))
    * (1.0 - townK);
  float edgeIn = ROAD_HALF - al;
  vec2 edgeMp = vec2(0.6, 0.0);
  // (as far out as a bay of worn earth reaches, else its far edge is a smooth cut)
  if (uAnime > 0.5 && !inTown && edgeIn < 1.2 && edgeIn > -2.3 && z < 400.0)
    edgeMp = meadowPaint(vec2(vLat, mod(dAbs, 2048.0)), fwG, 0.0);
  bool track = int(p3.x + 0.5) == 1;
  // (the crown's grass is short, cropped by the axles: the same blades squeezed along the
  // way, the ground's steps scaled with them so they still stand upright on the screen)
  const float CROWN_S = 2.4;
  if (uAnime > 0.5 && track && al < 0.7 && z < 400.0) {
    gDx.y *= CROWN_S;
    gDy.y *= CROWN_S;
    edgeMp = meadowPaint(vec2(vLat, mod(dAbs, 2048.0) * CROWN_S), fwG * vec2(1.0, CROWN_S), 0.0);
    gDx.y /= CROWN_S;
    gDy.y /= CROWN_S;
  }
  // (a track's crown of grass: the same painted grass, ragged along its sides; worn away to
  // a packed-earth street through a village)
  // (narrow, and broken: tufts with the earth between, gone for a stretch now and then)
  // (small tufts close together: big ones stand up the screen as blobs along a straight)
  float crownTuft = smoothstep(0.25, 0.5, noise(vec2(dAbs / 3.5, 5.0)) * 0.45 + noise(vec2(dAbs / 0.45, 9.0)) * 0.4
    + noise(vec2(dAbs / 0.15, 3.0)) * 0.15);
  float crownW = (0.1 + 0.07 * noise(vec2(dAbs * 2.1, 0.0))) * crownTuft * (1.0 - townK) - 0.1 * townK;
  // (its sides ragged across the way too: a width that changed only along the road cut the
  // tufts into soft rectangles; and only the blades' own strokes, never their blurred wash)
  float crownRag = track && al < 0.6 && uAnime > 0.5
    ? 0.09 * (noise(vec2(dAbs / 0.22, al / 0.07) + 13.0) - 0.5) : 0.0;
  bool crownGrass = uAnime > 0.5 && track && !cobbled(vD) && p3.w < 0.5 && crownTuft > 0.05
    && al < crownW + 0.15 * crownTuft + crownRag
    && edgeMp.x > 0.52 + 0.42 * smoothstep(crownW - 0.15 * crownTuft, crownW + 0.15 * crownTuft, al - crownRag);
  // (on a snow road only a little: the plough keeps it clear)
  float reachO = int(p3.x + 0.5) == 2 ? reach * 0.35 : reach;
  // (the blades stand up on the screen and the road lies below the edge there, so a blade cut
  // by the edge hangs down: the grass is whole up to a lumpy line, its blades cut only in a
  // thin band at its rim, short teeth and never long drips)
  bool overhang = uAnime > 0.5 && !inTown && edgeIn > 0.0 && edgeIn < reachO && p3.w < 0.5
    && edgeMp.x > 0.3 + 0.62 * smoothstep(0.62, 1.0, edgeIn / reachO);
  // (the tarmac's crumbled edge under it is the shoulder's earth, a tuft here and there: the
  // lane runs tarmac, earth, grass, never a strip of grass with a line of earth behind it)
  // (the grass left on the tarmac hangs from the verge in ragged tongues, never an island
  // with a smooth outline out on the road)
  bool overEdge = overhang && int(p3.x + 0.5) != 2
    && noise(vec2(dAbs / 0.55, al / 0.35) + sgn * 3.0 + 41.0) + 0.3 * (edgeMp.x - 0.55)
      - 0.35 * smoothstep(0.15, 0.7, edgeIn / max(reachO, 0.01)) < 0.6;
  overhang = overhang || crownGrass;
  // (airless ground: no grass, but the grey dust drifts over the track's edge, ragged)
  bool dustOver = uAnime > 0.5 && p3.w > 0.5 && edgeIn > 0.0 && edgeIn < 0.45
    && noise(vec2(dAbs / 0.7, sgn * 5.0)) * 0.7 + noise(vec2(dAbs / 0.2, sgn)) * 0.3 > edgeIn / 0.45;
  if (overhang) {
    col = pal(PAL_VERGE);
    grass = true;
  } else if (dustOver) {
    col = p3.w > 3.5 ? ashField(pal(PAL_VERGE), vec2(dAbs, vLat), z)
      : p3.w > 2.5 ? duneSand(pal(PAL_VERGE), vec2(dAbs, vLat), z)
      : p3.w > 1.5 ? seabed(pal(PAL_VERGE), vec2(dAbs, vLat), z, uTime)
      : moonDust(pal(PAL_VERGE), vec2(dAbs, vLat), z);
    detail = 0.6;
  } else if (al < ROAD_HALF) {
    roadPx = true;
    int surface = townDust ? 1 : int(p3.x + 0.5);
    col = townDust ? shoulderEarth(pal(PAL_ROAD), vec2(mod(dAbs, 2048.0), vLat), 60.0) : pal(PAL_ROAD);
    if (cobbled(vD) || townSetts) {
      // Setts in staggered rows, each outlined in pencil near the lens.
      col = pal(PAL_COBBLE);
      float row = dAbs / 0.3;
      float across = al / 0.24 + 0.5 * mod(floor(row), 2.0);
      ink = max(everyLine(row, 0.09), everyLine(across, 0.09)) * 0.55 * near;
      col *= 0.94 + 0.12 * fhash(floor(vec2(row, across)));
    } else if (surface == 1) {
      // A track: two ruts and a crown of grass, soft ragged edges.
      col *= 0.97 + 0.06 * noise(vec2(dAbs * 0.7, al * 3.0));
      if (uAnime > 0.5) {
        // (anime: the ruts wander and fade as wheels left them; the crown's grass and the
        // edges are painted later as grass, not faded into green)
        float alR = al + 0.22 * (noise(vec2(dAbs / 7.0, sgn * 3.0)) - 0.5);
        // (soft troughs that come and go, never two ruled stripes the whole way)
        float rutK = (0.08 + 0.22 * noise(vec2(dAbs / 13.0, sgn + 8.0)))
          * smoothstep(0.3, 0.7, noise(vec2(dAbs / 17.0, sgn * 4.0 + 21.0)));
        float rag = noise(vec2(dAbs / 0.7, al / 0.3 + sgn * 9.0));
        col = mix(col, pal(PAL_RUT), rutK * rutAt(alR - 1.05, 0.34 + 0.12 * noise(vec2(dAbs / 3.0, 1.0)), rag));
      } else {
        col = mix(col, pal(PAL_RUT), 0.55 * lineAt(al - 1.05, 0.32));
        float crown = (1.0 - smoothstep(0.25, 0.45, al + 0.12 * noise(vec2(dAbs * 1.3, 0.0)))) * (1.0 - townK);
        col = mix(col, pal(PAL_VERGE), crown);
        float edge = smoothstep(ROAD_HALF - 0.5, ROAD_HALF, al + 0.25 * noise(vec2(dAbs * 0.9, 3.0)));
        col = mix(col, pal(PAL_VERGE), edge);
      }
    } else if (surface == 2) {
      // Packed snow: blue ruts (anime: fainter, wandering as the wheels went).
      float alS = uAnime > 0.5 ? al + 0.22 * (noise(vec2(dAbs / 7.0, sgn * 3.0)) - 0.5) : al;
      col = mix(col, pal(PAL_RUT), (uAnime > 0.5 ? 0.18 * rutAt(alS - 1.05, 0.38, noise(vec2(dAbs / 0.8, al / 0.3))) : 0.6 * lineAt(alS - 1.05, 0.3)));
    } else {
      // Tarmac (or slabs): worn lanes, paint.
      col *= 1.0 - 0.04 * rutAt(al - 1.3, 0.55, 0.5);
      if (surface == 3) {
        ink = pxLine(abs(fract(dAbs / 5.0 + 0.5) - 0.5) * 5.0, 1.3) * 0.5 * (1.0 - smoothstep(30.0, 140.0, z));
        col *= 0.96 + 0.08 * fhash(vec2(floor(dAbs / 5.0), sgn));
      }
      vec3 paint = pal(PAL_PAINT);
      float m = 0.0;
      if (p1.x > 0.5 && p1.x < 1.5) m = lineAt(vLat, 0.07) * step(fract(dAbs / 12.0), 0.42);
      if (p1.x > 1.5) m = max(lineAt(vLat - 0.13, 0.05), lineAt(vLat + 0.13, 0.05));
      if (p1.y > 0.5) m = max(m, lineAt(al - 2.35, 0.06));
      col = mix(col, paint, m);
    }
    detail = 0.6;
  } else if (water) {
    // The sky in the water, more of it farther off; ripples drawn as short pencil dashes.
    float fresnel = 0.25 + 0.5 * smoothstep(5.0, 260.0, z);
    col = mix(pal(PAL_WATER), pal(PAL_SKY), fresnel);
    if (uAnime > 0.5) col = animeWater(col, vec2(mod(dAbs, 2048.0), al), z, al - bankAt);
    vec2 cell = floor(vec2(dAbs / 4.0, al / 1.1));
    float there = step(0.72, fhash(cell));
    float along = abs(fract(dAbs / 4.0) - 0.5) * 4.0;
    ink = there * lineAt(fract(al / 1.1) - 0.5, 0.05) * (1.0 - smoothstep(0.7, 1.0, along))
      * 0.5 * (1.0 - smoothstep(40.0, 200.0, z));
    if (uAnime > 0.5) {
      // The bank as painted: its grass mirrored deep and cool in the water, the tips hanging
      // down and trembling; a dark lip in the grass's shade; a thread of light at the waterline.
      vec2 fwW = abs(gDx) + abs(gDy);
      float pxW = max(fwW.x, fwW.y);
      float off = al - bankAt;
      float tremble = 0.05 * sin(dAbs * 1.7 + uTime * 2.0) + 0.03 * sin(dAbs * 4.1 - uTime * 3.1);
      float tips = 0.45 + 0.6 * noise(vec2(dAbs / 1.6, 7.0)) + 0.3 * noise(vec2(dAbs / 0.11, 3.0));
      float aw = max(0.04, pxW);
      float refl = 1.0 - smoothstep(tips - aw, tips + aw, off + tremble);
      col = mix(col, pal(PAL_VERGE) * vec3(0.4, 0.52, 0.6), refl * 0.85);
      col *= mix(0.7, 1.0, smoothstep(0.0, max(0.12, pxW), off));
      col = mix(col, vec3(0.88, 0.94, 1.0), fineLine(abs(off - 0.03), 0.025, pxW) * 0.55);
      if (p0.z >= 0.0) {
        // The far shore's meadow hangs in the water too, longer (seen across the water), with
        // a thread of light where it meets the bank.
        float offF = farAt - al;
        float tipsF = 0.8 + 1.4 * noise(vec2(dAbs / 1.9, 17.0)) + 0.4 * noise(vec2(dAbs / 0.14, 5.0));
        float reflF = 1.0 - smoothstep(tipsF - aw, tipsF + aw, offF + tremble);
        col = mix(col, pal(PAL_VERGE) * vec3(0.55, 0.7, 0.72), reflF * 0.8);
        col = mix(col, vec3(0.9, 0.95, 1.0), fineLine(abs(offF - 0.04), 0.03, pxW) * 0.5);
      }
    } else {
      float shore = 1.0 - smoothstep(0.0, 1.4, al - p0.y);
      col = mix(col, pal(PAL_SHORE), shore);
    }
    if (p3.w > 3.5) {
      col = lavaRiver(vec2(mod(dAbs, 2048.0), al), min(al - bankAt, p0.z >= 0.0 ? farAt - al : 99.0), uTime);
      ink = 0.0;
    }
    detail = 0.0;
  } else if (al < VERGE_END + (uAnime > 0.5 ? vergeWob(dAbs, sgn) : 0.0)) {
    col = pal(PAL_VERGE);
    grass = true;
    // The grass is worn and darker along the road's edge.
    col *= 1.0 - 0.07 * (1.0 - smoothstep(ROAD_HALF, ROAD_HALF + 0.5, al + 0.2 * noise(vec2(dAbs * 0.8, 1.0))));
    if (uAnime > 0.5 && (int(p3.y + 0.5) & 2) == 2 && townK < 0.5 && !(p0.x == sgn && al > p0.y - 3.0)) {
      // A gutter beyond the shoulder: a concrete channel, its lips pale in the sun, its inner
      // wall in shade, the water in it dark with a thread of sky; the grass leaning over it
      // here and there, hiding it for a stretch.
      float pxU = max(fwG.x, fwG.y);
      float gc = ROAD_HALF + 1.25 + 0.04 * (noise(vec2(dAbs / 30.0, sgn * 5.0)) - 0.5);
      float x = (al - gc) / 0.4;
      float lean = smoothstep(0.5, 0.7, noise(vec2(dAbs / 3.0, sgn * 9.0 + 1.0)))
        + 0.6 * smoothstep(0.4, 0.8, noise(vec2(dAbs / 0.3, al / 0.22 + sgn)));
      // (the grass hangs over the far lip more than the near one, in ragged tongues of
      // blades over both lips)
      float blades = noise(vec2(dAbs / 0.07, sgn * 3.0 + floor(x + 1.0)));
      float hide = lean * (x > 0.0 ? 1.0 : 0.55) + 0.2 * noise(vec2(dAbs / 0.12, al / 0.12))
        + smoothstep(0.55, 1.0, abs(x)) * (0.25 + 0.55 * blades);
      if (abs(x) < 1.0 && hide < 0.8 && pxU < 0.25) {
        float aa = clamp(pxU / 0.4, 0.02, 0.5);
        vec3 conc = vec3(0.86, 0.84, 0.78) * (0.93 + 0.1 * noise(vec2(dAbs / 1.5, al * 3.0)));
        // (the joints every two metres)
        conc *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.02 + aa * 0.2, abs(fract(dAbs / 2.0) - 0.5) * 2.0 * 0.4));
        // From the road: the near lip, the water (in the near wall's shade at first, then
        // holding the sky), the far wall facing us (damp and mossy at its foot), the far lip.
        vec3 sky = mix(pal(PAL_SKY), vec3(0.94, 0.97, 1.0), 0.3);
        float shadeN = 1.0 - smoothstep(-0.62, -0.38, x);
        // (deep in the channel's shade: the sky only a thread on the water, broken, never a
        // bright strip of glass between two rails)
        vec3 water = mix(sky * vec3(0.7, 0.78, 0.86), pal(PAL_VERGE) * vec3(0.3, 0.4, 0.46), 0.62 + 0.3 * shadeN);
        float thread = (1.0 - smoothstep(0.03, 0.08 + aa * 0.3, abs(x + 0.05 - 0.08 * noise(vec2(dAbs / 2.0, sgn)))))
          * smoothstep(0.45, 0.6, noise(vec2(dAbs / 1.6, sgn * 3.0 + 7.0)));
        water = mix(water, sky * 1.05 + 0.04, thread * 0.75);
        vec3 wallF = conc * vec3(0.8, 0.82, 0.84);
        wallF = mix(wallF, vec3(0.42, 0.52, 0.38), (1.0 - smoothstep(0.3, 0.55, x)) * 0.55);
        float s1 = smoothstep(-0.72 - aa, -0.72 + aa, x);
        float s2 = smoothstep(0.28 - aa, 0.28 + aa, x);
        float s3 = smoothstep(0.74 - aa, 0.74 + aa, x);
        // (the near lip lit along its top, its inner edge rounding into the shade)
        vec3 lipN = conc * mix(1.04, 0.84, smoothstep(-0.9, -0.72, x));
        col = mix(mix(mix(lipN, water, s1), wallF, s2), conc * 0.96, s3);
        grass = false;
        detail = 0.4;
      }
    }
    // Flowers in the verge, near enough to see.
    int blooms = int(p3.z + 0.5);
    if (blooms > 0) {
      vec2 c = vec2(dAbs, vLat) / 0.3;
      vec2 cell = floor(c);
      float h = fhash(cell + 17.0) * (0.6 + 0.8 * noise(vec2(dAbs, vLat) / 6.0));
      // (in drifts along the verge, each mostly one colour, bare stretches between)
      float drV = 0.06 + 0.94 * smoothstep(0.45, 0.68, noise(vec2(dAbs / 14.0, sgn * 3.0 + 51.0)));
      if (h < 0.09 * drV) {
        vec2 at = vec2(fhash(cell + 3.0), fhash(cell + 5.0)) * 0.6 + 0.2;
        float r = length((fract(c) - at) * 0.3);
        float dot_ = (1.0 - smoothstep(0.022, 0.034, r)) * near;
        int kV = fhash(cell + 23.0) < 0.75 ? int(fhash(vec2(floor(dAbs / 14.0), sgn)) * float(blooms))
          : int(h / 0.09 * float(blooms));
        col = mix(col, pal(PAL_BLOOMS + kV % blooms), dot_);
      }
    }
  } else {
    // (anime: the parcels' borders wander a little, as a hand lays them, not a ruler)
    float alB = al;
    float dB = dAbs;
    if (uAnime > 0.5) {
      alB = max(VERGE_END, al + (noise(vec2(dAbs / 9.0, al / 9.0)) - 0.5) * 2.2);
      dB += (noise(vec2(al / 7.0, dAbs / 13.0) + 5.0) - 0.5) * 5.0;
    }
    vec3 band = bandAt(alB, side);
    int k = int(band.x);
    vec2 cf = cellOf(k, side);
    float cell = floor((dB + cf.y) / cf.x);
    int ci = int(cell);
    float h = hash2(ci, 100 + k * 2 + side);
    int terr = vTerrain;
    if (terr == 0 && vH > 9.0) terr = 1;
    grass = terr <= 1;
    if (terr == 0) {
      col = pal(PAL_OPEN + int(h * p1.z));
      bool rowed = hash2(ci, 700 + k * 2 + side) < p0.w;
      if (rowed) {
        // Rows planted away from the road (tulips, vines, lavender).
        vec3 row = pal(PAL_ROWS + int(hash2(ci, 701 + k) * p2.y));
        // (where a pixel spans a good part of a row, their average: no moiré far off)
        float rowFade = 1.0 - smoothstep(0.12, 0.4, fwG.y / 2.6);
        if (uAnime > 0.5) {
          rowC = row;
          rowK = 1.0;
        } else {
          col = mix(col, row, mix(0.5, stripes(dAbs, 2.6), rowFade) * 0.85);
        }
      } else if (p2.w > 0.5 && hash2(ci, 800 + k * 2 + side) < 0.4) {
        // A ploughed field: furrows in pencil, running to the horizon.
        float f = everyLine((al - band.y) / 1.3, 0.05);
        ink = f * 0.34 * (1.0 - smoothstep(30.0, 260.0, z));
        col *= 0.93;
      }
    } else if (terr == 1) {
      col = pal(PAL_SLOPES + int(h * p1.w));
      slope = true;
    } else if (terr == 2) {
      col = pal(PAL_ROCK + int(h * p2.x));
      rocky = true;
      // Strata on the rock, drawn faintly.
      ink = everyLine((vH + 0.3 * noise(vec2(dAbs * 0.05, al * 0.05)) * 8.0) / 3.5, 0.04) * 0.25
        * (1.0 - smoothstep(60.0, 400.0, z));
    } else {
      col = pal(PAL_SNOW + int(h * 2.0));
      snowy = true;
    }
    // The field's edges, in pencil near the lens: a ditch of water in the polder.
    float along = (dB + cf.y) / cf.x;
    float edgeM = min(alB - band.y, abs(fract(along + 0.5) - 0.5) * cf.x);
    fieldEdge = edgeM;
    if ((int(p3.y + 0.5) & 1) == 1 && k < 8) {
      float ditch = 1.0 - smoothstep(0.55, 0.75, edgeM);
      vec3 wet = mix(pal(PAL_HEDGE), pal(PAL_SKY), 0.35 * smoothstep(5.0, 200.0, z));
      if (uAnime > 0.5) {
        // A ditch half hidden in its own grass: narrow, broken where the grass leans across,
        // its water a deep mirror of the banks with a thread of sky down it; the grass along
        // it deeper and lusher. Near enough, the water is painted as water, not as tinted
        // grass; farther, where it is under a pixel, the field only darkens along it.
        float pxD = max(fwG.x, fwG.y);
        float reeds = noise(vec2(dAbs / 1.3, al / 0.7) + 9.0);
        float tipsD = noise(vec2(dAbs / 0.12, al / 0.5) + 2.0);
        // (some stretches lost under the grass altogether)
        float e = edgeM + 0.3 * reeds + 0.08 * tipsD + 0.5 * smoothstep(0.55, 0.75, noise(vec2(dAbs / 6.0, al / 3.0) + 21.0));
        ditch = 1.0 - smoothstep(0.36 - 0.5 * pxD, 0.36 + 0.5 * pxD, e);
        float thread = (1.0 - smoothstep(0.03, 0.03 + max(0.06, pxD), abs(edgeM - 0.1 + 0.06 * (noise(vec2(dAbs / 2.0, 6.0)) - 0.5))))
          * (0.45 + 0.55 * noise(vec2(dAbs / 3.0, 4.0)));
        wet = mix(pal(PAL_HEDGE) * vec3(0.52, 0.68, 0.7), mix(pal(PAL_SKY), vec3(0.92, 0.96, 1.0), 0.3), 0.55 * thread);
        wet = mix(wet, mix(pal(PAL_HEDGE) * 0.95, pal(PAL_SKY), 0.4), smoothstep(0.08, 0.3, pxD));
        col *= mix(0.8, 1.0, smoothstep(0.36, 1.1, e));
        if (ditch > 0.5 && pxD < 0.2) {
          grass = false;
          detail = 0.0;
        }
      }
      col = mix(col, wet, ditch);
      ink = max(ink, pxLine(edgeM - 0.75, 1.4) * 0.45 * (1.0 - smoothstep(30.0, 260.0, z)));
    } else {
      ink = max(ink, pxLine(edgeM, 1.4) * 0.32 * (1.0 - smoothstep(25.0, 220.0, z)));
    }
    // The wash is never flat: pigment pools in a field here and there.
    col *= 0.95 + 0.1 * noise(vec2(dAbs / 23.0 + float(k) * 7.0, al / 17.0));
    // And near the lens, the brush's strokes along the field.
    col *= 1.0 + 0.04 * (noise(vec2(al * 2.2, dAbs / 7.0)) - 0.5) * near;
  }

  // The towns: pavements, front gardens, the square, yards between the houses.
  for (int i = 0; i < 4; i++) {
    vec4 ta = uTownA[i];
    vec4 tb = uTownB[i];
    if (vD < ta.x || vD > ta.y || al < ROAD_HALF || al > ta.w) continue;
    // Anime: the town's ends and its back are not ruled lines: the meadow comes in ragged,
    // the last slabs break up in the grass.
    float rag = 0.0;
    if (uAnime > 0.5) {
      float endIn = min(vD - ta.x, ta.y - vD);
      // (across a pavement only some 3 m wide, so the bite must change within a metre or it
      // reads as a ruled line across the road side; the finest term serrates it like blades)
      float bite = 1.0 + 2.2 * noise(vec2(al / 4.5, float(i) * 9.0 + 2.0)) + 1.6 * noise(vec2(al / 0.9, float(i) + 4.0))
        + 0.5 * noise(vec2(al / 0.25, float(i) + 13.0)) + 0.15 * noise(vec2(al / 0.07, float(i) + 17.0));
      float backIn = ta.w - al;
      float backBite = 0.8 + 2.0 * noise(vec2(dAbs / 5.0, float(i) * 5.0 + 11.0)) + 0.5 * noise(vec2(dAbs / 1.3, float(i) + 6.0));
      if (endIn < bite || backIn < backBite) continue;
      rag = 1.0 - smoothstep(0.0, 4.0, min(endIn - bite, backIn - backBite));
    }
    grass = false; // paved, or a garden: not the open meadow
    float front = ta.z;
    bool square = sgn == sign(tb.y) && abs(vD - tb.x) < tb.z && al < front + tb.w;
    earthP = abs(tb.y) > 1.5;
    desertP = abs(tb.y) > 2.5;
    pavedOut = front - (front > 6.6 ? 2.4 : 0.0);
    if (square) {
      // Setts laid in fans, pencilled near the lens.
      paved = true;
      squareP = true;
      col = pal(PAL_PAVEMENT) * 0.97;
      vec2 q = vec2(vD - tb.x, al) / 0.45;
      q.y += 0.3 * sin(q.x * 0.35);
      ink = max(pxEvery(q.y, 1.0, 1.0), pxEvery(q.x + 0.5 * mod(floor(q.y), 2.0), 1.0, 1.0)) * 0.35 * near;
      col *= 0.95 + 0.1 * fhash(floor(q));
    } else if (al < front - (front > 6.6 ? 2.4 : 0.0)) {
      // The pavement, in slabs; its kerb is the road's edge.
      paved = true;
      col = pal(PAL_PAVEMENT);
      ink = max(pxEvery(dAbs, 1.4, 1.0), pxEvery(al - ROAD_HALF, 1.4, 1.0)) * 0.25 * near;
      // (anime: where the garden beyond is grass, it grows over the pavement's outer edge in
      // ragged tufts, never along a ruled line)
      float outIn = front - (front > 6.6 ? 2.4 : 0.0) - al;
      float creep = 0.08 + 0.45 * noise(vec2(dAbs / 1.7, sgn * 9.0 + 3.0)) + 0.2 * noise(vec2(dAbs / 0.5, sgn + 41.0))
        + 0.12 * noise(vec2(dAbs / 0.13, sgn + 7.0));
      // (anime: here and there a tongue of grass a metre over the slabs, as on an old street)
      if (uAnime > 0.5) creep += 1.1 * smoothstep(0.45, 0.8, noise(vec2(dAbs / 2.4, sgn * 3.0 + 51.0)));
      bool creepGrass = uAnime > 0.5 && outIn < creep && p3.w < 0.5;
      if (uAnime > 0.5 && p3.w < 0.5) creepAt = creep;
      // Near the town's ragged edge, slabs missing: the grass grows where they were.
      // (anime: the missing slabs in drifts, not cell by cell)
      float gone = noise(vec2(dAbs / 1.1, al / 0.8) + 23.0) * 0.8 + noise(vec2(dAbs / 0.3, al / 0.2)) * 0.2;
      if (uAnime < 0.5) gone = fhash(floor(vec2(dAbs / 1.2, al / 0.9)) + 17.0);
      if (creepGrass || (rag > 0.0 && gone < rag * 0.8)) {
        paved = false;
        col = pal(PAL_VERGE);
        grass = true;
        ink = 0.0;
      }
    } else {
      // Gardens and yards, and flowers by the doors.
      col = pal(PAL_GARDEN) * (0.92 + 0.16 * noise(vec2(dAbs, vLat) / 3.0));
      vec2 c = vec2(dAbs, vLat) / 0.35;
      vec2 cell = floor(c);
      float h = fhash(cell + 31.0);
      if (h < 0.1 && al < front + 1.0) {
        float r = length(fract(c) - 0.5) * 0.35;
        col = mix(col, pal(PAL_BLOOMS + int(h * 40.0) % 4), (1.0 - smoothstep(0.04, 0.06, r)) * near);
      }
      ink = 0.0;
      // (anime: the garden's grass painted blade by blade like the verge's, so the tufts
      // creeping over the pavement are the garden's own)
      if (uAnime > 0.5 && p3.w < 0.5) grass = true;
    }
    detail = 0.5;
    break;
  }

  // Rivers across the land, under their bridges: a bank of earth, then the water.
  bool river = false;
  if (al > ROAD_HALF) {
    for (int i = 0; i < 4; i++) {
      vec4 ra = uRiverA[i];
      vec4 rb = uRiverB[i];
      // Beyond its widest bends (3.2 times the amplitude), no need to trace its line.
      if (ra.y <= 0.0 || abs(vD - ra.x) > 3.2 * ra.z + ra.y + 4.5) continue;
      float gap = abs(vD - riverCentre(ra, rb, vLat)) - ra.y;
      if (gap > 4.5) continue;
      // (where a lake beside the road meets the river, its water runs on into it: no bank
      // ruled across the lake)
      if (water && gap > 0.0 && al > 3.4) continue;
      // (the field's meadow paint stops at the bank: only the bank's own grass below)
      grass = false;
      if (al < 3.4) {
        // The bridge's deck between the kerb and the parapet.
        col = pal(PAL_PAVEMENT) * 0.95;
        ink = 0.0;
        detail = 0.4;
        break;
      }
      if (gap < 0.0 && rb.w > 0.5) {
        // Under a flyover: the other road in its cutting, its middle line dashed.
        float across = vD - riverCentre(ra, rb, vLat);
        col = pal(PAL_ROAD) * (0.9 + 0.08 * noise(vec2(vLat * 0.3, across * 0.6)));
        float dash = step(0.5, fract(vLat / 6.0)) * (1.0 - smoothstep(0.08, 0.14, abs(across)));
        col = mix(col, vec3(0.95, 0.94, 0.88), dash * (1.0 - smoothstep(30.0, 200.0, z)));
        if (uAnime > 0.5) {
          // (anime: a country lane of its own, warm grey, patched, darker where the wheels
          // run, and the grass of the cutting creeping over its edges)
          col *= vec3(1.0, 0.97, 0.92) * (0.9 + 0.12 * noise(vec2(vLat / 4.0, across / 1.5) + 33.0));
          col *= 1.0 - 0.08 * (1.0 - smoothstep(0.2, 0.5, abs(abs(across) - ra.y * 0.45)));
          float edge = ra.y - abs(across) + 0.5 * (noise(vec2(vLat / 0.9, sign(across) * 4.0)) - 0.5);
          if (edge < 0.45) {
            col = pal(PAL_VERGE);
            grass = true;
          }
        }
        // The bridge's shade across it.
        col *= mix(0.6, 1.0, smoothstep(3.6, 7.0, al));
        ink = 0.0;
        detail = 0.3;
      } else if (gap < 0.0) {
        river = true;
        float fresnel = 0.2 + 0.55 * smoothstep(5.0, 300.0, z);
        col = mix(pal(PAL_RIVER), pal(PAL_SKY), fresnel);
        if (uAnime > 0.5) col = animeWater(col, vec2(mod(dAbs, 2048.0), vLat), z, 99.0);
        // The current: pencil dashes across the flow, and a pale glint along the banks.
        // The water runs across the road (a canal slowly): the dashes go with it.
        float flowLat = vLat - uTime * (rb.z > 0.5 ? 0.35 : 1.2);
        vec2 cell = floor(vec2(flowLat / 3.0, (vD - riverCentre(ra, rb, vLat)) / 0.9));
        float there = step(0.7, fhash(cell + 7.0));
        float along = abs(fract(flowLat / 3.0) - 0.5) * 2.0;
        ink = there * pxLine(fract((vD - riverCentre(ra, rb, vLat)) / 0.9) - 0.5, 1.0)
          * (1.0 - smoothstep(0.5, 0.9, along)) * 0.45 * (1.0 - smoothstep(30.0, 220.0, z));
        float across = vD - riverCentre(ra, rb, vLat);
        if (uAnime > 0.5) {
          // (anime: painted water. Deep teal through the middle; at the near bank the shallows,
          // where the bed shows through, green-brown with its stones; calm light strokes
          // drawn along the flow; a thin line of foam where it laps the banks.)
          float mid = 1.0 - abs(across) / max(ra.y, 1.0);
          col = mix(col, vec3(0.1, 0.36, 0.46), 0.4 * smoothstep(0.1, 0.8, mid));
          float fromNear = across + ra.y + 0.5 * (noise(vec2(vLat / 2.2, 13.0)) - 0.5);
          float shallow = 1.0 - smoothstep(0.2, 1.9, fromNear);
          vec2 bc = vec2(vLat, across) / 0.38;
          vec2 bcell = floor(bc);
          float bstone = step(0.5, fhash(bcell + 61.0))
            * (1.0 - smoothstep(0.16, 0.24, length(fract(bc) - 0.5 - 0.35 * (vec2(fhash(bcell), fhash(bcell + 5.0)) - 0.5))));
          vec3 bed = mix(vec3(0.36, 0.42, 0.3), vec3(0.58, 0.56, 0.44), bstone * (1.0 - smoothstep(5.0, 18.0, z)));
          col = mix(col, bed, 0.6 * shallow);
          float stroke = noise(vec2((vLat - uTime * 0.25) / 2.4, across / 0.3) + 21.0)
            * (0.6 + 0.6 * noise(vec2(vLat / 11.0, across / 1.5) + 8.0));
          col = mix(col, vec3(0.8, 0.9, 0.97), smoothstep(0.62, 0.7, stroke) * 0.4 * (1.0 - shallow));
          float foam = 1.0 - smoothstep(0.0, 0.18 + 0.12 * noise(vec2(vLat / 0.8, 2.0)), -gap);
          col = mix(col, vec3(0.93, 0.96, 0.95), 0.6 * foam);
        } else {
          col = mix(col, vec3(1.0), 0.25 * (1.0 - smoothstep(0.0, 0.5, -gap)));
        }
        // The far bank mirrored: a darker green band, broken streaks where its trees stand.
        // The far bank's reflection trembles on the moving water.
        float tremble = sin(vLat * 0.9 + uTime * 2.1) * 0.18 + sin(vLat * 2.3 - uTime * 3.4) * 0.08;
        float mirror = smoothstep(ra.y - 3.2, ra.y - 0.4, across + tremble);
        if (uAnime > 0.5) {
          // (anime: the far bank's meadow upside down, blades of green hanging from it to
          // ragged tips, cut into slivers by the ripples)
          float blade = noise(vec2(vLat / 0.35, 5.0));
          float reach = 1.2 + 3.4 * blade * blade + 1.6 * noise(vec2(vLat / 3.0, 9.0));
          float under = ra.y - (across + 0.6 * tremble);
          mirror = 1.0 - smoothstep(reach - 0.2, reach + 0.2, under);
          vec3 rc = pal(PAL_VERGE) * vec3(0.82, 0.92, 0.95) * mix(0.5, 0.82, noise(vec2(vLat / 0.9, 3.0)));
          float rip = step(0.3, noise(vec2(vLat / 2.5 - uTime * 0.3, across * 3.2)));
          col = mix(col, rc, mirror * mix(0.68, 0.94, rip));
        } else {
          col = mix(col, pal(PAL_VERGE) * 0.62, 0.55 * mirror);
        }
        float streak = step(0.55, fhash(vec2(floor(vLat / 1.3), ra.x)));
        ink = max(ink, streak * mirror * pxEvery(vLat, 1.3, 1.0) * 0.3 * (1.0 - smoothstep(25.0, 160.0, z)));
        // Glints of the sun on the ripples, each lit for a moment.
        vec2 gcell = floor(vec2(flowLat * 1.6, across * 2.4));
        float glint = step(0.975, fhash(gcell + floor(uTime * 3.0 + fhash(gcell) * 7.0) * 0.731));
        // (anime: a small round sparkle in its cell, not a dash across it)
        if (uAnime > 0.5) {
          vec2 gf = fract(vec2(flowLat * 1.6, across * 2.4)) - 0.5;
          glint *= 1.0 - smoothstep(0.12, 0.2, length(gf * vec2(1.0, 0.7)));
        }
        col = mix(col, vec3(1.0), 0.75 * glint * uSunny * (1.0 - smoothstep(6.0, 140.0, z)) * (1.0 - mirror));
        // The bridge's shade on the water, beside its arches.
        col *= mix(0.72, 1.0, smoothstep(3.6, 7.0, al));
        ink = max(ink, pxLine(gap, 1.3) * 0.6 * (1.0 - smoothstep(60.0, 600.0, z)));
        detail = 0.0;
      } else {
        // The banks: earth and stones, reeds drawn in near the lens (a cutting's: grass).
        col = mix(rb.w > 0.5 ? pal(PAL_VERGE) * 0.85 : pal(PAL_SHORE), pal(PAL_VERGE), smoothstep(1.0, 4.5, gap));
        ink = rb.z > 0.5 ? pxEvery(gap, 0.5, 1.0) * 0.3 * near : 0.0;
        if (uAnime > 0.5) {
          // (anime: the meadow runs down the bank, blade by blade, to a ragged strip of earth
          // and pebbles at the water; a cutting's grass stops at a narrow gravel kerb)
          float rag = noise(vec2(vLat / 1.6, ra.x * 0.1 + 3.0));
          float shoreW = rb.w > 0.5 ? 0.3 + 0.25 * rag : (rb.z > 0.5 ? 0.35 : 0.6) + 0.9 * rag;
          ink = 0.0;
          if (gap > shoreW) {
            col = pal(PAL_VERGE);
            grass = true;
          } else {
            col = rb.w > 0.5 ? pal(PAL_ROAD) * 0.85 : pal(PAL_SHORE);
            // Damp and darker where the water laps it.
            if (rb.w < 0.5) col *= mix(0.7, 1.0, smoothstep(0.0, 0.45, gap));
            // Pebbles, round and scattered, fading out up the screen.
            vec2 pc = vec2(vLat, gap) / 0.32;
            vec2 pcell = floor(pc);
            vec2 pj = vec2(fhash(pcell + 3.0), fhash(pcell + 17.0)) - 0.5;
            float pr = length(fract(pc) - 0.5 - 0.4 * pj);
            float peb = step(0.55, fhash(pcell + 29.0)) * (1.0 - smoothstep(0.17, 0.22, pr))
              * (1.0 - smoothstep(4.0, 14.0, z));
            vec3 stone = mix(vec3(0.72, 0.68, 0.6), vec3(0.86, 0.82, 0.74), fhash(pcell + 41.0));
            col = mix(col, stone * (pr < 0.1 ? 1.05 : 0.88), peb);
            detail = 0.3;
          }
        }
      }
      break;
    }
  }

  // The road's edges in pencil (the colour edges of the ground are only a faint line).
  float fade = 1.0 - smoothstep(60.0, 700.0, z);
  // (not in the anime look: there the grass runs over the edge, no line)
  if (uAnime < 0.5) ink = max(ink, pxLine(al - ROAD_HALF, 1.6) * 0.75 * fade);
  if (p0.x != 0.0 && sgn == p0.x && uAnime < 0.5) ink = max(ink, pxLine(al - p0.y, 1.5) * 0.6 * fade);

  // (a field near white is snow, wherever it lies: the pack ice's flat land under no snow line
  // was painted as a meadow, its white crossed with the grass's green shades into teal)
  // (a cool pale field, blue at least as much as red, or one nearly white whatever its tint;
  // a pink carpet of blossom stays a field)
  float fMin = min(col.r, min(col.g, col.b));
  float fMax = max(col.r, max(col.g, col.b));
  // (and beside a snow road, every field: in shade or at dusk its white falls under the
  // tests above, and the meadow's blades and flowers broke through the pack ice)
  if (grass && uAnime > 0.5 && p3.w < 0.5
      && ((fMin > 0.72 && col.b >= col.r) || (fMin > 0.84 && fMax - fMin < 0.1) || int(p3.x + 0.5) == 2)) {
    grass = false;
    snowy = true;
  }
  if (uAnime > 0.5) {
    vec2 w = vec2(mod(dAbs, 2048.0), vLat);
    float farOff = smoothstep(150.0, 700.0, z);
    if (grass) {
      // A painted meadow: one green across the slopes (their strips would draw rings round a
      // hill), broad swells of deep cool green and warm sunlit green, then patches of paint
      // with soft-crisp edges, large ones and, near the lens, small flicks.
      if (slope) col = mix(col, pal(PAL_SLOPES), 0.75);
      // (over the land's own distance: a steep bank's grass keeps its size up the screen)
      w.y = vArc;
      vec3 field0 = col;
      // At the road's very edge the grass is worn: the bare earth of the shoulder shows
      // between the blades.
      // Now and then a bay of worn earth where carts pull over runs a metre or two into the
      // verge, ragged, the blades thinning across it (never beside snow: the drift is there).
      float bay = int(p3.x + 0.5) == 2 ? 0.0
        : smoothstep(0.55, 0.72, noise(vec2(dAbs / 11.0, sgn * 5.0 + 71.0)));
      float bayReach = 0.45 + bay * (0.9 + 0.8 * noise(vec2(dAbs / 1.3, sgn * 3.0 + 9.0)));
      float worn = (1.0 - smoothstep(0.0, bayReach, al - ROAD_HALF)) * step(0.0, al - ROAD_HALF) * (1.0 - townK);
      // (the earth's edge in a thin band: short teeth of grass, not drips across the shoulder)
      worn = smoothstep(0.3, 0.62, worn);
      // (the grass that holds on there stands in tufts: between them the blades are gone,
      // never one blade left alone on the earth)
      // (their outline broken by the blades themselves, never a clean oval of grass)
      float tuftK = smoothstep(0.5, 0.62, noise(vec2(dAbs / 0.55, al / 0.35) + sgn * 3.0 + 41.0)
        + 0.3 * (edgeMp.x - 0.55));
      float bareThr = 0.22 + (0.25 + 0.35 * bay) * worn + 0.25 * worn * (1.0 - tuftK);
      bool bare = overEdge || !inTown && worn > 0.0 && edgeMp.x < bareThr;
      vec2 warp = vec2(noise(w / 9.0 + 4.0), noise(w / 9.0 + 31.0)) - 0.5;
      float big = fbm(w / vec2(70.0, 42.0) + 3.0);
      float mid = noise(w / vec2(13.0, 8.0) + 9.0);
      // (a dry country's grass keeps its straw in the shade: warm, a little cooler, never
      // turned olive green by the greens' own shades)
      float dryK = p2.z;
      vec3 deep = col * mix(vec3(0.6, 0.8, 0.84), vec3(0.74, 0.72, 0.74), dryK);
      vec3 warm = col * vec3(1.02, 1.02, 0.84) + vec3(0.02, 0.015, 0.0);
      col = mix(deep, warm, smoothstep(0.5, 0.53, big * 0.8 + mid * 0.3 + (warp.x - 0.0) * 0.12));
      // A meadow is never one green: broad drifts of olive and of blue-green across it.
      float drift = fbm(w / vec2(120.0, 60.0) + 57.0);
      col *= mix(vec3(1.0), vec3(0.98, 0.95, 0.72), smoothstep(0.55, 0.6, drift) * 0.55);
      col *= mix(vec3(1.0), mix(vec3(0.8, 0.95, 1.02), vec3(0.94, 0.86, 0.78), dryK), (1.0 - smoothstep(0.38, 0.43, drift)) * 0.6);
      // Wind over the meadow: gusts rolling across it, the grass bowing and showing its light
      // side; the painted blades sway with them.
      // (the gusts roll slowly over it, broad: a narrow band racing across slid the grass)
      float wave = noise(vec2(dAbs / 46.0, (vLat - uTime * 2.2) / 16.0) + 7.0);
      float bow = smoothstep(0.58, 0.8, wave) * (1.0 - 0.6 * farOff);
      vec2 g = vec2(vArc, w.x);
      // (only near: farther, a sway that changes from one row of pixels to the next bends the
      // blades into wavy strands; the gusts show there as the grass's light side)
      float sway = (sin(uTime * 1.1 + g.x * 0.5 + g.y * 0.2) * 0.8 + 2.5 * bow) * (1.0 - smoothstep(8.0, 22.0, z));
      // The grass, painted blade by blade: deep green gaps (never grey), the leaf's green,
      // sunlit blades and warm tips.
      // (blade by blade near; farther, where blades would only be a shimmer, broad flat dabs
      // laid across, as the backgrounds paint a field beyond the first few metres)
      float near2 = 1.0 - smoothstep(35.0, 120.0, z);
      vec2 mp = vec2(0.62, 0.3);
      if (near2 > 0.0 && crownGrass) {
        gDx.y *= CROWN_S;
        gDy.y *= CROWN_S;
        mp = meadowPaint(vec2(g.x, g.y * CROWN_S), fwG * vec2(1.0, CROWN_S), sway * 0.5);
        gDx.y /= CROWN_S;
        gDy.y /= CROWN_S;
      } else if (near2 > 0.0) mp = meadowPaint(g, fwG, sway);
      float dab = noise(w / vec2(2.2, 7.0)) * 0.6 + noise(w / vec2(0.8, 2.4) + 3.0) * 0.4;
      float farV = 0.62 + (dab - 0.5) * 0.55 * (1.0 - smoothstep(220.0, 600.0, z));
      float v = mix(farV, mp.x, near2);
      vec3 base0 = col;
      // (the gaps between the blades a soft deeper green, and few: the tile is laid at a steady
      // size on the screen, so its big dark gaps slid along with the rider as holes in the
      // meadow; shallow and small they read as the grass's own shade)
      vec3 gap = col * mix(vec3(0.62, 0.78, 0.72), vec3(0.7, 0.64, 0.54), dryK);
      vec3 light = col * vec3(1.12, 1.1, 0.84) + vec3(0.04, 0.04, 0.0);
      vec3 gc = mix(gap, col, smoothstep(0.12, 0.42, v));
      gc = mix(gc, light, smoothstep(0.66, 0.98, v));
      gc = mix(gc, gc * vec3(1.08, 1.05, 0.68) + vec3(0.06, 0.05, 0.0), mp.y * smoothstep(0.55, 0.95, v) * 0.7 * near2);
      col = gc;
      // Heather (a mauve or pink field): not blades but a low mat of small dabs, the bloom
      // gathered in cushions over olive stems, its light tips in the sun.
      // (judged on the field's own colour, before the meadow's cool greens are laid in)
      // (mauve heather, lilac, pink carpets of flowers: red over green, blue not far under it)
      float heath = smoothstep(0.03, 0.07, min(field0.r - field0.g, field0.b - field0.g + 0.04));
      if (heath > 0.0) {
        // (its border is not cut with a knife: over the last two metres of its field the
        // heather breaks into cushions with the grass between them, a few strays out at the
        // edge; farther off, where cushions are under a pixel, the border only softens)
        float rag = noise(g / vec2(1.3, 0.9) + 77.0) * 0.7 + noise(g / vec2(0.45, 0.32) + 5.0) * 0.3;
        float need = 0.8 * (1.0 - clamp(fieldEdge / 2.2, 0.0, 1.0));
        float soft = 0.04 + 0.3 * smoothstep(40.0, 220.0, z);
        heath *= smoothstep(need - soft, need + soft, rag);
      }
      if (heath > 0.0) {
        float lh = dot(field0, vec3(0.3, 0.59, 0.11));
        // (the meadow's swells of light and shade kept, as a change of value only)
        float swell = clamp(dot(base0, vec3(0.3, 0.59, 0.11)) / max(lh, 0.05), 0.6, 1.2);
        // (heather's mauve, toward purple: not a hot pink paint)
        vec3 bloomC = clamp(vec3(lh) + (field0 - vec3(lh)) * 1.6, 0.0, 1.0) * vec3(0.97, 0.9, 1.02) * swell;
        float cu = noise(g / vec2(1.7, 1.2) + 13.0) * 0.65 + noise(g / vec2(0.55, 0.4) + 29.0) * 0.35;
        // (the stems olive here, brown there; the bloom in three values: the mauve body, its
        // bright tips, the dark between, each step soft as a loaded brush leaves it)
        vec3 stems = mix(vec3(0.34, 0.38, 0.25), vec3(0.4, 0.33, 0.25), noise(g / 2.3 + 61.0));
        stems = mix(stems, field0 * 0.6, 0.3) * swell;
        // (a pale pink field is blossom fallen on fresh grass: green between the petals, and
        // less of it; heather's dark stems are for the mauve moors)
        float paleK = smoothstep(0.66, 0.8, lh);
        stems = mix(stems, pal(PAL_VERGE) * vec3(0.66, 0.84, 0.7) * swell, paleK * 0.9);
        vec3 body = mix(field0, bloomC, 0.55) * 0.92;
        float dv = dabsLod(g, fwG, 0.07, 41.0);
        float hv = dv * 0.55 + cu * 0.45 + 0.07 * paleK;
        vec3 hc = mix(stems, body, smoothstep(0.38, 0.48, hv));
        hc = mix(hc, bloomC, smoothstep(0.52, 0.62, hv));
        hc = mix(hc, bloomC * 1.12 + vec3(0.03), smoothstep(0.7, 0.82, dv) * smoothstep(0.5, 0.6, hv) * 0.6);
        // (far off, the dabs are a calm mauve wash with the cushions' shade in it)
        hc = mix(hc, mix(stems, bloomC, 0.62 + 0.25 * (cu - 0.5)), smoothstep(60.0, 260.0, z));
        col = mix(col, hc, heath);
      }
      col = mix(col, col * vec3(1.08, 1.1, 0.9) + vec3(0.04, 0.04, 0.01), bow * 0.4 * (1.0 - heath));
      // Wildflowers flecked all over in drifts: pink, white, yellow, violet, a few red, and
      // the region's own blooms; small bright dots, larger near the lens.
      float drift2 = fbm(g / vec2(34.0, 22.0) + 91.0);
      // (fewer in dry country: the verge's own green says how lush the land is)
      vec3 vg = pal(PAL_VERGE);
      float lush = 0.25 + 0.75 * smoothstep(0.0, 0.12, vg.g - vg.r);
      // (none on a frosted or cloud-white verge: flowers there read as confetti on the ice)
      lush *= 1.0 - smoothstep(0.78, 0.88, dot(vg, vec3(0.3, 0.59, 0.11)));
      // (most of the grass plain; the flowers gathered in drifts, each mostly one kind)
      float dens = (0.003 + 0.6 * smoothstep(0.56, 0.72, drift2)) * lush * (1.0 - 0.8 * heath);
      // (the wheels' crown is cropped grass: a flower there now and then, no more)
      if (crownGrass) dens *= 0.1;
      float farF = 1.0 - smoothstep(70.0, 260.0, z);
      if (farF > 0.0) {
        vec2 fl = flowersLod(g, fwG, 5.0, dens);
        int blooms = int(p3.z + 0.5);
        int kDrift = int(fhash(floor(g / vec2(26.0, 17.0) + 0.35 * vec2(noise(g / 9.0), noise(g / 9.0 + 4.0)))) * 7.0);
        int k = fl.y < 0.75 ? kDrift : int(fract(fl.y * 4.0) * 7.0);
        vec3 fc = k == 0 ? vec3(0.96, 0.56, 0.72)
          : k == 1 ? vec3(0.98, 0.97, 0.93)
          : k == 2 ? vec3(0.99, 0.86, 0.3)
          : k == 3 ? vec3(0.66, 0.52, 0.92)
          : k == 4 ? vec3(0.9, 0.3, 0.28)
          : blooms > 0 ? pal(PAL_BLOOMS + int(fract(fl.y * 13.7 + float(kDrift) * 0.31) * float(blooms)) % blooms)
          : vec3(0.98, 0.97, 0.93);
        col = mix(col, fc, fl.x * farF);
      }
      if (rowK > 0.0) {
        // Rows of flowers running away from the road: heads crowded on their beds, each a
        // round dab lit on its top, the dark earth of the furrow between the beds; far off,
        // bands of colour, then one wash.
        float t = dAbs / 2.6;
        float bed = 1.0 - smoothstep(0.3, 0.38, abs(fract(t) - 0.5));
        float aaR = clamp(fwG.y / 2.6 * 2.5, 0.0, 1.0);
        bed = mix(bed, 0.6, aaR);
        vec3 furrow = mix(col * 0.55, vec3(0.36, 0.28, 0.2), 0.5);
        vec2 hc2 = vec2(dAbs / 0.22, al / 0.2);
        vec2 hcell = floor(hc2);
        vec2 hj = vec2(fhash(hcell + 7.0), fhash(hcell + 19.0)) - 0.5;
        vec2 hf = fract(hc2) - 0.5 - 0.3 * hj;
        float head = 1.0 - smoothstep(0.31, 0.4, length(hf * vec2(1.0, 1.2)));
        float headNear = 1.0 - smoothstep(8.0, 25.0, z);
        vec3 lit = rowC * (0.85 + 0.25 * fhash(hcell + 3.0)) * (1.0 + 0.25 * smoothstep(0.0, -0.25, hf.y));
        // (between the heads their leaves, in strokes, so pale flowers never sit on grey)
        vec3 leaf = mix(vec3(0.2, 0.42, 0.22), col, 0.25);
        float stroke = noise(vec2(dAbs / 0.09, al / 0.5) + 31.0);
        leaf *= mix(0.78, 1.12, smoothstep(0.35, 0.65, stroke));
        vec3 dabs = mix(mix(leaf, rowC * 0.6, 0.15), lit * 1.08, head);
        vec3 bedC = mix(mix(rowC * 0.95, leaf, 0.25), dabs, headNear);
        if (rowC.g > rowC.r * 1.12 && rowC.g > rowC.b * 1.12) {
          // Green rows (tea, vines): clipped hedges, each one rounded mass, its top lit, its
          // side going into shade toward the furrow, leafy clumps along it, its outline
          // lumpy; the furrow between deep green in their shadow.
          float fr = fract(t) - 0.5;
          float lump = (0.07 * (noise(vec2(al / 0.8, floor(t) * 3.1)) - 0.5) + 0.04 * (noise(vec2(al / 0.22, t * 5.0)) - 0.5))
            * (1.0 - smoothstep(20.0, 70.0, z));
          float hw = 0.4 + lump;
          float hedgeB = 1.0 - smoothstep(hw - 0.03 - aaR * 0.3, hw + 0.03 + aaR * 0.3, abs(fr));
          float across = fr / hw;
          float clump = noise(vec2(dAbs / 0.3, al / 0.35) + 13.0) * 0.6 + noise(vec2(dAbs / 0.1, al / 0.12) + 7.0) * 0.4;
          vec3 deep = rowC * vec3(0.5, 0.62, 0.58);
          vec3 tea = mix(deep, rowC, smoothstep(0.75, 0.05, across));
          tea = mix(tea, rowC * vec3(1.14, 1.12, 0.86) + vec3(0.05, 0.05, 0.0), smoothstep(-0.2, -0.75, across) * 0.75);
          tea *= mix(0.86, 1.1, smoothstep(0.3, 0.7, clump) * (1.0 - smoothstep(40.0, 160.0, z)) + 0.5 * smoothstep(40.0, 160.0, z));
          vec3 gap = mix(rowC * vec3(0.32, 0.42, 0.36), vec3(0.3, 0.26, 0.18), 0.35);
          bedC = tea;
          bed = mix(hedgeB, 0.82, aaR);
          furrow = gap;
        }
        col = mix(furrow, bedC, bed);
      }
      if (crownGrass) {
        // (the crown's grass is cropped short and dusted by the wheels: sun-dried, paler,
        // the track's own dust in it, never deep holes of green in a white road)
        // (the meadow's deep shades are not taken: a pale straw-green whose value only
        // follows the brush a little, never dark teal holes in a white road)
        vec3 dust = pal(PAL_ROAD);
        float l0 = dot(col, vec3(0.3, 0.59, 0.11));
        vec3 straw = mix(pal(PAL_VERGE) * vec3(1.05, 1.1, 0.8), dust * vec3(0.84, 0.9, 0.7), 0.42);
        col = straw * (0.8 + 0.36 * smoothstep(0.15, 0.55, l0));
      }
      if (bare) {
        col = edgeEarth(vec2(mod(dAbs, 2048.0), vLat), dAbs, al, sgn, z, int(p3.x + 0.5) == 1);
        if (uAnime > 0.5 && !overEdge) {
          // (the grass's own shade on the earth: a soft cool rim hugging the blades, the
          // edge of the meadow laid over the earth, never a cut-out shape)
          float hug = 1.0 - smoothstep(0.0, 0.3, bareThr - edgeMp.x);
          col = mix(col, col * vec3(0.66, 0.7, 0.78), hug * hug * 0.62 * (1.0 - smoothstep(25.0, 80.0, z)));
        }
      }
      // (desert: the field's sand, with the meadow's swells of light and shade kept as a change
      // of value only)
      if (p3.w > 3.5) col = ashField(field0, w, z);
      else if (p3.w > 2.5) col = duneSand(field0, w, z)
        * clamp(dot(base0, vec3(0.3, 0.59, 0.11)) / max(dot(field0, vec3(0.3, 0.59, 0.11)), 0.05), 0.8, 1.12);
      else if (p3.w > 1.5) col = seabed(pal(PAL_VERGE), vec2(mod(dAbs, 2048.0), vLat), z, uTime);
      else if (p3.w > 0.5) col = moonDust(pal(PAL_VERGE), vec2(dAbs, vLat), z);
      // Beside a snow road: the snow thrown off it lies in ragged drifts over the verge,
      // thick at the edge and thinning out into the grass, the blades poking through.
      if (int(p3.x + 0.5) == 2 && !inTown) {
        float out1 = al - ROAD_HALF;
        float reachS = 0.6 + 0.9 * noise(vec2(dAbs / 3.3, sgn * 7.0 + 17.0)) + 0.3 * noise(vec2(dAbs / 0.6, sgn + 23.0));
        float driftK = 1.0 - smoothstep(0.2, 1.0, out1 / reachS);
        float flake = noise(vec2(dAbs, al) / 0.35 + 61.0) * 0.6 + noise(vec2(dAbs, al) / 0.12 + 7.0) * 0.4;
        float lay = smoothstep(0.42, 0.52, driftK * 0.85 + flake * 0.3 + (1.0 - edgeMp.x) * 0.15);
        vec3 snowC = pal(PAL_ROAD) * mix(vec3(0.78, 0.84, 0.98), vec3(1.03, 1.02, 1.0), 0.5 + 0.5 * flake);
        col = mix(col, snowC, lay * (1.0 - smoothstep(-0.05, 0.0, -out1 - 0.3)));
      }
      ink *= 0.6;
    } else if (paved && earthP) {
      // A forest village has no stones: the earth beaten hard by feet, paler along the
      // paths they wear, scattered with fallen leaves; it runs out of the road's own earth
      // with no kerb, and tufts of grass hold on along the walls.
      float nearP = 1.0 - smoothstep(18.0, 90.0, z);
      ink = 0.0; // (no stones to pencil)
      vec2 we = vec2(mod(dAbs, 2048.0), vLat);
      col = shoulderEarth(pal(PAL_ROAD), we, z);
      float spill = 1.2 + 1.8 * noise(vec2(dAbs / 3.5, sgn * 5.0 + 3.0)) + 0.5 * noise(vec2(dAbs / 0.7, sgn + 13.0));
      if (surf0 == 1) col = mix(col, pal(PAL_ROAD) * 0.97, 0.9 * (1.0 - smoothstep(0.0, spill, al - ROAD_HALF)));
      col = mix(col, col * 1.08 + 0.02, (1.0 - smoothstep(0.5, 1.8, abs(al - ROAD_HALF - 2.2 - 0.8 * noise(vec2(dAbs / 9.0, sgn))))) * 0.5);
      col *= 0.94 + 0.1 * noise(we / 2.4 + 17.0);
      vec2 lq = we / vec2(0.22, 0.15);
      float leaf = fhash(floor(lq) + 29.0);
      float leafIn = 1.0 - smoothstep(0.25, 0.34, length((fract(lq) - 0.5) * vec2(1.0, 1.7)));
      vec3 leafC = leaf > 0.996 ? vec3(0.78, 0.5, 0.2) : vec3(0.44, 0.5, 0.24);
      if (!desertP) col = mix(col, leafC, step(0.99, leaf) * leafIn * (1.0 - smoothstep(10.0, 35.0, z)) * 0.7);
      float tuft = smoothstep(0.55, 0.75, noise(we / vec2(1.2, 0.5) + 61.0)) * (1.0 - smoothstep(0.3, 1.5, pavedOut - al));
      col = mix(col, pal(PAL_VERGE) * 0.85, tuft);
    } else if (paved) {
      // A town's stones, painted: slabs (setts on the square), each its own warmth, the
      // joints a soft darker line near the lens, worn lighter where people walk; the kerb a
      // row of pale stones along the road, a gutter's shadow at its foot.
      float nearP = 1.0 - smoothstep(18.0, 90.0, z);
      // (laid by hand, not ruled: each row of stones its own length and offset, the joints
      // wavering, some filled with sand so the line breaks; the stones warm ochre, grey or
      // rose, each a little paler on its sunny edge)
      vec2 size = squareP ? vec2(0.45, 0.4) : vec2(0.95, 0.62);
      float rowY = floor((al - ROAD_HALF) / size.y);
      float rowK = fhash(vec2(rowY, 71.0));
      vec2 size2 = vec2(size.x * (0.75 + 0.5 * rowK), size.y);
      vec2 q = vec2(dAbs + 0.07 * sin(al * 5.0 + rowY), al - ROAD_HALF + 0.05 * sin(dAbs * 3.1 + rowY * 2.0)) / size2;
      q.x += squareP ? 0.5 * mod(floor(q.y), 2.0) : rowK * 3.7;
      vec2 cell = floor(q);
      vec2 f = fract(q);
      float h = fhash(cell + 5.0);
      vec3 tint = h < 0.4 ? vec3(1.06, 1.01, 0.91) : h < 0.75 ? vec3(0.95, 0.97, 1.02) : vec3(1.05, 0.96, 0.95);
      col *= mix(vec3(1.0), tint, 0.55) * (0.95 + 0.08 * fhash(cell + 9.0));
      col *= 0.94 + 0.1 * noise(vec2(dAbs, al) / 0.8 + 3.0);
      vec2 jm = min(f, 1.0 - f) * size2;
      float jw = max(0.025, fwG.x * 1.2);
      float joint = 1.0 - smoothstep(jw * 0.5, jw * 1.5, min(jm.x, jm.y));
      joint *= squareP ? 1.0 : smoothstep(0.25, 0.55, noise(vec2(dAbs, al) / 0.9 + 21.0));
      col *= 1.0 + 0.05 * smoothstep(0.75, 0.95, f.y) * nearP;
      col *= 1.0 - (squareP ? 0.22 : 0.12) * joint * nearP;
      if (squareP) col *= 1.0 + 0.08 * smoothstep(0.5, 0.0, length(f - vec2(0.4, 0.62))) * nearP;
      // (worn smooth and paler along the middle of the pavement)
      col = mix(col, col * 1.05 + 0.02, (1.0 - smoothstep(0.4, 1.4, abs(al - ROAD_HALF - 1.6))) * 0.5);
      if (!squareP) {
        float kerb = 1.0 - smoothstep(0.18, 0.22, al - ROAD_HALF);
        col = mix(col, pal(PAL_PAVEMENT) * vec3(1.1, 1.09, 1.06), kerb * 0.9);
        col *= 1.0 - 0.1 * kerb * step(0.5, fract(dAbs / 0.9)) * nearP;
        col *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.06, al - ROAD_HALF));
      }
      // Moss in the joints, nearer the walls.
      col = mix(col, pal(PAL_GARDEN) * 0.8, joint * smoothstep(0.5, 0.8, noise(vec2(dAbs, al) / 1.5)) * 0.35 * nearP);
      if (!squareP && creepAt >= 0.0) {
        // Where the garden's grass leans over the slabs: its soft cool shade on them, a seam
        // of earth where the last stones have sunk, and grass sprouting from the joints for a
        // metre or so in, thinning toward the road.
        float past = pavedOut - al - creepAt;
        float lean = 1.0 - smoothstep(0.0, 0.45 + 0.35 * noise(vec2(dAbs / 0.6, 3.0)), past);
        col = mix(col, col * vec3(0.64, 0.7, 0.8), lean * lean * 0.6);
        float sunk = (1.0 - smoothstep(0.0, 0.12, past)) * smoothstep(0.45, 0.7, noise(vec2(dAbs / 0.8, 17.0)));
        col = mix(col, pal(PAL_ROAD) * vec3(0.72, 0.62, 0.52), sunk * 0.6);
        float sprout = joint * (1.0 - smoothstep(0.2, 1.3, past)) * smoothstep(0.4, 0.7, noise(vec2(dAbs, al) / 0.5 + 33.0));
        col = mix(col, pal(PAL_GARDEN) * vec3(0.8, 0.95, 0.7), sprout * 0.75 * nearP);
      }
    } else if (al >= ROAD_HALF && !water && !river) {
      // Crops and earth painted with the same brush, more quietly.
      float nearC = 1.0 - smoothstep(35.0, 120.0, z);
      vec2 mp = nearC > 0.0 ? meadowPaint(vec2(vLat, w.x), fwG, 0.0) : vec2(0.62);
      float v = mix(0.62, mp.x, nearC);
      col *= mix(vec3(0.72, 0.78, 0.8), vec3(1.1, 1.08, 0.96), smoothstep(0.2, 0.95, v));
    } else if (al < ROAD_HALF && !dustOver) {
      col = animeRoad(col, townDust ? 1 : int(p3.x + 0.5), cobbled(vD) || townSetts, w, dAbs, al, sgn, z, edgeIn, reach, inTown);
      // (on the Moon the rover's track is pressed dust, the land's own grey: the earth road's warm
      // washes and cream turned it an olive green under the bare sun)
      if (p3.w > 0.5 && p3.w < 1.5) col = vec3(dot(col, vec3(0.3, 0.59, 0.11))) * vec3(0.96, 0.97, 1.04);
      if (uAnime > 0.5 && !townSetts && cobK > 0.0) {
        // Where the tarmac stops at the setts: worn thin, the dust of the street on it, a dark
        // broken lip at its very edge.
        float rim = smoothstep(settThr - 0.14, settThr, cobK);
        col = mix(col, col * vec3(1.1, 1.02, 0.86), rim * 0.5);
        col *= 1.0 - 0.22 * smoothstep(settThr - 0.025, settThr, cobK);
      }
      if (!inTown && !townDust && !townSetts && !cobbled(vD) && (surf0 == 0 || surf0 == 3) && p3.w < 0.5 && z < 120.0) {
        // Out in the country the tarmac's edge is not cut: it crumbles into the shoulder in
        // bites, a darker broken lip along them, loose gravel scattered just inside.
        float bite = 0.06 + 0.22 * smoothstep(0.45, 0.8, noise(vec2(dAbs / 1.4, sgn * 11.0 + 5.0)))
          + 0.07 * noise(vec2(dAbs / 0.18, sgn * 13.0));
        if (edgeIn < bite) col = edgeEarth(vec2(mod(dAbs, 2048.0), vLat), dAbs, al, sgn, z, false);
        else {
          col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.05, edgeIn - bite));
          vec2 gq = vec2(dAbs / 0.12, al * sgn / 0.1);
          vec2 gc = floor(gq);
          float gh = hashH(gc + 17.0);
          vec2 gf = fract(gq) - 0.5 - 0.5 * (vec2(hashH(gc + 3.0), hashH(gc + 5.0)) - 0.5);
          float gr = 0.12 + 0.1 * hashH(gc + 9.0);
          float gravel = step(0.9, gh) * (1.0 - smoothstep(gr * 0.7, gr, length(gf)))
            * (1.0 - smoothstep(bite, bite + 0.4, edgeIn)) * (1.0 - smoothstep(4.0, 11.0, z));
          col = mix(col, col * (gf.y > 0.0 ? 1.1 : 0.82), gravel * 0.6);
        }
      }
    }
    // Pencil marks become a few strokes of deeper colour; the ruled road edge goes.
    ink *= 0.4;
  }

  // Shade from the slope; cloud shadows drifting over the land in the sun.
  vec2 sh = shadeN(vNormal, vView);
  float lit = mix(1.0, mix(0.8, 1.04, smoothstep(0.55, 1.0, sh.x)), detail);
  // Slopes turned from the light get single hatching, not a crossed grid.
  float tone = mix(1.0, 0.52 + 0.48 * smoothstep(0.35, 0.85, sh.x), detail);
  float cloud = smoothstep(0.56, 0.7, fbm(vec2(dAbs - uTime * 5.0, vLat * 1.4) / 230.0)) * uSunny * detail * (1.0 - step(0.5, p3.w));
  lit *= 1.0 - 0.14 * cloud;
  tone = min(tone, 1.0 - 0.22 * cloud);
  if (uAnime > 0.5) {
    // Painted light: not a smooth turn of the slope but two values, sun and shade, their
    // border laid with a loaded brush (wandering, a little ragged), as a background is painted.
    vec2 w2 = vec2(dAbs, vLat);
    float brush = (noise(w2 / vec2(11.0, 6.0) + 41.0) - 0.5) * 0.22 + (noise(w2 / 2.2 + 3.0) - 0.5) * 0.06;
    // (on the road, whose tilts are only the land's small ones, the light turns slowly: a
    // hard border there drew a step along the road's middle)
    float sunW = roadPx ? 0.3 : 0.015;
    float sun = smoothstep(-sunW, sunW, sh.x - 0.6 + brush);
    float cl = smoothstep(0.55, 0.58, fbm(vec2(dAbs - uTime * 5.0, vLat * 1.4) / 260.0) + brush * 0.3) * uSunny * detail * (1.0 - step(0.5, p3.w));
    lit = mix(1.0, mix(0.82, 0.98, sun) * (1.0 - 0.16 * cl), detail);
    tone = mix(1.0, mix(0.6, 1.0, sun) * (1.0 - 0.32 * cl), detail);
    if (rocky || snowy) {
      vec2 wr0 = vec2(dAbs, vLat);
      // Rock and snow are painted in two strong values: the sunlit faces warm, the shaded
      // ones a cool violet-blue (never grey or black), the edge between laid with the brush.
      // (the slope's light comes from the ground mesh's facets: the edge is laid wide and
      // pushed about by a broad brush, so the facets' steps never show)
      float brushR = brush * 1.4 + (noise(wr0 / vec2(18.0, 9.0) + 77.0) - 0.5) * 0.18;
      float sunR = smoothstep(-0.07, 0.07, sh.x - 0.6 + brushR);
      vec2 wr = vec2(dAbs, vLat);
      if (rocky) {
        // Strata across the face, bent by the hill; cracks running down; ledges where grass
        // and shrubs hold on.
        float bend = noise(wr / 16.0 + 3.0) * 2.0;
        float strata = noise(vec2(wr.x / 30.0, vH / 1.4 + bend));
        vec3 rl = col * vec3(1.12, 1.05, 0.92) + vec3(0.06, 0.045, 0.02);
        vec3 rs = col * vec3(0.56, 0.58, 0.76) + vec3(0.02, 0.02, 0.05);
        col = mix(rs, rl, sunR);
        col *= 0.88 + 0.2 * smoothstep(0.3, 0.7, strata);
        col *= 1.0 - 0.18 * smoothstep(0.72, 0.76, noise(vec2(wr.x / 1.3, vH / 7.0) + 11.0)) * (1.0 - smoothstep(30.0, 200.0, z));
        float ledge = smoothstep(0.6, 0.66, noise(vec2(wr.x / 9.0, vH / 2.2) + wr.y / 23.0) + 0.1 * (strata - 0.5));
        vec3 gr = pal(PAL_VERGE);
        vec3 grC = mix(gr * vec3(0.55, 0.72, 0.8), gr * vec3(1.08, 1.06, 0.88), sunR);
        col = mix(col, grC, ledge * 0.9);
        float shrub = smoothstep(0.8, 0.84, noise(wr / 1.7 + 7.0)) * (1.0 - smoothstep(60.0, 300.0, z));
        col = mix(col, grC * vec3(0.62, 0.74, 0.7), shrub * 0.85);
      } else {
        // Snow: white in the sun with a warm touch, blue in the shade; long wind strokes.
        vec3 sl = vec3(0.99, 0.975, 0.95);
        vec3 ss = vec3(0.64, 0.73, 0.92);
        // (a flat field is never one white: it heaps in soft billows and drifts, each rounded
        // top in the sun, a cool lavender-blue hollow between them, the hollows' edges laid
        // with the brush)
        float bil = noise(wr / vec2(11.0, 6.0) + 23.0) * 1.2 + 0.35 * brushR;
        float hollow = (1.0 - smoothstep(0.3, 0.52, bil)) * (1.0 - smoothstep(120.0, 500.0, z));
        col = mix(ss, sl, sunR);
        col = mix(col, col * vec3(0.84, 0.83, 0.95), hollow * 0.7);
        col = mix(col, col * vec3(1.02, 1.0, 0.96), smoothstep(0.75, 0.95, bil));
        col *= 0.95 + 0.07 * noise(vec2(wr.x / 7.0, wr.y / 1.3) + 5.0);
        float glit = step(0.985, fhash(floor(wr / 0.07))) * (1.0 - smoothstep(4.0, 30.0, z)) * sunR;
        col = mix(col, vec3(1.0), glit * 0.8);
      }
      // A cloud's shadow passing: the shade's colour, not grey.
      col = mix(col, col * vec3(0.7, 0.76, 0.92), cl * 0.6);
      lit = 1.0;
      tone = mix(1.0, mix(0.6, 1.0, sunR), detail);
    }
  }
  col *= lit;

  // Distance fades every colour into the look's haze, and the pencil with it.
  float haze = smoothstep(uDrawM * 0.06, uDrawM * 0.95, z);
  // (the painted land stays green far off: the air is laid over it in the style pass)
  col = mix(col, pal(PAL_HAZE), haze * (uAnime > 0.5 ? 0.3 : 0.88));
  tone = mix(tone, 1.0, haze);
  ink *= 1.0 - haze;

  // (under the sea all of it, the road too, is seen through the water: cooled toward it)
  if (p3.w > 1.5 && p3.w < 2.5) col = col * vec3(0.9, 0.98, 1.0) + vec3(0.0, 0.02, 0.035);
  oAlbedo = vec4(col, tone);
  oAux = aux(river ? 9020.0 : 6.0, z);
  oInk = vec4(ink, sh.y, 0.0, 1.0);
}
`;

/**
 * Cast shadows (laid on the land by gl-solids, along the sun): only their strength, into the
 * ink layer's third channel, fading with distance. The style pass washes and hatches them.
 */
export const SHADOW_FS = /* glsl */ `#version 300 es
precision highp float;
${NOISE}
uniform float uDrawM;
uniform float uShadow;
uniform float uCanopy;  // 1: the trees' crowns cast their own (dappled) shadows
uniform float uOrigin;
uniform float uTime;
in vec3 vView;
in vec2 vGround;        // d (from the origin), lateral
flat in float vId;
layout(location = 2) out vec4 oInk;

/** Coins of sunlight through the leaves: round flecks, two sizes, trembling as leaves move. */
float flecks(vec2 w, float cellM, float seed) {
  vec2 c = w / cellM;
  vec2 cell = floor(c);
  float lit = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 k = cell + vec2(float(i), float(j));
      float h = fhash(k + seed);
      if (h > 0.3) continue;
      vec2 at = k + 0.5 + (vec2(fhash(k + seed + 3.1), fhash(k + seed + 7.7)) - 0.5) * 0.7;
      at += 0.06 * vec2(sin(uTime * 1.7 + h * 40.0), cos(uTime * 1.3 + h * 23.0));
      float r = 0.08 + 0.1 * fhash(k + seed + 1.9);
      lit = max(lit, (1.0 - smoothstep(r * 0.6, r, length((c - at) * vec2(0.75, 1.0)))) * (0.55 + 0.45 * h / 0.3));
    }
  return lit;
}

void main() {
  float z = vView.z;
  if (z < 1.5) discard;
  float k = uShadow * (1.0 - smoothstep(uDrawM * 0.04, uDrawM * 0.4, z));
  if (vId > 1.5) {
    if (uCanopy < 0.5) discard;
    vec2 w = vec2(vGround.x + uOrigin, vGround.y);
    // Fade the flecks out where they would be under a pixel.
    float px = length(fwidth(w));
    float near = 1.0 - smoothstep(0.08, 0.2, px);
    float light = max(flecks(w, 0.45, 0.0), 0.8 * flecks(w, 1.0, 31.0)) * near;
    k *= 0.75 * (1.0 - 0.85 * light);
  }
  oInk = vec4(0.0, 0.0, k, 1.0);
}
`;

export const SOLID_VS = /* glsl */ `#version 300 es
precision highp float;
${PROJECT}
layout(location = 0) in vec4 aA; // d, road drift, road elevation, lateral
layout(location = 1) in vec4 aB; // height, look, palette column, id
layout(location = 2) in vec4 aC; // u, v (metres on the surface), material, surface width
layout(location = 3) in vec4 aD; // the land's part of the height (it settles far off)
out vec3 vView;
out vec2 vLocal;
out vec2 vGround;
out vec2 vUV;
flat out int vLook;
flat out int vColour;
flat out float vId;
flat out int vMat;
flat out float vWidth;
flat out float vEave;
out float vInto;
uniform float uTime;
uniform vec2 uWind;
void main() {
  float up = aB.x - aD.x + aD.x * landShare(aA.x);
  float d = aA.x;
  // Bunting: the strings swing a little, the flags' tips (v = 1) flap along the road.
  if (aB.w > 9029.5 && aB.w < 9031.5) {
    float wind = 0.4 + uWind.x + uWind.y;
    up += sin(uTime * 1.4 + aA.w * 0.35 + aA.x * 0.2) * 0.05 * wind;
    float tip = aB.w > 9030.5 ? clamp(aC.y, 0.0, 1.0) : 0.0;
    d += (sin(uTime * 7.0 + aA.w * 1.9 + aA.x) * 0.12 + 0.1 * uWind.y) * tip * wind;
    up += sin(uTime * 5.3 + aA.w * 2.3) * 0.05 * tip * wind;
  }
  gl_Position = project(d, aA.y, aA.z, aA.w, up, vView);
  vLocal = vec2(aA.x + aA.w, aB.x);
  vGround = vec2(aA.x, aA.w);
  vUV = aC.xy;
  vLook = int(aB.y + 0.5);
  vColour = int(aB.z + 0.5);
  vId = aB.w;
  vMat = int(aC.z + 0.5);
  vWidth = aC.w;
  vEave = aD.y;
  vInto = aD.z;
}
`;

/**
 * What is built, in flat washes from the palette, shaded by its faces, with the details a
 * pen gives it: leafy hedges; house fronts with their windows (lit at dusk), shutters, sills
 * and doors; tiled roofs in courses; coursed stone; planks.
 */
export const SOLID_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${AUX}
${SHADE}
${NOISE}
${LINES}
${PALETTE_GLSL}
uniform sampler2D uPalette;
uniform float uDrawM;
uniform float uLamps;
uniform float uAnime; // 1: the painted anime look
uniform float uOrigin; // ride distance of the course's origin (vGround is from it)
uniform sampler2D uLeaves; // anime: painted leaf clumps (gl-anime-paint), R value, A cover
in vec3 vView;
in vec2 vLocal;
in vec2 vUV;
flat in int vLook;
flat in int vColour;
flat in float vId;
flat in int vMat;
flat in float vWidth;
flat in float vEave;
in float vInto;
in vec2 vGround;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;
layout(location = 2) out vec4 oInk;

vec3 pal(int i) { return texelFetch(uPalette, ivec2(i, vLook), 0).rgb; }
vec2 seedOf(float id) { return vec2(fract(id * 0.1371) * 40.0, fract(id * 0.0773) * 40.0); }

/** A box's outline, px wide: distance to the edge of a rectangle of half-sizes h. */
float boxEdge(vec2 p, vec2 h) {
  vec2 q = abs(p) - h;
  return max(q.x, q.y);
}

void main() {
  float z = vView.z;
  // Nothing built stands between the lens and the riders; wires only from a little way off.
  // Hedges stop eight metres off (a slab of leaves would fill the screen's edge).
  // Thin things are not drawn right at the lens, where they would be bars across the screen:
  // wires, hedges, lamp posts, bunting.
  // (what the road goes through or under is kept: it is all round the lens there)
  bool span = vId > 9049.5 && vId < 9069.5;
  // (a hedge gives way near the lens raggedly, leaf by leaf, not along a ruled cut: at the
  // same place on its top and on its sides, so no slab of its top is left lying on the grass)
  float hedgeAt = mod(vGround.x + uOrigin, 2048.0);
  // (and rounded over the top like a clipped bush's end, its leaves ragged)
  float hedgeCut = 7.2 + 1.6 * noise(vec2(hedgeAt / 2.4, 3.0))
    + 1.3 * smoothstep(0.2, 2.2, vLocal.y) * smoothstep(0.2, 2.2, vLocal.y)
    + 0.45 * noise(vec2(hedgeAt / 0.28, vLocal.y / 0.28 + vGround.y));
  if ((z < 4.0 && !span) || (abs(vId - 9006.0) < 0.5 && z < 40.0)
      || (vId < 9001.5 && abs(vId - 9000.0) > 0.5 && z < hedgeCut)
      || (vId > 9006.5 && vId < 9008.5 && z < 6.0) || (vId > 9029.5 && vId < 9031.5 && z < 7.0))
    discard;
  vec3 col = pal(vColour);
  vec2 sh = shadeOf(vView);
  // A face turned to the light is lit, the other in a soft shade.
  float lit = smoothstep(-0.3, 0.8, sh.x);
  if (uAnime > 0.5) {
    // Painted: a face is in the sun or in the shade, and its wash is uneven (weathered,
    // stained, sun-faded), in broad soft blots, cooler low down where the damp rises.
    lit = smoothstep(0.38, 0.42, sh.x);
    float blot = noise(vLocal * 0.45 + seedOf(vId)) * 0.6 + noise(vLocal * 1.3 + 3.0) * 0.4;
    col *= 0.9 + 0.18 * blot;
    // (not on what the road goes through or under: their heights are from the road, and a
    // viaduct's piers stand far below it, where this would draw a band across them)
    if (!span) col = mix(col, col * vec3(0.9, 0.92, 0.98), (1.0 - smoothstep(0.0, 1.0, vLocal.y)) * 0.35);
  }
  col *= mix(0.8, 1.03, lit);
  float tone = mix(0.62, 1.0, lit);
  float ink = 0.0;
  float near = 1.0 - smoothstep(40.0, 160.0, z);
  float u = vUV.x;
  float v = vUV.y;
  float seed = fhash(vec2(vId, 3.1));
  if (vId < 9001.5 && uAnime > 0.5) {
    // A hedge painted in clumps of leaves like the crowns: each lit on its top, deep between.
    vec4 lv = texture(uLeaves, vec2(mod(vLocal.x, 240.0), vLocal.y) / 2.4 + seedOf(vId));
    // (its top a row of rounded bushes, each its own height, leaves breaking the outline)
    float bu = u / 1.15;
    float bx = fract(bu) - 0.5;
    float cap = 0.95 + 0.75 * fhash(vec2(floor(bu), vId)) + 0.9 * sqrt(max(0.0, 0.25 - bx * bx));
    if (v > cap + 0.3 * (lv.r - 0.4)) discard;
    float l = mix(0.15, 0.6, lit) + (lv.r - 0.38) * 1.25 + 0.12 * smoothstep(0.0, 2.0, vLocal.y);
    vec3 c = pal(vColour);
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.3);
    col = mix(c * vec3(0.4, 0.56, 0.5), c * vec3(0.86, 0.95, 0.88), smoothstep(0.08, 0.14, l));
    col = mix(col, c * vec3(1.14, 1.12, 0.8) + vec3(0.06, 0.06, 0.0), smoothstep(0.5, 0.56, l));
    if (abs(vId - 9000.0) < 0.5) {
      // A creeper's leaves are darker and cooler than a clipped hedge's.
      col *= vec3(0.78, 0.84, 0.8);
      if (vMat == 4) {
        // A fern's frond: leaflets in pairs out from a dark rib, gaps between them, each
        // leaflet lit toward its tip, the frond fresher and yellower than the wall's creeper.
        float t = v / 0.6;
        float au = abs(u);
        float saw = fract(t * 9.0 - au * 0.9);
        if (au > 0.12 && saw > 0.78 - 0.2 * t) discard;
        if (au > 0.95 - 0.5 * saw) discard;
        vec3 fc = pal(vColour) * vec3(0.9, 1.08, 0.72) + vec3(0.03, 0.04, 0.0);
        col = mix(fc * vec3(0.5, 0.62, 0.5), fc, smoothstep(0.1, 0.5, l));
        col = mix(col, fc * 1.2 + vec3(0.05, 0.05, 0.0), smoothstep(0.4, 0.9, au) * smoothstep(0.3, 0.6, l) * 0.6);
        col = mix(col, fc * 0.45, (1.0 - smoothstep(0.05, 0.1, au)) * 0.7);
      } else if (vMat > 0) {
        // In flower (a bougainvillea, 1): magenta bracts in bunches on the clumps, thickest
        // along the top where it spills over, pinker in the sun, a deep wine in the shade.
        // A wisteria (2): lilac strands hanging, thickest low down. Roses (3): red heads
        // dotted over it, smaller and fewer.
        bool wis = vMat == 2;
        bool rose = vMat == 3;
        float cl = smoothstep(0.42, 0.56, noise(vLocal * 2.6 + 17.0)
          + (wis ? 0.25 - 0.4 * (v / 0.6) : 0.3 * (v / 0.6) - 0.12));
        vec2 bs = wis ? vec2(9.0, 3.2) : rose ? vec2(12.0, 12.0) : vec2(9.0, 10.0);
        float b0 = rose ? 0.5 : 0.38;
        float br = smoothstep(b0, b0 + (rose ? 0.06 : 0.1), noise(vLocal * bs + 5.0) + 0.35 * (lv.r - 0.4));
        if (!wis && !rose) {
          // (the bougainvillea's bracts in round bunches, about 40 cm, on the lit tops of the
          // leaf clumps: fine noise here only flickered into pink and green pixels)
          float bunch = noise(vLocal * vec2(2.4, 2.8) + 5.0) * 0.7 + 0.3 * noise(vLocal * 5.5 + 11.0);
          float bv = bunch + 0.45 * (lv.r - 0.4) + 0.12 * (v / 0.6);
          br = smoothstep(0.4, 0.45, bv);
          // (each bunch round: its rim in the wine shade, its heart lit pink)
          l += 0.5 * smoothstep(0.45, 0.62, bv) - 0.15;
        }
        vec3 dk = wis ? vec3(0.36, 0.28, 0.56) : rose ? vec3(0.55, 0.08, 0.14) : vec3(0.5, 0.1, 0.3);
        vec3 md = wis ? vec3(0.62, 0.52, 0.88) : rose ? vec3(0.88, 0.22, 0.3) : vec3(0.86, 0.26, 0.56);
        vec3 hl = wis ? vec3(0.84, 0.78, 0.98) : rose ? vec3(1.0, 0.6, 0.6) : vec3(0.97, 0.56, 0.74);
        vec3 bract = mix(dk, md, smoothstep(0.12, 0.32, l));
        bract = mix(bract, hl, smoothstep(0.48, 0.6, l) * 0.7);
        col = mix(col, bract, (rose ? 1.0 : cl) * br);
      }
    }
    tone = 1.0;
  } else if (vId < 9001.5) {
    // Leaves: a mottled wash, lighter toward the top, and pencil scallops near the lens.
    float n = noise(vLocal * vec2(1.1, 1.6));
    col *= 0.86 + 0.22 * n;
    float m = noise(vLocal * vec2(2.6, 3.4) + 7.0);
    ink = smoothstep(0.66, 0.72, m) * (1.0 - smoothstep(0.74, 0.8, m)) * 0.55 * (1.0 - smoothstep(20.0, 90.0, z));
    tone = min(tone, 0.75 + 0.3 * n);
  } else if (uAnime > 0.5 && abs(vId - 9003.0) < 0.5) {
    // A dry-stone wall: flat stones laid in rough courses without mortar, dark gaps between
    // them, each stone its own grey or warm brown, lit on its upper edge; lichen spots, moss
    // gathering at the foot and over the top.
    float along = mod(vGround.x + uOrigin, 2048.0);
    vec3 c = pal(vColour);
    if (abs(u) + abs(v) < 1e-4) {
      float m = noise(vec2(along * 0.9, vGround.y * 3.0) + 5.0);
      col = mix(c * 0.95, vec3(0.42, 0.52, 0.26), smoothstep(0.4, 0.6, m) * 0.8);
    } else {
      float rowH = 0.2;
      float shift = 0.15 * noise(vec2(along * 0.8, 3.0));
      float row = floor(v / rowH + shift);
      float rv = fract(v / rowH + shift);
      float len = 0.3 + 0.25 * fhash(vec2(row, 3.0));
      // (the joints leaning, and every stone its own length)
      float x = along / len + fhash(vec2(row, 7.0)) * 3.0 + (rv - 0.5) * 0.35 * (fhash(vec2(floor(along / len), row)) - 0.5);
      x += 0.45 * noise(vec2(along / len * 0.7, row * 3.1));
      float sx = fract(x);
      vec2 cell = vec2(floor(x), row);
      float h = fhash(cell);
      vec3 stoneC = h < 0.5 ? c : h < 0.8 ? c * vec3(1.06, 0.98, 0.88) : c * vec3(0.9, 0.94, 1.0);
      stoneC *= (0.88 + 0.22 * fhash(cell + 4.0)) * (0.9 + 0.2 * smoothstep(0.2, 0.9, rv));
      float gap = 1.0 - smoothstep(0.012, 0.03, min(min(sx, 1.0 - sx) * len, min(rv, 1.0 - rv) * rowH));
      float fine = 1.0 - smoothstep(25.0, 90.0, z);
      col = mix(c, stoneC, 0.35 + 0.65 * fine);
      col = mix(col, c * 0.25, gap * 0.8 * fine);
      float lich = smoothstep(0.72, 0.8, noise(vec2(along, v) * 4.0 + seed * 7.0));
      col = mix(col, vec3(0.82, 0.8, 0.52), lich * 0.45 * fine);
      float moss = smoothstep(0.5, 0.7, noise(vec2(along * 0.7, v * 2.0) + 9.0)) * (1.0 - smoothstep(0.0, 0.35, v));
      col = mix(col, vec3(0.36, 0.48, 0.24), moss * 0.7);
    }
    col *= mix(0.78, 1.03, lit);
    tone = mix(0.65, 1.0, lit);
    ink = 0.0;
  } else if (uAnime > 0.5 && abs(vId - 9002.0) < 0.5) {
    // A wooden fence weathered silver in places: grain in long strokes along the rails,
    // their tops catching the light, a knot here and there; the posts darker and damp at the
    // foot, green with moss where the grass meets them.
    float along = mod(vGround.x + uOrigin, 2048.0);
    vec3 wood = pal(vColour);
    float weather = smoothstep(0.3, 0.7, noise(vec2(along / 6.0, 3.0)));
    wood = mix(wood, vec3(0.6, 0.58, 0.54) * (0.9 + 0.2 * dot(wood, vec3(0.3, 0.59, 0.11))), 0.25 + 0.4 * weather);
    float fineW = 1.0 - smoothstep(12.0, 50.0, z);
    float grain = noise(vec2(along * 1.2, v * 38.0) + seed * 9.0);
    wood *= 1.0 + (0.16 * smoothstep(0.55, 0.8, grain) - 0.12 * smoothstep(0.5, 0.2, grain)) * fineW;
    // (the rails' tops, a thin light edge; the underside in shade)
    float railTop = 1.0 - smoothstep(0.0, 0.02, min(abs(v - 0.58), abs(v - 0.98)));
    float railBot = 1.0 - smoothstep(0.0, 0.02, min(abs(v - 0.5), abs(v - 0.9)));
    wood = mix(wood, wood * 1.25 + vec3(0.05, 0.04, 0.02), railTop * 0.8);
    wood *= 1.0 - 0.25 * railBot;
    float knot = 1.0 - smoothstep(0.04, 0.07, length(vec2(fract(along / 1.7) - 0.5, (v - 0.54) * 1.6)));
    wood = mix(wood, wood * 0.55, knot * fineW * step(0.7, fhash(vec2(floor(along / 1.7), 5.0))));
    // (the foot of the posts damp, moss coming up out of the grass)
    float foot = 1.0 - smoothstep(0.05, 0.35, v + 0.08 * noise(vec2(along * 6.0, 2.0)));
    wood = mix(wood, wood * vec3(0.62, 0.66, 0.6), foot * 0.6);
    wood = mix(wood, vec3(0.38, 0.5, 0.28), foot * smoothstep(0.45, 0.7, noise(vec2(along * 3.0, v * 6.0))) * 0.7);
    col = wood * mix(0.78, 1.04, lit);
    tone = mix(0.66, 1.0, lit);
    ink *= 0.5;
  } else if (uAnime > 0.5 && abs(vId - 9004.0) < 0.5) {
    // A guardrail by the sea, painted white: the rail pressed with a groove along its middle,
    // its top lip catching the light, rust bleeding from a bolt here and there in streaks
    // down it; the posts the same white, grey with road dust at their feet.
    float along = mod(vGround.x + uOrigin, 2048.0);
    vec3 paint = vec3(0.93, 0.93, 0.9);
    vec3 c = paint;
    if (v > 0.4) {
      float k = (v - 0.42) / 0.3;
      c *= mix(1.0, 0.78, smoothstep(0.38, 0.45, k) * (1.0 - smoothstep(0.58, 0.65, k)));
      c = mix(c, vec3(1.0), smoothstep(0.84, 0.95, k) * 0.6);
      c *= mix(1.0, 0.86, 1.0 - smoothstep(0.0, 0.12, k));
      float bolt = noise(vec2(along / 3.0, 7.0));
      float rust = smoothstep(0.62, 0.8, bolt) * (0.6 + 0.4 * noise(vec2(along / 0.15, v / 0.06)));
      c = mix(c, vec3(0.62, 0.38, 0.24), rust * 0.6);
    } else {
      c = mix(c * vec3(0.78, 0.76, 0.72), c, smoothstep(0.0, 0.3, v));
    }
    // (rain has run the rust down below the rail onto the post)
    float drip = smoothstep(0.66, 0.82, noise(vec2(along / 0.35, 3.0))) * (1.0 - smoothstep(0.3, 0.45, v)) * smoothstep(0.05, 0.3, v);
    c = mix(c, vec3(0.66, 0.46, 0.32), drip * 0.35);
    col = c * mix(0.8, 1.04, lit);
    tone = mix(0.7, 1.0, lit);
    ink *= 0.4;
  } else if (vMat >= 9 && vMat <= 11 && z < 600.0) {
    // The far countries' houses, each built its own way (gl-places): a wooden frame over
    // white plaster in the East, earth plaster in the desert, woven cane in the jungle.
    float lf = mix(0.8, 1.03, lit);
    float far_ = smoothstep(350.0, 800.0, z);
    vec3 own = col;
    float fl = floor(v / 2.9);
    float fv = v - fl * 2.9;
    if (vMat == 9) {
      // Posts at each bay and a beam at each floor in dark wood, the plaster between them
      // white; over the ground floor's openings a lattice of thin slats, the dark room
      // behind; above, paper screens in a grid of light wood, glowing when the lamps are lit.
      float bays = max(1.0, floor(vWidth / 1.8));
      float bw = vWidth / bays;
      float bi = floor(u / bw);
      float xb = u - bi * bw;
      float post = min(xb, bw - xb);
      float beam = min(fv, 2.9 - fv);
      vec3 wood = vec3(0.3, 0.2, 0.14) * lf;
      col = mix(vec3(0.97, 0.95, 0.89), own, 0.25) * lf;
      bool open_ = v > 0.5 && fv > 0.4 && fv < 2.25 && post > 0.1 && u > 0.2 && u < vWidth - 0.2
        && fhash(vec2(bi, vId + fl * 3.0)) < 0.8;
      if (open_) {
        if (fl < 0.5) {
          float slat = smoothstep(0.35, 0.5, fract(u / 0.1)) * (1.0 - smoothstep(0.8, 0.95, fract(u / 0.1)));
          vec3 room = uLamps > 0.5 ? vec3(0.95, 0.72, 0.42) : vec3(0.13, 0.11, 0.1);
          col = mix(room, wood * 1.3, slat);
        } else {
          vec2 g = vec2(fract(u / 0.42), fract(fv / 0.38));
          float bar = 1.0 - smoothstep(0.04, 0.08, min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y)));
          vec3 paper = uLamps > 0.5 ? vec3(1.0, 0.84, 0.56) : vec3(0.96, 0.93, 0.83) * lf;
          col = mix(paper, wood * 1.6, bar * 0.85);
        }
        tone = 1.0;
      } else if (fl < 0.5 && fv < 0.9) {
        // Under the openings, boards; at the very foot a course of stone.
        col = wood * (1.15 + 0.1 * step(0.5, fract(v / 0.22)));
      }
      float tm = 1.0 - smoothstep(0.05, 0.09, min(post, beam));
      col = mix(col, wood * (0.92 + 0.14 * noise(vec2(u * 3.0, v * 0.5))), tm);
      if (v < 0.35) col = vec3(0.6, 0.58, 0.54) * lf;
      // A cloth hung in one doorway of some houses, split in panels, in deep indigo.
      if (fl < 0.5 && open_ && fhash(vec2(vId, 51.0)) < 0.5 && bi < 0.5 && fv > 1.4)
        col = mix(vec3(0.2, 0.26, 0.42), vec3(0.6, 0.62, 0.7), step(0.92, fract(u / (bw / 3.0)))) * lf;
    } else if (vMat == 10) {
      // Earth smoothed on by hand, in patches; few, small, deep windows; a rounded door
      // painted blue or rust; a wooden lintel over each window; the corners rounded off.
      col = own * (0.94 + 0.12 * noise(vec2(u * 0.7, v * 0.9) + seed * 5.0));
      col *= mix(vec3(1.03, 0.99, 0.94), vec3(0.97, 0.98, 1.01), noise(vec2(u * 0.25, v * 0.3) + seed * 3.0));
      float bays = max(1.0, floor(vWidth / 3.4));
      float bw = vWidth / bays;
      float bi = floor(u / bw);
      float bx = u - (bi + 0.5) * bw;
      bool door = fl < 0.5 && fhash(vec2(bi, vId)) < 0.35 + 0.65 * step(bays - 0.5, 0.5);
      vec2 hh = door ? vec2(0.48, 1.05) : vec2(0.3, 0.36);
      vec2 cc = door ? vec2(0.0, 1.05) : vec2(0.0, 1.7);
      vec2 p = vec2(bx, fv) - cc;
      float e = boxEdge(p, hh);
      if (door && p.y > hh.y - hh.x) e = max(e, length(vec2(p.x, p.y - (hh.y - hh.x))) - hh.x);
      bool inside_ = v > 0.0 && u > 0.35 && u < vWidth - 0.35 && fl < 4.0;
      if (inside_ && e < 0.0) {
        float dc = fhash(vec2(vId, 31.0));
        vec3 doorC = dc < 0.45 ? vec3(0.24, 0.52, 0.64) : dc < 0.75 ? vec3(0.6, 0.34, 0.22) : vec3(0.3, 0.56, 0.48);
        bool glow = uLamps > 0.5 && fhash(vec2(bi + fl * 7.0, vId)) < 0.6;
        col = door ? doorC * lf * (0.92 + 0.1 * step(0.5, fract(bx / 0.16))) : (glow ? vec3(0.98, 0.78, 0.42) : vec3(0.16, 0.12, 0.11));
        // The reveal's shadow inside the top and the sun's side.
        if (!glow) col *= mix(0.7, 1.0, smoothstep(0.0, 0.14, -max(p.y - hh.y, 0.0) - e));
        tone = 1.0;
      } else if (inside_ && !door && abs(p.x) < hh.x + 0.16 && p.y > hh.y && p.y < hh.y + 0.13) {
        col = vec3(0.46, 0.33, 0.22) * lf;
      }
      col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.7, min(u, vWidth - u)));
      // A coat of whitewash on some, flaking at the foot.
      if (fhash(vec2(vId, 33.0)) < 0.3 && !(inside_ && e < 0.0))
        col = mix(col, vec3(0.95, 0.92, 0.86) * lf, 0.75 * smoothstep(0.3, 0.9 + 0.4 * noise(vec2(u * 2.0, seed)), v));
    } else {
      // Split cane woven upright, bound across by lashings; window holes without glass, a
      // mat propped open over each on a stick.
      float cane = fract(u / 0.12);
      col = own * (0.84 + 0.2 * smoothstep(0.05, 0.4, cane) * (1.0 - smoothstep(0.7, 0.98, cane)));
      col *= 0.94 + 0.12 * fhash(vec2(floor(u / 0.12), vId));
      float lash = 0.5 - abs(fract(v / 0.75) - 0.5);
      col = mix(col, own * 0.62, (1.0 - smoothstep(0.03, 0.06, lash)) * 0.7);
      float bays = max(1.0, floor(vWidth / 2.8));
      float bw = vWidth / bays;
      float bi = floor(u / bw);
      float bx = u - (bi + 0.5) * bw;
      bool door = fl < 0.5 && fhash(vec2(bi, vId)) < 0.3 + 0.7 * step(bays - 0.5, 0.5);
      vec2 hh = door ? vec2(0.45, 0.95) : vec2(0.45, 0.38);
      vec2 cc = door ? vec2(0.0, 0.95) : vec2(0.0, 1.45);
      vec2 p = vec2(bx, fv) - cc;
      float e = boxEdge(p, hh);
      bool inside_ = v > 0.0 && u > 0.3 && u < vWidth - 0.3 && fl < 3.0;
      if (inside_ && e < 0.0) {
        bool glow = uLamps > 0.5 && fhash(vec2(bi + fl * 5.0, vId)) < 0.6;
        col = glow ? vec3(0.98, 0.74, 0.4) : vec3(0.12, 0.1, 0.08);
        if (door) col = own * 0.55 * (0.9 + 0.15 * step(0.5, fract(u / 0.12)));
        tone = 1.0;
      } else if (inside_ && !door && abs(p.x) < hh.x + 0.1 && p.y > hh.y && p.y < hh.y + 0.32) {
        // The propped mat, its underside in shade.
        col = own * vec3(0.7, 0.66, 0.6) * (0.9 + 0.12 * step(0.5, fract(u / 0.1)));
      }
      col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.5, min(u, vWidth - u)));
    }
    col = mix(col, own * lf, far_ * 0.6);
    if (uAnime > 0.5 && vEave > 0.5 && v < vEave + 0.01) {
      float rag = (noise(vec2(u * 1.3, seed * 9.0)) - 0.5) * 0.3;
      col = mix(col, col * vec3(0.68, 0.72, 0.88), smoothstep(vEave - 1.4 + rag, vEave - 0.3 + rag, v) * 0.7);
    }
    col *= mix(vec3(0.8, 0.84, 0.86), vec3(1.0), smoothstep(-0.2, 0.9 + 0.3 * noise(vec2(u, seed)), v));
  } else if (vMat == 12) {
    // Thatch: straw laid in thick courses, combed down the slope, each roof its own gold;
    // the eave a shaggy fringe in shade, the ridge catching the light.
    float strand = noise(vec2(u * 7.0, v * 0.7) + seed * 9.0);
    float course_ = fract(v / 0.75);
    col *= 0.84 + 0.24 * strand;
    col *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.3, course_));
    col *= mix(vec3(1.05, 1.0, 0.88), vec3(0.9, 0.93, 0.98), noise(vec2(u * 0.3, v * 0.3) + seed * 4.0));
    if (vEave > 0.5) {
      float fringe = 0.1 + 0.22 * noise(vec2(u * 4.0, seed * 3.0));
      if (v < fringe && z > 3.0) discard;
      col *= 1.0 - 0.32 * (1.0 - smoothstep(fringe, fringe + 0.45, v));
      col = mix(col, col * 1.14 + 0.03, smoothstep(vEave - 0.4, vEave - 0.05, v) * lit);
    }
    tone = min(tone, 0.9);
  } else if ((vMat == 1 || (vMat >= 4 && vMat <= 7) || (vMat >= 13 && vMat <= 15)) && z < 600.0) {
    // A house front: bays of windows, floor by floor; a door or two on the ground floor
    // (past 600 m only its wash: the windows have faded into it).
    bool shop = vMat == 6 || vMat == 7 || vMat == 14;
    int mat = vMat == 6 ? 1 : vMat == 7 ? 5 : vMat == 14 ? 13 : vMat;
    col *= 0.96 + 0.08 * seed;
    // (the light on this face, as the wash took it: kept when the colour is repainted)
    float lf = mix(0.8, 1.03, lit);
    // A chalet: the ground floor white plaster over its stone foot, the floors above in
    // boards gone dark honey or brown in the sun, each house its own wood.
    bool chaletW = mat == 15;
    if (chaletW) {
      bool upper = v > 2.75 + 0.06 * noise(vec2(u * 3.0, seed * 7.0));
      float hw = fhash(vec2(vId, 33.0));
      vec3 wood = hw < 0.35 ? vec3(0.58, 0.38, 0.22) : hw < 0.7 ? vec3(0.48, 0.31, 0.19) : vec3(0.66, 0.46, 0.27);
      col = (upper ? wood : vec3(0.95, 0.93, 0.88)) * lf * (0.96 + 0.08 * seed);
      // (the floor's beam between them, its shadow under it)
      if (abs(v - 2.75) < 0.12) col = wood * 0.75 * lf;
      mat = upper ? 4 : 5;
    }
    if (uAnime > 0.5 && mat != 4 && mat != 13 && !chaletW && !(abs(vId - 9008.0) < 0.5)) {
      // A painted town: each house its own colour, as in an old harbour town: cream, butter,
      // apricot, rose, sage, powder blue, ochre, white; laid over the region's own wall
      // colour (more where its walls are pale), so each country keeps its tone.
      float hc = fhash(vec2(vId, 17.0));
      vec3 paint = hc < 0.16 ? vec3(0.97, 0.91, 0.76)
        : hc < 0.3 ? vec3(0.99, 0.85, 0.58)
        : hc < 0.42 ? vec3(0.97, 0.75, 0.62)
        : hc < 0.52 ? vec3(0.93, 0.74, 0.76)
        : hc < 0.62 ? vec3(0.76, 0.86, 0.76)
        : hc < 0.71 ? vec3(0.74, 0.84, 0.92)
        : hc < 0.82 ? vec3(0.9, 0.72, 0.46)
        : vec3(0.97, 0.95, 0.9);
      vec3 own = pal(vColour);
      float lo = dot(own, vec3(0.3, 0.59, 0.11));
      float k = dot(col, vec3(0.3, 0.59, 0.11)) / max(lo, 0.05);
      // (where the region's wall is dark, brick-brown or grey, many houses are still painted
      // over in a light colour: a street of one dark wall reads as one block)
      float over = fhash(vec2(vId, 21.0)) < 0.6 ? 0.9 : mix(0.25, 0.6, smoothstep(0.45, 0.75, lo));
      col = mix(col, paint * k * mix(vec3(1.0), own / max(lo, 0.05), 0.25), over);
    }
    if (uAnime > 0.5 && mat == 13) {
      // A brick street is not one wall: each house its own brick (red, plum-brown, buff
      // yellow, dark), and a good part of them limewashed white, cream or a pale colour,
      // as the old brick towns of the low countries are.
      float hb = fhash(vec2(vId, 19.0));
      float l = dot(col, vec3(0.3, 0.59, 0.11));
      vec3 brick = hb < 0.18 ? col * vec3(1.06, 0.96, 0.92)
        : hb < 0.32 ? l * vec3(1.05, 0.82, 0.78) * 0.92
        : hb < 0.46 ? l * vec3(1.32, 1.18, 0.86) * 1.12
        : hb < 0.56 ? l * vec3(1.08, 0.86, 0.78) * 0.88
        : hb < 0.72 ? vec3(0.96, 0.94, 0.89) * lf
        : hb < 0.84 ? vec3(0.97, 0.9, 0.74) * lf
        : hb < 0.92 ? vec3(0.8, 0.86, 0.84) * lf
        : vec3(0.95, 0.8, 0.74) * lf;
      col = brick;
    }
    if ((mat == 4 || mat == 13) && uAnime < 0.5) ink = pxEvery(v, 0.24, 1.0) * 0.28 * near;
    float bays = max(1.0, floor(vWidth / 2.7));
    float bw = vWidth / bays;
    float bi = floor(u / bw);
    float bx = u - (bi + 0.5) * bw;
    float fl = floor(v / 2.9);
    float fv = v - fl * 2.9;
    bool door = fl < 0.5 && fhash(vec2(bi, vId)) < 0.3 + 0.7 * step(bays - 0.5, 0.5);
    vec2 half_ = door ? vec2(0.52, 1.08) : vec2(0.42, 0.7);
    vec2 centre = door ? vec2(0.0, 1.08) : vec2(0.0, 1.6);
    vec2 p = vec2(bx, fv) - centre;
    float e = boxEdge(p, half_);
    bool inside_ = v > 0.0 && u > 0.25 && u < vWidth - 0.25 && fl < 7.0;
    float far_ = smoothstep(350.0, 800.0, z);
    if (shop && fl < 0.5 && inside_) {
      // A shop: a window across the bay (a glass door in one), a striped awning over it,
      // its sign board in the trim colour.
      bool entry = fhash(vec2(bi, vId + 3.0)) < 0.35;
      vec2 q = vec2(bx, fv - 1.25);
      vec2 sh = vec2(bw * 0.5 - 0.3, 1.0);
      float se = boxEdge(q, sh);
      if (se < 0.0) {
        bool glow = uLamps > 0.5 && fhash(vec2(bi, vId + 5.0)) < 0.8;
        // (the window painted as the films do a shop: the warm room inside showing through
        // in its lower part, shelves of goods in colours, the sky laid over the glass above
        // with two pale streaks across it)
        float inK = 1.0 - smoothstep(0.3, 0.95, q.y);
        vec3 room = mix(vec3(0.42, 0.33, 0.26), vec3(0.86, 0.68, 0.46), 0.35 + 0.4 * fhash(vec2(bi, vId + 11.0)));
        col = mix(pal(PAL_GLASS) * 1.15, room * lf, inK * 0.8);
        if (!entry) {
          // Shelves, and the goods on them: jars, loaves, bolts of cloth, books.
          float shelfY = q.y + 1.0;
          float sh_ = floor(shelfY / 0.42);
          float sy = fract(shelfY / 0.42);
          float gx = floor(bx / 0.16 + sh_ * 0.5);
          float gh = fhash(vec2(gx, sh_ + bi * 3.0 + vId));
          if (sh_ < 4.0 && sy > 0.12 && sy < 0.14 + 0.62 * (0.5 + 0.5 * gh) && gh > 0.1) {
            int gc = int(fhash(vec2(gx, sh_ + vId)) * 6.0);
            vec3 good = gc < 4 ? pal(PAL_BLOOMS + gc) : gc == 4 ? vec3(0.86, 0.62, 0.32) : vec3(0.36, 0.5, 0.66);
            col = mix(col, good * lf * (0.9 + 0.2 * sy), 0.85);
          }
          if (sh_ < 4.0 && sy < 0.08) col = mix(col, vec3(0.38, 0.27, 0.19) * lf, 0.85);
        }
        float streak = abs(fract((bx * 0.8 + q.y * 0.55) / 1.9 + 0.3 * fhash(vec2(bi, vId))) - 0.5);
        float sheen = (1.0 - smoothstep(0.05, 0.09, abs(streak - 0.2))) + 0.6 * (1.0 - smoothstep(0.015, 0.035, abs(streak - 0.3)));
        col = mix(col, vec3(0.93, 0.96, 0.99), sheen * 0.45 * smoothstep(-0.6, 0.4, q.y));
        if (glow) col = mix(vec3(0.99, 0.82, 0.5), col, 0.35);
        // Mullions; a door with its handle bar in one bay.
        float m = entry ? pxLine(abs(q.x) - 0.55, 1.0) : pxEvery(bx + bw * 0.5, bw / 3.0, 1.0);
        ink = max(ink, m * 0.5 * near);
        if (uAnime > 0.5 && !glow) {
          // A painted shop window, not a slab of glass: the dim shop behind it with shelves
          // of goods (fading to one wash with distance), the street's sky caught in two
          // diagonal sweeps, brighter toward the top.
          vec3 room = mix(vec3(0.15, 0.19, 0.23), pal(PAL_GLASS) * 0.45, 0.35);
          float sy = q.y + 0.62;
          float row = floor(sy / 0.46);
          float sf = sy - row * 0.46;
          float gx = bx / 0.2;
          float gh = fhash(vec2(floor(gx), row + vId * 0.37));
          vec3 goods = mix(room, pal(PAL_BLOOMS + int(gh * 3.99)) * 0.62, 0.7);
          float item = step(sf, 0.12 + 0.24 * gh) * step(0.16, fract(gx)) * step(fract(gx), 0.86);
          col = room;
          if (row >= 0.0 && row < 3.0) {
            col = mix(col, goods, item * near);
            col = mix(col, pal(PAL_TIMBER) * 0.75, step(sf, 0.045) * near);
          }
          float off = 0.25 * seed;
          float sweep = 1.0 - smoothstep(0.0, 0.1, abs(q.x * 0.8 + q.y * 0.7 - off) - 0.2);
          float thin = 1.0 - smoothstep(0.0, 0.05, abs(q.x * 0.8 + q.y * 0.7 - off - 0.55) - 0.05);
          col = mix(col, pal(PAL_GLASS) * 1.22 + 0.08, max(sweep * 0.5, thin * 0.4) + 0.18 * smoothstep(0.1, 1.0, q.y));
        }
        if (!entry && q.y < -0.62) col = mix(col, pal(PAL_BLOOMS + int(fhash(vec2(floor(bx / 0.3), bi + vId)) * 4.0)), 0.65);
        if (entry && abs(q.x) < 0.55) {
          col = pal(PAL_DOOR) * 1.15;
          // A glazed shop door: a window in its upper half, a kick panel below.
          if (uAnime > 0.5 && abs(q.x) < 0.4 && q.y > -0.35 && q.y < 0.8) {
            vec3 glass = glow ? vec3(0.99, 0.82, 0.5) : mix(vec3(0.15, 0.19, 0.23), pal(PAL_GLASS) * 0.45, 0.35);
            float s = 1.0 - smoothstep(0.0, 0.08, abs(q.x * 0.8 + q.y * 0.7 - 0.2) - 0.12);
            col = mix(glass, pal(PAL_GLASS) * 1.22 + 0.08, glow ? 0.0 : s * 0.45);
          }
        }
        if (uAnime > 0.5) {
          // Its frame painted, not pencilled: white or the trim, round the window, down the
          // mullions (or either side of the door) and along a transom under the upper lights.
          vec3 frame = fhash(vec2(vId, 29.0)) < 0.6 ? vec3(0.96, 0.95, 0.9) : pal(PAL_TRIM) * 1.05;
          float mx = entry ? abs(abs(q.x) - 0.55)
            : abs(fract((bx + bw * 0.5) / (bw / 3.0) + 0.5) - 0.5) * (bw / 3.0);
          float fr = max(step(-0.07, se), max(1.0 - step(0.04, mx), (entry && abs(q.x) < 0.55) ? 0.0 : 1.0 - step(0.03, abs(q.y - 0.5))));
          col = mix(col, frame * lf, fr * (1.0 - far_));
        }
        tone = 1.0;
      } else if (fv > 2.28 && fv < 2.72 && abs(bx) < bw * 0.5 - 0.1) {
        // The awning, in stripes of the shutters' colour and white, scalloped along its edge.
        float stripe = step(0.5, fract(u / 0.7));
        col = mix(pal(PAL_SHUTTERS + int(fhash(vec2(vId, 2.0)) * 2.0)) * 1.05, vec3(0.97, 0.95, 0.9), stripe);
        float scallop = fv - 2.28 - 0.06 * abs(sin(u * 4.49));
        if (scallop < 0.0) col = pal(vColour);
        ink = max(ink, max(pxLine(fv - 2.72, 1.2), pxLine(scallop, 1.2)) * 0.7 * near);
        tone = min(tone, 0.85);
      } else if (fv >= 2.72 && fv < 2.9) {
        col = pal(PAL_TRIM) * 0.95;
      } else if (uAnime > 0.5 && fv < 0.25 && abs(bx) < sh.x) {
        // The stall riser under the window: a panel in the trim, darker, with a lit top edge.
        col = pal(PAL_TRIM) * mix(0.68, 0.95, step(0.19, fv)) * lf;
        ink = max(ink, pxLine(abs(bx) - sh.x + 0.12, 1.0) * 0.35 * near);
      }
      ink = max(ink, pxLine(se, 1.3) * 0.8 * (1.0 - far_));
      col = mix(col, pal(vColour), far_ * 0.6);
    } else if (inside_ && e < 0.0) {
      if (door && uAnime > 0.5) {
        // A painted front door, not a slab: each house its own colour (the region's door
        // colour, oxblood, bottle green, navy, mustard), in a painted surround, a glazed
        // fanlight over it, four bevelled panels lit from above and a brass knob; its top
        // in the shade of the recess. (Panels fade into the colour with distance.)
        float dh = fhash(vec2(vId, 31.0));
        vec3 dc = dh < 0.4 ? pal(PAL_DOOR)
          : dh < 0.55 ? vec3(0.5, 0.16, 0.14)
          : dh < 0.7 ? vec3(0.13, 0.33, 0.24)
          : dh < 0.85 ? vec3(0.16, 0.22, 0.4)
          : vec3(0.8, 0.6, 0.2);
        dc *= lf;
        col = dc;
        if (p.y > 0.74) {
          // The fanlight: the dark hall behind, the sky caught across it.
          vec3 hall = mix(vec3(0.15, 0.19, 0.23), pal(PAL_GLASS) * 0.45, 0.35);
          float s = 1.0 - smoothstep(0.0, 0.08, abs(p.x * 0.6 + (p.y - 0.9) * 1.4 - 0.1 * seed) - 0.08);
          col = mix(hall, pal(PAL_GLASS) * 1.22 + 0.08, s * 0.5 + 0.15);
          if (uLamps > 0.5 && fhash(vec2(bi, vId + 7.0)) < 0.6) col = vec3(0.98, 0.8, 0.45);
        } else {
          // Panels: two columns, a short upper pair and a tall lower pair.
          vec2 pc = vec2(abs(p.x) - 0.22, p.y < 0.0 ? p.y + 0.52 : p.y - 0.36);
          vec2 ph = vec2(0.14, p.y < 0.0 ? 0.42 : 0.3);
          float pe = boxEdge(pc, ph);
          if (pe < 0.0) {
            // the recess: lit on its lower and inner edges (the bevel catches the sky), shaded
            // under its top rail
            float bev = smoothstep(-0.045, -0.035, pe);
            float top = step(ph.y - 0.045, pc.y);
            col = mix(dc * 0.88, mix(dc * 1.22 + 0.04, dc * 0.62, top), bev * near);
          }
          ink = max(ink, pxLine(pe, 1.0) * 0.3 * near);
          // The knob, brass, with its glint.
          float kd = length(vec2(p.x - 0.37, p.y + 0.05));
          col = mix(col, vec3(0.82, 0.66, 0.3) * lf + 0.1 * step(kd, 0.015), (1.0 - smoothstep(0.03, 0.04, kd)) * near);
        }
        // The surround (white or the trim) and a rail under the fanlight.
        vec3 frame = fhash(vec2(vId, 29.0)) < 0.6 ? vec3(0.96, 0.95, 0.9) : pal(PAL_TRIM) * 1.05;
        col = mix(col, frame * lf, max(step(-0.07, e), 1.0 - step(0.035, abs(p.y - 0.74))) * (1.0 - far_ * 0.6));
        // The recess's shade under the lintel.
        col *= 1.0 - 0.22 * smoothstep(0.86, 1.01, p.y) * step(e, -0.07);
        tone = 1.0;
      } else if (door) {
        col = pal(PAL_DOOR);
        ink = max(ink, pxLine(p.x, 1.0) * 0.4 * near);
      } else {
        bool glow = uLamps > 0.5 && fhash(vec2(bi * 7.0 + fl, vId)) < 0.55;
        col = glow ? vec3(0.98, 0.8, 0.45) : pal(PAL_GLASS) * (1.0 + 0.25 * smoothstep(0.2, 0.7, p.y));
        if (uAnime > 0.5 && !glow) {
          // A painted window: the dark of the room, the sky caught in one diagonal sweep.
          vec3 room = mix(vec3(0.16, 0.22, 0.27), pal(PAL_GLASS) * 0.5, 0.3);
          float sweep = 1.0 - smoothstep(0.0, 0.1, abs(p.x * 0.9 + p.y * 0.6 - 0.15 + 0.2 * seed) - 0.12);
          col = mix(room, pal(PAL_GLASS) * 1.2 + 0.08, sweep * 0.45 + 0.2 * smoothstep(0.2, 0.7, p.y));
          // Curtains drawn to the sides in most windows, a lace one across the bottom in some.
          float wh = fhash(vec2(bi * 5.0 + fl, vId + 13.0));
          if (wh < 0.7) {
            float drape = half_.x - 0.13 - 0.04 * sin(p.y * 9.0 + wh * 20.0) - 0.06 * smoothstep(0.0, -half_.y, p.y);
            vec3 cloth = wh < 0.35 ? vec3(0.96, 0.93, 0.86) : wh < 0.5 ? vec3(0.9, 0.5, 0.42) : vec3(0.62, 0.74, 0.62);
            float fold = 0.9 + 0.12 * sin(p.y * 2.0 + abs(p.x) * 40.0);
            if (abs(p.x) > drape && p.y > -half_.y + 0.12) col = cloth * fold * 0.85;
            if (wh < 0.2 && p.y < -half_.y * 0.35) col = mix(col, vec3(0.95, 0.94, 0.9), 0.75);
          }
          // The frame and its glazing bars painted (white, or the trim), not pencilled.
          vec3 frame = fhash(vec2(vId, 29.0)) < 0.6 ? vec3(0.96, 0.95, 0.9) : pal(PAL_TRIM) * 1.05;
          float fr = max(step(-0.06, e), max(1.0 - step(0.028, abs(p.x)), 1.0 - step(0.028, abs(p.y + 0.15))));
          col = mix(col, frame * lf, fr);
        }
        // Its glazing bars.
        ink = max(ink, max(pxLine(p.x, 1.0), pxLine(p.y + 0.15, 1.0)) * 0.55 * near);
        tone = 1.0;
      }
      col = mix(col, pal(vColour), far_ * 0.6);
    } else if (inside_ && mat == 5 && !door && abs(p.y) < half_.y && abs(p.x) < half_.x + 0.4) {
      // Shutters, folded back each side.
      col = pal(PAL_SHUTTERS + int(seed * 2.0));
      ink = max(ink, pxEvery(p.y, 0.16, 1.0) * 0.3 * near);
    } else if (inside_ && !door && abs(p.x) < half_.x + 0.12 && p.y < -half_.y && p.y > -half_.y - 0.14) {
      col = pal(PAL_TRIM); // the sill
    } else if (inside_ && !door && fl > 0.5 && mat != 1 && abs(p.x) < half_.x
        && p.y < -half_.y - 0.14 && p.y > -half_.y - 0.44 && fhash(vec2(bi * 3.0 + fl, vId + 9.0)) < 0.45) {
      // A window box: a plank, flowers spilling over it.
      float r = p.y + half_.y + 0.14;
      vec2 fc = vec2(p.x / 0.16, r / 0.13);
      float blossom = fhash(floor(fc) + vId);
      col = r > -0.15 && blossom < 0.7
        ? pal(PAL_BLOOMS + int(blossom * 5.7) % 4)
        : (r > -0.15 ? pal(PAL_GARDEN) * 0.8 : pal(PAL_TIMBER) * 1.2);
      ink = max(ink, pxLine(r + 0.15, 1.0) * 0.5 * near);
    }
    if (inside_ && !(shop && fl < 0.5)) ink = max(ink, pxLine(e, 1.3) * (uAnime > 0.5 ? 0.25 : 0.8) * (1.0 - far_));
    if (uAnime > 0.5 && !(abs(vId - 9008.0) < 0.5)) {
      bool win = inside_ && e < 0.0;
      bool shopFl = shop && fl < 0.5;
      // Half-timbering on some plaster houses: dark oak posts at the bays' edges, a beam at
      // each floor and under the sills, braces across the upper panels; the plaster between
      // whitened.
      bool timbered = mat == 1 && fhash(vec2(vId, 41.0)) < 0.3 && vWidth > 2.0;
      // (not over a ground-floor door. This test is kept in the outer condition: as an inner
      // if, Direct3D's shader compiler fails on the whole program: on an Intel Arc under
      // Windows this program did not link and the painted world could not start at all)
      if (timbered && !win && !shopFl && v > 0.5 && inside_ && !(door && fl < 0.5)) {
        float tw = 0.1;
        float xb = fract(u / bw) * bw;
        float post = min(xb, bw - xb);
        float beam = min(min(fv, 2.9 - fv), abs(fv - 0.82));
        float brace = fl > 0.5 && fv < 0.82 ? min(abs(xb - fv * 0.62), abs(bw - xb - fv * 0.62)) : 9.0;
        float tm = 1.0 - smoothstep(tw * 0.7, tw, min(min(post, beam), brace * 0.8));
        col = mix(col, mix(col, vec3(0.97, 0.94, 0.86) * lf, 0.5), 1.0 - tm);
        col = mix(col, vec3(0.3, 0.21, 0.15) * lf * (0.9 + 0.15 * noise(vec2(u * 3.0, v * 0.6))), tm);
      }
      if (!win && !door && !shopFl && inside_) {
        // A stone lintel over each window, a little lighter than the wall.
        if (p.y > half_.y && p.y < half_.y + 0.17 && abs(p.x) < half_.x + 0.1)
          col = mix(col, vec3(0.9, 0.87, 0.8) * lf, mat == 13 ? 0.85 : 0.45);
        // Shutters folded back on many painted houses, each house its own colour, louvred.
        if (mat == 1 && fhash(vec2(vId, 23.0)) < 0.5 && abs(p.y) < half_.y && abs(p.x) > half_.x + 0.03
            && abs(p.x) < half_.x * 1.85 + 0.03) {
          float sc = fhash(vec2(vId, 27.0));
          vec3 shut = sc < 0.3 ? vec3(0.3, 0.52, 0.42) : sc < 0.55 ? vec3(0.32, 0.46, 0.66) : sc < 0.75 ? vec3(0.66, 0.28, 0.24) : vec3(0.2, 0.4, 0.44);
          col = shut * lf * (0.9 + 0.12 * step(0.45, fract(p.y / 0.11)));
          col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.03, abs(abs(p.x) - half_.x * 1.42 - 0.03)));
        }
      }
      if (!win && v < 0.55 + 0.05 * noise(vec2(u * 2.0, seed * 5.0))) {
        // A plinth of rough stone along the foot.
        vec3 stone = vec3(0.66, 0.63, 0.58) * lf * (0.9 + 0.14 * fhash(floor(vec2(u / 0.55 + 0.5 * step(0.27, v), v / 0.27)) + seed));
        col = mix(col, stone, mat == 13 ? 0.4 : 0.85);
      }
      // Ivy climbing one corner of some houses, in clumps of leaves.
      if (fhash(vec2(vId, 61.0)) < 0.3 && !win) {
        bool left = fhash(vec2(vId, 63.0)) < 0.5;
        float dx = left ? u : vWidth - u;
        float hv = 1.8 + 4.5 * fhash(vec2(vId, 67.0));
        float reachI = (0.9 + 1.4 * noise(vec2(v * 0.7, vId))) * (1.0 - smoothstep(hv - 1.2, hv, v + 0.6 * noise(vec2(u * 1.5, 3.0))));
        if (dx < reachI) {
          vec4 lv = texture(uLeaves, vec2(u, v) / 1.6 + seedOf(vId));
          float l = mix(0.15, 0.6, lit) + (lv.r - 0.38) * 1.25;
          if (lv.a > 0.35 || dx < reachI * 0.6) {
            vec3 g = vec3(0.3, 0.5, 0.26);
            col = mix(g * vec3(0.55, 0.7, 0.72), g * vec3(1.15, 1.12, 0.85) + vec3(0.04, 0.04, 0.0), smoothstep(0.3, 0.5, l));
          }
        }
      }
      // The corners turn: the wall a little deeper toward its edges.
      col *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.8, min(u, vWidth - u)));
    }
    // A string course between the floors.
    if (mat != 4 && mat != 13 && fl > 0.5 && fv < 0.1) col *= 0.9;
    if (uAnime > 0.5 && !(inside_ && e < 0.0)) {
      // A painted house is lived in: rain has streaked the plaster down from the eaves and
      // from each sill, the wash is warmer in places and has fallen off here and there to
      // show the stones, ivy climbs from the foot of one bay or another.
      float rain = noise(vec2(u * 3.2 + seed * 40.0, v * 0.22));
      col *= 1.0 - 0.1 * smoothstep(0.55, 0.8, rain);
      bool underSill = inside_ && !door && abs(p.x) < half_.x * 0.9 && p.y < -half_.y - 0.14;
      if (underSill) col *= 1.0 - 0.12 * smoothstep(-half_.y - 1.4, -half_.y - 0.14, p.y)
        * smoothstep(0.4, 0.7, noise(vec2(u * 7.0, v * 0.6) + seed * 9.0));
      col *= mix(vec3(0.97, 0.99, 1.03), vec3(1.04, 1.0, 0.94), noise(vLocal * 0.18 + seed * 13.0));
      if (mat == 13) {
        // Brick, painted: courses of bricks each a little redder or browner, a pale mortar
        // seen only near the lens; here and there a patch of old whitewash, and the bricks
        // darker toward the foot where the street splashes them.
        float row = floor(v / 0.24);
        float bk = floor((u + 0.12 * mod(row, 2.0)) / 0.24 + 0.0) ;
        float tint = fhash(vec2(row, floor((u + 0.13 * mod(row, 2.0)) / 0.5)) + seed * 7.0);
        // (the bricks only near the lens; farther, the wall's own colour in broad strokes)
        // (and, as a painter would, only in patches: where the render has worn off, round the
        // windows and at the corners; the rest of the wall a wash)
        float bare = smoothstep(0.5, 0.72, noise(vec2(u * 0.45, v * 0.6) + seed * 17.0));
        float nb = (1.0 - smoothstep(12.0, 45.0, z)) * bare;
        col *= mix(vec3(1.0), mix(vec3(1.03, 0.97, 0.95), vec3(0.96, 0.99, 1.01), tint) * (0.97 + 0.06 * fhash(vec2(row, bk) + seed)), nb);
        // (bed joints and the head joints between bricks, staggered from row to row: without
        // them a brick wall reads as boards)
        float hx = fract((u + 0.25 * mod(row, 2.0)) / 0.5);
        float jointB = min(min(fract(v / 0.24), 1.0 - fract(v / 0.24)) * 0.24, min(hx, 1.0 - hx) * 0.5);
        float mortar = (1.0 - smoothstep(0.0, 0.03, jointB)) * near * nb;
        col = mix(col, col * 1.2 + 0.05, mortar * 0.3);
        col *= 0.95 + 0.08 * noise(vec2(u * 0.7, v * 1.6) + seed * 3.0);
        // Old whitewash, flaking: streaks running down from under the eaves.
        float wash = smoothstep(0.66, 0.74, noise(vec2(u * 0.9, v * 0.12) + seed * 11.0)) * smoothstep(2.0, 6.0, v);
        col = mix(col, mix(col, vec3(0.93, 0.88, 0.8), 0.6), wash * 0.35);
        col *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 1.2, v));
      } else if (mat == 4) {
        // Clapboard: boards laid across, each throwing a thin shadow on the one below and
        // catching the light on its lower edge, each a touch lighter or darker; the paint
        // weathered thin in patches; white boards at the corners.
        float bd = fract(v / 0.22);
        col *= 0.96 + 0.07 * fhash(vec2(floor(v / 0.22), floor(u / 3.1) + seed * 9.0));
        float fine = 1.0 - smoothstep(20.0, 80.0, z);
        col *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.18, bd)) * fine;
        col *= 1.0 + 0.06 * smoothstep(0.75, 0.95, bd) * lit * fine;
        float wornP = smoothstep(0.62, 0.78, noise(vec2(u * 0.6, v * 1.5) + seed * 13.0));
        col = mix(col, col * vec3(0.92, 0.9, 0.86), wornP * 0.4);
        if (!chaletW && min(u, vWidth - u) < 0.16 && v > 0.4) col = vec3(0.95, 0.94, 0.9) * lf;
      } else {
        // Plaster painted warm: a grey wall becomes a sun-warmed cream, each its own.
        float l = dot(col, vec3(0.3, 0.59, 0.11));
        // (a house already painted its own colour keeps it: only greys are warmed)
        float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
        col = mix(col, l * vec3(1.16, 1.03, 0.82) * (0.95 + 0.1 * seed), 0.5 * (1.0 - smoothstep(0.06, 0.22, sat / max(l, 0.1))));
        // ...and patched: the plaster laid on in broad strokes, lighter and darker.
        col *= 0.95 + 0.08 * noise(vec2(u * 0.9, v * 2.2) + seed * 5.0);
      }
    }
    if (uAnime > 0.5) {
      // The eaves throw a band of cool shade over the top of the wall, its lower edge laid
      // softly with the brush; the foot is darker, where the street's dust and shade gather.
      if (vEave > 0.5 && v < vEave + 0.01) {
        float rag = (noise(vec2(u * 1.3, seed * 9.0)) - 0.5) * 0.3;
        float eav = smoothstep(vEave - 1.2 + rag, vEave - 0.3 + rag, v);
        col = mix(col, col * vec3(0.68, 0.72, 0.88), eav * 0.7);
      }
      col *= mix(vec3(0.8, 0.84, 0.86), vec3(1.0), smoothstep(-0.2, 0.9 + 0.3 * noise(vec2(u, seed)), v));
    }
  } else if (vMat == 2) {
    // Tiles (or slates) in courses, each roof its own shade.
    col *= 0.92 + 0.12 * seed + 0.08 * (noise(vec2(u * 0.6, v * 1.1) + seed * 9.0) - 0.5);
    ink = pxEvery(v, 0.42, 1.0) * 0.32 * near;
    float row = floor(v / 0.42);
    if (uAnime > 0.5) {
      // Painted tiles: each a touch warmer or cooler, darker under the course above; moss and
      // lichen gathered toward the eaves; the pencil courses a faint shadow, not a line.
      float tile = fhash(vec2(row, floor((u + 0.3 * mod(row, 2.0)) / 0.6)) + seed);
      // (single tiles only near, and in patches; otherwise the roof is broad strokes of
      // warmer and cooler colour laid across it)
      float tk = (1.0 - smoothstep(10.0, 35.0, z)) * smoothstep(0.45, 0.7, noise(vec2(u * 0.5, v * 0.8) + seed * 7.0));
      col *= mix(vec3(1.0), mix(vec3(0.96, 0.98, 1.02), vec3(1.04, 0.99, 0.94), tile), tk);
      col *= mix(vec3(0.95, 0.97, 1.02), vec3(1.05, 1.0, 0.94), noise(vec2(u * 0.35, v * 0.25) + seed * 3.0));
      // Each roof its own: warmer or cooler, newer or older.
      col *= mix(vec3(1.06, 0.97, 0.9), vec3(0.92, 0.96, 1.05), fhash(vec2(vId, 7.0)));
      if (vEave > 0.5) {
        // The eave's edge in shadow under the first course; the ridge catching the light;
        // moss and lichen gathered low on the roof, in soft patches.
        col *= 1.0 - 0.28 * (1.0 - smoothstep(0.05, 0.3, v));
        col = mix(col, col * 1.12 + 0.03, smoothstep(vEave - 0.3, vEave - 0.05, v) * lit);
        float moss = smoothstep(0.6, 0.75, noise(vec2(u * 0.8, v * 1.2) + seed * 9.0)) * (1.0 - smoothstep(0.5, 2.5, v));
        col = mix(col, vec3(0.42, 0.5, 0.26) * mix(0.7, 1.0, lit), moss * 0.45);
      }
      col *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.14, fract(v / 0.42))) * (1.0 - smoothstep(15.0, 60.0, z));
      // (and a light catching the tiles' lower edges, as a painter picks them out)
      col *= 1.0 + 0.08 * smoothstep(0.75, 0.95, fract(v / 0.42)) * lit;
      ink *= 0.3;
    }
    ink = max(ink, pxEvery(u + 0.3 * mod(row, 2.0), 0.6, 0.9) * 0.18 * (1.0 - smoothstep(15.0, 45.0, z)));
    tone = min(tone, 0.9);
  } else if (vMat == 8) {
    // Inside a tunnel: the daylight dies a few metres in; then the lamps along its walls,
    // a warm pool of light under each on the road. Stone courses on the walls.
    // (even at its mouth the vault keeps its own shade: a tunnel reads dark round the
    // bright opening, never as a lit room)
    float dark = mix(uAnime > 0.5 ? 0.7 : 1.0, 0.07, smoothstep(0.5, 14.0, vInto));
    float mouthLight = 1.0 - smoothstep(0.0, 9.0, vInto);
    float bay = mod(u, 24.0) - 12.0;
    float lampGlow = exp(-bay * bay / 18.0);
    // (anime: between the lamps the vault's dark is a cool deep teal, the lamps' pools amber:
    // light and shade in two colours, as a painted tunnel, not one brown murk)
    float deepIn = smoothstep(4.0, 12.0, vInto);
    vec3 coolDark = mix(vec3(1.0), vec3(0.74, 0.86, 1.06), deepIn * (1.0 - lampGlow) * uAnime);
    float pool = uAnime > 0.5 ? 2.0 : 1.0;
    if (v < 0.0) {
      col *= dark;
      if (uAnime > 0.5) {
        // The floor: grit in the dust, the gutters dark along the walls.
        col *= 0.9 + 0.16 * noise(vec2(u / 1.3, vGround.y / 0.4) + 5.0);
        col *= 0.78 + 0.22 * (1.0 - smoothstep(2.4, 3.6, abs(vGround.y)));
        // (and the opening's light spilling in along the floor, fading a few metres in)
        col *= 1.0 + 0.18 * mouthLight;
      }
      col *= coolDark;
      col += vec3(1.0, 0.72, 0.38) * 0.16 * pool * lampGlow * deepIn;
      // The lane line down the middle.
      col = mix(col, vec3(0.9, 0.88, 0.8) * max(dark, 0.3), step(0.5, fract(u / 6.0)) * 0.6 * (1.0 - smoothstep(0.06, 0.1, abs(vGround.y))));
    } else {
      float row = floor(v / 0.45);
      float su = u + 0.4 * mod(row, 2.0);
      float blk = floor(su / 0.8);
      col *= (0.86 + 0.18 * fhash(vec2(row, blk))) * dark;
      if (uAnime > 0.5) {
        // Each stone set in a soft dark joint, its upper edge catching what light there is;
        // damp seeping down in streaks; moss low on the walls near the mouths.
        float joint = smoothstep(0.0, 0.05, fract(v / 0.45)) * smoothstep(0.0, 0.05, fract(su / 0.8))
          * (1.0 - smoothstep(0.95, 1.0, fract(su / 0.8)));
        col *= mix(0.62, 1.0, joint);
        col *= 1.0 + 0.14 * smoothstep(0.72, 0.95, fract(v / 0.45)) * (0.4 + mouthLight);
        col *= 1.0 - 0.2 * smoothstep(0.55, 0.75, noise(vec2(u / 0.6, v / 4.0) + 3.0));
        float moss = smoothstep(0.55, 0.7, noise(vec2(u / 1.2, v / 0.8) + 21.0))
          * (1.0 - smoothstep(0.0, 1.4, v)) * (1.0 - smoothstep(2.0, 9.0, vInto));
        col = mix(col, vec3(0.3, 0.42, 0.22) * dark, moss * 0.65);
      }
      col *= coolDark;
      col += vec3(1.0, 0.74, 0.4) * 0.22 * pool * lampGlow * deepIn * exp(-pow(v - 3.6, 2.0) / (uAnime > 0.5 ? 3.0 : 2.0));
      // The lamp itself: a small warm light high on each wall.
      float lamp = (1.0 - smoothstep(0.25, 0.4, abs(bay))) * (1.0 - smoothstep(0.12, 0.2, abs(v - 3.7)));
      col = mix(col, vec3(1.0, 0.86, 0.55), lamp * smoothstep(4.0, 12.0, vInto));
    }
    tone = 1.0;
    ink = 0.0;
  } else if (uAnime > 0.5 && abs(vId - 9062.0) < 0.5) {
    // The hillside over a tunnel's mouth, painted as the meadow beside it: broad swells of
    // deep cool green and warm sunlit green, dabs of paint over them, sun and shade in two
    // values (the land's own recipe, in the land's coordinates so the two meet unseen).
    vec2 w = vec2(mod(vGround.x + uOrigin, 2048.0), vGround.y);
    vec3 c = pal(vColour);
    float big = fbm(w / vec2(70.0, 42.0) + 3.0);
    float mid = noise(w / vec2(13.0, 8.0) + 9.0);
    vec3 deep = c * vec3(0.6, 0.8, 0.84);
    vec3 warm = c * vec3(1.02, 1.02, 0.84) + vec3(0.02, 0.015, 0.0);
    col = mix(deep, warm, smoothstep(0.5, 0.53, big * 0.8 + mid * 0.3));
    float dab = noise(w * vec2(0.9, 1.7) + 5.0) * 0.6 + noise(w * vec2(2.4, 4.1) + 13.0) * 0.4;
    col *= 0.9 + 0.16 * smoothstep(0.35, 0.65, dab);
    col *= mix(0.82, 0.98, lit);
    tone = mix(0.6, 1.0, lit);
  } else if (vMat == 3 && uAnime > 0.5 && vId > 9009.5 && vId < 9012.5) {
    // An old stone bridge, painted: rough blocks in uneven courses, each its own warm or cool
    // stone, lit along its upper edge, the joints a soft dark line; rain streaks down from the
    // coping, lichen in pale spots, and moss thick toward the water where the river keeps it
    // damp, thinning up the parapet.
    float fineB = 1.0 - smoothstep(18.0, 70.0, z);
    float rowH = 0.3 + 0.05 * fhash(vec2(floor(v / 0.34), seed));
    float row = floor(v / rowH);
    float rv = fract(v / rowH);
    float bl = 0.55 + 0.3 * fhash(vec2(row, seed + 3.0));
    float bx = u / bl + fhash(vec2(row, seed + 5.0)) * 3.0 + 0.25 * (noise(vec2(u * 1.3, row)) - 0.5);
    float sx = fract(bx);
    vec2 cell = vec2(floor(bx), row);
    float h = fhash(cell + seed);
    vec3 stone = col * (h < 0.4 ? vec3(1.04, 0.99, 0.9) : h < 0.75 ? vec3(0.95, 0.97, 1.03) : vec3(0.9, 0.88, 0.86));
    stone *= 0.92 + 0.12 * fhash(cell + 7.0);
    stone *= 0.94 + 0.12 * smoothstep(0.55, 0.95, rv) + 0.05 * noise(vec2(u, v) * 6.0);
    float joint = 1.0 - smoothstep(0.02, 0.05, min(min(sx, 1.0 - sx) * bl, min(rv, 1.0 - rv) * rowH));
    col = mix(col * (0.95 + 0.08 * noise(vec2(u, v) * 0.8)), stone, 0.4 + 0.6 * fineB);
    col = mix(col, col * vec3(0.55, 0.56, 0.6), joint * (0.25 + 0.4 * fineB));
    float streak = noise(vec2(u / 0.35, v / 3.0) + seed * 5.0) * 0.7 + noise(vec2(u / 0.12, v) + 9.0) * 0.3;
    col *= 1.0 - 0.14 * smoothstep(0.58, 0.8, streak) * smoothstep(-1.0, 0.9, v);
    float lich = smoothstep(0.8, 0.86, noise(vec2(u, v) * 11.0 + seed * 3.0)) * step(0.62, noise(vec2(u, v) * 1.7 + 5.0));
    col = mix(col, vec3(0.84, 0.86, 0.66), lich * 0.28 * fineB);
    float m = noise(vec2(u / 0.9, v / 0.6) + 21.0) * 0.65 + noise(vec2(u / 0.25, v / 0.25) + 3.0) * 0.35;
    float want = 0.38 * (1.0 - smoothstep(-1.2, 0.6, v)) + 0.08;
    float moss = smoothstep(0.76 - want, 0.88 - want, m);
    col = mix(col, mix(vec3(0.34, 0.47, 0.25), vec3(0.54, 0.63, 0.32), smoothstep(0.7, 0.95, m)) * mix(0.82, 1.05, lit), moss * 0.8);
    col *= mix(0.8, 1.0, smoothstep(-1.5, 0.3, v));
    ink = 0.0;
  } else if (vMat == 3) {
    // Coursed stone: each block its own tint, the joints in pencil near the lens.
    float row = floor(v / 0.5);
    float blk = floor((u + 0.45 * mod(row, 2.0)) / 0.9);
    col *= 0.9 + 0.16 * fhash(vec2(row, blk) + seed);
    ink = max(pxEvery(v, 0.5, 1.0), pxEvery(u + 0.45 * mod(row, 2.0), 0.9, 1.0)) * 0.3 * (1.0 - smoothstep(25.0, 90.0, z));
    if (uAnime > 0.5 && vId > 9051.5 && vId < 9054.5) {
      // (a viaduct the same, its moss scattered: its heights are from the road, not its feet)
      bool via = vId > 9053.5;
      // An old tunnel mouth: the rain's dark streaks down the stone from the hill over it,
      // moss in soft blotches (most up under the brow, where the hill drips, and at the damp
      // foot), the foot darker where the wet rises.
      float streak = noise(vec2(u / 0.32, v / 4.5) + seed * 7.0) * 0.75 + noise(vec2(u / 0.11, v / 2.0) + 3.0) * 0.25;
      col *= 1.0 - 0.18 * smoothstep(0.55, 0.78, streak) * (via ? 1.0 : smoothstep(0.5, 3.0, v));
      float m = noise(vec2(u / 1.2, v / 0.8) + 17.0) * 0.65 + noise(vec2(u / 0.28, v / 0.28) + 5.0) * 0.35;
      float want = via ? 0.1 : 0.16 * smoothstep(3.0, 7.0, v) + 0.3 * (1.0 - smoothstep(0.0, 1.3, v));
      float moss = smoothstep(0.74 - want, 0.86 - want, m);
      vec3 mossC = mix(vec3(0.36, 0.48, 0.25), vec3(0.56, 0.64, 0.32), smoothstep(0.65, 0.95, m)) * mix(0.8, 1.05, lit);
      col = mix(col, mossC, moss * 0.75);
      ink *= 1.0 - moss;
      if (!via) col *= mix(0.8, 1.0, smoothstep(0.0, 1.5, v));
      if (via) {
        // (a viaduct of old honey-coloured stone: the sunlit faces warm, the faces and the
        // undersides of the arches turned away a cool lilac, as the hills' shade)
        col = mix(col * vec3(0.92, 0.93, 1.06) + vec3(0.02, 0.02, 0.04), col * vec3(1.18, 1.05, 0.84) + vec3(0.06, 0.04, 0.0), lit);
      }
    }
  }
  if (abs(vId - 9008.0) < 0.5) {
    // A street lamp's lantern: pale glass by day, lit at dusk.
    col = uLamps > 0.5 ? vec3(1.0, 0.86, 0.52) : mix(pal(PAL_GLASS), vec3(0.95), 0.5);
    if (uAnime > 0.5) {
      // (painted: the glass a warm cream, the sky's blue caught at its top; held in a dark
      // iron frame, a bar at each corner and round its top and foot)
      if (vWidth < 0.35) {
        // A paper lantern on a string across the street: red ones and white ones banded in
        // red, the light coming through them at dusk.
        bool red = fhash(vec2(floor(vGround.y * 1.3), floor(vGround.x))) < 0.5;
        vec3 paper = red ? vec3(0.86, 0.26, 0.2) : vec3(0.98, 0.95, 0.88);
        if (!red && abs(v - 0.14) < 0.05) paper = vec3(0.86, 0.26, 0.2);
        col = uLamps > 0.5 ? paper * vec3(1.15, 1.0, 0.8) + vec3(0.2, 0.12, 0.0) : paper * mix(0.82, 1.04, lit);
      } else {
        if (uLamps < 0.5) col = mix(vec3(0.98, 0.92, 0.74), pal(PAL_GLASS) * 1.15, smoothstep(0.25, 0.6, v) * 0.55);
        float frame = max(1.0 - step(0.035, u), max(1.0 - step(0.05, v), step(0.56, v)));
        col = mix(col, vec3(0.13, 0.19, 0.17), frame);
      }
    }
    tone = 1.0;
  } else if (uAnime > 0.5 && abs(vId - 9007.0) < 0.5) {
    // The ironwork painted a deep bottle green, its lit side catching a gleam.
    float li = dot(col, vec3(0.3, 0.59, 0.11)) / max(dot(pal(vColour), vec3(0.3, 0.59, 0.11)), 0.03);
    col = vec3(0.14, 0.25, 0.21) * clamp(li, 0.6, 1.4) + vec3(0.05, 0.06, 0.04) * smoothstep(1.0, 1.3, li);
  }
  float haze = smoothstep(uDrawM * 0.06, uDrawM * 0.95, z);
  col = mix(col, pal(PAL_HAZE), haze * 0.88);
  tone = mix(tone, 1.0, haze);
  oAlbedo = vec4(col, tone);
  oAux = aux(vId, z);
  oInk = vec4(ink * (1.0 - haze), sh.y, 0.0, 1.0);
}
`;

export const CARD_VS = /* glsl */ `#version 300 es
precision highp float;
${PROJECT}
layout(location = 0) in vec2 aCorner; // 0..1, the card's corner
layout(location = 1) in vec4 aPlace;  // d, road drift, road elevation, lateral
layout(location = 2) in vec4 aRect;   // x0, y0, x1, y1 around the foot, metres (y up)
layout(location = 3) in vec4 aUV;     // u0, v0 (top), u1, v1 (bottom)
layout(location = 4) in vec4 aMisc;   // height over the road, id, lean, never fades (1) + 2 × page + 8 × sway
uniform float uTime;
uniform vec2 uWind;                   // breeze, gusts (0..1)
out vec2 vUV;
out vec2 vLocal;                      // where in the card, 0..1 (y up)
out vec2 vSize;                       // the card's size, metres
out float vZ;
out float vFade;
flat out float vId;
flat out float vPage;

/**
 * The wind in a plant, metres sideways at a share k (0 foot, 1 top) of its height h: a
 * breeze of its own, quicker in a small plant, and gusts rolling over the country along the
 * road, which lean everything they reach the same way for a moment.
 */
float windAt(float d, float lat, float h, float k) {
  float ph = d * 0.37 + lat * 0.71;
  // (slow, as a painted field breathes: a small plant sways about once in two seconds, a tree
  // in five; a quick flutter read as a shiver; the gusts roll along at a few metres a second,
  // not at a car's speed)
  float rate = clamp(1.0 / sqrt(max(h, 0.3)), 0.45, 1.3);
  float breeze = sin(uTime * 1.6 * rate + ph) * 0.7 + sin(uTime * 2.7 * rate + ph * 1.7) * 0.12;
  float gust = smoothstep(0.35, 1.0, 0.5 + 0.5 * sin(d * 0.031 + lat * 0.012 - uTime * 0.19));
  return (breeze * (0.35 + 0.65 * gust) * uWind.x + 0.7 * gust * uWind.y) * 0.045 * h * k * k;
}

void main() {
  float ox = mix(aRect.x, aRect.z, aCorner.x);
  float oy = mix(aRect.y, aRect.w, aCorner.y);
  float sway = floor(aMisc.w / 8.0) * 0.1;
  if (sway > 0.0) {
    float h = max(aRect.w, 0.1);
    ox += sway * windAt(aPlace.x, aPlace.w, h, clamp(oy / h, 0.0, 1.0));
  }
  float c = cos(aMisc.z);
  float s = sin(aMisc.z);
  vec2 o = vec2(c * ox + s * oy, -s * ox + c * oy);
  vec3 view;
  gl_Position = project(aPlace.x, aPlace.y, aPlace.z, aPlace.w + o.x, aMisc.x * landShare(aPlace.x) + o.y, view);
  vUV = vec2(mix(aUV.x, aUV.z, aCorner.x), mix(aUV.w, aUV.y, aCorner.y));
  vLocal = aCorner;
  vSize = abs(vec2(aRect.z - aRect.x, aRect.w - aRect.y));
  vZ = view.z;
  vId = aMisc.y;
  // As it comes up to the lens, and as it grows past the screen's height, it dissolves.
  float tall = (aRect.w - aRect.y) * uFocal.y * 0.5 / max(view.z, 0.3);
  vPage = mod(floor(aMisc.w * 0.5), 4.0);
  vFade = mod(aMisc.w, 2.0) > 0.5 ? 1.0 : smoothstep(2.0, 4.0, view.z) * (1.0 - smoothstep(1.6, 2.4, tall));
}
`;

const CARD_COMMON = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec3 uHaze;
uniform float uDrawM;
uniform vec3 uTint;
uniform float uTintAmount;
uniform float uDim;     // the riders in a tunnel: the daylight left (1 outside)
uniform float uAnime;   // 1: the painted anime look
uniform float uSunSide; // where the sun is across the screen, -1 (left) .. 1 (right)
uniform sampler2D uLeaves; // anime: painted leaf clumps (gl-anime-paint), R value, A cover
in vec2 vUV;
in vec2 vLocal;
in vec2 vSize;
in float vZ;
in float vFade;
flat in float vId;
flat in float vPage;
vec4 art() { return texture(uTex, vec3(vUV, vPage)); }
/**
 * The anime look: a crown painted as one mass (the "aggregate normal" of a canopy, a ball
 * round the drawing): warm and bright on the sun's side and on top, a deep blue-green
 * underneath, in two soft-edged steps. The drawing's own clumps stay visible inside it.
 * Only the leaves (greens), not the trunk, the riders or anything else.
 */
/**
 * The anime look on the riders (ids 7 and 8): their pen lines in a warm deep brown, not black;
 * a crisp cel shade down the side turned from the sun, a little warmth on the lit side.
 */
vec3 character(vec3 c) {
  if (uAnime < 0.5 || !(vId == 7.0 || vId == 8.0)) return c;
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  if (l < 0.16) return mix(vec3(0.27, 0.17, 0.14), c, l / 0.16 * 0.4);
  float away = (vLocal.x - 0.5) * (uSunSide >= 0.0 ? -1.0 : 1.0);
  // Only the edge turned from the sun: a narrow crisp band, as a character is shaded.
  float shade = smoothstep(0.2, 0.23, away + 0.05 * (vLocal.y - 0.5));
  vec3 col = mix(c * vec3(1.05, 1.03, 0.98), c * vec3(0.84, 0.86, 0.97), shade);
  float g = dot(col, vec3(0.3, 0.59, 0.11));
  return mix(vec3(g), col, 1.12);
}
float chash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** A tree in blossom (its id raised by BLOOM_ID in gl-mesh) and this colour part of its crown. */
bool bloom(vec3 c) {
  return uAnime > 0.5 && vId > 9999.5 && vId < 19999.5 && vLocal.y > 0.35 && c.r > 0.5 && c.r > c.g * 1.04 && c.b > c.g * 0.98;
}
/** (a drawing whose leaves are drawn one by one, its id raised by OWN_ID in gl-mesh, keeps them) */
/** (a crown of a warm colour of its own, its id raised by WARM_ID: its ochre or copper leaves) */
bool warmLeaf(vec3 c) {
  return uAnime > 0.5 && vId > 29999.5 && vLocal.y > 0.38 && c.r > c.g * 1.02 && c.r > c.b * 1.12;
}
bool leafy(vec3 c) { return uAnime > 0.5 && vId != 7.0 && vId != 8.0 && ((vId < 19999.5 && ((c.g > c.r * 1.04 && c.g > c.b) || bloom(c))) || warmLeaf(c)); }
/** Where the painted leaf clumps (gl-anime-paint) lie on this crown: about a metre each. */
vec4 leaves() {
  float tile = clamp(vSize.y * 0.55, 2.2, 6.5);
  return texture(uLeaves, vLocal * vSize / tile + vec2(vId * 0.137, vId * 0.071));
}
/** The crown's edge bitten by its outer clumps: leafy, never a smooth blob. */
bool bitten(vec3 c) {
  if (!leafy(c)) return false;
  float soft = texture(uTex, vec3(vUV, vPage), 2.5).a;
  return soft < 0.9 && leaves().a < 0.5;
}
vec3 canopy(vec3 c) {
  // (the sketch's branch strokes drawn over a crown: painted over with the leaves around)
  if (uAnime > 0.5 && !leafy(c) && vLocal.y > 0.42 && vId != 7.0 && vId != 8.0) {
    // (the leaves a little way round it, on either side)
    vec2 du = vec2(fwidth(vUV.x), 0.0) * 6.0;
    vec4 l = texture(uTex, vec3(vUV - du, vPage));
    vec4 r = texture(uTex, vec3(vUV + du, vPage));
    if (l.a > 0.5 && leafy(l.rgb)) c = l.rgb;
    else if (r.a > 0.5 && leafy(r.rgb)) c = r.rgb;
  }
  if (!leafy(c)) return c;
  bool flowers = bloom(c);
  // (blossom: one pink for the whole crown, the stamped flowers and light patches of the
  // drawing painted over by the clumps)
  if (flowers) c = vec3(0.93, 0.66, 0.76);
  float lc = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(vec3(lc), c, flowers ? 1.0 : 1.35);
  vec3 L = normalize(vec3(0.55 * uSunSide, 0.85, 0.55));
  // The crown as one mass (its "aggregate normal": a ball round the drawing)...
  vec2 q0 = (vLocal - vec2(0.5, 0.64)) / vec2(0.5, 0.42);
  vec3 n0 = normalize(vec3(q0, sqrt(max(0.0, 1.0 - min(dot(q0, q0), 1.0))) + 0.35));
  float mass = dot(n0, L);
  // ...painted in clumps of leaves, each lit on its top, the lit ones over the deep ones.
  vec4 lv = leaves();
  float lit = mass * 0.75 + (lv.r - 0.38) * 1.25;
  // Four values, cel-crisp: a deep green (warm, not grey) in the hollows, the leaf's own
  // green, sunlit yellow-green, a few bright touches on the tops.
  vec3 deep = c * vec3(0.4, 0.56, 0.5);
  vec3 midC = c * vec3(0.86, 0.95, 0.88);
  vec3 sun = c * vec3(1.14, 1.12, 0.8) + vec3(0.06, 0.06, 0.0);
  vec3 touch = sun * 1.1 + vec3(0.08, 0.07, 0.02);
  if (vId > 29999.5) {
    // Warm leaves: a deep russet in the hollows, the leaf's own colour, a golden light.
    deep = c * vec3(0.56, 0.42, 0.4);
    midC = c * vec3(0.92, 0.9, 0.86);
    sun = c * vec3(1.12, 1.1, 0.9) + vec3(0.07, 0.05, 0.0);
    touch = sun * 1.08 + vec3(0.07, 0.06, 0.03);
  }
  if (flowers) {
    // Blossom: dusky mauve in the hollows, the petals' pink, a creamy sunlit pink, near
    // white on the tops.
    deep = c * vec3(0.76, 0.62, 0.72);
    midC = c * vec3(0.97, 0.94, 0.98);
    sun = mix(c, vec3(1.0, 0.93, 0.9), 0.5);
    touch = vec3(1.0, 0.97, 0.95);
  }
  vec3 col = mix(deep, midC, smoothstep(0.08, 0.14, lit));
  col = mix(col, sun, smoothstep(0.5, 0.56, lit));
  col = mix(col, touch, smoothstep(0.86, 0.9, lit));
  return col;
}
vec3 lit(vec3 c) {
  // As sketch-looks lit(): half a multiply by the light, half a mix toward it.
  return clamp(c + (c * uTint - c) * uTintAmount + (uTint - c) * uTintAmount * 0.5, 0.0, 1.0) * uDim;
}
float hazeAt(float z) { return smoothstep(uDrawM * 0.06, uDrawM * 0.95, z) * 0.88; }
`;

/**
 * Opaque pass: the solid part of each drawing, depth-tested, no sorting. A drawing that is
 * dissolving (in the last metres before the lens, or far taller than the screen) is left to
 * the soft pass.
 */
export const CARD_FS = /* glsl */ `#version 300 es
precision highp float;
${AUX}
${CARD_COMMON}
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;
layout(location = 2) out vec4 oInk;
void main() {
  vec4 t = art();
  if (t.a < 0.5 || vFade < 0.999 || vZ > uDrawM || bitten(t.rgb)) discard;
  vec3 col = mix(lit(canopy(character(t.rgb))), uHaze, hazeAt(vZ));
  oAlbedo = vec4(col, 1.0);
  oAux = aux(vId, vZ);
  oInk = vec4(0.0, 0.62, 0.0, 1.0);
}
`;

/**
 * Soft pass: the see-through parts (cast shadows, anti-aliased rims) blended over what is
 * already there, colour only: they add no ink of their own. A dissolving drawing is all
 * drawn here, as a wash fading away without its outline (briefly: over two metres).
 */
export const CARD_SOFT_FS = /* glsl */ `#version 300 es
precision highp float;
${CARD_COMMON}
layout(location = 0) out vec4 oAlbedo;
void main() {
  vec4 t = art();
  bool fading = vFade < 0.999;
  if ((!fading && t.a >= 0.5) || t.a < 0.03 || vFade <= 0.01 || vZ > uDrawM || bitten(t.rgb)) discard;
  vec3 col = mix(lit(canopy(character(t.rgb))), uHaze, hazeAt(vZ));
  // A dissolving drawing goes quickly: a long faint wash would read as a ghost.
  oAlbedo = vec4(col, t.a * (fading ? vFade * vFade * vFade : 1.0));
}
`;

/** Pencil tufts: drawn into the ink layer only, behind whatever stands in front of them. */
export const TUFT_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uInkFade; // gone between these distances (tufts near, birds farther)
in vec2 vUV;
in float vZ;
in float vFade;
flat in float vId;
layout(location = 2) out vec4 oInk;
void main() {
  float k = texture(uTex, vUV).a * (1.0 - smoothstep(uInkFade.x, uInkFade.y, vZ)) * 0.8 * vFade;
  if (k < 0.02) discard;
  oInk = vec4(k, 0.0, 0.0, 1.0);
}
`;

/**
 * Anime look: the verge's tufts painted in colour (gl-anime-paint paintTufts), into the
 * albedo over the ground, keeping the ground's tone (so they fall in its shade).
 */
export const TUFT_PAINT_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec3 uGrass; // the verge's green, in the light of the hour
in vec2 vUV;
in float vZ;
in float vFade;
layout(location = 0) out vec4 oAlbedo;
void main() {
  vec4 t = texture(uTex, vUV);
  float a = t.a * vFade * (1.0 - smoothstep(30.0, 60.0, vZ));
  if (a < 0.02) discard;
  float lg = dot(uGrass, vec3(0.3, 0.59, 0.11));
  vec3 grass = mix(vec3(lg), uGrass, 1.35);
  vec3 deep = grass * vec3(0.36, 0.56, 0.44);
  vec3 light = grass * vec3(1.12, 1.12, 0.78) + vec3(0.05, 0.05, 0.0);
  vec3 col = mix(deep, grass, smoothstep(0.1, 0.5, t.r));
  col = mix(col, light, smoothstep(0.55, 0.95, t.r));
  col = mix(col, col * vec3(1.1, 1.06, 0.7) + vec3(0.06, 0.05, 0.0), t.g * 0.6);
  if (t.b > 0.05) {
    int k = int(t.b * 255.0 / 40.0 + 0.5);
    col = k == 1 ? vec3(0.96, 0.56, 0.72)
      : k == 2 ? vec3(0.98, 0.97, 0.93)
      : k == 3 ? vec3(0.99, 0.86, 0.3)
      : k == 4 ? vec3(0.66, 0.52, 0.92)
      : vec3(0.9, 0.3, 0.28);
  }
  oAlbedo = vec4(col, a);
}
`;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/**
 * Sky, sun, cumulus, birds and the panorama, per pixel: three ranges shaped by the region
 * (`ridge`), the landmark between the far and the middle one, the skyline on the near one
 * (both baked in gl-panorama). A change of light or country is a change of uniforms.
 */
export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
${AUX}
${NOISE}
${RIDGE_GLSL}
uniform vec2 uRes;          // CSS px of the picture
uniform float uHorizon;     // share of the height above the horizon
uniform float uFocalPx;
uniform float uHeading;
uniform float uTime;
uniform vec3 uSky0, uSky1, uSky2;
uniform float uSkyOwn; // anime: how much of the hour's own sky shows over the painted cobalt
uniform vec3 uSun;          // x, y shares (z < 0: no sun)
uniform vec3 uSunColor;
uniform vec4 uGlow;
uniform vec3 uCloud;
uniform float uClouds;
uniform vec3 uHillFar, uHillMid, uHillNear;
uniform float uHillHeight;
uniform float uSnow;
uniform vec3 uRidge;        // rough, plateau, sharpness (see ridgeStyle)
uniform sampler2D uLayers;  // landmark (top half), skyline (bottom half)
uniform float uLayerH;
uniform float uLayers_on;
uniform float uBirds;       // 0 none, 1 a flock, 2 soaring birds
uniform vec3 uFarGround;
uniform vec3 uHaze;
uniform float uAnime;       // 1: the painted anime look (preview), 0: the pencil sketch
uniform float uAirless;     // 1: no air (the moon): a black sky with stars, no haze
uniform float uVolcanic;    // 1: the volcano's ranges are dark basalt, lit warm, in a warm haze
uniform float uSea;         // 1: under the sea: the water seen from below for a sky
uniform sampler2D uIsles;   // anime: the painted floating islands (gl-anime-paint), premultiplied
uniform float uIslesTexelsPerUnit;
const float ISLE_FALL_X[${ISLES}] = float[${ISLES}](${ISLE_FALL_X.map((x) => x.toFixed(3)).join(', ')});
in vec2 vUv;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;
layout(location = 2) out vec4 oInk;

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

/**
 * A cumulus at p (x: px around the horizon, y: px from the top): 1 inside. Rows at three
 * heights, a cloud in some cells of each (as many as the sky holds), each a few round puffs,
 * the biggest in the middle, cut flat at the base. shade: 0 on top, 1 at the base.
 */
float cumulus(vec2 p, float hy, out float shade) {
  shade = 0.0;
  float unit = uRes.y / 540.0;
  float cover = clamp(0.2 + 0.22 * uClouds, 0.0, 0.85);
  for (int row = 0; row < 3; row++) {
    float fr = float(row);
    float sc = (1.0 - 0.3 * fr) * unit;
    float baseY = hy * (0.3 + 0.2 * fr);
    float cw = 260.0 * sc;
    float x = p.x + fr * 97.0;
    float k0 = floor(x / cw);
    for (int j = -1; j <= 1; j++) {
      float k = k0 + float(j);
      float h = fhash(vec2(k, fr + 11.0));
      if (h > cover) continue;
      // One hash per cloud: its other numbers are drawn from it.
      float w = cw * (0.32 + 0.28 * fract(h * 37.17));
      float cx = (k + 0.25 + 0.5 * fract(h * 91.31)) * cw;
      float by = baseY + 18.0 * sc * (fract(h * 53.77) - 0.5);
      // Outside its box (puffs reach 0.93 w across and 0.44 w up), nothing to test.
      if (p.y > by || p.y < by - 0.5 * w || abs(x - cx) > 0.95 * w) continue;
      for (int i = 0; i < 5; i++) {
        float fi = float(i) / 4.0 - 0.5;
        float r = w * (0.2 + 0.1 * fract(h * (17.3 + 11.9 * float(i)))) * (1.0 - abs(fi) * 0.9);
        vec2 c = vec2(cx + fi * w * 1.25, by - r * 0.45);
        if (length(vec2(x, p.y) - c) < r) {
          shade = smoothstep(by - w * 0.5, by, p.y);
          return 1.0;
        }
      }
    }
  }
  return 0.0;
}

/**
 * Anime preview: towering summer cumulus over the horizon, a few to a turn of the sky. Each
 * a heap of billows (metaballs roughened by noise), lit from above: a sunlit white top, a
 * lilac middle, a blue-grey base, in painted bands. shade: 0 lit .. 1 base. 1 inside.
 */
float tower(vec2 p, float hy, float scale, float seed, float base0, out float shade, out float rise) {
  shade = 0.0;
  rise = 1.0;
  float unit = uRes.y / 540.0;
  float cw = 760.0 * unit * scale;
  float k0 = floor(p.x / cw);
  float cover = clamp(0.35 + 0.25 * uClouds + (scale < 1.0 ? 0.25 : 0.0), 0.0, 0.9);
  for (int j = -1; j <= 1; j++) {
    float k = k0 + float(j);
    float h = fhash(vec2(k, 71.0 + seed));
    if (h > cover) continue;
    float W = cw * (0.1 + 0.09 * fract(h * 41.3));
    float H = hy * (0.3 + 0.3 * fract(h * 13.7)) * scale;
    float cx = (k + 0.3 + 0.4 * fract(h * 77.1)) * cw;
    float by = hy * (base0 + 0.08 * scale * fract(h * 29.3));
    vec2 q = vec2(p.x - cx, by - p.y); // up from the base
    if (q.y < 0.0 || q.y > H + W * 1.6 || abs(q.x) > W * 3.2) continue;
    // Billows heaped up in tiers, each a roughened ball lit as a ball: a sunlit cap, a shaded
    // belly. Later (higher, smaller) billows sit in front, so each shows its own lit top over
    // the shaded underside of the one below, the way painted summer cumulus are built.
    float rough = fbm(q / (W * 0.3) + h * 17.0) - 0.5;
    bool inside = false;
    float edge = -1.0;
    // The billows give the outline only. The light is painted on the heap as one mass (its
    // height in the heap, its side toward the sun), not ball by ball: a ball shaded on its
    // own shows a dark crescent under every lit top, which no painter would leave.
    float cap = 0.0;
    vec2 lobe = vec2(0.0);
    float occ = 0.0;
    // The rim bubbling in small rounds (cauliflower), a painter's scalloped edge.
    float bub = abs(noise(q / (W * 0.09) + h * 23.0) - 0.5);
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      float lv = fi < 4.0 ? 0.0 : fi < 8.0 ? 1.0 : fi < 11.0 ? 2.0 : fi < 13.0 ? 3.0 : 4.0;
      // Its place in the tier: spread evenly across it (a dome, never leaning), a little off.
      float first = lv == 0.0 ? 0.0 : lv == 1.0 ? 4.0 : lv == 2.0 ? 8.0 : lv == 3.0 ? 11.0 : 13.0;
      float count = lv < 2.0 ? 4.0 : 5.0 - lv;
      float slot = (fi - first + 0.5) / count - 0.5;
      float r = W * (0.72 - 0.1 * lv) * (0.75 + 0.5 * fract(h * (5.1 + fi * 3.3)));
      vec2 c = vec2(
        (slot + (fract(h * (9.7 + fi * 7.1)) - 0.5) * 0.3) * W * (2.6 - 0.45 * lv),
        r * 0.3 + lv * H * 0.24);
      vec2 d = (q - c) / r;
      float len = length(d);
      float margin = 1.0 + 0.16 * rough - 0.22 * bub - len;
      edge = max(edge, margin);
      // Just above a lobe in front: the heap behind it in its shade, a soft grey band that
      // sets the lobe's white top off (the way each puff of a painted cumulus is drawn).
      if (!inside && margin <= -0.06 && d.y > -0.3)
        occ = max(occ, smoothstep(-0.3, -0.06, margin));
      if (margin > -0.06 && !inside) {
        // The lowest lobe in front (each lit top against the greyer heap behind it, as
        // cumulus are painted), so no lobe hangs its shaded belly over a lit one.
        inside = true;
        // Each billow one flat value, from where its top stands in the heap and its side
        // toward the sun: the higher ones in front are whiter, so the white lobes overlap
        // the shaded ones below in scallops (never a dark crescent inside a white one).
        float topY = c.y + r * 0.55;
        cap = topY / (H + W * 0.8) * 1.1 + 0.1 * clamp(-c.x / (W * 2.6), -1.0, 1.0)
          + 0.2 * (fract(h * (3.7 + fi * 1.9)) - 0.5);
        // ...and a lit edge round its upper rim.
        float face = dot(d / max(len, 1e-3), normalize(vec2(-0.35, 1.0)));
        cap += 0.12 * smoothstep(0.78, 0.86, len) * smoothstep(0.3, 0.6, face);
        lobe = d;
      }
    }
    float up = q.y / (H + W * 0.8);
    // Each lobe a ball in the sun: lit on its upper side toward the sun, a soft blue-grey
    // turning under it; with the heap's own light (whiter higher up).
    vec2 ld = lobe / max(1.0, length(lobe));
    vec3 n = vec3(ld, sqrt(max(0.0, 1.0 - dot(ld, ld))));
    float side = uSun.z >= 0.0 ? clamp((uSun.x - 0.5) * 2.0, -1.0, 1.0) : -0.4;
    float ball = dot(n, normalize(vec3(0.5 * side, 0.8, 0.45)));
    // The light as painters lay it on a summer heap: by height in the heap first (a white
    // crown, a lilac belly, a flat blue-grey base), then the side away from the sun turning
    // grey, and grey pockets where one billow stands in front of another; each billow only
    // a little rounded on its own (a shaded half to every billow stacks them like loaves).
    float sideLit = dot(ld, normalize(vec2(side, 0.35))) * (1.0 - smoothstep(0.6, 1.0, up) * 0.5);
    float v = 0.2 + up * 0.78 + 0.08 * (cap - up) + 0.2 * sideLit + 0.08 * ball + 0.05 * rough - 0.13 * occ;
    shade = clamp(1.0 - v, 0.0, 1.0);
    if (inside) {
      rise = q.y / W;
      // A soft edge, dragged sideways by the brush in wisps (painted, never cut out).
      float drag = noise(vec2(q.x / (W * 0.7), q.y / (W * 0.07)) + h * 31.0) - 0.5;
      return smoothstep(-0.06, 0.02, edge + drag * 0.08);
    }
  }
  return 0.0;
}

/**
 * Anime look: a range painted as the films' backdrops paint mountains. Its faces lit or in a
 * cool shade by which way they turn from the sun (the crest's slope, taken over a wider span
 * lower down, so a face widens toward the foot and its edge wanders down from each peak);
 * snow in the mountains over the far range's upper part, running down the gullies in streaks,
 * rock showing below and woods at the foot; elsewhere hills under woods, dabbed in clumps.
 * which: 0 far, 1 middle, 2 near; e: height above the horizon; top: the crest there.
 */
float rangeTop(float a, int which, vec3 st) {
  if (which == 0) {
    float t = farTop(a, st);
    if (uSnow > 0.5)
      t += 0.09 * pow(1.0 - abs(sin(a * 23.0 + 1.3)), 3.0) + 0.05 * pow(1.0 - abs(sin(a * 57.0 + 0.4)), 4.0);
    return t;
  }
  return which == 1 ? midTop(a, st) : nearTop(a, st);
}
vec3 paintRange(float a, float e, float top, int which, vec3 st, vec3 base) {
  float depth = top - e;
  float sunSide = uSun.z >= 0.0 ? sign(uSun.x - 0.5 + 1e-3) : -1.0;
  // (the nearer ranges read over a wider span: broad masses of light and shade, not stripes)
  float w = which == 0 ? 0.004 + depth * 0.05 : 0.018 + depth * 0.1;
  // (taken a little toward the sun lower down: the shaded face spreads out from under each
  // peak in a slant, as a mountain's shadow side does, not straight down)
  float ac = a + depth * (which == 0 ? 0.12 : 0.07) * sunSide;
  float slope = (rangeTop(ac + w, which, st) - rangeTop(ac - w, which, st)) / (2.0 * w);
  // (gullies and spurs: the face's edge breaks into streaks running down)
  float gully = noise(vec2(a * (which == 0 ? 150.0 : 90.0), e * 2.5 + float(which) * 7.0));
  float face = -slope * sunSide + (gully - 0.5) * 0.35 + 0.05;
  float lit = smoothstep(-0.03, 0.03, face);
  if (which >= 1) {
    // (the nearer ranges in broad masses: the slope read over a wide span, so the ridge's
    // small ripples do not throw stripes of shade down the face)
    float wb = 0.035 + depth * 0.1;
    float ab = a + depth * 0.06 * sunSide;
    float slopeB = (rangeTop(ab + wb, which, st) - rangeTop(ab - wb, which, st)) / (2.0 * wb);
    lit = smoothstep(-0.12, 0.12, -slopeB * sunSide + (gully - 0.5) * 0.2 + 0.05);
  }
  // The foot sinks into the air: lighter, bluer.
  float foot = 1.0 - smoothstep(0.0, max(top, 0.05) * 0.9, e);
  vec3 col;
  bool snowy = uSnow > 0.5 && which <= 1;
  // (the snow on the upper part only, its edge running down the gullies in long fingers,
  // the rock between them showing blue-violet: never a range white to its foot)
  float snowD = which == 0 ? top * (0.24 + 0.2 * noise(vec2(a * 18.0, 3.0))) : top * 0.18;
  float finger = pow(gully, 1.6) * 1.4 + 0.25 * noise(vec2(a * 420.0, 1.7));
  float inSnow = snowy ? step(depth, snowD * (0.45 + finger)) : 0.0;
  if (inSnow > 0.5) {
    vec3 snowLit = vec3(0.99, 0.97, 0.94);
    vec3 snowShade = vec3(0.64, 0.72, 0.9);
    col = mix(snowShade, snowLit, lit);
    // (the light across a snowfield, a touch warmer toward the crest)
    col = mix(col, col * vec3(1.0, 0.98, 0.95), smoothstep(0.1, 0.0, depth) * lit);
  } else if (snowy || (uSnow > 0.5 && which == 2)) {
    // Rock, in long strokes down the face, then the woods at its foot.
    // (a blue-violet, deeper than the snow and the air, so the snow reads against it)
    vec3 rock = mix(base, vec3(0.44, 0.46, 0.6), which == 0 ? 0.62 : 0.5);
    vec3 rockLit = rock * vec3(1.12, 1.08, 1.0);
    vec3 rockShade = rock * vec3(0.6, 0.66, 0.84);
    col = mix(rockShade, rockLit, lit);
    col *= 0.9 + 0.2 * noise(vec2(a * 120.0, e * 6.0));
    float woods = smoothstep(top * 0.55, top * 0.75, depth + (gully - 0.5) * top * 0.3);
    vec3 wood = mix(base, vec3(0.18, 0.36, 0.36), 0.55);
    wood = mix(wood * vec3(0.66, 0.78, 0.9), wood * 1.12, lit);
    col = mix(col, wood, woods);
  } else if (st.y > 0.0) {
    // Buttes: sandstone in level beds, the sunlit faces warm, the shade a violet; the flat
    // tops caught by the light; a slope of scree at the foot.
    vec3 sLit = base * vec3(1.14, 1.0, 0.84) + vec3(0.07, 0.03, 0.0);
    vec3 sSh = base * vec3(0.66, 0.56, 0.74);
    col = mix(sSh, sLit, smoothstep(-0.06, 0.06, face));
    float bed = fract(e / max(top, 0.05) * 7.0 + (noise(vec2(a * 40.0, e * 4.0)) - 0.5) * 0.5);
    col *= 0.9 + 0.14 * smoothstep(0.35, 0.6, bed);
    col = mix(col, sLit * 1.06, smoothstep(0.015, 0.0, depth) * 0.7);
    float scree = 1.0 - smoothstep(top * 0.18, top * 0.32, e + (gully - 0.5) * top * 0.12);
    col = mix(col, mix(sSh, sLit, 0.6) * vec3(1.04, 0.98, 0.9), scree * 0.7);
  } else {
    // Hills under woods: the lit face a fresh green, the shade a deep blue-green; clumps of
    // trees dabbed over it, rounder and larger on the nearer range.
    vec3 g = base;
    vec3 gLit = g * vec3(1.1, 1.1, 0.92) + vec3(0.03, 0.04, 0.0);
    vec3 gShade = g * vec3(0.62, 0.76, 0.88);
    // (hills turn softly: a soft brushed edge, wide, between the lit face and the shade)
    // (and in broad masses: the slope read over a wide span, so the small ripples of the
    // ridge line do not throw stripes of shade down the face)
    float wh = 0.035 + depth * 0.1;
    float ah = a + depth * 0.06 * sunSide;
    float slopeH = (rangeTop(ah + wh, which, st) - rangeTop(ah - wh, which, st)) / (2.0 * wh);
    float faceH = -slopeH * sunSide + (gully - 0.5) * 0.2 + 0.05;
    col = mix(gShade, gLit, smoothstep(-0.25, 0.25, faceH));
    // (dabs of a brush's size on the screen: a few dozen pixels, never a grain)
    float sc = which == 2 ? 70.0 : which == 1 ? 95.0 : 130.0;
    vec2 cp = vec2(a * sc, e * sc * 0.3);
    float clump = noise(cp) * 0.7 + noise(cp * 2.1 + 5.0) * 0.3;
    col *= mix(0.92, 1.04, smoothstep(0.2, 0.8, clump));
    // (a light rim along the crest, where the sun grazes it)
    col = mix(col, gLit * 1.06, smoothstep(0.012, 0.0, depth) * lit * 0.6);
  }
  // (the moon's hills are bare grey rock, whatever grows on the land's palette)
  if (uAirless > 0.0) {
    float lg = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(lg) * vec3(0.95, 0.97, 1.05), uAirless);
  }
  if (uVolcanic > 0.5) {
    // (the volcano's ranges: cooled basalt, dark, its faces to the low sun lit a warm copper,
    // the shade a deep plum, the crest rimmed with light; their foot lost in a warm smoky haze)
    vec3 bas = base * vec3(0.3, 0.24, 0.3);
    vec3 basLit = base * vec3(0.92, 0.62, 0.5) + vec3(0.08, 0.02, 0.0);
    col = mix(bas, basLit, lit * (0.55 + 0.45 * smoothstep(0.0, 0.4, depth / max(top, 0.05))));
    col *= 0.9 + 0.18 * noise(vec2(a * 110.0, e * 5.0));
    col = mix(col, basLit * 1.15, smoothstep(0.012, 0.0, depth) * lit * 0.7);
    return mix(col, mix(col, vec3(0.86, 0.64, 0.58), 0.55), foot * 0.6);
  }
  // (no air on the moon: the foot of the range is as stark as its crest)
  return mix(col, mix(col, vec3(0.62, 0.74, 0.88), 0.5), foot * 0.55 * (1.0 - uAirless));
}

/**
 * Anime look, fantasy: an island afloat in the sky (a few around a turn of the sky), painted
 * before the ride (gl-anime-paint bakeIsles: a grassy cap and its grove, a rock in strata
 * tapering to a point, moss and roots hanging from it), lit from the sun's side by mirroring
 * the painting; a waterfall pours off its edge into a trail of mist; the air pales it like the
 * far hills. p: sky px (x round the turn), hy: the horizon; 1 inside.
 */
float island(vec2 p, float hy, float sunSide, vec3 sky, out vec3 col) {
  col = sky;
  float unit = uRes.y / 540.0;
  float cw = 950.0 * unit;
  float k0 = floor(p.x / cw);
  for (int j = -1; j <= 1; j++) {
    float k = k0 + float(j);
    float h = fhash(vec2(k, 313.0));
    if (h > 0.4) continue;
    float W = cw * (0.06 + 0.07 * fract(h * 31.7));
    float cx = (k + 0.25 + 0.5 * fract(h * 57.3)) * cw;
    float cy = hy * (0.26 + 0.3 * fract(h * 19.1)) + sin(uTime * 0.3 + h * 30.0) * 2.5 * unit;
    vec2 q = vec2((p.x - cx) / W, (cy - p.y) / W);
    if (abs(q.x) > 1.4 || q.y > 1.2 || q.y < -4.0) continue;
    int v = int(fract(h * 13.7) * ${ISLES}.0);
    bool found = false;
    // The waterfall, off the edge where the spring spills, white water streaming down,
    // thinning into mist.
    // (the painting, lit from its right, turned to face the sun)
    float m = sunSide;
    float wx = ISLE_FALL_X[v] * m;
    float fallTop = 0.1 * sqrt(max(0.0, 1.0 - wx * wx)) - 0.2;
    float spread = 0.04 + 0.035 * max(0.0, fallTop - q.y);
    if (abs(q.x - wx) < spread && q.y < fallTop && q.y > -3.6) {
      float streak = fract((q.y + uTime * 0.9) * 3.0 + noise(vec2(q.x * 40.0, 0.0)) * 0.8);
      vec3 water = mix(vec3(0.82, 0.92, 0.98), vec3(1.0), smoothstep(0.5, 0.9, streak));
      float fade = smoothstep(-3.6, -1.6, q.y);
      col = mix(sky, water, 0.85 * fade);
      found = true;
    }
    // Mist where the water gives out.
    float mist = exp(-pow(length((q - vec2(wx, -3.0)) * vec2(1.6, 1.0)), 2.0) * 1.2);
    if (!found && mist > 0.05) { col = mix(sky, vec3(0.96, 0.98, 1.0), mist * 0.6); found = true; }
    // The painting over them (premultiplied: its edge filters cleanly, a pixel wide).
    if (abs(q.x) < ${ISLE_BOX.x.toFixed(2)} && q.y < ${ISLE_BOX.top.toFixed(2)} && q.y > ${ISLE_BOX.bottom.toFixed(2)}) {
      vec2 uv = vec2(
        (float(v) + (q.x * m + ${ISLE_BOX.x.toFixed(2)}) / ${(2 * ISLE_BOX.x).toFixed(2)}) / ${ISLES}.0,
        (${ISLE_BOX.top.toFixed(2)} - q.y) / ${(ISLE_BOX.top - ISLE_BOX.bottom).toFixed(2)}
      );
      float lod = max(0.0, log2(uIslesTexelsPerUnit / W));
      vec4 s = textureLod(uIsles, uv, lod);
      if (s.a > 0.03) {
        vec3 isle = s.rgb / s.a;
        // (over a world of snow, glacier or pack ice, the isle's greens lie under snow: white
        // lit, blue in the hollows, its earth and rock left as painted)
        if (uSnow > 0.5 && dot(uHillNear, vec3(0.3, 0.59, 0.11)) > 0.68) {
          float green = clamp((isle.g - max(isle.r, isle.b)) * 6.0, 0.0, 1.0);
          float li = dot(isle, vec3(0.3, 0.59, 0.11));
          vec3 snowI = mix(vec3(0.62, 0.7, 0.88), vec3(0.97, 0.98, 1.0), smoothstep(0.2, 0.6, li));
          isle = mix(isle, snowI, green);
        }
        col = mix(col, isle, smoothstep(0.15, 0.6, s.a));
        found = true;
      }
    }
    if (found) {
      col = mix(col, sky, 0.3);
      return 1.0;
    }
  }
  return 0.0;
}

/**
 * Anime look, fantasy: an airship drifting across the sky, a plump striped canvas balloon
 * with fins, a little gondola hung under it and a spinning propeller. 1 inside.
 */
float airship(vec2 px, float a, float hy, vec3 sky, out vec3 col) {
  col = sky;
  float unit = uRes.y / 540.0;
  // Two around a turn of the sky.
  float turn = 3.1415927 * uFocalPx;
  float x = mod(a * uFocalPx - uTime * 6.0 * unit + 0.15 * uFocalPx, turn) - 0.5 * turn;
  vec2 q = vec2(x, hy * 0.24 + sin(uTime * 0.4) * 2.0 * unit - px.y) / unit; // up, units
  if (abs(q.x) > 40.0 || q.y > 14.0 || q.y < -26.0) return 0.0;
  // Heading left (it drifts against the turn): the nose at -x.
  vec2 e = q / vec2(30.0, 10.0);
  float env = dot(e, e);
  bool hit = false;
  if (env < 1.0) {
    vec3 n = normalize(vec3(e, sqrt(1.0 - env)));
    float l = dot(n, normalize(vec3(-0.3, 0.8, 0.55)));
    float band = step(0.5, fract(q.x / 7.0));
    vec3 cloth = band > 0.5 ? vec3(0.93, 0.86, 0.72) : vec3(0.78, 0.43, 0.31);
    col = mix(cloth * vec3(0.62, 0.64, 0.82), cloth, smoothstep(0.15, 0.3, l));
    col = mix(col, cloth * 1.12 + 0.05, smoothstep(0.75, 0.85, l) * 0.8);
    hit = true;
  }
  // Fins at the tail.
  vec2 f = q - vec2(29.0, 0.0);
  if (!hit && f.x > -6.0 && f.x < 7.0 && abs(f.y) < (f.x + 6.0) * 0.75 && abs(f.y) > 1.0) {
    col = vec3(0.72, 0.38, 0.28);
    hit = true;
  }
  // The gondola and its ropes.
  vec2 g = q - vec2(-2.0, -16.0);
  if (!hit && abs(g.x) < 9.0 && abs(g.y) < 2.6) {
    col = mix(vec3(0.45, 0.32, 0.24), vec3(0.62, 0.45, 0.32), step(0.0, g.y));
    if (abs(g.y) < 0.8 && fract(g.x / 3.0) < 0.45) col = vec3(0.95, 0.85, 0.55); // windows
    hit = true;
  }
  if (!hit && q.y < -9.0 && q.y > -13.5) {
    float r1 = abs(q.x + 8.0 + (q.y + 9.0) * 0.2);
    float r2 = abs(q.x - 4.0 - (q.y + 9.0) * 0.1);
    if (min(r1, r2) < 0.35) { col = vec3(0.35, 0.28, 0.25); hit = true; }
  }
  // The propeller: a blur of a disc behind the gondola.
  vec2 pr = q - vec2(9.5, -16.0);
  if (!hit && abs(pr.x) < 0.8 && abs(pr.y) < 4.0) {
    col = mix(sky, vec3(0.4, 0.34, 0.3), 0.45 + 0.2 * sin(uTime * 40.0));
    hit = true;
  }
  if (hit) col = mix(col, sky, 0.18);
  return hit ? 1.0 : 0.0;
}

/** Pencil birds: a flock of small flapping ticks crossing, or a few gliding high. */
float birds(vec2 px) {
  if (uBirds < 0.5) return 0.0;
  bool soar = uBirds > 1.5;
  float s = soar ? 9.0 : 5.5;
  vec2 c = soar
    ? vec2(uRes.x * (0.3 + 0.18 * sin(uTime * 0.05)), uRes.y * 0.16)
    : vec2(uRes.x * fract(0.15 + uTime * 0.011), uRes.y * (0.2 + 0.04 * sin(uTime * 0.2)));
  float ink = 0.0;
  int n = soar ? 3 : 7;
  for (int i = 0; i < 7; i++) {
    if (i >= n) break;
    float fi = float(i);
    vec2 at = c + (soar
      ? vec2(cos(uTime * 0.3 + fi * 2.1), sin(uTime * 0.3 + fi * 2.1) * 0.35) * 70.0
      : vec2(-fi * 15.0 + 6.0 * sin(fi * 1.7), (mod(fi, 2.0) - 0.5) * 9.0 + fi * 2.0));
    vec2 p = (px - at) / s;
    float flap = soar ? 0.25 : 0.55 * sin(uTime * 9.0 + fi * 1.3);
    float d = min(segDist(p, vec2(-1.0, -flap), vec2(0.0, 0.15)), segDist(p, vec2(0.0, 0.15), vec2(1.0, -flap)));
    ink = max(ink, 1.0 - smoothstep(0.1, 0.24, d));
  }
  return ink;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes; // CSS px from the top left
  float hy = uHorizon * uRes.y;
  if (px.y > hy) {
    vec3 farG = uFarGround;
    if (uAnime > 0.5) {
      // The plain beyond the drawn land, painted on as the land itself fading into a blue
      // air (never a pale fog bank): the near range's colour, in long level strokes.
      // (anchored round the turn of the horizon, as the ranges are)
      float a0 = atan((px.x - uRes.x * 0.5) / uFocalPx) + uHeading;
      float k = (px.y - hy) / max(uRes.y - hy, 1.0);
      float strokes = noise(vec2(a0 * 22.0, k * 45.0)) * 0.6 + noise(vec2(a0 * 60.0, k * 110.0) + 3.0) * 0.4;
      vec3 land = mix(uHillNear, uHillMid, 0.3) * (0.92 + 0.14 * strokes);
      farG = mix(land, vec3(0.6, 0.72, 0.86), (0.42 - 0.3 * smoothstep(0.0, 0.25, k)) * (1.0 - uAirless));
    }
    oAlbedo = vec4(farG, 1.0);
    oAux = aux(6.0, 1e5);
    oInk = vec4(0.0, 0.5, 0.0, 1.0);
    return;
  }
  float t = px.y / max(hy, 1.0);
  vec3 col = mix(uSky0, uSky1, smoothstep(0.0, 0.55, t));
  col = mix(col, uSky2, smoothstep(0.55, 1.0, t));
  float a = atan((px.x - uRes.x * 0.5) / uFocalPx) + uHeading;
  if (uAnime > 0.5) {
    // A deep cobalt overhead, paling to a milky blue at the horizon (kept toward the light's:
    // the more, the more the hour has its own sky, a peach dawn, a golden evening, a grey day).
    vec3 deep = mix(vec3(0.11, 0.36, 0.78), vec3(0.6, 0.81, 0.96), pow(t, 1.4));
    col = mix(deep, col, uSkyOwn);
    if (uSea > 0.0) {
      // Under the sea: the bright surface overhead, the water deepening below it to the
      // blue-green haze at the horizon; the surface's ripples a net of light, nearer and
      // bigger overhead; shafts of sunlight slanting down through the water, drifting.
      vec3 sea = mix(vec3(0.66, 0.92, 0.93), vec3(0.17, 0.55, 0.66), smoothstep(0.0, 0.5, t));
      sea = mix(sea, mix(uHaze, vec3(0.3, 0.66, 0.72), 0.4), smoothstep(0.5, 1.0, t));
      vec2 sq = vec2(a * 5.0, 1.6 / (t + 0.18)) + vec2(uTime * 0.04, uTime * 0.12);
      float net = 1.0 - smoothstep(0.0, 0.07, abs(noise(sq) - noise(sq * 1.6 + 7.0 - uTime * 0.08)));
      sea = mix(sea, vec3(0.9, 1.0, 0.97), net * 0.55 * (1.0 - smoothstep(0.05, 0.45, t)));
      float lean = uSun.z >= 0.0 ? (uSun.x - 0.5) * 1.2 : 0.3;
      float shaft = noise(vec2((a + t * lean) * 7.0, uTime * 0.05)) * 0.7 + noise(vec2((a + t * lean) * 19.0, 3.0 + uTime * 0.03)) * 0.3;
      sea += vec3(0.22, 0.3, 0.26) * smoothstep(0.55, 0.8, shaft) * (1.0 - smoothstep(0.2, 0.95, t));
      // (the water closing over the sky from the top down as one rides in)
      col = mix(col, sea, clamp(uSea * 1.6 - t * 0.6, 0.0, 1.0));
    }
    if (uAirless > 0.0) {
      // No air: the black of space down to the ground, a little ink-blue near the horizon.
      vec3 spc = mix(vec3(0.008, 0.01, 0.03), vec3(0.05, 0.06, 0.13), pow(t, 3.0));
      // A faint band of the galaxy across it, and the stars, fixed round the turn of the sky.
      float band = fbm(vec2(a * 2.2 + t * 1.6, t * 5.0 - a * 0.7) + 40.0);
      float inBand = smoothstep(0.08, 0.0, abs(t - 0.35 - 0.22 * sin(a * 1.3))) * smoothstep(0.45, 0.75, band);
      spc += vec3(0.05, 0.05, 0.08) * inBand;
      vec2 sc = vec2(a * uFocalPx, px.y) / 6.0;
      vec2 cell = floor(sc);
      float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
      float thick = 0.03 + 0.06 * inBand;
      if (h < thick) {
        vec2 at = vec2(fract(h * 71.3), fract(h * 37.9)) * 0.6 + 0.2;
        float dd = length(fract(sc) - at) * 6.0; // px
        float big = fract(h * 113.0);
        float rad = 0.6 + 1.1 * big * big;
        float tw = 0.75 + 0.25 * sin(uTime * (1.0 + 3.0 * big) + h * 90.0);
        vec3 sCol = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.92, 0.78), fract(h * 9.1));
        spc = mix(spc, sCol, (1.0 - smoothstep(rad * 0.4, rad, dd)) * tw * (1.0 - 0.6 * t));
      }
      // (the black of space coming down over the blue from the top as one rides in)
      col = mix(col, spc, clamp(uAirless * 1.6 - t * 0.6, 0.0, 1.0));
    }
  }
  // A sky wash is never even.
  col *= 1.0 + 0.05 * (noise(vec2(a * 4.0, t * 3.0) + 11.0) - 0.5) * (1.0 - uAirless);
  float id = 0.0;
  float tone = 1.0;
  float dir = 0.3;

  if (uSun.z >= 0.0) {
    vec2 sp = uSun.xy * uRes;
    float r = length(px - sp) / uRes.y;
    col = mix(col, uGlow.rgb, uGlow.a * exp(-r * 9.0) * (1.0 - uAirless));
    if (uAnime > 0.5) {
      // A glowing white sun, no outline, its light flooding the sky around it; through the
      // water no disc, only a bright blur on the surface; in space a hard white disc, no sky
      // to light up, only a small corona.
      col += vec3(1.0, 0.97, 0.9) * (exp(-r * 60.0) * 0.6 + exp(-r * 14.0) * 0.06) * uAirless;
      if (r < 0.022 && uAirless > 0.5) { col = vec3(1.0, 0.99, 0.96); id = 5.0; }
      float dry = (1.0 - uSea) * (1.0 - uAirless);
      col = mix(col, vec3(1.0, 0.98, 0.9), (exp(-r * 28.0) * 0.9 + exp(-r * 6.0) * 0.18) * dry);
      col = mix(col, vec3(0.95, 1.0, 0.94), exp(-r * 10.0) * 0.6 * uSea);
      if (r < 0.03 && uSea < 0.5 && uAirless <= 0.5) { col = mix(col, vec3(1.0, 0.99, 0.94), 1.0 - 2.0 * uSea); id = 5.0; }
    } else if (r < 0.045) { col = uSunColor; id = 5.0; }
  }

  // From the moon, the Earth hangs in the black: an ocean-blue ball, its lands and swirls
  // of cloud, lit on the sun's side, a thin blue air round its rim.
  if (uAnime > 0.5 && uAirless > 0.0 && id == 0.0) {
    float sunSideE = uSun.z >= 0.0 ? sign(uSun.x - 0.5 + 1e-3) : 1.0;
    float rE = uRes.y * 0.11;
    for (int j = 0; j < 1; j++) {
      // (on the screen, as the sun is: across the sky from it)
      float ex = uSun.z >= 0.0 && uSun.x > 0.5 ? 0.24 : 0.76;
      vec2 q = (px - vec2(uRes.x * ex, max(hy * 0.42, rE * 1.3))) / rE;
      float rr = length(q);
      if (rr > 1.25) continue;
      if (rr < 1.0) {
        vec3 nE = vec3(q.x, -q.y, sqrt(max(0.0, 1.0 - rr * rr)));
        float spin = uTime * 0.01 + float(j) * 2.0;
        vec2 geo = vec2(atan(nE.x, nE.z) + spin, asin(clamp(nE.y, -1.0, 1.0)));
        vec3 sea = mix(vec3(0.1, 0.32, 0.72), vec3(0.18, 0.46, 0.86), nE.z);
        // (a few broad continents, painted flat: no speckle at this size)
        float landE = smoothstep(0.56, 0.62, noise(geo * vec2(1.3, 1.6) + 7.0) * 0.8 + noise(geo * 3.1 + 2.0) * 0.2);
        vec3 ground = mix(vec3(0.36, 0.56, 0.3), vec3(0.72, 0.6, 0.4), smoothstep(0.4, 0.7, noise(geo * 1.8)));
        vec3 eCol = mix(sea, ground, landE);
        float swirl = smoothstep(0.6, 0.72, noise(vec2(geo.x * 2.0 + geo.y * 1.5, geo.y * 3.5) + 3.0) * 0.75 + noise(geo * 5.0 + 9.0) * 0.25);
        eCol = mix(eCol, vec3(0.97, 0.98, 1.0), swirl * 0.85);
        eCol = mix(eCol, vec3(0.95), smoothstep(1.15, 1.4, abs(geo.y)));
        float litE = dot(nE, normalize(vec3(0.8 * sunSideE, 0.35, 0.5)));
        float dayE = smoothstep(-0.08, 0.12, litE);
        // (the night side a deep blue, never the black of space: the ball keeps its round; a
        // few towns lit on the land in it)
        vec3 nightE = eCol * 0.16 + vec3(0.035, 0.06, 0.15);
        float townsE = step(0.86, noise(geo * 14.0 + 5.0)) * landE * (1.0 - dayE);
        nightE = mix(nightE, vec3(1.0, 0.82, 0.48), townsE * 0.8);
        eCol = mix(nightE, eCol * 1.05, dayE);
        eCol = mix(eCol, vec3(0.45, 0.7, 1.0), pow(rr, 6.0) * 0.5 * dayE);
        // (its air seen edge-on all the way round, faint over the night)
        eCol = mix(eCol, vec3(0.42, 0.64, 1.0), smoothstep(0.93, 0.985, rr) * mix(0.35, 0.75, dayE));
        col = mix(col, eCol, (1.0 - smoothstep(0.985, 1.0, rr)) * uAirless);
        if (rr < 0.985 && uAirless > 0.5) id = 4.0;
      }
      // its air, a thin glow outside the lit limb
      float limb = clamp(dot(normalize(q * vec2(1.0, -1.0)), vec2(sunSideE, 0.3)), 0.0, 1.0);
      col += vec3(0.25, 0.5, 1.0) * exp(-max(rr - 1.0, 0.0) * 18.0) * step(1.0, rr) * (0.12 + 0.4 * limb) * uAirless;
    }
  }

  // High wisps, a faint wash without outline.
  if (t < 0.5 && uClouds > -1.0) {
    float wisp = fbm(vec2(a * 3.0 + uTime * 0.002, t * 14.0) + 5.0);
    col = mix(col, uCloud, 0.35 * smoothstep(0.62, 0.8, wisp) * (1.0 - smoothstep(0.2, 0.5, t)) * (1.0 - clamp((uSea + uAirless) * 2.0, 0.0, 1.0)));
  }

  // (the sun goes behind the clouds)
  if (uAnime > 0.5 && (id == 0.0 || id == 5.0) && uClouds > -1.0) {
    float shade, rise;
    // The great towers, and a row of small fair-weather heaps low over the horizon, paler
    // in the air between.
    float far = 0.0;
    float cloud = tower(vec2(a * uFocalPx + uTime * 2.0, px.y), hy, 1.0, 0.0, 0.84, shade, rise);
    if (cloud <= 0.0) {
      cloud = tower(vec2(a * uFocalPx + uTime * 0.8, px.y), hy, 0.3, 13.0, 0.955, shade, rise);
      far = 1.0;
    }
    if (cloud > 0.0) {
      vec3 skyHere = col;
      vec3 top = vec3(1.0, 0.99, 0.96);
      vec3 mid = vec3(0.8, 0.84, 0.94);
      vec3 base = vec3(0.54, 0.62, 0.8);
      // The brush in the paint: values dragged in soft strokes, not flat cut shapes.
      float unitC = uRes.y / 540.0;
      vec2 onCloud = vec2(a * uFocalPx + uTime * (far > 0.5 ? 0.8 : 2.0), px.y);
      float br = fbm(onCloud / (unitC * vec2(26.0, 9.0)) + 3.0) - 0.5;
      shade = clamp(shade + br * 0.16, 0.0, 1.0);
      // Three values, their borders wandering and soft (wet into wet).
      col = mix(top, mid, smoothstep(0.4, 0.46, shade));
      col = mix(col, base, smoothstep(0.62, 0.7, shade));
      // Sunlit tops, a base that melts into the sky as mist.
      col = mix(col, mix(skyHere, base, 0.35), (1.0 - smoothstep(0.0, 0.6, rise)) * 0.7);
      col = mix(col, skyHere, far * 0.3);
      // (fading as the water closes over the sky)
      col = mix(skyHere, col, cloud * (1.0 - clamp((uSea + uAirless) * 2.0, 0.0, 1.0)));
      if (cloud > 0.4 && uSea + uAirless < 0.25) id = 4.0;
    }
  }
  // Cumulus: heaps of round puffs on a flat greyer base, in rows smaller toward the horizon.
  if (uAnime < 0.5 && id == 0.0 && uClouds > -1.0) {
    float shade;
    float c = cumulus(vec2(a * uFocalPx + uTime * 3.0, px.y), hy, shade);
    if (c > 0.5) {
      col = mix(uCloud, uCloud * vec3(0.8, 0.82, 0.88), shade);
      tone = mix(1.0, 0.78, smoothstep(0.55, 1.0, shade));
      dir = 0.12;
      id = 4.0;
    }
  }

  // Three ranges, far to near; the landmark behind the middle one, the skyline on the near.
  // Fantasy, in the anime look: islands afloat behind the clouds, an airship crossing.
  if (uAnime > 0.5 && id == 0.0 && uClouds > -1.0) {
    float sunSide = uSun.z >= 0.0 ? sign(uSun.x - 0.5 + 1e-3) : -1.0;
    vec3 thing;
    float keep = 1.0 - clamp((uSea + uAirless) * 2.0, 0.0, 1.0);
    if (island(vec2(a * uFocalPx + uTime * 1.0, px.y), hy, sunSide, col, thing) > 0.5) {
      col = mix(col, thing, keep);
      if (keep > 0.5) id = 4.0;
    } else if (airship(px, a, hy, col, thing) > 0.5) {
      col = mix(col, thing, keep);
      if (keep > 0.5) id = 4.0;
    }
  }

  float panH = uRes.y * 0.2 * (0.4 + 0.8 * uHillHeight);
  float e = (hy - px.y) / panH; // panorama heights above the horizon
  vec3 st = vec3(uRidge.x, uRidge.y, uRidge.z);
  float ft = farTop(a, st);
  if (uAnime > 0.5 && uSnow > 0.5) {
    // (painted peaks are pointed: a few sharp crests over the long waves)
    ft += 0.09 * pow(1.0 - abs(sin(a * 23.0 + 1.3)), 3.0) + 0.05 * pow(1.0 - abs(sin(a * 57.0 + 0.4)), 4.0);
  }
  if (e < ft && uAnime > 0.5) {
    id = 1.0;
    col = paintRange(a, e, ft, 0, st, uHillFar);
  } else if (e < ft) {
    col = uHillFar; id = 1.0;
    if (uSnow > 0.5 && e > ft - 0.18 * ridge(a, 1.7, st.z, st.x, st.y) - 0.04) col = mix(uHillFar, vec3(0.97), 0.78);
    // The face turned from the light is hatched.
    if (farTop(a + 0.004, st) > farTop(a - 0.004, st)) { tone = 0.55; dir = 0.28; }
  }
  float u = fract(a / 6.2831853);
  if (uLayers_on > 0.5 && e < uLayerH) {
    vec4 lm = texture(uLayers, vec2(u, (uLayerH - e) / (2.0 * uLayerH)));
    if (lm.a > 0.5) {
      col = lm.rgb;
      id = 9.0;
      tone = 1.0;
      // (anime: a little richer and a touch cooler, as a far castle is painted on the
      // backdrop: it keeps its own stone and roofs, the air only veils them; a stronger
      // blue turned every landmark into a flat blue cut-out)
      if (uAnime > 0.5) {
        float ll = dot(col, vec3(0.3, 0.59, 0.11));
        col = mix(vec3(ll), col, 1.2) * vec3(0.9, 0.92, 0.97);
      }
    }
  }
  if (e < midTop(a, st)) {
    col = uHillMid; id = 2.0;
    tone = midTop(a + 0.004, st) > midTop(a - 0.004, st) ? 0.62 : 1.0;
    if (uAnime > 0.5) { col = paintRange(a, e, midTop(a, st), 1, st, uHillMid); tone = 1.0; }
  }
  if (e < nearTop(a, st)) {
    col = uHillNear; id = 3.0;
    tone = nearTop(a + 0.004, st) > nearTop(a - 0.004, st) ? 0.72 : 1.0;
    if (uAnime > 0.5) { col = paintRange(a, e, nearTop(a, st), 2, st, uHillNear); tone = 1.0; }
  }
  if (uLayers_on > 0.5 && e < uLayerH) {
    vec4 sk = texture(uLayers, vec2(u, (2.0 * uLayerH - e) / (2.0 * uLayerH)));
    if (sk.a > 0.5) { col = sk.rgb; id = 3.0; tone = 1.0; }
  }
  // The air: the ranges sink into the haze toward their feet.
  float air = id == 1.0 ? 0.3 : id == 2.0 ? 0.18 : id == 9.0 ? 0.15 : 0.1;
  if (id >= 1.0 && id <= 3.0 || id == 9.0) col = mix(col, uHaze, air * (0.5 + 0.5 * smoothstep(0.9, 0.0, e)) * (1.0 - uAirless));
  // (anime: and the hour's own air, as much as it has its own sky: the ranges turn peach on a
  // golden evening, mauve at dusk, grey under a grey sky; the far ones most)
  if (uAnime > 0.5 && (id >= 1.0 && id <= 3.0 || id == 9.0)) {
    float hourAir = (id == 1.0 ? 0.62 : id == 2.0 ? 0.45 : id == 9.0 ? 0.5 : 0.3)
      * clamp((uSkyOwn - 0.3) * 1.6, 0.0, 1.0) * (1.0 - uAirless)
      // (the volcano's own sky is strong: its dark ranges keep their basalt through it)
      * (1.0 - 0.6 * uVolcanic);
    col = mix(col, mix(uSky1, uSky2, 0.55), hourAir);
  }
  oAlbedo = vec4(col, tone);
  oAux = aux(id, 1e5);
  float pencil = id < 1.0 || id == 4.0 || id == 5.0 ? birds(px) : 0.0;
  if (uSun.z >= 0.0 && id == 0.0 && uAnime < 0.5) {
    // The sun's rays, short strokes around it as a hand draws them.
    vec2 dp = px - uSun.xy * uRes;
    float r = length(dp) / uRes.y;
    float k = atan(dp.y, dp.x) / 6.2831853 * 14.0 + 0.25 + uTime * 0.01;
    float wid = abs(fract(k) - 0.5) / max(fwidth(k), 1e-4);
    float len = 0.058 + 0.018 * step(0.5, fract(floor(k) * 0.5));
    float ray = (1.0 - smoothstep(0.7, 1.5, wid)) * step(0.056, r) * (1.0 - smoothstep(len, len + 0.004, r));
    pencil = max(pencil, ray * 0.75);
  }
  oInk = vec4(pencil, dir, 0.0, 1.0);
}
`;

/**
 * The style pass: the whole picture in pen, wash and paper.
 * - ink: where the object changes (id), where depth folds (a crest, a silhouette: the
 *   Laplacian of inverse depth, zero on any plane), where the colour changes sharply, and the
 *   scene's own pencil marks; all sampled at a position that wanders (the hand), re-drawn a
 *   few times a second (the boil); heavier near, lighter far; broken here and there; a
 *   second, lighter stroke beside the first on outlines, as a sketch is drawn;
 * - wash: the colour sampled a little off the line, darker where it meets another colour
 *   (pigment pooled at the edge), granulated by the paper's tooth;
 * - hatching where the scene said shade, along the direction it gave, crossed where deep;
 * - paper over everything.
 */
export const STYLE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uAlbedo;
uniform sampler2D uAux;
uniform sampler2D uInkTex;
uniform sampler2D uPaper;
uniform vec2 uSceneRes;   // px of the scene targets
uniform vec2 uOutRes;     // px of the canvas
uniform float uDpr;       // canvas px per CSS px
uniform float uSeed;      // the boil: a new tracing a few times a second
uniform vec3 uInk;
uniform vec4 uStyle;      // ink strength, wobble (CSS px), wash pooling, hatching
in vec2 vUv;
out vec4 oColor;

float idOf(vec4 a) { return floor(a.r * 255.0 + 0.5) + 256.0 * floor(a.g * 255.0 + 0.5); }
float invZ(vec4 a) { return a.b + a.a / 255.0; }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

/** Outline at uv: object breaks (x) and depth folds (y), r scene px around. */
vec2 outline(vec2 uv, vec2 dx, vec2 dy, out float id0, out float z0, out float nb, out float nearest) {
  vec4 a0 = texture(uAux, uv);
  vec4 aL = texture(uAux, uv - dx);
  vec4 aR = texture(uAux, uv + dx);
  vec4 aD = texture(uAux, uv - dy);
  vec4 aU = texture(uAux, uv + dy);
  id0 = idOf(a0);
  float iL = idOf(aL), iR = idOf(aR), iD = idOf(aD), iU = idOf(aU);
  float idEdge = step(0.5, max(max(abs(iL - id0), abs(iR - id0)), max(abs(iD - id0), abs(iU - id0))));
  nb = max(max(iL, iR), max(iD, iU));
  z0 = invZ(a0);
  float zl = invZ(aL), zr = invZ(aR), zd = invZ(aD), zu = invZ(aU);
  nearest = max(max(z0, zl), max(max(zr, zd), zu));
  float lap = abs(zl + zr + zd + zu - 4.0 * z0) / max(max(z0, 0.002), 1e-4);
  float zEdge = smoothstep(0.2, 0.6, lap) * step(0.0005, nearest);
  return vec2(idEdge, zEdge);
}

void main() {
  vec2 css = gl_FragCoord.xy / uDpr;
  vec4 paper = texture(uPaper, css / 512.0);
  vec4 wander = texture(uPaper, css / 2400.0 + uSeed * vec2(0.371, 0.613));
  vec2 wob = (wander.ba - 0.5) * 2.0 * uStyle.y;           // CSS px
  vec2 toUv = uDpr / uOutRes;
  vec2 uvL = vUv + wob * toUv;
  // The wash, shifted a little off the line, read at the centre of a scene pixel: between two
  // pixels the colour target would be blended, and the whole picture softened.
  vec2 pxC = (vUv + wob * 0.45 * toUv) * uSceneRes;
  vec2 uvC = (floor(pxC) + 0.5) / uSceneRes;
  vec2 tx = 1.0 / uSceneRes;
  float k = uSceneRes.x / uOutRes.x;

  // Line weight: heavier on what is near (decided by the depth under the pen).
  float zHere = invZ(texture(uAux, uvL));
  float weight = mix(0.7, 1.4, smoothstep(0.001, 0.03, zHere));
  float r = max(0.8, weight * uDpr * k);
  vec2 dx = vec2(r, 0.0) * tx;
  vec2 dy = vec2(0.0, r) * tx;
  float id0, z0, nb, nearest;
  vec2 o = outline(uvL, dx, dy, id0, z0, nb, nearest);

  // Colour edges (Sobel on the wash's lightness).
  float tl = lum(texture(uAlbedo, uvL - dx + dy).rgb), tc = lum(texture(uAlbedo, uvL + dy).rgb);
  float tr = lum(texture(uAlbedo, uvL + dx + dy).rgb), ml = lum(texture(uAlbedo, uvL - dx).rgb);
  float mr = lum(texture(uAlbedo, uvL + dx).rgb), bl = lum(texture(uAlbedo, uvL - dx - dy).rgb);
  float bc = lum(texture(uAlbedo, uvL - dy).rgb), br = lum(texture(uAlbedo, uvL + dx - dy).rgb);
  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
  float cEdge = smoothstep(0.14, 0.32, length(vec2(gx, gy)));
  // The riders are still drawn by paintRider, ink and hatching included: only outlined here.
  if (id0 == 7.0 || id0 == 8.0) cEdge = 0.0;
  // The ground draws its own lines (road edges, shores, fields): its colour edges stay faint.
  if (id0 == 6.0) cEdge *= 0.3;
  // Inside a drawing (a crown's leaf and light) the colour lines are a lighter touch.
  else if (id0 >= 10.0 && id0 < 9000.0) cEdge *= 0.6;

  // Near lines are full ink, far ones fade into the air; the ranges keep a light line and
  // the clouds a lighter one.
  float strength = mix(0.4, 1.0, smoothstep(0.0006, 0.012, nearest));
  if ((id0 >= 1.0 && id0 <= 3.0) || id0 == 9.0) strength = 0.55;
  else if (id0 == 4.0 || (id0 == 0.0 && nb == 4.0)) strength = 0.22;
  else if (id0 == 0.0 && o.x > 0.0) strength = max(strength, 0.55);

  // Lost and found: a long line lightens here and there, as a pencil does.
  float found = mix(0.5, 1.0, smoothstep(0.25, 0.55, texture(uPaper, css / 700.0 + vec2(0.13, uSeed * 0.29)).b));
  float line = max(max(o.x, o.y) * found, cEdge * 0.75) * strength;

  // A second, lighter stroke beside the outline, as the hand goes over it again.
  vec2 wob2 = (wander.ab - 0.5) * 2.6 * uStyle.y + vec2(0.7, -0.5);
  float i2, z2, n2, near2;
  vec2 o2 = outline(vUv + wob2 * toUv, dx * 0.8, dy * 0.8, i2, z2, n2, near2);
  line = max(line, max(o2.x, o2.y) * 0.6 * strength * step(4.5, max(id0, i2)));

  // The scene's own pencil marks (tufts, furrows, ripples, birds…), in the same hand.
  vec4 drawn = texture(uInkTex, uvL);
  line = max(line, drawn.r);
  // Graphite on grain: the tooth of the paper breaks the line, finer than the wash's.
  float tooth = texture(uPaper, css / 150.0 + vec2(0.41, 0.17)).g;
  line = clamp(line * 1.2, 0.0, 1.0) * (0.6 + 0.4 * smoothstep(0.25, 0.7, tooth)) * (0.8 + 0.2 * paper.g) * uStyle.x;

  // The wash, a little off the line, pooled darker where it meets another colour.
  vec4 base = texture(uAlbedo, uvC);
  vec3 col = base.rgb;
  vec2 w = 3.0 * toUv;
  vec3 avg = (texture(uAlbedo, uvC + vec2(w.x, 0.0)).rgb + texture(uAlbedo, uvC - vec2(w.x, 0.0)).rgb
            + texture(uAlbedo, uvC + vec2(0.0, w.y)).rgb + texture(uAlbedo, uvC - vec2(0.0, w.y)).rgb) * 0.25;
  col *= 1.0 - clamp(length(avg - col) * 1.6, 0.0, 0.22) * uStyle.z;
  // The wash laid by hand: a little more pigment here, a little less there.
  float blot = texture(uPaper, css / 330.0 + vec2(0.7, 0.2)).r;
  if (id0 >= 6.0) col *= 0.93 + 0.12 * blot;
  // Granulation: pigment settles in the paper's hollows, more in dark washes.
  col *= 1.0 - 0.09 * (1.0 - lum(col)) * (paper.g - 0.5) * 2.0;

  // Hatching where the scene said shade, along the slope; crossed where the shade is deep.
  float tone = base.a;
  // Cast shadows: a cool wash, the shade's hatching over it.
  float shadow = texture(uInkTex, uvC).b;
  col *= mix(vec3(1.0), vec3(0.72, 0.74, 0.86), shadow);
  tone = min(tone, 1.0 - 0.5 * shadow);
  // Dark washes are shaded with the pencil too: a dark crown, a roof, deep water.
  if (id0 >= 6.0 && id0 != 7.0 && id0 != 8.0)
    tone = min(tone, 0.42 + 0.58 * smoothstep(0.14, 0.44, lum(base.rgb)));
  if (tone < 0.97 && uStyle.w > 0.0) {
    float ang = texture(uInkTex, uvC).g * 3.14159;
    vec2 hp = css + wob * 0.6;
    float q = dot(hp, vec2(cos(ang), sin(ang))) / 4.5;
    float h = 1.0 - smoothstep(0.08, 0.26, abs(fract(q) - 0.5));
    float deep = 1.0 - smoothstep(0.3, 0.5, tone);
    float q2 = dot(hp, vec2(cos(ang + 1.45), sin(ang + 1.45))) / 5.5;
    float h2 = (1.0 - smoothstep(0.08, 0.24, abs(fract(q2) - 0.5))) * deep;
    col = mix(col, col * 0.55, max(h, h2) * (1.0 - tone) * uStyle.w);
  }

  col = mix(col, uInk, clamp(line, 0.0, 1.0));
  col *= mix(1.0, paper.r, 0.38);
  oColor = vec4(col, 1.0);
}
`;

/**
 * Preview of a painted anime look, in place of STYLE_FS: flat colour in painted bands, crisp
 * cool shadows instead of hatching, a thin line of a darker shade of each thing's own colour on
 * what is near (the far land is painted without lines, as backgrounds are), richer colour, no
 * pencil, no wobble.
 */
export const ANIME_STYLE_FS =
  STYLE_FS.slice(0, STYLE_FS.indexOf('void main() {')).replace(
    'in vec2 vUv;',
    'uniform vec3 uSunAt;    // the sun on the screen (0..1 from the top left), z < 0: none\nuniform float uAirless;  // 1: no air (the moon): dark, stark, black shadows\nuniform vec3 uSunLight; // its light\nuniform float uTime;\nuniform float uMotes;   // 1: seed fluff and motes on the wind\nuniform vec4 uHour;     // the colour of the hour, laid over the land like tinted paper (multiplied), a its strength\nin vec2 vUv;',
  ) +
  /* glsl */ `
bool skyId(float id) { return id == 0.0 || id == 4.0 || id == 5.0; }
float mhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mhash(i), mhash(i + vec2(1.0, 0.0)), f.x), mix(mhash(i + vec2(0.0, 1.0)), mhash(i + 1.0), f.x), f.y);
}

/** Seed fluff and motes drifting on the wind (CSS px), lit where the sun catches them. */
vec3 motes(vec3 col, vec2 css) {
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float cell = layer == 0 ? 150.0 : 70.0;
    vec2 drift = vec2(-uTime * (layer == 0 ? 42.0 : 24.0), uTime * (layer == 0 ? 7.0 : 4.0) + sin(uTime * 0.5 + fl) * 12.0);
    vec2 c = (css + drift) / cell;
    vec2 k = floor(c);
    float h = mhash(k + fl * 17.0);
    if (h > 0.16) continue;
    vec2 at = vec2(mhash(k + 3.1), mhash(k + 7.3)) * 0.8 + 0.1
      + 0.07 * vec2(sin(uTime * 1.3 + h * 40.0), cos(uTime * 1.1 + h * 30.0));
    vec2 dv = (fract(c) - at) * cell; // px
    float r = layer == 0 ? 3.4 : 1.8;
    float dd = length(dv);
    float core = 1.0 - smoothstep(r * 0.45, r, dd);
    // The near ones are seeds of a dandelion: a few fine filaments round the core.
    float spokes = 0.0;
    if (layer == 0 && dd < r * 2.6) {
      float ang = atan(dv.y, dv.x) + h * 20.0 + uTime * 0.6;
      spokes = (1.0 - smoothstep(0.06, 0.2, abs(fract(ang / 0.785) - 0.5))) * (1.0 - smoothstep(r, r * 2.6, dd)) * 0.6;
    }
    float halo = exp(-dd / (r * 2.2)) * 0.3;
    col = mix(col, vec3(1.0, 0.99, 0.94), clamp(core * 0.85 + spokes * 0.5, 0.0, 1.0));
    col += uSunLight * halo * 0.12;
  }
  return col;
}

void main() {
  vec2 css = gl_FragCoord.xy / uDpr;
  vec4 paper = texture(uPaper, css / 512.0);
  vec2 pxC = vUv * uSceneRes;
  vec2 uv = (floor(pxC) + 0.5) / uSceneRes;
  vec2 tx = 1.0 / uSceneRes;
  float k = uSceneRes.x / uOutRes.x;
  float r = max(0.75, 0.85 * uDpr * k);
  float id0, z0, nb, nearest;
  vec2 o = outline(uv, vec2(r, 0.0) * tx, vec2(0.0, r) * tx, id0, z0, nb, nearest);
  float zM = 0.3 / max(z0, 1e-5); // metres

  vec4 base = texture(uAlbedo, uv);
  vec3 col = base.rgb;
  bool sky = skyId(id0);
  bool ground = id0 == 6.0 || id0 == 9020.0;
  bool rider = id0 == 7.0 || id0 == 8.0;
  bool range = (id0 >= 1.0 && id0 <= 3.0) || id0 == 9.0;
  vec3 coolShade = vec3(0.56, 0.7, 0.86);

  // Shade: a soft swell on the land (slopes, cloud shadows), a crisp painted band on things.
  float tone = base.a;
  if (!sky && !rider && !range) {
    float shade = ground ? 1.0 - smoothstep(0.72, 0.8, tone) : 1.0 - smoothstep(0.78, 0.84, tone);
    // (a thing in shade keeps its colour, cooled, with the warm light the ground throws back)
    vec3 objShade = vec3(0.8, 0.82, 0.94) + vec3(0.04, 0.02, 0.0);
    // (warm ground, dry grass, sand, earth, is shaded a deep sienna turning violet, not an
    // olive: a cool shade over orange would grey it)
    float warmth = clamp((col.r - col.g) * 4.0, 0.0, 1.0);
    vec3 groundShade = mix(coolShade, vec3(0.72, 0.56, 0.68), warmth);
    col = mix(col, col * (ground ? groundShade : objShade), shade * (ground ? 0.65 : 0.8));
  }
  // The painted greens: not lime but deep, a little blue (emerald in the light, teal in the
  // shade), as in the films' backgrounds; the yellow kept for the sunlit strokes.
  if (!sky && !rider) {
    float gr = clamp((col.g - max(col.r, col.b)) * 4.0, 0.0, 1.0);
    float lg = lum(col);
    vec3 deepG = vec3(col.r * 0.74, col.g * 0.9, col.b + col.g * 0.1);
    col = mix(col, deepG, gr * mix(0.9, 0.6, smoothstep(0.55, 0.8, lg)));
  }
  // Cast shadows: blue-violet, edged softly.
  vec4 inkT = texture(uInkTex, uv);
  // (the shadow's edge laid with a brush: wandering a few pixels, and soft)
  vec2 cssS = vec2(vUv.x, 1.0 - vUv.y) * uOutRes;
  vec2 jit = ((vec2(mnoise(cssS / 28.0), mnoise(cssS / 28.0 + 7.3)) - 0.5) * 5.0
    + (vec2(mnoise(cssS / 6.0 + 3.1), mnoise(cssS / 6.0 + 9.7)) - 0.5) * 1.5) / uOutRes;
  float shB = 0.5 * texture(uInkTex, uv + jit).b
    + 0.25 * texture(uInkTex, uv + jit + vec2(2.5, 0.0) / uOutRes).b
    + 0.25 * texture(uInkTex, uv + jit - vec2(0.0, 2.5) / uOutRes).b;
  float shK = smoothstep(0.16, 0.36, shB) * mix(0.72, 0.9, uAirless);
  // (nothing casts a shadow on the sky or the far ranges)
  if (sky || range) shK = 0.0;
  // On the land a deep cool green-blue that keeps the grass's colour; elsewhere blue-violet.
  // (on the moon, nothing lights the shade but the Earth: near black, a little blue)
  vec3 shTint = mix(ground ? vec3(0.56, 0.7, 0.86) : vec3(0.6, 0.67, 0.88), vec3(0.2, 0.22, 0.34), uAirless);
  vec3 shCol = col * shTint;
  shCol = mix(vec3(lum(shCol)), shCol, 1.18);
  col = mix(col, shCol, shK);
  // The scene's own marks (tufts, furrows, ripples, birds): deeper strokes of the colour.
  col = mix(col, col * vec3(0.62, 0.68, 0.72), inkT.r * 0.6);

  // Sunlight on the edges: where something stands against what is farther (or the sky) on
  // the side of the sun, its rim takes the light.
  if (!sky && !ground && uSunAt.z >= 0.0) {
    vec2 here = vec2(vUv.x, 1.0 - vUv.y) * uOutRes;
    vec2 sun = uSunAt.xy * uOutRes;
    vec2 toward = normalize(vec2(sun.x - here.x, -(sun.y - here.y)) + vec2(0.0, 0.6));
    float rim = 0.0;
    for (int i = 1; i <= 3; i++) {
      vec4 a = texture(uAux, uv + toward * tx * r * 1.6 * float(i));
      float idA = idOf(a);
      bool behind = skyId(idA) || (idA != id0 && invZ(a) < z0 * 0.85);
      rim = max(rim, behind ? 1.0 - float(i - 1) / 3.0 : 0.0);
    }
    col = mix(col, col * 1.28 + uSunLight * 0.14, rim * 0.55);
  }

  // The painter's foreground: the land right at the lens a little deeper and cooler, so
  // the eye goes past it to the sunlit middle distance.
  if (ground) col = mix(col, col * vec3(0.8, 0.87, 0.93), (1.0 - smoothstep(4.0, 16.0, zM)) * 0.55);

  // Air: what is far is bluer and paler; the land breathes it out toward the horizon.
  if (!sky && uAirless < 1.0) {
    float air = smoothstep(60.0, 1400.0, zM) * (1.0 - uAirless);
    // Not a fog thickening smoothly, but the distance laid in a few planes of paler wash, as
    // a background is painted from the back: each step's edge wanders a little.
    float wander = (texture(uPaper, css / 700.0 + 0.3).b - 0.5) * 0.5;
    float st = air * 4.0 + wander;
    air = clamp((floor(st) + smoothstep(0.75, 0.95, fract(st))) / 4.0, 0.0, 1.0);
    // (a blue air, as distant woods and hills are painted: not a white fog)
    // (a landmark half as much: the sky pass has veiled it already, and a full second veil
    // left a castle or a ruin a flat blue shape without its stone)
    col = mix(col, vec3(0.5, 0.68, 0.84), air * (id0 == 9.0 ? 0.16 : 0.36));
  }
  // The ranges deeper and bluer, a painted backdrop rather than a pale haze.
  if (range) {
    float lr = lum(col);
    col = mix(vec3(lr), col, 1.3) * vec3(0.9, 0.95, 1.02);
  }

  // The moon at night: the land under a black sky, lit by a hard sun but never bright; a
  // cool grey, the riders a little dimmer too (the eye is used to the dark).
  if (uAirless > 0.0 && !sky) {
    vec3 dim = rider ? vec3(0.8, 0.82, 0.92) : vec3(0.5, 0.53, 0.66);
    vec3 night = col * dim;
    night = mix(vec3(lum(night)), night, rider ? 1.0 : 0.6);
    col = mix(col, night, uAirless);
  }

  // Gouache: the board's grain, a faint unevenness of the paint.
  col *= 0.975 + 0.05 * paper.g;
  // Richer colour, warm in the light, cool in the dark.
  float l = lum(col);
  col = mix(vec3(l), col, 1.06);
  col *= mix(vec3(0.95, 0.98, 1.05), vec3(1.02, 1.0, 0.96), smoothstep(0.25, 0.85, l));
  // The sun's warmth spilling over the picture.
  if (uSunAt.z >= 0.0 && uAirless < 1.0) {
    vec2 d = (vec2(vUv.x, 1.0 - vUv.y) - uSunAt.xy) * vec2(uOutRes.x / uOutRes.y, 1.0);
    col += uSunLight * 0.1 * exp(-length(d) * 2.2) * (1.0 - uAirless);
  }

  // Sunbeams: soft shafts fanning from the sun, slowly turning.
  if (uSunAt.z >= 0.0 && uAirless < 1.0) {
    vec2 d = (vec2(vUv.x, 1.0 - vUv.y) - uSunAt.xy) * vec2(uOutRes.x / uOutRes.y, 1.0);
    float ang = atan(d.y, d.x);
    float shafts = texture(uPaper, vec2(ang * 0.45 + uTime * 0.004, 0.37)).r;
    float beam = smoothstep(0.5, 0.75, shafts) * exp(-length(d) * 1.6) * smoothstep(-0.05, 0.25, d.y);
    col += uSunLight * beam * 0.14 * (1.0 - uAirless);
  }

  // The hour over everything but the open sky (which is the hour's already): a warm golden
  // evening, a violet dusk, a grey day's cool, as if painted on tinted paper.
  if (id0 != 0.0) col = mix(col, col * uHour.rgb, uHour.a);

  // Lines: none on the land or the sky; only round what stands near, thin, in a deep shade
  // of its own colour; the riders drawn in full.
  float strength = 0.55 * smoothstep(0.004, 0.03, nearest);
  if (rider || nb == 7.0 || nb == 8.0) strength = 1.0;
  if (sky || (ground && (nb == 6.0 || nb == 9020.0))) strength = 0.0;
  float line = o.x * strength;
  vec3 ink = col * vec3(0.34, 0.36, 0.42);
  // The riders outlined like characters: a warm deep brown.
  if (rider || nb == 7.0 || nb == 8.0) ink = mix(ink, vec3(0.27, 0.17, 0.14), 0.65);
  col = mix(col, ink, clamp(line, 0.0, 1.0) * 0.85);
  // What the paint pass must leave as drawn: the riders and their outline (cels over the
  // painted background), the seeds on the wind.
  // (alpha 1: keep as drawn; 0.5: the open sky, an even airbrushed wash, not stroked)
  // (0.05..0.3: the land, by how near: the paint pass lays it in horizontal strokes, broad
  // near the lens, fine far off)
  float keep = rider || ((nb == 7.0 || nb == 8.0) && line > 0.08) ? 1.0 : id0 == 0.0 ? 0.5
    : ground ? 0.05 + 0.25 * (1.0 - smoothstep(4.0, 400.0, zM)) : 0.0;
  if (uMotes > 0.5) {
    vec3 before = col;
    col = motes(col, css);
    keep = max(keep, step(0.04, length(col - before)));
  }
  oColor = vec4(clamp(col, 0.0, 1.0), keep);
}
`;

/**
 * Anime look: where the picture's edges run, for the paint pass's brush (half resolution).
 * The structure tensor of the colour from a Sobel stencil, kept as its doubled angle (which
 * averages well) scaled by how strong the edge is: rg the vector, b the strength.
 */
export const TENSOR_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uColor;
uniform vec2 uSrc; // px of uColor
in vec2 vUv;
out vec4 oTensor;
vec3 at(float x, float y) { return texture(uColor, vUv + vec2(x, y) / uSrc * 1.5).rgb; }
void main() {
  vec3 a = at(-1.0, -1.0), b = at(0.0, -1.0), c = at(1.0, -1.0);
  vec3 d = at(-1.0, 0.0), f = at(1.0, 0.0);
  vec3 g = at(-1.0, 1.0), h = at(0.0, 1.0), i = at(1.0, 1.0);
  vec3 gx = (c + 2.0 * f + i - a - 2.0 * d - g) * 0.25;
  vec3 gy = (g + 2.0 * h + i - a - 2.0 * b - c) * 0.25;
  float E = dot(gx, gx), F = dot(gx, gy), G = dot(gy, gy);
  float m = E + G;
  vec2 v = m > 1e-6 ? vec2(E - G, 2.0 * F) / m : vec2(0.0);
  float w = clamp(sqrt(m) * 4.0, 0.0, 1.0);
  oTensor = vec4(v * w * 0.5 + 0.5, w, 1.0);
}
`;

/**
 * Anime look, last pass: the frame repainted in gouache. A generalized Kuwahara filter
 * (eight overlapping sectors, polynomial weights, after Kyprianidis et al.) keeps, at each
 * pixel, the mean of the calmest sector round it: smooth shading falls into flat patches of
 * paint whose edges stay crisp, thin detail goes, as a background painter simplifies. Its
 * footprint is an ellipse turned by a slow noise field, so the patches read as strokes of
 * a brush laid in varied directions, and the field also wobbles the sampling so no edge is
 * ruler-straight. What the style pass marked to keep (alpha: the riders, their outline, the
 * drifting seeds) stays as drawn: characters are cels laid over a painted background. Then
 * the board's grain, which the filter would have smoothed away.
 */
export const PAINT_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uColor;  // the style pass; alpha 1: keep as drawn
uniform sampler2D uPaper;
uniform vec2 uRes;         // px of uColor (= the canvas)
uniform float uDpr;
uniform float uRadius;     // px: half the brush
uniform sampler2D uTensor; // where the edges run (TENSOR_FS), half resolution
uniform vec2 uTensorRes;
in vec2 vUv;
out vec4 oColor;

void main() {
  vec2 tx = 1.0 / uRes;
  vec2 css = gl_FragCoord.xy / uDpr;
  vec4 c0 = texture(uColor, vUv);
  vec4 paper = texture(uPaper, css / 512.0);
  // (riders, and the land: its grass and flowers are painted already, sharp)
  if (c0.a > 0.4 || (c0.a > 0.03 && c0.a < 0.31)) {
    oColor = vec4(c0.rgb * (0.985 + 0.03 * paper.g), 1.0);
    return;
  }
  // The land: how near (0 far .. 1 at the lens), -1 for anything else.
  float land = c0.a > 0.03 ? clamp((c0.a - 0.05) / 0.25, 0.0, 1.0) : -1.0;
  // The brush follows the forms: along the edges of the picture where there are edges (the
  // tensor's doubled angle, averaged over a few texels), in the board's slow wandering
  // directions where the paint is flat; the stronger the edge, the longer the stroke.
  vec4 slow = texture(uPaper, css / 900.0 + 0.37);
  // (on the land the brush lies flat far off, as fields are laid in, and stands up near the
  // lens with the blades of grass)
  float angN = land >= 0.0 ? (slow.b - 0.5) * 0.5 + 1.5708 * smoothstep(0.35, 0.85, land)
    : (slow.b - 0.5) * 2.6;
  vec2 tt = 1.6 / uTensorRes;
  vec2 V = vec2(0.0);
  V += texture(uTensor, vUv).rg * 2.0 - 1.0;
  V += texture(uTensor, vUv + vec2(tt.x, tt.y)).rg * 2.0 - 1.0;
  V += texture(uTensor, vUv + vec2(-tt.x, tt.y)).rg * 2.0 - 1.0;
  V += texture(uTensor, vUv + vec2(tt.x, -tt.y)).rg * 2.0 - 1.0;
  V += texture(uTensor, vUv + vec2(-tt.x, -tt.y)).rg * 2.0 - 1.0;
  V /= 5.0;
  float A = clamp(length(V) * 1.4, 0.0, 1.0);
  vec2 D = -V + (land >= 0.0 ? 0.7 : 0.22) * vec2(cos(2.0 * angN), sin(2.0 * angN));
  float ang = 0.5 * atan(D.y, D.x);
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 nrm = vec2(-dir.y, dir.x);
  vec2 wob = (vec2(slow.a, texture(uPaper, css / 420.0 + 0.19).a) - 0.5) * uRadius * 0.45;
  vec2 centre = vUv + wob * tx;
  // On the land: across, broad near the lens and fine toward the horizon.
  // (a light touch: the meadow's blades and flowers are painted in already, sharp)
  float brushR = land >= 0.0 ? uRadius * (0.3 + 0.25 * land) : uRadius;
  float along = land >= 0.0 ? 1.4 : 1.25 + 0.7 * A;
  float across = land >= 0.0 ? 0.6 : 0.8 / (1.0 + 0.7 * A);
  vec2 axisA = dir * brushR * along * tx;
  vec2 axisB = nrm * brushR * across * tx;

  vec4 m[8];
  vec3 s[8];
  for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
  const float zeta = 0.5;   // 2 / the grid's half width
  const float eta = 0.84;
  const int N = 4;
  for (int y = -N; y <= N; y++)
    for (int x = -N; x <= N; x++) {
      vec2 v = vec2(float(x), float(y)) / float(N);
      if (dot(v, v) > 1.0) continue;
      vec4 c = texture(uColor, centre + axisA * v.x + axisB * v.y);
      if (c.a > 0.75) continue; // a rider is not part of the landscape's paint
      float w[8];
      float sum = 0.0;
      float vxx = zeta - eta * v.x * v.x;
      float vyy = zeta - eta * v.y * v.y;
      float z;
      z = max(0.0, v.y + vxx);  w[0] = z * z; sum += w[0];
      z = max(0.0, -v.x + vyy); w[2] = z * z; sum += w[2];
      z = max(0.0, -v.y + vxx); w[4] = z * z; sum += w[4];
      z = max(0.0, v.x + vyy);  w[6] = z * z; sum += w[6];
      vec2 r = 0.70710678 * vec2(v.x - v.y, v.x + v.y);
      vxx = zeta - eta * r.x * r.x;
      vyy = zeta - eta * r.y * r.y;
      z = max(0.0, r.y + vxx);  w[1] = z * z; sum += w[1];
      z = max(0.0, -r.x + vyy); w[3] = z * z; sum += w[3];
      z = max(0.0, -r.y + vxx); w[5] = z * z; sum += w[5];
      z = max(0.0, r.x + vyy);  w[7] = z * z; sum += w[7];
      float g = exp(-3.125 * dot(v, v)) / max(sum, 1e-5);
      for (int k = 0; k < 8; k++) {
        float wk = w[k] * g;
        m[k] += vec4(c.rgb * wk, wk);
        s[k] += c.rgb * c.rgb * wk;
      }
    }
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int k = 0; k < 8; k++) {
    if (m[k].w <= 1e-5) continue;
    vec3 mu = m[k].rgb / m[k].w;
    vec3 sig = abs(s[k] / m[k].w - mu * mu);
    float sigma = sig.r + sig.g + sig.b;
    float a = 1.0 / (1.0 + pow(1000.0 * sigma, 4.0));
    acc += mu * a;
    wsum += a;
  }
  vec3 col = wsum > 0.0 ? acc / wsum : c0.rgb;
  // Gouache dries a little darker where one wash meets another: a faint rim along the edges.
  float edgeK = texture(uTensor, vUv).b;
  col *= 1.0 - 0.07 * smoothstep(0.25, 0.8, edgeK);
  // Gouache: the board's tooth and grain, the paint a little thicker in places.
  col *= 0.965 + 0.05 * paper.r + 0.03 * (paper.g - 0.5);
  col *= 1.0 + 0.025 * (texture(uPaper, css / 60.0 + 0.71).b - 0.5);
  oColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/**
 * Edge smoothing (FXAA, after Timothy Lottes' "console" variant): the scene is drawn without
 * multisampling, so every slanted edge (a roof, a post, a rider) would be a staircase of
 * pixels. Where the light changes sharply across a pixel, it is blended along the edge's
 * direction; flat paint and soft gradients are left as they are.
 */
export const FXAA_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uColor;
uniform vec2 uRes;
out vec4 oColor;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec2 inv = 1.0 / uRes;
  vec2 uv = gl_FragCoord.xy * inv;
  vec3 rgbM = texture(uColor, uv).rgb;
  vec3 rgbNW = texture(uColor, uv + vec2(-1.0, -1.0) * inv).rgb;
  vec3 rgbNE = texture(uColor, uv + vec2(1.0, -1.0) * inv).rgb;
  vec3 rgbSW = texture(uColor, uv + vec2(-1.0, 1.0) * inv).rgb;
  vec3 rgbSE = texture(uColor, uv + vec2(1.0, 1.0) * inv).rgb;
  float lM = luma(rgbM);
  float lNW = luma(rgbNW);
  float lNE = luma(rgbNE);
  float lSW = luma(rgbSW);
  float lSE = luma(rgbSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  // (no edge here: leave the paint untouched)
  if (lMax - lMin < max(0.04, lMax * 0.12)) {
    oColor = vec4(rgbM, 1.0);
    return;
  }
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * inv;
  vec3 rgbA = 0.5 * (texture(uColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture(uColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uColor, uv - dir * 0.5).rgb + texture(uColor, uv + dir * 0.5).rgb);
  float lB = luma(rgbB);
  oColor = vec4(lB < lMin || lB > lMax ? rgbA : rgbB, 1.0);
}
`;
