import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { MENU_BELOW_END } from '../../../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { TranslatePipe } from '@ngx-translate/core';
import {
  ClubTestIteration,
  ClubTestResult,
  TestSegment,
} from '../../../../../../../services/club-test.service';
import { targetLabelKey } from '../test-display.utils';

/** Results of one test period: rank (leaderboard tests), segment values and computed references. */
@Component({
  selector: 'app-test-results-table',
  standalone: true,
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, IconComponent, DecimalPipe, TranslatePipe],
  templateUrl: './test-results-table.component.html',
  styleUrl: './test-results-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestResultsTableComponent {
  readonly competitionMode = input(false);
  readonly menuPositions = MENU_BELOW_END;

  readonly iteration = input.required<ClubTestIteration>();
  readonly results = input.required<ClubTestResult[]>();
  readonly currentUserId = input<string | null>(null);
  readonly isCoach = input(false);
  readonly edit = output<ClubTestResult>();
  readonly apply = output<ClubTestResult>();

  targetLabelKey(t: string): string {
    return targetLabelKey(t);
  }

  formatSegmentValue(seg: TestSegment, value: number | undefined): string {
    if (value === undefined || value === null) return '—';
    if (
      seg.resultUnit === 'SECONDS' ||
      seg.resultUnit === 'PACE_S_PER_KM' ||
      seg.resultUnit === 'PACE_S_PER_100M'
    ) {
      return formatSeconds(value);
    }
    if (seg.resultUnit === 'WATTS') return `${Math.round(value)} W`;
    if (seg.resultUnit === 'METERS') return `${Math.round(value)} m`;
    return value.toString();
  }
}

function formatSeconds(totalSeconds: number): string {
  const total = Math.round(totalSeconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
