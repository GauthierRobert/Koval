import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, Observable, of, Subject, tap, throwError } from 'rxjs';
import { AlignmentService } from '../../../services/alignment.service';
import { AlignmentEstimate, AlignmentScore, alignmentZone } from '../../../models/alignment.model';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { isServerDown } from '../../../utils/failure-message.util';
import { loadState, LoadState } from '../../../utils/load-state.util';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { AlignmentBadgeComponent } from '../alignment-badge/alignment-badge.component';
import { PercentTextPipe } from '../../../utils/percent.pipe';

export type AlignmentMode = 'athlete' | 'coach';

/**
 * Dialog for rating how a completed session matched its scheduled workout. On open it fetches the
 * deterministic estimate to pre-fill a suggestion; in coach mode it also surfaces the athlete's own
 * rating so the coach can adopt, override, or replace it. Saves via {@link AlignmentService} and
 * emits the updated score.
 */
@Component({
  selector: 'app-alignment-score-modal',
  standalone: true,
  imports: [
    PercentTextPipe,
    CommonModule,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    AlignmentBadgeComponent,
    SaveErrorComponent,
  ],
  templateUrl: './alignment-score-modal.component.html',
  styleUrl: './alignment-score-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlignmentScoreModalComponent implements OnInit {
  @Input({ required: true }) sessionId!: string;
  @Input() mode: AlignmentMode = 'athlete';
  @Input() alignment: AlignmentScore | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<AlignmentScore>();

  private alignmentService = inject(AlignmentService);
  private destroyRef = inject(DestroyRef);

  readonly minScore = 0;
  readonly maxScore = 200;

  readonly score = signal(100);
  note = '';
  readonly retryEstimate$ = new Subject<void>();
  /** Null data: this session has nothing to compare with the plan. */
  estimateState$!: Observable<LoadState<AlignmentEstimate | null>>;
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly zoneClass = computed(() => `zone-${alignmentZone(this.score())}`);

  ngOnInit(): void {
    const existing =
      this.mode === 'coach' ? this.alignment?.coachScore : this.alignment?.athleteScore;
    const existingNote =
      this.mode === 'coach' ? this.alignment?.coachNote : this.alignment?.athleteNote;
    if (existing != null) this.score.set(existing);
    if (existingNote) this.note = existingNote;

    const estimate$ = this.alignmentService.getEstimate(this.sessionId).pipe(
      catchError((err) => (isServerDown(err) ? throwError(() => err) : of(null))),
      // Pre-fill from the estimate only when no rating exists yet for this role.
      tap((est) => {
        if (existing == null && est) this.score.set(est.score);
      }),
    );
    this.estimateState$ = loadState(() => estimate$, this.retryEstimate$);
  }

  get athleteScore(): number | null {
    return this.alignment?.athleteScore ?? null;
  }

  get title(): string {
    return this.mode === 'coach' ? 'ALIGNMENT.RATE_TITLE_COACH' : 'ALIGNMENT.RATE_TITLE_ATHLETE';
  }

  useEstimate(estimate: AlignmentEstimate): void {
    this.score.set(estimate.score);
  }

  useAthleteScore(): void {
    const athleteScore = this.athleteScore;
    if (athleteScore != null) this.score.set(athleteScore);
  }

  clampScore(): void {
    const score = this.score();
    const value = score == null || isNaN(score) ? this.minScore : score;
    this.score.set(Math.max(this.minScore, Math.min(this.maxScore, Math.round(value))));
  }

  factorLabel(name: string): string {
    switch (name) {
      case 'tss':
        return 'ALIGNMENT.FACTOR_TSS';
      case 'if':
        return 'ALIGNMENT.FACTOR_IF';
      case 'duration':
        return 'ALIGNMENT.FACTOR_DURATION';
      case 'blockPower':
        return 'ALIGNMENT.FACTOR_BLOCK_POWER';
      default:
        return name;
    }
  }

  save(): void {
    this.clampScore();
    this.saving.set(true);
    this.saveError.set(null);
    const note = this.note.trim() || null;
    const call$ =
      this.mode === 'coach'
        ? this.alignmentService.setCoachScore(this.sessionId, this.score(), note)
        : this.alignmentService.setAthleteScore(this.sessionId, this.score(), note);

    call$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.saving.set(false);
        this.saved.emit(result.alignmentScore ?? {});
      },
      error: (err) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }
}
