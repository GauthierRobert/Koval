import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  HostListener,
  inject,
  Injector,
  OnInit,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map } from 'rxjs';
import { ShellUiService } from '../../../services/shell-ui.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { formatDuration, formatFixed } from '../../shared/format/format.utils';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { SaveErrorComponent } from '../../shared/save-error/save-error.component';
import { BuilderRestoredComponent } from './builder-restored/builder-restored.component';
import { BuilderStateService } from './builder-state.service';
import { BuilderTextService } from './builder-text.service';
import { BuilderWorkService } from './builder-work.service';
import { BuilderUnitsService } from './builder-units.service';
import { BuilderHeaderComponent } from './builder-header/builder-header.component';
import { BuilderProfileComponent } from './builder-profile/builder-profile.component';
import { BuilderBlockListComponent } from './builder-block-list/builder-block-list.component';
import { BuilderShapeDeckComponent } from './builder-shape-deck/builder-shape-deck.component';
import { BuilderDeckService } from './builder-deck.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { BuilderTextEditorComponent } from './builder-text-editor/builder-text-editor.component';
import { computeMetrics } from './model/builder-metrics';
import { buildSegments } from './model/builder-view';

type Mode = 'BLOCKS' | 'TEXT';

/**
 * Workout builder. Shapes from the deck are dragged into the list (or tapped, which adds them at the end); tapping
 * a block opens its editor inside the row, where every change applies at once. Blocks can also be
 * typed as notation in the Text
 * tab. Ctrl+Z / Ctrl+Shift+Z undo and redo, Ctrl+S saves, Delete removes the selected block, and
 * leaving with unsaved changes asks for confirmation. Unsaved work is also kept on the device, so a
 * reload brings it back.
 */
@Component({
  selector: 'app-workout-builder',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    RouterLink,
    EmptyStateComponent,
    IconComponent,
    LoadErrorComponent,
    SaveErrorComponent,
    SegmentedComponent,
    BuilderHeaderComponent,
    BuilderRestoredComponent,
    BuilderProfileComponent,
    BuilderBlockListComponent,
    BuilderShapeDeckComponent,
    BuilderTextEditorComponent,
  ],
  providers: [
    BuilderStateService,
    BuilderTextService,
    BuilderWorkService,
    BuilderUnitsService,
    BuilderDeckService,
  ],
  templateUrl: './workout-builder.component.html',
  styleUrl: './workout-builder.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutBuilderComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private state = inject(BuilderStateService);
  private typing = inject(BuilderTextService);
  readonly work = inject(BuilderWorkService);
  private units = inject(BuilderUnitsService);
  private shell = inject(ShellUiService);
  private injector = inject(Injector);

  mode: Mode = 'BLOCKS';
  readonly modes: SegmentedOption<Mode>[] = [
    { value: 'BLOCKS', label: 'WORKOUT_BUILDER.MODE_BLOCKS' },
    { value: 'TEXT', label: 'WORKOUT_BUILDER.MODE_TEXT' },
  ];
  isEditing = false;
  readonly unreadText$ = this.typing.unread$;

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
    this.state.history$,
  ]).pipe(
    map(([blocks, selection, units, history]) => {
      const metrics = computeMetrics(blocks, units.secondsOf);
      const leg = units.legAt(-1);
      const byPower = units.sport === 'CYCLING' || units.sport === 'BRICK';
      const avg = metrics.averagePct;
      const avgText =
        avg == null
          ? '—'
          : units.targetText(avg, byPower ? 'CYCLING' : leg) || `${Math.round(avg)}%`;
      return {
        history,
        // Figures only once there is something to measure: four zeros say nothing.
        stats: blocks.length
          ? [
              { key: 'WORKOUT_BUILDER.STAT_DURATION', value: formatDuration(metrics.seconds) },
              { key: 'WORKOUT_BUILDER.STAT_LOAD', value: `${metrics.tss} TSS` },
              { key: 'WORKOUT_BUILDER.STAT_IF', value: formatFixed(metrics.intensityFactor, 2) },
              {
                key: byPower ? 'WORKOUT_BUILDER.STAT_AVG_POWER' : 'WORKOUT_BUILDER.STAT_AVG_PACE',
                value: avgText,
              },
            ]
          : [],
        thresholdLabel: byPower ? 'FTP' : '100%',
        profile: buildSegments(blocks, selection, units),
        legend: units.zones(leg),
        hasSelection: !!selection,
      };
    }),
  );

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    this.isEditing = !!id;
    this.work.open(id);
    // Text brought back unread: show it where it can be fixed.
    if (this.typing.unread !== null) this.mode = 'TEXT';
  }

  setMode(mode: Mode): void {
    this.mode = mode;
  }

  /** From a link that goes away with the blocks: the cursor goes where one writes. */
  writeText(): void {
    this.setMode('TEXT');
    afterNextRender(() => document.getElementById('wb-notation')?.focus(), {
      injector: this.injector,
    });
  }

  select(path: { index: number; child: number } | null): void {
    this.state.select(path);
  }

  undo(): void {
    this.state.undo();
  }

  redo(): void {
    this.state.redo();
  }

  save(): void {
    if (this.work.phase() !== 'ready') return;
    // Saving now would leave out what was typed: show it instead.
    if (this.typing.unread !== null) return this.setMode('TEXT');
    if (!this.state.meta.title.trim() || !this.state.blocks.length) return;
    this.work.save((saved) => this.router.navigate(['/trainings', saved.id]));
  }

  discardRestored(): void {
    this.work.discard();
    this.mode = 'BLOCKS';
  }

  hasUnsavedChanges(): boolean {
    return this.work.hasUnsaved();
  }

  /** Used by the route's canDeactivate guard: asks in-app before discarding unsaved changes. */
  confirmLeave(): boolean | Promise<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    return this.confirmDialog
      .ask({
        message: this.translate.instant('BUILDER.LEAVE_CONFIRM'),
        confirmLabel: this.translate.instant('COMMON.LEAVE'),
        danger: true,
      })
      .then((leave) => {
        if (leave) this.work.abandon();
        return leave;
      });
  }

  /** Phones close a page in the background without a word: keep the last keystrokes now. */
  @HostListener('window:pagehide')
  @HostListener('document:visibilitychange')
  onHide(): void {
    this.work.keep();
  }

  /** A reload brings the work back; the browser only asks when it could not be kept. */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.work.keep()) event.preventDefault();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    // A ride over the page has its own keys.
    if (this.shell.covered()) return;
    const key = event.key.toLowerCase();
    const inField = !!(event.target as HTMLElement | null)?.closest(
      'input, textarea, select, [contenteditable]',
    );
    if (event.ctrlKey || event.metaKey) {
      if (key === 's') {
        event.preventDefault();
        this.save();
      } else if (!inField && key === 'z' && !event.shiftKey) {
        event.preventDefault();
        this.state.undo();
      } else if (!inField && ((key === 'z' && event.shiftKey) || key === 'y')) {
        event.preventDefault();
        this.state.redo();
      }
      return;
    }
    if (inField) return;
    const sel = this.state.snapshot.selection;
    if (key === 'escape' && sel) this.state.select(null);
    else if ((key === 'delete' || key === 'backspace') && sel) {
      event.preventDefault();
      this.state.remove(sel);
    }
  }
}
