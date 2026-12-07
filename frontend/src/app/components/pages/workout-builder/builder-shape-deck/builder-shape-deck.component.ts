import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderUnitsService } from '../builder-units.service';
import { ShapeKey, shapeIcon, shapesFor } from '../model/builder-shapes';

/**
 * The shapes a workout is built from. Drag one onto the list or the graph, or tap it to hold it
 * and tap a slot. A side panel on desktop, a dock above the tab bar on phones.
 */
@Component({
  selector: 'app-builder-shape-deck',
  standalone: true,
  imports: [AsyncPipe, TranslatePipe],
  templateUrl: './builder-shape-deck.component.html',
  styleUrl: './builder-shape-deck.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderShapeDeckComponent {
  private deck = inject(BuilderDeckService);
  private units = inject(BuilderUnitsService);

  /** With no list to place into (text mode), a tap adds the shape at the end. */
  @Input() tapAppends = false;

  readonly drag$ = this.deck.drag$;

  readonly vm$ = combineLatest([this.units.units$, this.deck.held$]).pipe(
    map(([units, held]) => {
      const leg = units.legAt(-1);
      const tiles = shapesFor(units.sport).map((s) => {
        const icon = shapeIcon(s.make(), units.secondsOf);
        return {
          key: s.key,
          d: icon.d,
          color: icon.pct == null ? 'var(--text-dim)' : units.colorOf(icon.pct, leg),
          held: s.key === held,
        };
      });
      return { held, tiles, byKey: new Map(tiles.map((t) => [t.key, t])) };
    }),
  );

  press(key: ShapeKey, event: PointerEvent): void {
    this.deck.start(key, event);
  }

  tap(key: ShapeKey): void {
    if (this.tapAppends) this.deck.place(key, Number.MAX_SAFE_INTEGER);
    else this.deck.toggle(key);
  }

  cancel(): void {
    this.deck.clear();
  }
}
