import type { GrandmaScene, SceneFrame } from './grandma-scene';
import { CameraMode } from './camera-modes';
import {
  detectQuality,
  FpsGovernor,
  lowerQuality,
  QUALITY,
  QualityLevel,
  QualityPreference,
  supportsWebGL2,
} from './quality';
import type { OutfitId } from '../engine/cookie-jar';
import { RouteTrack } from '../engine/route-track';
import { RouteMap } from '../maps/map-types';

/**
 * Lifecycle of the 3D view: lazy-loads Three.js, picks a quality tier, steps it down when
 * frames are slow, rebuilds after a lost GPU context and falls back to 2D map mode when
 * 3D is impossible. Keeps the Angular component free of rendering plumbing.
 */
type SceneModule = typeof import('./grandma-scene');
let sceneModule: Promise<SceneModule> | undefined;

/**
 * The 3D chunk (Three.js and the scene code), downloaded once. Called early by
 * `prefetchGrandmaScene` so the ride does not wait for it; a failed download is retried
 * on the next call.
 */
export function loadSceneModule(): Promise<SceneModule> {
  sceneModule ??= import('./grandma-scene').catch((error: unknown) => {
    sceneModule = undefined;
    throw error;
  });
  return sceneModule;
}

const TIER_ORDER: readonly QualityLevel[] = ['low', 'medium', 'high'];

function lowestOf(a: QualityLevel, b?: QualityLevel): QualityLevel {
  return b && TIER_ORDER.indexOf(b) < TIER_ORDER.indexOf(a) ? b : a;
}

export class SceneHost {
  show3d = supportsWebGL2();
  activeQuality: QualityLevel | null = null;
  /** Build progress 0..1 while the world is being built, null otherwise. */
  loading: number | null = null;
  private scene?: GrandmaScene;
  /** True while shaders compile after a tier change: frames are skipped, the last one stays. */
  private compiling = false;
  private stage?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private readonly governor = new FpsGovernor();
  private contextLosses = 0;
  private outfits: readonly OutfitId[] = [];
  /** Set before `start`: the ride races a ghost, drawn as a see-through rider. */
  ghost = false;
  private disposed = false;
  private build = 0;

  /**
   * `onChange` is called whenever show3d / activeQuality change (refresh the view);
   * `onScale` when slow frames made the governor lower the resolution on a tier.
   */
  constructor(
    private readonly onChange: () => void,
    private readonly onScale: (level: QualityLevel, scale: number) => void = () => undefined,
  ) {}

  async start(
    stage: HTMLElement,
    map: RouteMap,
    track: RouteTrack,
    preference: QualityPreference,
    camera: CameraMode,
    level?: QualityLevel,
    autoCeiling?: QualityLevel,
    outfits: readonly OutfitId[] = this.outfits,
    /** Resolution this device settled on for a tier on an earlier ride. */
    knownScale?: { level: QualityLevel; scale: number },
  ): Promise<void> {
    this.outfits = outfits;
    this.teardown();
    this.stage = stage;
    if (!this.show3d) return;
    const build = ++this.build;
    const quality =
      level ?? (preference === 'auto' ? lowestOf(detectQuality(), autoCeiling) : preference);
    this.loading = 0;
    this.onChange();
    try {
      // Three.js is only downloaded when someone actually rides (or about to: see prefetch).
      const { GrandmaScene } = await loadSceneModule();
      if (this.disposed || build !== this.build) return;
      const scene: GrandmaScene = new GrandmaScene(stage, map, track, QUALITY[quality], () => {
        // A scene that was already replaced (quality change, new route) is not a crash.
        if (scene === this.scene) this.onContextLost(map, track, preference, camera);
      });
      this.scene = scene;
      scene.setCameraMode(camera);
      scene.setOutfits(this.outfits);
      if (this.ghost) scene.enableGhost();
      scene.resize(stage.clientWidth, stage.clientHeight);
      const built = await scene.build((done) => {
        this.loading = done;
        this.onChange();
      });
      if (!built || this.disposed || build !== this.build) return;
      this.activeQuality = quality;
      this.governor.reset(
        QUALITY[quality].minRenderScale,
        knownScale?.level === quality ? knownScale.scale : 1,
      );
      scene.setRenderScale(this.governor.renderScale);
      this.resizeObserver = new ResizeObserver(() =>
        scene.resize(stage.clientWidth, stage.clientHeight),
      );
      this.resizeObserver.observe(stage);
    } catch {
      if (build !== this.build) return;
      this.teardown();
      this.show3d = false;
    }
    this.loading = null;
    this.onChange();
  }

  /**
   * Render one frame; returns a lower tier to rebuild with when the device struggles.
   * `measured` is false for frames deliberately slowed down (paused ride): not judged.
   */
  render(
    dt: number,
    frame: SceneFrame,
    preference: QualityPreference,
    measured = true,
  ): QualityLevel | null {
    if (!this.scene || this.loading !== null || this.compiling) return null;
    this.scene.render(dt, frame);
    if (!measured) return null;
    const advice = this.governor.sample(dt);
    if (advice === 'scale') {
      this.scene.setRenderScale(this.governor.renderScale);
      if (preference === 'auto' && this.activeQuality)
        this.onScale(this.activeQuality, this.governor.renderScale);
    }
    if (advice === 'tier' && preference === 'auto' && this.activeQuality)
      return lowerQuality(this.activeQuality);
    return null;
  }

  /** The frame on screen as a 2D canvas, for the photo mode (null without a 3D scene). */
  capture(): HTMLCanvasElement | null {
    return this.loading === null && !this.compiling ? (this.scene?.capture() ?? null) : null;
  }

  grandmaHeadOnScreen(): { x: number; y: number } | null {
    return this.scene?.grandmaHeadOnScreen() ?? null;
  }

  /**
   * Steps the running scene down to `level` in place (no world rebuild, no loading
   * screen). Shaders that change compile in the background; the ride keeps going.
   */
  async degrade(level: QualityLevel): Promise<void> {
    const scene = this.scene;
    if (!scene || this.compiling) return;
    this.compiling = true;
    try {
      await scene.degrade(QUALITY[level]);
    } finally {
      this.compiling = false;
    }
    if (scene !== this.scene) return;
    this.activeQuality = level;
    this.governor.reset(QUALITY[level].minRenderScale);
    this.onChange();
  }

  setOutfits(outfits: readonly OutfitId[]): void {
    this.outfits = outfits;
    this.scene?.setOutfits(outfits);
  }

  setCamera(mode: CameraMode): void {
    this.scene?.setCameraMode(mode);
  }

  retry(): void {
    this.contextLosses = 0;
    this.show3d = supportsWebGL2();
  }

  teardown(): void {
    this.build++;
    this.loading = null;
    this.compiling = false;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.scene?.dispose();
    this.scene = undefined;
  }

  dispose(): void {
    this.disposed = true;
    this.teardown();
  }

  private onContextLost(
    map: RouteMap,
    track: RouteTrack,
    preference: QualityPreference,
    camera: CameraMode,
  ): void {
    if (this.disposed) return;
    this.contextLosses++;
    if (this.contextLosses >= 2 || !this.stage) {
      this.teardown();
      this.show3d = false;
      this.onChange();
      return;
    }
    const stage = this.stage;
    setTimeout(() => void this.start(stage, map, track, preference, camera, 'low'), 1000);
  }
}
