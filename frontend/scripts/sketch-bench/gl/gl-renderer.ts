/**
 * WebGL2 prototype of the sketch renderer, for the benchmark only: the same world, camera and
 * colours as `SketchRenderer`, drawn on the GPU and inked by one style pass (gl-shaders.ts).
 *
 * Per frame the CPU sets a dozen uniforms, picks two ranges (ground rows, scenery cards) by
 * binary search and writes two rider cards: no geometry is built, nothing is baked. Per course
 * (every couple of kilometres) it builds the ground grid and the scenery table (gl-mesh.ts).
 *
 * The built landscape (hedgerows on the field edges, the roadside, wires, pencil tufts) is
 * made with the course too (gl-landscape.ts); the landmark and the skyline on the horizon are
 * baked once per region, light and screen size (gl-panorama.ts).
 *
 * Left out for now: the start arch and signs (lettering), junction side roads, weather,
 * particles, the ghost and event actors, seasons.
 */
import type { Ambiance } from '../../../src/app/components/pages/live-session/grandma-game/maps/ambiance';
import {
  Course,
  headingAt,
  lateralAt,
  elevationAt,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-course';
import { farGround } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-fields';
import { INK } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-ink';
import {
  LIGHTS,
  Light,
  Look,
  WHITE_DASHES,
  lit,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-looks';
import {
  focalPx,
  leanAt,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-projection';
import { shadowFor } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-rider-art';
import type { WorldView } from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-world';
import { RIDER_PHASES, Sheet, bakeRiders, bakeScenery, bakeTufts, riderKey } from './gl-art';
import { PAL, SOLID_FLOATS, SolidMesh, TuftCells, buildSolids, plantTufts } from './gl-landscape';
import { NO_PLACES, Places, STYLE_COLOURS, findPlaces, placeScenery, townStyle } from './gl-places';
import { LAYER_H, PANORAMA_H, bakePanorama, ridgeStyle } from './gl-panorama';
import {
  CARD_FLOATS,
  Cards,
  GroundMesh,
  buildGround,
  buildScenery,
  firstPast,
  groundRange,
  lookIndexAt,
} from './gl-mesh';
import {
  CARD_FS,
  CARD_SOFT_FS,
  CARD_VS,
  FULLSCREEN_VS,
  GROUND_FS,
  GROUND_VS,
  SKY_FS,
  SHADOW_FS,
  SOLID_FS,
  SOLID_VS,
  STYLE_FS,
  TUFT_FS,
} from './gl-shaders';

export interface GlFrame extends WorldView {
  /** The tracing of the ink (0 to 2), re-drawn a few times a second. */
  boil: number;
}

export interface GlDetail {
  drawM: number;
  rich: boolean;
  /** The scene is drawn at this share of the canvas's pixels; the style pass at all of them. */
  sceneScale: number;
}

/** Ink strength, wobble (CSS px), wash pooling, hatching. */
const STYLE = [1.1, 1.4, 1.3, 0.95];
const NEAR = 0.3;
const FAR = 4000;
const PARAMS_W = 4;
/** The flags strung over the towns' streets on a race day. */
const BUNTING = ['#d9473b', '#f1c64a', '#3d74b8', '#f5f1e6'];
/** With no sun (dusk, a veiled sky), the faces are shaded by a light from the upper left. */
const SOFT_LIGHT = normalize([-0.55, 0.78, -0.3]);

function normalize(v: number[]): [number, number, number] {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * The light from the sun drawn in the sky (its place on the screen, 0..1 from the top left):
 * `cast`, toward it (it stands ahead of the rider, so shadows fall toward the lens, longer as
 * it sinks); `shade`, the faces' light, from the sun's side but a little behind the viewer,
 * so hillsides facing the rider are not all in shade.
 */
export function sunLight(sun: { x: number; y: number } | null): {
  cast: [number, number, number] | null;
  shade: [number, number, number];
} {
  if (!sun) return { cast: null, shade: SOFT_LIGHT };
  const side = Math.max(-1, Math.min(1, (sun.x - 0.5) * 2.2));
  const up = Math.max(0.3, Math.min(0.8, 0.8 - 1.5 * sun.y));
  return {
    cast: normalize([side * 0.85, up, 0.5]),
    shade: normalize([side * 0.6, 0.8, -0.15]),
  };
}

/** A solid mesh on the GPU: its triangles sorted by the nearest distance each reaches. */
interface SolidLayer {
  vao: WebGLVertexArrayObject;
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  ds: Float32Array;
}

function solidLayer(gl: WebGL2RenderingContext): SolidLayer {
  const layer = {
    vao: gl.createVertexArray()!,
    vbo: gl.createBuffer()!,
    ibo: gl.createBuffer()!,
    ds: new Float32Array(0),
  };
  gl.bindVertexArray(layer.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, layer.vbo);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.ibo);
  for (let a = 0; a < 4; a++) {
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 4, gl.FLOAT, false, SOLID_FLOATS * 4, a * 16);
  }
  gl.bindVertexArray(null);
  return layer;
}

function uploadSolids(gl: WebGL2RenderingContext, layer: SolidLayer, mesh: SolidMesh): void {
  const { vertices: v, indices } = mesh;
  const tris = indices.length / 3;
  const near = new Float32Array(tris);
  for (let t = 0; t < tris; t++)
    near[t] = Math.min(
      v[indices[t * 3] * SOLID_FLOATS],
      v[indices[t * 3 + 1] * SOLID_FLOATS],
      v[indices[t * 3 + 2] * SOLID_FLOATS],
    );
  const order = Array.from({ length: tris }, (_, t) => t).sort((a, b) => near[a] - near[b]);
  const sorted = new Uint32Array(indices.length);
  layer.ds = new Float32Array(tris);
  order.forEach((from, to) => {
    sorted.set(indices.subarray(from * 3, from * 3 + 3), to * 3);
    layer.ds[to] = near[from];
  });
  gl.bindVertexArray(layer.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, layer.vbo);
  gl.bufferData(gl.ARRAY_BUFFER, v.length ? v : new Float32Array(SOLID_FLOATS), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, layer.ibo);
  gl.bufferData(
    gl.ELEMENT_ARRAY_BUFFER,
    sorted.length ? sorted : new Uint32Array(3),
    gl.STATIC_DRAW,
  );
  gl.bindVertexArray(null);
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgba(css: string): [number, number, number, number] {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return [...rgb(css), 1];
  const p = m[1].split(',').map(Number);
  return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1];
}

type GL = WebGL2RenderingContext;

function compile(gl: GL, vs: string, fs: string): WebGLProgram {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(
        `shader: ${gl.getShaderInfoLog(s)}\n${src
          .split('\n')
          .map((l, i) => `${i + 1} ${l}`)
          .join('\n')}`,
      );
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

/** A program and its uniform locations, looked up once. */
class Program {
  private readonly locs = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private readonly gl: GL,
    readonly id: WebGLProgram,
  ) {}
  use(): this {
    this.gl.useProgram(this.id);
    return this;
  }
  private loc(name: string): WebGLUniformLocation | null {
    if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.id, name));
    return this.locs.get(name)!;
  }
  f(name: string, ...v: number[]): this {
    const l = this.loc(name);
    if (!l) return this;
    const gl = this.gl;
    if (v.length === 1) gl.uniform1f(l, v[0]);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
    return this;
  }
  v4(name: string, v: Float32Array): this {
    const l = this.loc(name);
    if (l) this.gl.uniform4fv(l, v);
    return this;
  }
  i(name: string, v: number): this {
    const l = this.loc(name);
    if (l) this.gl.uniform1i(l, v);
    return this;
  }
}

