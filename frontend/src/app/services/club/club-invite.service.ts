import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SILENT_ERRORS } from '../../interceptors/error.interceptor';
import { ClubInviteCode, ClubMembership } from '../../models/club.model';
import { Loadable } from '../../utils/loadable.util';
import { ClubCrudService } from './club-crud.service';

@Injectable({ providedIn: 'root' })
export class ClubInviteService {
  private readonly apiUrl = `${environment.apiUrl}/api/clubs`;
  private http = inject(HttpClient);
  private crud = inject(ClubCrudService);

  private readonly inviteCodes = new Loadable<ClubInviteCode[]>([]);
  readonly inviteCodes$ = this.inviteCodes.value$;
  readonly inviteCodesFailed$ = this.inviteCodes.failed$;

  loadInviteCodes(clubId: string): void {
    this.inviteCodes.load(
      (context) =>
        this.http.get<ClubInviteCode[]>(`${this.apiUrl}/${clubId}/invite-codes`, { context }),
      clubId,
    );
  }

  generateInviteCode(
    clubId: string,
    clubGroupId?: string,
    maxUses = 0,
    expiresAt?: string,
  ): Observable<ClubInviteCode> {
    return this.http
      .post<ClubInviteCode>(`${this.apiUrl}/${clubId}/invite-codes`, {
        clubGroupId: clubGroupId || null,
        maxUses,
        expiresAt: expiresAt || null,
      })
      .pipe(tap(() => this.loadInviteCodes(clubId)));
  }

  deactivateInviteCode(clubId: string, codeId: string): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/${clubId}/invite-codes/${codeId}`)
      .pipe(tap(() => this.loadInviteCodes(clubId)));
  }

  /** Errors are silent: the join page and dialog show them in place, a toast would repeat them. */
  redeemClubInviteCode(code: string): Observable<ClubMembership> {
    return this.http
      .post<ClubMembership>(
        `${this.apiUrl}/redeem-invite`,
        { code },
        {
          context: new HttpContext().set(SILENT_ERRORS, true),
        },
      )
      .pipe(tap(() => this.crud.loadUserClubs()));
  }

  reset(): void {
    this.inviteCodes.reset();
  }
}
