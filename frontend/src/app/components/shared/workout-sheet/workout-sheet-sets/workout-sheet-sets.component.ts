import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LegSport, SheetSection, SheetSport } from '../workout-sheet.model';

/**
 * The workout as a coach's set sheet: one line per set, grouped by section (or by leg for a
 * brick), each target in the sport's own unit with its percentage and the repeat cycle.
 */
@Component({
  selector: 'app-workout-sheet-sets',
  standalone: true,
  imports: [TranslatePipe, NgTemplateOutlet],
  templateUrl: './workout-sheet-sets.component.html',
  styleUrl: './workout-sheet-sets.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutSheetSetsComponent {
  @Input({ required: true }) sections: SheetSection[] = [];
  @Input({ required: true }) sport: SheetSport = 'CYCLING';

  sectionKey(section: SheetSection): string {
    if (section.kind === 'LEG') return `SPORT.${section.legSport}`;
    return `WORKOUT_SHEET.SECTION_${section.kind}`;
  }

  lineSport(section: SheetSection): LegSport {
    return section.legSport ?? (this.sport === 'BRICK' ? 'CYCLING' : this.sport);
  }

  isHighlighted(section: SheetSection): boolean {
    return section.kind === 'MAIN';
  }
}
