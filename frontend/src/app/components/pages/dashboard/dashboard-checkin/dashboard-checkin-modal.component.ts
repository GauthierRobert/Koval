import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  WellnessEntry,
  WellnessEntryInput,
  WellnessService,
} from '../../../../services/wellness.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import {
  canSaveCheckin,
  DEVICE_MEASURES,
  inRange,
  Measure,
  MeasureKey,
  ScaleKey,
  SCALES,
  SLEEP_HOURS,
  toInput,
} from './checkin.utils';

/** The check-in form: taps on 1–5 scales first, numbers from a watch folded away. */
@Component({
  selector: 'app-dashboard-checkin-modal',
  standalone: true,
  imports: [NgTemplateOutlet, TranslatePipe, ModalShellComponent],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="'DASHBOARD.CHECKIN_TITLE' | translate"
      [subtitle]="'DASHBOARD.CHECKIN_SUBTITLE' | translate"
      [dismissible]="!saving()"
      (closed)="closed.emit()"
    >
      <div class="modal-stack">
        <ng-container [ngTemplateOutlet]="field" [ngTemplateOutletContext]="{ $implicit: sleep }" />

        @for (key of scales; track key) {
          <div class="scale" role="group" [attr.aria-labelledby]="'ck-' + key">
            <span class="scale-label" [id]="'ck-' + key">{{
              'DASHBOARD.CHECKIN_SCALE_' + key | translate
            }}</span>
            <div class="scale-row">
              @for (n of steps; track n) {
                <button
                  type="button"
                  class="scale-btn"
                  [attr.aria-pressed]="values()[key] === n"
                  [attr.data-testid]="'checkin-' + key + '-' + n"
                  (click)="toggle(key, n)"
                >
                  {{ n }}
                </button>
              }
            </div>
            <span class="scale-ends">
              <span>{{ 'DASHBOARD.CHECKIN_LOW_' + key | translate }}</span>
              <span>{{ 'DASHBOARD.CHECKIN_HIGH_' + key | translate }}</span>
            </span>
          </div>
        }

        <details class="ui-fold" [open]="hasDeviceValues()">
          <summary>{{ 'DASHBOARD.CHECKIN_DEVICE' | translate }}</summary>
          <div class="modal-stack">
            @for (m of deviceMeasures; track m.key) {
              <ng-container
                [ngTemplateOutlet]="field"
                [ngTemplateOutletContext]="{ $implicit: m }"
              />
            }
          </div>
        </details>
      </div>

      <div modal-footer>
        <button
          type="button"
          class="btn-ghost-neutral"
          [disabled]="saving()"
          (click)="modal.dismiss()"
        >
          {{ 'COMMON.CANCEL' | translate }}
        </button>
        <button
          type="button"
          class="btn-primary"
          data-testid="checkin-save"
          [disabled]="saving() || !canSave()"
          (click)="save()"
        >
          @if (saving()) {
            <span class="btn-spinner" aria-hidden="true"></span>
          }
          {{ 'DASHBOARD.CHECKIN_SAVE' | translate }}
        </button>
      </div>
    </app-modal-shell>

    <ng-template #field let-m>
      @let value = numberOf(m);
      @let ok = inRange(m, value);
      <label class="modal-field">
        <span>{{ m.labelKey | translate }}</span>
        <input
          type="number"
          inputmode="decimal"
          [min]="m.min"
          [max]="m.max"
          [step]="m.step"
          [value]="value ?? ''"
          [attr.aria-invalid]="ok ? null : 'true'"
          [attr.data-testid]="'checkin-' + m.key"
          (input)="setNumber(m.key, $any($event.target).value)"
        />
        @if (!ok) {
          <span class="scale-error" role="alert">{{
            'DASHBOARD.CHECKIN_RANGE' | translate: { min: m.min, max: m.max }
          }}</span>
        }
      </label>
    </ng-template>
  `,
  styles: `
    .scale {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .scale-label {
      font-size: var(--text-base);
      font-weight: var(--weight-medium);
    }
    .scale-row {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: var(--space-xs);
    }
    .scale-btn {
      min-height: 44px;
      border: 1px solid transparent;
      border-radius: var(--radius-md);
      background: var(--overlay-5);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
      cursor: pointer;
      transition: background var(--transition-fast);
    }
    .scale-btn:hover {
      background: var(--overlay-10);
    }
    .scale-btn[aria-pressed='true'] {
      border-color: var(--accent-border);
      background: var(--accent-subtle);
      color: var(--text-color);
    }
    .scale-ends {
      display: flex;
      justify-content: space-between;
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .scale-error {
      font-size: var(--text-sm);
      color: var(--danger-text);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardCheckinModalComponent {
  readonly dateKey = input.required<string>();
  readonly entry = input<WellnessEntry | null>(null);
  readonly closed = output<void>();

  private readonly wellness = inject(WellnessService);
  private readonly destroyRef = inject(DestroyRef);

  readonly scales = SCALES;
  readonly steps = [1, 2, 3, 4, 5];
  readonly sleep = SLEEP_HOURS;
  readonly deviceMeasures = DEVICE_MEASURES;
  readonly inRange = inRange;

  readonly values = linkedSignal<WellnessEntryInput>(() => toInput(this.entry()));
  readonly saving = signal(false);
  readonly canSave = computed(() => canSaveCheckin(this.values()));
  /** Whether the entry already had them when the dialog opened. */
  readonly hasDeviceValues = computed(() =>
    DEVICE_MEASURES.some((m) => this.entry()?.[m.key] != null),
  );

  toggle(key: ScaleKey, value: number): void {
    this.values.update((v) => ({ ...v, [key]: v[key] === value ? null : value }));
  }

  numberOf(measure: Measure): number | null | undefined {
    return this.values()[measure.key];
  }

  setNumber(key: MeasureKey, raw: string): void {
    this.values.update((v) => ({ ...v, [key]: raw === '' ? null : Number(raw) }));
  }

  save(): void {
    if (this.saving() || !this.canSave()) return;
    this.saving.set(true);
    this.wellness
      .saveEntry(this.dateKey(), this.values())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.closed.emit(),
        error: () => this.saving.set(false), // surfaced by the error interceptor
      });
  }
}
