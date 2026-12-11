import * as THREE from 'three';
import { MapTheme } from '../maps/map-types';
import { CLOUD_PERIOD, cloudNoise } from './cloud-noise';
import { QualitySettings } from './quality';

/**
 * Sky, sun and fog as one system: a procedural sky dome (gradient, sun disc and glow,
 * horizon haze, drifting clouds read from a baked noise texture) whose horizon colour is exactly the fog colour, so
 * distant terrain melts into the sky. The same dome is baked into a PMREM environment map
 * that lights every PBR material (image-based lighting).
 */

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 fogColor;
  uniform vec3 sunDir;
  uniform vec3 sunColor;
  uniform float cover;
  uniform float time;
  uniform float wetness;
  uniform sampler2D cloudMap;
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    float up = clamp(h, 0.0, 1.0);
    vec3 col = mix(horizon, zenith, pow(up, 0.45));
    float sd = max(dot(dir, sunDir), 0.0);

    // Mie-ish glow around the sun, warmer near the horizon.
    col += sunColor * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.35) * (1.0 - wetness * 0.8);

    // Cloud layer: project the view ray onto a flat plane high above. Sampled outside the
    // branch (texture derivatives are undefined inside non-uniform control flow).
    vec2 p = dir.xz / (max(h, 0.0) + 0.12) * 1.6 + vec2(time * 0.006, time * 0.002);
    vec2 cloudUv = p / CLOUD_PERIOD;
    float n = texture2D(cloudMap, cloudUv).r;
    float lit = texture2D(cloudMap, cloudUv + sunDir.xz * (0.12 / CLOUD_PERIOD)).r;
    if (h > 0.0) {
      float c = smoothstep(1.0 - cover - 0.05, 1.0 - cover + 0.35, n);
      float shade = clamp(0.75 + (n - lit) * 2.2, 0.45, 1.15);
      vec3 cloudLight = mix(vec3(1.0), sunColor, 0.25) * 1.05;
      vec3 cloudShadow = mix(horizon, vec3(0.55, 0.6, 0.68), 0.6);
      vec3 cloud = mix(cloudShadow, cloudLight, shade);
      cloud += sunColor * pow(sd, 10.0) * 0.6 * c; // silver lining
      c *= smoothstep(0.0, 0.25, h);
      col = mix(col, cloud, c * (0.92 - wetness * 0.2));
    }

    // Sun disc (bright enough to bloom).
    col += sunColor * smoothstep(0.99955, 0.9998, sd) * 9.0 * (1.0 - wetness);

    // Horizon haze: exactly the fog colour at and below the horizon.
    float haze = pow(1.0 - clamp(h * 4.5, 0.0, 1.0), 2.6);
    col = mix(col, fogColor, haze);
    if (h < 0.0) col = fogColor;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const RAIN_SKY = new THREE.Color(0x7d8894);
const RAIN_FOG = new THREE.Color(0x8d97a2);

export class Atmosphere {
  readonly sky: THREE.Mesh;
  readonly sunDirection = new THREE.Vector3();
  readonly fog: THREE.Fog;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  environment: THREE.Texture | null = null;

  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly base: { zenith: THREE.Color; horizon: THREE.Color; fog: THREE.Color };
  private readonly baseCover: number;
  private readonly fogFar: number;
  private readonly sunIntensity = 3.3;
  /** Sky fill light; raised when materials do not read the environment map (lite shading). */
  hemiIntensity = 1.25;
  private wetness = 0;
  private readonly clouds: THREE.DataTexture;

