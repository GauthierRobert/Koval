import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RaceGoal } from '../../../../services/race-goal.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { GoalView, preparationProgress, sportIcon } from '../goal-utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/** Closer to the race, a new plan no longer helps. */
const MIN_PLAN_DAYS = 14;

const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Hero card for the athlete's main goal: countdown ring, key facts and the next step. */
@Component({
  selector: 'app-goal-focus-card',
  standalone: true,
  imports: [IconComponent, DatePipe, RouterLink, TranslatePipe, SportIconComponent],
  templateUrl: './goal-focus-card.component.html',
  styleUrl: './goal-focus-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalFocusCardComponent {
  readonly view = input<GoalView | null>(null);
  /** The plan preparing this goal, when there is one. */
  readonly planId = input<string | null>(null);
  readonly edit = output<RaceGoal>();
  readonly create = output<void>();

  readonly locale = uiLocale();
  readonly ringRadius = RING_RADIUS;
  readonly ringCircumference = RING_CIRCUMFERENCE;

  readonly icon = computed(() => sportIcon(this.view()?.goal.sport));
  readonly progress = computed(() => {
    const v = this.view();
    return v ? preparationProgress(v) : null;
  });
  /** Stroke offset of the ring: full when the preparation is over, empty when it starts. */
  readonly ringOffset = computed(() => RING_CIRCUMFERENCE * (1 - (this.progress() ?? 0) / 100));
  /** What to do next: give the race a date, train for it, then get ready for the day. */
  readonly step = computed<'date' | 'plan' | 'open-plan' | 'race'>(() => {
    if (this.planId()) return 'open-plan';
    const days = this.view()?.days ?? null;
    if (days === null) return 'date';
    return days >= MIN_PLAN_DAYS ? 'plan' : 'race';
  });
  readonly weeks = computed(() => {
    const days = this.view()?.days;
    return days != null && days >= 14 ? Math.floor(days / 7) : null;
  });
}
