import { Router } from '@angular/router';
import { isServerDown } from '../../../utils/failure-message.util';

/**
 * Back to the sign-in page, which says the sign-in did not finish; with the `failure` of Koval's
 * own request, also whether the server simply did not answer. The provider's own message is not
 * passed on: a text taken from the URL must never be shown as if Koval had written it.
 */
export function signInFailed(router: Router, failure?: unknown): void {
  const error = failure && isServerDown(failure) ? 'unreachable' : 'signin';
  router.navigate(['/login'], { queryParams: { error } });
}
