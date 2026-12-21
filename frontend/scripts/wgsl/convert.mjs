// Translates every program of the grandma game's GL renderer to WGSL, for the WebGPU migration:
// GLSL ES 300 -> Vulkan GLSL 450 (uniforms in one block per program, split samplers, varyings
// by location) -> WGSL with naga-cli (`cargo install naga-cli`). Reports what fails.
// Usage (from frontend/): node scripts/wgsl/convert.mjs "$(pwd)" <outDir>
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const fe = process.argv[2], out = process.argv[3];
mkdirSync(out, { recursive: true });
const req = createRequire(fe + '/package.json');
const esbuild = req('esbuild');
const r = await esbuild.build({
  entryPoints: [fe + '/src/app/components/pages/live-session/grandma-game/gl/gl-shaders.ts'],
  bundle: true, write: false, format: 'esm', platform: 'node', loader: { '.svg': 'text' },
});
const modPath = path.join(out, 'shaders.mjs');
writeFileSync(modPath, r.outputFiles[0].text);
const S = await import('file://' + modPath.replace(/\\/g, '/'));
const PROGRAMS = {
  ground: ['GROUND_VS', 'GROUND_FS'], card: ['CARD_VS', 'CARD_FS'], soft: ['CARD_VS', 'CARD_SOFT_FS'],
  sky: ['FULLSCREEN_VS', 'SKY_FS'], style: ['FULLSCREEN_VS', 'STYLE_FS'], anime: ['FULLSCREEN_VS', 'ANIME_STYLE_FS'],
  fxaa: ['FULLSCREEN_VS', 'FXAA_FS'], paint: ['FULLSCREEN_VS', 'PAINT_FS'], tensor: ['FULLSCREEN_VS', 'TENSOR_FS'],
  solid: ['SOLID_VS', 'SOLID_FS'], shadow: ['SOLID_VS', 'SHADOW_FS'], tuft: ['CARD_VS', 'TUFT_FS'], tuftPaint: ['CARD_VS', 'TUFT_PAINT_FS'],
};
const UNI = /^[ \t]*uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(\w+)\s+([\w\s,\[\]]+?)\s*;.*$/gm;
function uniforms(src) {
  const list = [];
  for (const m of src.matchAll(UNI))
    for (const n of m[2].split(',').map((x) => x.trim())) list.push({ type: m[1], decl: n, name: n.replace(/\[.*$/, '') });
  return list;
}
function convert(name, vsSrc, fsSrc) {
  const all = [...uniforms(vsSrc), ...uniforms(fsSrc)];
  const seen = new Set(), block = [], samplers = [], stype = {};
  for (const u of all) {
    if (seen.has(u.name)) continue; seen.add(u.name);
    if (u.type.startsWith('sampler')) { samplers.push(u.name); stype[u.name] = u.type; } else block.push(u);
  }
  const varyings = [];
  for (const m of vsSrc.matchAll(/^[ \t]*(flat\s+|smooth\s+)?out\s+(?:highp\s+)?(\w+)\s+(\w+)\s*;/gm)) varyings.push(m[3]);
  const header = (stage) => {
    let d = '#version 450\n';
    if (block.length) d += `layout(set = 0, binding = 0) uniform U {\n${block.map((u) => `  ${u.type} ${u.decl};`).join('\n')}\n};\n`;
    samplers.forEach((n, i) => { d += `layout(set = 0, binding = ${1 + 2 * i}) uniform ${stype[n].replace("sampler", "texture")} ${n}_t;\nlayout(set = 0, binding = ${2 + 2 * i}) uniform sampler ${n}_s;\n`; });
    return d;
  };
  const fix = (src, stage) => {
    let s = src.replace(/\r\n/g, '\n').replace(/#version 300 es\n/, '').replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');
    s = s.replace(UNI, '');
    s = s.replace(/\b(highp|mediump|lowp)\s+/g, '');
    s = s.replace(/\bgl_VertexID\b/g, 'gl_VertexIndex').replace(/\bgl_InstanceID\b/g, 'gl_InstanceIndex');
    const io = stage === 'vert' ? 'out' : 'in';
    s = s.replace(new RegExp(`^([ \\t]*)(flat\\s+|smooth\\s+)?${io}\\s+(\\w+)\\s+(\\w+)\\s*;`, 'gm'), (all, ind, q, t, n) => {
      const loc = varyings.indexOf(n);
      if (loc < 0) return all;
      return `${ind}layout(location = ${loc}) ${q ?? ''}${io} ${t} ${n};`;
    });
    if (stage === 'frag') s = s.replace(/^([ \t]*)out\s+(\w+)\s+(\w+)\s*;/gm, '$1layout(location = 0) out $2 $3;');
    for (const n of samplers)
      s = s.replace(new RegExp(`\\b(texelFetch|textureLod|textureGrad|texture|textureSize|textureOffset|textureLodOffset|texelFetchOffset)\\(\\s*${n}\\b`, 'g'), `$1(${stype[n]}(${n}_t, ${n}_s)`);
    return header(stage) + s;
  };
  const res = { name, uniforms: block.length, samplers, ok: true, errors: [] };
  for (const [stage, src] of [['vert', vsSrc], ['frag', fsSrc]]) {
    const f450 = path.join(out, `${name}.${stage}`);
    writeFileSync(f450, fix(src, stage));
    try {
      execFileSync('naga', ['--input-kind', 'glsl', '--shader-stage', stage, f450, path.join(out, `${name}.${stage}.wgsl`)], { stdio: 'pipe' });
    } catch (e) {
      res.ok = false;
      res.errors.push(stage + ': ' + String(e.stderr).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 6).join(' | '));
    }
  }
  return res;
}
for (const [name, [vs, fs]] of Object.entries(PROGRAMS)) {
  if (!S[vs] || !S[fs]) { console.log(name, 'missing', vs, fs); continue; }
  const r = convert(name, S[vs], S[fs]);
  console.log(r.ok ? 'OK  ' : 'FAIL', name, `uniforms ${r.uniforms} samplers ${r.samplers.length}`, r.errors.join('\n      '));
}
