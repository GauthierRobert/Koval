import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubDetail, ClubService } from '../../../../services/club.service';

import { IconComponent } from '../../../shared/icon/icon.component';

type JoinState = 'loading' | 'success' | 'already_member' | 'error';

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
  private destroyRef = inject(DestroyRef);

  readonly state = signal<JoinState>('loading');
  readonly errorMessage = signal('');
  readonly club = signal<ClubDetail | null>(null);
  readonly code = this.route.snapshot.paramMap.get('code') ?? '';
  private clubId = '';

  ngOnInit(): void {
    if (!this.code) {
      this.fail('CLUB_JOIN.ERROR_NO_CODE');
      return;
    }

    this.clubService.redeemClubInviteCode(this.code).subscribe({
      next: (membership) => {
        this.clubId = membership.clubId;
        this.state.set('success');
        this.clubService.getClubDetail(this.clubId).subscribe((c) => this.club.set(c));
        const timer = setTimeout(() => this.goToClub(), 1800);
        this.destroyRef.onDestroy(() => clearTimeout(timer));
      },
      error: (err) => {
        const msg = err?.error?.message || err?.error || '';
        if (typeof msg === 'string' && msg.toLowerCase().includes('already')) {
          this.state.set('already_member');
        } else {
          this.fail(typeof msg === 'string' && msg ? msg : 'CLUB_JOIN.ERROR_GENERIC');
        }
      },
    });
  }

  goToClub(): void {
    if (this.clubId) this.router.navigate(['/clubs', this.clubId]);
  }

  private fail(message: string): void {
    this.errorMessage.set(message);
    this.state.set('error');
  }
}
