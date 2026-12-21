// Translates every program of the grandma game's renderer from GLSL (gl/gl-shaders.ts, the
// source) to WGSL for WebGPU, and writes gl/gl-wgsl.ts (generated, committed: CI has no naga).
//
//   GLSL ES 300 -> Vulkan GLSL 450 (the uniforms of both stages in one block, textures and
//   samplers split, varyings matched by location, the clip space of WebGPU) -> WGSL (naga-cli:
//   `cargo install naga-cli`).
//
// Every program gets two more uniforms, set by the renderer:
// - uKovFlipVS: the vertex shader's clip y is multiplied by it. -1 when drawing into a
//   texture: WebGPU's rows go down where GL's go up, and flipping y keeps every texture the
//   same, row for row, as GL made it (the shaders sample them with GL's coordinates). +1 when
//   drawing to the canvas, which shows the picture the right way up;
// - uKovFlipFS: gl_FragCoord.y is read as x + y * FragCoord.y: (0, 1) into a texture (the
//   same as GL's, rows flipped above), (height, -1) to the canvas.
// The depth is moved from GL's -1..1 to WebGPU's 0..1.
//
// Usage (from frontend/): node scripts/wgsl/convert.mjs           writes gl/gl-wgsl.ts
//                         node scripts/wgsl/convert.mjs --check   fails if it is out of date
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sourceHash } from './hash.mjs';

