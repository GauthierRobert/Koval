/**
 * Reading GPX course files picked on any device.
 *
 * Phones are the reason this exists: iOS and Android file pickers do not know the `.gpx`
 * extension, so `accept=".gpx"` greys the files out (or hides them), and files that come
 * from Drive, mail or messaging apps often lose their extension or arrive as `text/plain`
 * or `application/octet-stream`. We therefore never trust the name or the MIME type: the
 * content says whether it is a GPX course, and the file sent to the backend is rebuilt
 * with a `.gpx` name and the GPX MIME type so server-side checks pass too.
 */

export interface GpxCourse {
  /** File to upload: always named `*.gpx` with the GPX MIME type. */
  file: File;
  /** Name shown to the athlete (the original file name). */
  name: string;
  /** Course name from the GPX metadata, when present. */
  title: string | null;
  distanceKm: number;
  /** Positive elevation change in metres, or null when the track has no elevation. */
  elevationGainM: number | null;
  pointCount: number;
}

export type GpxErrorCode = 'NOT_GPX' | 'NO_POINTS' | 'TOO_LARGE' | 'UNREADABLE';

export class GpxFileError extends Error {
  constructor(readonly code: GpxErrorCode) {
    super(code);
    this.name = 'GpxFileError';
  }
}

/** Larger than any real race course; matches the backend multipart limit headroom. */
export const GPX_MAX_BYTES = 20 * 1024 * 1024;
const GPX_MIME = 'application/gpx+xml';
/**
 * The climb is measured like the plan's (backend `GpxParser` and `PacingGenerationService`):
 * elevation smoothed over 100 m, then read every 200 m on a bike course and every 50 m on a run.
 * The form and the plan must show the same figure for the same file.
 */
const SMOOTHING_RADIUS_M = 100;
const CLIMB_STEP_M = { bike: 200, run: 50 };
export type CourseLeg = keyof typeof CLIMB_STEP_M;

/**
 * Value for the file input's `accept` attribute. Touch devices get none at all (any file
 * can be picked, the content is checked afterwards); desktops get a filter that still lists
 * GPX files saved with an XML type.
 */
export function gpxAcceptAttribute(
  coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
): string | null {
  return coarsePointer ? null : `.gpx,${GPX_MIME},application/xml,text/xml`;
}

export async function readGpxCourse(file: File, leg: CourseLeg = 'bike'): Promise<GpxCourse> {
  if (file.size > GPX_MAX_BYTES) throw new GpxFileError('TOO_LARGE');
  let text: string;
  try {
    text = await readText(file);
  } catch {
    throw new GpxFileError('UNREADABLE');
  }
  const course = parseGpxCourse(text, leg);
  return {
    ...course,
    name: file.name || 'course.gpx',
    file: new File([text], gpxFileName(file.name), { type: GPX_MIME }),
  };
}

export function parseGpxCourse(
  text: string,
  leg: CourseLeg = 'bike',
): Omit<GpxCourse, 'file' | 'name'> {
  if (!/<gpx[\s>]/i.test(text.slice(0, 4096))) throw new GpxFileError('NOT_GPX');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new GpxFileError('NOT_GPX');

  let points = byLocalName(doc, 'trkpt');
  if (points.length < 2) points = byLocalName(doc, 'rtept');
  const coords = points
    .map((el) => ({
      lat: Number(el.getAttribute('lat')),
      lon: Number(el.getAttribute('lon')),
      ele: elevationOf(el),
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (coords.length < 2) throw new GpxFileError('NO_POINTS');

  const distances = [0];
  for (let i = 1; i < coords.length; i++) {
    distances.push(distances[i - 1] + haversineM(coords[i - 1], coords[i]));
  }

  return {
    title: courseTitle(doc),
    distanceKm: distances[distances.length - 1] / 1000,
    elevationGainM: elevationGain(
      coords.map((p, i) => ({ distance: distances[i], ele: p.ele })),
      CLIMB_STEP_M[leg],
    ),
    pointCount: coords.length,
  };
}

export function gpxFileName(name: string | undefined): string {
  const base = (name ?? '').trim() || 'course';
  return /\.gpx$/i.test(base) ? base : `${base.replace(/\.(xml|txt)$/i, '')}.gpx`;
}

function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  // Older WebViews: Blob.text() is missing.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

/** GPX files may declare a namespace prefix; match on the local name only. */
function byLocalName(doc: Document, name: string): Element[] {
  const ns = doc.getElementsByTagNameNS('*', name);
  return Array.from(ns.length ? ns : doc.getElementsByTagName(name));
}

function elevationOf(point: Element): number | null {
  const ele = Array.from(point.children).find((c) => c.localName === 'ele');
  const value = ele ? Number(ele.textContent) : NaN;
  return Number.isFinite(value) ? value : null;
}

function courseTitle(doc: Document): string | null {
  for (const parent of ['trk', 'rte', 'metadata']) {
    const el = byLocalName(doc, parent)[0];
    const name = el && Array.from(el.children).find((c) => c.localName === 'name');
    const text = name?.textContent?.trim();
    if (text) return text;
  }
  return null;
}

interface ElevationPoint {
  distance: number;
  ele: number;
}

function elevationGain(
  points: { distance: number; ele: number | null }[],
  stepM: number,
): number | null {
  const known = points.filter((p): p is ElevationPoint => p.ele !== null);
  if (known.length < 2) return null;
  const smoothed = smoothElevation(known);
  const total = smoothed[smoothed.length - 1].distance;
  let gain = 0;
  let index = 0;
  let previous = smoothed[0].ele;
  for (let distance = stepM; distance - stepM < total; distance += stepM) {
    const at = Math.min(distance, total);
    while (index < smoothed.length - 2 && smoothed[index + 1].distance < at) index++;
    const ele = between(smoothed[index], smoothed[index + 1], at);
    gain += Math.max(0, ele - previous);
    previous = ele;
  }
  return Math.round(gain);
}

/** Average around each point, nearer points counting more, so GPS noise adds no climb. */
function smoothElevation(points: ElevationPoint[]): ElevationPoint[] {
  const sigma = SMOOTHING_RADIUS_M / 2;
  let first = 0;
  return points.map(({ distance }) => {
    while (distance - points[first].distance > SMOOTHING_RADIUS_M) first++;
    let weights = 0;
    let sum = 0;
    for (let j = first; j < points.length; j++) {
      const d = points[j].distance - distance;
      if (d > SMOOTHING_RADIUS_M) break;
      const weight = Math.exp(-(d * d) / (2 * sigma * sigma));
      weights += weight;
      sum += weight * points[j].ele;
    }
    return { distance, ele: sum / weights };
  });
}

function between(a: ElevationPoint, b: ElevationPoint, distance: number): number {
  const length = b.distance - a.distance;
  if (length <= 0) return b.ele;
  const fraction = Math.min(1, Math.max(0, (distance - a.distance) / length));
  return a.ele + fraction * (b.ele - a.ele);
}

function haversineM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
