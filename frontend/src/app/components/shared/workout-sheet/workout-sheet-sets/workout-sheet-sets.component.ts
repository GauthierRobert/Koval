import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LegSport, SheetLine, SheetSection, SheetSport } from '../workout-sheet.model';

/**
 * The workout as a timeline of steps, grouped by section (or by leg for a brick): each step
 * shows how long, what, and its target in the sport's own unit with its percentage. Repeat
 * sets read as a bracketed card holding their blocks.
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

  /** A single swim block reads better with its unit ("400 m" rather than "400"). */
  amountText(line: SheetLine, sport: LegSport): string {
    if (!line.amount || (line.reps === 1 && sport === 'SWIMMING')) return line.total;
    return line.amount;
  }

  /** Under the amount: the repeat total, or the secondary estimate of a single block. */
  subText(line: SheetLine): string {
    return line.reps > 1 ? line.total : line.totalSub;
  }

  hasChips(line: SheetLine): boolean {
    const cycle = line.cycle.kind === 'SENDOFF' || line.cycle.kind === 'REST';
    return cycle || line.equipment.length > 0 || !!line.cadence;
  }
}
