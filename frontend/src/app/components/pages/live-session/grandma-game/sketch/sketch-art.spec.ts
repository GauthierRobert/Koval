import { describe, expect, it } from 'vitest';
import { ArtNode, parseArt } from './sketch-art';
import { SheetPacker, atlasSide } from './sketch-atlas';
import { ART_FILES, POLE_ARM, spriteHeightM } from './sketch-sprites';

const DRAWN = new Set(['line', 'polyline', 'polygon', 'ellipse', 'circle', 'path', 'text', 'g']);

function flatten(nodes: ArtNode[]): ArtNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}

describe('sketch art', () => {
  it('reads a drawing: box, height, shapes and their attributes', () => {
    const art = parseArt(`<?xml version="1.0"?>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="-10 -100 40 110" data-height-m="3.5">
        <!-- a comment -->
        <line x1="0" y1="0" x2="0" y2="-90" stroke-width="1"/>
        <g data-role="blob"><circle cx="1" cy="-2" r="3"/></g>
        <text x="0" y="-5">PAIN</text>
      </svg>`);
    expect(art.box).toEqual([-10, -100, 30, 10]);
    expect(art.heightM).toBe(3.5);
    expect(art.nodes.map((n) => n.tag)).toEqual(['line', 'g', 'text']);
    expect(art.nodes[0].attrs['stroke-width']).toBe('1');
    expect(art.nodes[1].children[0].attrs['r']).toBe('3');
    expect(art.nodes[2].text).toBe('PAIN');
  });

  it('refuses a file without a viewBox', () => {
    expect(() => parseArt('<svg><line/></svg>')).toThrow();
  });

  it.each(Object.entries(ART_FILES))('%s.svg only uses what the pen can draw', (kind, file) => {
    const art = parseArt(file);
    const nodes = flatten(art.nodes);
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) expect(DRAWN.has(n.tag), `<${n.tag}> in ${kind}.svg`).toBe(true);
    // The foot stands on the origin, inside the box.
    expect(art.box[0]).toBeLessThan(0);
    expect(art.box[2]).toBeGreaterThan(0);
    expect(art.box[3]).toBeGreaterThan(0);
    expect(spriteHeightM(kind as keyof typeof ART_FILES)).toBeGreaterThan(0);
    for (const n of nodes.filter((x) => x.tag === 'polygon' || x.tag === 'polyline')) {
      const count = (n.attrs['points'] ?? '').split(/[\s,]+/).filter(Boolean);
      expect(count.length % 2).toBe(0);
      expect(count.every((v) => Number.isFinite(Number(v)))).toBe(true);
    }
  });

  it('finds where the wires hang on the pole', () => {
    expect(POLE_ARM).toEqual({ x: 22, y: -90 });
  });
});

describe('sprite sheet packing', () => {
  it('places drawings without overlap, inside the sheet', () => {
    const packer = new SheetPacker(512);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 400; i++) {
      const w = 10 + ((i * 37) % 90);
      const h = 10 + ((i * 53) % 70);
      const at = packer.place(w, h);
      if (!at) break;
      placed.push({ ...at, w, h });
    }
    // Mixed sizes still fill most of the sheet before the first refusal.
    const area = placed.reduce((sum, p) => sum + p.w * p.h, 0);
    expect(area / (512 * 512)).toBeGreaterThan(0.6);
    for (const a of placed) {
      expect(a.x + a.w).toBeLessThanOrEqual(512);
      expect(a.y + a.h).toBeLessThanOrEqual(512);
    }
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const [a, b] = [placed[i], placed[j]];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
  });

  it('says when the sheet is full, and starts again after a reset', () => {
    const packer = new SheetPacker(256);
    let count = 0;
    while (packer.place(100, 100)) count++;
    expect(count).toBe(4);
    expect(packer.place(300, 10)).toBeNull();
    packer.reset();
    expect(packer.place(100, 100)).toEqual({ x: 0, y: 0 });
  });

  it('sizes the sheet to the screen, within what every browser accepts', () => {
    expect(atlasSide(800, 400, 2)).toBeLessThan(atlasSide(1400, 800, 2));
    expect(atlasSide(3840, 2160, 2)).toBe(4096);
    expect(atlasSide(320, 200, 1)).toBe(1024);
  });
});