/** Tileable value noise, `period` lattice cells across `size` pixels, 0..1. */
function periodicNoise(size: number, period: number, seed: number): Float32Array {
  const lattice = new Float32Array(period * period);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < lattice.length; i++) {
    s = (s * 9301 + 49297) % 233280;
    lattice[i] = s / 233280;
  }
  const out = new Float32Array(size * size);
  const cell = size / period;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const gx = x / cell;
      const gy = y / cell;
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      let fx = gx - ix;
      let fy = gy - iy;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const at = (a: number, b: number) => lattice[(b % period) * period + (a % period)];
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
      out[y * size + x] = top + (bottom - top) * fy;
    }
  return out;
}

/**
 * The paper, made once: r its tooth (multiplied over everything), g a fine grain (pigment
 * granulation, pencil grain of the ink), b/a slow noise (the wander of the hand).
 */
function paperPixels(size: number): Uint8Array {
  const n1 = periodicNoise(size, 128, 1);
  const n2 = periodicNoise(size, 256, 2);
  const n3 = periodicNoise(size, 32, 3);
  const fib = periodicNoise(size, 64, 4);
  const w1 = periodicNoise(size, 16, 5);
  const w2 = periodicNoise(size, 16, 6);
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const tooth = 1 - 0.07 * n1[i] - 0.05 * n3[i] - 0.05 * Math.max(0, fib[i] - 0.7) * 3;
    px[i * 4] = Math.round(255 * Math.max(0, Math.min(1, tooth)));
    px[i * 4 + 1] = Math.round(255 * (0.5 * n2[i] + 0.5 * n1[i]));
    px[i * 4 + 2] = Math.round(255 * w1[i]);
    px[i * 4 + 3] = Math.round(255 * w2[i]);
  }
  return px;
}

