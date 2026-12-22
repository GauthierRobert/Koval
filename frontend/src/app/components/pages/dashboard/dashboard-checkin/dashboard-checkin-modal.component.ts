import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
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
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import {
  DEVICE_MEASURES,
  firstImplausible,
  hasAnswer,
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
  imports: [NgTemplateOutlet, TranslatePipe, ModalShellComponent, SaveErrorComponent],
  template: `
    <app-modal-shell
      #modal
      size="sm"
      [title]="'DASHBOARD.CHECKIN_TITLE' | translate"
      [subtitle]="'DASHBOARD.CHECKIN_SUBTITLE' | translate"
      [dismissible]="!saving()"
      [unsaved]="changed()"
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

        <details class="ui-fold" [open]="hasDeviceValues() || deviceError()">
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

        <app-save-error
          [error]="saveError()"
          [message]="nothingToSave() ? ('DASHBOARD.CHECKIN_NOTHING' | translate) : null"
        />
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
          [disabled]="saving()"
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
      @let wrong = checked().has(m.key) && !inRange(m, value);
      <label class="modal-field">
        <span>{{ m.labelKey | translate }}</span>
        <span class="measure">
          <input
            type="number"
            [id]="'checkin-' + m.key"
            [attr.inputmode]="m.whole ? 'numeric' : 'decimal'"
            [min]="m.min"
            [max]="m.max"
            [step]="m.step"
            [value]="value ?? ''"
            [attr.aria-invalid]="wrong ? 'true' : null"
            [attr.data-testid]="'checkin-' + m.key"
            (input)="setNumber(m, $any($event.target).value)"
            (blur)="check(m.key)"
          />
          <span class="measure-unit">{{ m.unit }}</span>
        </span>
        @if (wrong) {
          <span class="modal-error" role="alert">{{
            'DASHBOARD.CHECKIN_RANGE' | translate: { min: m.min, max: m.max }
          }}</span>
        } @else if (m.hintKey) {
          <span class="modal-hint">{{ m.hintKey | translate }}</span>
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
    .measure {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
    }
    .measure input {
      flex: 0 1 140px;
      min-width: 0;
    }
    .measure-unit {
      font-size: var(--text-base);
      color: var(--text-muted);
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
  private readonly injector = inject(Injector);

  readonly scales = SCALES;
  readonly steps = [1, 2, 3, 4, 5];
  readonly sleep = SLEEP_HOURS;
  readonly deviceMeasures = DEVICE_MEASURES;
  readonly inRange = inRange;

  readonly values = linkedSignal<WellnessEntryInput>(() => toInput(this.entry()));
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly changed = computed(
    () => JSON.stringify(this.values()) !== JSON.stringify(toInput(this.entry())),
  );
  /** Numbers checked so far: on leaving the field, all of them on Save. */
  readonly checked = signal<ReadonlySet<MeasureKey>>(new Set());
  readonly deviceError = computed(() =>
    DEVICE_MEASURES.some((m) => this.checked().has(m.key) && !inRange(m, this.values()[m.key])),
  );
  private readonly tried = signal(false);
  readonly nothingToSave = computed(() => this.tried() && !hasAnswer(this.values()));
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

  setNumber({ key, whole }: Measure, raw: string): void {
    const value = raw === '' ? null : Number(raw);
    this.values.update((v) => ({ ...v, [key]: whole && value ? Math.round(value) : value }));
  }

  check(key: MeasureKey): void {
    this.checked.update((keys) => new Set(keys).add(key));
  }

  save(): void {
    if (this.saving()) return;
    this.tried.set(true);
    this.checked.set(new Set(['sleepHours', 'restingHr', 'hrvRmssd']));
    const wrong = firstImplausible(this.values());
    if (wrong) {
      // After the fold it may be in has opened.
      afterNextRender(() => document.getElementById('checkin-' + wrong)?.focus(), {
        injector: this.injector,
      });
    }
    if (wrong || this.nothingToSave()) return;
    this.saveError.set(null);
    this.saving.set(true);
    this.wellness
      .saveEntry(this.dateKey(), this.values())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.closed.emit(),
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }
}
