/**
 * GLSL of the WebGL2 prototype (see gl-renderer.ts). Two stages:
 *
 * 1. The scene, drawn flat into two targets at once: the colour of everything (rgb) and how
 *    much it is in shade (a), and an "aux" target holding which object each pixel belongs to
 *    (two bytes) and its inverse depth (two bytes). No ink, no paper: plain washes of colour.
 * 2. One style pass over the whole picture: ink where objects, depth or colour break; the wash
 *    pooled at the edges of each colour, granulated by the paper; hatching in shade; paper.
 *
 * Every pixel of every drawing goes through the same pass, so the line weight, the wobble and
 * the paper are the same on the road, the trees, the hills and the riders.
 */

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
const float RELIEF = 1.5;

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

export const GROUND_VS = /* glsl */ `#version 300 es
precision highp float;
${PROJECT}
layout(location = 0) in vec4 aA; // d, road drift, road elevation, lateral
layout(location = 1) in vec4 aB; // land height, look, terrain, -
out vec3 vView;
out float vD;
out float vLat;
out float vH;
flat out int vLook;
flat out int vTerrain;
void main() {
  gl_Position = project(aA.x, aA.y, aA.z, aA.w, aB.x, vView);
  vD = aA.x;
  vLat = aA.w;
  vH = aB.x;
  vLook = int(aB.y + 0.5);
  vTerrain = int(aB.z + 0.5);
}
`;

/**
 * The ground: road, markings, verges, fields, rows, hedges, water, slopes and rock, all from
 * the place (ride distance, lateral) and the look's palette. Anti-aliased with fwidth: a
 * pattern finer than a pixel fades to its mean colour instead of shimmering.
 */
export const GROUND_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${AUX}
uniform sampler2D uPalette;      // RGBA8, one row per look (see PALETTE in gl-renderer)
uniform highp sampler2D uParams; // RGBA32F, one row per look
uniform float uOrigin;
uniform float uDrawM;
uniform vec3 uLight;
in vec3 vView;
in float vD;
in float vLat;
in float vH;
flat in int vLook;
flat in int vTerrain;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;

const float ROAD_HALF = 2.6;
const float VERGE_END = 5.0;
const float BAND_M = 38.0;

