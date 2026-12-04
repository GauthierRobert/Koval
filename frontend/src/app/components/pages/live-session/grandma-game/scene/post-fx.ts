import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { QualitySettings } from './quality';

/**
 * Camera "lens": HDR render with MSAA, optional bloom (sun, rocket flames, wet glints),
 * a filmic colour grade (saturation, split toning, contrast) with a soft vignette, then
 * ACES tone mapping and sRGB output. Low quality skips all of it and renders directly.
 */

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    saturation: { value: 1.0 },
    contrast: { value: 1.1 },
    vignette: { value: 0.42 },
    warmth: { value: 0.035 },
    wetness: { value: 0 },
    boost: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float saturation;
    uniform float contrast;
    uniform float vignette;
    uniform float warmth;
    uniform float wetness;
    uniform float boost;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation - wetness * 0.3);
      // Contrast around a mid grey, in linear light.
      c = max(vec3(0.0), (c - 0.18) * contrast + 0.18);
      // Split toning: cool shadows, warm highlights.
      float t = smoothstep(0.02, 0.9, l);
      c *= mix(vec3(1.0 - warmth, 1.0, 1.0 + warmth), vec3(1.0 + warmth, 1.0, 1.0 - warmth * 1.4), t);
      // Vignette (stronger and slightly orange while grandma's rockets are lit).
      vec2 d = vUv - 0.5;
      float v = 1.0 - (vignette + boost * 0.25) * dot(d, d) * 2.2;
      c *= mix(vec3(v), vec3(v, v * 0.94, v * 0.88), boost);
      gl_FragColor = vec4(c, tex.a);
    }`,
};

/** Clamps HDR fireflies and removes NaN/Inf before bloom spreads them over the frame. */
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: GradeShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = any(isnan(c.rgb)) || any(isinf(c.rgb));
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(min(c.rgb, vec3(48.0)), c.a);
    }`,
};

export class PostFx {
  private readonly composer: EffectComposer;
  private readonly grade: ShaderPass;
  private readonly bloom?: UnrealBloomPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    quality: QualitySettings,
  ) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: quality.antialias ? 4 : 0,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality.postFx === 'full') {
      this.composer.addPass(new ShaderPass(SanitizeShader));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.5, 1.05);
      this.composer.addPass(this.bloom);
    }
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render(dt: number, wetness: number, boost: number): void {
    this.grade.uniforms['wetness'].value = wetness;
    this.grade.uniforms['boost'].value = boost;
    if (this.bloom) this.bloom.strength = 0.32 + boost * 0.25 - wetness * 0.12;
    this.composer.render(dt);
  }

  dispose(): void {
    this.bloom?.dispose();
    this.composer.dispose();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
  }
}
