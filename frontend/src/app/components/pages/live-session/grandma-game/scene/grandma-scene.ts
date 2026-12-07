import * as THREE from 'three';
import type { OutfitId } from '../engine/cookie-jar';
import type { Cookie } from '../engine/cookie-trail';
import { RaceState } from '../engine/grandma-race';
import { ActiveEvent } from '../engine/race-events';
import { emptySample, RouteTrack, TrackSample } from '../engine/route-track';
import { RouteMap } from '../maps/map-types';
import { Atmosphere } from './atmosphere';
import { CameraMode } from './camera-modes';
import { CookieProps } from './cookie-props';
import { ActorContext, disposeActor, EventActor, spawnEventActor } from './event-props';
import { GrassField } from './grass-field';
import { LandmarkObject } from './landmarks';
import { LiteShading } from './lite-shading';
import { PostFx } from './post-fx';
import { QualitySettings } from './quality';
import { GrandmaRig, RiderRig } from './rider-models';
import { buildScenery, Scenery } from './scenery-builder';
import { softShadow } from './surface-textures';
import { TerrainField } from './terrain-field';
import { placeAtStart, warmEventActors, yieldToBrowser } from './shader-warmup';
import { buildWorld, TerrainColorer, World } from './world-builder';

export type { CameraMode } from './camera-modes';
export { prewarmJobs } from './shader-warmup';

export interface SceneFrame {
  race: RaceState;
  events: readonly ActiveEvent[];
  /** Rolling-resistance multiplier under the rider (cobbles shake the camera). */
  surface: number;
  /** Rider's real cadence from the sensors (rpm, 0 = unknown). */
  cadence?: number;
  /** Rider's power over the target (1 = on target). */
  effort?: number;
  /** Grandma's cookies on the road ahead. */
  cookies?: readonly Cookie[];
}

/** Side by side, chatting distance: you on the right, grandma on the left. */
const RIDER_LANE = 0.8;
const GRANDMA_LANE = -0.8;
/** Lateral point the cameras frame: between the two riders, a touch towards you. */
const PAIR_FOCUS = 0.25;
const CINEMATIC_SHOT_S = 14;
/** Metres ahead used to measure how sharply the road bends. */
const LEAN_LOOKAHEAD_M = 6;
/** About 25°: plenty for a fast bend, never a crash pose. */
const MAX_LEAN = 0.45;
const CINEMATIC_SEQUENCE: CameraMode[] = ['chase', 'moto', 'side', 'front', 'drone'];
const TEXTURE_KEYS = [
  'map',
  'bumpMap',
  'normalMap',
  'alphaMap',
  'emissiveMap',
  'roughnessMap',
] as const;

/** Longest wait for parallel shader compilation before rendering anyway. */
const COMPILE_TIMEOUT_MS = 8000;