export class GlSketchRenderer {
  readonly gl: GL;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private sceneW = 1;
  private sceneH = 1;
  private detail: GlDetail = { drawM: 1500, rich: false, sceneScale: 1 };
  private light: Light = LIGHTS.day;
  private lightKey = 'day';

  private readonly ground: Program;
  private readonly card: Program;
  private readonly soft: Program;
  private readonly sky: Program;
  private readonly style: Program;
  private readonly solid: Program;
  private readonly shadow: Program;
  private readonly tuft: Program;

  private readonly groundVao: WebGLVertexArrayObject;
  private readonly groundVbo: WebGLBuffer;
  private readonly groundIbo: WebGLBuffer;
  private readonly cardVao: WebGLVertexArrayObject;
  private readonly cardVbo: WebGLBuffer;
  private readonly riderVao: WebGLVertexArrayObject;
  private readonly riderVbo: WebGLBuffer;
  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly solidLayer: SolidLayer;
  private readonly shadowLayer: SolidLayer;
  private readonly tuftVao: WebGLVertexArrayObject;
  private readonly tuftVbo: WebGLBuffer;

  private fbo: WebGLFramebuffer | null = null;
  private albedo: WebGLTexture | null = null;
  private aux: WebGLTexture | null = null;
  private inkTarget: WebGLTexture | null = null;
  private depth: WebGLRenderbuffer | null = null;
  private paper: WebGLTexture;
  private palette: WebGLTexture;
  private params: WebGLTexture;
  private sceneryTex: WebGLTexture | null = null;
  private riderTex: WebGLTexture | null = null;
  private scenerySheet: Sheet | null = null;
  private riderSheet: Sheet | null = null;
  private tuftTex: WebGLTexture | null = null;
  private tuftCells: TuftCells | null = null;
  private panoramaTex: WebGLTexture | null = null;
  private panoramaFor = '';

  private course: Course | null = null;
  private mesh: GroundMesh | null = null;
  private cards: Cards | null = null;
  /** Toward the sun (lateral, up, forward), as the shadows were cast; null: none. */
  private sunDir: readonly [number, number, number] | null = null;
  private shadeDir: readonly [number, number, number] = [0, 1, 0];
  private tufts: Cards | null = null;
  /** The towns and rivers of the course (gl-places). */
  places: Places = NO_PLACES;
  private paletteFor = '';
  private readonly riders = new Float32Array(2 * CARD_FLOATS);

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      alpha: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.ground = new Program(gl, compile(gl, GROUND_VS, GROUND_FS));
    this.card = new Program(gl, compile(gl, CARD_VS, CARD_FS));
    this.soft = new Program(gl, compile(gl, CARD_VS, CARD_SOFT_FS));
    this.sky = new Program(gl, compile(gl, FULLSCREEN_VS, SKY_FS));
    this.style = new Program(gl, compile(gl, FULLSCREEN_VS, STYLE_FS));
    this.solid = new Program(gl, compile(gl, SOLID_VS, SOLID_FS));
    this.shadow = new Program(gl, compile(gl, SOLID_VS, SHADOW_FS));
    this.tuft = new Program(gl, compile(gl, CARD_VS, TUFT_FS));

    this.groundVao = gl.createVertexArray()!;
    this.groundVbo = gl.createBuffer()!;
    this.groundIbo = gl.createBuffer()!;
    gl.bindVertexArray(this.groundVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.groundIbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const cardVao = (vbo: WebGLBuffer) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      for (let a = 1; a <= 4; a++) {
        gl.enableVertexAttribArray(a);
        gl.vertexAttribDivisor(a, 1);
      }
      return vao;
    };
    this.cardVbo = gl.createBuffer()!;
    this.cardVao = cardVao(this.cardVbo);
    this.riderVbo = gl.createBuffer()!;
    this.riderVao = cardVao(this.riderVbo);
    this.pointCards(this.riderVbo, 0);
    this.tuftVbo = gl.createBuffer()!;
    this.tuftVao = cardVao(this.tuftVbo);
    this.emptyVao = gl.createVertexArray()!;
    this.solidLayer = solidLayer(gl);
    this.shadowLayer = solidLayer(gl);

