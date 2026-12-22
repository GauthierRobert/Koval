import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnChanges,
  signal,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of, Subject } from 'rxjs';
import {
  distinctUntilChanged,
  finalize,
  map,
  shareReplay,
  startWith,
  switchMap,
  tap,
} from 'rxjs/operators';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import {
  HistoryService,
  RaceCandidate,
  RaceRole,
  SavedSession,
} from '../../../../services/history.service';
import { loadState, LoadState } from '../../../../utils/load-state.util';
import { PlanLinkOptionsComponent } from '../../workout-history/plan-link/plan-link-options.component';
import { PlanLinkStore } from '../../workout-history/plan-link/plan-link.store';

/** Which pending action the panel resolves. Mirrors the colored dot in the history list. */
export type SessionActionKind = 'race' | 'link';

/**
 * Inline panel rendered directly under the session stats header when a session has a pending
 * action: a sub-threshold link suggestion ('link') or an unclassified race-day ('race'). It
 * replaces the old list chips + modals — the athlete confirms the link or classifies the race
 * without leaving the detail view. All mutations go through HistoryService, which mirrors the
 * change onto local state, so both this panel and the list dot clear reactively.
 */
@Component({
  selector: 'app-session-action-panel',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    SportIconComponent,
    LoadErrorComponent,
    PlanLinkOptionsComponent,
    SaveErrorComponent,
  ],
  providers: [PlanLinkStore],
  templateUrl: './session-action-panel.component.html',
  styleUrl: './session-action-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActionPanelComponent implements OnChanges {
  @Input() session: SavedSession | null = null;
  @Input() kind: SessionActionKind | null = null;
  /** False when a coach is viewing — the linked race is shown read-only (only the owner can re-link/unlink). */
  @Input() canEdit = true;

  private readonly historyService = inject(HistoryService);

  readonly planLink = inject(PlanLinkStore);
  readonly saveError = signal<unknown>(null);

  private sessionSubject = new BehaviorSubject<SavedSession | null>(null);

  readonly retryRaces$ = new Subject<void>();
  /** Races of the session's day; null when the panel is not about a race. */
  readonly races$: Observable<LoadState<RaceCandidate[]> | null> = this.sessionSubject.pipe(
    distinctUntilChanged((a, b) => a?.id === b?.id && a?.raceId === b?.raceId),
    switchMap((s) =>
      s && this.kind === 'race'
        ? loadState(() => this.raceCandidates(s), this.retryRaces$)
        : of(null),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private submittingSubject = new BehaviorSubject<boolean>(false);
  submitting$ = this.submittingSubject.asObservable();

  /** When true the panel shows the classify picker instead of the linked summary (the "Change" flow). */
  private editingSubject = new BehaviorSubject<boolean>(false);
  editing$ = this.editingSubject.asObservable();

  /** The race the session is currently linked to, enriched from the candidate list when available. */
  linkedRace$ = combineLatest([this.sessionSubject, this.races$.pipe(startWith(null))]).pipe(
    map(([session, races]) =>
      session?.raceId ? (races?.data?.find((c) => c.id === session.raceId) ?? null) : null,
    ),
  );

  selectedRaceId: string | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['session'] && !changes['kind']) return;
    this.saveError.set(null);
    this.editingSubject.next(false);
    this.sessionSubject.next(this.session);
    this.planLink.open(this.kind === 'link' ? this.session : null);
  }

  /** True once the session carries a committed race classification (RACE or WARMUP). */
  isLinkedRace(session: SavedSession | null): boolean {
    return !!session?.raceId && (session.raceRole === 'RACE' || session.raceRole === 'WARMUP');
  }

  /** i18n key for the linked-state role badge. */
  roleLabelKey(role: RaceRole | undefined): string {
    return role === 'WARMUP'
      ? 'WORKOUT_HISTORY.RACE_LINKED_ROLE_WARMUP'
      : 'WORKOUT_HISTORY.RACE_LINKED_ROLE_RACE';
  }

  /** Switch from the linked summary to the classify picker so the user can pick a different race/role. */
  startEditing(): void {
    this.editingSubject.next(true);
  }

  /** Abandon the "Change" flow and return to the linked summary. */
  cancelEditing(): void {
    this.editingSubject.next(false);
  }

  /** Remove the race classification entirely; the panel reverts to the unclassified prompt. */
  unlink(): void {
    if (this.session) this.save(this.historyService.unclassifyRace(this.session.id));
  }

  private raceCandidates(session: SavedSession): Observable<RaceCandidate[]> {
    return this.historyService.getRaceCandidates(session.id).pipe(
      tap((list) => {
        this.selectedRaceId = list.find((c) => c.id === session.raceId)?.id ?? list[0]?.id ?? null;
      }),
    );
  }

  private save(request: Observable<unknown>): void {
    this.submittingSubject.next(true);
    this.saveError.set(null);
    request.pipe(finalize(() => this.submittingSubject.next(false))).subscribe({
      next: () => this.editingSubject.next(false),
      error: (err) => this.saveError.set(err),
    });
  }

  selectRace(id: string): void {
    this.selectedRaceId = id;
  }

  confirmLink(): void {
    this.planLink.link().subscribe({ error: () => undefined }); // shown in the panel
  }

  declareUnplanned(): void {
    this.planLink.markUnplanned().subscribe({ error: () => undefined }); // shown in the panel
  }

  classify(role: RaceRole): void {
    if (!this.session) return;
    // RACE / WARMUP require a selected race; NONE doesn't.
    if (role !== 'NONE' && !this.selectedRaceId) return;
    const raceId = role === 'NONE' ? null : this.selectedRaceId;
    this.save(this.historyService.classifyRace(this.session.id, raceId, role));
  }

  trackByRace = (_i: number, c: RaceCandidate): string => c.id;
}
