import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { ClubMember, ClubService } from '../../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';
import { uiLocale } from '../../../../../../../utils/locale.util';

import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';

/** Join requests awaiting an admin decision. Renders nothing when there are none. */
@Component({
  selector: 'app-pending-requests',
  standalone: true,
  imports: [CommonModule, LoadErrorComponent, TranslatePipe],
  templateUrl: './pending-requests.component.html',
  styleUrl: './pending-requests.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingRequestsComponent {
  @Input({ required: true }) clubId!: string;

  private clubService = inject(ClubService);
  private toasts = inject(ErrorToastService);
  private translate = inject(TranslateService);
  readonly pending$ = this.clubService.pending$;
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
    if (!member.membershipId || this.busyId()) return;
    this.busyId.set(member.membershipId);
    request(member.membershipId).subscribe({
      next: () => {
        this.busyId.set(null);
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

  formatDate(dateStr: string | undefined): string {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString(uiLocale(), {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}
