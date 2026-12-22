import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ConnectedPosition } from '@angular/cdk/overlay';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingPlan } from '../../../../models/plan.model';
import { IconComponent } from '../../../shared/icon/icon.component';
import { PlanStatusTagComponent } from '../plan-status-tag/plan-status-tag.component';

export type PlanHeaderAction = 'next' | 'edit' | 'activate' | 'pause' | 'complete' | 'delete';

/**
 * Title of the plan page with the one action that fits its status (activate, resume, open the next
 * workout); everything occasional or destructive is in the menu.
 */
@Component({
  selector: 'app-plan-header',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DatePipe,
    RouterLink,
    TranslatePipe,
    IconComponent,
    PlanStatusTagComponent,
  ],
  templateUrl: './plan-header.component.html',
  styleUrl: './plan-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanHeaderComponent {
  readonly plan = input.required<TrainingPlan>();
  /** Only the plan's owner may change, pause or delete it. */
  readonly owner = input(true);
  readonly editable = input(false);
  /** The athlete's next workout: today's, a later one, or none. */
  readonly next = input<'today' | 'later' | null>(null);
  readonly action = output<PlanHeaderAction>();

  readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  ];

  run(action: PlanHeaderAction): void {
    this.action.emit(action);
  }
}
