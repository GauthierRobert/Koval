import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Injector,
  Input,
  Output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { ModalStackService } from '../../../../../shared/modal-shell/modal-stack.service';
import { LOCK_M, type Turn } from '../../engine/world-route';
import { distanceIn } from '../../game-typography';
import type { MonumentClimbId } from '../../maps/world/monument-climbs';
import { ClimbFiguresComponent } from '../climb-figures/climb-figures.component';
import { trackHeight } from '../track-height';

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
 * The roads offered at the junction ahead: the rider picks one (a click, ← →, or 1 to 9);
 * whoever does not choose gets the one picked at random. The choice can change until the
 * road is drawn, `LOCK_M` before the junction; then it is final, a line above the card says
 * which way to turn there, and the card moves on to the junction after it. Where a single
 * road goes on there is nothing to pick: the card only says where it leads.
 *
 * On small screens the card is one line (the road taken) that opens the list of roads, so
 * the riders stay in sight; a place can have six roads.
 *
 * Always mounted (empty while no junction is near), so its announcements reach a screen
 * reader: a live region must exist before its text changes.
 */
@Component({
  selector: 'app-junction-card',
  standalone: true,
  imports: [NgTemplateOutlet, TranslatePipe, ClimbFiguresComponent, IconComponent],
  templateUrl: './junction-card.component.html',
  styleUrl: './junction-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Known to the game's styles: a toast keeps clear of the unfolded list on a low screen.
  host: { '[class.is-open]': 'open()' },
})
export class JunctionCardComponent {
  /** The junction ahead; another one (or none) folds the list of roads again. */
  @Input() set view(view: JunctionView | null) {
    if (view?.place !== this.shown?.place) this.open.set(false);
    this.shown = view;
  }
  get view(): JunctionView | null {
    return this.shown;
  }
  private shown: JunctionView | null = null;
  /** Keyboard shortcuts on (the ride is shown and running). */
  @Input() shortcuts = true;
  @Output() choose = new EventEmitter<number>();

  private readonly modals = inject(ModalStackService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly options = viewChildren<ElementRef<HTMLElement>>('option');
  private readonly summary = viewChild<ElementRef<HTMLElement>>('summary');

  constructor() {
    // The card's height, as `--junction-h` on the game: what sits above it starts there. Once
    // rendered: the card has no parent yet while its view is being created.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.host.nativeElement;
      if (el.parentElement) {
        destroyRef.onDestroy(trackHeight(el, el.parentElement, '--junction-h'));
      }
    });
  }

  readonly arrows = TURN_ARROWS;
  readonly titleId = `junction-title-${++junctionCards}`;
  readonly listId = `junction-roads-${junctionCards}`;
  /** The road ahead is final this far before its junction. */
  readonly lockMetres = LOCK_M;
  /** Small screens: the list of roads is unfolded. */
  readonly open = signal(false);

  /** A turn comes first: the card is about the junction after it, and says so. */
  titleKey(view: JunctionView): string {
    const kind = view.options.length > 1 ? 'AT' : 'AFTER';
    return `GRANDMA_GAME.JUNCTION_${view.next ? 'THEN_' : ''}${kind}`;
  }

  /** `1.2 km`, `300 m`: never zero, the unit kept with its number. */
  distance(metres: number): string {
    return distanceIn(this.translate.getCurrentLang() || 'en', metres);
  }

  toggle(): void {
    if (this.open()) return this.close();
    this.open.set(true);
    // The line that opened the list is hidden by it: the focus goes to the road taken.
    afterNextRender(() => this.options()[this.view?.chosen ?? 0]?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** Folds the list; the focus it held goes back to the line that opens it. */
  close(): void {
    if (!this.open()) return;
    const held = this.host.nativeElement.contains(document.activeElement);
    this.open.set(false);
    if (held)
      afterNextRender(() => this.summary()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Escape, from any of its roads, folds the list. */
  @HostListener('keydown.escape')
  onEscape(): void {
    this.close();
  }

  @HostListener('document:pointerdown', ['$event'])
  onOutsidePointer(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  /** Typed here: the shared road template receives its option untyped. */
  arrowOf(option: JunctionOption): string {
    return TURN_ARROWS[option.turn];
  }

  /** Kilometres left, rounded up: what a screen reader says, once per kilometre. */
  wholeKm(metres: number): string {
    return `${Math.max(1, Math.ceil(metres / 1000))}\u00a0km`;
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
    // The list, when it is unfolded, stays open while the keys go through the roads.
    this.choose.emit(next);
    // A radio group: the focus follows the choice when it is on one of the roads.
    const roads = this.options();
    if (roads.some((road) => road.nativeElement === document.activeElement))
      roads[next]?.nativeElement.focus();
  }

  pick(index: number): void {
    this.choose.emit(index);
    this.close();
  }
}
