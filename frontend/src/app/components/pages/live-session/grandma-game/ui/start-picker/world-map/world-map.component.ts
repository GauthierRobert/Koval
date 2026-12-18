import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map, merge } from 'rxjs';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { REGION_STARTS, RouteStart } from '../../../maps/world/world-starts';
import { Point, WorldGeometry, worldGeometry } from '../../map-geometry';
import { nearestPlace, neighbourPlace } from '../map-keys';
import { boxOf, MapLabel, placeLabels, regionLabels } from './world-labels';

/** A tap this close to a place (CSS px) chooses it: the dots are small, fingers are not. */
const TAP_REACH_PX = 28;
/** How far the map zooms in: the whole world, then twice, then three and a half times. */
const ZOOMS = [1, 2, 3.5];
/** Below this width (CSS px) the whole world is too small to pick from: it opens zoomed in. */
const SMALL_MAP_PX = 420;
/** The places are named once a kilometre takes this many CSS px. */
const NAMES_FROM_PX_PER_KM = 9;
/** Sizes on screen, CSS px, whatever the zoom. */
const REGION_FONT_PX = 11;
const PLACE_FONT_PX = 10;
const DOT_PX = 4;
/** A mouse drag shorter than this is a click. */
const DRAG_PX = 5;
/** The ground of a region is tinted this far around each of its places, km. */
const AREA_KM = 2.7;

interface Area {
  id: string;
  color: string;
  dots: Point[];
}

/**
 * The world as a map to pick a start from: every place is a button (one Tab stop, the arrow
 * keys go from place to place), the map zooms in and pans by scrolling or dragging.
 */
