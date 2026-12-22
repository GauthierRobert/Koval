import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { SavedSession, sessionMovingSeconds } from '../../../../services/history.service';
import { formatTimeOfDay } from '../../../../utils/date.utils';
import { formatShortDuration } from '../history-list.utils';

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
  imports: [IconComponent, TranslatePipe, ModalShellComponent, SportIconComponent],
  templateUrl: './link-sessions-modal.component.html',
  styleUrl: './link-sessions-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkSessionsModalComponent implements OnChanges {
  @Input() open = false;
  @Input() anchor: SavedSession | null = null;
  /** Other sessions completed on the same calendar day as the anchor. */
  @Input() candidates: SavedSession[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() apply = new EventEmitter<LinkChange>();

  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly submitting = signal(false);
  readonly formatTimeOfDay = formatTimeOfDay;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.seedSelection();
    }
  }

  private seedSelection(): void {
    const gid = this.anchor?.groupId;
    const seeded = new Set<string>();
    if (gid) {
      for (const c of this.candidates) {
        if (c.groupId === gid) seeded.add(c.id);
      }
    }
    this.selected.set(seeded);
    this.submitting.set(false);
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
    return formatShortDuration(sessionMovingSeconds(session));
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
    if (!this.anchor) return;
    this.submitting.set(true);
    const selected = this.selected();
    const memberIds = selected.size > 0 ? [this.anchor.id, ...Array.from(selected)] : [];
    // Reuse the existing groupId when keeping the same anchor group, otherwise mint one from the anchor's own id.
    const groupId = this.anchor.groupId ?? this.anchor.id;
    this.apply.emit({
      groupId,
      memberIds,
      removedIds: this.removedFromOldGroup(),
    });
  }

  finish(): void {
    this.submitting.set(false);
    this.closed.emit();
  }
}
