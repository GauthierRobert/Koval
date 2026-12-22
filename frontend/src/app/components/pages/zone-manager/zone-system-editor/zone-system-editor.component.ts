import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { DEFAULT_ZONES_BY_SPORT } from '../../../../services/default-zones';
import { SportType, ZoneReferenceType, ZoneSystem } from '../../../../services/zone';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { defaultHeartRateZones, isHeartRateReference } from '../heart-rate-zones';
import { REFERENCES_BY_SPORT } from '../zone-references';
import { copySystem, isSystemDirty, zoneProblem } from '../zone-system-draft';

export type ZoneSaveState = 'idle' | 'saving' | 'saved';

/**
 * Edits a copy of one zone system: nothing changes for the athletes until Save. The bar with
 * Save appears with the first change.
 */
@Component({
  selector: 'app-zone-system-editor',
  standalone: true,
  imports: [FormsModule, TranslatePipe, IconComponent],
  templateUrl: './zone-system-editor.component.html',
  styleUrl: './zone-system-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneSystemEditorComponent {
  private readonly zoneCls = inject(ZoneClassificationService);

  readonly system = input.required<ZoneSystem>();
  readonly saveState = input<ZoneSaveState>('idle');
  readonly deleting = input(false);
  readonly save = output<ZoneSystem>();
  readonly remove = output<void>();

  readonly sports: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];
  readonly references = REFERENCES_BY_SPORT;

  /** Edited field by field through ngModel, so it stays a plain object. */
  draft!: ZoneSystem;

  constructor() {
    effect(() => {
      const system = this.system();
      untracked(() => (this.draft = copySystem(system)));
    });
  }

  get dirty(): boolean {
    return !!this.draft && isSystemDirty(this.draft, this.system());
  }

  get valid(): boolean {
    return (
      !!this.draft.name.trim() &&
      this.draft.zones.length > 0 &&
      this.draft.zones.every((_, i) => zoneProblem(this.draft.zones, i) === null)
    );
  }

  problem(index: number): string | null {
    return zoneProblem(this.draft.zones, index);
  }

  revert(): void {
    this.draft = copySystem(this.system());
  }

  /** Another sport has other references: start again from its own reference and default zones. */
  setSport(sport: SportType): void {
    this.draft.sportType = sport;
    if (this.references[sport].some((r) => r.value === this.draft.referenceType)) return;
    this.draft.referenceType = this.references[sport][0].value;
    this.draft.zones = DEFAULT_ZONES_BY_SPORT[sport].map((z) => ({ ...z }));
  }

  /** Switching between a heart-rate reference and a power/pace one loads matching default zones. */
  setReference(type: ZoneReferenceType): void {
    const crossesKind =
      isHeartRateReference(this.draft.referenceType) !== isHeartRateReference(type);
    this.draft.referenceType = type;
    if (!crossesKind) return;
    this.draft.zones = isHeartRateReference(type)
      ? defaultHeartRateZones(this.draft.sportType, type)
      : DEFAULT_ZONES_BY_SPORT[this.draft.sportType].map((z) => ({ ...z }));
  }

  addZone(): void {
    const zones = this.draft.zones;
    const last = zones[zones.length - 1];
    zones.push({
      label: `Z${zones.length + 1}`,
      low: last ? last.high + 1 : 0,
      high: last ? last.high + 20 : 50,
      description: '',
    });
  }

  removeZone(index: number): void {
    this.draft.zones.splice(index, 1);
  }

  color(index: number): string {
    return this.zoneCls.getZoneColor(index, this.draft.zones, this.draft.sportType);
  }

  /** An open-ended top zone (200 % or more) does not take over the whole bar. */
  width(index: number): number {
    const { low, high } = this.draft.zones[index];
    return Math.min(Math.max((high ?? 0) - (low ?? 0), 6), 50);
  }
}