vec3 pal(int i) { return texelFetch(uPalette, ivec2(i, vLook), 0).rgb; }
vec4 par(int i) { return texelFetch(uParams, ivec2(i, vLook), 0); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

/** 1 on a line of half-width w around 0, anti-aliased, faded once it is thinner than a pixel. */
float lineAt(float x, float w) {
  float aa = fwidth(x);
  return (1.0 - smoothstep(w - aa, w + aa, abs(x))) * clamp(w / max(aa, 1e-4), 0.0, 1.0);
}

/** Alternating stripes of period p along x (0 or 1), fading to 0.5 when finer than a pixel. */
float stripes(float x, float p) {
  float t = x / p;
  float aa = fwidth(t);
  float s = smoothstep(0.5 - aa, 0.5 + aa, fract(t)) - smoothstep(1.0 - aa, 1.0, fract(t));
  return mix(s, 0.5, clamp(aa * 2.0, 0.0, 1.0));
}

void main() {
  float dAbs = vD + uOrigin;
  float al = abs(vLat);
  float side = vLat < 0.0 ? -1.0 : 1.0;
  vec4 p0 = par(0); // water side, from, to (-1: to the horizon), rows share
  vec4 p1 = par(1); // centre line (0 none, 1 dashes, 2 double), edge lines, open count, slope count
  vec4 p2 = par(2); // rock count, row colour count, hedge (0/1), -
  vec3 col;
  float detail = 1.0; // the shading below only applies away from paint and water

  bool water = p0.x != 0.0 && side == p0.x && al >= p0.y && (p0.z < 0.0 || al <= p0.z);
  if (al < ROAD_HALF) {
    col = pal(16);
    // Worn lanes: the tarmac a little darker where the wheels go.
    col *= 1.0 - 0.04 * lineAt(al - 1.3, 0.45);
    vec3 paint = pal(22);
    float m = 0.0;
    if (p1.x > 0.5 && p1.x < 1.5) m = lineAt(vLat, 0.07) * step(fract(dAbs / 12.0), 0.42);
    if (p1.x > 1.5) m = max(lineAt(vLat - 0.13, 0.05), lineAt(vLat + 0.13, 0.05));
    if (p1.y > 0.5) m = max(m, lineAt(al - 2.35, 0.06));
    col = mix(col, paint, m);
  } else if (water) {
    col = pal(18);
    float shore = 1.0 - smoothstep(0.0, 1.4, al - p0.y);
    // A few light streaks on the water, along the road.
    float streak = lineAt(fract(al / 6.0 + hash(vec2(floor(dAbs / 40.0), floor(al / 6.0)))) - 0.5, 0.03)
      * step(0.6, hash(vec2(floor(dAbs / 9.0), floor(al / 6.0))));
    col = mix(col, vec3(1.0), 0.35 * streak);
    col = mix(col, pal(19), shore);
    detail = 0.0;
  } else if (al < VERGE_END) {
    col = pal(15);
  } else {
    float u = al - VERGE_END;
    float band = floor(u / BAND_M);
    float bandSeed = hash(vec2(band, side * 7.0));
    float cellLen = 45.0 + 60.0 * bandSeed;
    float cell = floor((dAbs + bandSeed * 97.0) / cellLen);
    float h = hash(vec2(cell, band * 3.1 + side));
    int terr = vTerrain;
    if (terr == 0 && vH > 9.0) terr = 1;
    if (terr == 0) {
      col = pal(int(h * p1.z));
      // Rows planted away from the road (tulips, vines, lavender) in some fields.
      if (hash(vec2(cell + 0.5, band - side)) < p0.w) {
        vec3 row = pal(24 + int(hash(vec2(cell, band + 9.0)) * p2.y));
        col = mix(col, row, stripes(dAbs, 2.6) * 0.85);
      }
    } else if (terr == 1) {
      col = pal(6 + int(h * p1.w));
    } else if (terr == 2) {
      col = pal(10 + int(h * p2.x));
    } else {
      col = pal(13 + int(h * 2.0));
    }
    // Hedges along the field boundaries.
    if (p2.z > 0.5) {
      float edgeAcross = lineAt(fract(u / BAND_M) * BAND_M - 0.5, 0.7);
      float edgeAlong = lineAt(fract((dAbs + bandSeed * 97.0) / cellLen) * cellLen - 0.5, 0.9)
        * step(0.45, hash(vec2(cell, band + 3.0)));
      col = mix(col, pal(23), max(edgeAcross, edgeAlong) * 0.9);
    }
  }

  // Light from the upper left, as in the drawings: slopes turned away go into shade.
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  if (n.y < 0.0) n = -n;
  float shade = dot(n, uLight) / uLight.y;
  float lit = mix(1.0, mix(0.8, 1.04, smoothstep(0.55, 1.0, shade)), detail);
  col *= lit;
  float tone = mix(1.0, smoothstep(0.35, 0.85, shade), detail);

  // Distance fades every colour into the look's haze.
  float z = vView.z;
  float haze = smoothstep(uDrawM * 0.06, uDrawM * 0.95, z);
  col = mix(col, pal(17), haze * 0.88);
  tone = mix(tone, 1.0, haze);

  oAlbedo = vec4(col, tone);
  oAux = aux(6.0, z);
}
`;

export const CARD_VS = /* glsl */ `#version 300 es
precision highp float;
${PROJECT}
layout(location = 0) in vec2 aCorner; // 0..1, the card's corner
layout(location = 1) in vec4 aPlace;  // d, road drift, road elevation, lateral
layout(location = 2) in vec4 aRect;   // x0, y0, x1, y1 around the foot, metres (y up)
layout(location = 3) in vec4 aUV;     // u0, v0 (top), u1, v1 (bottom)
layout(location = 4) in vec4 aMisc;   // height over the road, id, lean, never fades (1)
uniform float uScreenH; // px
out vec2 vUV;
out float vZ;
out float vFade;
flat out float vId;
void main() {
  float ox = mix(aRect.x, aRect.z, aCorner.x);
  float oy = mix(aRect.y, aRect.w, aCorner.y);
  float c = cos(aMisc.z);
  float s = sin(aMisc.z);
  vec2 o = vec2(c * ox + s * oy, -s * ox + c * oy);
  vec3 view;
  gl_Position = project(aPlace.x, aPlace.y, aPlace.z, aPlace.w + o.x, aMisc.x + o.y, view);
  vUV = vec2(mix(aUV.x, aUV.z, aCorner.x), mix(aUV.w, aUV.y, aCorner.y));
  vZ = view.z;
  vId = aMisc.y;
  // As it comes up to the lens, and as it grows past the screen's height, it dissolves.
  float tall = (aRect.w - aRect.y) * uFocal.y * 0.5 * uScreenH / max(view.z, 0.3) / uScreenH;
  vFade = aMisc.w > 0.5 ? 1.0 : smoothstep(2.5, 9.0, view.z) * (1.0 - smoothstep(0.6, 0.95, tall));
}
`;

const CARD_COMMON = /* glsl */ `
uniform sampler2D uTex;
uniform vec3 uHaze;
uniform float uDrawM;
uniform vec3 uTint;
uniform float uTintAmount;
in vec2 vUV;
in float vZ;
in float vFade;
flat in float vId;
vec3 lit(vec3 c) {
  // As sketch-looks lit(): half a multiply by the light, half a mix toward it.
  return clamp(c + (c * uTint - c) * uTintAmount + (uTint - c) * uTintAmount * 0.5, 0.0, 1.0);
}
float hazeAt(float z) { return smoothstep(uDrawM * 0.06, uDrawM * 0.95, z) * 0.88; }
`;

/**
 * Opaque pass: the solid part of each drawing, depth-tested, no sorting. A drawing that is
 * dissolving (at the lens, or taller than the screen) is left to the soft pass.
 */
export const CARD_FS = /* glsl */ `#version 300 es
precision highp float;
${AUX}
${CARD_COMMON}
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;
void main() {
  vec4 t = texture(uTex, vUV);
  if (t.a < 0.5 || vFade < 0.999 || vZ > uDrawM) discard;
  vec3 col = mix(lit(t.rgb), uHaze, hazeAt(vZ));
  oAlbedo = vec4(col, 1.0);
  oAux = aux(vId, vZ);
}
`;

/**
 * Soft pass: the see-through parts (cast shadows, anti-aliased rims) blended over what is
 * already there, colour only: they add no ink of their own. A dissolving drawing is all
 * drawn here, as a wash fading away without its outline.
 */
export const CARD_SOFT_FS = /* glsl */ `#version 300 es
precision highp float;
${CARD_COMMON}
layout(location = 0) out vec4 oAlbedo;
void main() {
  vec4 t = texture(uTex, vUV);
  bool fading = vFade < 0.999;
  if ((!fading && t.a >= 0.5) || t.a < 0.03 || vFade <= 0.01 || vZ > uDrawM) discard;
  vec3 col = mix(lit(t.rgb), uHaze, hazeAt(vZ));
  oAlbedo = vec4(col, t.a * vFade);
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
 * Sky, sun, clouds and the panorama of three ranges on the horizon, painted per pixel: no
 * bake, so a change of light or country is a change of a few uniforms.
 */
export const SKY_FS = /* glsl */ `#version 300 es
precision highp float;
${AUX}
uniform vec2 uRes;          // CSS px of the picture
uniform float uHorizon;     // share of the height above the horizon
uniform float uFocalPx;
uniform float uHeading;
uniform float uTime;
uniform vec3 uSky0, uSky1, uSky2;
uniform vec3 uSun;          // x, y shares (z < 0: no sun)
uniform vec3 uSunColor;
uniform vec4 uGlow;
uniform vec3 uCloud;
uniform float uClouds;
uniform vec3 uHillFar, uHillMid, uHillNear;
uniform float uHillHeight;
uniform float uSnow;
uniform vec3 uFarGround;
uniform vec3 uHaze;
in vec2 vUv;
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec4 oAux;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
/** A range's skyline at angle a: sines of whole periods, so it closes around the circle. */
float ridge(float a, float seed, float sharp) {
  float r = 0.5 + 0.22 * sin(a * 3.0 + seed) + 0.16 * sin(a * 7.0 + seed * 2.1)
    + 0.08 * sin(a * 17.0 + seed * 3.7) + 0.04 * sin(a * 41.0 + seed * 1.3);
  return pow(clamp(r, 0.0, 1.0), sharp);
}
float slope(float a, float seed, float sharp) {
  return (ridge(a + 0.004, seed, sharp) - ridge(a - 0.004, seed, sharp)) / 0.008;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes; // CSS px from the top left
  float hy = uHorizon * uRes.y;
  if (px.y > hy) {
    oAlbedo = vec4(uFarGround, 1.0);
    oAux = aux(6.0, 1e5);
    return;
  }
  float t = px.y / max(hy, 1.0);
  vec3 col = mix(uSky0, uSky1, smoothstep(0.0, 0.55, t));
  col = mix(col, uSky2, smoothstep(0.55, 1.0, t));
  float id = 0.0;
  float tone = 1.0;

  if (uSun.z >= 0.0) {
    vec2 sp = uSun.xy * uRes;
    float r = length(px - sp) / uRes.y;
    col = mix(col, uGlow.rgb, uGlow.a * exp(-r * 9.0));
    if (r < 0.045) { col = uSunColor; id = 5.0; }
  }

  // Clouds: soft heaps of wash drifting along, flatter near the horizon.
  float a = atan((px.x - uRes.x * 0.5) / uFocalPx) + uHeading;
  vec2 cp = vec2(a * 2.2 + uTime * 0.004, px.y / uRes.y * 7.0);
  float c = fbm(cp + vec2(0.0, 3.0)) - (0.78 - 0.05 * uClouds) + 0.25 * (1.0 - t);
  if (t < 0.85 && c > 0.0 && id == 0.0) {
    float under = smoothstep(0.0, 0.12, c);
    col = mix(uCloud, uCloud * 0.86, smoothstep(0.4, 1.0, noise(cp * 3.0 + 7.0)) * 0.5);
    col = mix(col, uSky1, 1.0 - under);
    id = 4.0;
  }

  // Three ranges, far to near: the far one tallest and palest, snow on its tops.
  float panH = uRes.y * 0.2 * (0.35 + 0.65 * uHillHeight);
  float sharp = mix(1.0, 1.8, uHillHeight);
  float rf = ridge(a * 1.0, 1.7, sharp);
  float rm = ridge(a * 1.0, 4.2, 1.0);
  float rn = ridge(a * 1.0, 8.9, 0.9);
  float yf = hy - panH * (0.25 + 0.75 * rf);
  float ym = hy - panH * 0.6 * (0.2 + 0.8 * rm);
  float yn = hy - panH * 0.32 * (0.2 + 0.8 * rn);
  if (px.y > yf) {
    col = uHillFar; id = 1.0;
    if (uSnow > 0.5 && px.y < yf + panH * 0.18 * rf) col = mix(uHillFar, vec3(0.97), 0.75);
    if (slope(a, 1.7, sharp) > 0.0) tone = 0.55;
  }
  if (px.y > ym) {
    col = uHillMid; id = 2.0;
    tone = slope(a, 4.2, 1.0) > 0.0 ? 0.6 : 1.0;
  }
  if (px.y > yn) {
    col = uHillNear; id = 3.0;
    tone = slope(a, 8.9, 0.9) > 0.0 ? 0.7 : 1.0;
  }
  // The air: the ranges sink into the haze toward their feet.
  if (id >= 1.0 && id <= 3.0) col = mix(col, uHaze, 0.25 + 0.45 * smoothstep(hy - panH, hy, px.y));
  oAlbedo = vec4(col, tone);
  oAux = aux(id, 1e5);
}
`;

/**
 * The style pass: the whole picture in pen, wash and paper.
 * - ink: where the object changes (id), where depth folds (a crest, a silhouette: the
 *   Laplacian of inverse depth, zero on any plane), and where the colour changes sharply;
 *   sampled at a position that wanders by a pixel or two (the hand), the wander re-drawn a
 *   few times a second (the boil); lighter with distance;
 * - wash: the colour sampled a little off the line, darker where it meets another colour
 *   (pigment pooled at the edge), granulated by the paper's tooth;
 * - hatching where the scene said shade;
 * - paper over everything.
 */
export const STYLE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uAlbedo;
uniform sampler2D uAux;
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

void main() {
  vec2 css = gl_FragCoord.xy / uDpr;
  vec4 paper = texture(uPaper, css / 512.0);
  vec4 wander = texture(uPaper, css / 2400.0 + uSeed * vec2(0.371, 0.613));
  vec2 wob = (wander.ba - 0.5) * 2.0 * uStyle.y;           // CSS px
  vec2 toUv = uDpr / uOutRes;
  vec2 uvL = vUv + wob * toUv;
  vec2 uvC = vUv + wob * 0.45 * toUv;
  vec2 tx = 1.0 / uSceneRes;
  float r = max(1.0, 0.75 * uDpr * uSceneRes.x / uOutRes.x);
  vec2 dx = vec2(r, 0.0) * tx;
  vec2 dy = vec2(0.0, r) * tx;

  vec4 a0 = texture(uAux, uvL);
  vec4 aL = texture(uAux, uvL - dx);
  vec4 aR = texture(uAux, uvL + dx);
  vec4 aD = texture(uAux, uvL - dy);
  vec4 aU = texture(uAux, uvL + dy);
  float id0 = idOf(a0);
  float idEdge = step(0.5, max(max(abs(idOf(aL) - id0), abs(idOf(aR) - id0)),
                               max(abs(idOf(aD) - id0), abs(idOf(aU) - id0))));
  float z0 = invZ(a0);
  float zl = invZ(aL), zr = invZ(aR), zd = invZ(aD), zu = invZ(aU);
  float lap = abs(zl + zr + zd + zu - 4.0 * z0) / max(max(z0, 0.002), 1e-4);
  float zEdge = smoothstep(0.2, 0.6, lap) * step(0.0005, max(max(zl, zr), max(zd, zu)));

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

  // Near lines are full ink, far ones fade into the air; the ranges keep a light line and
  // the clouds a lighter one.
  float nearest = max(max(z0, zl), max(max(zr, zd), zu));
  float strength = mix(0.3, 1.0, smoothstep(0.0006, 0.012, nearest));
  float nb = max(max(idOf(aL), idOf(aR)), max(idOf(aD), idOf(aU)));
  if (id0 >= 1.0 && id0 <= 3.0) strength = 0.55;
  else if (id0 == 4.0 || (id0 == 0.0 && nb == 4.0)) strength = 0.22;
  else if (id0 == 0.0 && idEdge > 0.0) strength = max(strength, 0.55);
  float line = max(max(idEdge, zEdge), cEdge * 0.75) * strength * uStyle.x;
  line *= 0.72 + 0.28 * paper.g;

  // The wash, a little off the line, pooled darker where it meets another colour.
  vec4 base = texture(uAlbedo, uvC);
  vec3 col = base.rgb;
  vec2 w = 3.0 * toUv;
  vec3 avg = (texture(uAlbedo, uvC + vec2(w.x, 0.0)).rgb + texture(uAlbedo, uvC - vec2(w.x, 0.0)).rgb
            + texture(uAlbedo, uvC + vec2(0.0, w.y)).rgb + texture(uAlbedo, uvC - vec2(0.0, w.y)).rgb) * 0.25;
  col *= 1.0 - clamp(length(avg - col) * 1.6, 0.0, 0.22) * uStyle.z;
  // Granulation: pigment settles in the paper's hollows, more in dark washes.
  col *= 1.0 - 0.09 * (1.0 - lum(col)) * (paper.g - 0.5) * 2.0;

  // Hatching where the scene said shade, in the wandering hand too.
  float tone = base.a;
  if (tone < 0.97 && uStyle.w > 0.0) {
    vec2 hp = css + wob * 0.6;
    float q = dot(hp, vec2(0.454, 0.891)) / 4.5;
    float h = 1.0 - smoothstep(0.08, 0.26, abs(fract(q) - 0.5));
    col = mix(col, col * 0.62, h * (1.0 - tone) * uStyle.w);
  }

  col = mix(col, uInk, clamp(line, 0.0, 1.0));
  col *= mix(1.0, paper.r, 0.3);
  oColor = vec4(col, 1.0);
}
`;
