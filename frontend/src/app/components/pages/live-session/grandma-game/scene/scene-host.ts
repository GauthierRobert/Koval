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
const TIER_ORDER: readonly QualityLevel[] = ['low', 'medium', 'high'];

function lowestOf(a: QualityLevel, b?: QualityLevel): QualityLevel {
  return b && TIER_ORDER.indexOf(b) < TIER_ORDER.indexOf(a) ? b : a;
}

export class SceneHost {
  show3d = supportsWebGL2();
  activeQuality: QualityLevel | null = null;
  private scene?: GrandmaScene;
  private stage?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private readonly governor = new FpsGovernor();
  private contextLosses = 0;
  private outfits: readonly OutfitId[] = [];
  private disposed = false;
  private build = 0;

  /** `onChange` is called whenever show3d / activeQuality change (refresh the view). */
  constructor(private readonly onChange: () => void) {}

  async start(
    stage: HTMLElement,
    map: RouteMap,
    track: RouteTrack,
    preference: QualityPreference,
    camera: CameraMode,
    level?: QualityLevel,
    autoCeiling?: QualityLevel,
    outfits: readonly OutfitId[] = this.outfits,
  ): Promise<void> {
    this.outfits = outfits;
    this.teardown();
    this.stage = stage;
    if (!this.show3d) return;
    const build = ++this.build;
    const quality =
      level ?? (preference === 'auto' ? lowestOf(detectQuality(), autoCeiling) : preference);
    try {
      // Three.js is only downloaded when someone actually rides.
      const { GrandmaScene } = await import('./grandma-scene');
      if (this.disposed || build !== this.build) return;
      this.scene = new GrandmaScene(stage, map, track, QUALITY[quality], () =>
        this.onContextLost(map, track, preference, camera),
      );
      this.scene.setCameraMode(camera);
      this.scene.setOutfits(this.outfits);
      this.activeQuality = quality;
      this.governor.reset(QUALITY[quality].minRenderScale);
      this.resizeObserver = new ResizeObserver(() =>
        this.scene?.resize(stage.clientWidth, stage.clientHeight),
      );
      this.resizeObserver.observe(stage);
      this.scene.resize(stage.clientWidth, stage.clientHeight);
    } catch {
      this.show3d = false;
    }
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
    if (!this.scene) return null;
    this.scene.render(dt, frame);
    if (!measured) return null;
    const advice = this.governor.sample(dt);
    if (advice === 'scale') this.scene.setRenderScale(this.governor.renderScale);
    if (advice === 'tier' && preference === 'auto' && this.activeQuality)
      return lowerQuality(this.activeQuality);
    return null;
  }

  grandmaHeadOnScreen(): { x: number; y: number } | null {
    return this.scene?.grandmaHeadOnScreen() ?? null;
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
