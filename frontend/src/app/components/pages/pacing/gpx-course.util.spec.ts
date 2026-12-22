import { describe, expect, it } from 'vitest';
import {
  gpxAcceptAttribute,
  gpxFileName,
  GpxFileError,
  parseGpxCourse,
  readGpxCourse,
} from './gpx-course.util';

const TRACK = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Hill loop</name><trkseg>
    <trkpt lat="43.7000" lon="7.2600"><ele>10</ele></trkpt>
    <trkpt lat="43.7090" lon="7.2600"><ele>60</ele></trkpt>
    <trkpt lat="43.7180" lon="7.2600"><ele>40</ele></trkpt>
    <trkpt lat="43.7270" lon="7.2600"><ele>141</ele></trkpt>
  </trkseg></trk>
</gpx>`;

describe('parseGpxCourse', () => {
  it('reads distance, climb and course name from a track', () => {
    const course = parseGpxCourse(TRACK);
    expect(course.pointCount).toBe(4);
    expect(course.distanceKm).toBeCloseTo(3.0, 1);
    expect(course.elevationGainM).toBe(151);
    expect(course.title).toBe('Hill loop');
  });

  it('measures the climb like the plan: smoothed, then read every 200 m or 50 m', () => {
    // 100 points 10 m apart on a flat road, one of them with a 10 m altitude spike.
    const points = Array.from({ length: 100 }, (_, i) => {
      const ele = i === 50 ? 110 : 100;
      return `<trkpt lat="${(i * 10) / 111194.93}" lon="0"><ele>${ele}</ele></trkpt>`;
    }).join('');
    const track = `<gpx><trk><trkseg>${points}</trkseg></trk></gpx>`;
    expect(parseGpxCourse(track, 'bike').elevationGainM).toBe(0);
    expect(parseGpxCourse(track, 'run').elevationGainM).toBe(1);
  });

  it('falls back to route points and handles missing elevation', () => {
    const route = `<gpx><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="0.01"/></rte></gpx>`;
    const course = parseGpxCourse(route);
    expect(course.pointCount).toBe(2);
    expect(course.distanceKm).toBeCloseTo(1.11, 1);
    expect(course.elevationGainM).toBeNull();
  });

  it('rejects files that are not GPX', () => {
    expect(() => parseGpxCourse('{"type":"FeatureCollection"}')).toThrowError(GpxFileError);
    expect(() => parseGpxCourse('<gpx><trk><trkseg>')).toThrowError(GpxFileError);
  });

  it('rejects GPX without a course', () => {
    try {
      parseGpxCourse('<gpx><wpt lat="1" lon="1"/></gpx>');
      expect.unreachable();
    } catch (e) {
      expect((e as GpxFileError).code).toBe('NO_POINTS');
    }
  });
});

describe('readGpxCourse', () => {
  it('accepts a GPX shared by a phone without extension or type, and normalises it', async () => {
    const picked = new File([TRACK], 'Download', { type: 'application/octet-stream' });
    const course = await readGpxCourse(picked);
    expect(course.name).toBe('Download');
    expect(course.file.name).toBe('Download.gpx');
    expect(course.file.type).toBe('application/gpx+xml');
    expect(course.pointCount).toBe(4);
  });

  it('rejects a non-GPX file whatever its name', async () => {
    const picked = new File(['hello'], 'route.gpx', { type: 'text/plain' });
    await expect(readGpxCourse(picked)).rejects.toMatchObject({ code: 'NOT_GPX' });
  });
});

describe('gpxFileName', () => {
  it('keeps or adds the .gpx extension', () => {
    expect(gpxFileName('Nice.GPX')).toBe('Nice.GPX');
    expect(gpxFileName('Nice.xml')).toBe('Nice.gpx');
    expect(gpxFileName('Nice')).toBe('Nice.gpx');
    expect(gpxFileName('')).toBe('course.gpx');
  });
});

describe('gpxAcceptAttribute', () => {
  it('does not filter the picker on touch devices', () => {
    expect(gpxAcceptAttribute(true)).toBeNull();
    expect(gpxAcceptAttribute(false)).toContain('.gpx');
  });
});
