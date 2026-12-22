import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map, Observable } from 'rxjs';
import { toObservable } from '@angular/core/rxjs-interop';
import { ClubMember, ClubService } from '../../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';

import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { DayPipe } from '../../../../../../shared/format/when.pipes';

/** Join requests awaiting an admin decision. Renders nothing when there are none. */
@Component({
  selector: 'app-pending-requests',
  standalone: true,
  imports: [CommonModule, LoadErrorComponent, TranslatePipe, DayPipe],
  templateUrl: './pending-requests.component.html',
  styleUrl: './pending-requests.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingRequestsComponent {
  @Input({ required: true }) clubId!: string;

  private clubService = inject(ClubService);
  private toasts = inject(ErrorToastService);
  private translate = inject(TranslateService);
  /** Answered here: gone at once, not when the list has been loaded again. */
  private readonly answered = signal<ReadonlySet<string>>(new Set());
  readonly pending$ = combineLatest([this.clubService.pending$, toObservable(this.answered)]).pipe(
    map(([pending, answered]) => pending.filter((m) => !answered.has(m.membershipId ?? ''))),
  );
  readonly phase$ = this.clubService.pendingPhase$;

  /** The request being answered, so it cannot be answered twice. */
  readonly busyId = signal<string | null>(null);

  load(): void {
    this.clubService.loadPendingRequests(this.clubId);
  }

  approve(member: ClubMember): void {
    this.answer(member, (id) => this.clubService.approveMember(this.clubId, id), 'APPROVED_TOAST');
  }

  reject(member: ClubMember): void {
    this.answer(member, (id) => this.clubService.rejectMember(this.clubId, id), 'DECLINED_TOAST');
  }

  private answer(
    member: ClubMember,
    request: (membershipId: string) => Observable<void>,
    message: string,
  ): void {
    const id = member.membershipId;
    if (!id || this.busyId()) return;
    this.busyId.set(id);
    request(id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.answered.update((ids) => new Set(ids).add(id));
        this.toasts.show(
          this.translate.instant(`CLUB_MEMBERS.${message}`, {
            name: member.displayName || member.userId,
          }),
          'success',
        );
      },
      error: () => this.busyId.set(null),
    });
  }

  initial(name: string | undefined): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }
}
