/**
 * The game's picture, whichever engine draws it: the 3D ride where the machine can carry it,
 * else the WebGPU painting (and, when that cannot draw either, the game's map). If the 3D ride
 * fails while loading, the painting takes its place with the same road and settings.
 */
import type { OutfitId } from '../engine/outfits';
import type { Course } from '../sketch/sketch-course';
import type { PerfReport } from '../sketch/sketch-engine';
import type { QualityLevel } from '../sketch/sketch-quality';
import { SceneOptions, SketchScene } from '../sketch/sketch-scene';
import type { RideState } from '../sketch/sketch-world';
import type { WonderId } from '../engine/wonders';
import type { LoadingStep } from './loading-steps';
import type { RidePicture, SettingsChange } from './ride-picture';
import { Ride3dScene } from './ride3d-scene';
import { canRide3d } from './ride3d-support';

export class RideScene implements RidePicture {
  private picture: RidePicture;
  private threeD: boolean;
  private last?: { stage: HTMLElement; course: Course; options: SceneOptions };
  private disposed = false;

  /**
   * `onChange` is called whenever `shown`, `loading`, `perf` or `activeQuality` change;
   * `onLower` when slow frames made the painting step down to a lower tier; `onGust` when a
   * gust of so many seconds goes through the 3D ride, `onWonder` when one of its wonders comes
   * in sight.
   */
  constructor(
    private readonly onChange: () => void,
    private readonly onLower: (level: QualityLevel, paceMs?: number) => void = () => undefined,
    onGust: (seconds: number) => void = () => undefined,
    onWonder: (wonder: WonderId) => void = () => undefined,
    supported: () => boolean = canRide3d,
  ) {
    this.threeD = supported();
    this.picture = this.threeD
      ? new Ride3dScene(onChange, (why) => this.paintInstead(why), onGust, onWonder)
      : new SketchScene(onChange, onLower);
  }

  get shown(): boolean {
    return this.picture.shown;
  }
  get activeQuality(): QualityLevel | null {
    return this.picture.activeQuality;
  }
  get loading(): number | null {
    return this.picture.loading;
  }
  get step(): LoadingStep {
    return this.picture.step;
  }
  get perf(): PerfReport | null {
    return this.picture.perf;
  }
  /** Which engine draws, for the frame-time readout. */
  get engine(): string {
    return this.threeD ? 'godot' : 'webgpu';
  }

  start(stage: HTMLElement, course: Course, options: SceneOptions): void {
    if (this.disposed) return;
    this.last = { stage, course, options };
    this.picture.start(stage, course, options);
  }

  setCourse(course: Course): void {
    if (this.last) this.last.course = course;
    this.picture.setCourse(course);
  }

  report(state: Omit<RideState, 'at'>): void {
    this.picture.report(state);
  }

  update(change: SettingsChange): void {
    if (this.last && change.ambiance) this.last.options.ambiance = change.ambiance;
    this.picture.update(change);
  }

  setOutfits(outfits: readonly OutfitId[]): void {
    if (this.last) this.last.options.outfits = outfits;
    this.picture.setOutfits(outfits);
  }

  capture(): Promise<HTMLCanvasElement | null> {
    return this.picture.capture();
  }

  retry(): void {
    this.picture.retry();
  }

  teardown(): void {
    this.picture.teardown();
    this.last = undefined;
  }

  dispose(): void {
    this.disposed = true;
    this.picture.dispose();
    this.last = undefined;
  }

  private paintInstead(why: string): void {
    if (this.disposed) return;
    console.warn(`The 3D ride cannot be drawn here (${why}): painting it instead.`);
    this.threeD = false;
    this.picture = new SketchScene(this.onChange, this.onLower);
    if (this.last) this.picture.start(this.last.stage, this.last.course, this.last.options);
    this.onChange();
  }
}
