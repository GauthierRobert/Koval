/**
 * What the game asks of whatever draws the ride: put it on the stage, hand it a road, report
 * the ride, change a setting, take a photo. Two engines answer: the 3D ride (`Ride3dScene`,
 * Godot in a frame of its own) and the older WebGPU painting (`SketchScene`).
 */
import type { OutfitId } from '../engine/outfits';
import type { Course } from '../sketch/sketch-course';
import type { PerfReport, SketchSettings } from '../sketch/sketch-engine';
import type { QualityLevel } from '../sketch/sketch-quality';
import type { LoadingStep } from './loading-steps';
import type { SceneOptions } from '../sketch/sketch-scene';
import type { RideState } from '../sketch/sketch-world';

export type SettingsChange = Partial<Omit<SketchSettings, 'outfits' | 'quality' | 'autoQuality'>>;

export interface RidePicture {
  /** False when it cannot draw at all: the game falls back to its map. */
  readonly shown: boolean;
  readonly activeQuality: QualityLevel | null;
  /** How far the ride's preparation has got (0..1), null once the first frame is on screen. */
  readonly loading: number | null;
  /** What it is busy with while it loads. */
  readonly step: LoadingStep;
  /** How the picture was drawn over the last second, when the readout was asked for. */
  readonly perf: PerfReport | null;
  start(stage: HTMLElement, course: Course, options: SceneOptions): void;
  setCourse(course: Course): void;
  report(state: Omit<RideState, 'at'>): void;
  update(change: SettingsChange): void;
  setOutfits(outfits: readonly OutfitId[]): void;
  capture(): Promise<HTMLCanvasElement | null>;
  retry(): void;
  teardown(): void;
  dispose(): void;
}
