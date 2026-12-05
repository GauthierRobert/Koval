import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { formatTimeText } from '../../../shared/format/format.utils';
import { uiLocale } from '../../../../utils/locale.util';
import {
  MAX_COMPARED_SESSIONS,
  formatPaceSeconds,
  paceFromSpeed,
  sessionIdentity,
} from '../comparison.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

interface LineupCard {
  id: string;
  title: string;
  date: string;
  letter: string;
  color: string;
  isReference: boolean;
  stats: string[];
}

/**
 * The compared sessions as identity cards: the letter and colour every chart and table reuses,
 * the reference marker, and the actions that reshape the comparison (make reference, remove, add).
 */
@Component({
  selector: 'app-comparison-lineup',
  standalone: true,
  imports: [IconComponent, RouterLink, TranslatePipe],
  templateUrl: './comparison-lineup.component.html',
  styleUrl: './comparison-lineup.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonLineupComponent {
  readonly sessions = input.required<ComparisonSessionEntry[]>();
  readonly sportType = input.required<string>();

  readonly makeReference = output<string>();
  readonly remove = output<string>();
  readonly add = output<void>();

  readonly canRemove = computed(() => this.sessions().length > 2);
  readonly canAdd = computed(() => this.sessions().length < MAX_COMPARED_SESSIONS);

  readonly cards = computed<LineupCard[]>(() =>
    this.sessions().map((s, i) => ({
      id: s.id,
      title: s.title,
      date: new Date(s.completedAt).toLocaleDateString(uiLocale(), {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
      ...sessionIdentity(i),
      isReference: i === 0,
      stats: this.statsFor(s),
    })),
  );

  private statsFor(s: ComparisonSessionEntry): string[] {
    const sport = this.sportType();
    const out = [formatTimeText(s.totalDurationSeconds)];
    if (s.tss) out.push(`${Math.round(s.tss)} TSS`);
    if (sport === 'CYCLING') {
      const power = s.normalizedPower || s.avgPower;
      if (power) out.push(`${Math.round(power)} W`);
    } else if (s.avgSpeed) {
      const unit = sport === 'SWIMMING' ? '/100m' : '/km';
      out.push(`${formatPaceSeconds(paceFromSpeed(s.avgSpeed, sport))} ${unit}`);
    }
    return out;
  }
}
