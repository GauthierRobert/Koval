import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { AsyncPipe, LowerCasePipe, NgTemplateOutlet } from '@angular/common';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of, Subject } from 'rxjs';
import { distinctUntilChanged, map, shareReplay, switchMap } from 'rxjs/operators';
import { loadState, LoadState } from '../../../utils/load-state.util';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import {
  SessionComparisonService,
  SimilarSessionDto,
} from '../../../services/session-comparison.service';
import { formatShortDuration } from '../../pages/workout-history/history-list.utils';
import { HistoryService } from '../../../services/history.service';
import { uiLocale } from '../../../utils/locale.util';
import {
  MAX_COMPARED_SESSIONS,
  SessionIdentity,
  sessionIdentity,
  withMovingTime,
} from '../../pages/session-comparison/comparison.utils';

import { IconComponent } from '../icon/icon.component';

/** The session everything is compared against. `SavedSession` fits this shape. */
export interface ComparePickerAnchor {
  id: string;
  title: string;
  sportType: string;
  date: Date | string;
  totalDuration: number;
  movingTime?: number;
}

export interface PickerCandidate {
  id: string;
  title: string;
  date: string;
  stats: string[];
  similarity: number;
  matchLevel: 'high' | 'medium' | 'low';
}

interface PickerView {
  status: LoadState<unknown>['status'];
  best: PickerCandidate[];
  others: PickerCandidate[];
  searching: boolean;
}

/** Candidates at or above this similarity are offered first as "best matches". */
const BEST_MATCH_MIN = 60;
const BEST_MATCH_COUNT = 5;

/**
 * Picks the sessions to compare with an anchor. Sport is locked to the anchor's; sessions
 * already in the comparison are hidden. The selection tray shows each pick with the letter and
 * colour it will have on the comparison page.
 */
