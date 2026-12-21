/**
 * WebGL2 prototype of the sketch renderer, for the benchmark only: the same world, camera and
 * colours as `SketchRenderer`, drawn on the GPU and inked by one style pass (gl-shaders.ts).
 *
 * Per frame the CPU sets a dozen uniforms, picks two ranges (ground rows, scenery cards) by
 * binary search and writes two rider cards: no geometry is built, nothing is baked.
 *
 * Before a ride, `prepare` (behind a loading screen, a few seconds) makes everything the
 * start needs: the drawings' sheets (from the browser's cache after the first ride,
 * gl-cache.ts), on the GPU; the first course's stage; the horizon of every region along it;
 * a couple of frames drawn unseen to warm the shaders and textures.
 *
 * During the ride nothing is made on a frame. Each new course (every couple of kilometres) or
 * new sun gets its stage (ground grid, drawings, hedges, towns, shadows, tufts: gl-stage.ts)
 * built in a worker while the old stage is still drawn; it is uploaded into its own buffers a
 * few at a time and swapped in. The horizons of the regions ahead (gl-panorama.ts) are baked a
 * step at a time between frames; the last one stands in until the next is ready.
 *
 * Left out for now: the start arch and signs (lettering), junction side roads, weather,
 * particles, the ghost and event actors.
 */
import type { Ambiance } from '../maps/ambiance';
import { Course, featureAt, headingAt, lateralAt, elevationAt } from '../sketch/sketch-course';
import { bakeLeaves, bakeMeadow, paintTufts } from './gl-anime-paint';
import { farGround } from '../sketch/sketch-fields';
import { INK } from '../sketch/sketch-ink';
import { LIGHTS, Light, Look, WHITE_DASHES, lit } from '../sketch/sketch-looks';
import { focalPx, leanAt } from '../sketch/sketch-projection';
import { shadowFor } from '../sketch/sketch-rider-art';
import { Season, seasonColour } from '../sketch/sketch-seasons';
import type { WorldView } from '../sketch/sketch-world';
import { RIDER_PHASES, Sheet, bakeRiders, bakeScenery, bakeTufts, riderKey } from './gl-art';
import { BakeCache } from './gl-cache';
import { BirdCells, MAX_BIRDS, flyBirds } from './gl-flocks';
import { StageData, StageInput, StageReply, StageRequest, buildStage, stageKey } from './gl-stage';
import { PAL, SOLID_FLOATS, TuftCells } from './gl-landscape';
import { NO_PLACES, Places, STYLE_COLOURS, townStyle } from './gl-places';
import { LAYER_H, PANORAMA_H, PanoramaLayers, panoramaSteps, ridgeStyle } from './gl-panorama';
import {
  CARD_FLOATS,
  GROUND_FLOATS,
  GroundMesh,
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
  TUFT_PAINT_FS,
  ANIME_STYLE_FS,
  FXAA_FS,
  PAINT_FS,
  TENSOR_FS,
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
  /** The picture's style: the pencil sketch, or a preview of a painted anime look. */
  style?: 'sketch' | 'anime';
}

/** Ink strength, wobble (CSS px), wash pooling, hatching. */
const STYLE = [1.1, 1.4, 1.3, 0.95];
const NEAR = 0.3;
const FAR = 4000;
const PARAMS_W = 4;

/**
 * How dry a look's grass is (0 green, 1 straw), judged on its own colour before the light (a
 * golden evening warms a green meadow, it does not dry it): the meadow painter keeps a dry
 * verge's hue in its shades instead of turning it olive green.
 */
function vergeDryness(verge: string): number {
  const [r, g] = rgb(verge);
  const t = Math.min(1, Math.max(0, (g - r + 0.05) / 0.07));
  return 1 - t * t * (3 - 2 * t);
}
/** Rows of the strip a drawing is drawn on (it bends in the wind, from the foot up). */
const CARD_ROWS = 5;
/** The wind: breeze and gusts (0..1). */
const WIND: [number, number] = [0.8, 0.75];
/** Horizons kept on the GPU (the regions just ridden through and those ahead). */
const MAX_PANORAMAS = 5;
/** A stage still draws while this much of its road is left ahead of the rider, metres. */
const STAGE_AHEAD_M = 300;

function smooth01(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** Waits for the next frame (the loading screen gets painted between the steps). */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => resolve();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(done);
      setTimeout(done, 50);
    } else setTimeout(done, 0);
  });
}
/** The flags strung over the towns' streets on a race day. */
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

/**
 * A stage on the GPU (gl-stage.ts): its own buffers, so the next one is uploaded while this
 * one is still drawn, and no buffer the GPU may still be reading is ever written.
 */
interface Stage {
  key: string;
  course: Course;
  data: StageData;
  groundVao: WebGLVertexArrayObject;
  groundVbo: WebGLBuffer;
  groundIbo: WebGLBuffer;
  cardVao: WebGLVertexArrayObject;
  cardVbo: WebGLBuffer;
  tuftVao: WebGLVertexArrayObject;
  tuftVbo: WebGLBuffer;
  solid: SolidLayer;
  shadow: SolidLayer;
}

export interface GlRendererOptions {
  /** Makes the worker that builds stages; without one they are built on the page. */
  worker?: () => Worker;
}

export interface PrepareOptions {
  ambiance: Ambiance;
  season?: Season;
  /** The ride's first course: its stage and its horizons are made before the start. */
  course: Course;
  /** A frame to draw behind the loading screen (the shaders' and textures' first use). */
  warm?: () => GlFrame | null;
  cache?: BakeCache | null;
  /** 0..1 and what is being done, for the loading screen. */
  onProgress?: (done: number, label: string) => void;
  /** Past this, what is left (more horizons) is done during the ride, between frames. */
  budgetMs?: number;
}

