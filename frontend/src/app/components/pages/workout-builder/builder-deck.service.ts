import { DestroyRef, Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { BuilderStateService } from './builder-state.service';
import { ShapeKey, shapeByKey } from './model/builder-shapes';

/** A place shapes can be dropped on (the block list, the profile graph). */
export interface DropZone {
  el: HTMLElement;
  /** Top-level index a shape dropped at this viewport point goes to. */
  indexAt(x: number, y: number): number;
}

export interface ShapeDrag {
  key: ShapeKey;
  x: number;
  y: number;
  /** Where the shape would land, or null when the pointer is over no drop zone. */
  index: number | null;
}

/** Pixels the pointer must travel before a press on a shape becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Distance from the viewport edge where a drag scrolls the page. */
const EDGE = 56;

/**
 * Puts deck shapes into the workout. Drag a shape onto the list or the graph, or tap it to hold it
 * and tap a slot. Page-scoped: shared by the deck, the list and the profile.
 */
@Injectable()
export class BuilderDeckService {
  private state = inject(BuilderStateService);

  private readonly held = new BehaviorSubject<ShapeKey | null>(null);
  readonly held$ = this.held.asObservable();
  private readonly drag = new BehaviorSubject<ShapeDrag | null>(null);
  readonly drag$ = this.drag.asObservable();

  private zones = new Set<DropZone>();
  private press: { key: ShapeKey; x: number; y: number; id: number } | null = null;
  /** The click that follows a drag must not also pick the shape up. */
  private swallowClick = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopListening());
  }

  get current(): ShapeKey | null {
    return this.held.value;
  }

  /** A tap on a tile: hold it (or let it go when it is already held). */
  toggle(key: ShapeKey): void {
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    this.held.next(this.held.value === key ? null : key);
  }

  clear(): void {
    if (this.held.value) this.held.next(null);
  }

  /** Insert a shape at a top-level position. The new blocks stay closed. */
  place(key: string, index: number): void {
    this.clear();
    const shape = shapeByKey(this.state.meta.sportType, key);
    if (shape) this.state.insertAt(index, shape.make());
  }

  /** Put the held shape at this position (tap-to-place). */
  placeHeld(index: number): void {
    const key = this.held.value;
    if (key) this.place(key, index);
  }

  register(zone: DropZone): () => void {
    this.zones.add(zone);
    return () => this.zones.delete(zone);
  }

  /** Pointer down on a tile: becomes a drag once the pointer moves. */
  start(key: ShapeKey, event: PointerEvent): void {
    if (event.button !== 0) return;
    // No text selection while a shape is dragged with the mouse (the click still follows).
    if (event.pointerType === 'mouse') event.preventDefault();
    this.swallowClick = false;
    this.press = { key, x: event.clientX, y: event.clientY, id: event.pointerId };
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
  }

  private onMove = (e: PointerEvent): void => {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    if (!this.drag.value && Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
    e.preventDefault();
    this.autoScroll(e.clientY);
    this.drag.next({ key: p.key, x: e.clientX, y: e.clientY, index: this.indexAt(e) });
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.drag.value;
    this.stopListening();
    if (!d) return;
    this.swallowClick = true;
    // A click only follows when the pointer is released over the tile it pressed.
    setTimeout(() => (this.swallowClick = false));
    const index = this.indexAt(e);
    if (index != null) this.place(d.key, index);
  };

  private onCancel = (): void => this.stopListening();

  private stopListening(): void {
    this.press = null;
    if (this.drag.value) this.drag.next(null);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
  }

  private indexAt(e: PointerEvent): number | null {
    for (const zone of this.zones) {
      const r = zone.el.getBoundingClientRect();
      const inside =
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (inside) return zone.indexAt(e.clientX, e.clientY);
    }
    return null;
  }

  /** Near the top or bottom edge of the scrolling area, scroll it so far rows can be reached. */
  private autoScroll(y: number): void {
    const scroller = this.scroller();
    const r = scroller.getBoundingClientRect();
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    if (y < top + EDGE) scroller.scrollBy(0, -12);
    else if (y > bottom - EDGE) scroller.scrollBy(0, 12);
  }

  /** The element that scrolls the page (the app shell's content area, else the document). */
  private scroller(): HTMLElement {
    const [first] = this.zones;
    for (let el = first?.el.parentElement; el; el = el.parentElement) {
      const o = getComputedStyle(el).overflowY;
      if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    }
    return document.scrollingElement as HTMLElement;
  }
}
