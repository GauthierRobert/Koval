import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RpeScaleComponent } from '../../session-analysis/session-hero/rpe-scale.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

export type ManualSportType = 'CYCLING' | 'RUNNING' | 'SWIMMING';

const SPORTS: { value: ManualSportType; labelKey: string }[] = [
  { value: 'CYCLING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_BIKE' },
  { value: 'RUNNING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_RUN' },
  { value: 'SWIMMING', labelKey: 'WORKOUT_HISTORY.SPORT_FILTER_SWIM' },
];

/** Fields that can be wrong, in the order of the form. */
type ManualField = 'date' | 'duration';
const FIELDS: ManualField[] = ['date', 'duration'];

export interface ManualSessionInput {
  title: string;
  sportType: ManualSportType;
  /** ISO date-time string in the user's local zone (no offset). Spring parses as LocalDateTime. */
  completedAt: string;
  totalDurationSeconds: number;
  totalDistance: number | null;
  avgPower: number | null;
  avgHR: number | null;
  avgCadence: number | null;
  rpe: number | null;
}

/**
 * Modal form for adding a completed session by hand — used when no FIT file is available
 * (outdoor run on watch with broken sync, club swim, etc.). Distance is collected in km
 * and converted to metres at submit; duration is collected as H/M/S and folded to seconds.
 */
@Component({
  selector: 'app-manual-session-modal',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ModalShellComponent, RpeScaleComponent, SaveErrorComponent],
  templateUrl: './manual-session-modal.component.html',
  styleUrl: './manual-session-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManualSessionModalComponent implements OnChanges {
  @Input() open = false;
  @Output() closed = new EventEmitter<void>();
  @Output() create = new EventEmitter<ManualSessionInput>();

  private readonly translate = inject(TranslateService);
  readonly sports = SPORTS;

  title = '';
  sportType: ManualSportType = 'CYCLING';
  /** Local YYYY-MM-DDTHH:mm string from <input type="datetime-local">. */
  completedAt = '';
  hours = 1;
  minutes = 0;
  seconds = 0;
  distanceKm: number | null = null;
  avgPower: number | null = null;
  avgHR: number | null = null;
  avgCadence: number | null = null;
  rpe: number | null = null;

  readonly submitting = signal(false);
  readonly saveError = signal<unknown>(null);
  /** Fields left or submitted: only those say what is wrong. */
  readonly checked = signal<ReadonlySet<ManualField>>(new Set());

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.resetForm();
    }
  }

  private resetForm(): void {
    this.title = '';
    this.sportType = 'CYCLING';
    this.completedAt = this.nowLocalIso();
    this.hours = 1;
    this.minutes = 0;
    this.seconds = 0;
    this.distanceKm = null;
    this.avgPower = null;
    this.avgHR = null;
    this.avgCadence = null;
    this.rpe = null;
    this.submitting.set(false);
    this.saveError.set(null);
    this.checked.set(new Set());
  }

  /** YYYY-MM-DDTHH:mm in local time, suitable as the default value of datetime-local. */
  private nowLocalIso(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  get durationSeconds(): number {
    return (this.hours || 0) * 3600 + (this.minutes || 0) * 60 + (this.seconds || 0);
  }

  check(field: ManualField): void {
    this.checked.update((fields) => new Set([...fields, field]));
  }

  /** Moving from hours to minutes is not leaving the duration. */
  onDurationLeft(event: FocusEvent): void {
    const group = event.currentTarget as HTMLElement;
    if (!group.contains(event.relatedTarget as Node | null)) this.check('duration');
  }

  /** What is wrong with a field the athlete has been through; null when nothing is. */
  shownError(field: ManualField): string | null {
    return this.checked().has(field) ? this.errorOf(field) : null;
  }

  private errorOf(field: ManualField): string | null {
    if (field === 'duration') {
      const parts = [this.hours, this.minutes, this.seconds];
      const valid = this.durationSeconds > 0 && parts.every((n) => (n ?? 0) >= 0);
      return valid ? null : 'WORKOUT_HISTORY.MANUAL_ERR_DURATION';
    }
    if (!this.completedAt) return 'WORKOUT_HISTORY.MANUAL_ERR_DATE_REQUIRED';
    return this.completedAt > this.nowLocalIso() ? 'WORKOUT_HISTORY.MANUAL_ERR_FUTURE' : null;
  }

  onSubmit(form: HTMLElement): void {
    if (this.submitting()) return;
    this.checked.set(new Set(FIELDS));
    const wrong = FIELDS.find((field) => this.errorOf(field));
    if (wrong) {
      form.querySelector<HTMLElement>(`[data-field="${wrong}"]`)?.focus();
      return;
    }
    this.saveError.set(null);
    this.submitting.set(true);
    const payload: ManualSessionInput = {
      title: this.title?.trim() || this.defaultTitle(),
      sportType: this.sportType,
      completedAt: this.completedAt.length === 16 ? `${this.completedAt}:00` : this.completedAt,
      totalDurationSeconds: this.durationSeconds,
      totalDistance: this.distanceKm != null ? this.distanceKm * 1000 : null,
      avgPower: this.sportType === 'CYCLING' ? this.avgPower : null,
      avgHR: this.avgHR,
      avgCadence: this.sportType === 'SWIMMING' ? null : this.avgCadence,
      rpe: this.rpe,
    };
    this.create.emit(payload);
  }

  private defaultTitle(): string {
    return this.translate.instant(`WORKOUT_HISTORY.MANUAL_DEFAULT_${this.sportType}`);
  }

  /** The page could not save it: everything typed stays, with the reason. */
  failed(error: unknown): void {
    this.submitting.set(false);
    this.saveError.set(error);
  }
}