export interface PrepareReport {
  ms: number;
  steps: Record<string, number>;
  /** The drawings came from the browser's cache. */
  cached: boolean;
  /** Horizons left to bake between frames, the budget being spent. */
  deferred: number;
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

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Anime: how much of the hour's own sky shows over the painted cobalt: a little by day, most
 * of it when its horizon is warm (morning, the golden hour, dusk) or its sky grey (overcast).
 */
export function skyOwn(light: Light): number {
  const [r0, g0, b0] = rgb(light.sky[0]);
  const [r2, , b2] = rgb(light.sky[2]);
  const warm = Math.max(0, r2 - b2 - 0.05);
  const hi = Math.max(r0, g0, b0);
  const sat = hi > 0 ? (hi - Math.min(r0, g0, b0)) / hi : 0;
  return Math.min(0.9, 0.3 + 1.3 * warm + 2.5 * Math.max(0, 0.3 - sat));
}
function rgba(css: string): [number, number, number, number] {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return [...rgb(css), 1];
  const p = m[1].split(',').map(Number);
  return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1];
}

type GL = WebGL2RenderingContext;

/** The real clock (the bench replaces performance.now with a fake one while it rides). */
const realNow = performance.now.bind(performance);

/** A program being compiled and linked: its shaders and sources, kept to report a failure. */
interface Linking {
  program: WebGLProgram;
  shaders: [WebGLShader, string][];
}

/**
 * Starts compiling and linking a program without waiting for it (see `linked`). The driver
 * may do it on its own threads: on Windows, Direct3D's compiler takes most of a minute over
 * the ground's shader on an integrated GPU, and done on the GPU's main thread that is long
 * enough for the browser to kill the GPU process.
 */
function startCompile(gl: GL, vs: string, fs: string): Linking {
  const p = gl.createProgram()!;
  const shaders: [WebGLShader, string][] = [];
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    shaders.push([s, src]);
  }
  gl.linkProgram(p);
  return { program: p, shaders };
}

