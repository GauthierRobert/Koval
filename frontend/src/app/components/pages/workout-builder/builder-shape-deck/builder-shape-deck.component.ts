import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderUnitsService } from '../builder-units.service';
import { ShapeKey, shapeIcon, shapesFor } from '../model/builder-shapes';

/** Drop list id the block list connects to, so shapes can be dragged into it. */
export const SHAPE_DECK_ID = 'wb-shape-deck';

/**
 * The shapes a workout is built from. Drag one into the list, or tap it to pick it up and tap a
 * slot. A side column on desktop, a dock above the tab bar on phones.
 */
@Component({
  selector: 'app-builder-shape-deck',
  standalone: true,
  imports: [AsyncPipe, DragDropModule, TranslatePipe],
  templateUrl: './builder-shape-deck.component.html',
  styleUrl: './builder-shape-deck.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderShapeDeckComponent {
  private deck = inject(BuilderDeckService);
  private units = inject(BuilderUnitsService);

  readonly deckId = SHAPE_DECK_ID;

  readonly vm$ = combineLatest([this.units.units$, this.deck.held$]).pipe(
    map(([units, held]) => {
      const leg = units.legAt(-1);
      return {
        held,
        tiles: shapesFor(units.sport).map((s) => {
          const icon = shapeIcon(s.make(), units.secondsOf);
          return {
            key: s.key,
            d: icon.d,
            color: icon.pct == null ? 'var(--text-dim)' : units.colorOf(icon.pct, leg),
            held: s.key === held,
          };
        }),
      };
    }),
  );

  /** Nothing can be dropped back into the deck. */
  readonly noEntry = () => false;

  toggle(key: ShapeKey): void {
    this.deck.toggle(key);
  }

  cancel(): void {
    this.deck.clear();
  }
}
