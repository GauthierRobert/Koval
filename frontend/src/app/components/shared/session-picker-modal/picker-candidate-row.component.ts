import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SimilarSessionDto } from '../../../services/session-comparison.service';
import { SessionIdentity } from '../../pages/session-comparison/comparison.utils';
import { formatDuration, formatFixed } from '../format/format.utils';
import { formatDayHeader } from '../../../utils/date.utils';

export interface PickerCandidate {
  id: string;
  title: string;
  /** Day with the weekday; the year only when it is not this one. */
  day: string;
  date: string;
  stats: string[];
  similarity: number;
  matchLevel: 'high' | 'medium' | 'low';
}

export function toCandidate(s: SimilarSessionDto): PickerCandidate {
  // Most telling first: on phones only the first two stats are shown.
  const stats = [formatDuration(s.totalDurationSeconds)];
  if (s.tss) stats.push(`${Math.round(s.tss)} TSS`);
  const power = s.normalizedPower || s.avgPower;
  if (power) stats.push(`${Math.round(power)} W`);
  if (s.totalDistance) stats.push(`${formatFixed(s.totalDistance / 1000, 1)} km`);
  const similarity = Math.round(s.similarityPercent);
  return {
    id: s.id,
    title: s.title,
    day: formatDayHeader(
      s.completedAt,
      new Date(s.completedAt).getFullYear() === new Date().getFullYear() ? 'short' : 'year',
    ),
    date: s.completedAt,
    stats,
    similarity,
    matchLevel: similarity >= 75 ? 'high' : similarity >= 50 ? 'medium' : 'low',
  };
}

/** One activity of the comparison picker; once picked it carries its letter and colour. */
@Component({
  selector: 'app-picker-candidate-row',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    @let c = candidate();
    <button
      type="button"
      class="candidate"
      [class.is-selected]="!!identity()"
      [style.--series]="identity()?.color"
      [attr.aria-pressed]="!!identity()"
      [disabled]="disabled()"
      (click)="toggled.emit()"
    >
      <span class="pick" aria-hidden="true">{{ identity()?.letter }}</span>
      <span class="candidate-info">
        <span class="candidate-title">{{ c.title }}</span>
        <span class="candidate-meta">
          <span>{{ c.day }}</span>
          @for (stat of c.stats; track $index) {
            <span>{{ stat }}</span>
          }
        </span>
      </span>
      <span
        class="match"
        [attr.data-level]="c.matchLevel"
        [title]="'SESSION_COMPARE.PICKER_MATCH_HINT' | translate"
      >
        <span class="match-value">{{
          'SESSION_COMPARE.PICKER_MATCH' | translate: { pct: c.similarity }
        }}</span>
        <span class="match-track" aria-hidden="true"
          ><span class="match-fill" [style.width.%]="c.similarity"></span
        ></span>
      </span>
    </button>
  `,
  styleUrl: './picker-candidate-row.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerCandidateRowComponent {
  readonly candidate = input.required<PickerCandidate>();
  readonly identity = input<SessionIdentity | null>(null);
  readonly disabled = input(false);
  readonly toggled = output<void>();
}
