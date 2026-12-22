import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AlignmentService } from '../../../../services/alignment.service';
import { AlignmentHistoryPoint } from '../../../../models/alignment.model';
import { AlignmentEvolutionChartComponent } from '../../../shared/alignment-evolution-chart/alignment-evolution-chart.component';
import { AlignmentBadgeComponent } from '../../../shared/alignment-badge/alignment-badge.component';
import { toDateKey } from '../../../../utils/date.utils';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { Loadable } from '../../../../utils/loadable.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { DayPipe } from '../../../shared/format/when.pipes';

/**
 * Coach-dashboard tab: a managed athlete's plan-alignment over time. Shows the evolution chart plus
 * a per-session list with the athlete's and coach/AI ratings side by side. Loads its own data for
 * the selected athlete over the trailing window.
 */
@Component({
  selector: 'app-coach-alignment-tab',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    CommonModule,
    TranslatePipe,
    AlignmentEvolutionChartComponent,
    AlignmentBadgeComponent,
    DayPipe,
  ],
  templateUrl: './coach-alignment-tab.component.html',
  styleUrl: './coach-alignment-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachAlignmentTabComponent {
  private readonly windowDays = 120;
  private alignmentService = inject(AlignmentService);

  protected readonly history = new Loadable<AlignmentHistoryPoint[]>([]);
  private currentId = '';

  @Input({ required: true }) set athleteId(id: string) {
    if (!id) return;
    this.currentId = id;
    this.load();
  }

  load(): void {
    const from = new Date();
    from.setDate(from.getDate() - this.windowDays);
    this.history.load(
      () =>
        this.alignmentService.getHistory(toDateKey(from), toDateKey(new Date()), this.currentId),
      this.currentId,
    );
  }

  /** Most recent first for the list under the chart. */
  reversed(points: AlignmentHistoryPoint[]): AlignmentHistoryPoint[] {
    return [...points].reverse();
  }
}
