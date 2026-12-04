import { ChangeDetectionStrategy, Component, inject, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { ClubService } from '../../../../../../../services/club.service';
import { uiLocale } from '../../../../../../../utils/locale.util';

/** Join requests awaiting an admin decision. Renders nothing when there are none. */
@Component({
  selector: 'app-pending-requests',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './pending-requests.component.html',
  styleUrl: './pending-requests.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingRequestsComponent implements OnInit {
  @Input({ required: true }) clubId!: string;

  private clubService = inject(ClubService);
  readonly pending$ = this.clubService.pending$;

  ngOnInit(): void {
    this.clubService.loadPendingRequests(this.clubId);
  }

  approve(membershipId: string | undefined): void {
    if (!membershipId) return;
    this.clubService.approveMember(this.clubId, membershipId).subscribe({ error: () => undefined });
  }

  reject(membershipId: string | undefined): void {
    if (!membershipId) return;
    this.clubService.rejectMember(this.clubId, membershipId).subscribe({ error: () => undefined });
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