const fe = process.cwd();
const GL = path.join(fe, 'src/app/components/pages/live-session/grandma-game/gl');
const OUT = path.join(GL, 'gl-wgsl.ts');
const tmp = mkdtempSync(path.join(tmpdir(), 'wgsl-'));
const req = createRequire(path.join(fe, 'package.json'));
const esbuild = req('esbuild');
const r = await esbuild.build({
  entryPoints: [path.join(GL, 'gl-shaders.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  loader: { '.svg': 'text' },
});
const modPath = path.join(tmp, 'shaders.mjs');
writeFileSync(modPath, r.outputFiles[0].text);
const S = await import('file://' + modPath.replace(/\\/g, '/'));

/** The renderer's programs: vertex and fragment stage of each. */
export const PROGRAMS = {
  ground: ['GROUND_VS', 'GROUND_FS'],
  card: ['CARD_VS', 'CARD_FS'],
  soft: ['CARD_VS', 'CARD_SOFT_FS'],
  sky: ['FULLSCREEN_VS', 'SKY_FS'],
  style: ['FULLSCREEN_VS', 'STYLE_FS'],
  anime: ['FULLSCREEN_VS', 'ANIME_STYLE_FS'],
  fxaa: ['FULLSCREEN_VS', 'FXAA_FS'],
  paint: ['FULLSCREEN_VS', 'PAINT_FS'],
  tensor: ['FULLSCREEN_VS', 'TENSOR_FS'],
  solid: ['SOLID_VS', 'SOLID_FS'],
  shadow: ['SOLID_VS', 'SHADOW_FS'],
  tuft: ['CARD_VS', 'TUFT_FS'],
  tuftPaint: ['CARD_VS', 'TUFT_PAINT_FS'],
};

const UNI = /^[ \t]*uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(\w+)\s+([\w\s,[\]]+?)\s*;.*$/gm;
function uniforms(src) {
  const list = [];
  for (const m of src.matchAll(UNI))
    for (const n of m[2].split(',').map((x) => x.trim()))
      list.push({ type: m[1], decl: n, name: n.replace(/\[.*$/, '') });
  return list;
}

function toVulkan(vsSrc, fsSrc) {
  const all = [...uniforms(vsSrc), ...uniforms(fsSrc)];
  const seen = new Set();
  const block = [];
  const samplers = [];
  const stype = {};
  for (const u of all) {
    if (seen.has(u.name)) continue;
    seen.add(u.name);
    if (u.type.startsWith('sampler')) {
      samplers.push(u.name);
      stype[u.name] = u.type;
    } else block.push(u);
  }
  block.push({ type: 'float', decl: 'uKovFlipVS', name: 'uKovFlipVS' });
  block.push({ type: 'vec2', decl: 'uKovFlipFS', name: 'uKovFlipFS' });
  const varyings = [];
  for (const m of vsSrc.matchAll(/^[ \t]*(flat\s+|smooth\s+)?out\s+(?:highp\s+)?(\w+)\s+(\w+)\s*;/gm))
    varyings.push(m[3]);
  const header = () => {
    let d = '#version 450\n';
    d += `layout(set = 0, binding = 0) uniform U {\n${block.map((u) => `  ${u.type} ${u.decl};`).join('\n')}\n};\n`;
    samplers.forEach((n, i) => {
      d += `layout(set = 0, binding = ${1 + 2 * i}) uniform ${stype[n].replace('sampler', 'texture')} ${n}_t;\n`;
      d += `layout(set = 0, binding = ${2 + 2 * i}) uniform sampler ${n}_s;\n`;
    });
    return d;
  };
  const fix = (src, stage) => {
    let s = src
      .replace(/\r\n/g, '\n')
      .replace(/#version 300 es\n/, '')
      .replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');
    s = s.replace(UNI, '');
    s = s.replace(/\b(highp|mediump|lowp)\s+/g, '');
    s = s.replace(/\bgl_VertexID\b/g, 'gl_VertexIndex').replace(/\bgl_InstanceID\b/g, 'gl_InstanceIndex');
    const io = stage === 'vert' ? 'out' : 'in';
    s = s.replace(
      new RegExp(`^([ \\t]*)(flat\\s+|smooth\\s+)?${io}\\s+(\\w+)\\s+(\\w+)\\s*;`, 'gm'),
      (all, ind, q, t, n) => {
        const loc = varyings.indexOf(n);
        if (loc < 0) return all;
        return `${ind}layout(location = ${loc}) ${q ?? ''}${io} ${t} ${n};`;
      },
    );
    if (stage === 'frag') {
      s = s.replace(/^([ \t]*)out\s+(\w+)\s+(\w+)\s*;/gm, '$1layout(location = 0) out $2 $3;');
      s = s.replace(
        /\bgl_FragCoord\b/g,
        'vec4(gl_FragCoord.x, uKovFlipFS.x + uKovFlipFS.y * gl_FragCoord.y, gl_FragCoord.zw)',
      );
    }
    for (const n of samplers)
      s = s.replace(
        new RegExp(
          `\\b(texelFetch|textureLod|textureGrad|texture|textureSize|textureOffset|textureLodOffset|texelFetchOffset)\\(\\s*${n}\\b`,
          'g',
        ),
        `$1(${stype[n]}(${n}_t, ${n}_s)`,
      );
    if (stage === 'vert') {
      if (!/\bvoid\s+main\s*\(\s*\)/.test(s)) throw new Error('no main');
      s = s.replace(/\bvoid\s+main\s*\(\s*\)/, 'void kovMain()');
      s += `\nvoid main() {\n  kovMain();\n  gl_Position.y *= uKovFlipVS;\n  gl_Position.z = (gl_Position.z + gl_Position.w) * 0.5;\n}\n`;
    }
    return header() + s;
  };
  const outputs = [...fsSrc.matchAll(/layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*out\b/g)].map((m) =>
    Number(m[1]),
  );
  return {
    vert: fix(vsSrc, 'vert'),
    frag: fix(fsSrc, 'frag'),
    samplers,
    stype,
    outputs: outputs.length ? outputs : [0],
  };
}

function naga(src, stage, name) {
  const file = path.join(tmp, `${name}.${stage}`);
  writeFileSync(file, src);
  const out = `${file}.wgsl`;
  try {
    execFileSync('naga', ['--input-kind', 'glsl', '--shader-stage', stage, file, out], {
      stdio: 'pipe',
    });
  } catch (e) {
    const msg = String(e.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    throw new Error(`${name} (${stage}): ${msg}`);
  }
  return readFileSync(out, 'utf8');
}

/** Size and alignment of a WGSL type in a uniform buffer. */
function typeLayout(t) {
  t = t.trim();
  const scalar = { f32: 4, i32: 4, u32: 4 };
  if (scalar[t]) return { size: 4, align: 4, kind: t === 'f32' ? 'f' : 'i', n: 1 };
  let m = t.match(/^vec([234])<(f32|i32|u32)>$/);
  if (m) {
    const n = Number(m[1]);
    return { size: 4 * n, align: n === 2 ? 8 : 16, kind: m[2] === 'f32' ? 'f' : 'i', n };
  }
  m = t.match(/^array<(.+),\s*(\d+)>$/);
  if (m) {
    const el = typeLayout(m[1]);
    const stride = Math.ceil(el.size / el.align) * el.align;
    return { size: stride * Number(m[2]), align: Math.max(16, el.align), kind: el.kind, n: el.n, count: Number(m[2]), stride };
  }
  throw new Error(`type ${t}`);
}

/** The offsets of the uniform struct `U` in a WGSL module. */
function uniformLayout(wgsl) {
  const m = wgsl.match(/struct U \{([\s\S]*?)\n\}/);
  if (!m) return { size: 16, fields: {} };
  const fields = {};
  let at = 0;
  let maxAlign = 16;
  for (const line of m[1].split('\n')) {
    const f = line.trim().replace(/,$/, '');
    if (!f) continue;
    const mm = f.match(/^((?:@\w+\(\d+\)\s*)*)(\w+)\s*:\s*(.+)$/);
    if (!mm) throw new Error(`field ${f}`);
    const lay = typeLayout(mm[3]);
    let align = lay.align;
    let size = lay.size;
    const a = mm[1].match(/@align\((\d+)\)/);
    const z = mm[1].match(/@size\((\d+)\)/);
    if (a) align = Number(a[1]);
    if (z) size = Number(z[1]);
    at = Math.ceil(at / align) * align;
    // (naga adds a _ to a name ending in a digit: uSky0 -> uSky0_; kept under GLSL's name)
    const name = /\d_$/.test(mm[2]) ? mm[2].slice(0, -1) : mm[2];
    fields[name] = [at, lay.kind, lay.n, lay.count ?? 0, lay.stride ?? 0];
    at += size;
    maxAlign = Math.max(maxAlign, align);
  }
  return { size: Math.ceil(at / maxAlign) * maxAlign, fields };
}

/** Strips the indentation (it is a third of the text). */
const compact = (wgsl) =>
  wgsl
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

const programs = {};
const glsl = [];
for (const [name, [vsName, fsName]] of Object.entries(PROGRAMS)) {
  const vs = S[vsName];
  const fs = S[fsName];
  if (!vs || !fs) throw new Error(`missing ${vsName} or ${fsName}`);
  glsl.push(vs, fs);
  const v = toVulkan(vs, fs);
  const vw = naga(v.vert, 'vert', name);
  const fw = naga(v.frag, 'frag', name);
  // (fwidth in a branch: allowed in GLSL, refused by WGSL's uniformity analysis)
  const fwDiag = 'diagnostic(off, derivative_uniformity);\n';
  const layout = uniformLayout(fw.includes('struct U {') ? fw : vw);
  const lv = uniformLayout(vw);
  for (const [k, f] of Object.entries(lv.fields))
    if (layout.fields[k] && layout.fields[k][0] !== f[0]) throw new Error(`${name}: ${k} laid out differently`);
  const textures = v.samplers.map((n, i) => {
    const used = (w) => new RegExp(`\\b${n}_t\\b`).test(w.replace(/var\s+\w+_t\s*:/g, ''));
    const sampled = (w) => new RegExp(`textureSample\\w*\\(${n}_t\\b`).test(w);
    const sampler = (w) => new RegExp(`var ${n}_s\\s*:`).test(w);
    return {
      name: n,
      binding: 1 + 2 * i,
      sampler: sampler(vw) || sampler(fw) ? 2 + 2 * i : -1,
      dim: v.stype[n] === 'sampler2DArray' ? '2d-array' : '2d',
      filterable: sampled(vw) || sampled(fw),
      vertex: used(vw),
      fragment: used(fw),
    };
  });
  programs[name] = {
    vs: compact(vw),
    fs: fwDiag + compact(fw),
    ubo: layout.size,
    uniforms: layout.fields,
    textures,
    outputs: v.outputs,
  };
}

const hash = sourceHash(...glsl);
const ts = `// Generated by scripts/wgsl/convert.mjs from gl-shaders.ts (the source): do not edit.
// After changing a shader there, run \`node scripts/wgsl/convert.mjs\` (needs naga-cli).
// prettier-ignore
export const WGSL_SOURCE_HASH = '${hash}';

/** Each program's GLSL stages in gl-shaders.ts, in the order they were hashed. */
// prettier-ignore
export const WGSL_SOURCES = ${JSON.stringify(PROGRAMS)};

/** A uniform: byte offset, kind (f float, i int), components, array length (0: none), array stride. */
export type WgslUniform = [number, 'f' | 'i', number, number, number];

export interface WgslTexture {
  name: string;
  binding: number;
  /** Its sampler's binding, -1 when the shader only loads texels. */
  sampler: number;
  dim: '2d' | '2d-array';
  /** Sampled with filtering (else only loaded: an unfilterable float texture may be bound). */
  filterable: boolean;
  vertex: boolean;
  fragment: boolean;
}

export interface WgslProgram {
  vs: string;
  fs: string;
  /** Size of the uniform block, bytes. */
  ubo: number;
  uniforms: Record<string, WgslUniform>;
  textures: WgslTexture[];
  /** The colour targets the fragment stage writes. */
  outputs: number[];
}

// prettier-ignore
export const WGSL: Record<${Object.keys(programs).map((k) => `'${k}'`).join(' | ')}, WgslProgram> = ${JSON.stringify(programs, null, 0)};
`;

if (process.argv.includes('--check')) {
  const now = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n');
  if (now !== ts) {
    console.error('gl/gl-wgsl.ts is out of date: run node scripts/wgsl/convert.mjs');
    process.exit(1);
  }
  console.log('gl/gl-wgsl.ts is up to date');
} else {
  mkdirSync(GL, { recursive: true });
  writeFileSync(OUT, ts);
  console.log(`wrote ${path.relative(fe, OUT)}: ${Object.keys(programs).length} programs, ${Math.round(ts.length / 1024)} KB, hash ${hash}`);
}