@Component({
  selector: 'app-session-picker-modal',
  standalone: true,
  imports: [
    EmptyStateComponent,
    IconComponent,
    LoadErrorComponent,
    AsyncPipe,
    LowerCasePipe,
    NgTemplateOutlet,
    TranslatePipe,
    ModalShellComponent,
  ],
  templateUrl: './session-picker-modal.component.html',
  styleUrl: './session-picker-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPickerModalComponent implements OnChanges {
  private comparisonService = inject(SessionComparisonService);
  private history = inject(HistoryService);

  @Input() open = false;
  @Input() anchor: ComparePickerAnchor | null = null;
  /** Sessions already compared, reference first. Empty = a new comparison from the anchor. */
  @Input() existingIds: string[] = [];

  @Output() closed = new EventEmitter<void>();
  /** Full ordered id list of the resulting comparison (existing sessions first). */
  @Output() apply = new EventEmitter<string[]>();

  private seed$ = new BehaviorSubject<string | null>(null);
  readonly query$ = new BehaviorSubject<string>('');

  selected: PickerCandidate[] = [];
  baseIds: string[] = [];
  maxSelectable = MAX_COMPARED_SESSIONS - 1;
  anchorIdentity: SessionIdentity = sessionIdentity(0);
  anchorMeta = '';

  readonly retry$ = new Subject<void>();
  private candidates$: Observable<LoadState<PickerCandidate[]>> = this.seed$.pipe(
    distinctUntilChanged(),
    switchMap((seedId) =>
      seedId
        ? loadState(() => this.loadCandidates(seedId), this.retry$)
        : of({ status: 'loading', data: null } as const),
    ),
  );

  readonly view$: Observable<PickerView> = combineLatest([this.candidates$, this.query$]).pipe(
    map(([{ status, data }, query]) => {
      const available = (data ?? []).filter((c) => !this.baseIds.includes(c.id));
      const q = query.trim().toLowerCase();
      if (q) {
        const hits = available.filter((c) => c.title.toLowerCase().includes(q));
        return { status, best: [], others: hits, searching: true };
      }
      const best = available
        .filter((c) => c.similarity >= BEST_MATCH_MIN)
        .slice(0, BEST_MATCH_COUNT);
      const bestIds = new Set(best.map((c) => c.id));
      const others = available
        .filter((c) => !bestIds.has(c.id))
        .sort((a, b) => b.date.localeCompare(a.date));
      return { status, best, others, searching: false };
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open'] && !changes['anchor'] && !changes['existingIds']) return;
    if (this.open && this.anchor) {
      this.baseIds = this.existingIds.length ? [...this.existingIds] : [this.anchor.id];
      this.maxSelectable = Math.max(0, MAX_COMPARED_SESSIONS - this.baseIds.length);
      this.anchorIdentity = sessionIdentity(0);
      this.anchorMeta = `${this.formatDate(this.anchor.date)} · ${formatShortDuration(this.anchor.movingTime || this.anchor.totalDuration)}`;
      if (changes['open']) {
        this.selected = [];
        this.query$.next('');
      }
      this.seed$.next(this.anchor.id);
    } else if (!this.open) {
      this.seed$.next(null);
    }
  }

  /** Letter + colour the candidate gets (or would get) on the comparison page. */
  identityOf(id: string): SessionIdentity | null {
    const idx = this.selected.findIndex((c) => c.id === id);
    return idx < 0 ? null : sessionIdentity(this.baseIds.length + idx);
  }

  /** Empty tray slots, each with the identity the next pick will take. */
  get openSlots(): SessionIdentity[] {
    const count = this.maxSelectable - this.selected.length;
    return Array.from({ length: Math.max(0, count) }, (_, i) =>
      sessionIdentity(this.baseIds.length + this.selected.length + i),
    );
  }

  get atCap(): boolean {
    return this.selected.length >= this.maxSelectable;
  }

  toggle(c: PickerCandidate): void {
    const idx = this.selected.findIndex((s) => s.id === c.id);
    if (idx >= 0) this.selected = this.selected.filter((s) => s.id !== c.id);
    else if (!this.atCap) this.selected = [...this.selected, c];
  }

  onSearch(value: string): void {
    this.query$.next(value);
  }

  onSubmit(): void {
    if (!this.anchor || this.selected.length === 0) return;
    this.apply.emit([...this.baseIds, ...this.selected.map((c) => c.id)]);
  }

  onClose(): void {
    this.closed.emit();
  }

  private loadCandidates(seedId: string): Observable<PickerCandidate[]> {
    return combineLatest([
      this.comparisonService.findSimilar(seedId, 50),
      this.history.historySessions$,
    ]).pipe(
      map(([found, loaded]) => withMovingTime(found, loaded).map((s) => this.toCandidate(s))),
    );
  }

  /** Something can be picked: the list has loaded and is not empty (or a search hides it). */
  canPick(view: PickerView): boolean {
    return (
      this.selected.length > 0 ||
      view.searching ||
      (view.status !== 'failed' && view.best.length + view.others.length > 0) ||
      view.status === 'loading'
    );
  }

  private toCandidate(s: SimilarSessionDto): PickerCandidate {
    // Most telling first: on phones only the first two stats are shown.
    const stats = [formatShortDuration(s.totalDurationSeconds)];
    if (s.tss) stats.push(`${Math.round(s.tss)} TSS`);
    const power = s.normalizedPower || s.avgPower;
    if (power) stats.push(`${Math.round(power)} W`);
    if (s.totalDistance) stats.push(`${(s.totalDistance / 1000).toFixed(1)} km`);
    const sim = Math.round(s.similarityPercent);
    return {
      id: s.id,
      title: s.title,
      date: s.completedAt,
      stats,
      similarity: sim,
      matchLevel: sim >= 75 ? 'high' : sim >= 50 ? 'medium' : 'low',
    };
  }

  formatDate(value: Date | string): string {
    return new Date(value).toLocaleDateString(uiLocale(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