/** Throws with the driver's log if the program did not compile or link (this waits for it). */
function checkLinked(gl: GL, l: Linking): void {
  if (gl.getProgramParameter(l.program, gl.LINK_STATUS)) return;
  for (const [s, src] of l.shaders)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(
        `shader: ${gl.getShaderInfoLog(s)}\n${src
          .split('\n')
          .map((line, i) => `${i + 1} ${line}`)
          .join('\n')}`,
      );
  throw new Error(`link: ${gl.getProgramInfoLog(l.program)}`);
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
  /** The season the drawings were baked in (`load`); the land's greens follow it. */
  private season: Season = 'summer';
  private readonly seasonLooks = new Map<string, Look>();
  private lightKey = 'day';

  /** Programs not yet known to be linked (emptied by `checkPrograms`). */
  private linking: Linking[] = [];
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private readonly ground: Program;
  private readonly card: Program;
  private readonly soft: Program;
  private readonly sky: Program;
  private readonly style: Program;
  private readonly anime: Program;
  private readonly fxaa: Program;
  private readonly paint: Program;
  private readonly tensor: Program;
  private tensorTex: WebGLTexture | null = null;
  private tensorFbo: WebGLFramebuffer | null = null;
  /** Anime look: the style pass's picture, repainted in gouache to the canvas. */
  private paintTex: WebGLTexture | null = null;
  private paintFbo: WebGLFramebuffer | null = null;
  private paintSize = '';
  /** Bench only: leave out the paint pass (slow on a software GPU) on frames not looked at. */
  skipPaint = false;
  /** Smooth the anime look's edges (FXAA) on the way to the canvas. */
  smoothEdges = true;
  /** Where the sun was last drawn (screen share from the top left, z < 0: none), its light. */
  private sunAt: [number, number, number] = [0, 0, -1];
  private sunLight: [number, number, number] = [1, 1, 1];
  /** Seed fluff and motes in the air (the anime look, not in the rain, on the Moon...). */
  private motes = false;
  /**
   * How far the region has no air (the Moon: a night sky, the land dark) and how far the sky
   * has turned to water (the reef), 0..1 each, eased over a few seconds at their borders.
   */
  private airK = 0;
  private seaK = 0;
  private skyAt: number | null = null;
  private readonly solid: Program;
  private readonly shadow: Program;
  private readonly tuft: Program;
  private readonly tuftPaint: Program;
  private tuftPaintTex: WebGLTexture | null = null;
  /** The anime look's Kuwahara gouache filter over the picture (off: the textures are painted). */
  gouache = false;

  private readonly quad: WebGLBuffer;
  private readonly quadRows: WebGLBuffer;
  private readonly birdVao: WebGLVertexArrayObject;
  private readonly birdVbo: WebGLBuffer;
  private readonly birdData = new Float32Array(MAX_BIRDS * CARD_FLOATS);
  /** When each flock took off, by its ride distance. */
  private readonly scared = new Map<number, number>();
  private birdCells: BirdCells | null = null;
  private readonly riderVao: WebGLVertexArrayObject;
  private readonly riderVbo: WebGLBuffer;
  private readonly emptyVao: WebGLVertexArrayObject;

  /** The stage drawn; the one being uploaded (a buffer at a time); the one asked of the worker. */
  private stage: Stage | null = null;
  private incoming: { stage: Stage; steps: (() => void)[] } | null = null;
  private job: { id: number; key: string; course: Course } | null = null;
  private jobs = 0;
  private worker: Worker | null = null;

  private fbo: WebGLFramebuffer | null = null;
  private albedo: WebGLTexture | null = null;
  private aux: WebGLTexture | null = null;
  private inkTarget: WebGLTexture | null = null;
  private depth: WebGLRenderbuffer | null = null;
  private paper: WebGLTexture;
  /** The anime look's painted textures (gl-anime-paint): grass blades, leaf clumps. */
  private meadowTex: WebGLTexture;
  private leavesTex: WebGLTexture;
  private palette: WebGLTexture;
  private params: WebGLTexture;
  private sceneryTex: WebGLTexture | null = null;
  private riderTex: WebGLTexture | null = null;
  private scenerySheet: Sheet | null = null;
  private riderSheet: Sheet | null = null;
  private tuftTex: WebGLTexture | null = null;
  private tuftCells: TuftCells | null = null;
  /** Horizons baked for this screen, by look; the one drawn; those still to bake. */
  private readonly panoramas = new Map<string, WebGLTexture>();
  private panoramaShown: WebGLTexture | null = null;
  private panoramaQueue: Look[] = [];
  private panoramaJob: {
    key: string;
    steps: Generator<void, PanoramaLayers>;
    done?: PanoramaLayers;
  } | null = null;
  private maxTexture = 4096;

  /** Toward the sun (lateral, up, forward), as the shadows were cast; null: none. */
  private sunDir: readonly [number, number, number] | null = null;
  private shadeDir: readonly [number, number, number] = [0, 1, 0];
  private paletteFor = '';
  private readonly riders = new Float32Array(2 * CARD_FLOATS);
  /** Work done outside the plain frame, ms: what a frame waited for (the bench reports it). */
  readonly work: { what: string; ms: number }[] = [];
  private timed<T>(what: string, run: () => T): T {
    const t0 = realNow();
    const out = run();
    this.work.push({ what, ms: realNow() - t0 });
    return out;
  }

  /** The towns and rivers of the course drawn (gl-places). */
  get places(): Places {
    return this.stage?.data.places ?? NO_PLACES;
  }

  constructor(
    readonly canvas: HTMLCanvasElement,
    options: GlRendererOptions = {},
  ) {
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
    // All the programs are started at once; with KHR_parallel_shader_compile the driver
    // compiles them in the background while prepare() bakes the drawings (`whenLinked`).
    this.parallel = gl.getExtension('KHR_parallel_shader_compile') as {
      COMPLETION_STATUS_KHR: number;
    } | null;
    const program = (vs: string, fs: string) => {
      const l = startCompile(gl, vs, fs);
      this.linking.push(l);
      return new Program(gl, l.program);
    };
    this.ground = program(GROUND_VS, GROUND_FS);
    this.card = program(CARD_VS, CARD_FS);
    this.soft = program(CARD_VS, CARD_SOFT_FS);
    this.sky = program(FULLSCREEN_VS, SKY_FS);
    this.style = program(FULLSCREEN_VS, STYLE_FS);
    this.anime = program(FULLSCREEN_VS, ANIME_STYLE_FS);
    this.fxaa = program(FULLSCREEN_VS, FXAA_FS);
    this.paint = program(FULLSCREEN_VS, PAINT_FS);
    this.tensor = program(FULLSCREEN_VS, TENSOR_FS);
    this.solid = program(SOLID_VS, SOLID_FS);
    this.shadow = program(SOLID_VS, SHADOW_FS);
    this.tuft = program(CARD_VS, TUFT_FS);
    this.tuftPaint = program(CARD_VS, TUFT_PAINT_FS);
    // Without the extension, waiting is all the driver can do: fail here, as before.
    if (!this.parallel) this.checkPrograms();

    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    // The strip the scenery's cards are drawn on: rows from the foot (0) to the top (1).
    this.quadRows = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadRows);
    const rows: number[] = [];
    for (let r = 0; r < CARD_ROWS; r++) rows.push(0, r / (CARD_ROWS - 1), 1, r / (CARD_ROWS - 1));
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows), gl.STATIC_DRAW);
    this.birdVbo = gl.createBuffer()!;
    this.birdVao = this.cardVao(this.birdVbo);
    this.riderVbo = gl.createBuffer()!;
    this.riderVao = this.cardVao(this.riderVbo);
    gl.bindVertexArray(this.riderVao);
    this.pointCards(this.riderVbo, 0);
    gl.bindVertexArray(null);
    this.emptyVao = gl.createVertexArray()!;
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (options.worker) {
      try {
        this.worker = options.worker();
        this.worker.onmessage = (e: MessageEvent<StageReply>) => this.onStage(e.data);
        this.worker.onerror = () => {
          // A worker that cannot start: stages are built on the page instead.
          this.worker?.terminate();
          this.worker = null;
          if (this.job) this.startJob(this.job.course, this.job.key);
        };
      } catch {
        this.worker = null;
      }
    }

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
    const painted = (px: Uint8Array) => {
      const t = this.texture(
        gl.RGBA8,
        512,
        512,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        px,
        gl.REPEAT,
        gl.LINEAR,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      return t;
    };
    this.meadowTex = painted(bakeMeadow(512));
    this.leavesTex = painted(bakeLeaves(512));
  }

  /** Draws the drawings' sheets and puts them on the GPU: before the ride, not timed. */
  async load(ambiance: Ambiance, season: Season = 'summer', cache: BakeCache | null = null) {
    await this.bakeSheets(ambiance, season, cache);
    this.uploadSheets();
  }

  /** The drawings' sheets: from the browser's cache when it has them, else drawn now. */
  private async bakeSheets(ambiance: Ambiance, season: Season, cache: BakeCache | null) {
    this.season = season;
    this.seasonLooks.clear();
    this.scenerySheet = await bakeScenery(undefined, season, cache, this.detail.style === 'anime');
    this.riderSheet = bakeRiders(shadowFor(LIGHTS[ambiance]));
  }

  private uploadSheets(): void {
    const gl = this.gl;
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
    this.sceneryTex = uploadPages(this.scenerySheet!);
    this.riderTex = uploadPages(this.riderSheet!);
    const tufts = bakeTufts();
    this.tuftCells = {
      grass: tufts.grass,
      tall: tufts.tall,
      stones: tufts.stones,
      scale: this.detail.style === 'anime' ? 2.6 : 1,
    };
    this.birdCells = tufts.birds;
    this.tuftTex = upload(tufts.canvas);
    this.tuftPaintTex = upload(paintTufts());
  }

  /**
   * Everything a ride needs before it starts, behind a loading screen: the drawings (from the
   * browser's cache after the first ride), on the GPU; the first course's stage; the horizon of
   * every region along it; a few frames drawn unseen, so the shaders and textures are warm.
   * After it, nothing is baked or built on a frame: the next courses and horizons are made
   * in the worker or between frames while the current ones are still drawn.
   */
  /** Throws if a program did not compile or link (waits for those still being linked). */
  private checkPrograms(): void {
    for (const l of this.linking) checkLinked(this.gl, l);
    this.linking = [];
  }

  /**
   * Waits, frame by frame, until the driver has linked every program (in the background
   * with KHR_parallel_shader_compile), then checks them. The first ride on a cold shader
   * cache can wait here a while; the browser keeps the compiled programs for the next ones.
   */
  async whenLinked(): Promise<void> {
    const gl = this.gl;
    const ext = this.parallel;
    if (ext)
      while (
        this.linking.some((l) => !gl.getProgramParameter(l.program, ext.COMPLETION_STATUS_KHR)) &&
        !gl.isContextLost()
      )
        await new Promise((r) => setTimeout(r, 50));
    if (gl.isContextLost()) throw new Error('WebGL context lost while linking');
    this.checkPrograms();
  }

  async prepare(o: PrepareOptions): Promise<PrepareReport> {
    const t0 = realNow();
    const budget = o.budgetMs ?? 10_000;
    const steps: Record<string, number> = {};
    const step = async (what: string, label: string, done: number, run: () => unknown) => {
      o.onProgress?.(done, label);
      await nextFrame();
      const s0 = realNow();
      await run();
      steps[what] = realNow() - s0;
    };
    await step('drawings', 'Sharpening the pencils', 0.05, () =>
      this.bakeSheets(o.ambiance, o.season ?? 'summer', o.cache ?? null),
    );
    const cached = !!this.scenerySheet?.cached;
    await step('upload', 'Laying out the paper', 0.4, () => this.uploadSheets());
    // Asked of the worker and awaited: the page stays free to paint the loading screen.
    await step('road', 'Drawing the road', 0.55, () => this.stageNowAsync(o.course));
    await step('horizon', 'Drawing the hills', 0.75, () => {
      this.queuePanoramas(o.course);
      // Each horizon whole, while the budget lasts (keeping a second for what follows).
      while ((this.panoramaQueue.length || this.panoramaJob) && realNow() - t0 < budget - 1000)
        this.stepPanorama(realNow(), Infinity);
    });
    // (compiled in the background since the constructor, while the steps above ran)
    await step('shaders', 'Mixing the paints', 0.85, () => this.whenLinked());
    await step('warm', 'Ready', 0.9, () => {
      for (let i = 0; i < 2; i++) {
        const f = o.warm?.();
        if (!f) break;
        this.draw(f);
        this.sync();
      }
    });
    // A sheet drawn now is stored for the next rides, while the budget allows; else later.
    const store = this.scenerySheet?.store;
    if (store && realNow() - t0 < budget - 2500)
      await step('store', 'Keeping the drawings', 0.95, () => store());
    else if (store) setTimeout(() => void store(), 30_000);
    o.onProgress?.(1, 'Ready');
    return {
      ms: realNow() - t0,
      steps,
      cached,
      deferred: this.panoramaQueue.length + (this.panoramaJob ? 1 : 0),
    };
  }

  setLight(light: Light, key: string): void {
    this.light = light;
    this.lightKey = key;
    // The shadows are built with the solids: a sun that moved builds them again.
    // A sun that moved casts new shadows: the stage is built again (in the worker), the old
    // one drawn meanwhile. The horizons do not depend on the light.
    const { cast, shade } = sunLight(light.sun);
    this.sunDir = cast;
    this.shadeDir = shade;
    this.paletteFor = '';
  }

  setDetail(detail: GlDetail): void {
    const rescale = detail.sceneScale !== this.detail.sceneScale;
    this.detail = detail;
    if (rescale) this.resize(this.width, this.height, this.dpr);
  }

  resize(width: number, height: number, dpr: number): void {
    if (width !== this.width || height !== this.height) this.dropPanoramas();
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
    this.want(f.course);
    this.pump();
    // Only when no stage drawn holds the rider (the first frame, a jump): built on this frame.
    if (!this.holds(this.stage, f)) this.timed('stage (waited)', () => this.stageNow(f.course));
    const stage = this.stage!;
    const course = stage.course;
    const mesh = stage.data.mesh;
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

    this.drawSky(f, course, here, horizon);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const sunny = this.light.sun ? 1 - (here.sunVeil ?? 0) : 0;
    const windNow: [number, number] = here.airless ? [0, 0] : WIND;
    // The towns and rivers in sight (four of each at most), and the cobbles (cities' centres too).
    const places = this.places;
    const seen = (a: number, b: number) => b >= camD - 10 && a <= camD + drawM;
    const towns = places.towns.filter((t) => seen(t.d - t.half, t.d + t.half)).slice(0, 4);
    const rivers = places.rivers.filter((r) => seen(r.d - 600, r.d + 600)).slice(0, 4);
    const townA = new Float32Array(16).fill(-1e9);
    const townB = new Float32Array(16);
    towns.forEach((t, i) => {
      townA.set([t.d - t.half - origin, t.d + t.half - origin, t.front, t.depth], i * 4);
      // (the square's side doubled: a forest or desert village, its pavements beaten earth)
      // (tripled: a desert one, where no leaves fall)
      const earth = t.style === 'adobe' ? 3 : t.style === 'hut' ? 2 : 1;
      townB.set([t.d - origin, t.plazaSide * earth, t.plazaHalf, t.plazaDepth], i * 4);
    });
    const riverA = new Float32Array(16);
    const riverB = new Float32Array(16);
    rivers.forEach((r, i) => {
      riverA.set([r.d - origin, r.half, r.amp, r.wave], i * 4);
      riverB.set([r.phase, r.depth, r.canal ? 1 : 0, r.dry ? 1 : 0], i * 4);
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
      .f('uAnime', this.detail.style === 'anime' ? 1 : 0)
      .f('uLight', ...this.shadeDir)
      .i('uPalette', 0)
      .i('uParams', 1)
      .i('uMeadow', 2)
      .v4('uCobbles', cobbles)
      .v4('uTownA', townA)
      .v4('uTownB', townB)
      .v4('uRiverA', riverA)
      .v4('uRiverB', riverB);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.palette);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.params);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.meadowTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(stage.groundVao);
    const [first, count] = groundRange(mesh, camL - 2, camL + drawM);
    if (count > 0) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);

    // Hedges, roadside and wires: triangles sorted by distance, drawn over a range.
    const solids = stage.solid;
    const t0 = firstPast(solids.ds, camL - 8);
    const t1 = firstPast(solids.ds, camL + drawM);
    if (t1 > t0) {
      project(this.solid.use())
        .f('uDrawM', drawM)
        .f('uLight', ...this.shadeDir)
        .f('uLamps', this.light.lamps ? 1 : 0)
        .f('uAnime', this.detail.style === 'anime' ? 1 : 0)
        .f('uOrigin', course.origin)
        .f('uTime', f.time)
        .f('uWind', ...windNow)
        .i('uPalette', 0)
        .i('uLeaves', 3);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.leavesTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(solids.vao);
      gl.drawElements(gl.TRIANGLES, (t1 - t0) * 3, gl.UNSIGNED_INT, t0 * 12);
    }

    // Their shadows, into the ink layer's third channel (the darkest wins: overlaps darken
    // once); the style pass washes and hatches them. Drawings and riders cover them after.
    const shadows = stage.shadow;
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
        .f('uShadow', sunny * (this.light.lamps ? 0.55 : 1))
        .f('uCanopy', this.detail.style === 'anime' ? 1 : 0)
        .f('uOrigin', course.origin)
        .f('uTime', f.time);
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
    const cards = stage.data.cards;
    const c0 = firstPast(cards.ds, camL + 1);
    const c1 = firstPast(cards.ds, camL + drawM);
    const riders = this.placeRiders(f, course, mesh);
    // In a tunnel the riders are in its gloom, lit by its lamps.
    const tunnel = featureAt(course, f.riderD, ['tunnel']);
    const into = tunnel ? Math.min(f.riderD - tunnel.from, tunnel.to - f.riderD) : 0;
    const riderDim = 1 - 0.62 * smooth01((into - 0.5) / 13.5);
    const haze = rgb(lit(here.haze, this.light));
    const wind = windNow;
    const tint = rgb(this.light.tint);
    const cardUniforms = (p: Program) =>
      project(p.use())
        .f('uHaze', ...haze)
        .f('uDrawM', drawM)
        .f('uTint', ...tint)
        .f('uTintAmount', this.light.tintAmount)
        .f('uTime', f.time)
        .f('uWind', ...wind)
        .f('uAnime', this.detail.style === 'anime' ? 1 : 0)
        .f('uSunSide', this.sunAt[2] >= 0 ? (this.sunAt[0] - 0.5) * 2 : -0.4)
        .f('uDim', 1)
        .i('uTex', 0)
        .i('uLeaves', 3);
    const cardPass = (p: Program) => {
      cardUniforms(p);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.leavesTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sceneryTex);
      if (c1 > c0) {
        gl.bindVertexArray(stage.cardVao);
        this.pointCards(stage.cardVbo, c0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, CARD_ROWS * 2, c1 - c0);
      }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.riderTex);
      gl.bindVertexArray(this.riderVao);
      p.f('uDim', riderDim);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, riders);
      p.f('uDim', 1);
    };
    cardPass(this.card);

    // Pencil tufts: into the ink layer only, hidden by whatever stands in front of them.
    const tufts = stage.data.tufts;
    const u0 = firstPast(tufts.ds, camL + 1.5);
    const u1 = firstPast(tufts.ds, camL + 80);
    // (the anime look paints them in colour, below, instead of the pencil)
    const animeTufts = this.detail.style === 'anime';
    // Birds on the fields, and flying up as the rider comes: pencil too.
    const birds = this.placeBirds(f, stage);
    gl.depthMask(false);
    if (u1 > u0 || birds > 0) {
      gl.drawBuffers([gl.NONE, gl.NONE, C2]);
      gl.colorMask(true, false, false, false);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      cardUniforms(this.tuft);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tuftTex);
      if (u1 > u0 && !animeTufts) {
        this.tuft.f('uInkFade', 22, 75);
        gl.bindVertexArray(stage.tuftVao);
        this.pointCards(stage.tuftVbo, u0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, u1 - u0);
      }
      if (birds > 0) {
        this.tuft.f('uInkFade', 90, 360);
        gl.bindVertexArray(this.birdVao);
        this.pointCards(this.birdVbo, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, birds);
      }
      gl.blendEquation(gl.FUNC_ADD);
      gl.colorMask(true, true, true, true);
    }

    gl.drawBuffers([C0, gl.NONE, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    if (animeTufts && u1 > u0 && this.tuftPaintTex) {
      cardUniforms(this.tuftPaint).f('uGrass', ...rgb(lit(here.verge, this.light)));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tuftPaintTex);
      gl.bindVertexArray(stage.tuftVao);
      this.pointCards(stage.tuftVbo, u0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, u1 - u0);
    }
    cardPass(this.soft);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

    // 2. The style pass, to the canvas (in the anime look, to a picture painted over next).
    const ink = rgb(INK);
    const anime = this.detail.style === 'anime';
    // (the gouache filter is off: the anime look's brushwork is in its painted textures, crisp
    // as a painted background; kept for comparison)
    const painted = anime && !this.skipPaint && this.gouache;
    // (the anime look is drawn to a picture first, then its edges smoothed onto the canvas:
    // the scene has no multisampling, so slanted edges would show as stairs of pixels)
    const smoothed = anime && !painted && this.smoothEdges;
    gl.bindFramebuffer(gl.FRAMEBUFFER, painted || smoothed ? this.paintTarget() : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    (anime ? this.anime : this.style)
      .use()
      .f('uSceneRes', this.sceneW, this.sceneH)
      .f('uOutRes', this.canvas.width, this.canvas.height)
      .f('uDpr', this.dpr)
      .f('uSeed', f.boil)
      .f('uInk', ...ink)
      .f('uStyle', STYLE[0], STYLE[1], STYLE[2], STYLE[3])
      .f('uSunAt', ...this.sunAt)
      .f('uSunLight', ...this.sunLight)
      .f('uTime', f.time)
      .f('uMotes', this.motes ? 1 : 0)
      .f('uHour', ...(this.light.paper ? rgba(this.light.paper) : ([1, 1, 1, 0] as const)))
      .f('uAirless', this.airK)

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

    if (smoothed) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.fxaa.use().f('uRes', this.canvas.width, this.canvas.height).i('uColor', 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.paintTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. Anime look: the picture repainted in gouache, the riders left as drawn.
    if (painted) {
      const { width: cw, height: ch } = this.canvas;
      const tw = Math.max(1, cw >> 1);
      const th = Math.max(1, ch >> 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.tensorFbo);
      gl.viewport(0, 0, tw, th);
      this.tensor.use().f('uSrc', cw, ch).i('uColor', 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.paintTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      this.paint
        .use()
        .f('uRes', cw, ch)
        .f('uDpr', this.dpr)
        .f('uRadius', Math.max(2, (5 * ch) / 1080))
        .f('uTensorRes', tw, th)
        .i('uColor', 0)
        .i('uPaper', 2)
        .i('uTensor', 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.tensorTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** The anime look's intermediate picture, at the canvas's size, made on first need. */
  private paintTarget(): WebGLFramebuffer {
    const gl = this.gl;
    const { width: w, height: h } = this.canvas;
    if (this.paintFbo && this.paintSize === `${w}x${h}`) return this.paintFbo;
    if (this.paintFbo) gl.deleteFramebuffer(this.paintFbo);
    if (this.paintTex) gl.deleteTexture(this.paintTex);
    this.paintTex = this.texture(
      gl.RGBA8,
      w,
      h,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
      gl.CLAMP_TO_EDGE,
      gl.LINEAR,
    );
    if (this.tensorFbo) gl.deleteFramebuffer(this.tensorFbo);
    if (this.tensorTex) gl.deleteTexture(this.tensorTex);
    this.tensorTex = this.texture(
      gl.RGBA8,
      Math.max(1, w >> 1),
      Math.max(1, h >> 1),
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
      gl.CLAMP_TO_EDGE,
      gl.LINEAR,
    );
    this.tensorFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tensorFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tensorTex, 0);
    this.paintFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.paintTex, 0);
    this.paintSize = `${w}x${h}`;
    return this.paintFbo;
  }

  private drawSky(f: GlFrame, course: Course, here: Look, horizon: number): void {
    const gl = this.gl;
    const light = this.light;
    const land = this.seasonal(here.land ?? here);
    const skyCols = light.sky.map((c, i) =>
      land.sky ? mixHex(c, land.sky.colors[i], land.sky.amount) : c,
    );
    const L = (c: string) => rgb(lit(c, light));
    const glow = rgba(light.glow);
    this.sunAt = [light.sun?.x ?? 0, light.sun?.y ?? 0, light.sun ? 0 : -1];
    this.motes = !here.airless && light.clouds < 1.5;
    this.sunLight = rgb(light.sunColor) as [number, number, number];
    const F = focalPx(this.width, this.height);
    // The horizon of this region, baked ahead; the last one stands in until it is ready.
    const pano = this.panoramaSpec(land);
    const ready = this.panoramas.get(pano.key);
    if (ready) this.panoramaShown = ready;
    else if (!this.panoramaShown)
      this.panoramaShown = this.timed('panorama (waited)', () => this.bakePanoramaNow(land));
    else this.queuePanorama(land, true);
    const st = ridgeStyle(land);
    // (the water, or space, closes over the sky or opens over a few seconds, never in one
    // frame; a jump in time, a new ride, snaps it)
    const dt = this.skyAt === null ? 1e9 : f.time - this.skyAt;
    this.skyAt = f.time;
    const ease = (k: number, goal: number) =>
      dt < 0 || dt > 5 ? goal : k + Math.sign(goal - k) * Math.min(Math.abs(goal - k), dt / 2.5);
    this.seaK = ease(this.seaK, land.seabed ? 1 : 0);
    this.airK = ease(this.airK, land.airless ? 1 : 0);
    const seaK = this.seaK;
    const airK = this.airK;
    const clouds = airK + seaK >= 0.5 ? -20 : (land.cloudiness ?? 1) * light.clouds * 0.4;
    const birds =
      airK > 0 || seaK > 0 ? 0 : land.birds === 'soaring' ? 2 : land.birds === 'flock' ? 1 : 0;
    this.sky
      .use()
      .f('uRes', this.width, this.height)
      .f('uHorizon', horizon)
      .f('uFocalPx', F)
      .f('uHeading', headingAt(course, f.riderD))
      .f('uTime', f.time)
      .f('uSky0', ...rgb(skyCols[0]))
      .f('uSky1', ...rgb(skyCols[1]))
      .f('uSky2', ...rgb(skyCols[2]))
      .f('uSkyOwn', skyOwn(light))
      .f('uSun', ...this.sunAt)
      .f('uSunColor', ...rgb(light.sunColor))
      .f('uGlow', ...glow)
      .f('uCloud', ...rgb(light.cloudTint))
      .f('uClouds', clouds)
      .f('uHillFar', ...L(land.hills.far))
      .f('uHillMid', ...L(land.hills.mid))
      .f('uHillNear', ...L(land.hills.near))
      .f('uHillHeight', land.hills.height)
      .f('uSnow', land.hills.snow ? 1 : 0)
      .f('uRidge', st.rough, st.plateau, st.sharp)
      .f('uLayerH', LAYER_H)
      .f('uLayers_on', this.panoramaShown ? 1 : 0)
      .f('uBirds', birds)
      .f('uAnime', this.detail.style === 'anime' ? 1 : 0)
      .f('uAirless', airK)
      .f('uSea', seaK)
      .f('uFarGround', ...L(farGround(land)))
      .f('uHaze', ...L(land.haze))
      .i('uLayers', 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.panoramaShown ?? this.paper);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // --- Horizons ------------------------------------------------------------------------------

  /** Where the horizon of `land` is kept, and its size on this screen. */
  private panoramaSpec(land: Look): { key: string; F: number; panH: number } {
    const F = focalPx(this.width, this.height);
    const panH = this.height * PANORAMA_H * (0.4 + 0.8 * land.hills.height);
    return { key: `${land.key}|${this.season}|${this.width}x${this.height}`, F, panH };
  }

  /** Queues the horizons of every region along `course` not baked yet. */
  private queuePanoramas(course: Course): void {
    for (const look of course.looks.length ? course.looks : [course.look])
      this.queuePanorama(this.seasonal(look.land ?? look), false);
  }

  private queuePanorama(land: Look, first: boolean): void {
    const key = this.panoramaSpec(land).key;
    if (this.panoramas.has(key) || this.panoramaJob?.key === key) return;
    if (this.panoramaQueue.some((l) => this.panoramaSpec(l).key === key)) {
      if (!first) return;
      this.panoramaQueue = this.panoramaQueue.filter((l) => this.panoramaSpec(l).key !== key);
    }
    if (first) this.panoramaQueue.unshift(land);
    else this.panoramaQueue.push(land);
  }

  /** Bakes queued horizons for up to `budgetMs` from `t0`, a step at a time. */
  private stepPanorama(t0: number, budgetMs: number): void {
    while (realNow() - t0 < budgetMs) {
      if (!this.panoramaJob) {
        const land = this.panoramaQueue.shift();
        if (!land) return;
        const { key, F, panH } = this.panoramaSpec(land);
        if (this.panoramas.has(key)) continue;
        const steps = panoramaSteps(land, this.scenerySheet!, F, panH, this.maxTexture, key);
        this.panoramaJob = { key, steps };
      }
      const job = this.panoramaJob;
      if (!job.done) {
        const next = job.steps.next();
        if (next.done) job.done = next.value;
        continue;
      }
      // Its upload: a step of its own.
      this.keepPanorama(job.key, this.uploadPanorama(job.done.canvas));
      this.panoramaJob = null;
    }
  }

  private bakePanoramaNow(land: Look): WebGLTexture {
    const { key } = this.panoramaSpec(land);
    this.queuePanorama(land, true);
    if (this.panoramaJob && this.panoramaJob.key !== key) {
      // Another one half done: finished first (it was wanted too).
      while (this.panoramaJob) this.stepPanorama(realNow(), Infinity);
    }
    while (!this.panoramas.has(key)) this.stepPanorama(realNow(), Infinity);
    return this.panoramas.get(key)!;
  }

  private uploadPanorama(canvas: HTMLCanvasElement): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Keeps a horizon, forgetting the oldest past a few (each is several MB of GPU memory). */
  private keepPanorama(key: string, tex: WebGLTexture): void {
    this.panoramas.set(key, tex);
    for (const [old, t] of this.panoramas) {
      if (this.panoramas.size <= MAX_PANORAMAS) break;
      if (t === this.panoramaShown) continue;
      this.gl.deleteTexture(t);
      this.panoramas.delete(old);
    }
  }

  private dropPanoramas(): void {
    for (const t of this.panoramas.values()) this.gl.deleteTexture(t);
    this.panoramas.clear();
    this.panoramaShown = null;
    this.panoramaJob = null;
  }

  // --- Stages ----------------------------------------------------------------------------------

  /** True when `stage` can draw the frame: the same ride, the rider on its stretch of road. */
  private holds(stage: Stage | null, f: GlFrame): stage is Stage {
    if (!stage || stage.course.id !== f.course.id) return false;
    return f.riderD >= stage.course.origin && f.riderD + STAGE_AHEAD_M <= stage.course.length;
  }

  private stageInput(course: Course): StageInput {
    return {
      course,
      cells: this.scenerySheet!.cells,
      tuftCells: this.tuftCells!,
      prev: this.incoming?.stage.data.places ?? this.stage?.data.places ?? NO_PLACES,
      rich: this.detail.rich,
      sun: this.sunDir,
    };
  }

  /** Asks the worker for the stage of `course` (with this sun and detail), unless it is here. */
  private want(course: Course): void {
    const key = stageKey(course, this.sunDir, this.detail.rich);
    if (this.stage?.key === key || this.incoming?.stage.key === key || this.job) return;
    this.startJob(course, key);
  }

  private startJob(course: Course, key: string): void {
    const id = ++this.jobs;
    this.job = { id, key, course };
    const input = this.stageInput(course);
    if (this.worker) this.worker.postMessage({ id, input } satisfies StageRequest);
    else
      setTimeout(() => {
        if (this.job?.id === id) this.onStage({ id, data: buildStage(input) });
      }, 0);
  }

  private onStage(reply: StageReply): void {
    const job = this.job;
    if (!job || job.id !== reply.id) return;
    this.job = null;
    if (!reply.data) {
      console.error(`stage: ${reply.error}`);
      return;
    }
    for (const [what, ms] of Object.entries(reply.data.ms))
      this.work.push({ what: `worker ${what}`, ms });
    if (this.stage?.key === job.key) return;
    if (this.incoming) this.dropStage(this.incoming.stage);
    this.incoming = this.newStage(job.key, job.course, reply.data);
  }

  /** Uploads part of the incoming stage (a buffer at a time) and a step of a horizon. */
  private pump(budgetMs = 4): void {
    const t0 = realNow();
    const incoming = this.incoming;
    if (incoming) {
      // At least one buffer a frame, more while the budget lasts.
      do incoming.steps.shift()!();
      while (incoming.steps.length && realNow() - t0 < budgetMs);
      if (!incoming.steps.length) this.swapIn();
    }
    this.stepPanorama(t0, budgetMs);
  }

  private swapIn(): void {
    const next = this.incoming!.stage;
    this.incoming = null;
    if (this.stage) this.dropStage(this.stage);
    this.stage = next;
    this.paletteFor = '';
    this.queuePanoramas(next.course);
  }

  /** The stage of `course`, built and uploaded now (before the ride, or when nothing holds). */
  private async stageNowAsync(course: Course): Promise<void> {
    const key = stageKey(course, this.sunDir, this.detail.rich);
    this.want(course);
    // The worker's answer, or the page's own build when there is no worker.
    while (this.job?.key === key) await new Promise((r) => setTimeout(r, 5));
    if (this.incoming?.stage.key !== key && this.stage?.key !== key) {
      this.stageNow(course);
      return;
    }
    const incoming = this.incoming;
    if (incoming?.stage.key === key) {
      while (incoming.steps.length) incoming.steps.shift()!();
      this.swapIn();
    }
  }

  private stageNow(course: Course): void {
    const key = stageKey(course, this.sunDir, this.detail.rich);
    if (this.stage?.key === key) return;
    if (this.incoming?.stage.key !== key) {
      if (this.incoming) this.dropStage(this.incoming.stage);
      const data = buildStage(this.stageInput(course));
      this.incoming = this.newStage(key, course, data);
    }
    const incoming = this.incoming!;
    while (incoming.steps.length) incoming.steps.shift()!();
    this.swapIn();
  }

  /** A stage's GL objects, with the steps that fill them (a buffer or two each). */
  private newStage(
    key: string,
    course: Course,
    data: StageData,
  ): { stage: Stage; steps: (() => void)[] } {
    const gl = this.gl;
    const groundVao = gl.createVertexArray()!;
    const groundVbo = gl.createBuffer()!;
    const groundIbo = gl.createBuffer()!;
    gl.bindVertexArray(groundVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, groundVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, groundIbo);
    for (let a = 0; a < 3; a++) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, GROUND_FLOATS * 4, a * 16);
    }
    gl.bindVertexArray(null);
    const cardVbo = gl.createBuffer()!;
    const cardVao = this.cardVao(cardVbo, this.quadRows);
    const tuftVbo = gl.createBuffer()!;
    const tuftVao = this.cardVao(tuftVbo);
    const solid = solidLayer(gl);
    solid.ds = data.solids.ds;
    const shadow = solidLayer(gl);
    shadow.ds = data.shadows.ds;
    const stage: Stage = {
      key,
      course,
      data,
      groundVao,
      groundVbo,
      groundIbo,
      cardVao,
      cardVbo,
      tuftVao,
      tuftVbo,
      solid,
      shadow,
    };
    const vertices = (vbo: WebGLBuffer, v: Float32Array, empty: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, v.length ? v : new Float32Array(empty), gl.STATIC_DRAW);
    };
    // Index buffers belong to their VAO: bound through it.
    const indices = (vao: WebGLVertexArrayObject, ibo: WebGLBuffer, i: Uint32Array) => {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i.length ? i : new Uint32Array(3), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
    };
    const steps = [
      () => vertices(groundVbo, data.mesh.vertices, GROUND_FLOATS),
      () => indices(groundVao, groundIbo, data.mesh.indices),
      () => vertices(cardVbo, data.cards.data, CARD_FLOATS),
      () => vertices(solid.vbo, data.solids.vertices, SOLID_FLOATS),
      () => indices(solid.vao, solid.ibo, data.solids.indices),
      () => vertices(shadow.vbo, data.shadows.vertices, SOLID_FLOATS),
      () => indices(shadow.vao, shadow.ibo, data.shadows.indices),
      () => vertices(tuftVbo, data.tufts.data, CARD_FLOATS),
    ];
    return { stage, steps };
  }

  private dropStage(s: Stage): void {
    const gl = this.gl;
    for (const b of [s.groundVbo, s.groundIbo, s.cardVbo, s.tuftVbo, s.solid.vbo, s.solid.ibo])
      gl.deleteBuffer(b);
    gl.deleteBuffer(s.shadow.vbo);
    gl.deleteBuffer(s.shadow.ibo);
    for (const v of [s.groundVao, s.cardVao, s.tuftVao, s.solid.vao, s.shadow.vao])
      gl.deleteVertexArray(v);
  }

  /** A VAO for instanced cards: the shared quad, and per-card attributes from `vbo`. */
  private cardVao(vbo: WebGLBuffer, quad = this.quad): WebGLVertexArrayObject {
    const gl = this.gl;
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
    gl.bindVertexArray(null);
    return vao;
  }

  /** Points the instance attributes of a card buffer at its `first` card (no baseInstance in WebGL2). */
  private pointCards(vbo: WebGLBuffer, first: number): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = CARD_FLOATS * 4;
    for (let a = 1; a <= 4; a++)
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, stride, first * stride + (a - 1) * 16);
  }

  /** The birds in sight this frame, as cards in the birds' buffer. Returns how many. */
  private placeBirds(f: GlFrame, stage: Stage): number {
    if (!this.birdCells || !stage.data.flocks.length) return 0;
    const n = flyBirds(
      stage.data.flocks,
      stage.course,
      stage.data.mesh.driftOrigin,
      f.riderD,
      f.time,
      this.birdCells,
      this.scared,
      this.birdData,
      // (painted, they are small: a pencil's V the size of a crow reads as a tick)
      this.detail.style === 'anime' ? 0.5 : 1,
    );
    if (n > 0) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.birdVbo);
      gl.bufferData(gl.ARRAY_BUFFER, this.birdData.subarray(0, n * CARD_FLOATS), gl.DYNAMIC_DRAW);
    }
    return n;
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

  /** A look's greens in the season, as the game's renderer turns them (before the light). */
  private seasonal(base: Look): Look {
    const season = this.season;
    if (season === 'summer') return base;
    const cached = this.seasonLooks.get(base.key);
    if (cached) return cached;
    const l = (c: string, salt = 0) => seasonColour(c, season, salt);
    const look: Look = {
      ...base,
      open: base.open.map(l),
      slopes: base.slopes.map(l),
      rock: base.rock.map(l),
      verge: l(base.verge, 2),
      hedge: base.hedge && l(base.hedge, 1),
      hills: {
        ...base.hills,
        far: l(base.hills.far),
        mid: l(base.hills.mid, 2),
        near: l(base.hills.near, 2),
      },
      rows: base.rows && { ...base.rows, colors: base.rows.colors.map((c) => l(c)) },
    };
    this.seasonLooks.set(base.key, look);
    return look;
  }

  private uploadPalette(looks: Look[]): void {
    const gl = this.gl;
    const light = this.light;
    const n = looks.length;
    const W = PAL.width;
    const px = new Uint8Array(W * n * 4);
    const params = new Float32Array(PARAMS_W * n * 4);
    looks.forEach((raw, row) => {
      const look = this.seasonal(raw);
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
      fill(PAL.bunting, town.bunting, 4);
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
          vergeDryness(look.verge),
          look.furrows ? 1 : 0,
          ['paved', 'track', 'snow', 'slabs'].indexOf(surface),
          (look.ditches ? 1 : 0) + (look.gutter ? 2 : 0),
          Math.min(4, blooms.length),
          look.airless ? 1 : look.seabed ? 2 : 0,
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
    const course = this.stage!.course;
    this.paletteFor = `${course.id}|${course.looks.length}|${this.lightKey}`;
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
