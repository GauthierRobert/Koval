import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';

import { IconComponent } from '../../../shared/icon/icon.component';

/** A race-day marker: the goal's name and its A/B/C priority, linking to the goals page. */
@Component({
  selector: 'app-calendar-race-chip',
  standalone: true,
  imports: [IconComponent, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      class="race-chip goal-pill"
      [class.is-a]="goal().priority === 'A'"
      [class.is-compact]="compact()"
      routerLink="/goals"
      [title]="goal().title"
    >
      <svg appIcon="flag" width="12" height="12" aria-hidden="true"></svg>
      <span class="race-title">{{ goal().title }}</span>
      <span class="race-priority" [attr.aria-label]="'CALENDAR.RACE_PRIORITY' | translate">{{
        goal().priority
      }}</span>
    </a>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .race-chip {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 7px 9px;
      border-radius: var(--radius-md);
      background: var(--overlay-5);
      color: var(--text-color);
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
      text-decoration: none;
      transition: background var(--transition-fast);
    }
    .race-chip:hover {
      background: var(--overlay-10);
    }
    .race-chip.is-compact {
      font-size: var(--text-xs);
      padding: 0 6px;
      height: 22px;
      border-radius: var(--radius-sm);
    }
    @media (max-width: 768px) {
      .race-chip {
        min-height: 44px;
        background: var(--surface-card);
        box-sizing: border-box;
      }
    }
    svg {
      flex-shrink: 0;
      fill: none;
      stroke: var(--text-muted);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .is-a svg {
      stroke: var(--accent-color);
      fill: color-mix(in srgb, var(--accent-color) 25%, transparent);
    }
    .race-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .race-priority {
      flex-shrink: 0;
      min-width: 16px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      background: var(--overlay-10);
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .is-a .race-priority {
      background: var(--accent-color);
      color: var(--on-primary-color);
    }
  `,
})
export class CalendarRaceChipComponent {
  readonly goal = input.required<RaceGoal>();
  readonly compact = input(false);
}
