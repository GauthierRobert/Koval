import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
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
 * junction is near; then it is final and the card says which way to turn.
 */
@Component({
  selector: 'app-junction-card',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, ClimbFiguresComponent],
  templateUrl: './junction-card.component.html',
  styleUrl: './junction-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JunctionCardComponent {
  @Input({ required: true }) view!: JunctionView;
  /** Keyboard shortcuts on (the ride is shown and running). */
  @Input() shortcuts = true;
  @Output() choose = new EventEmitter<number>();

  readonly arrows = TURN_ARROWS;
  readonly titleId = `junction-title-${++junctionCards}`;

  /** Kilometres left, rounded up: what a screen reader says, once per kilometre. */
  wholeKm(metres: number): number {
    return Math.max(1, Math.ceil(metres / 1000));
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (!this.shortcuts || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const n = this.view.options.length;
    if (event.key === 'ArrowLeft') this.pick((this.view.chosen + n - 1) % n);
    else if (event.key === 'ArrowRight') this.pick((this.view.chosen + 1) % n);
    else if (/^[1-9]$/.test(event.key) && Number(event.key) <= n) this.pick(Number(event.key) - 1);
    else return;
    event.preventDefault();
  }

  pick(index: number): void {
    this.choose.emit(index);
  }
}
