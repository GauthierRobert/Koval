import { Router } from '@angular/router';

/**
 * Back to the sign-in page, which says the sign-in did not finish. The provider's own message is
 * not passed on: a text taken from the URL must never be shown as if Koval had written it.
 */
export function signInFailed(router: Router): void {
  router.navigate(['/login'], { queryParams: { error: 'signin' } });
}
