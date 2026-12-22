import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AnalysisPanelComponent } from '../analysis-panel/analysis-panel.component';
import { BestEffort } from '../analysis/overview';
import { formatElapsed, formatPaceValue } from '../analysis/series';
import { formatPercent } from '../../../../utils/percent.util';

/**
 * The session's best efforts — highest average power over 5 s … 60 min (rides) or fastest
 * 400 m … half marathon (runs). Each row pins its stretch on the timeline.
 */
@Component({
  selector: 'app-best-efforts-panel',
  standalone: true,
  imports: [TranslatePipe, AnalysisPanelComponent],
  template: `
    <app-analysis-panel
      [heading]="'ANALYSIS.EFFORTS.TITLE' | translate"
      [subtitle]="'ANALYSIS.EFFORTS.SUBTITLE' | translate"
    >
      <ul class="efforts" [attr.data-kind]="efforts()[0]?.kind">
        @for (r of rows(); track r.effort.key) {
          <li>
            <button
              type="button"
              class="effort"
              [class.active]="activeKey() === r.effort.key"
              [attr.aria-pressed]="activeKey() === r.effort.key"
              (click)="picked.emit(r.effort)"
            >
              <span class="window">{{ r.effort.label }}</span>
              <span class="track"><span class="bar" [style.width.%]="r.barPct"></span></span>
              <span class="value num"
                >{{ r.value }}<span class="unit">{{ r.unit }}</span></span
              >
              <span class="sub num">{{ r.sub }}</span>
            </button>
          </li>
        }
      </ul>
    </app-analysis-panel>
  `,
  styleUrl: './best-efforts-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BestEffortsPanelComponent {
  readonly efforts = input.required<BestEffort[]>();
  readonly ftp = input<number | null>(null);
  readonly activeKey = input<string | null>(null);
  readonly picked = output<BestEffort>();

  readonly rows = computed(() => {
    const efforts = this.efforts();
    const power = efforts[0]?.kind === 'power';
    const best = power
      ? Math.max(1, ...efforts.map((e) => e.value))
      : Math.min(...efforts.map((e) => e.paceSecPerKm ?? Infinity));
    const ftp = this.ftp();
    return efforts.map((e) => ({
      effort: e,
      value: power ? String(e.value) : formatPaceValue(e.paceSecPerKm ?? 0),
      unit: power ? ' W' : ' /km',
      sub: power
        ? ftp
          ? `${formatPercent((e.value / ftp) * 100)} FTP`
          : ''
        : formatElapsed(e.value),
      barPct: power ? (e.value / best) * 100 : (best / (e.paceSecPerKm ?? best)) * 100,
    }));
  });
}
