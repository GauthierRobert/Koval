/**
 * The little the renderer needs of WebGPU, kept apart from what it draws: textures that
 * carry their own sampling (as GL's did), mipmaps (WebGPU has no generateMipmap), the
 * programs of gl-wgsl.ts with their uniforms set by name, and their pipelines for each way
 * they are drawn, made once and kept.
 *
 * Uniforms: every draw copies its program's block into the frame's uniform arena (one
 * buffer, a slot of 256 bytes per draw), written to the GPU once before the frame is sent;
 * the bind group points at it with a dynamic offset.
 */
import { WGSL, WgslProgram } from './gl-wgsl';

export type ProgramName = keyof typeof WGSL;

export interface Tex {
  readonly id: number;
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly sampler: GPUSampler;
  readonly width: number;
  readonly height: number;
}

export interface TexOptions {
  width: number;
  height: number;
  format?: GPUTextureFormat;
  /** Layers of a texture array (sampled as one); 0: a plain 2D texture. */
  layers?: number;
  filter?: GPUFilterMode;
  wrapU?: GPUAddressMode;
  wrapV?: GPUAddressMode;
  mips?: boolean;
  /** Drawn into (a render target). */
  target?: boolean;
}

// The WebGPU flag values (the spec's), here because neither TypeScript's DOM lib nor the
// test runner's DOM defines the namespaces.
export const BUF = { COPY_SRC: 0x4, COPY_DST: 0x8, INDEX: 0x10, VERTEX: 0x20, UNIFORM: 0x40 };
export const TEXU = { COPY_SRC: 0x1, COPY_DST: 0x2, TEXTURE_BINDING: 0x4, RENDER_ATTACHMENT: 0x10 };
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2 };
const COLOR_ALL = 0xf;

let nextId = 1;

const ALIGN = 256;

/** How a program is drawn: what it draws into and how. */
export interface DrawState {
  /** Formats of the colour targets. */
  targets: GPUTextureFormat[];
  /** Write mask per target (GPUColorWrite bits), default all. */
  masks?: number[];
  blend?: 'max' | 'alpha';
  /** The pass's depth: undefined, none; else whether this draw tests and writes it. */
  depth?: { test: boolean; write: boolean; bias?: [number, number] };
  strip?: boolean;
  vertex?: 'ground' | 'solid' | 'card' | 'none';
  /** Drawn to the canvas: clip y and gl_FragCoord kept the right way up (see convert.mjs). */
  toCanvas?: boolean;
}

export const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';

/** Vertex layouts, in floats: ground and solid vertices are vec4s, cards a quad and an instance. */
export interface VertexStrides {
  ground: number;
  solid: number;
  card: number;
}

export class Gpu {
  private readonly samplers = new Map<string, GPUSampler>();
  private readonly mipPipelines = new Map<string, GPURenderPipeline>();
  private mipSampler: GPUSampler;

  constructor(
    readonly device: GPUDevice,
    readonly canvasFormat: GPUTextureFormat,
  ) {
    this.mipSampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }

  sampler(filter: GPUFilterMode, wrapU: GPUAddressMode, wrapV: GPUAddressMode, mips: boolean) {
    const key = `${filter}|${wrapU}|${wrapV}|${mips}`;
    let s = this.samplers.get(key);
    if (!s) {
      s = this.device.createSampler({
        minFilter: filter,
        magFilter: filter,
        mipmapFilter: mips ? 'linear' : 'nearest',
        addressModeU: wrapU,
        addressModeV: wrapV,
        maxAnisotropy: 1,
      });
      this.samplers.set(key, s);
    }
    return s;
  }

  texture(o: TexOptions): Tex {
    const format = o.format ?? 'rgba8unorm';
    const layers = o.layers ?? 0;
    const levels = o.mips ? Math.floor(Math.log2(Math.max(o.width, o.height))) + 1 : 1;
    const texture = this.device.createTexture({
      size: [o.width, o.height, Math.max(1, layers)],
      format,
      mipLevelCount: levels,
      usage:
        TEXU.TEXTURE_BINDING |
        TEXU.COPY_DST |
        (o.target || o.mips || format === 'rgba8unorm' ? TEXU.RENDER_ATTACHMENT : 0) |
        (o.target ? TEXU.COPY_SRC : 0),
    });
    const filter = o.filter ?? 'linear';
    return {
      id: nextId++,
      texture,
      view: texture.createView({ dimension: layers ? '2d-array' : '2d' }),
      sampler: this.sampler(
        filter,
        o.wrapU ?? 'clamp-to-edge',
        o.wrapV ?? o.wrapU ?? 'clamp-to-edge',
        !!o.mips,
      ),
      width: o.width,
      height: o.height,
    };
  }

