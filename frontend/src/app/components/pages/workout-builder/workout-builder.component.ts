import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, catchError, combineLatest, map, of, take } from 'rxjs';
import { Training } from '../../../models/training.model';
import { TrainingService } from '../../../services/training.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { BuilderStateService } from './builder-state.service';
import { BuilderUnitsService } from './builder-units.service';
import { BuilderHeaderComponent } from './builder-header/builder-header.component';
import { BuilderProfileComponent } from './builder-profile/builder-profile.component';
import { BuilderBlockListComponent } from './builder-block-list/builder-block-list.component';
import { BuilderInspectorComponent } from './builder-inspector/builder-inspector.component';
import { BuilderTextEditorComponent } from './builder-text-editor/builder-text-editor.component';
import {
  buildTrainingSavePayload,
  computeMetrics,
  formatClock,
  SecondsOf,
  storedSeconds,
} from './model/builder-metrics';
import { BuilderTemplate, TEMPLATES } from './model/builder-presets';
import { buildSegments } from './model/builder-view';

type Mode = 'BLOCKS' | 'TEXT';

/**
 * Workout builder. The list and the profile show the workout; selecting a block opens it in the
 * inspector, where every change applies at once. Blocks can also be typed as notation in the Text
 * tab. Ctrl+Z / Ctrl+Shift+Z undo and redo, Ctrl+S saves, Delete removes the selected block, and
 * leaving with unsaved changes asks for confirmation.
 */
@Component({
  selector: 'app-workout-builder',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    BuilderHeaderComponent,
    BuilderProfileComponent,
    BuilderBlockListComponent,
    BuilderInspectorComponent,
    BuilderTextEditorComponent,
  ],
  providers: [BuilderStateService, BuilderUnitsService],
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
  private cdr = inject(ChangeDetectorRef);
  private state = inject(BuilderStateService);
  private units = inject(BuilderUnitsService);

  readonly templates = TEMPLATES;
  mode: Mode = 'BLOCKS';
  isEditing = false;
  saving = false;
  private trainingId: string | null = null;
  private savedSnapshot = this.snapshot();

  /** True while the workout being edited loads (the page shows a skeleton meanwhile). */
  readonly editLoading$ = new BehaviorSubject<boolean>(false);

  readonly vm$ = combineLatest([
    this.state.blocks$,
    this.state.selectionPath$,
    this.units.units$,
  ]).pipe(
    map(([blocks, selection, units]) => {
      const metrics = computeMetrics(blocks, units.secondsOf);
      const leg = units.legAt(-1);
      const byPower = units.sport === 'CYCLING' || units.sport === 'BRICK';
      const avg = metrics.averagePct;
      const avgText =
        avg == null
          ? '—'
          : units.targetText(avg, byPower ? 'CYCLING' : leg) || `${Math.round(avg)}%`;
      return {
        stats: [
          { key: 'WORKOUT_BUILDER.STAT_DURATION', value: formatClock(metrics.seconds) },
          { key: 'WORKOUT_BUILDER.STAT_LOAD', value: `${metrics.tss} TSS` },
          { key: 'WORKOUT_BUILDER.STAT_IF', value: metrics.intensityFactor.toFixed(2) },
          {
            key: byPower ? 'WORKOUT_BUILDER.STAT_AVG_POWER' : 'WORKOUT_BUILDER.STAT_AVG_PACE',
            value: avgText,
          },
        ],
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
  }

  useTemplate(template: BuilderTemplate): void {
    this.state.replace(template.make(this.state.meta.sportType));
    if (!this.state.meta.title.trim() && template.key !== 'BLANK') {
      this.state.updateMeta({
        title: this.translate.instant(`WORKOUT_BUILDER.TEMPLATE.${template.key}`),
      });
    }
  }

  select(path: { index: number; child: number } | null): void {
    this.state.select(path);
  }

  save(): void {
    const meta = this.state.meta;
    if (this.saving || !meta.title.trim() || !this.state.blocks.length) return;
    let secondsOf: SecondsOf = storedSeconds;
    this.units.units$.pipe(take(1)).subscribe((u) => (secondsOf = u.secondsOf));
    const payload = buildTrainingSavePayload({ ...meta, blocks: this.state.blocks }, secondsOf);
    this.saving = true;
    const op$ =
      this.isEditing && this.trainingId
        ? this.trainingService.updateTraining(this.trainingId, payload)
        : this.trainingService.createTraining(payload);
    op$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving = false;
        this.savedSnapshot = this.snapshot();
        this.router.navigate(['/trainings', result.id]);
      },
      error: (err) => {
        this.saving = false;
        this.cdr.markForCheck();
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
