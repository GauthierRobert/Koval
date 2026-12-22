import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  inject,
  signal,
  SimpleChanges,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map, of, Subject, switchMap, tap, BehaviorSubject, shareReplay } from 'rxjs';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import {
  HistoryService,
  SavedSession,
  sessionMovingSeconds,
} from '../../../../services/history.service';
import { formatTimeOfDay } from '../../../../utils/date.utils';
import { loadState } from '../../../../utils/load-state.util';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { formatDuration } from '../../../shared/format/format.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

/**
 * Final state of the group after the user confirms.
 * - `memberIds`: every session that should share the same group (always includes the anchor).
 * - `groupId`: id to write to those sessions. Empty `memberIds` means "unlink the anchor"
 *   and `groupId` will be the existing one being cleared.
 */
export interface LinkChange {
  groupId: string;
  memberIds: string[];
  /** Sessions previously in the same group that the user removed — their groupId should be cleared. */
  removedIds: string[];
}

@Component({
  selector: 'app-link-sessions-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    IconComponent,
    LoadErrorComponent,
    TranslatePipe,
    ModalShellComponent,
    SaveErrorComponent,
    SportIconComponent,
  ],
  templateUrl: './link-sessions-modal.component.html',
  styleUrl: './link-sessions-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkSessionsModalComponent implements OnChanges {
  @Input() open = false;
  @Input() anchor: SavedSession | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() apply = new EventEmitter<LinkChange>();

  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly submitting = signal(false);
  readonly saveError = signal<unknown>(null);

  private readonly history = inject(HistoryService);
  private readonly anchor$ = new BehaviorSubject<SavedSession | null>(null);
  readonly retry$ = new Subject<void>();
  /** The other activities of the anchor's day, whatever weeks and filters the list shows. */
  readonly state$ = this.anchor$.pipe(
    switchMap((anchor) => (anchor ? loadState(() => this.sameDay(anchor), this.retry$) : of(null))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
  private candidates: SavedSession[] = [];
  readonly formatTimeOfDay = formatTimeOfDay;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['open']) return;
    this.submitting.set(false);
    this.saveError.set(null);
    this.anchor$.next(this.open ? this.anchor : null);
  }

  private sameDay(anchor: SavedSession) {
    return this.history.sessionsOn(anchor.date).pipe(
      map((all) => all.filter((s) => s.id !== anchor.id)),
      tap((others) => {
        this.candidates = others;
        const linked = others.filter((c) => !!anchor.groupId && c.groupId === anchor.groupId);
        this.selected.set(new Set(linked.map((c) => c.id)));
      }),
    );
  }

  toggle(sessionId: string): void {
    const next = new Set(this.selected());
    if (next.has(sessionId)) {
      next.delete(sessionId);
    } else {
      next.add(sessionId);
    }
    this.selected.set(next);
  }

  duration(session: SavedSession): string {
    return formatDuration(sessionMovingSeconds(session));
  }

  /** Sessions in the previous group that the user has un-checked. */
  private removedFromOldGroup(): string[] {
    if (!this.anchor?.groupId) return [];
    const oldGid = this.anchor.groupId;
    const selected = this.selected();
    return this.candidates
      .filter((c) => c.groupId === oldGid && !selected.has(c.id))
      .map((c) => c.id);
  }

  onSubmit(): void {
    if (!this.anchor || this.submitting()) return;
    const selected = this.selected();
    if (selected.size === 0 && !this.anchor.groupId) {
      this.closed.emit(); // nothing was linked, nothing is
      return;
    }
    this.submitting.set(true);
    this.saveError.set(null);
    const memberIds = selected.size > 0 ? [this.anchor.id, ...Array.from(selected)] : [];
    // Reuse the existing groupId when keeping the same anchor group, otherwise mint one from the anchor's own id.
    const groupId = this.anchor.groupId ?? this.anchor.id;
    this.apply.emit({
      groupId,
      memberIds,
      removedIds: this.removedFromOldGroup(),
    });
  }

  /** The page could not save the change: the choice stays, with the reason. */
  failed(error: unknown): void {
    this.submitting.set(false);
    this.saveError.set(error);
  }
}
