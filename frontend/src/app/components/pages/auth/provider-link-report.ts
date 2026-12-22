import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';

const TOAST_MS = 10_000;

/**
 * Says how linking an account ended. Normally the callback page is a popup: it tells the settings
 * window (`ACCOUNT_LINKED`) and closes. On phones the provider often comes back in a tab that lost
 * its opener: that tab goes to the home page and says it there.
 */
@Injectable({ providedIn: 'root' })
export class ProviderLinkReport {
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);

  linked(provider: string): void {
    if (this.tellOpener({ success: true, provider })) return;
    this.sayHere(this.translate.instant('AUTH_CALLBACK.LINKED', { provider }), 'success');
  }

  /**
   * The provider sent no code: refused or cancelled there. Its own text comes from the address,
   * so it is never shown as if Koval had written it.
   */
  cancelled(provider: string): void {
    this.fail(this.translate.instant('AUTH_CALLBACK.LINK_CANCELLED', { provider }));
  }

  failed(provider: string, error: unknown): void {
    const reason = failureMessage(error, this.translate);
    this.toasts.dismissMessage(reason);
    this.fail(this.translate.instant('AUTH_CALLBACK.LINK_FAILED', { provider, reason }));
  }

  private fail(message: string): void {
    if (this.tellOpener({ success: false, error: message })) return;
    this.sayHere(message, 'error');
  }

  private tellOpener(result: { success: boolean; provider?: string; error?: string }): boolean {
    const opener = window.opener as Window | null;
    if (!opener) return false;
    opener.postMessage({ type: 'ACCOUNT_LINKED', ...result }, window.location.origin);
    window.close();
    return true;
  }

  private sayHere(message: string, severity: 'success' | 'error'): void {
    void this.router.navigate(['/']);
    this.toasts.show(message, severity, TOAST_MS);
  }
}
