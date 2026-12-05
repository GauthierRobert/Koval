import * as L from 'leaflet';
import { MaplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { Theme } from '../../../services/theme.service';

/**
 * OpenFreeMap vector base map (open source, free, no API key, no usage limits), drawn by
 * MapLibre GL inside Leaflet. Loaded lazily by `tile-themes.ts` so maps pay for MapLibre only
 * when one is shown.
 */
const STYLE_URL: Record<Theme, string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/liberty',
};

/**
 * Vector base layer for the theme. `onFail` runs once when the style or its first tiles can't
 * load (blocked, offline, WebGL context lost), so the caller can switch to raster tiles.
 */
export function createVectorLayer(theme: Theme, onFail: () => void): L.Layer {
  const layer = new MaplibreGL({
    style: STYLE_URL[theme],
    interactive: false,
  });
  layer.on('add', () => {
    const glMap = layer.getMaplibreMap();
    let loaded = false;
    let failed = false;
    const fail = () => {
      if (loaded || failed) return;
      failed = true;
      onFail();
    };
    glMap.once('load', () => (loaded = true));
    // Listening to `error` also stops MapLibre from logging it to the console.
    glMap.on('error', fail);
    glMap.on('webglcontextlost', fail);
  });
  return layer;
}
