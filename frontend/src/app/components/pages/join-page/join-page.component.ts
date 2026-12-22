import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CoachService } from '../../../services/coach.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage, isServerDown } from '../../../utils/failure-message.util';

import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { IconComponent } from '../../shared/icon/icon.component';

type JoinState = 'confirm' | 'joining' | 'joined' | 'unreachable' | 'error';

/**
 * Landing page for a coach's invite link (`/join/:code`). Joining shares the athlete's training
 * with a coach or group, so the athlete confirms before the code is redeemed.
 */
@Component({
  selector: 'app-join-page',
  standalone: true,
  imports: [IconComponent, RouterLink, TranslatePipe, KeepFocusDirective],
  templateUrl: './join-page.component.html',
  styleUrls: ['../clubs/club-join-page/club-join-page.component.css', './join-page.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JoinPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly coachService = inject(CoachService);
  private readonly toasts = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);

  readonly code = this.route.snapshot.paramMap.get('code') ?? '';
  readonly state = signal<JoinState>(this.code ? 'confirm' : 'error');
  readonly joinedType = signal<'GROUP' | 'CLUB' | null>(null);
  readonly error = signal('');

  join(): void {
    this.state.set('joining');
    this.coachService.redeemInviteCode(this.code).subscribe({
      next: (res) => {
        this.joinedType.set(res.type === 'CLUB' ? 'CLUB' : 'GROUP');
        this.state.set('joined');
      },
      error: (err: HttpErrorResponse) => {
        // The card says why: take the error toast for the same failure away.
        const reason = failureMessage(err, this.translate);
        this.toasts.dismissMessage(reason);
        // The invite was not refused: the server did not answer, so it is worth another try.
        if (isServerDown(err)) {
          this.state.set('unreachable');
          return;
        }
        // "Expired", "used up"…: the exact reason when the server gave one.
        const known = reason !== failureMessage({ status: err.status }, this.translate);
        const text = (key: string) => this.translate.instant(key) as string;
        if (err.status === 404) this.error.set(text('JOIN.ERROR_INVALID'));
        else this.error.set(known ? reason : text('JOIN.ERROR_UNUSABLE'));
        this.state.set('error');
      },
    });
  }

  continue(): void {
    this.router.navigate([this.joinedType() === 'CLUB' ? '/clubs' : '/calendar']);
  }
}
