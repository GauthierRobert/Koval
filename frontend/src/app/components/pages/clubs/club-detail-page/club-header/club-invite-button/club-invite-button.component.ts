import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, map, take, takeUntil } from 'rxjs';
import { ClubService } from '../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { IconComponent } from '../../../../../shared/icon/icon.component';

/**
 * Shares the club-wide invite link. Loads the code itself, and stays in place when that fails:
 * a press then tries again instead of leaving the admin without a way to invite.
 */
@Component({
  selector: 'app-club-invite-button',
  standalone: true,
  imports: [AsyncPipe, IconComponent, TranslatePipe],
  templateUrl: './club-invite-button.component.html',
  styleUrl: './club-invite-button.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubInviteButtonComponent {
  private readonly clubService = inject(ClubService);
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);

  readonly clubId = input.required<string>();
  readonly clubName = input.required<string>();

  readonly code$ = this.clubService.inviteCodes$.pipe(
    map((codes) => codes.find((c) => c.active && !c.clubGroupId)?.code ?? null),
  );
  readonly failed$ = this.clubService.inviteCodesFailed$;
  readonly copied = signal(false);

  constructor() {
    toObservable(this.clubId)
      .pipe(takeUntilDestroyed())
      .subscribe((id) => this.clubService.loadInviteCodes(id));
  }

  /** Loads the code again, and says so when it still cannot be had. */
  retry(): void {
    this.clubService.loadInviteCodes(this.clubId());
    this.failed$
      .pipe(filter(Boolean), take(1), takeUntil(this.code$.pipe(filter(Boolean))))
      .subscribe(() =>
        this.toasts.show(this.translate.instant('CLUB_DETAIL.INVITE_FAILED'), 'error'),
      );
  }

  /** Phones open their share sheet; elsewhere the link goes to the clipboard. */
  async share(code: string): Promise<void> {
    const url = `${window.location.origin}/clubs/join/${code}`;
    const onTouch = window.matchMedia('(pointer: coarse)').matches;
    if (onTouch && typeof navigator.share === 'function') {
      await navigator.share({ title: this.clubName(), url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      this.toasts.show(this.translate.instant('CLUB_DETAIL.INVITE_NOT_COPIED', { code }), 'error');
      return;
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2000);
    this.toasts.show(this.translate.instant('CLUB_DETAIL.INVITE_COPIED_TOAST'), 'success', 3000);
  }
}
