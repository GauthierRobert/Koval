import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { NolioSyncService } from '../../../services/nolio-sync.service';

/**
 * Landing page of the Nolio OAuth popup (NOLIO_REDIRECT_URI = <frontend>/auth/nolio/callback).
 * Hands code + signed state to the backend, then tells the opener window the result.
 */
@Component({
  selector: 'app-nolio-callback',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NolioCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private nolioSync = inject(NolioSyncService);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.route.queryParams.pipe(take(1)).subscribe((params) => {
      const code = params['code'];
      const state = params['state'];
      if (params['error'] || !code || !state) {
        this.notifyOpener(
          false,
          params['error_description'] ?? params['error'] ?? 'Nolio authorization was cancelled',
        );
        return;
      }
      this.nolioSync
        .completeOAuth(code, state)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => this.notifyOpener(true),
          error: (err) => this.notifyOpener(false, err?.error?.message ?? 'Nolio linking failed'),
        });
    });
  }

  private notifyOpener(success: boolean, message?: string): void {
    if (window.opener) {
      window.opener.postMessage(
        { type: 'ACCOUNT_LINKED', success, ...(message ? { error: message } : {}) },
        window.location.origin,
      );
      window.close();
    } else {
      this.router.navigate(['/'], { queryParams: success ? {} : { nolioError: message } });
    }
  }
}
