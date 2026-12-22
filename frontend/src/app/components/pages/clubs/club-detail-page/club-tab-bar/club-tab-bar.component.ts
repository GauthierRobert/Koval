import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ActiveTabInViewDirective } from '../../../../shared/active-tab-in-view/active-tab-in-view.directive';
import { CLUB_TABS, ClubTabId } from './club-tabs';

/** The tabs of a club; arrows move between them, Home and End jump to the ends. */
@Component({
  selector: 'app-club-tab-bar',
  standalone: true,
  imports: [ActiveTabInViewDirective, TranslatePipe],
  templateUrl: './club-tab-bar.component.html',
  styleUrl: './club-tab-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubTabBarComponent {
  readonly active = input<ClubTabId | null>(null);
  /** Join requests waiting for this visitor, shown on the Members tab. */
  readonly pendingCount = input(0);
  readonly selectTab = output<ClubTabId>();

  readonly tabs = CLUB_TABS;

  onKeydown(event: KeyboardEvent): void {
    const ids = this.tabs.map((t) => t.id);
    const current = ids.indexOf(this.active() ?? 'sessions');
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next < 0) return;
    event.preventDefault();
    this.selectTab.emit(ids[next]);
    document.getElementById('tab-btn-' + ids[next])?.focus();
  }
}
