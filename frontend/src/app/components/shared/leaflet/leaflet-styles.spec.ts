import { describe, expect, it } from 'vitest';
import { ensureLeafletStyles, LEAFLET_STYLESHEET } from './leaflet-styles';

describe('ensureLeafletStyles', () => {
  it('adds the Leaflet stylesheet once', () => {
    const doc = document.implementation.createHTMLDocument('maps');
    ensureLeafletStyles(doc);
    ensureLeafletStyles(doc);
    const links = doc.head.querySelectorAll('link[rel="stylesheet"]');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe(LEAFLET_STYLESHEET);
  });
});
