import { Params, Router } from '@angular/router';
import { Observable } from 'rxjs';

/**
 * Shared flow for link-only provider callbacks (opened in a popup by the connected-apps modal):
 * completes the OAuth link with `code` + signed `state`, then reports the outcome to the opener
 * with an `ACCOUNT_LINKED` message and closes the popup.
 */
export function completeProviderLink(
  params: Params,
  router: Router,
  provider: string,
  complete: (code: string, state: string) => Observable<unknown>,
): void {
  const code = params['code'];
  const error = params['error'];
  if (error || !code) {
    notifyOpener(router, false, error ?? `${provider} authorization was cancelled`);
    return;
  }
  complete(code, params['state'] ?? '').subscribe({
    next: () => notifyOpener(router, true),
    error: (err) =>
      notifyOpener(router, false, err?.error?.message ?? `${provider} linking failed`),
  });
}

function notifyOpener(router: Router, success: boolean, message?: string): void {
  if (window.opener) {
    window.opener.postMessage(
      { type: 'ACCOUNT_LINKED', success, ...(message ? { error: message } : {}) },
      window.location.origin,
    );
    window.close();
  } else {
    router.navigate(['/'], { queryParams: success ? {} : { linkError: message } });
  }
}
