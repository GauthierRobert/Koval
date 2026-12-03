import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { BehaviorSubject } from 'rxjs';
import { filter, map, take } from 'rxjs/operators';
import { TrainingService } from '../../../services/training.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import {
  isSet,
  Training,
  TrainingType,
  TRAINING_TYPES,
  WorkoutBlock,
} from '../../../models/training.model';
import { BlockEditorFormComponent } from './block-editor-form/block-editor-form.component';
import { SetEditorFormComponent } from './set-editor-form/set-editor-form.component';
import { BlockListItemComponent } from './block-list-item/block-list-item.component';
import { SetBlockItemComponent } from './set-block-item/set-block-item.component';
import { BuilderQuickAddComponent } from './builder-quick-add/builder-quick-add.component';
import {
  SetCreateFormComponent,
  SetCreateOptions,
} from './set-create-form/set-create-form.component';
import { WorkoutChartBarComponent } from '../../shared/workout-visualization/workout-chart-bar/workout-chart-bar.component';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { getBlockColor as sharedGetBlockColor } from '../../shared/block-helpers/block-helpers';
import { BlockHistory } from './builder-history';
import {
  applySetEditToBlock,
  BlockEditFormState,
  blockToFormState,
  blockToSetEditState,
  buildBlockFromForm,
  buildTrainingSavePayload,
  computeBlockDuration,
  computeBlockTss,
  createSetBlock,
  defaultFormState,
  formatTotalDuration,
  mergeFormIntoBlock,
  removeChildFromSet,
  SetEditState,
} from './workout-builder-helpers';

type SportType = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';
type BlockType = WorkoutBlock['type'];

/**
 * Workout builder. Three ways to add blocks, from fastest to most precise: one-click presets,
 * typed notation (both in the quick-add bar) and the block form. Every change to the block list
 * goes through {@link commit} so it can be undone (Ctrl+Z / Ctrl+Shift+Z); Ctrl+S saves, and
 * leaving with unsaved changes asks for confirmation.
 */
