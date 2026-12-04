import * as L from 'leaflet';
import { Theme } from '../../../services/theme.service';

/**
 * Free base-map tiles, no API key. CARTO first (light and dark styles); if its tiles fail
 * (blocked, rate-limited, down), the layer switches by itself to OpenStreetMap's own tiles,
 * darkened with a CSS filter in dark mode. The working provider is remembered for the tab so
 * the next map starts on it straight away.
 */
interface TileProvider {
  id: 'carto' | 'osm';
  url: (theme: Theme) => string;
  options: L.TileLayerOptions;
  /** OSM has no dark style: dim it with a filter instead. */
  filterDark: boolean;
}

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const PROVIDERS: TileProvider[] = [
  {
    id: 'carto',
    url: (theme) =>
      theme === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    options: {
      attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
      subdomains: 'abcd',
      maxZoom: 19,
    },
    filterDark: false,
  },
  {
    id: 'osm',
    url: () => 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: { attribution: OSM_ATTRIBUTION, maxZoom: 19 },
    filterDark: true,
  },
];

const STORAGE_KEY = 'koval-map-tiles';
/** Failed tiles (with none loaded) before giving up on a provider. */
const MAX_ERRORS = 3;

function startIndex(): number {
  try {
    const i = PROVIDERS.findIndex((p) => p.id === sessionStorage.getItem(STORAGE_KEY));
    return Math.max(0, i);
  } catch {
    return 0;
  }
}

function remember(id: TileProvider['id']): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode: just start from CARTO next time.
  }
}

/** Base map layer for the theme, with automatic fallback to the next free provider. */
export function createBaseLayer(theme: Theme): L.TileLayer {
  let index = startIndex();
  let errors = 0;
  let loaded = 0;
  const provider = () => PROVIDERS[index];
  const className = () => (provider().filterDark && theme === 'dark' ? 'koval-tiles-dim' : '');

  const layer = L.tileLayer(provider().url(theme), {
    ...provider().options,
    className: className(),
  });

  layer.on('tileload', () => {
    loaded++;
    if (loaded === 1) remember(provider().id);
  });
  layer.on('tileerror', () => {
    errors++;
    if (loaded > 0 || errors < MAX_ERRORS || index >= PROVIDERS.length - 1) return;
    const map = (layer as unknown as { _map?: L.Map })._map;
    const previous = provider();
    index++;
    errors = 0;
    remember(provider().id);
    L.Util.setOptions(layer, { ...provider().options, className: className() });
    const container = layer.getContainer();
    if (container) {
      container.classList.toggle('koval-tiles-dim', className() !== '');
    }
    if (map?.attributionControl) {
      map.attributionControl.removeAttribution(previous.options.attribution ?? '');
      map.attributionControl.addAttribution(provider().options.attribution ?? '');
    }
    layer.setUrl(provider().url(theme));
  });
  return layer;
}
