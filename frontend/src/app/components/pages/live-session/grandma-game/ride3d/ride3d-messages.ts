/** What goes over to the 3D ride and what comes back (see /godot/live/live.gd). Plain JSON. */
import type { Course } from '../sketch/sketch-course';
import { SAMPLE_M } from '../sketch/sketch-course';
import type { WonderId } from '../engine/wonders';
import type { LoadingStep } from './loading-steps';
import type { PerfReport } from '../sketch/sketch-engine';
import type { QualityLevel } from '../sketch/sketch-quality';

export type Ride3dReply =
  | { type: 'awake' }
  | { type: 'progress'; step: LoadingStep; done: number }
  | { type: 'drawn' }
  /** A gust goes through the picture, this long. */
  | { type: 'gust'; seconds: number }
  /** A wonder of the road comes in sight, for the first time on this ride. */
  | { type: 'wonder'; kind: WonderId }
  | { type: 'failed'; why?: string }
  | { type: 'capture'; id: number; data: string }
  | { type: 'perf'; report: Omit<PerfReport, 'quality'> };

/** A new stretch comes every 2.5 km: this much road is more than the ride needs until then. */
const SENT_M = 6500;

/** Most pixels of the 3D picture by tier; under them it finds the size that keeps its pace. */
export const RIDE3D_PIXELS: Record<QualityLevel, number> = {
  low: 700_000,
  medium: 1_200_000,
  high: 2_100_000,
  ultra: 3_700_000,
};

const round = (value: number, digits: number): number => +value.toFixed(digits);

/** The stretch of road in as few characters as it takes: only what the 3D ride reads. */
export function courseMessage(course: Course): object {
  const end = course.origin + SENT_M;
  const samples = Math.min(course.z.length, Math.ceil(SENT_M / SAMPLE_M) + 1);
  const until = <T extends { from: number }>(items: readonly T[] | undefined): T[] =>
    (items ?? []).filter((item) => item.from < end);
  return {
    id: course.id,
    origin: course.origin,
    length: Math.min(course.length, end),
    z: Array.from(course.z.subarray(0, samples), (v) => round(v, 2)),
    heading: Array.from(course.heading.subarray(0, samples), (v) => round(v, 4)),
    cobbles: course.cobbles.filter(([from]) => from < end),
    zones: until(course.zones),
    looks: course.looks.map(({ key, water }) => ({ key, water })),
    features: until(course.features),
    houses: (course.houses ?? []).filter((house) => house.d < end),
    scenery: course.scenery
      .filter((item) => item.d < end)
      .map(({ d, kind, size, lateral, label, lift }) => ({
        d: round(d, 1),
        kind,
        size: round(size, 2),
        lateral: round(lateral, 1),
        label,
        lift,
      })),
  };
}
