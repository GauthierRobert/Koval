import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { BuilderBlockRowComponent } from '../builder-block-row/builder-block-row.component';
import { BlockPath } from '../model/builder-blocks';
import { AddKind, addKindsFor } from '../model/builder-presets';
import { buildRows } from '../model/builder-view';

import { IconComponent } from '../../../shared/icon/icon.component';

/** The block list: rows, repeats with their rounds, and the bar that adds blocks. */
@Component({
  selector: 'app-builder-block-list',
  standalone: true,
  imports: [IconComponent, AsyncPipe, DragDropModule, TranslatePipe, BuilderBlockRowComponent],
  templateUrl: './builder-block-list.component.html',
  styleUrl: './builder-block-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuilderBlockListComponent {
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
  ]).pipe(
    map(([blocks, selection, units]) => ({
      rows: buildRows(blocks, selection, units),
      hasSelection: !!selection,
      addKinds: addKindsFor(units.sport).map((k) => ({
        kind: k,
        color: k.pct == null ? 'var(--text-dim)' : units.colorOf(k.pct, units.legAt(-1)),
      })),
    })),
  );

  pick(path: BlockPath): void {
    this.state.select(path);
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

  add(kind: AddKind): void {
    this.state.add(kind.make(this.state.meta.sportType));
  }

  drop(event: CdkDragDrop<unknown>): void {
    this.state.move(event.previousIndex, event.currentIndex);
  }

  top(index: number): BlockPath {
    return { index, child: -1 };
  }
}
