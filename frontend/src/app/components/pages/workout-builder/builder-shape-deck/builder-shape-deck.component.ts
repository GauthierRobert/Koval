import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderUnitsService } from '../builder-units.service';
import { ShapeKey, shapeIcon, shapesFor } from '../model/builder-shapes';

/**
 * The shapes a workout is built from. Tap one to add it at the end, or drag it onto the list or
 * the graph. A side panel on desktop, a dock above the tab bar on phones.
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

  readonly drag$ = this.deck.drag$;
  /** Name of the shape just added, announced to screen readers. */
  readonly added$ = this.deck.appended$.pipe(map(nameKey));

  readonly vm$ = this.units.units$.pipe(
    map((units) => {
      const leg = units.legAt(-1);
      const tiles = shapesFor(units.sport).map((s) => {
        const icon = shapeIcon(s.make(), units.secondsOf);
        return {
          key: s.key,
          nameKey: nameKey(s.key),
          shortKey: SHORT_NAMES[s.key] ?? '',
          d: icon.d,
          color: icon.pct == null ? 'var(--text-dim)' : units.colorOf(icon.pct, leg),
        };
      });
      return { tiles, byKey: new Map(tiles.map((t) => [t.key, t])) };
    }),
  );

  press(key: ShapeKey, event: PointerEvent): void {
    this.deck.start(key, event);
  }

  tap(key: ShapeKey): void {
    this.deck.tap(key);
  }
}

/** Names too long for a phone's tile. */
const SHORT_NAMES: Partial<Record<ShapeKey, string>> = {
  RAMP_UP: 'WORKOUT_BUILDER.SHAPES.WARMUP_SHORT',
  RAMP_DOWN: 'WORKOUT_BUILDER.SHAPES.COOLDOWN_SHORT',
};

/** The ramps open and close a workout: they are offered as its warm-up and cool-down. */
function nameKey(key: ShapeKey): string {
  if (key === 'RAMP_UP') return 'WORKOUT_BUILDER.SHAPES.WARMUP';
  if (key === 'RAMP_DOWN') return 'WORKOUT_BUILDER.SHAPES.COOLDOWN';
  return `WORKOUT_BUILDER.SHAPES.${key}`;
}
