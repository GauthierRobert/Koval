import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { goalDate, RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { daysUntil as sharedDaysUntil } from '../../../shared/format/format.utils';

@Component({
  selector: 'app-coach-goals-tab',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './coach-goals-tab.component.html',
  styleUrl: './coach-goals-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachGoalsTabComponent {
  @Input() athleteGoals$!: Observable<RaceGoal[]>;

  private readonly raceGoalService = inject(RaceGoalService);

  getPriorityColor(priority: string): string {
    return this.raceGoalService.getPriorityColor(priority);
  }

  daysUntil(dateStr: string | undefined | null): number | null {
    return dateStr ? sharedDaysUntil(dateStr) : null;
  }

  goalDate(goal: RaceGoal): string | undefined {
    return goalDate(goal);
  }

  trackGoalById(goal: RaceGoal): string {
    return goal.id;
  }
}
