import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  OnDestroy,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import * as L from 'leaflet';
import { RaceMapPin } from '../../../../services/race.service';
import { ThemeService } from '../../../../services/theme.service';
import { uiLocale } from '../../../../utils/locale.util';
import { createBaseLayer } from '../../../shared/leaflet/tile-themes';
import { placeName } from '../country-name';
import {
  clusterPoints,
  clusterRadius,
  compactCount,
  DOT_RADIUS,
  escapeHtml,
  MapSport,
  mapSport,
  PinCluster,
} from './race-map.utils';

/** How a marker is drawn: in the colour of the chosen sport, or neutral when sports are mixed. */
type MarkerLook = 'sport' | 'neutral';

/** Belgium: the view the map opens on. After that only the user moves or zooms the map. */
const HOME_CENTER: L.LatLngTuple = [50.6, 4.6];
const HOME_ZOOM = 7;
const MAX_ZOOM = 16;
/** Zoom a list of races sharing one town opens at. */
const CLOSE_UP_ZOOM = 12;

/**
 * Pannable, zoomable map of the races the page lists: same filters, one dot per race with a known
 * location, in the colour of the chosen sport (neutral when every sport is shown). Dots stay apart
 * while they have room; overlapping ones merge into a counted bubble.
 */
@Component({
  selector: 'app-race-map',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './race-map.component.html',
  styleUrl: './race-map.component.css',
  // Leaflet builds the markers outside Angular's view, so their styles must be global
  // (every selector is scoped under .race-map).
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceMapComponent implements AfterViewInit, OnDestroy {
  /** Races to show, already filtered by the page. */
  readonly pins = input.required<RaceMapPin[]>();
  readonly selectedId = input<string | null>(null);
  readonly pick = output<RaceMapPin>();

  private readonly container = viewChild.required<ElementRef<HTMLDivElement>>('map');
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly translate = inject(TranslateService);
  private readonly dateFormat = new Intl.DateTimeFormat(uiLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  /** Sport the page filters on, or null for every sport. */
  readonly sport = input<string | null>(null);
  /** Country the page filters on: choosing one frames its races. */
  readonly country = input<string | null>(null);

  readonly spotlight = computed<MapSport | null>(() => {
    const sport = this.sport();
    return sport ? mapSport(sport) : null;
  });

  private map: L.Map | null = null;
  private baseLayer: L.Layer | null = null;
  private readonly markers = L.layerGroup();
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    // Redraw on new pins or selection. The camera (centre and zoom) is the user's: only choosing
    // a country, or a race out of view, moves it.
    effect(() => {
      this.pins();
      this.spotlight();
      this.selectedId();
      untracked(() => this.render());
    });
    let framed: string | null = null;
    effect(() => {
      const country = this.country();
      if (country === framed) return;
      framed = country;
      untracked(() => this.showAll());
    });
    effect(() => {
      const id = this.selectedId();
      untracked(() => this.reveal(this.pins().find((p) => p.id === id)));
    });
  }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const canvas = this.container().nativeElement;
      // Leaflet focuses the map on mousedown. A map taller than the screen would then scroll the
      // page under the pointer, and the click would miss its pin.
      canvas.focus = () => HTMLElement.prototype.focus.call(canvas, { preventScroll: true });
      this.map = L.map(canvas, {
        center: HOME_CENTER,
        zoom: HOME_ZOOM,
        minZoom: 3,
        maxZoom: MAX_ZOOM,
        worldCopyJump: true,
        zoomControl: true,
      });
      this.markers.addTo(this.map);
      this.map.on('zoomend', () => this.render());
      this.resizeObserver = new ResizeObserver(() => {
        this.map?.invalidateSize({ pan: true, animate: false });
        // The map shrinks when a race opens next to it: keep that race in sight.
        this.reveal(this.pins().find((p) => p.id === this.selectedId()));
      });
      this.resizeObserver.observe(canvas);
    });
    this.theme.theme$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((theme) => {
      if (!this.map) return;
      if (this.baseLayer) this.map.removeLayer(this.baseLayer);
      this.baseLayer = createBaseLayer(theme).addTo(this.map);
    });
    // Inputs may have arrived before the map existed.
    this.render();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  /** Frames every race shown. */
  showAll(): void {
    if (!this.map) return;
    const pins = this.pins();
    if (pins.length === 0) {
      this.map.setView(HOME_CENTER, HOME_ZOOM);
      return;
    }
    const bounds = L.latLngBounds(pins.map((p) => [p.latitude, p.longitude] as L.LatLngTuple));
    this.map.fitBounds(bounds, { padding: [32, 32], maxZoom: 9 });
  }

  private reveal(pin?: RaceMapPin): void {
    if (!pin || !this.map) return;
    const at: L.LatLngTuple = [pin.latitude, pin.longitude];
    if (!this.map.getBounds().pad(-0.1).contains(at)) this.map.panTo(at, { animate: false });
  }

  /** Draws the races, grouping only overlapping markers. */
  private render(): void {
    const map = this.map;
    if (!map) return;
    const zoom = map.getZoom();
    const spotlight = this.spotlight();
    const look: MarkerLook = spotlight ? 'sport' : 'neutral';
    const selected = this.selectedId();
    const points = this.pins().map((pin) => {
      const p = map.project([pin.latitude, pin.longitude], zoom);
      return { item: pin, x: p.x, y: p.y };
    });
    // A race list belongs to a bubble that a new zoom or filter may have split or hidden.
    map.closePopup();
    this.markers.clearLayers();
    for (const cluster of clusterPoints(points)) {
      const marker =
        cluster.items.length === 1
          ? this.pinMarker(cluster.items[0], selected, look)
          : this.clusterMarker(
              cluster,
              map.unproject([cluster.x, cluster.y], zoom),
              selected,
              look,
              spotlight,
            );
      marker.addTo(this.markers);
    }
  }

  private pinMarker(pin: RaceMapPin, selected: string | null, look: MarkerLook): L.Marker {
    const isSelected = pin.id === selected;
    const classes = [
      'race-map__pin',
      `race-map__pin--${look}`,
      `race-map--${mapSport(pin.sport).toLowerCase()}`,
      isSelected ? 'race-map__pin--selected' : '',
    ].join(' ');
    const size = 2 * DOT_RADIUS;
    const marker = L.marker([pin.latitude, pin.longitude], {
      icon: L.divIcon({
        className: classes,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      }),
      keyboard: true,
      riseOnHover: true,
      zIndexOffset: isSelected ? 1000 : 0,
    });
    // Named by aria-label, not `title` (the browser's tooltip would double the styled one) nor
    // `alt` (Leaflet only sets it on <img> icons, these are divs).
    marker.on('add', () => marker.getElement()?.setAttribute('aria-label', pin.title));
    marker.bindTooltip(this.tooltip(pin), {
      direction: 'top',
      offset: [0, -size / 2],
      opacity: 1,
      className: 'race-map__tip',
    });
    marker.on('click', () => this.choose(pin));
    return marker;
  }

  /**
   * Bubble of overlapping races: filled with the chosen sport's colour (neutral glass when sports
   * are mixed) with the count. A click zooms until they separate; when they cannot (same town, or
   * zoomed in fully) it lists them.
   */
  private clusterMarker(
    cluster: PinCluster<RaceMapPin>,
    at: L.LatLng,
    selected: string | null,
    look: MarkerLook,
    sport: MapSport | null,
  ): L.Marker {
    const count = cluster.items.length;
    const size = clusterRadius(count) * 2;
    const hasSelected = !!selected && cluster.items.some((p) => p.id === selected);
    const classes = [
      'race-map__cluster',
      `race-map__cluster--${look}`,
      sport ? `race-map--${sport.toLowerCase()}` : '',
      hasSelected ? 'race-map__cluster--selected' : '',
    ].join(' ');
    const marker = L.marker(at, {
      icon: L.divIcon({
        className: classes,
        html: `<span>${compactCount(count)}</span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      }),
      keyboard: true,
      title: this.translate.instant('RACES.MAP_CLUSTER_TITLE', { count }),
      zIndexOffset: hasSelected ? 900 : count,
    });
    marker.on('click', () => this.openCluster(cluster, at));
    return marker;
  }

  private openCluster(cluster: PinCluster<RaceMapPin>, at: L.LatLng): void {
    const map = this.map;
    if (!map) return;
    const bounds = L.latLngBounds(
      cluster.items.map((p) => [p.latitude, p.longitude] as L.LatLngTuple),
    );
    const samePlace = bounds.getNorthEast().equals(bounds.getSouthWest());
    const target = samePlace ? map.getMaxZoom() : map.getBoundsZoom(bounds, false, L.point(48, 48));
    if (!samePlace && target > map.getZoom()) {
      map.fitBounds(bounds, { padding: [48, 48] });
      return;
    }
    const spot = samePlace ? bounds.getCenter() : at;
    if (samePlace && map.getZoom() < CLOSE_UP_ZOOM) {
      // Zoom in on the town first, then list its races once the view has settled.
      map.once('moveend', () => this.listPopup(cluster.items, spot));
      map.setView(spot, CLOSE_UP_ZOOM);
    } else {
      this.listPopup(cluster.items, spot);
    }
  }

  /** Popup listing races that share a spot, each one a button that opens it. */
  private listPopup(pins: RaceMapPin[], at: L.LatLng): void {
    const sorted = [...pins].sort((a, b) =>
      (a.scheduledDate ?? '9999').localeCompare(b.scheduledDate ?? '9999'),
    );
    const list = document.createElement('ul');
    list.className = 'race-map__list';
    for (const pin of sorted) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `race-map__list-item race-map--${mapSport(pin.sport).toLowerCase()}`;
      button.innerHTML = this.tooltip(pin);
      button.addEventListener('click', () => {
        this.map?.closePopup();
        this.choose(pin);
      });
      item.appendChild(button);
      list.appendChild(item);
    }
    L.popup({
      className: 'race-map__popup',
      maxWidth: 280,
      minWidth: 200,
      autoPanPadding: [24, 24],
    })
      .setLatLng(at)
      .setContent(list)
      .openOn(this.map!);
  }

  private choose(pin: RaceMapPin): void {
    this.zone.run(() => this.pick.emit(pin));
  }

  private tooltip(pin: RaceMapPin): string {
    const date = pin.scheduledDate
      ? this.dateFormat.format(new Date(pin.scheduledDate + 'T00:00:00'))
      : '';
    const place = placeName(pin.location, pin.country);
    const sport = this.translate.instant('RACES.SPORT_' + mapSport(pin.sport));
    const tbc = pin.verified ? '' : this.translate.instant('RACES.MAP_DATE_TBC');
    const meta = [sport, date, tbc, place].filter(Boolean).join(' · ');
    return (
      `<strong class="race-map__tip-title">${escapeHtml(pin.title)}</strong>` +
      (meta ? `<span class="race-map__tip-meta">${escapeHtml(meta)}</span>` : '')
    );
  }
}
