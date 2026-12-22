import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  FamilyEffectiveness,
  TrainingEffectivenessReport,
  TrainingEffectivenessService,
} from '../../../../services/training-effectiveness.service';
import { toDateKey } from '../../../../utils/date.utils';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { Loadable } from '../../../../utils/loadable.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { SegmentedComponent } from '../../../shared/segmented/segmented.component';
import { DayPipe } from '../../../shared/format/when.pipes';
import { SignedPipe } from '../../../shared/format/signed.pipe';
import { DurationPipe } from '../../../shared/format/duration.pipe';
import { effectivenessSummary } from './effectiveness-summary';

/**
 * Coach-dashboard tab: which workout families produced the most fitness return for this athlete
 * over the trailing window. Wraps {@link TrainingEffectivenessService} and renders the ranking
 * table, period gain, and the underlying first- vs second-half power-curve split.
 */
@Component({
  selector: 'app-coach-effectiveness-tab',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    SegmentedComponent,
    CommonModule,
    TranslatePipe,
    DayPipe,
    DurationPipe,
    SignedPipe,
  ],
  templateUrl: './coach-effectiveness-tab.component.html',
  styleUrl: './coach-effectiveness-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachEffectivenessTabComponent {
  private readonly defaultWindowDays = 90;
  readonly windowOptions = [60, 90, 180].map((d) => ({
    value: d,
    label: `EFFECTIVENESS.WINDOW_${d}`,
  }));
  readonly reportedDurations = [300, 1200, 3600];
  readonly summary = effectivenessSummary;

  private service = inject(TrainingEffectivenessService);
  private currentAthleteId: string | null = null;

  windowDays = this.defaultWindowDays;

  protected readonly loaded = new Loadable<TrainingEffectivenessReport | null>(null);

  @Input({ required: true }) set athleteId(id: string) {
    if (!id) return;
    this.currentAthleteId = id;
    this.load();
  }

  setWindow(days: number): void {
    if (this.windowDays === days) return;
    this.windowDays = days;
    this.load();
  }

  trackFamily(_index: number, item: FamilyEffectiveness): string {
    return item.family;
  }

  trackDuration(_index: number, item: number): number {
    return item;
  }

  effectivenessClass(value: number | null): string {
    if (value === null) return 'eff-na';
    if (value > 1.5) return 'eff-strong';
    if (value > 0) return 'eff-positive';
    if (value < -0.5) return 'eff-negative';
    return 'eff-neutral';
  }

  load(): void {
    const id = this.currentAthleteId;
    if (!id) return;
    const from = new Date();
    from.setDate(from.getDate() - this.windowDays);
    this.loaded.load(
      () => this.service.evaluate(id, toDateKey(from), toDateKey(new Date())),
      `${id}|${this.windowDays}`,
    );
  }
}
