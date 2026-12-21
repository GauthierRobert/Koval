import { describe, expect, it } from 'vitest';
import { hashOf } from './gl-cache';
import * as GLSL from './gl-shaders';
import { WGSL, WGSL_SOURCES, WGSL_SOURCE_HASH } from './gl-wgsl';

describe('gl-wgsl (the shaders translated for WebGPU)', () => {
  it('was generated from the GLSL in gl-shaders.ts as it is now', () => {
    const glsl = GLSL as unknown as Record<string, string>;
    const parts = Object.values(WGSL_SOURCES).flatMap(([vs, fs]) => [glsl[vs], glsl[fs]]);
    // Out of date: run `node scripts/wgsl/convert.mjs` from frontend/ (needs naga-cli).
    expect(hashOf(...parts)).toBe(WGSL_SOURCE_HASH);
  });

  it('lays out every program for the renderer', () => {
    for (const [name, p] of Object.entries(WGSL)) {
      expect(p.vs, name).toContain('@vertex');
      expect(p.fs, name).toContain('@fragment');
      expect(p.ubo % 16, name).toBe(0);
      // The flips every draw sets (scripts/wgsl/convert.mjs).
      expect(p.uniforms['uKovFlipVS'], name).toBeDefined();
      // Under GLSL's names (naga renames uSky0 to uSky0_; the renderer sets uSky0).
      expect(
        Object.keys(p.uniforms).filter((u) => /\d_$/.test(u)),
        name,
      ).toEqual([]);
      for (const [u, [at, , n]] of Object.entries(p.uniforms))
        expect(at + n * 4, `${name}.${u}`).toBeLessThanOrEqual(p.ubo);
    }
  });
});
