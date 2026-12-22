import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { HistoryService, SavedSession } from '../../../../services/history.service';

/**
 * Unlinks an activity from its planned workout, and says what linking or unlinking did to that
 * workout, with a way back: nothing else on the page shows it. Says the same of activities linked
 * with one another.
 */
@Injectable({ providedIn: 'root' })
export class PlanLinkToasts {
  private readonly history = inject(HistoryService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  unlink({ id, scheduledWorkoutId }: SavedSession): void {
    if (!scheduledWorkoutId) return;
    this.history
      .unlinkFromSchedule(id)
      .subscribe(() =>
        this.say('PLAN_UNLINKED', () =>
          this.history.linkToScheduledWorkout(id, scheduledWorkoutId).subscribe(),
        ),
      );
  }

  linked(sessionId: string): void {
    this.say('PLAN_LINKED', () => this.history.unlinkFromSchedule(sessionId).subscribe());
  }

  /** `count` activities form one group now; 0: the group is gone. */
  activitiesLinked(count: number): void {
    const key = count ? 'LINK_DONE' : 'LINK_REMOVED';
    this.toasts.show(this.translate.instant(`WORKOUT_HISTORY.${key}`, { count }), 'success', 4000);
  }

  private say(key: string, onClick: () => void): void {
    this.toasts.showWithAction(this.translate.instant(`WORKOUT_HISTORY.${key}`), {
      label: this.translate.instant('WORKOUT_HISTORY.AUTO_LINKED_UNDO'),
      undo: true,
      onClick,
    });
  }
}
