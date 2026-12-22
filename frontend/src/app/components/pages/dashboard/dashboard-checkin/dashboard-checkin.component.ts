import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { WellnessService } from '../../../../services/wellness.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SIGNAL_KEYS, todaysEntry } from './checkin.utils';
import { DashboardCheckinModalComponent } from './dashboard-checkin-modal.component';

/** Morning check-in: invites the athlete to log how they slept and feel, then sums it up. */
@Component({
  selector: 'app-dashboard-checkin',
  standalone: true,
  imports: [AsyncPipe, DecimalPipe, TranslatePipe, IconComponent, DashboardCheckinModalComponent],
  template: `
    <!-- Hidden when the log cannot be read: the rest of the dashboard does not need it. -->
    @if (trend$ | async; as trend) {
      @let entry = todaysEntry(trend, todayKey());
      <section class="ck glass" aria-labelledby="ck-title" data-testid="dashboard-checkin">
        <svg appIcon="heart" class="ck-icon" width="20" height="20" aria-hidden="true"></svg>
        <div class="ck-text">
          <h2 id="ck-title" class="ck-title">
            {{ (entry ? 'DASHBOARD.CHECKIN_DONE_TITLE' : 'DASHBOARD.CHECKIN_TITLE') | translate }}
            @if (entry && trend.signal; as signal) {
              <span
                class="ui-tag"
                [class.ui-tag--success]="signal === 'GOOD'"
                [class.ui-tag--danger]="signal === 'LOW'"
                [title]="'DASHBOARD.CHECKIN_SIGNAL_HINT' | translate"
                >{{ signalKeys[signal] | translate }}</span
              >
            }
          </h2>
          @if (entry) {
            <ul class="ui-meta">
              @if (isLogged(entry.sleepHours)) {
                @let slept = entry.sleepHours | number: '1.0-2';
                <li>{{ 'DASHBOARD.CHECKIN_SLEPT' | translate: { hours: slept } }}</li>
              }
              @if (isLogged(entry.fatigue)) {
                <li>{{ 'DASHBOARD.CHECKIN_FATIGUE_OF' | translate: { value: entry.fatigue } }}</li>
              }
              @if (isLogged(entry.soreness)) {
                <li>
                  {{ 'DASHBOARD.CHECKIN_SORENESS_OF' | translate: { value: entry.soreness } }}
                </li>
              }
              @if (isLogged(entry.restingHr)) {
                <li>{{ entry.restingHr }} bpm</li>
              }
              @if (isLogged(entry.hrvRmssd)) {
                <li>{{ 'DASHBOARD.CHECKIN_HRV_VALUE' | translate: { value: entry.hrvRmssd } }}</li>
              }
            </ul>
          } @else {
            <p class="ck-hint">{{ 'DASHBOARD.CHECKIN_HINT' | translate }}</p>
          }
        </div>
        <button
          type="button"
          class="btn-ghost-neutral"
          data-testid="checkin-open"
          (click)="open.set(true)"
        >
          {{ (entry ? 'DASHBOARD.CHECKIN_EDIT' : 'DASHBOARD.CHECKIN_START') | translate }}
        </button>
      </section>

      @if (open()) {
        <app-dashboard-checkin-modal
          [dateKey]="todayKey()"
          [entry]="entry"
          (closed)="open.set(false)"
        />
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .ck {
      display: flex;
      align-items: center;
      gap: var(--space-sm) var(--space-md);
      padding: var(--space-md);
      border-radius: var(--radius-xl);
    }
    .ck-icon {
      flex: none;
      color: var(--text-muted);
    }
    .ck-text {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .ck-title {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-sm);
      margin: 0;
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
    }
    .ck-hint {
      margin: 0;
      font-size: var(--text-sm);
      line-height: 1.4;
      color: var(--text-muted);
    }
    .ck > button {
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardCheckinComponent {
  private readonly wellness = inject(WellnessService);

  readonly todayKey = input.required<string>();

  readonly trend$ = this.wellness.trend$;
  readonly open = signal(false);
  readonly signalKeys = SIGNAL_KEYS;
  readonly todaysEntry = todaysEntry;

  /** 0 counts as a value; the API may leave a field null or out. */
  isLogged(value: number | null | undefined): boolean {
    return typeof value === 'number';
  }

  constructor() {
    this.wellness.loadTrend();
  }
}