/** Owns the renderer, the scene graph and everything that moves each frame. */
export class GrandmaScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.3, 12000);
  private readonly atmosphere: Atmosphere;
  // Built step by step in `build()`, which the host awaits before the first render.
  private world!: World;
  private scenery!: Scenery;
  private field!: TerrainField;
  private grass?: GrassField;
  private post?: PostFx;
  private lite?: LiteShading;
  /** One hidden copy of every event prop, so their shaders are compiled before the ride. */
  private warmActors?: THREE.Group;
  private readonly rider = new RiderRig();
  private readonly grandma = new GrandmaRig();
  private readonly riderHolder = new THREE.Group();
  private readonly grandmaHolder = new THREE.Group();
  private readonly cookies = new CookieProps(softShadow());
  private animated: LandmarkObject[] = [];
  private readonly actors = new Map<number, { actor: EventActor; event: ActiveEvent }>();
  private readonly riderSample: TrackSample = emptySample();
  private readonly grandmaSample: TrackSample = emptySample();
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();
  private readonly tmpBase = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly headAnchor = new THREE.Vector3();
  private readonly reducedMotion =
    matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private cameraMode: CameraMode = 'chase';
  private riderLean = 0;
  private grandmaLean = 0;
  private cameraReady = false;
  private camHeading = 0;
  private time = 0;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private disposed = false;
  /** Shader compilation in flight: GPU resources must outlive it (see `dispose`). */
  private compiling: Promise<unknown> = Promise.resolve();

  constructor(
    host: HTMLElement,
    readonly map: RouteMap,
    readonly track: RouteTrack,
    public quality: QualitySettings,
    onContextLost: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias && quality.postFx === 'none',
      powerPreference: 'high-performance',
    });
    this.pixelRatio = Math.min(window.devicePixelRatio, quality.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = map.theme.exposure ?? 1;
    this.renderer.shadowMap.enabled = quality.shadowMapSize > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      // `release` forces a context loss to free the GPU at once: that one is ours, not the
      // driver's. Reporting it would count as a crash (and the second one drops to 2D).
      if (this.disposed) return;
      onContextLost();
    });
    host.appendChild(this.renderer.domElement);

    this.atmosphere = new Atmosphere(map.theme, quality);
    this.scene.fog = this.atmosphere.fog;
    this.scene.background = this.atmosphere.fog.color;
    this.scene.environmentIntensity = 0.9;
    this.scene.add(
      this.atmosphere.sky,
      this.atmosphere.sun,
      this.atmosphere.sun.target,
      this.atmosphere.hemi,
    );
    this.riderHolder.add(this.rider.root);
    this.grandmaHolder.add(this.grandma.root);
    this.riderHolder.rotation.order = 'YXZ';
    this.grandmaHolder.rotation.order = 'YXZ';
    this.scene.add(this.riderHolder, this.grandmaHolder, this.grandma.smoke, this.cookies.group);
  }

  /**
   * Builds the world in steps, handing the main thread back between them so the loading
   * screen keeps painting its progress, then compiles every shader (in parallel where the
   * GPU driver allows) so the first seconds of the ride do not stutter. Resolves false when
   * the scene was disposed meanwhile.
   */
  async build(onProgress: (done: number) => void): Promise<boolean> {
    const { map, track, quality } = this;
    const steps: (() => void)[] = [
      // Lite shading (weak GPUs) lights with the sun and sky only: no environment map to bake.
      () =>
        (this.scene.environment = quality.liteShading
          ? null
          : this.atmosphere.bakeEnvironment(this.renderer)),
      () => (this.field = new TerrainField(map, track)),
      () => {
        this.world = buildWorld(map, track, this.field, quality);
        this.scene.add(this.world.group);
      },
      () => {
        this.scenery = buildScenery(map, track, this.field, quality);
        this.animated = this.scenery.animated;
        this.scene.add(this.scenery.group);
      },
      () => {
        if (quality.grass <= 0) return;
        this.grass = new GrassField(
          map,
          track,
          this.field,
          new TerrainColorer(map.theme, this.field),
          quality.grass,
          quality.shadowMapSize > 0,
        );
        this.scene.add(this.grass.mesh);
      },
      () => {
        [this.rider.root, this.grandma.root].forEach((r) => this.castShadows(r));
        if (quality.liteShading) this.useLiteShading();
        if (quality.postFx !== 'none') this.createPostFx();
        // Added after the lite conversion: real event props keep their own materials too.
        this.warmActors = warmEventActors(quality.particles, quality.shadowMapSize > 0);
        this.scene.add(this.warmActors);
      },
    ];
    // The last share of the bar is the shader compilation.
    const total = steps.length + 1;
    for (let i = 0; i < steps.length; i++) {
      steps[i]();
      onProgress((i + 1) / total);
      await yieldToBrowser();
      if (this.disposed) return false;
    }
    await this.compileShaders();
    if (this.disposed) return false;
    onProgress(1);
    return true;
  }

  /**
   * Steps down to a cheaper tier without rebuilding the world: fewer grass tufts, cheaper
   * or no post-processing, smaller or no shadows, matte shading. Terrain and scenery stay
   * as built (the next ride starts on the lower tier). Shaders that change are compiled
   * before the next frame, while the last image stays on screen.
   */
  async degrade(quality: QualitySettings): Promise<void> {
    const from = this.quality;
    this.quality = quality;
    if (this.grass) {
      if (quality.grass > 0) this.grass.setCount(quality.grass);
      else {
        this.grass.mesh.removeFromParent();
        this.grass.dispose();
        this.grass = undefined;
      }
    }
    if (quality.postFx !== from.postFx) {
      this.post?.dispose();
      this.post = undefined;
      if (quality.postFx !== 'none') this.createPostFx();
    }
    if (
      quality.shadowMapSize !== from.shadowMapSize ||
      quality.sceneryShadows !== from.sceneryShadows
    ) {
      this.renderer.shadowMap.enabled = quality.shadowMapSize > 0;
      this.atmosphere.setShadows(quality);
      if (!quality.sceneryShadows) this.scenery.group.traverse((o) => (o.castShadow = false));
    }
    if (quality.liteShading && !this.lite) this.useLiteShading();
    this.setRenderScale(1);
    await this.compileShaders();
  }

  private useLiteShading(): void {
    this.lite = new LiteShading();
    // Event props keep their materials (as when they spawn later), so leave the warm copies.
    this.warmActors?.removeFromParent();
    this.lite.apply(this.scene);
    if (this.warmActors) this.scene.add(this.warmActors);
    this.scene.environment = null;
    // Matte materials get no light from the environment map: lift the sky fill instead.
    this.atmosphere.hemiIntensity = 1.7;
  }

  private createPostFx(): void {
    this.post = new PostFx(this.renderer, this.scene, this.camera, this.quality);
    this.post.setSize(this.width, this.height, this.pixelRatio);
  }

  /**
   * Compiles every material in the scene, then draws one frame from the start line so the
   * shadow and post-processing passes compile too, all behind the loading screen.
   */
  private async compileShaders(): Promise<void> {
    placeAtStart(this.camera, this.track);
    this.atmosphere.update(0, 0, this.camera, this.camera.position, false);
    // Bounded: a driver that never reports completion must not hold the ride back.
    this.compiling = Promise.race([
      this.renderer.compileAsync(this.scene, this.camera),
      new Promise((resolve) => setTimeout(resolve, COMPILE_TIMEOUT_MS)),
    ]);
    await this.compiling;
    if (this.disposed) return;
    if (this.post) this.post.render(0, 0, 0);
    else this.renderer.render(this.scene, this.camera);
  }

  /** Dresses grandma in the outfits unlocked with cookies. */
  setOutfits(outfits: readonly OutfitId[]): void {
    this.grandma.setOutfits(outfits);
    this.castShadows(this.grandma.root);
    this.lite?.apply(this.grandma.root);
  }

  private castShadows(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent)
        o.castShadow = this.quality.shadowMapSize > 0;
    });
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  setRenderScale(scale: number): void {
    const ratio = Math.min(window.devicePixelRatio, this.quality.maxPixelRatio) * scale;
    this.pixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.width, this.height, ratio);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.width, this.height, this.pixelRatio);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, frame: SceneFrame): void {
    this.time += dt;
    const race = frame.race;
    const active = (kind: ActiveEvent['kind']) => frame.events.some((e) => e.kind === kind);

    this.track.sample(race.riderDist, this.riderSample);
    this.track.sample(race.grandmaDist, this.grandmaSample);
    this.riderLean = this.leanInto(this.riderLean, race.riderDist, race.riderSpeed, dt);
    this.grandmaLean = this.leanInto(this.grandmaLean, race.grandmaDist, race.grandmaSpeed, dt);
    this.placeRider(this.riderHolder, this.riderSample, RIDER_LANE, this.riderLean);
    this.placeRider(this.grandmaHolder, this.grandmaSample, GRANDMA_LANE, this.grandmaLean);
    const lead = race.grandmaDist - race.riderDist;
    const together = Math.abs(lead) < 3;
    this.rider.pose({
      dt,
      time: this.time,
      speed: race.riderSpeed,
      gradient: this.riderSample.gradient,
      cadence: frame.cadence,
      effort: frame.effort,
      // Now and then you glance at grandma while she talks.
      glance: together && Math.sin(this.time * 0.35) > 0.6 ? 1 : 0,
    });
    this.grandma.pose({
      dt,
      time: this.time,
      speed: race.grandmaSpeed,
      gradient: this.grandmaSample.gradient,
      rocket: race.rocket,
      waving: lead > 6,
      chatting: together,
      selfie: active('selfie'),
      hasBaguette: !active('seagull'),
      catInBasket: !active('cat'),
    });

    this.cookies.update(
      frame.cookies ?? [],
      race,
      this.time,
      (obj, distance, lateral) => this.actorContext.place(obj, distance, lateral, 0, 0, true),
      this.grandmaHolder.position,
    );
    this.updateActors(dt, frame);
    this.animated.forEach((a) => a.animate?.(dt, this.time));
    const raining = active('rain');
    const wind = 1 + (raining ? 0.8 : 0) + (active('headwind') || active('tailwind') ? 1.2 : 0);
    this.world.update(dt, this.time, this.atmosphere.wet);
    this.scenery.update(this.time, wind);
    this.grass?.update(this.time, race.riderDist, wind);

    this.lite?.sync();
    this.updateCamera(dt, frame);
    this.atmosphere.update(dt, this.time, this.camera, this.riderHolder.position, raining);
    if (this.post) this.post.render(dt, this.atmosphere.wet, Math.min(1, race.rocket));
    else this.renderer.render(this.scene, this.camera);
  }

  /** Grandma's head position in CSS pixels, for the speech bubble overlay. */
  grandmaHeadOnScreen(): { x: number; y: number } | null {
    this.headAnchor.set(0, 2.15, 0);
    this.grandmaHolder.localToWorld(this.headAnchor);
    this.headAnchor.project(this.camera);
    if (
      this.headAnchor.z > 1 ||
      Math.abs(this.headAnchor.x) > 1.1 ||
      Math.abs(this.headAnchor.y) > 1.1
    )
      return null;
    return {
      x: ((this.headAnchor.x + 1) / 2) * this.width,
      y: ((1 - this.headAnchor.y) / 2) * this.height,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.domElement.remove();
    // Three's compile polling reads each material's program: releasing them while it runs
    // would throw from its timer. Free everything once it has finished.
    void this.compiling.then(() => this.release());
  }

  private release(): void {
    this.actors.forEach(({ actor }) => disposeActor(actor));
    this.actors.clear();
    const textures = new Set<THREE.Texture>();
    const materials = new Set<THREE.Material>();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) =>
          materials.add(m),
        );
      }
    });
    materials.forEach((m) => {
      const record = m as unknown as Record<string, unknown>;
      TEXTURE_KEYS.forEach((k) => {
        if (record[k] instanceof THREE.Texture) textures.add(record[k] as THREE.Texture);
      });
      m.dispose();
    });
    textures.forEach((t) => t.dispose());
    this.grass?.dispose();
    this.lite?.dispose();
    this.atmosphere.dispose();
    this.post?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private placeRider(holder: THREE.Group, s: TrackSample, lane: number, lean: number): void {
    holder.position.set(
      s.x + Math.sin(s.heading) * lane,
      s.z + 0.03,
      -(s.y - Math.cos(s.heading) * lane),
    );
    holder.rotation.set(Math.atan(s.gradient), s.heading - Math.PI / 2, lean);
  }

  /**
   * Bikes lean into bends like real ones: tan(lean) = v² · curvature / g, from the change
   * of heading just ahead. Smoothed so the lean rolls in and out.
   */
  private leanInto(current: number, distance: number, speed: number, dt: number): number {
    const a = this.track.sample(distance, this.scratchSample).heading;
    const b = this.track.sample(distance + LEAN_LOOKAHEAD_M, this.scratchSample).heading;
    const curvature = Math.atan2(Math.sin(b - a), Math.cos(b - a)) / LEAN_LOOKAHEAD_M;
    const wanted = THREE.MathUtils.clamp(
      Math.atan((speed * speed * curvature) / 9.81),
      -MAX_LEAN,
      MAX_LEAN,
    );
    return THREE.MathUtils.damp(current, this.reducedMotion ? 0 : wanted, 3, dt);
  }

  private readonly actorContext: ActorContext = {
    riderDist: 0,
    grandmaDist: 0,
    progress: 0,
    time: 0,
    dt: 0,
    place: (obj, distance, lateral, lift = 0, yawOffset = 0, onRoad = false) => {
      const s = this.track.sample(distance, this.scratchSample);
      const x = s.x + Math.sin(s.heading) * lateral;
      const y = s.y - Math.cos(s.heading) * lateral;
      const ground = onRoad || Math.abs(lateral) <= 4.4 ? s.z + 0.03 : this.field.height(x, y);
      obj.position.set(x, ground + lift, -y);
      obj.rotation.set(0, s.heading - Math.PI / 2 + yawOffset, 0);
    },
  };
  private readonly scratchSample: TrackSample = emptySample();

  private updateActors(dt: number, frame: SceneFrame): void {
    const ids = new Set(frame.events.map((e) => e.id));
    for (const [id, entry] of this.actors) {
      if (!ids.has(id)) {
        disposeActor(entry.actor);
        this.actors.delete(id);
      }
    }
    for (const event of frame.events) {
      if (this.actors.has(event.id)) continue;
      const actor = spawnEventActor(
        event.kind,
        frame.race.riderDist,
        frame.race.grandmaDist,
        this.quality.particles,
        event.id * 7919,
      );
      if (!actor) continue;
      actor.root.traverse((o) => {
        if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent)
          o.castShadow = this.quality.shadowMapSize > 0;
      });
      this.scene.add(actor.root);
      this.actors.set(event.id, { actor, event });
    }
    const ctx = this.actorContext;
    ctx.riderDist = frame.race.riderDist;
    ctx.grandmaDist = frame.race.grandmaDist;
    ctx.time = this.time;
    ctx.dt = dt;
    for (const { actor, event } of this.actors.values()) {
      ctx.progress = Math.min(
        1,
        Math.max(0, (frame.race.rideSeconds - event.startedAt) / (event.endsAt - event.startedAt)),
      );
      actor.update(ctx);
    }
  }

  private updateCamera(dt: number, frame: SceneFrame): void {
    const mode =
      this.cameraMode === 'cinematic'
        ? CINEMATIC_SEQUENCE[Math.floor(this.time / CINEMATIC_SHOT_S) % CINEMATIC_SEQUENCE.length]
        : this.cameraMode;
    const s = this.riderSample;
    // Smooth the heading so hairpins swing the camera round instead of snapping.
    if (!this.cameraReady) this.camHeading = s.heading;
    const diff = Math.atan2(
      Math.sin(s.heading - this.camHeading),
      Math.cos(s.heading - this.camHeading),
    );
    this.camHeading += diff * (1 - Math.exp(-2.6 * dt));
    const h = this.camHeading;
    const fx = Math.cos(h);
    const fz = -Math.sin(h);
    const rx = Math.sin(h);
    const rz = Math.cos(h);
    const base = this.tmpBase
      .copy(this.riderHolder.position)
      .addScaledVector(this.tmpRight.set(rx, 0, rz), PAIR_FOCUS - RIDER_LANE);
    const pos = this.tmpPos;
    const look = this.tmpLook;
    const climb = Math.max(0, s.gradient) * 6;
    switch (mode) {
      case 'chase':
        pos.set(
          base.x - fx * 6.2 + rx * 0.5,
          base.y + 2.15 + climb * 0.4,
          base.z - fz * 6.2 + rz * 0.5,
        );
        look.set(base.x + fx * 7, base.y + 1.05 + climb, base.z + fz * 7);
        break;
      case 'side':
        pos.set(base.x + rx * 6.5 - fx * 2.2, base.y + 1.4, base.z + rz * 6.5 - fz * 2.2);
        look.set(base.x - fx * 1.5, base.y + 0.95, base.z - fz * 1.5);
        break;
      case 'moto':
        // TV motorbike alongside, a little ahead: a close three-quarter shot of both riders.
        pos.set(base.x + rx * 3.4 + fx * 2.6, base.y + 1.25, base.z + rz * 3.4 + fz * 2.6);
        look.set(base.x + fx * 0.2, base.y + 1.0, base.z + fz * 0.2);
        break;
      case 'front':
        pos.set(base.x + fx * 7.5 - rx * 1.2, base.y + 1.5, base.z + fz * 7.5 - rz * 1.2);
        look.set(base.x - fx * 2.5, base.y + 1.0, base.z - fz * 2.5);
        break;
      case 'drone':
        pos.set(base.x - fx * 22 + rx * 7, base.y + 17, base.z - fz * 22 + rz * 7);
        look.set(base.x + fx * 14, base.y, base.z + fz * 14);
        break;
    }
    const ground = this.field.height(pos.x, -pos.z) + 0.9;
    pos.y = Math.max(pos.y, ground);
    // Smooth the framing relative to the riders, not in world space: the camera then never
    // trails behind at speed or on a slow machine, while shot changes still glide.
    pos.sub(base);
    look.sub(base);
    if (!this.cameraReady) {
      this.camPos.copy(pos);
      this.camLook.copy(look);
      this.cameraReady = true;
    }
    const k = 1 - Math.exp(-4 * dt);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, Math.min(1, k * 1.6));
    this.camera.position.copy(base).add(this.camPos);
    const minY = this.field.height(this.camera.position.x, -this.camera.position.z) + 0.9;
    this.camera.position.y = Math.max(this.camera.position.y, minY);
    look.copy(base).add(this.camLook);
    if (!this.reducedMotion) {
      const speed = frame.race.riderSpeed;
      if (frame.surface > 1.2 && speed > 1) {
        const amp = 0.035;
        this.camera.position.x += (Math.random() - 0.5) * amp;
        this.camera.position.y += (Math.random() - 0.5) * amp;
      }
      const fov = 56 + Math.min(12, speed * 0.55) + Math.min(1, frame.race.rocket) * 4;
      if (Math.abs(fov - this.camera.fov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, fov, 2, dt);
        this.camera.updateProjectionMatrix();
      }
    }
    this.camera.lookAt(look);
  }
}