@Component({
  selector: 'app-workout-builder',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslateModule,
    DragDropModule,
    BlockEditorFormComponent,
    SetEditorFormComponent,
    BlockListItemComponent,
    SetBlockItemComponent,
    BuilderQuickAddComponent,
    SetCreateFormComponent,
    WorkoutChartBarComponent,
    SportIconComponent,
  ],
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
  private translate = inject(TranslateService);

  // Metadata
  title = '';
  description = '';
  showDescription = false;
  sportType: SportType = 'CYCLING';
  trainingType: TrainingType = 'MIXED';

  // Blocks + undo history
  private blocksSubject = new BehaviorSubject<WorkoutBlock[]>([]);
  blocks$ = this.blocksSubject.asObservable();
  readonly history = new BlockHistory();

  // Editor state
  selectedBlockIndex = -1;
  selectedChildIndex = -1; // child within a set (-1 = set itself selected)
  isEditing = false;
  trainingId: string | null = null;
  saving = false;
  form: BlockEditFormState = defaultFormState();
  setEdit: SetEditState = blockToSetEditState({ type: 'INTERVAL', label: '', repetitions: 3 });

  // Set creation
  showSetForm = false;
  selectedForSet: Set<number> = new Set();

  /** JSON of the last saved/loaded state, to detect unsaved changes. */
  private savedSnapshot = this.snapshot();

  readonly BLOCK_TYPES: BlockType[] = [
    'WARMUP',
    'STEADY',
    'INTERVAL',
    'RAMP',
    'COOLDOWN',
    'FREE',
    'PAUSE',
    'TRANSITION',
  ];
  readonly SPORT_TYPES: SportType[] = ['CYCLING', 'RUNNING', 'SWIMMING', 'BRICK'];
  readonly TRAINING_TYPES = TRAINING_TYPES;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.trainingId = id;
      this.isEditing = true;
      this.loadTraining(id);
    }
  }

  private loadTraining(id: string): void {
    this.trainingService.loadTrainings();
    this.trainingService.trainings$
      .pipe(
        map((trainings) => trainings.find((t) => t.id === id)),
        filter((training): training is Training => !!training),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((training) => {
        this.title = training.title;
        this.description = training.description || '';
        this.showDescription = !!this.description;
        this.sportType = training.sportType;
        this.trainingType = training.trainingType || 'MIXED';
        this.blocksSubject.next([...(training.blocks || [])]);
        this.savedSnapshot = this.snapshot();
      });
  }

  get blocks(): WorkoutBlock[] {
    return this.blocksSubject.value;
  }

  /** Synthetic Training reflecting the current builder state for live preview. */
  get previewTraining(): Training {
    return {
      id: 'builder-preview',
      title: this.title,
      description: this.description,
      blocks: this.blocks,
      sportType: this.sportType,
      trainingType: this.trainingType,
      estimatedTss: this.estimatedTss,
      estimatedDurationSeconds: this.estimatedDuration,
    };
  }

  // ── History ───────────────────────────────────────────────────────

  /** Replace the block list, recording the previous one for undo. */
  private commit(blocks: WorkoutBlock[], coalesceKey?: string): void {
    this.history.record(this.blocks, coalesceKey);
    this.blocksSubject.next(blocks);
  }

  undo(): void {
    const previous = this.history.undo(this.blocks);
    if (previous) this.restore(previous);
  }

  redo(): void {
    const next = this.history.redo(this.blocks);
    if (next) this.restore(next);
  }

  private restore(blocks: WorkoutBlock[]): void {
    this.blocksSubject.next(blocks);
    this.clearSelection();
    this.selectedForSet.clear();
    this.showSetForm = false;
  }

  // ── Block management ──────────────────────────────────────────────

  addBlock(): void {
    this.commit([...this.blocks, buildBlockFromForm(this.form, this.sportType)]);
    this.form = defaultFormState();
  }

  /** Append blocks from a preset or typed notation. */
  appendBlocks(blocks: WorkoutBlock[]): void {
    this.commit([...this.blocks, ...blocks]);
  }

  onField<K extends keyof BlockEditFormState>(key: K, value: BlockEditFormState[K]): void {
    this.form = { ...this.form, [key]: value };
    this.autoUpdateBlock(key);
  }

  onSetField<K extends keyof SetEditState>(key: K, value: SetEditState[K]): void {
    this.setEdit = { ...this.setEdit, [key]: value };
    this.autoUpdateBlock(key);
  }

  /** Auto-commit edits to the selected block on every form change. No-op when nothing is selected. */
  private autoUpdateBlock(field: string): void {
    if (this.selectedBlockIndex < 0) return;
    const blocks = [...this.blocks];
    const current = blocks[this.selectedBlockIndex];
    if (this.selectedChildIndex >= 0 && isSet(current)) {
      const elements = [...(current.elements ?? [])];
      elements[this.selectedChildIndex] = mergeFormIntoBlock(
        elements[this.selectedChildIndex],
        this.form,
        this.sportType,
      );
      blocks[this.selectedBlockIndex] = { ...current, elements };
    } else if (isSet(current)) {
      blocks[this.selectedBlockIndex] = applySetEditToBlock(current, this.setEdit);
    } else {
      blocks[this.selectedBlockIndex] = mergeFormIntoBlock(current, this.form, this.sportType);
    }
    const key = `${this.selectedBlockIndex}:${this.selectedChildIndex}:${field}`;
    this.commit(blocks, key);
  }

  removeBlock(index: number): void {
    this.commit(this.blocks.filter((_, i) => i !== index));
    this.selectedForSet.clear();
    if (this.selectedBlockIndex === index) this.clearSelection();
    else if (this.selectedBlockIndex > index) this.selectedBlockIndex--;
  }

  duplicateBlock(index: number): void {
    const blocks = [...this.blocks];
    blocks.splice(index + 1, 0, structuredClone(blocks[index]));
    this.commit(blocks);
  }

  selectBlock(index: number): void {
    // Re-clicking the currently-selected block deselects it.
    if (this.selectedBlockIndex === index && this.selectedChildIndex === -1) {
      this.clearSelection();
      return;
    }
    const block = this.blocks[index];
    if (!block) return;
    this.selectedBlockIndex = index;
    this.selectedChildIndex = -1;
    if (isSet(block)) this.setEdit = blockToSetEditState(block);
    else this.form = blockToFormState(block);
  }

  selectChildBlock(parentIndex: number, childIndex: number): void {
    if (this.selectedBlockIndex === parentIndex && this.selectedChildIndex === childIndex) {
      this.clearSelection();
      return;
    }
    const child = this.blocks[parentIndex]?.elements?.[childIndex];
    if (!child) return;
    this.selectedBlockIndex = parentIndex;
    this.selectedChildIndex = childIndex;
    this.form = blockToFormState(child);
  }

  clearSelection(): void {
    this.selectedBlockIndex = -1;
    this.selectedChildIndex = -1;
    this.form = defaultFormState();
  }

  dissociateSet(index: number): void {
    const blocks = [...this.blocks];
    const set = blocks[index];
    if (!set?.elements) return;
    blocks.splice(index, 1, ...set.elements);
    this.commit(blocks);
    this.clearSelection();
  }

  removeChildBlock(parentIndex: number, childIndex: number): void {
    const blocks = [...this.blocks];
    const parent = blocks[parentIndex];
    if (!parent) return;
    const updated = removeChildFromSet(parent, childIndex);
    if (updated === null) {
      blocks.splice(parentIndex, 1);
      this.clearSelection();
    } else {
      blocks[parentIndex] = updated;
    }
    this.commit(blocks);
    if (updated && this.selectedBlockIndex === parentIndex && this.selectedChildIndex >= 0) {
      this.selectedBlockIndex = -1;
      this.selectBlock(parentIndex);
    }
  }

  isSelectedBlockASet(): boolean {
    if (this.selectedBlockIndex < 0 || this.selectedChildIndex >= 0) return false;
    const block = this.blocks[this.selectedBlockIndex];
    return !!block && isSet(block);
  }

  dropBlock(event: CdkDragDrop<WorkoutBlock[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    const blocks = [...this.blocks];
    moveItemInArray(blocks, event.previousIndex, event.currentIndex);
    this.commit(blocks);
    this.clearSelection();
    this.selectedForSet.clear();
  }

  // ── Set management ────────────────────────────────────────────────

  toggleSetSelection(index: number): void {
    if (this.selectedForSet.has(index)) this.selectedForSet.delete(index);
    else this.selectedForSet.add(index);
  }

  cancelSetForm(): void {
    this.showSetForm = false;
    this.selectedForSet.clear();
  }

  createSet(opts: SetCreateOptions): void {
    if (this.selectedForSet.size < 1) return;
    const indices = Array.from(this.selectedForSet).sort((a, b) => a - b);
    const set = createSetBlock(
      indices.map((i) => this.blocks[i]),
      opts.reps,
      opts.noRest,
      opts.restDuration,
      opts.restIntensity,
      opts.passiveRest,
    );
    const blocks = this.blocks.filter((_, i) => !this.selectedForSet.has(i));
    blocks.splice(indices[0], 0, set);
    this.commit(blocks);
    this.clearSelection();
    this.cancelSetForm();
  }

  // ── Computed metrics ──────────────────────────────────────────────

  get estimatedTss(): number {
    return computeBlockTss(this.blocks);
  }

  get estimatedDuration(): number {
    return computeBlockDuration(this.blocks);
  }

  get formattedDuration(): string {
    return formatTotalDuration(this.estimatedDuration);
  }

  // ── Save & leave ──────────────────────────────────────────────────

  save(): void {
    if (!this.canSave()) return;
    const training = buildTrainingSavePayload({
      title: this.title,
      description: this.description,
      sportType: this.sportType,
      trainingType: this.trainingType,
      blocks: this.blocks,
    });
    this.saving = true;
    const op$ =
      this.isEditing && this.trainingId
        ? this.trainingService.updateTraining(this.trainingId, training)
        : this.trainingService.createTraining(training);
    op$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving = false;
        this.savedSnapshot = this.snapshot();
        this.router.navigate(['/trainings', result.id]);
      },
      error: (err) => {
        this.saving = false;
        this.toast.show(
          err?.error?.message || err?.message || this.translate.instant('BUILDER.SAVE_FAILED'),
          'error',
        );
      },
    });
  }

  canSave(): boolean {
    return !this.saving && this.title.trim().length > 0 && this.blocks.length > 0;
  }

  /** Explains why "Create"/"Save" is disabled, or null when the workout can be saved. */
  saveHintKey(): string | null {
    if (this.saving) return null;
    const missingTitle = this.title.trim().length === 0;
    const missingBlocks = this.blocks.length === 0;
    if (missingTitle && missingBlocks) return 'BUILDER.SAVE_HINT_TITLE_AND_BLOCKS';
    if (missingTitle) return 'BUILDER.SAVE_HINT_TITLE';
    if (missingBlocks) return 'BUILDER.SAVE_HINT_BLOCKS';
    return null;
  }

  private snapshot(): string {
    const { title, description, sportType, trainingType } = this;
    return JSON.stringify({ title, description, sportType, trainingType, b: this.blocks });
  }

  hasUnsavedChanges(): boolean {
    return this.snapshot() !== this.savedSnapshot;
  }

  /** Used by the route's canDeactivate guard. */
  confirmLeave(): boolean {
    return (
      !this.hasUnsavedChanges() || window.confirm(this.translate.instant('BUILDER.LEAVE_CONFIRM'))
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      this.save();
      return;
    }
    // Leave native undo to text fields; Ctrl+Z elsewhere undoes block edits.
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
    } else if ((key === 'z' && event.shiftKey) || key === 'y') {
      event.preventDefault();
      this.redo();
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────

  isSet(block: WorkoutBlock): boolean {
    return isSet(block);
  }

  blockColor(block: WorkoutBlock): string {
    return sharedGetBlockColor(block, this.sportType);
  }
}
