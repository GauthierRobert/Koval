import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  Output,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActiveTabInViewDirective } from '../../../shared/active-tab-in-view/active-tab-in-view.directive';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SessionData } from '../../../../models/session-types.model';
import { CoachAthleteDetailStore } from '../coach-athlete-detail.store';
import { COACH_TABS, CoachTab } from '../coach-dashboard-tabs';
import { AthleteOverviewTabComponent } from '../athlete-overview-tab/athlete-overview-tab.component';
import { AthleteZonesComponent } from '../athlete-zones/athlete-zones.component';
import { CoachHistoryTabComponent } from '../coach-history-tab/coach-history-tab.component';
import { CoachPmcTabComponent } from '../coach-pmc-tab/coach-pmc-tab.component';
import { CoachGoalsTabComponent } from '../coach-goals-tab/coach-goals-tab.component';
import { CoachPlansTabComponent } from '../coach-plans-tab/coach-plans-tab.component';
import { CoachContextTabComponent } from '../coach-context-tab/coach-context-tab.component';
import { CoachAlignmentTabComponent } from '../coach-alignment-tab/coach-alignment-tab.component';
import { CoachEffectivenessTabComponent } from '../coach-effectiveness-tab/coach-effectiveness-tab.component';
import { CoachNotesTabComponent } from '../coach-notes-tab/coach-notes-tab.component';

/**
 * The open athlete's tab bar (WAI-ARIA tabs, arrow keys move between tabs) and the
 * active tab's panel. Reads the athlete's data from the dashboard's detail store;
 * the dashboard owns the active tab (it lives in the URL).
 */
@Component({
  selector: 'app-athlete-tabs',
  standalone: true,
  imports: [
    ActiveTabInViewDirective,
    AsyncPipe,
    TranslatePipe,
    AthleteOverviewTabComponent,
    AthleteZonesComponent,
    CoachHistoryTabComponent,
    CoachPmcTabComponent,
    CoachGoalsTabComponent,
    CoachPlansTabComponent,
    CoachContextTabComponent,
    CoachAlignmentTabComponent,
    CoachEffectivenessTabComponent,
    CoachNotesTabComponent,
  ],
  templateUrl: './athlete-tabs.component.html',
  styleUrl: './athlete-tabs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AthleteTabsComponent {
  readonly detail = inject(CoachAthleteDetailStore);

  @Input({ required: true }) athlete!: User;
  @Input() activeTab: CoachTab = 'performance';

  @Output() tabChange = new EventEmitter<CoachTab>();
  /** A day (YYYY-MM-DD) to plan on, or undefined. */
  @Output() assignWorkout = new EventEmitter<string | undefined>();
  @Output() openWorkout = new EventEmitter<ScheduledWorkout>();
  @Output() viewFullPmc = new EventEmitter<void>();

  readonly tabs = COACH_TABS;

  /** Arrow keys / Home / End move between tabs and activate them. */
  onTabKeydown(event: KeyboardEvent): void {
    const index = this.tabs.findIndex((t) => t.id === this.activeTab);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % this.tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + this.tabs.length) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const tab = this.tabs[next].id;
    this.tabChange.emit(tab);
    document.getElementById('coach-tab-' + tab)?.focus();
  }

  retry(part: 'schedule' | 'sessions' | 'volume'): void {
    if (part === 'schedule') this.detail.reloadSchedule();
    else if (part === 'sessions') this.detail.loadSessions();
    else this.detail.loadVolume();
  }

  /** A session picked on the overview opens in the sessions tab, in its analysis. */
  openSessionAnalysis(session: SessionData): void {
    this.detail.openSession(session);
    this.tabChange.emit('history');
  }
}
