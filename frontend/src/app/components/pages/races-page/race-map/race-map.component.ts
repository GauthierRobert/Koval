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
  signal,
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
import {
  clusterPoints,
  clusterRadius,
  compactCount,
  DOT_RADIUS,
  escapeHtml,
  MAP_SPORTS,
  MapSport,
  mapSport,
  PinCluster,
} from './race-map.utils';

/** How a marker is drawn: highlighted sport, neutral ("All" view) or grey context. */
type MarkerLook = 'sport' | 'neutral' | 'context';

/** Context dots are small and only group when they would overlap. */
function contextRadius(count: number): number {
  return count <= 1 ? 3 : 4;
}

/** Europe at a glance: the catalog's home view. */
const HOME_CENTER: L.LatLngTuple = [50.5, 9];
const HOME_ZOOM = 4;
const MAX_ZOOM = 16;
/** Zoom a list of races sharing one town opens at. */
const CLOSE_UP_ZOOM = 12;

/**
 * Pannable, zoomable map of the races the page filters show. Every sport stays on the map, but
 * only one is highlighted, in its own colour: the sport the list browses (a chip switches it).
 * The other sports are small grey context dots; the "All" chip shows every race in one neutral
 * look. Dots stay apart while they have room; overlapping ones merge into a counted bubble.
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
  /** Country the list is browsing: the map frames it when it changes. */
  readonly country = input<string | null>(null);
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

  /** Sport the list browses: highlighted in its own colour, the other sports drawn as context. */
  readonly sport = input<string | null>(null);
  /** A sport chip was clicked: the list should browse that sport. */
  readonly sportChange = output<MapSport>();

  /** The "All" chip: every sport in one neutral look, none highlighted. */
  readonly allSports = signal(false);

  readonly spotlight = computed<MapSport | null>(() => {
    const sport = this.sport();
    return this.allSports() || !sport ? null : mapSport(sport);
  });

  /** Sports of the catalog: each gets a chip, even with no race placed on the map yet. */
  readonly sports = input<string[]>([]);

  /** One chip per sport of the catalog or on the map, with its race count on the map. */
  readonly sportChips = computed(() => {
    const counts = new Map<MapSport, number>();
    for (const sport of this.sports()) counts.set(mapSport(sport), 0);
    for (const pin of this.pins()) {
      const sport = mapSport(pin.sport);
      counts.set(sport, (counts.get(sport) ?? 0) + 1);
    }
    const spotlight = this.spotlight();
    return MAP_SPORTS.filter((s) => counts.has(s)).map((sport) => ({
      sport,
      count: counts.get(sport)!,
      active: sport === spotlight,
    }));
  });

  /** Races of the highlighted sport, or every race in the "All" view. */
  readonly highlighted = computed(() => {
    const spotlight = this.spotlight();
    const pins = this.pins();
    return spotlight ? pins.filter((p) => mapSport(p.sport) === spotlight) : pins;
  });

  private map: L.Map | null = null;
  private baseLayer: L.Layer | null = null;
  private readonly markers = L.layerGroup();
  private resizeObserver: ResizeObserver | null = null;
  private framedCountry: string | null | undefined = undefined;

  constructor() {
    // Redraw on new pins or selection; frame the country the list switched to.
    effect(() => {
      const pins = this.pins();
      this.spotlight();
      const selected = this.selectedId();
      const country = this.country();
      untracked(() => {
        if (!this.map) return;
        // A null country is the gap while the list switches sport: keep the view until it lands.
        const settled = country !== null || this.framedCountry === undefined;
        if (settled && country !== this.framedCountry && pins.length > 0) {
          this.framedCountry = country;
          this.frame(pins, country);
        }
        this.render();
        this.reveal(selected);
      });
    });
  }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.map = L.map(this.container().nativeElement, {
        center: HOME_CENTER,
        zoom: HOME_ZOOM,
        minZoom: 3,
        maxZoom: MAX_ZOOM,
        worldCopyJump: true,
        zoomControl: true,
      });
      this.markers.addTo(this.map);
      this.map.on('zoomend', () => this.render());
      this.resizeObserver = new ResizeObserver(() => this.map?.invalidateSize());
      this.resizeObserver.observe(this.container().nativeElement);
    });
    this.theme.theme$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((theme) => {
      if (!this.map) return;
      if (this.baseLayer) this.map.removeLayer(this.baseLayer);
      this.baseLayer = createBaseLayer(theme).addTo(this.map);
    });
    // Inputs may have arrived before the map existed.
    const pins = this.pins();
    if (pins.length > 0) {
      this.framedCountry = this.country();
      this.frame(pins, this.framedCountry);
    }
    this.render();
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  /** Back to every race shown. */
  showAll(): void {
    this.frame(this.highlighted(), null, true);
  }

  showAllSports(): void {
    this.allSports.set(true);
  }

  highlightSport(sport: MapSport): void {
    this.allSports.set(false);
    if (sport !== this.spotlight()) this.sportChange.emit(sport);
  }

  /**
   * Fits the map to the country's races (or every race). Data-driven framing is not animated: a
   * second fit fired while a zoom animation runs (sport then country loading) would be dropped.
   */
  private frame(pins: RaceMapPin[], country: string | null, animate = false): void {
    if (!this.map) return;
    const inCountry = country ? pins.filter((p) => p.country === country) : [];
    const target = inCountry.length > 0 ? inCountry : pins;
    if (target.length === 0) {
      this.map.setView(HOME_CENTER, HOME_ZOOM, { animate });
      return;
    }
    const bounds = L.latLngBounds(target.map((p) => [p.latitude, p.longitude] as L.LatLngTuple));
    this.map.fitBounds(bounds, { padding: [32, 32], maxZoom: 9, animate });
  }

  /** Brings the selected race into view without changing the zoom. */
  private reveal(id: string | null): void {
    const pin = id ? this.pins().find((p) => p.id === id) : undefined;
    if (!this.map || !pin) return;
    const at = L.latLng(pin.latitude, pin.longitude);
    if (!this.map.getBounds().pad(-0.1).contains(at)) this.map.panTo(at);
  }

  /**
   * Draws the highlighted sport in its colour over grey context dots of the other sports (or, in
   * the "All" view, every race in one neutral look). Each layer groups only overlapping markers.
   */
  private render(): void {
    const map = this.map;
    if (!map) return;
    const zoom = map.getZoom();
    const project = (pins: RaceMapPin[]) =>
      pins.map((pin) => {
        const p = map.project([pin.latitude, pin.longitude], zoom);
        return { item: pin, x: p.x, y: p.y };
      });
    const spotlight = this.spotlight();
    const look: MarkerLook = spotlight ? 'sport' : 'neutral';
    const selected = this.selectedId();
    // A race list belongs to a bubble that a new zoom or filter may have split or hidden.
    map.closePopup();
    this.markers.clearLayers();
    if (spotlight) {
      const context = this.pins().filter((p) => mapSport(p.sport) !== spotlight);
      for (const cluster of clusterPoints(project(context), contextRadius, 1)) {
        const marker =
          cluster.items.length === 1
            ? this.pinMarker(cluster.items[0], selected, 'context')
            : this.contextGroupMarker(cluster, map.unproject([cluster.x, cluster.y], zoom));
        marker.addTo(this.markers);
      }
    }
    for (const cluster of clusterPoints(project(this.highlighted()))) {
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
    const size = 2 * (look === 'context' ? contextRadius(1) : DOT_RADIUS);
    const marker = L.marker([pin.latitude, pin.longitude], {
      icon: L.divIcon({
        className: classes,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      }),
      keyboard: look !== 'context',
      title: pin.title,
      riseOnHover: true,
      zIndexOffset: isSelected ? 1000 : look === 'context' ? -1000 : 0,
    });
    marker.bindTooltip(this.tooltip(pin), { direction: 'top', offset: [0, -size / 2] });
    marker.on('click', () => this.choose(pin));
    return marker;
  }

  /** Several overlapping races of the other sports: a slightly larger grey dot, no count. */
  private contextGroupMarker(cluster: PinCluster<RaceMapPin>, at: L.LatLng): L.Marker {
    const size = 2 * contextRadius(cluster.items.length);
    const marker = L.marker(at, {
      icon: L.divIcon({
        className: 'race-map__pin race-map__pin--context',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      }),
      keyboard: false,
      title: this.translate.instant('RACES.MAP_CLUSTER_TITLE', { count: cluster.items.length }),
      zIndexOffset: -1000,
    });
    marker.on('click', () => this.openCluster(cluster, at));
    return marker;
  }

  /**
   * Bubble of overlapping races: filled with the highlighted sport's colour (neutral glass in the
   * "All" view) with the count. A click zooms until they separate; when they cannot (same town, or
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

  /** Picking a race on the map must not reframe the map when the list follows its country. */
  private choose(pin: RaceMapPin): void {
    if (pin.country) this.framedCountry = pin.country;
    this.zone.run(() => this.pick.emit(pin));
  }

  private tooltip(pin: RaceMapPin): string {
    const date = pin.scheduledDate
      ? this.dateFormat.format(new Date(pin.scheduledDate + 'T00:00:00'))
      : '';
    const place = [pin.location, pin.country].filter(Boolean).join(', ');
    const sport = this.translate.instant('RACES.SPORT_' + mapSport(pin.sport));
    const tbc = pin.verified ? '' : this.translate.instant('RACES.MAP_DATE_TBC');
    const meta = [sport, date, tbc, place].filter(Boolean).join(' · ');
    return (
      `<strong class="race-map__tip-title">${escapeHtml(pin.title)}</strong>` +
      (meta ? `<span class="race-map__tip-meta">${escapeHtml(meta)}</span>` : '')
    );
  }
}
