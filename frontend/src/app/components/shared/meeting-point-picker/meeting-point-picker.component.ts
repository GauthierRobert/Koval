import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';
import { ThemeService } from '../../../services/theme.service';
import { createBaseLayer } from '../leaflet/tile-themes';

// Reset imagePath to prevent Angular's esbuild builder from prepending /media/
L.Icon.Default.imagePath = '';
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'assets/leaflet/marker-icon-2x.png',
  iconUrl: 'assets/leaflet/marker-icon.png',
  shadowUrl: 'assets/leaflet/marker-shadow.png',
});

export interface MeetingPoint {
  lat: number;
  lon: number;
}

@Component({
  selector: 'app-meeting-point-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="picker-wrapper">
      <div #mapContainer class="picker-map"></div>
      @if (lat !== null && lon !== null) {
        <div class="picker-info">
          <span class="coords">{{ lat.toFixed(5) }}, {{ lon.toFixed(5) }}</span>
          <button class="clear-btn" (click)="clearPoint()">&times;</button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .picker-wrapper {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .picker-map {
        width: 100%;
        height: 300px;
        border-radius: var(--radius-md);
        overflow: hidden;
        background: var(--overlay-5);
        cursor: crosshair;
      }
      .picker-info {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: var(--text-xs);
        color: var(--text-muted);
        font-weight: 600;
        letter-spacing: 0.3px;
      }
      .coords {
        font-family: monospace;
      }
      .clear-btn {
        background: transparent;
        border: 1px solid var(--glass-border);
        color: var(--text-muted);
        width: 20px;
        height: 20px;
        border-radius: 4px;
        cursor: pointer;
        font-size: var(--text-sm);
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
      }
      .clear-btn:hover {
        color: var(--danger-color);
        border-color: var(--danger-color);
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingPointPickerComponent implements AfterViewInit, OnChanges, OnDestroy {
  // Backed by signals: a click on the map (Leaflet callback) sets them, and the template must
  // follow without waiting for the parent to re-render.
  private readonly latValue = signal<number | null>(null);
  private readonly lonValue = signal<number | null>(null);

  @Input() set lat(value: number | null) {
    this.latValue.set(value);
  }
  get lat(): number | null {
    return this.latValue();
  }

  @Input() set lon(value: number | null) {
    this.lonValue.set(value);
  }
  get lon(): number | null {
    return this.lonValue();
  }
  @Output() pointChanged = new EventEmitter<MeetingPoint | null>();

  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  private themeService = inject(ThemeService);
  private destroyRef = inject(DestroyRef);

  private map: L.Map | null = null;
  private tileLayer: L.Layer | null = null;
  private marker: L.Marker | null = null;

  ngAfterViewInit(): void {
    const center: L.LatLngExpression =
      this.lat != null && this.lon != null ? [this.lat, this.lon] : [50.8503, 4.3517]; // Default: Brussels
    const zoom = this.lat != null ? 14 : 5;

    this.map = L.map(this.mapContainer.nativeElement, {
      center,
      zoom,
      zoomControl: false,
      attributionControl: false,
    });

    this.themeService.theme$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((theme) => {
      if (!this.map) return;
      if (this.tileLayer) this.map.removeLayer(this.tileLayer);
      this.tileLayer = createBaseLayer(theme).addTo(this.map);
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    if (this.lat != null && this.lon != null) {
      this.marker = L.marker([this.lat, this.lon]).addTo(this.map);
    }

    this.map.on('click', (e: L.LeafletMouseEvent) => {
      this.setPoint(e.latlng.lat, e.latlng.lng);
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.map) return;
    if (changes['lat'] || changes['lon']) {
      this.updateMarker();
    }
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = null;
  }

  private setPoint(lat: number, lon: number): void {
    this.lat = lat;
    this.lon = lon;
    this.updateMarker();
    this.pointChanged.emit({ lat, lon });
  }

  clearPoint(): void {
    this.lat = null;
    this.lon = null;
    if (this.marker && this.map) {
      this.map.removeLayer(this.marker);
      this.marker = null;
    }
    this.pointChanged.emit(null);
  }

  private updateMarker(): void {
    if (!this.map) return;
    if (this.lat != null && this.lon != null) {
      if (this.marker) {
        this.marker.setLatLng([this.lat, this.lon]);
      } else {
        this.marker = L.marker([this.lat, this.lon]).addTo(this.map);
      }
    }
  }
}
