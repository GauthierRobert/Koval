import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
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
import { ThemeService } from '../../../../services/theme.service';
import { uiLocale } from '../../../../utils/locale.util';
import { createBaseLayer } from '../../../shared/leaflet/tile-themes';
import { clusterPoints, clusterSize, escapeHtml, PinCluster } from './race-map.utils';
import { isPreparable, prepShares, RaceMapMarker } from './race-prep.utils';

/** Europe at a glance: the catalog's home view. */
const HOME_CENTER: L.LatLngTuple = [50.5, 9];
const HOME_ZOOM = 4;
/** Pixel cell used to group nearby races; from this zoom on every race gets its own pin. */
const CLUSTER_CELL_PX = 56;
const NO_CLUSTER_ZOOM = 11;

/**
 * Pannable, zoomable map of the races the page filters show, seen through the athlete's training.
 * A pin's colour says whether there is still time to build for the race from today (full build,
 * tight, too soon); hollow pins have a date still to be confirmed; a dashed ring marks a race too
 * close to one of the athlete's goals. Goal races are flags that never hide inside a cluster.
 * Nearby races are grouped into counted bubbles whose ring shows their prep mix (a click zooms in).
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
  readonly pins = input.required<RaceMapMarker[]>();
  readonly selectedId = input<string | null>(null);
  /** Country the list is browsing: the map frames it when it changes. */
  readonly country = input<string | null>(null);
  readonly pick = output<RaceMapMarker>();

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

  private map: L.Map | null = null;
  private baseLayer: L.Layer | null = null;
  private readonly markers = L.layerGroup();
  private resizeObserver: ResizeObserver | null = null;
  private framedCountry: string | null | undefined = undefined;

  constructor() {
    // Redraw on new pins or selection; frame the country the list switched to.
    effect(() => {
      const pins = this.pins();
      const selected = this.selectedId();
      const country = this.country();
      untracked(() => {
        if (!this.map) return;
        if (country !== this.framedCountry && pins.length > 0) {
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
    // Tooltips are built in TS: rebuild them in the new language.
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.render());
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
    this.frame(this.pins(), null, true);
  }

  /**
   * Fits the map to the country's races (or every race). Data-driven framing is not animated: a
   * second fit fired while a zoom animation runs (sport then country loading) would be dropped.
   */
  private frame(pins: RaceMapMarker[], country: string | null, animate = false): void {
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

  private render(): void {
    const map = this.map;
    if (!map) return;
    const zoom = map.getZoom();
    const pins = this.pins();
    // Goals always stand on their own: the athlete must find them at any zoom.
    const points = pins
      .filter((pin) => !pin.goalPriority)
      .map((pin) => {
        const p = map.project([pin.latitude, pin.longitude], zoom);
        return { item: pin, x: p.x, y: p.y };
      });
    const clusters = clusterPoints(points, zoom >= NO_CLUSTER_ZOOM ? 0 : CLUSTER_CELL_PX);
    const selected = this.selectedId();
    this.markers.clearLayers();
    for (const cluster of clusters) {
      const marker =
        cluster.items.length === 1
          ? this.pinMarker(cluster.items[0], selected)
          : this.clusterMarker(cluster, map.unproject([cluster.x, cluster.y], zoom));
      marker.addTo(this.markers);
    }
    for (const goal of pins.filter((pin) => pin.goalPriority)) {
      this.goalMarker(goal, selected).addTo(this.markers);
    }
  }

  private pinMarker(pin: RaceMapMarker, selected: string | null): L.Marker {
    // Outer ring: dashed red = too close to a goal, solid = a good tune-up for an A goal.
    const ring = pin.clash ? 'clash' : pin.tuneUp ? 'tuneup' : null;
    const classes = [
      'race-map__pin',
      `race-map__pin--${pin.prep}`,
      pin.verified ? 'race-map__pin--confirmed' : '',
      ring ? 'race-map__pin--ringed' : '',
      pin.id === selected ? 'race-map__pin--selected' : '',
    ].join(' ');
    const size = ring ? 26 : 18;
    const icon = L.divIcon({
      className: classes,
      html: ring ? `<span class="race-map__ring race-map__ring--${ring}"></span>` : '',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    return this.selectable(pin, icon, pin.id === selected ? 1000 : 0);
  }

  /** A goal race: a flag with its priority letter, above every other marker. */
  private goalMarker(pin: RaceMapMarker, selected: string | null): L.Marker {
    const classes = [
      'race-map__goal',
      `race-map__goal--${pin.goalPriority!.toLowerCase()}`,
      pin.id === selected ? 'race-map__goal--selected' : '',
    ].join(' ');
    const icon = L.divIcon({
      className: classes,
      html: `<span>${pin.goalPriority}</span>`,
      iconSize: [28, 34],
      iconAnchor: [14, 34],
      tooltipAnchor: [0, -26],
    });
    return this.selectable(pin, icon, 2000);
  }

  private selectable(pin: RaceMapMarker, icon: L.DivIcon, zIndexOffset: number): L.Marker {
    const marker = L.marker([pin.latitude, pin.longitude], {
      icon,
      keyboard: true,
      title: pin.title,
      riseOnHover: true,
      zIndexOffset,
    });
    marker.bindTooltip(this.tooltip(pin), { direction: 'top', offset: [0, -10] });
    marker.on('click', () => this.zone.run(() => this.pick.emit(pin)));
    return marker;
  }

  private clusterMarker(cluster: PinCluster<RaceMapMarker>, at: L.LatLng): L.Marker {
    const count = cluster.items.length;
    const size = { sm: 32, md: 40, lg: 48 }[clusterSize(count)];
    // The ring is the group's prep mix: green can be trained for, orange is tight, grey too soon.
    const share = prepShares(cluster.items);
    const ring = `--ready:${share.ready}%;--tight:${share.ready + share.tight}%`;
    const marker = L.marker(at, {
      icon: L.divIcon({
        className: `race-map__cluster race-map__cluster--${clusterSize(count)}`,
        html: `<span class="race-map__cluster-ring" style="${ring}"></span><span>${count}</span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      }),
      keyboard: true,
      title: this.translate.instant('RACES.MAP_CLUSTER_TITLE', {
        count,
        preparable: cluster.items.filter(isPreparable).length,
      }),
    });
    marker.on('click', () => {
      const bounds = L.latLngBounds(
        cluster.items.map((p) => [p.latitude, p.longitude] as L.LatLngTuple),
      );
      // Same spot (several races in one town): jump straight to the unclustered zoom.
      if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
        this.map?.setView(bounds.getCenter(), NO_CLUSTER_ZOOM);
      } else {
        this.map?.fitBounds(bounds, { padding: [48, 48] });
      }
    });
    return marker;
  }

  private tooltip(pin: RaceMapMarker): string {
    const t = (key: string, params?: object) => escapeHtml(this.translate.instant(key, params));
    const date = pin.scheduledDate
      ? this.dateFormat.format(new Date(pin.scheduledDate + 'T00:00:00'))
      : '';
    const place = [pin.location, pin.country].filter(Boolean).join(', ');
    const meta = [date, place].filter(Boolean).join(' · ');
    const when =
      pin.weeksOut === 0
        ? t('RACES.MAP_THIS_WEEK')
        : t('RACES.MAP_WEEKS_OUT', { weeks: pin.weeksOut });
    const prep = pin.goalPriority
      ? t('RACES.MAP_GOAL', { priority: pin.goalPriority })
      : pin.tuneUp
        ? t('RACES.MAP_PREP_TUNE_UP')
        : t(`RACES.MAP_PREP_${pin.prep.toUpperCase()}`, { weeks: pin.buildWeeks });
    const lines = [
      `<strong class="race-map__tip-title">${escapeHtml(pin.title)}</strong>`,
      meta ? `<span class="race-map__tip-meta">${escapeHtml(meta)}</span>` : '',
      `<span class="race-map__tip-prep race-map__tip-prep--${pin.goalPriority ? 'goal' : pin.prep}">` +
        `${when} · ${prep}</span>`,
      pin.verified ? '' : `<span class="race-map__tip-meta">${t('RACES.MAP_LEGEND_TBC')}</span>`,
    ];
    if (pin.clash) {
      const { goal, days } = pin.clash;
      const key =
        days === 0
          ? 'RACES.MAP_CLASH_SAME'
          : days < 0
            ? 'RACES.MAP_CLASH_BEFORE'
            : 'RACES.MAP_CLASH_AFTER';
      lines.push(
        `<span class="race-map__tip-clash">${t(key, {
          days: Math.abs(days),
          priority: goal.priority,
          title: goal.title,
        })}</span>`,
      );
    }
    if (pin.tuneUp) {
      lines.push(
        `<span class="race-map__tip-tuneup">${t('RACES.MAP_TUNE_UP', {
          weeks: Math.round(pin.tuneUp.days / 7),
          title: pin.tuneUp.goal.title,
        })}</span>`,
      );
    }
    return lines.join('');
  }
}
