import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubGroup } from '../../../../services/club.service';
import { ClubCalendarPreferences, RecurringSeries } from '../calendar.utils';

export interface FilterClubOption {
  clubId: string;
  clubName: string;
  groups: ClubGroup[];
  series: RecurringSeries[];
}

export interface FilterOptions {
  clubs: FilterClubOption[];
  hasSingleSessions: boolean;
}

type HiddenList = 'hiddenClubIds' | 'hiddenGroupIds' | 'hiddenRecurringTemplateIds';

/** Popover choosing which club sessions appear in the calendar. Saved by the page. */
@Component({
  selector: 'app-calendar-filter-panel',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './calendar-filter-panel.component.html',
  styleUrl: './calendar-filter-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarFilterPanelComponent {
  readonly options = input.required<FilterOptions>();
  readonly prefs = input.required<ClubCalendarPreferences>();
  readonly prefsChange = output<ClubCalendarPreferences>();
  readonly closed = output<void>();

  private readonly host = inject(ElementRef<HTMLElement>);

  isShown(list: HiddenList, id: string): boolean {
    return !this.prefs()[list].includes(id);
  }

  toggle(list: HiddenList, id: string): void {
    const current = this.prefs()[list];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    this.prefsChange.emit({ ...this.prefs(), [list]: next });
  }

  toggleSingle(): void {
    this.prefsChange.emit({
      ...this.prefs(),
      hideSingleSessions: !this.prefs().hideSingleSessions,
    });
  }

  showAll(): void {
    this.prefsChange.emit({
      hiddenClubIds: [],
      hiddenGroupIds: [],
      hiddenRecurringTemplateIds: [],
      hideSingleSessions: false,
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    const target = event.target as HTMLElement;
    // The toggle button lives in the page; let it close the panel itself.
    if (target.closest('[data-testid="prefs-btn"]')) return;
    if (!this.host.nativeElement.contains(target)) this.closed.emit();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closed.emit();
  }
}
