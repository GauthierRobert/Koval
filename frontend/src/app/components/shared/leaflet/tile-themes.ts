import * as L from 'leaflet';
import { Theme } from '../../../services/theme.service';
import { ensureLeafletStyles } from './leaflet-styles';

// Every map component imports this module: start loading Leaflet's CSS with the map chunk.
ensureLeafletStyles();

/**
 * Free base maps, no API key anywhere:
 *  1. OpenFreeMap vector tiles (open source, real light and dark styles) drawn by MapLibre GL,
 *     loaded lazily from `vector-base-layer.ts`.
 *  2. OpenStreetMap's own raster tiles when WebGL is missing or OpenFreeMap fails, darkened
 *     with a CSS filter in dark mode.
 * A failure is remembered for the tab so the next map starts on raster straight away.
 *
 * (CARTO basemaps were dropped: they now answer with an "API key needed" placeholder tile.)
 */
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const STORAGE_KEY = 'koval-map-tiles';
const RASTER = 'osm';

function rasterRemembered(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === RASTER;
  } catch {
    return false;
  }
}

function rememberRaster(): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, RASTER);
  } catch {
    // Private mode: try vector again next time.
  }
}

let webglSupport: boolean | undefined;
function hasWebGL(): boolean {
  if (webglSupport === undefined) {
    try {
      const canvas = document.createElement('canvas');
      webglSupport = !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

/** OpenStreetMap raster tiles; OSM has no dark style, so dim them with a filter instead. */
function createRasterLayer(theme: Theme): L.TileLayer {
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
    className: theme === 'dark' ? 'koval-tiles-dim' : '',
  });
}

/** Base map layer for the theme: OpenFreeMap vector tiles, falling back to OSM raster. */
export function createBaseLayer(theme: Theme): L.Layer {
  if (rasterRemembered() || !hasWebGL()) return createRasterLayer(theme);

  const group = L.layerGroup();
  let current: L.Layer | null = null;
  const show = (layer: L.Layer) => {
    if (current) group.removeLayer(current);
    current = layer;
    group.addLayer(layer);
  };
  const toRaster = () => {
    rememberRaster();
    show(createRasterLayer(theme));
  };

  import('./vector-base-layer')
    .then(({ createVectorLayer }) => show(createVectorLayer(theme, () => setTimeout(toRaster))))
    .catch(toRaster);
  return group;
}
