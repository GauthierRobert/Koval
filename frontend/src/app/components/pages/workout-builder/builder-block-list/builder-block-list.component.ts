import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderBlockRowComponent } from '../builder-block-row/builder-block-row.component';
import { BuilderInspectorComponent } from '../builder-inspector/builder-inspector.component';
import { BlockPath } from '../model/builder-blocks';
import { BuilderTemplate, TEMPLATES } from '../model/builder-presets';
import { shapeByKey } from '../model/builder-shapes';
import { buildRows } from '../model/builder-view';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * The block list. Tapping a row opens its editor in place; shapes from the deck are dropped (or
 * placed through the slots) between rows; the grip reorders blocks.
 */
@Component({
  selector: 'app-builder-block-list',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    DragDropModule,
    TranslatePipe,
    BuilderBlockRowComponent,
    BuilderInspectorComponent,
  ],
  templateUrl: './builder-block-list.component.html',
  styleUrl: './builder-block-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderBlockListComponent {
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);
  private deck = inject(BuilderDeckService);
  private translate = inject(TranslateService);

  readonly templates = TEMPLATES.filter((t) => t.key !== 'BLANK');

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
    this.deck.held$,
  ]).pipe(
    map(([blocks, selection, units, held]) => ({
      rows: buildRows(blocks, selection, units),
      placing: !!held,
    })),
  );

  /** Tap a row to open its editor, tap it again to close it. */
  pick(path: BlockPath, open: boolean): void {
    this.state.select(open ? null : path);
  }

  repeat(index: number): void {
    this.state.repeat(index);
  }

  duplicate(path: BlockPath): void {
    this.state.duplicate(path);
  }

  remove(path: BlockPath): void {
    this.state.remove(path);
  }

  reps(index: number, delta: number): void {
    this.state.changeReps(index, delta);
  }

  ungroup(index: number): void {
    this.state.ungroup(index);
  }

  addStep(index: number): void {
    this.state.addStep(index);
  }

  /** Put the shape picked up in the deck at this position. */
  place(index: number): void {
    const key = this.deck.current;
    if (key) this.insertShape(key, index);
  }

  /** A drop from the deck inserts its shape; a drop from the list reorders. */
  drop(event: CdkDragDrop<unknown>): void {
    if (event.previousContainer === event.container) {
      this.state.move(event.previousIndex, event.currentIndex);
      return;
    }
    this.insertShape(String(event.item.data), event.currentIndex);
  }

  useTemplate(template: BuilderTemplate): void {
    this.state.replace(template.make(this.state.meta.sportType));
    if (!this.state.meta.title.trim()) {
      this.state.updateMeta({
        title: this.translate.instant(`WORKOUT_BUILDER.TEMPLATE.${template.key}`),
      });
    }
  }

  top(index: number): BlockPath {
    return { index, child: -1 };
  }

  private insertShape(key: string, index: number): void {
    const shape = shapeByKey(this.state.meta.sportType, key);
    this.deck.clear();
    if (shape) this.state.insertAt(index, shape.make());
  }
}
