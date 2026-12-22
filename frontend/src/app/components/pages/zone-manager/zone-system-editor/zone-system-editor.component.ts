import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { DEFAULT_ZONES_BY_SPORT } from '../../../../services/default-zones';
import { SportType, Zone, ZoneReferenceType, ZoneSystem } from '../../../../services/zone';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { TakeFocusDirective } from '../../../shared/take-focus/take-focus.directive';
import { defaultHeartRateZones, isHeartRateReference } from '../heart-rate-zones';
import { REFERENCES_BY_SPORT } from '../zone-references';
import {
  copySystem,
  isSystemDirty,
  nextZoneLabel,
  replacedDefault,
  toSaved,
  ZoneNotice,
  zoneNotice,
  zoneProblem,
} from '../zone-system-draft';

export type ZoneSaveState = 'idle' | 'saving' | 'saved';

/**
 * Edits a copy of one zone system: nothing changes for the athletes until Save. The bar with
 * Save appears with the first change, and at once for a new system (one without an id), which only
 * exists here until then. Save with something wrong goes to the first wrong field.
 */
@Component({
  selector: 'app-zone-system-editor',
  standalone: true,
  imports: [
    FormsModule,
    TranslatePipe,
    IconComponent,
    KeepFocusDirective,
    SaveErrorComponent,
    TakeFocusDirective,
  ],
  templateUrl: './zone-system-editor.component.html',
  styleUrl: './zone-system-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneSystemEditorComponent {
  private readonly zoneCls = inject(ZoneClassificationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly system = input.required<ZoneSystem>();
  readonly saveState = input<ZoneSaveState>('idle');
  readonly deleting = input(false);
  /** Why the last save failed; the changes stay in the fields. */
  readonly saveError = input<unknown>(null);
  /** Every system of the coach, to name the default this one would replace. */
  readonly systems = input<ZoneSystem[]>([]);
  readonly save = output<ZoneSystem>();
  /** A new system is given up before it was ever saved. */
  readonly discard = output<void>();
  readonly remove = output<void>();

  readonly sports: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING'];
  readonly references = REFERENCES_BY_SPORT;

  /** Edited field by field through ngModel, so it stays a plain object. */
  draft!: ZoneSystem;
  /** The zones a change of sport or reference replaced, to put them back. */
  replaced: Pick<ZoneSystem, 'zones' | 'sportType' | 'referenceType'> | null = null;
  /** Save was pressed with something wrong: a missing name shows from then on. */
  attempted = false;

  constructor() {
    effect(() => {
      const system = this.system();
      untracked(() => this.start(system));
    });
  }

  get isNew(): boolean {
    return !this.system().id;
  }

  /** The coach changed something that leaving would lose. */
  get dirty(): boolean {
    return !!this.draft && isSystemDirty(this.draft, this.system());
  }

  get replacedDefault(): ZoneSystem | null {
    return replacedDefault(this.draft, this.systems());
  }

  get heartRate(): boolean {
    return isHeartRateReference(this.draft.referenceType);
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

  /** Only for a zone that has no problem: one message at a time. */
  notice(index: number): ZoneNotice | null {
    return this.problem(index) ? null : zoneNotice(this.draft.zones, index);
  }

  submit(): void {
    if (this.saveState() === 'saving') return;
    this.attempted = !this.valid;
    if (this.valid) this.save.emit(toSaved(this.draft));
    // The name error renders with this click; the wrong field is there after it.
    else setTimeout(() => this.focusFirstProblem());
  }

  revert(): void {
    if (this.isNew) {
      this.discard.emit();
      return;
    }
    this.start(this.system());
    // The bar with the button that was pressed goes away.
    this.focus();
  }

  /** Puts the keyboard at the start of the editor: Tab goes to the name. */
  focus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.editor')?.focus({ preventScroll: true });
  }

  private start(system: ZoneSystem): void {
    this.draft = copySystem(system);
    this.replaced = null;
    this.attempted = false;
  }

  private focusFirstProblem(): void {
    const field = this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  }

  /** Another sport has other references: start again from its own reference and default zones. */
  setSport(sport: SportType): void {
    if (this.references[sport].some((r) => r.value === this.draft.referenceType)) {
      this.draft.sportType = sport;
      return;
    }
    const zones = DEFAULT_ZONES_BY_SPORT[sport].map((z) => ({ ...z }));
    this.replaceZones(sport, this.references[sport][0].value, zones);
  }

  /** Switching between a heart-rate reference and a power/pace one loads matching default zones. */
  setReference(type: ZoneReferenceType): void {
    const crossesKind =
      isHeartRateReference(this.draft.referenceType) !== isHeartRateReference(type);
    if (!crossesKind) {
      this.draft.referenceType = type;
      return;
    }
    const { sportType } = this.draft;
    const zones = isHeartRateReference(type)
      ? defaultHeartRateZones(sportType, type)
      : DEFAULT_ZONES_BY_SPORT[sportType].map((z) => ({ ...z }));
    this.replaceZones(sportType, type, zones);
  }

  /** Puts back the zones, sport and reference from before the last replacement. */
  undoReplace(): void {
    if (this.replaced) Object.assign(this.draft, this.replaced);
    this.replaced = null;
  }

  private replaceZones(sport: SportType, reference: ZoneReferenceType, zones: Zone[]): void {
    const { sportType, referenceType, zones: before } = this.draft;
    // Untouched default zones of a new system are no loss.
    this.replaced = this.isNew && !this.dirty ? null : { sportType, referenceType, zones: before };
    Object.assign(this.draft, { sportType: sport, referenceType: reference, zones });
  }

  addZone(): void {
    const zones = this.draft.zones;
    const last = zones[zones.length - 1];
    zones.push({
      label: nextZoneLabel(zones),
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
