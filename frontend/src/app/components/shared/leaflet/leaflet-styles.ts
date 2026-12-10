/**
 * Leaflet's stylesheet is built as its own bundle (`leaflet.css`, see angular.json) instead of
 * joining the global styles every page blocks on: only the map components need it. Adds the
 * stylesheet once, the first time a map module loads.
 */
export const LEAFLET_STYLESHEET = 'leaflet.css';

export function ensureLeafletStyles(doc: Document | undefined = globalThis.document): void {
  if (!doc || doc.querySelector('link[data-leaflet-styles]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = LEAFLET_STYLESHEET;
  link.dataset['leafletStyles'] = '';
  doc.head.appendChild(link);
}
