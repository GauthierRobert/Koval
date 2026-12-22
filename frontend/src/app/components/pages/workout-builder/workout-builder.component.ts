import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, catchError, combineLatest, map, of, take } from 'rxjs';
import { Training } from '../../../models/training.model';
import { TrainingService } from '../../../services/training.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ShellUiService } from '../../../services/shell-ui.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { BuilderStateService } from './builder-state.service';
import { BuilderUnitsService } from './builder-units.service';
import { BuilderHeaderComponent } from './builder-header/builder-header.component';
import { BuilderProfileComponent } from './builder-profile/builder-profile.component';
import { BuilderBlockListComponent } from './builder-block-list/builder-block-list.component';
import { BuilderShapeDeckComponent } from './builder-shape-deck/builder-shape-deck.component';
import { BuilderDeckService } from './builder-deck.service';
import { IconComponent } from '../../shared/icon/icon.component';
import { BuilderTextEditorComponent } from './builder-text-editor/builder-text-editor.component';
import {
  buildTrainingSavePayload,
  computeMetrics,
  formatClock,
  SecondsOf,
  storedSeconds,
} from './model/builder-metrics';
import { buildSegments } from './model/builder-view';

type Mode = 'BLOCKS' | 'TEXT';

/**
 * Workout builder. Shapes from the deck are dragged (or tapped, then placed) into the list; tapping
 * a block opens its editor inside the row, where every change applies at once. Blocks can also be
 * typed as notation in the Text
 * tab. Ctrl+Z / Ctrl+Shift+Z undo and redo, Ctrl+S saves, Delete removes the selected block, and
 * leaving with unsaved changes asks for confirmation.
 */
@Component({
  selector: 'app-workout-builder',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    IconComponent,
    BuilderHeaderComponent,
    BuilderProfileComponent,
    BuilderBlockListComponent,
    BuilderShapeDeckComponent,
    BuilderTextEditorComponent,
  ],
  providers: [BuilderStateService, BuilderUnitsService, BuilderDeckService],
  templateUrl: './workout-builder.component.html',
  styleUrl: './workout-builder.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutBuilderComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private trainingService = inject(TrainingService);
  private destroyRef = inject(DestroyRef);
  private toast = inject(ErrorToastService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);
  private shell = inject(ShellUiService);
  private deck = inject(BuilderDeckService);

  mode: Mode = 'BLOCKS';
  isEditing = false;
  readonly saving = signal(false);
  private trainingId: string | null = null;
  private savedSnapshot = this.snapshot();

  /** True while the workout being edited loads (the page shows a skeleton meanwhile). */
  readonly editLoading$ = new BehaviorSubject<boolean>(false);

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
              { key: 'WORKOUT_BUILDER.STAT_DURATION', value: formatClock(metrics.seconds) },
              { key: 'WORKOUT_BUILDER.STAT_LOAD', value: `${metrics.tss} TSS` },
              { key: 'WORKOUT_BUILDER.STAT_IF', value: metrics.intensityFactor.toFixed(2) },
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
    if (!id) return;
    this.trainingId = id;
    this.isEditing = true;
    this.editLoading$.next(true);
    this.trainingService
      // The library list only holds summaries: load the full workout (with blocks).
      .getTrainingById(id)
      .pipe(
        catchError(() => of(null as Training | null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((t) => {
        this.editLoading$.next(false);
        if (!t) return;
        this.state.load(
          {
            title: t.title,
            description: t.description || '',
            sportType: t.sportType,
            trainingType: t.trainingType || 'MIXED',
          },
          [...(t.blocks || [])],
        );
        this.savedSnapshot = this.snapshot();
      });
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    this.deck.clear();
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
    const meta = this.state.meta;
    if (this.saving() || !meta.title.trim() || !this.state.blocks.length) return;
    let secondsOf: SecondsOf = storedSeconds;
    this.units.units$.pipe(take(1)).subscribe((u) => (secondsOf = u.secondsOf));
    const payload = buildTrainingSavePayload({ ...meta, blocks: this.state.blocks }, secondsOf);
    this.saving.set(true);
    const op$ =
      this.isEditing && this.trainingId
        ? this.trainingService.updateTraining(this.trainingId, payload)
        : this.trainingService.createTraining(payload);
    op$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.savedSnapshot = this.snapshot();
        this.router.navigate(['/trainings', result.id]);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.show(
          err?.error?.message || err?.message || this.translate.instant('BUILDER.SAVE_FAILED'),
          'error',
        );
      },
    });
  }

  private snapshot(): string {
    return JSON.stringify({ m: this.state.meta, b: this.state.blocks });
  }

  hasUnsavedChanges(): boolean {
    return this.snapshot() !== this.savedSnapshot;
  }

  /** Used by the route's canDeactivate guard: asks in-app before discarding unsaved changes. */
  confirmLeave(): boolean | Promise<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    return this.confirmDialog.ask({
      message: this.translate.instant('BUILDER.LEAVE_CONFIRM'),
      confirmLabel: this.translate.instant('COMMON.LEAVE'),
      danger: true,
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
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
    if (key === 'escape' && this.deck.current) this.deck.clear();
    else if (key === 'escape' && sel) this.state.select(null);
    else if ((key === 'delete' || key === 'backspace') && sel) {
      event.preventDefault();
      this.state.remove(sel);
    }
  }
}
