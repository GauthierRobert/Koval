import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { Group } from '../../../../services/group.service';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CoachAvatarComponent } from '../../coach-dashboard/coach-avatar/coach-avatar.component';

/** A group with the athletes in it and the code that lets new ones join. */
export interface GroupView extends Group {
  groupAthletes: User[];
  inviteCode?: string;
}

/** One training group: its athletes, how to add more, and "assign a workout". */
@Component({
  selector: 'app-group-card',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CoachAvatarComponent,
    IconComponent,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './group-card.component.html',
  styleUrl: './group-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupCardComponent {
  readonly group = input.required<GroupView>();
  /** The coach's whole roster, to offer the athletes who are not in the group yet. */
  readonly athletes = input<User[]>([]);

  readonly assign = output<void>();
  readonly shareInvite = output<void>();
  readonly rename = output<void>();
  readonly delete = output<void>();
  readonly addAthletes = output<void>();
  readonly athleteRemove = output<User>();

  readonly menuPositions = MENU_BELOW_END;
  readonly isFull = computed(() => {
    const { maxAthletes, groupAthletes } = this.group();
    return maxAthletes > 0 && groupAthletes.length >= maxAthletes;
  });
  readonly candidates = computed(() => {
    const ids = new Set(this.group().groupAthletes.map((a) => a.id));
    return this.athletes().filter((a) => !ids.has(a.id));
  });
}
