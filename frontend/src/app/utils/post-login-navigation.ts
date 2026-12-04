import { Router } from '@angular/router';
import { User } from '../models/user.model';

/**
 * Where to go once a provider sign-in succeeded: onboarding for new accounts, then a pending
 * same-origin `returnTo` (MCP consent page), then a saved in-app redirect, else home.
 */
export function navigateAfterLogin(router: Router, user: User): void {
  if (user.needsOnboarding) {
    router.navigate(['/onboarding']);
    return;
  }

  const returnTo = sameOriginUrl(localStorage.getItem('oauth_return_to'));
  localStorage.removeItem('oauth_return_to');
  if (returnTo) {
    // The JWT stays in localStorage (read by the consent page); never put it
    // in a URL, and never follow a returnTo pointing at another origin.
    window.location.href = returnTo;
    return;
  }

  const postLoginRedirect = localStorage.getItem('post_login_redirect');
  if (postLoginRedirect) {
    localStorage.removeItem('post_login_redirect');
    router.navigateByUrl(postLoginRedirect);
    return;
  }

  router.navigate(['/']);
}

/** Returns `raw` as an absolute URL only when it points at this app's own origin. */
export function sameOriginUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}
