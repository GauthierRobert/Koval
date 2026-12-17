import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
  viewChildren,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalStackService } from '../../../../../shared/modal-shell/modal-stack.service';
import type { Turn } from '../../engine/world-route';
import type { MonumentClimbId } from '../../maps/world/monument-climbs';
import { ClimbFiguresComponent } from '../climb-figures/climb-figures.component';

/** The junction ahead as the card shows it. */
export interface JunctionView {
  /** The place where the roads meet. */
  place: string;
  /** Metres to the junction, and to the moment its road becomes final. */
  distance: number;
  toDecide: number;
  /** Left to right. */
  options: JunctionOption[];
  chosen: number;
  /** The rider chose; else the game picked at random. */
  byUser: boolean;
  /** The turn already decided before it, when it comes first. */
  next: { turn: Turn; name: string; distance: number } | null;
}

export interface JunctionOption {
  name: string;
  regionKey: string;
  turn: Turn;
  newRegion: boolean;
  /** The famous climb this road ends with, ridden this way. */
  climb?: MonumentClimbId;
}

let junctionCards = 0;

export const TURN_ARROWS: Record<Turn, string> = {
  left: '↰',
  straight: '↑',
  right: '↱',
  back: '↶',
};

/**
 * The roads offered at the junction ahead: the rider picks one (a click, ← →, or 1 to 4);
 * whoever does not choose gets the one picked at random. The choice can change until the
 * junction is near; then it is final and the card says which way to turn. Where a single
 * road goes on there is nothing to pick: the card only says where it leads.
 *
 * Always mounted (empty while no junction is near), so its announcements reach a screen
 * reader: a live region must exist before its text changes.
 */
@Component({
  selector: 'app-junction-card',
  standalone: true,
  imports: [DecimalPipe, NgTemplateOutlet, TranslatePipe, ClimbFiguresComponent],
  templateUrl: './junction-card.component.html',
  styleUrl: './junction-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JunctionCardComponent {
  @Input() view: JunctionView | null = null;
  /** Keyboard shortcuts on (the ride is shown and running). */
  @Input() shortcuts = true;
  @Output() choose = new EventEmitter<number>();

  private readonly modals = inject(ModalStackService);
  private readonly options = viewChildren<ElementRef<HTMLElement>>('option');

  readonly arrows = TURN_ARROWS;
  readonly titleId = `junction-title-${++junctionCards}`;

  /** Typed here: the shared road template receives its option untyped. */
  arrowOf(option: JunctionOption): string {
    return TURN_ARROWS[option.turn];
  }

  /** Kilometres left, rounded up: what a screen reader says, once per kilometre. */
  wholeKm(metres: number): number {
    return Math.max(1, Math.ceil(metres / 1000));
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    const n = this.view?.options.length ?? 0;
    if (n < 2 || !this.shortcuts || this.modals.openCount > 0) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const chosen = this.view!.chosen;
    let next: number;
    if (event.key === 'ArrowLeft') next = (chosen + n - 1) % n;
    else if (event.key === 'ArrowRight') next = (chosen + 1) % n;
    else if (/^[1-9]$/.test(event.key) && Number(event.key) <= n) next = Number(event.key) - 1;
    else return;
    event.preventDefault();
    this.pick(next);
    // A radio group: the focus follows the choice when it is on one of the roads.
    const roads = this.options();
    if (roads.some((road) => road.nativeElement === document.activeElement))
      roads[next]?.nativeElement.focus();
  }

  pick(index: number): void {
    this.choose.emit(index);
  }
}