@Component({
  selector: 'app-world-map',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './world-map.component.html',
  styleUrl: './world-map.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorldMapComponent {
  readonly selected = input.required<RouteStart>();
  /** Roads leaving the chosen place, highlighted. */
  readonly leaving = input<ReadonlySet<string>>(new Set());
  readonly pick = output<string>();

  private readonly translate = inject(TranslateService);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('map');

  readonly world: WorldGeometry = worldGeometry();
  readonly areaRadius = (this.world.unitsPerKm * AREA_KM).toFixed(1);
  readonly areas: Area[] = this.world.regions.map((region) => ({
    id: region.id,
    color: region.color,
    dots: this.world.places.filter((p) => p.region === region.id).map((p) => p.at),
  }));

  /** The width of the map on screen, CSS px (0: not measured yet). */
  private readonly width = signal(0);
  /** The zoom the rider chose (null: the one that suits the width). */
  private readonly chosen = signal<number | null>(null);
  readonly level = computed(
    () => this.chosen() ?? (this.width() > 0 && this.width() < SMALL_MAP_PX ? 1 : 0),
  );
  readonly zoom = computed(() => ZOOMS[this.level()]);
  readonly lastLevel = ZOOMS.length - 1;
  /** Map units per CSS px: what keeps names and dots the same size at every zoom. */
  readonly unit = computed(() => this.world.width / ((this.width() || 500) * this.zoom()));

  /** Bumped when the texts change (language, or the game's strings arriving). */
  private readonly texts = toSignal(
    merge(this.translate.onLangChange, this.translate.onTranslationChange).pipe(map(() => ({}))),
    { initialValue: {} },
  );

  readonly labels = computed<{ regions: MapLabel[]; places: MapLabel[] }>(() => {
    this.texts();
    const unit = this.unit();
    const bounds = { width: this.world.width, height: this.world.height };
    const dots = this.world.places.map((p) => p.at);
    const regions = regionLabels(
      this.world.regions.map((r) => ({
        id: r.id,
        name: this.translate.instant(r.nameKey),
        at: r.at,
      })),
      dots,
      REGION_FONT_PX * unit,
      bounds,
    );
    // The chosen place first, then where each region starts, then the others.
    const here = this.selected().node;
    const starts = new Set<string>(Object.values(REGION_STARTS));
    const rank = (id: string) => (id === here ? 0 : starts.has(id) ? 1 : 2);
    const named = this.world.unitsPerKm / unit >= NAMES_FROM_PX_PER_KM;
    const places = this.world.places
      .filter((p) => named || p.id === here)
      .sort((a, b) => rank(a.id) - rank(b.id));
    return {
      regions,
      places: placeLabels(
        places,
        dots,
        regions.map((label) => boxOf(label, REGION_FONT_PX * unit)),
        PLACE_FONT_PX * unit,
        DOT_PX * unit,
        bounds,
      ),
    };
  });

  private drag: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;
  /** The click that ends a drag is not a pick. */
  private dragged = false;
  private shown: { node: string; level: number } | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect((onCleanup) => {
      const el = this.scroller().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.width.set(el.clientWidth));
      observer.observe(el);
      onCleanup(() => observer.disconnect());
    });
    // The chosen place comes to the middle when it changes, and when the map first zooms in.
    let frame = 0;
    effect(() => {
      const node = this.selected().node;
      const level = this.level();
      if (!this.width()) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.follow(node, level));
    });
    destroyRef.onDestroy(() => cancelAnimationFrame(frame));
  }

  zoomBy(step: number): void {
    this.chosen.set(Math.min(this.lastLevel, Math.max(0, this.level() + step)));
  }

  /** A click or tap on the map: the place nearest to it, when one is near enough. */
  pickNear(event: MouseEvent): void {
    if (this.dragged) {
      this.dragged = false;
      return;
    }
    const matrix = this.svg().nativeElement.getScreenCTM();
    if (!matrix) return;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    // `matrix.a`: CSS px per map unit.
    const place = nearestPlace(this.world.places, at, TAP_REACH_PX / (matrix.a || 1));
    if (place && place !== this.selected().node) this.pick.emit(place);
  }

  /** Arrow keys walk the map from the focused place; Enter or Space starts there. */
  onMapKey(event: KeyboardEvent): void {
    const from = (event.target as Element).getAttribute?.('data-place');
    if (!from || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick.emit(from);
      return;
    }
    const to = neighbourPlace(this.world.places, from, event.key);
    if (!event.key.startsWith('Arrow')) return;
    event.preventDefault();
    event.stopPropagation();
    if (to) {
      this.svg().nativeElement.querySelector<SVGElement>(`[data-place="${to}"]`)?.focus();
    }
  }

  /** A mouse drags the zoomed map around (touch and the wheel scroll it by themselves). */
  onPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = this.scroller().nativeElement;
    this.dragged = false;
    this.drag = {
      x: event.clientX,
      y: event.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
    };
  }

  onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    const el = this.scroller().nativeElement;
    if (!drag.moved) el.setPointerCapture?.(event.pointerId);
    drag.moved = true;
    el.scrollLeft = drag.left - dx;
    el.scrollTop = drag.top - dy;
  }

  onPointerUp(): void {
    this.dragged = !!this.drag?.moved;
    this.drag = null;
  }

  /** Brings the chosen place to the middle: gently when it is another place, at once when the zoom changed. */
  private follow(node: string, level: number): void {
    const was = this.shown;
    this.shown = { node, level };
    const el = this.scroller().nativeElement;
    const k = el.scrollWidth / this.world.width;
    if (was && was.node === node && was.level !== level && was.level > 0) {
      // Zooming between two close views keeps what is in the middle there.
      const ratio = ZOOMS[level] / ZOOMS[was.level];
      el.scrollTo({
        left: (el.scrollLeft + el.clientWidth / 2) * ratio - el.clientWidth / 2,
        top: (el.scrollTop + el.clientHeight / 2) * ratio - el.clientHeight / 2,
      });
      return;
    }
    const place = this.world.places.find((p) => p.id === node);
    if (!place) return;
    const gently =
      !!was &&
      was.level === level &&
      !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      left: place.at.x * k - el.clientWidth / 2,
      top: place.at.y * k - el.clientHeight / 2,
      behavior: gently ? 'smooth' : 'auto',
    });
  }
}
