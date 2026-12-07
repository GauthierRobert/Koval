import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  ViewChild,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, distinctUntilChanged, map } from 'rxjs';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderBlockRowComponent } from '../builder-block-row/builder-block-row.component';
import { BuilderInspectorComponent } from '../builder-inspector/builder-inspector.component';
import { BlockPath } from '../model/builder-blocks';
import { BuilderTemplate, TEMPLATES } from '../model/builder-presets';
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
  private destroyRef = inject(DestroyRef);

  private unregister?: () => void;

  /** The list is a drop zone for deck shapes while it is rendered. */
  @ViewChild('zone') set zone(ref: ElementRef<HTMLElement> | undefined) {
    this.unregister?.();
    const el = ref?.nativeElement;
    this.unregister = el
      ? this.deck.register({ el, indexAt: (_x, y) => indexAtY(el, y) })
      : undefined;
  }

  constructor() {
    this.destroyRef.onDestroy(() => this.unregister?.());
  }

  readonly templates = TEMPLATES.filter((t) => t.key !== 'BLANK');

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
    this.deck.held$,
    this.deck.drag$.pipe(
      map((d) => d?.index ?? null),
      distinctUntilChanged(),
    ),
  ]).pipe(
    map(([blocks, selection, units, held, dropAt]) => ({
      rows: buildRows(blocks, selection, units),
      placing: !!held,
      dropAt,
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

  /** Put the shape held in the deck at this position. */
  place(index: number): void {
    this.deck.placeHeld(index);
  }

  /** Reorder with the grip. */
  drop(event: CdkDragDrop<unknown>): void {
    this.state.move(event.previousIndex, event.currentIndex);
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
}

/** Top-level index for a drop at viewport y: before the first row whose middle is below it. */
function indexAtY(list: HTMLElement, y: number): number {
  const items = Array.from(list.querySelectorAll<HTMLElement>('[data-testid="builder-item"]'));
  const i = items.findIndex((item) => {
    const r = item.getBoundingClientRect();
    return y < r.top + r.height / 2;
  });
  return i < 0 ? items.length : i;
}