  constructor(
    private readonly theme: MapTheme,
    private readonly quality: QualitySettings,
  ) {
    const elevation = THREE.MathUtils.degToRad(theme.sunElevation ?? 36);
    const azimuth = THREE.MathUtils.degToRad(theme.sunAzimuth ?? 135);
    // Route azimuth is CCW from east (x), north is -Z in Three.js.
    this.sunDirection
      .set(
        Math.cos(elevation) * Math.cos(azimuth),
        Math.sin(elevation),
        -Math.cos(elevation) * Math.sin(azimuth),
      )
      .normalize();

    this.base = {
      zenith: new THREE.Color(theme.skyTop),
      horizon: new THREE.Color(theme.skyHorizon),
      fog: new THREE.Color(theme.fog),
    };
    this.baseCover = theme.cloudCover ?? 0.4;
    this.fogFar = theme.fogFar * quality.viewDistance;
    this.fog = new THREE.Fog(this.base.fog.clone(), theme.fogNear, this.fogFar);

    const size = quality.skyDetail;
    this.clouds = new THREE.DataTexture(cloudNoise(size), size, size, THREE.RedFormat);
    this.clouds.wrapS = this.clouds.wrapT = THREE.RepeatWrapping;
    this.clouds.magFilter = THREE.LinearFilter;
    this.clouds.minFilter = THREE.LinearMipmapLinearFilter;
    this.clouds.generateMipmaps = true;
    this.clouds.needsUpdate = true;

    const sunColor = new THREE.Color(theme.sun);
    this.uniforms = {
      zenith: { value: this.base.zenith.clone() },
      horizon: { value: this.base.horizon.clone() },
      fogColor: { value: this.fog.color },
      sunDir: { value: this.sunDirection },
      sunColor: { value: sunColor.clone() },
      cover: { value: this.baseCover },
      time: { value: 0 },
      wetness: { value: 0 },
      cloudMap: { value: this.clouds },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      defines: { CLOUD_PERIOD: CLOUD_PERIOD.toFixed(1) },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
    this.sky.scale.setScalar(10);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;

    this.sun = new THREE.DirectionalLight(sunColor, this.sunIntensity);
    this.hemi = new THREE.HemisphereLight(
      this.base.horizon.clone().lerp(this.base.zenith, 0.4),
      new THREE.Color(theme.grass).multiplyScalar(0.4).lerp(this.base.horizon, 0.35),
      1.25,
    );
    this.setShadows(quality);
  }

  /** Sun shadows for a quality tier; can be called again to step down mid-ride. */
  setShadows(quality: QualitySettings): void {
    const shadow = this.sun.shadow;
    this.sun.castShadow = quality.shadowMapSize > 0;
    // A new size needs a new shadow map: the renderer allocates it on the next frame.
    shadow.map?.dispose();
    shadow.map = null;
    if (!this.sun.castShadow) return;
    shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    const extent = quality.sceneryShadows ? 60 : 24;
    Object.assign(shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      near: 1,
      far: 400,
    });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.0004;
    shadow.normalBias = 0.04;
    shadow.radius = 3;
  }

  /** Bakes the sky into an environment map used for reflections and ambient light. */
  bakeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const scene = new THREE.Scene();
    const dome = new THREE.Mesh(this.sky.geometry, this.sky.material);
    dome.scale.setScalar(50);
    scene.add(dome);
    // A soft ground bounce so undersides are not lit by the sky.
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(48, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(this.theme.grass)
          .multiplyScalar(0.5)
          .lerp(new THREE.Color(this.theme.skyHorizon), 0.3),
      }),
    );
    ground.position.y = -2;
    scene.add(ground);
    this.environment?.dispose();
    this.environment = pmrem.fromScene(scene, 0.02, 0.1, 200).texture;
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
    pmrem.dispose();
    return this.environment;
  }

  /** Follows the camera and the rider; fades to grey rain when it pours. */
  update(dt: number, time: number, camera: THREE.Camera, focus: THREE.Vector3, raining: boolean) {
    this.wetness = THREE.MathUtils.damp(this.wetness, raining ? 1 : 0, 0.8, dt);
    const w = this.wetness;
    const u = this.uniforms;
    u['time'].value = time;
    u['wetness'].value = w;
    u['cover'].value = THREE.MathUtils.lerp(this.baseCover, 1.05, w);
    (u['zenith'].value as THREE.Color).copy(this.base.zenith).lerp(RAIN_SKY, w * 0.8);
    (u['horizon'].value as THREE.Color).copy(this.base.horizon).lerp(RAIN_FOG, w * 0.85);
    this.fog.color.copy(this.base.fog).lerp(RAIN_FOG, w * 0.85);
    this.fog.far = this.fogFar * (1 - w * 0.5);
    this.sun.intensity = this.sunIntensity * (1 - w * 0.65);
    this.hemi.intensity = this.hemiIntensity + w * 0.3;

    this.sky.position.copy(camera.position);
    const far = (camera as THREE.PerspectiveCamera).far ?? 1000;
    this.sky.scale.setScalar(far * 0.9);
    this.sun.position.copy(focus).addScaledVector(this.sunDirection, 150);
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();
  }

  get wet(): number {
    return this.wetness;
  }

  dispose(): void {
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.environment?.dispose();
    this.clouds.dispose();
  }
}