    const size = 512;
    this.paper = this.texture(
      gl.RGBA8,
      size,
      size,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      paperPixels(size),
      gl.REPEAT,
      gl.LINEAR,
    );
    this.palette = gl.createTexture()!;
    this.params = gl.createTexture()!;
  }

  /** Draws the drawings' sheets: before the ride, not timed. */
  async load(ambiance: Ambiance): Promise<void> {
    const gl = this.gl;
    this.scenerySheet = await bakeScenery();
    this.riderSheet = bakeRiders(shadowFor(LIGHTS[ambiance]));
    // The drawings: one texture array, a layer per page of their sheet.
    const uploadPages = (sheet: Sheet) => {
      const [first] = sheet.pages;
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        gl.RGBA8,
        first.width,
        first.height,
        sheet.pages.length,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      sheet.pages.forEach((page, layer) =>
        gl.texSubImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          0,
          0,
          layer,
          page.width,
          page.height,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          page,
        ),
      );
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const upload = (canvas: HTMLCanvasElement) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.sceneryTex = uploadPages(this.scenerySheet);
    this.riderTex = uploadPages(this.riderSheet);
    const tufts = bakeTufts();
    this.tuftCells = tufts;
    this.tuftTex = upload(tufts.canvas);
  }

  setLight(light: Light, key: string): void {
    this.light = light;
    this.lightKey = key;
    // The shadows are built with the solids: a sun that moved builds them again.
    const { cast, shade } = sunLight(light.sun);
    if (String(cast) !== String(this.sunDir)) this.course = null;
    this.sunDir = cast;
    this.shadeDir = shade;
    this.paletteFor = '';
    this.panoramaFor = '';
  }

  setDetail(detail: GlDetail): void {
    const rebuild = detail.rich !== this.detail.rich;
    this.detail = detail;
    if (rebuild) this.course = null;
    this.resize(this.width, this.height, this.dpr);
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    if (!width || !height) return;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.sceneW = Math.max(1, Math.round(this.canvas.width * this.detail.sceneScale));
    this.sceneH = Math.max(1, Math.round(this.canvas.height * this.detail.sceneScale));
    this.targets();
  }

  /** Waits for the GPU to finish the frame (a one-pixel read), for timing. */
  sync(): void {
    const px = new Uint8Array(4);
    this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, px);
  }

  draw(f: GlFrame): void {
    const { gl, width: W, height: H } = this;
    if (!W || !H || !f.course.length || !this.sceneryTex) return;
    if (f.course !== this.course) this.setCourse(f.course);
    const course = this.course!;
    const mesh = this.mesh!;
    const looks = course.looks.length ? course.looks : [course.look];
    const here = looks[lookIndexAt(course, f.riderD)] ?? course.look;
    const paletteKey = `${course.id}|${course.looks.length}|${this.lightKey}`;
    if (paletteKey !== this.paletteFor) this.uploadPalette(looks);

    // The camera, as SketchRenderer.camera() and placeOnRoad().
    const F = focalPx(W, H);
    const camD = f.riderD - f.pose.back;
    const horizon = f.pose.horizon + (f.tilt * F) / H;
    const origin = course.origin;
    const camL = camD - origin;
    const drawM = this.detail.drawM;
    const project = (p: Program) =>
      p
        .f('uFocal', (2 * F) / W, (2 * F) / H)
        .f('uHorizonOff', 1 - 2 * horizon)
        .f('uRiderD', f.riderD - origin)
        .f('uRiderLat', lateralAt(course, f.riderD) - mesh.driftOrigin)
        .f('uHeadCam', headingAt(course, camD))
        .f('uCamD', camL)
        .f('uCamY', f.camY)
        .f('uDepth', (FAR + NEAR) / (FAR - NEAR), (-2 * FAR * NEAR) / (FAR - NEAR))
        .f('uFlatten', drawM * 0.3, drawM * 0.85);

    // 1. The scene, flat, into colour + aux + ink.
    const C0 = gl.COLOR_ATTACHMENT0;
    const C1 = gl.COLOR_ATTACHMENT1;
    const C2 = gl.COLOR_ATTACHMENT2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.sceneW, this.sceneH);
    gl.drawBuffers([C0, C1, C2]);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    this.drawSky(f, here, horizon, F);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const sunny = this.light.sun ? 1 - (here.sunVeil ?? 0) : 0;
    // The towns and rivers in sight (four of each at most), and the cobbles (cities' centres too).
    const places = this.places;
    const seen = (a: number, b: number) => b >= camD - 10 && a <= camD + drawM;
    const towns = places.towns.filter((t) => seen(t.d - t.half, t.d + t.half)).slice(0, 4);
    const rivers = places.rivers.filter((r) => seen(r.d - 600, r.d + 600)).slice(0, 4);
    const townA = new Float32Array(16).fill(-1e9);
    const townB = new Float32Array(16);
    towns.forEach((t, i) => {
      townA.set([t.d - t.half - origin, t.d + t.half - origin, t.front, t.depth], i * 4);
      townB.set([t.d - origin, t.plazaSide, t.plazaHalf, t.plazaDepth], i * 4);
    });
    const riverA = new Float32Array(16);
    const riverB = new Float32Array(16);
    rivers.forEach((r, i) => {
      riverA.set([r.d - origin, r.half, r.amp, r.wave], i * 4);
      riverB.set([r.phase, r.depth, r.canal ? 1 : 0, 0], i * 4);
    });
    const cobbles = new Float32Array(16).fill(-1e9);
    [
      ...course.cobbles,
      ...towns.filter((t) => t.city).map((t): [number, number] => [t.d - 70, t.d + 70]),
    ]
      .filter(([a, b]) => seen(a, b))
      .slice(0, 8)
      .forEach(([a, b], i) => cobbles.set([a - origin, b - origin], i * 2));
    project(this.ground.use())
      .f('uOrigin', origin)
      .f('uDrawM', drawM)
      .f('uTime', f.time)
      .f('uSunny', sunny)
      .f('uLight', ...this.shadeDir)
      .i('uPalette', 0)
      .i('uParams', 1)
      .v4('uCobbles', cobbles)
      .v4('uTownA', townA)
      .v4('uTownB', townB)
      .v4('uRiverA', riverA)
      .v4('uRiverB', riverB);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.palette);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.params);
    gl.bindVertexArray(this.groundVao);
    const [first, count] = groundRange(mesh, camL - 2, camL + drawM);
    if (count > 0) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);

    // Hedges, roadside and wires: triangles sorted by distance, drawn over a range.
    const solids = this.solidLayer;
    const t0 = firstPast(solids.ds, camL - 8);
    const t1 = firstPast(solids.ds, camL + drawM);
    if (t1 > t0) {
      project(this.solid.use())
        .f('uDrawM', drawM)
        .f('uLight', ...this.shadeDir)
        .f('uLamps', this.light.lamps ? 1 : 0)
        .i('uPalette', 0);
      gl.bindVertexArray(solids.vao);
      gl.drawElements(gl.TRIANGLES, (t1 - t0) * 3, gl.UNSIGNED_INT, t0 * 12);
    }

    // Their shadows, into the ink layer's third channel (the darkest wins: overlaps darken
    // once); the style pass washes and hatches them. Drawings and riders cover them after.
    const shadows = this.shadowLayer;
    const s0 = firstPast(shadows.ds, camL - 30);
    const s1 = firstPast(shadows.ds, camL + drawM * 0.5);
    if (s1 > s0 && sunny > 0) {
      gl.drawBuffers([gl.NONE, gl.NONE, C2]);
      gl.colorMask(false, false, true, false);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -4);
      project(this.shadow.use())
        .f('uDrawM', drawM)
        // A low evening sun throws fainter shadows.
        .f('uShadow', sunny * (this.light.lamps ? 0.55 : 1));
      gl.bindVertexArray(shadows.vao);
      gl.drawElements(gl.TRIANGLES, (s1 - s0) * 3, gl.UNSIGNED_INT, s0 * 12);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.colorMask(true, true, true, true);
      gl.drawBuffers([C0, C1, C2]);
    }

    // Scenery and riders: solid parts first (depth-tested, any order), then the see-through.
    const cards = this.cards!;
    const c0 = firstPast(cards.ds, camL + 1);
    const c1 = firstPast(cards.ds, camL + drawM);
    const riders = this.placeRiders(f, course, mesh);
    const haze = rgb(lit(here.haze, this.light));
    const tint = rgb(this.light.tint);
    const cardUniforms = (p: Program) =>
      project(p.use())
        .f('uHaze', ...haze)
        .f('uDrawM', drawM)
        .f('uTint', ...tint)
        .f('uTintAmount', this.light.tintAmount)
        .i('uTex', 0);
    const cardPass = (p: Program) => {
      cardUniforms(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sceneryTex);
      if (c1 > c0) {
        gl.bindVertexArray(this.cardVao);
        this.pointCards(this.cardVbo, c0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, c1 - c0);
      }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.riderTex);
      gl.bindVertexArray(this.riderVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, riders);
    };
    cardPass(this.card);

    // Pencil tufts: into the ink layer only, hidden by whatever stands in front of them.
    const tufts = this.tufts!;
    const u0 = firstPast(tufts.ds, camL + 1.5);
    const u1 = firstPast(tufts.ds, camL + 80);
    gl.depthMask(false);
    if (u1 > u0) {
      gl.drawBuffers([gl.NONE, gl.NONE, C2]);
      gl.colorMask(true, false, false, false);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      cardUniforms(this.tuft);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tuftTex);
      gl.bindVertexArray(this.tuftVao);
      this.pointCards(this.tuftVbo, u0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, u1 - u0);
      gl.blendEquation(gl.FUNC_ADD);
      gl.colorMask(true, true, true, true);
    }

    gl.drawBuffers([C0, gl.NONE, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    cardPass(this.soft);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

    // 2. The style pass, to the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const ink = rgb(INK);
    this.style
      .use()
      .f('uSceneRes', this.sceneW, this.sceneH)
      .f('uOutRes', this.canvas.width, this.canvas.height)
      .f('uDpr', this.dpr)
      .f('uSeed', f.boil)
      .f('uInk', ...ink)
      .f('uStyle', STYLE[0], STYLE[1], STYLE[2], STYLE[3])
      .i('uAlbedo', 0)
      .i('uAux', 1)
      .i('uPaper', 2)
      .i('uInkTex', 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.albedo);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.aux);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.paper);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.inkTarget);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private drawSky(f: GlFrame, here: Look, horizon: number, F: number): void {
    const gl = this.gl;
    const light = this.light;
    const land = here.land ?? here;
    const skyCols = light.sky.map((c, i) =>
      land.sky ? mixHex(c, land.sky.colors[i], land.sky.amount) : c,
    );
    const L = (c: string) => rgb(lit(c, light));
    const glow = rgba(light.glow);
    const panH = this.height * PANORAMA_H * (0.4 + 0.8 * land.hills.height);
    const panoramaKey = `${land.key}|${this.lightKey}|${this.width}x${this.height}`;
    if (panoramaKey !== this.panoramaFor) this.bakePanorama(land, F, panH, panoramaKey);
    const st = ridgeStyle(land);
    const birds = land.airless ? 0 : land.birds === 'soaring' ? 2 : land.birds === 'flock' ? 1 : 0;
    this.sky
      .use()
      .f('uRes', this.width, this.height)
      .f('uHorizon', horizon)
      .f('uFocalPx', F)
      .f('uHeading', headingAt(f.course, f.riderD))
      .f('uTime', f.time)
      .f('uSky0', ...rgb(skyCols[0]))
      .f('uSky1', ...rgb(skyCols[1]))
      .f('uSky2', ...rgb(skyCols[2]))
      .f('uSun', light.sun?.x ?? 0, light.sun?.y ?? 0, light.sun ? 0 : -1)
      .f('uSunColor', ...rgb(light.sunColor))
      .f('uGlow', ...glow)
      .f('uCloud', ...rgb(light.cloudTint))
      .f('uClouds', land.airless ? -20 : (land.cloudiness ?? 1) * light.clouds * 0.4)
      .f('uHillFar', ...L(land.hills.far))
      .f('uHillMid', ...L(land.hills.mid))
      .f('uHillNear', ...L(land.hills.near))
      .f('uHillHeight', land.hills.height)
      .f('uSnow', land.hills.snow ? 1 : 0)
      .f('uRidge', st.rough, st.plateau, st.sharp)
      .f('uLayerH', LAYER_H)
      .f('uLayers_on', this.panoramaTex ? 1 : 0)
      .f('uBirds', birds)
      .f('uFarGround', ...L(farGround(land)))
      .f('uHaze', ...L(land.haze))
      .i('uLayers', 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.panoramaTex ?? this.paper);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The landmark and skyline of `look` for this screen, baked once (not per frame). */
  private bakePanorama(look: Look, F: number, panH: number, key: string): void {
    const gl = this.gl;
    const maxW = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const layers = bakePanorama(look, this.scenerySheet!, F, panH, maxW, key);
    if (!this.panoramaTex) this.panoramaTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.panoramaTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, layers.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.panoramaFor = key;
  }

  private setCourse(course: Course): void {
    const gl = this.gl;
    this.course = course;
    this.places = findPlaces(course, this.places);
    this.mesh = buildGround(course, this.places);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.mesh.vertices, gl.STATIC_DRAW);
    gl.bindVertexArray(this.groundVao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.groundIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const cells = this.scenerySheet!.cells;
    const scenery = placeScenery(course, this.places, (k) => cells.has(k));
    this.cards = buildScenery(
      course,
      cells,
      this.mesh.driftOrigin,
      this.detail.rich,
      this.places,
      scenery,
      (this.sunDir?.[0] ?? 0) > 0.15,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cardVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.cards.data.length ? this.cards.data : new Float32Array(CARD_FLOATS),
      gl.STATIC_DRAW,
    );

    // The solids and their shadows, their triangles sorted by the nearest distance they reach.
    const built = buildSolids(course, this.mesh.driftOrigin, cells, this.places, this.sunDir);
    uploadSolids(gl, this.solidLayer, built.solids);
    uploadSolids(gl, this.shadowLayer, built.shadows);

    this.tufts = plantTufts(course, this.mesh.driftOrigin, this.tuftCells!, this.places);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tuftVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.tufts.data.length ? this.tufts.data : new Float32Array(CARD_FLOATS),
      gl.STATIC_DRAW,
    );
    this.paletteFor = '';
  }

  /** Points the instance attributes of a card buffer at its `first` card (no baseInstance in WebGL2). */
  private pointCards(vbo: WebGLBuffer, first: number): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = CARD_FLOATS * 4;
    for (let a = 1; a <= 4; a++)
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, stride, first * stride + (a - 1) * 16);
  }

  /** The player and grandma this frame, as two cards. Returns how many. */
  private placeRiders(f: GlFrame, course: Course, mesh: GroundMesh): number {
    const sheet = this.riderSheet!;
    const put = (i: number, ahead: number, lateral: number, grandma: boolean, crank: number) => {
      const d = f.riderD + ahead;
      const turn = crank / (Math.PI * 2);
      const phase =
        ((Math.floor(turn * RIDER_PHASES) % RIDER_PHASES) + RIDER_PHASES) % RIDER_PHASES;
      const cell = sheet.cells.get(riderKey(grandma, phase))!;
      const [l, t, r, b] = cell.box;
      this.riders.set(
        [
          d - course.origin,
          lateralAt(course, d) - mesh.driftOrigin,
          elevationAt(course, d),
          lateral,
          l / 100,
          -b / 100,
          r / 100,
          -t / 100,
          cell.u0,
          cell.v0,
          cell.u1,
          cell.v1,
          0,
          grandma ? 8 : 7,
          leanAt(course, d, f.speed),
          1,
        ],
        i * CARD_FLOATS,
      );
    };
    put(0, 0, 0.95, false, f.crank);
    put(1, f.grandmaGap, -0.95, true, f.grandmaCrank);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.riderVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.riders, gl.DYNAMIC_DRAW);
    return 2;
  }

  private uploadPalette(looks: Look[]): void {
    const gl = this.gl;
    const light = this.light;
    const n = looks.length;
    const W = PAL.width;
    const px = new Uint8Array(W * n * 4);
    const params = new Float32Array(PARAMS_W * n * 4);
    looks.forEach((look, row) => {
      const cols: string[] = new Array(W).fill(look.road);
      const fill = (at: number, list: string[], most: number) => {
        for (let i = 0; i < most; i++) cols[at + i] = list[i % list.length];
      };
      const surface = look.surface ?? 'paved';
      fill(PAL.open, look.open, 6);
      fill(PAL.slopes, look.slopes, 4);
      fill(PAL.rock, look.rock, 3);
      fill(PAL.snow, look.snow, 2);
      cols[PAL.verge] = look.verge;
      cols[PAL.road] = look.road;
      cols[PAL.haze] = look.haze;
      cols[PAL.water] = look.water?.color ?? look.haze;
      cols[PAL.shore] = look.water?.shore ?? look.verge;
      cols[PAL.redTip] = '#d9483b';
      cols[PAL.wire] = '#3a3632';
      const marks = look.markings ?? WHITE_DASHES;
      cols[PAL.paint] = marks.paint;
      cols[PAL.hedge] = look.hedge ?? look.verge;
      cols[PAL.hedgeDark] = mixHex(look.hedge ?? look.verge, '#1f2a1a', 0.18);
      const rows = look.rows?.colors ?? [look.open[0]];
      fill(PAL.rows, rows, 5);
      cols[PAL.wood] = '#8a6a4c';
      cols[PAL.stone] = mixHex('#bdb5a6', look.rock[0] ?? '#bdb5a6', 0.35);
      cols[PAL.steel] = '#c3c7cc';
      const blooms = look.blooms ?? [];
      fill(PAL.blooms, blooms.length ? blooms : [look.verge], 4);
      cols[PAL.cobble] = look.cobble;
      cols[PAL.sky] = mixHex(light.sky[1], light.sky[2], 0.4);
      cols[PAL.rut] = surface === 'snow' ? '#b4c4d6' : mixHex(look.road, '#4a3c30', 0.3);
      // The country's towns: walls, roofs and their details; its rivers.
      const town = STYLE_COLOURS[townStyle(look) ?? 'stone'];
      cols[PAL.river] = mixHex(look.water?.color ?? '#7fb2c9', look.haze, 0.15);
      fill(PAL.walls, town.walls, 6);
      fill(PAL.roofs, town.roofs, 3);
      fill(PAL.shutters, town.shutters, 2);
      cols[PAL.glass] = town.glass;
      cols[PAL.door] = town.door;
      cols[PAL.trim] = town.trim;
      cols[PAL.masonry] = town.masonry;
      cols[PAL.pavement] = town.pavement;
      cols[PAL.timber] = town.timber;
      cols[PAL.garden] = mixHex(town.garden, look.verge, 0.5);
      fill(PAL.bunting, BUNTING, 4);
      cols.forEach((c, i) => {
        // The sky in the water is already the hour's colour: not lit twice.
        const [r, g, b] = i === PAL.sky ? rgb(c) : rgb(lit(c, light));
        const o = (row * W + i) * 4;
        px[o] = Math.round(r * 255);
        px[o + 1] = Math.round(g * 255);
        px[o + 2] = Math.round(b * 255);
        px[o + 3] = 255;
      });
      const water = look.water;
      const p = row * PARAMS_W * 4;
      params.set(
        [
          water ? water.side : 0,
          water ? water.from : 0,
          water ? (water.to ?? -1) : 0,
          look.rows?.share ?? 0,
          marks.centre === 'dashes' ? 1 : marks.centre === 'double' ? 2 : 0,
          marks.edges ? 1 : 0,
          Math.min(6, look.open.length),
          Math.min(4, look.slopes.length),
          Math.min(3, look.rock.length),
          Math.min(5, rows.length),
          look.hedge ? 1 : 0,
          look.furrows ? 1 : 0,
          ['paved', 'track', 'snow', 'slabs'].indexOf(surface),
          look.ditches ? 1 : 0,
          Math.min(4, blooms.length),
          0,
        ],
        p,
      );
    });
    gl.bindTexture(gl.TEXTURE_2D, this.palette);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this.nearest();
    gl.bindTexture(gl.TEXTURE_2D, this.params);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, PARAMS_W, n, 0, gl.RGBA, gl.FLOAT, params);
    this.nearest();
    this.paletteFor = `${this.course!.id}|${this.course!.looks.length}|${this.lightKey}`;
  }

  private nearest(): void {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private texture(
    internal: number,
    w: number,
    h: number,
    format: number,
    type: number,
    data: ArrayBufferView | null,
    wrap: number,
    filter: number,
  ): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  /** The scene's three colour targets (albedo, aux, ink) and depth, at the scene's size. */
  private targets(): void {
    const gl = this.gl;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.albedo) gl.deleteTexture(this.albedo);
    if (this.aux) gl.deleteTexture(this.aux);
    if (this.inkTarget) gl.deleteTexture(this.inkTarget);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    const { sceneW: w, sceneH: h } = this;
    this.albedo = this.texture(
      gl.RGBA8,
      w,
      h,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
      gl.CLAMP_TO_EDGE,
      gl.LINEAR,
    );
    this.aux = this.texture(
      gl.RGBA8,
      w,
      h,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
      gl.CLAMP_TO_EDGE,
      gl.NEAREST,
    );
    this.inkTarget = this.texture(
      gl.RGBA8,
      w,
      h,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
      gl.CLAMP_TO_EDGE,
      gl.LINEAR,
    );
    this.depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.albedo, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.aux, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.inkTarget, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: ${status}`);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  const c = (x: number, y: number) => Math.round((x + (y - x) * t) * 255);
  return `#${((c(ar, br) << 16) | (c(ag, bg) << 8) | c(ab, bb)).toString(16).padStart(6, '0')}`;
}
