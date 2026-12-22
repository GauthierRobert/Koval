import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  output,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, distinctUntilChanged, map, pairwise } from 'rxjs';
import { BuilderStateService } from '../builder-state.service';
import { BuilderUnitsService } from '../builder-units.service';
import { BuilderDeckService } from '../builder-deck.service';
import { BuilderBlockRowComponent } from '../builder-block-row/builder-block-row.component';
import { BuilderInspectorComponent } from '../builder-inspector/builder-inspector.component';
import { BlockPath } from '../model/builder-blocks';
import { TEMPLATES } from '../model/builder-presets';
import { computeMetrics } from '../model/builder-metrics';
import { shapeIcon } from '../model/builder-shapes';
import { BuilderUnits } from '../builder-units.service';
import { TrainingType, WorkoutBlock } from '../../../../models/training.model';
import { buildRows } from '../model/builder-view';

import { formatDuration } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';

/** A ready-made workout as offered in the empty state, for the current sport. */
interface TemplateView {
  key: string;
  nameKey: string;
  type: TrainingType;
  blocks: WorkoutBlock[];
  d: string;
  color: string;
  duration: string;
  tss: number;
}

const TEMPLATE_TYPE: Record<string, TrainingType> = {
  SWEET_SPOT: 'SWEET_SPOT',
  VO2: 'VO2MAX',
  ENDURANCE: 'ENDURANCE',
};

/**
 * The block list. Tapping a row opens its editor in place; shapes from the deck are dropped
 * between rows or added at the end; the grip reorders blocks.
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
    KeepFocusDirective,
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
  private injector = inject(Injector);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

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
    this.deck.appended$
      .pipe(takeUntilDestroyed())
      .subscribe(() => afterNextRender(() => this.showLast(), { injector: this.injector }));
    this.state.selectionPath$.pipe(pairwise(), takeUntilDestroyed()).subscribe(([open, now]) => {
      if (open && !now) {
        afterNextRender(() => this.focusRow(open), { injector: this.injector });
      }
    });
  }

  /** The editor that had the focus is gone: back to the block it was opened from. */
  private focusRow(path: BlockPath): void {
    if (document.activeElement && document.activeElement !== document.body) return;
    const item = this.host.nativeElement.querySelectorAll('.item')[path.index];
    const rows = item?.querySelectorAll<HTMLElement>(
      path.child < 0 ? '.row-main, .repeat-title' : '.row-main',
    );
    rows?.[Math.max(path.child, 0)]?.focus({ preventScroll: true });
  }

  /** A shape added at the end may be below the screen: bring it into view. */
  private showLast(): void {
    const items = this.host.nativeElement.querySelectorAll('.item');
    items[items.length - 1]?.scrollIntoView({ block: 'nearest' });
  }

  /** Asks the page to switch to the text editor. */
  readonly writeText = output<void>();

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
    this.deck.drag$.pipe(
      map((d) => d?.index ?? null),
      distinctUntilChanged(),
    ),
  ]).pipe(
    map(([blocks, selection, units, dropAt]) => ({
      rows: buildRows(blocks, selection, units),
      templates: blocks.length ? [] : templateViews(units),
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

  /** Reorder with the grip. */
  drop(event: CdkDragDrop<unknown>): void {
    this.state.move(event.previousIndex, event.currentIndex);
  }

  /** Fills the builder with a ready-made workout, naming and typing it unless the user did. */
  useTemplate(template: TemplateView): void {
    this.state.replace(template.blocks);
    const { title, trainingType } = this.state.meta;
    this.state.updateMeta({
      title: title.trim() ? title : this.translate.instant(template.nameKey),
      trainingType: trainingType === 'MIXED' ? template.type : trainingType,
    });
  }

  top(index: number): BlockPath {
    return { index, child: -1 };
  }
}

function templateViews(units: BuilderUnits): TemplateView[] {
  const swim = units.sport === 'SWIMMING';
  return TEMPLATES.filter((t) => t.key !== 'BLANK').map((t) => {
    const blocks = t.make(units.sport);
    const metrics = computeMetrics(blocks, units.secondsOf);
    const icon = shapeIcon(blocks, units.secondsOf);
    return {
      key: t.key,
      // Swims are set by distance: the same template reads 4×300, not 3×10.
      nameKey: `WORKOUT_BUILDER.${swim ? 'TEMPLATE_SWIM' : 'TEMPLATE'}.${t.key}`,
      type: TEMPLATE_TYPE[t.key],
      blocks,
      d: icon.d,
      color: units.colorOf(icon.pct ?? 60, units.legAt(-1)),
      duration: formatDuration(metrics.seconds),
      tss: metrics.tss,
    };
  });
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
