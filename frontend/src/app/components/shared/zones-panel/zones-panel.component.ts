import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SportType, ZoneSystem } from '../../../services/zone';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { formatPace } from '../format/format.utils';
import {
  isOpenTop,
  ReferenceValues,
  resolveReference,
  ZoneReference,
  zoneBarWeight,
  zoneRange,
} from './zone-range.utils';
import { formatPercent } from '../../../utils/percent.util';

export const ZONE_SPORTS: readonly SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];

interface ZoneRow {
  label: string;
  /** Translation key for Koval's default zones, raw text for a custom system. */
  name: string;
  translateName: boolean;
  feelKey: string | null;
  pct: string;
  range: string;
  split: string | null;
  color: string;
  weight: number;
}

/**
 * The zones of one sport, computed live from the athlete's reference values: Koval's default
 * zones or one of the athlete's zone systems. Pure view: the parent passes the values, so a
 * value being edited elsewhere on the page updates the ranges as it is typed.
 */
@Component({
  selector: 'app-zones-panel',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './zones-panel.component.html',
  styleUrl: './zones-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZonesPanelComponent {
  private zoneCls = inject(ZoneClassificationService);

  readonly values = input.required<ReferenceValues>();
  readonly systems = input<ZoneSystem[]>([]);
  readonly sport = model<SportType>('CYCLING');
  /** Shows sport tabs inside the panel (when the page has none of its own). */
  readonly sportSelectable = input(false);

  readonly sports = ZONE_SPORTS;
  private readonly systemId = signal('');

  readonly vm = computed(() => {
    const sport = this.sport();
    const systems = this.systems().filter((s) => s.sportType === sport && s.zones?.length);
    const selected = systems.find((s) => s.id === this.systemId()) ?? null;
    const zones = selected ? selected.zones : this.zoneCls.defaultZonesBySport[sport];
    const ref = resolveReference(selected, sport, this.values());
    const rows: ZoneRow[] = zones.map((z, i) => {
      const range = ref ? zoneRange(z, ref) : null;
      return {
        label: z.label,
        name: selected ? (z.description ?? '') : `THRESHOLDS.ZONE_${sport}_${i + 1}`,
        translateName: !selected,
        feelKey: selected ? null : `THRESHOLDS.FEEL_${sport}_${i + 1}`,
        pct: isOpenTop(z) ? `> ${formatPercent(z.low)}` : `${z.low}–${formatPercent(z.high)}`,
        range: range?.main ?? '—',
        split: range?.split ?? null,
        color: this.zoneCls.getZoneColor(i, zones, sport),
        weight: zoneBarWeight(z, sport),
      };
    });
    return {
      sport,
      systems,
      selectedId: selected?.id ?? '',
      refName: selected
        ? selected.referenceName || selected.referenceType
        : `THRESHOLDS.REF_${sport}`,
      translateRefName: !selected,
      refValue: ref ? this.formatReference(ref) : null,
      rows,
    };
  });

  selectSystem(id: string): void {
    this.systemId.set(id);
  }

  selectSport(sport: SportType): void {
    this.sport.set(sport);
  }

  private formatReference(ref: ZoneReference): string {
    if (ref.kind === 'pace') return `${formatPace(ref.value)} ${ref.unit}`;
    return ref.unit ? `${ref.value} ${ref.unit}` : `${ref.value}`;
  }
}
