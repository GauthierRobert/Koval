import { inject, Injectable, OnDestroy, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { debounceTime, merge, Subscription, take } from 'rxjs';
import { SILENT_ERRORS } from '../../../interceptors/error.interceptor';
import { Training, WorkoutBlock } from '../../../models/training.model';
import { TrainingService } from '../../../services/training.service';
import { BuilderDraftService } from './builder-draft.service';
import { BuilderMeta, BuilderStateService } from './builder-state.service';
import { BuilderTextService } from './builder-text.service';
import { withRamps } from '../../shared/block-helpers/block-helpers';
import { BuilderUnitsService } from './builder-units.service';
import { buildTrainingSavePayload, SecondsOf, storedSeconds } from './model/builder-metrics';

interface BuilderContent {
  meta: BuilderMeta;
  blocks: WorkoutBlock[];
}

/**
 * The workout open in the builder: loading the stored one, knowing what is not saved, saving it,
 * and keeping unsaved work on the device meanwhile (see {@link BuilderDraftService}). Provided by
 * the page component.
 */
@Injectable()
export class BuilderWorkService implements OnDestroy {
  private readonly trainings = inject(TrainingService);
  private readonly state = inject(BuilderStateService);
  private readonly typing = inject(BuilderTextService);
  private readonly units = inject(BuilderUnitsService);
  private readonly drafts = inject(BuilderDraftService);

  /** The builder only opens once the stored workout is there: an empty one would overwrite it. */
  readonly phase = signal<'loading' | 'ready' | 'failed' | 'gone'>('loading');
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  /** When the unsaved work that was brought back dates from. */
  readonly restoredAt = signal<number | null>(null);

  private trainingId: string | null = null;
  private stored: BuilderContent = this.current();
  private request?: Subscription;
  /** Left on purpose: nothing to keep any more. */
  private abandoned = false;

  constructor() {
    merge(this.state.meta$, this.state.blocks$, this.typing.text$)
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => this.keep());
  }

  ngOnDestroy(): void {
    this.keep();
    this.request?.unsubscribe();
  }

  /** Null: a new workout. */
  open(trainingId: string | null): void {
    this.trainingId = trainingId;
    if (!trainingId) return this.start(this.current());
    this.phase.set('loading');
    this.request?.unsubscribe();
    this.request = this.trainings
      // The library list only holds summaries: load the full workout (with blocks).
      .getTrainingById(trainingId, new HttpContext().set(SILENT_ERRORS, true))
      .subscribe({
        next: (training) => this.start(contentOf(training)),
        error: (err: HttpErrorResponse) =>
          this.phase.set([400, 403, 404].includes(err.status) ? 'gone' : 'failed'),
      });
  }

  retry(): void {
    this.open(this.trainingId);
  }

  /** Start from what is stored, then bring back what was not saved. */
  private start(stored: BuilderContent): void {
    this.stored = stored;
    this.state.load(stored.meta, stored.blocks);
    this.phase.set('ready');
    const draft = this.drafts.read(this.trainingId);
    if (!draft) return;
    this.state.load(draft.meta, draft.blocks);
    if (draft.text !== null) this.typing.type(draft.text);
    if (this.hasUnsaved()) this.restoredAt.set(draft.at);
  }

  hasUnsaved(): boolean {
    return (
      this.typing.unread !== null || JSON.stringify(this.current()) !== JSON.stringify(this.stored)
    );
  }

  /** Back to the stored workout, or to an empty one. */
  discard(): void {
    this.typing.drop();
    this.state.load(this.stored.meta, this.stored.blocks);
    this.restoredAt.set(null);
    this.keep();
  }

  /** The user leaves without saving: do not bring this work back. */
  abandon(): void {
    this.abandoned = true;
    this.drafts.forget(this.trainingId);
  }

  /** Store what is not saved. False when the browser refused: it would be lost on a reload. */
  keep(): boolean {
    if (this.phase() !== 'ready' || this.abandoned) return true;
    if (!this.hasUnsaved()) {
      this.drafts.forget(this.trainingId);
      return true;
    }
    return this.drafts.keep(this.trainingId, { ...this.current(), text: this.typing.unread });
  }

  /** Callers make sure a title and blocks are there and that no typed text is left out. */
  save(done: (saved: Training) => void): void {
    if (this.saving()) return;
    const content = this.current();
    let secondsOf: SecondsOf = storedSeconds;
    this.units.units$.pipe(take(1)).subscribe((u) => (secondsOf = u.secondsOf));
    const payload = buildTrainingSavePayload(
      { ...content.meta, blocks: content.blocks },
      secondsOf,
    );
    this.saving.set(true);
    this.saveError.set(null);
    this.request = (
      this.trainingId
        ? this.trainings.updateTraining(this.trainingId, payload)
        : this.trainings.createTraining(payload)
    ).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.stored = content;
        this.keep();
        done(saved);
      },
      error: (err) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }

  private current(): BuilderContent {
    return { meta: this.state.meta, blocks: this.state.blocks };
  }
}

function contentOf(t: Training): BuilderContent {
  return {
    meta: {
      title: t.title,
      description: t.description || '',
      sportType: t.sportType,
      trainingType: t.trainingType || 'MIXED',
    },
    // Older workouts hold a sloping warm-up as WARMUP: as it is, it would show without intensity.
    blocks: [...withRamps(t.blocks)],
  };
}
