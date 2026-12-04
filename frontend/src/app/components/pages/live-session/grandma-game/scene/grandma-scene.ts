import * as THREE from 'three';
import { RaceState } from '../engine/grandma-race';
import { ActiveEvent } from '../engine/race-events';
import { RouteTrack, TrackSample, emptySample } from '../engine/route-track';
import { RouteMap } from '../maps/map-types';
import { ActorContext, disposeActor, EventActor, spawnEventActor } from './event-props';
import { QualitySettings } from './quality';
import { GrandmaRig, RiderRig } from './rider-models';
import { buildScenery } from './scenery-builder';
import { TerrainField } from './terrain-field';
import { buildWorld, World } from './world-builder';
import { LandmarkObject } from './landmarks';

import { CameraMode } from './camera-modes';
export type { CameraMode } from './camera-modes';

export interface SceneFrame {
  race: RaceState;
  events: readonly ActiveEvent[];
  /** Rolling-resistance multiplier under the rider (cobbles shake the camera). */
  surface: number;
}

const RIDER_LANE = 1.3;
const GRANDMA_LANE = -1.1;
const CINEMATIC_SHOT_S = 14;
const CINEMATIC_SEQUENCE: CameraMode[] = ['chase', 'side', 'front', 'drone'];

/** Owns the renderer, the scene graph and everything that moves each frame. */
export class GrandmaScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 8000);
  private readonly world: World;
  private readonly field: TerrainField;
  private readonly rider = new RiderRig();
  private readonly grandma = new GrandmaRig();
  private readonly riderHolder = new THREE.Group();
  private readonly grandmaHolder = new THREE.Group();
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly animated: LandmarkObject[];
  private readonly actors = new Map<number, { actor: EventActor; event: ActiveEvent }>();
  private readonly fogBase: THREE.Color;
  private readonly fogRain = new THREE.Color(0x8a96a3);
  private readonly skyTop: THREE.Color;
  private readonly skyHorizon: THREE.Color;
  private readonly riderSample: TrackSample = emptySample();
  private readonly grandmaSample: TrackSample = emptySample();
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();
  private readonly headAnchor = new THREE.Vector3();
  private readonly reducedMotion =
    matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private cameraMode: CameraMode = 'chase';
  private cameraReady = false;
  private wetness = 0;
  private time = 0;
  private width = 1;
  private height = 1;
  private renderScale = 1;

  constructor(
    host: HTMLElement,
    readonly map: RouteMap,
    readonly track: RouteTrack,
    readonly quality: QualitySettings,
    onContextLost: () => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    this.renderer.shadowMap.enabled = quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      onContextLost();
    });
    host.appendChild(this.renderer.domElement);

    const theme = map.theme;
    this.fogBase = new THREE.Color(theme.fog);
    this.skyTop = new THREE.Color(theme.skyTop);
    this.skyHorizon = new THREE.Color(theme.skyHorizon);
    this.scene.background = new THREE.Color(theme.skyHorizon);
    this.scene.fog = new THREE.Fog(theme.fog, theme.fogNear, theme.fogFar * quality.viewDistance);
    this.camera.far = theme.fogFar * quality.viewDistance * 4;
    this.camera.updateProjectionMatrix();

    this.hemi = new THREE.HemisphereLight(theme.skyHorizon, theme.grass, 1.5);
    this.sun = new THREE.DirectionalLight(theme.sun, 2.2);
    this.sun.castShadow = quality.shadows;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -45,
      right: 45,
      top: 45,
      bottom: -45,
      near: 1,
      far: 300,
    });
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.field = new TerrainField(map, track);
    this.world = buildWorld(map, track, this.field, quality);
    const scenery = buildScenery(map, track, this.field, quality);
    this.animated = scenery.animated;
    this.scene.add(this.world.group, scenery.group);

    this.riderHolder.add(this.rider.root);
    this.grandmaHolder.add(this.grandma.root);
    this.riderHolder.rotation.order = 'YXZ';
    this.grandmaHolder.rotation.order = 'YXZ';
    [this.rider.root, this.grandma.root].forEach((r) =>
      r.traverse((o) => (o.castShadow = quality.shadows)),
    );
    this.scene.add(this.riderHolder, this.grandmaHolder);
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  setRenderScale(scale: number): void {
    this.renderScale = scale;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, this.quality.maxPixelRatio) * scale,
    );
    this.renderer.setSize(this.width, this.height, false);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, frame: SceneFrame): void {
    this.time += dt;
    const race = frame.race;
    const active = (kind: ActiveEvent['kind']) => frame.events.some((e) => e.kind === kind);

    this.track.sample(race.riderDist, this.riderSample);
    this.track.sample(race.grandmaDist, this.grandmaSample);
    this.placeRider(this.riderHolder, this.riderSample, RIDER_LANE);
    this.placeRider(this.grandmaHolder, this.grandmaSample, GRANDMA_LANE);
    this.rider.pose({
      dt,
      time: this.time,
      speed: race.riderSpeed,
      gradient: this.riderSample.gradient,
    });
    this.grandma.pose({
      dt,
      time: this.time,
      speed: race.grandmaSpeed,
      gradient: this.grandmaSample.gradient,
      rocket: race.rocket,
      waving: race.grandmaDist > race.riderDist || race.gameOver,
      selfie: active('selfie'),
      hasBaguette: !active('seagull'),
      catInBasket: !active('cat'),
    });

    this.updateActors(dt, frame);
    this.animated.forEach((a) => a.animate?.(dt, this.time));
    this.updateWeather(dt, active('rain'));
    this.world.clouds.position.x += dt * 3;
    if (this.world.water)
      this.world.water.position.y =
        (this.map.theme.water?.level ?? 0) + Math.sin(this.time * 0.8) * 0.04;

    this.updateCamera(dt, frame.surface);
    this.world.sky.position.copy(this.camera.position);
    this.sun.position.copy(this.riderHolder.position).add(this.tmpPos.set(60, 120, 40));
    this.sun.target.position.copy(this.riderHolder.position);
    this.renderer.render(this.scene, this.camera);
  }

  /** Grandma's head position in CSS pixels, for the speech bubble overlay. */
  grandmaHeadOnScreen(): { x: number; y: number } | null {
    this.headAnchor.set(0, 2.2, 0);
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
    this.actors.forEach(({ actor }) => disposeActor(actor));
    this.actors.clear();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => {
          if ('map' in m && m.map instanceof THREE.Texture) textures.add(m.map);
          m.dispose();
        });
      }
    });
    textures.forEach((t) => t.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private placeRider(holder: THREE.Group, s: TrackSample, lane: number): void {
    holder.position.set(
      s.x + Math.sin(s.heading) * lane,
      s.z + 0.03,
      -(s.y - Math.cos(s.heading) * lane),
    );
    holder.rotation.set(Math.atan(s.gradient), s.heading - Math.PI / 2, 0);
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

  private updateWeather(dt: number, raining: boolean): void {
    this.wetness = THREE.MathUtils.damp(this.wetness, raining ? 1 : 0, 0.8, dt);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.fogBase).lerp(this.fogRain, this.wetness * 0.8);
    fog.far = this.map.theme.fogFar * this.quality.viewDistance * (1 - this.wetness * 0.55);
    const sky = (this.world.sky.material as THREE.ShaderMaterial).uniforms;
    sky['top'].value.copy(this.skyTop).lerp(this.fogRain, this.wetness * 0.7);
    sky['horizon'].value.copy(this.skyHorizon).lerp(this.fogRain, this.wetness * 0.8);
    this.sun.intensity = 2.2 * (1 - this.wetness * 0.6);
  }

  private updateCamera(dt: number, surface: number): void {
    const mode =
      this.cameraMode === 'cinematic'
        ? CINEMATIC_SEQUENCE[Math.floor(this.time / CINEMATIC_SHOT_S) % CINEMATIC_SEQUENCE.length]
        : this.cameraMode;
    const s = this.riderSample;
    const fx = Math.cos(s.heading);
    const fz = -Math.sin(s.heading);
    const rx = Math.sin(s.heading);
    const rz = Math.cos(s.heading);
    const base = this.riderHolder.position;
    const pos = this.tmpPos;
    const look = this.tmpLook;
    switch (mode) {
      case 'chase':
        pos.set(base.x - fx * 7.5 + rx * 1.2, base.y + 2.8, base.z - fz * 7.5 + rz * 1.2);
        look.set(base.x + fx * 6, base.y + 1.1, base.z + fz * 6);
        break;
      case 'side':
        pos.set(base.x + rx * 8 - fx * 3, base.y + 1.8, base.z + rz * 8 - fz * 3);
        look.set(base.x - fx * 2, base.y + 1, base.z - fz * 2);
        break;
      case 'front':
        pos.set(base.x + fx * 9 - rx * 1.5, base.y + 1.9, base.z + fz * 9 - rz * 1.5);
        look.set(base.x - fx * 3, base.y + 1, base.z - fz * 3);
        break;
      case 'drone':
        pos.set(base.x - fx * 24 + rx * 6, base.y + 20, base.z - fz * 24 + rz * 6);
        look.set(base.x + fx * 14, base.y, base.z + fz * 14);
        break;
    }
    const ground = this.field.height(pos.x, -pos.z) + 1.2;
    pos.y = Math.max(pos.y, ground);
    if (!this.cameraReady) {
      this.camPos.copy(pos);
      this.camLook.copy(look);
      this.cameraReady = true;
    }
    const k = 1 - Math.exp(-3.5 * dt);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, Math.min(1, k * 1.5));
    this.camera.position.copy(this.camPos);
    if (surface > 1.2 && !this.reducedMotion) {
      const amp = 0.04 * Math.min(1, this.riderSample.distance ? 1 : 0);
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp;
    }
    this.camera.lookAt(this.camLook);
  }
}
