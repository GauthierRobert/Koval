import { Params } from '@angular/router';
import { Observable } from 'rxjs';
import { ProviderLinkReport } from './provider-link-report';

/**
 * Shared flow for account-linking callbacks (opened in a popup by the connected-apps modal):
 * completes the OAuth link with `code` + signed `state`, then reports how it ended.
 */
export function completeProviderLink(
  params: Params,
  report: ProviderLinkReport,
  provider: string,
  complete: (code: string, state: string) => Observable<unknown>,
): void {
  const code = params['code'];
  if (params['error'] || !code) {
    report.cancelled(provider);
    return;
  }
  complete(code, params['state'] ?? '').subscribe({
    next: () => report.linked(provider),
    error: (error: unknown) => report.failed(provider, error),
  });
}