  /** Pixels into level 0 (of one layer). */
  write(t: Tex, data: ArrayBufferView, bytesPerPixel = 4, layer = 0): void {
    this.device.queue.writeTexture(
      { texture: t.texture, origin: [0, 0, layer] },
      data as ArrayBufferView<ArrayBuffer>,
      { bytesPerRow: t.width * bytesPerPixel, rowsPerImage: t.height },
      [t.width, t.height, 1],
    );
  }

  /** A picture (a canvas, a bitmap) into level 0 of a layer, its alpha left as it is. */
  copy(t: Tex, source: GPUCopyExternalImageSource, layer = 0, width = t.width, height = t.height) {
    this.device.queue.copyExternalImageToTexture(
      { source },
      { texture: t.texture, origin: [0, 0, layer], premultipliedAlpha: false },
      [width, height, 1],
    );
  }

  /** Fills every level below the first from the one above it (a box filter, as GL's). */
  mipmaps(t: Tex): void {
    const tex = t.texture;
    if (tex.mipLevelCount < 2) return;
    const layers = tex.dimension === '2d' ? tex.depthOrArrayLayers : 1;
    const key = tex.format;
    let pipe = this.mipPipelines.get(key);
    const device = this.device;
    if (!pipe) {
      const module = device.createShaderModule({
        code: `
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return O(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0), p);
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(i: O) -> @location(0) vec4f { return textureSampleLevel(src, smp, i.uv, 0.0); }`,
      });
      pipe = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: tex.format }] },
        primitive: { topology: 'triangle-list' },
      });
      this.mipPipelines.set(key, pipe);
    }
    const enc = device.createCommandEncoder();
    for (let layer = 0; layer < layers; layer++)
      for (let level = 1; level < tex.mipLevelCount; level++) {
        const src = tex.createView({
          dimension: '2d',
          baseMipLevel: level - 1,
          mipLevelCount: 1,
          baseArrayLayer: layer,
          arrayLayerCount: 1,
        });
        const dst = tex.createView({
          dimension: '2d',
          baseMipLevel: level,
          mipLevelCount: 1,
          baseArrayLayer: layer,
          arrayLayerCount: 1,
        });
        const bg = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: src },
            { binding: 1, resource: this.mipSampler },
          ],
        });
        const pass = enc.beginRenderPass({
          colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(pipe);
        pass.setBindGroup(0, bg);
        pass.draw(3);
        pass.end();
      }
    device.queue.submit([enc.finish()]);
  }

  buffer(data: ArrayBufferView, usage: GPUBufferUsageFlags): GPUBuffer {
    const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
    const b = this.device.createBuffer({ size, usage: usage | BUF.COPY_DST });
    if (data.byteLength)
      this.device.queue.writeBuffer(
        b,
        0,
        new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength),
      );
    return b;
  }
}

/** The uniform arena of a frame: a slot per draw (a frame makes a few dozen draws). */
export class UniformArena {
  private readonly cpu = new Uint8Array(256 * 1024);
  private used = 0;
  readonly buffer: GPUBuffer;
  /** Kept for the bind groups made on it (one buffer for the renderer's life). */
  readonly generation = 0;

  constructor(private readonly device: GPUDevice) {
    this.buffer = device.createBuffer({
      size: this.cpu.byteLength,
      usage: BUF.UNIFORM | BUF.COPY_DST,
    });
  }

  /** Copies a block in; returns its offset. */
  push(block: Uint8Array): number {
    const at = this.used;
    const end = at + Math.ceil(block.byteLength / ALIGN) * ALIGN;
    if (end > this.cpu.byteLength) throw new Error('uniform arena full: too many draws in a frame');
    this.cpu.set(block, at);
    this.used = end;
    return at;
  }

  /** Before the frame is sent: its blocks to the GPU, the arena empty for the next. */
  flush(): void {
    if (this.used) this.device.queue.writeBuffer(this.buffer, 0, this.cpu, 0, this.used);
    this.used = 0;
  }
}

