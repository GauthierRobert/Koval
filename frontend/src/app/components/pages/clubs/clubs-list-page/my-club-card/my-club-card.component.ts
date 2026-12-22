import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubSummary } from '../../../../../services/club.service';
import { CalendarClubSession } from '../../../../../services/calendar.service';
import { MENU_BELOW_END } from '../../../../../utils/menu-positions.util';
import { DayTimePipe } from '../../../../shared/format/when.pipes';
import { IconComponent } from '../../../../shared/icon/icon.component';
import { membershipBadge } from '../membership-badge.util';

/** One of the user's clubs: who they are in it and what happens there next. */
@Component({
  selector: 'app-my-club-card',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DayTimePipe,
    IconComponent,
    RouterLink,
    TranslatePipe,
  ],
  templateUrl: './my-club-card.component.html',
  styleUrl: './my-club-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyClubCardComponent {
  readonly club = input.required<ClubSummary>();
  /** Next planned session; null when none is planned soon, undefined while loading. */
  readonly nextSession = input<CalendarClubSession | null | undefined>(undefined);
  readonly leaving = input(false);

  readonly leave = output<void>();

  readonly menuPositions = MENU_BELOW_END;
  readonly role = computed(() => membershipBadge(this.club().membershipStatus));
  readonly initial = computed(() => this.club().name.trim().charAt(0).toUpperCase());
}
