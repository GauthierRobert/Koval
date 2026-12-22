import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../../services/auth.service';
import { Group } from '../../../../services/group.service';
import { MyClubRoleEntry } from '../../../../services/club.service';
import { AthleteCompliance } from '../../../../services/coach-planning.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CoachAvatarComponent } from '../coach-avatar/coach-avatar.component';
import { weekProgress } from '../coach-compliance-overview/compliance.utils';
import { ComplianceRingComponent } from '../compliance-ring/compliance-ring.component';

/**
 * The coach's roster: search, group / club filters, one row per athlete with this
 * week's compliance, and a select mode for bulk assignment. Presentational: the
 * dashboard's roster store owns the state.
 */
@Component({
  selector: 'app-roster-pane',
  standalone: true,
  imports: [TranslatePipe, IconComponent, CoachAvatarComponent, ComplianceRingComponent],
  templateUrl: './roster-pane.component.html',
  styleUrl: './roster-pane.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RosterPaneComponent {
  /** Athletes left after search and filters. */
  @Input() athletes: User[] = [];
  /** Every athlete of the roster, for the filter counts. */
  @Input() allAthletes: User[] = [];
  @Input() allTags: Group[] = [];
  @Input() clubRoles: MyClubRoleEntry[] = [];
  @Input() activeTagFilter: string | null = null;
  @Input() activeClubFilter: string | null = null;
  @Input() search = '';
  @Input() selectedAthleteId: string | null = null;
  @Input() multiSelectMode = false;
  @Input() multiSelectedIds: ReadonlySet<string> = new Set();
  @Input() complianceById: ReadonlyMap<string, AthleteCompliance> = new Map();
  @Input() loading = false;
  @Input() groupsFailed = false;

  @Output() retryGroups = new EventEmitter<void>();
  @Output() selectAthlete = new EventEmitter<User>();
  @Output() toggleTagFilter = new EventEmitter<string>();
  @Output() toggleClubFilter = new EventEmitter<string>();
  @Output() searchChange = new EventEmitter<string>();
  @Output() addAthlete = new EventEmitter<void>();
  @Output() clearFilters = new EventEmitter<void>();
  @Output() toggleMultiSelect = new EventEmitter<void>();
  @Output() toggleAthleteSelection = new EventEmitter<User>();
  @Output() bulkAssign = new EventEmitter<void>();

  readonly progress = weekProgress;
  readonly skeletonRows = [0, 1, 2, 3, 4, 5, 6, 7];

  get hasFilters(): boolean {
    return this.allTags.length > 0 || this.clubRoles.length > 0;
  }

  get isFiltered(): boolean {
    return !!this.activeTagFilter || !!this.activeClubFilter || this.search.trim().length > 0;
  }

  /** A chip cut by the edge of the row counts as visible for the browser: bring all of it in. */
  showChip(event: FocusEvent): void {
    (event.target as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  onRowClick(athlete: User): void {
    if (this.multiSelectMode) this.toggleAthleteSelection.emit(athlete);
    else this.selectAthlete.emit(athlete);
  }

  onSearch(event: Event): void {
    this.searchChange.emit((event.target as HTMLInputElement).value);
  }

  groupCount(tag: string): number {
    return this.allAthletes.filter((a) => a.groups?.includes(tag)).length;
  }

  clubCount(club: string): number {
    return this.allAthletes.filter((a) => a.clubs?.includes(club)).length;
  }

  /** Second line of a row: the groups, else the alias. */
  rowMeta(athlete: User): string {
    if (athlete.groups?.length) return athlete.groups.join(' · ');
    if (athlete.alias && athlete.alias !== athlete.displayName) return '@' + athlete.alias;
    return '';
  }
}
