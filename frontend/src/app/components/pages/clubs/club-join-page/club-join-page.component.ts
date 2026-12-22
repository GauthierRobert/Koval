import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ClubDetail, ClubService } from '../../../../services/club.service';
import { failureMessage } from '../../../../utils/failure-message.util';
import { inviteFailureKey } from '../invite-failure.util';

import { IconComponent } from '../../../shared/icon/icon.component';

type JoinState = 'loading' | 'success' | 'refused' | 'unreachable';

/** Landing page of a club invite link (`/clubs/join/:code`): redeems the code, then opens the club. */
@Component({
  selector: 'app-club-join-page',
  standalone: true,
  imports: [IconComponent, RouterModule, TranslatePipe],
  templateUrl: './club-join-page.component.html',
  styleUrl: './club-join-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubJoinPageComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private clubService = inject(ClubService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  readonly state = signal<JoinState>('loading');
  /** Why the code was refused (a translation key), or why the server could not be asked. */
  readonly reason = signal('');
  readonly club = signal<ClubDetail | null>(null);
  readonly code = this.route.snapshot.paramMap.get('code') ?? '';
  private clubId = '';

  ngOnInit(): void {
    if (this.code) this.join();
    else this.refuse('CLUB_JOIN.ERROR_NO_CODE');
  }

  join(): void {
    this.state.set('loading');
    this.clubService.redeemClubInviteCode(this.code).subscribe({
      next: (membership) => {
        this.clubId = membership.clubId;
        this.state.set('success');
        // Only for its name and logo: the page says "You're in" without them.
        this.clubService
          .getClubDetail(this.clubId)
          .subscribe({ next: (c) => this.club.set(c), error: () => undefined });
        const timer = setTimeout(() => this.goToClub(), 1800);
        this.destroyRef.onDestroy(() => clearTimeout(timer));
      },
      error: (err: unknown) => {
        const key = inviteFailureKey(err);
        if (key) {
          this.refuse(key);
        } else {
          this.reason.set(failureMessage(err, this.translate));
          this.state.set('unreachable');
        }
      },
    });
  }

  goToClub(): void {
    if (this.clubId) this.router.navigate(['/clubs', this.clubId]);
  }

  private refuse(key: string): void {
    this.reason.set(key);
    this.state.set('refused');
  }
}
