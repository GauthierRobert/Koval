/**
 * The same road ridden the other way: what a camera in front of the riders, looking back at
 * them, sees. A right-hand bend becomes a left-hand one, what stood on the left stands on the
 * right, and the place `d` of the road becomes `length - d`.
 */
import {
  AHEAD_M,
  Course,
  Placed,
  SAMPLE_M,
  TERRAIN_M,
  elevationAt,
  headingAt,
  terrainAt,
} from './sketch-course';

export function reverseCourse(course: Course): Course {
  const { length, loop } = course;
  if (!length) return course;
  const turn = headingAt(course, length) - headingAt(course, 0);
  // A place before the start line is the end of the lap on a loop, the start line otherwise.
  const real = (d: number) => (d >= 0 ? d : loop ? d + length : 0);
  const headingOf = (d: number) =>
    headingAt(course, real(d)) - (d < 0 && loop ? turn : 0) - headingAt(course, length);
  const n = course.z.length;
  const z = new Float32Array(n);
  const heading = new Float64Array(n);
  const lateral = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const d = length - i * SAMPLE_M;
    z[i] = elevationAt(course, real(d));
    heading[i] = headingOf(d);
    if (i > 0) lateral[i] = lateral[i - 1] + ((heading[i - 1] + heading[i]) / 2) * SAMPLE_M;
  }
  const terrain = new Uint8Array(course.terrain.length);
  for (let i = 0; i < terrain.length; i++)
    terrain[i] = terrainAt(course, real(length - (i + 0.5) * TERRAIN_M));
  const scenery: Placed[] = [];
  for (const item of course.scenery) {
    if (item.d > length) continue;
    const mirrored = { ...item, d: length - item.d, lateral: -item.lateral };
    scenery.push(mirrored);
    // The end of the lap is also what lies past the line, as on the road itself.
    if (loop && mirrored.d < AHEAD_M) scenery.push({ ...mirrored, d: mirrored.d + length });
  }
  scenery.sort((a, b) => a.d - b.d);
  return {
    ...course,
    z,
    heading,
    lateral,
    terrain,
    cobbles: course.cobbles.map(([from, to]) => [length - to, length - from]),
    scenery,
  };
}