/**
 * A program of gl-wgsl.ts: its uniforms set by name into its block (as GL's uniform calls),
 * its textures bound by name, its pipelines made per draw state.
 */
export class Program {
  readonly spec: WgslProgram;
  private readonly block: ArrayBuffer;
  private readonly bytes: Uint8Array;
  private readonly f32: Float32Array;
  private readonly i32: Int32Array;
  private readonly tex = new Map<string, Tex>();
  private readonly pipelines = new Map<string, GPURenderPipeline>();
  private readonly groups = new Map<string, GPUBindGroup>();
  private groupGen = -1;
  private vs: GPUShaderModule | null = null;
  private fs: GPUShaderModule | null = null;
  readonly layout: GPUBindGroupLayout;
  private readonly pipelineLayout: GPUPipelineLayout;

  constructor(
    private readonly gpu: Gpu,
    readonly name: ProgramName,
    private readonly strides: VertexStrides,
  ) {
    this.spec = WGSL[name];
    this.block = new ArrayBuffer(Math.max(16, this.spec.ubo));
    this.bytes = new Uint8Array(this.block);
    this.f32 = new Float32Array(this.block);
    this.i32 = new Int32Array(this.block);
    const vis = (t: { vertex: boolean; fragment: boolean }) =>
      (t.vertex ? STAGE.VERTEX : 0) | (t.fragment || !t.vertex ? STAGE.FRAGMENT : 0);
    const entries: GPUBindGroupLayoutEntry[] = [
      {
        binding: 0,
        visibility: STAGE.VERTEX | STAGE.FRAGMENT,
        buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: this.block.byteLength },
      },
    ];
    for (const t of this.spec.textures) {
      entries.push({
        binding: t.binding,
        visibility: vis(t),
        texture: {
          sampleType: t.filterable ? 'float' : 'unfilterable-float',
          viewDimension: t.dim,
        },
      });
      if (t.sampler >= 0)
        entries.push({
          binding: t.sampler,
          visibility: vis(t),
          sampler: { type: t.filterable ? 'filtering' : 'non-filtering' },
        });
    }
    this.layout = gpu.device.createBindGroupLayout({ entries, label: name });
    this.pipelineLayout = gpu.device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
  }

  private modules(): [GPUShaderModule, GPUShaderModule] {
    if (!this.vs || !this.fs) {
      const d = this.gpu.device;
      this.vs = d.createShaderModule({ code: this.spec.vs, label: `${this.name} vs` });
      this.fs = d.createShaderModule({ code: this.spec.fs, label: `${this.name} fs` });
    }
    return [this.vs, this.fs];
  }

  /** Sets a float uniform (1 to 4 components). Unknown names are ignored, as GL's. */
  f(name: string, ...v: number[]): this {
    const u = this.spec.uniforms[name];
    if (!u) return this;
    const at = u[0] >> 2;
    for (let i = 0; i < Math.min(v.length, u[2]); i++) {
      if (u[1] === 'f') this.f32[at + i] = v[i];
      else this.i32[at + i] = v[i];
    }
    return this;
  }

  /** An array of vec4s. */
  v4(name: string, v: Float32Array): this {
    const u = this.spec.uniforms[name];
    if (!u) return this;
    const stride = (u[4] || 16) >> 2;
    const n = Math.min(u[3] || 1, Math.floor(v.length / 4));
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 4; c++) this.f32[(u[0] >> 2) + i * stride + c] = v[i * 4 + c];
    return this;
  }

  /** Binds a texture (with its own sampling) by the shader's name for it. */
  t(name: string, tex: Tex | null): this {
    if (tex) this.tex.set(name, tex);
    return this;
  }

  pipeline(s: DrawState): GPURenderPipeline {
    const key = JSON.stringify(s);
    let p = this.pipelines.get(key);
    if (!p) {
      p = this.gpu.device.createRenderPipeline(this.describe(s));
      this.pipelines.set(key, p);
    }
    return p;
  }

  /** Makes the pipeline for `s` ahead, off the page's thread (the driver compiles it). */
  async prepare(s: DrawState): Promise<void> {
    const key = JSON.stringify(s);
    if (this.pipelines.has(key)) return;
    const p = await this.gpu.device.createRenderPipelineAsync(this.describe(s));
    if (!this.pipelines.has(key)) this.pipelines.set(key, p);
  }

  private describe(s: DrawState): GPURenderPipelineDescriptor {
    const [vs, fs] = this.modules();
    const outputs = this.spec.outputs;
    const targets: GPUColorTargetState[] = s.targets.map((format, i) => {
      const written = outputs.includes(i);
      const mask = written ? (s.masks?.[i] ?? COLOR_ALL) : 0;
      const blend: GPUBlendState | undefined =
        mask === 0 || !s.blend
          ? undefined
          : s.blend === 'max'
            ? {
                color: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
                alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
              }
            : {
                color: {
                  operation: 'add',
                  srcFactor: 'src-alpha',
                  dstFactor: 'one-minus-src-alpha',
                },
                alpha: { operation: 'add', srcFactor: 'zero', dstFactor: 'one' },
              };
      return { format, writeMask: mask, blend };
    });
    const f4 = (location: number, offset: number): GPUVertexAttribute => ({
      shaderLocation: location,
      offset,
      format: 'float32x4',
    });
    let buffers: GPUVertexBufferLayout[] = [];
    if (s.vertex === 'ground')
      buffers = [
        { arrayStride: this.strides.ground * 4, attributes: [0, 1, 2].map((a) => f4(a, a * 16)) },
      ];
    else if (s.vertex === 'solid')
      buffers = [
        { arrayStride: this.strides.solid * 4, attributes: [0, 1, 2, 3].map((a) => f4(a, a * 16)) },
      ];
    else if (s.vertex === 'card')
      buffers = [
        { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
        {
          arrayStride: this.strides.card * 4,
          stepMode: 'instance',
          attributes: [1, 2, 3, 4].map((a) => f4(a, (a - 1) * 16)),
        },
      ];
    return {
      label: this.name,
      layout: this.pipelineLayout,
      vertex: { module: vs, entryPoint: 'main', buffers },
      fragment: { module: fs, entryPoint: 'main', targets },
      primitive: { topology: s.strip ? 'triangle-strip' : 'triangle-list', cullMode: 'none' },
      depthStencil: s.depth
        ? {
            format: DEPTH_FORMAT,
            depthWriteEnabled: s.depth.write,
            depthCompare: s.depth.test ? 'less-equal' : 'always',
            depthBias: s.depth.bias?.[0] ?? 0,
            depthBiasSlopeScale: s.depth.bias?.[1] ?? 0,
          }
        : undefined,
    };
  }

  /**
   * Sets this program up on `pass` for a draw: the pipeline for `s`, its uniforms (a slot of
   * the arena) and its textures.
   */
  bind(pass: GPURenderPassEncoder, arena: UniformArena, s: DrawState, targetHeight: number) {
    this.f('uKovFlipVS', s.toCanvas ? 1 : -1);
    if (s.toCanvas) this.f('uKovFlipFS', targetHeight, -1);
    else this.f('uKovFlipFS', 0, 1);
    pass.setPipeline(this.pipeline(s));
    const offset = arena.push(this.bytes);
    if (this.groupGen !== arena.generation) {
      this.groups.clear();
      this.groupGen = arena.generation;
    }
    let key = '';
    for (const t of this.spec.textures) key += `${this.tex.get(t.name)?.id ?? 0},`;
    let g = this.groups.get(key);
    if (!g) {
      const entries: GPUBindGroupEntry[] = [
        { binding: 0, resource: { buffer: arena.buffer, size: this.block.byteLength } },
      ];
      for (const t of this.spec.textures) {
        const tex = this.tex.get(t.name);
        if (!tex) throw new Error(`${this.name}: no texture for ${t.name}`);
        entries.push({ binding: t.binding, resource: tex.view });
        if (t.sampler >= 0)
          entries.push({
            binding: t.sampler,
            resource: t.filterable
              ? tex.sampler
              : this.gpu.sampler('nearest', 'clamp-to-edge', 'clamp-to-edge', false),
          });
      }
      g = this.gpu.device.createBindGroup({ layout: this.layout, entries, label: this.name });
      // (bind groups hold their textures: kept for the few sets a program is drawn with)
      if (this.groups.size > 32) this.groups.clear();
      this.groups.set(key, g);
    }
    pass.setBindGroup(0, g, [offset]);
  }

  /** Forgets the bind groups holding `tex` (it is being destroyed). */
  forget(): void {
    this.groups.clear();
  }
}
