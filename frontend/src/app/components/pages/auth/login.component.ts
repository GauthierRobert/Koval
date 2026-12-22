import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, EMPTY, Observable, catchError, shareReplay, take, timeout } from 'rxjs';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { rememberOAuthState, withOAuthState } from '../../../utils/oauth-state';
import { cguUrl, privacyUrl } from '../../../utils/locale.util';
import { AuthService, LoginProvider } from '../../../services/auth.service';

interface LoginState {
  /** Provider whose sign-in page is being opened. */
  pending: LoginProvider | null;
  /** Why the last attempt failed: the server did not answer, or the provider step did not finish. */
  error: 'unreachable' | 'signin' | null;
}

/** What the visitor was doing when sign-in interrupted them, as a translation key. */
function pendingIntent(): string | null {
  if (localStorage.getItem('oauth_return_to')) return 'LOGIN.INTENT_ASSISTANT';
  const redirect = localStorage.getItem('post_login_redirect') ?? '';
  if (redirect.startsWith('/join/')) return 'LOGIN.INTENT_JOIN';
  if (redirect.startsWith('/clubs/join/')) return 'LOGIN.INTENT_CLUB';
  return null;
}

/**
 * Providers whose callback checks a client-issued `state` (see utils/oauth-state). The others
 * (Garmin) get their `state` from the backend, which the page stores instead.
 */
const CLIENT_STATE_PROVIDERS: ReadonlySet<LoginProvider> = new Set([
  'strava',
  'google',
  'polar',
  'nolio',
]);
// Sign-in with Nolio is hidden: there is no shared Nolio app. Users connect Nolio from
// Connected apps with their own API app instead.
const PROVIDERS: readonly LoginProvider[] = ['strava', 'google', 'polar', 'garmin'];
const URL_TIMEOUT_MS = 20_000;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [TranslatePipe, AsyncPipe, RouterLink, KeepFocusDirective],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent implements OnInit {
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  private readonly stateSubject = new BehaviorSubject<LoginState>({ pending: null, error: null });
  readonly state$ = this.stateSubject.asObservable();

  /** Said under the title, so an invite link does not look like it was lost. */
  intent: string | null = null;

  readonly termsUrl = cguUrl();
  readonly privacyUrl = privacyUrl();

  /** Sign-in URLs, fetched once in the background so a click redirects instantly. */
  private readonly urls = new Map<LoginProvider, Observable<string>>();

  ngOnInit(): void {
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo');
    if (returnTo) {
      localStorage.setItem('oauth_return_to', returnTo);
    }
    this.intent = pendingIntent();
    const error = this.route.snapshot.queryParamMap.get('error');
    if (error !== null) {
      this.stateSubject.next({
        pending: null,
        error: error === 'unreachable' ? 'unreachable' : 'signin',
      });
    }

    for (const provider of PROVIDERS) {
      // shareReplay resets on error, so a failed prefetch is retried on click.
      const url$ = this.authService.getLoginUrl(provider).pipe(shareReplay(1));
      this.urls.set(provider, url$);
      url$
        .pipe(
          catchError(() => EMPTY),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe();
    }
  }

  /** Coming back with the browser's back button restores the page from the bfcache. */
  @HostListener('window:pageshow', ['$event'])
  onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) {
      this.stateSubject.next({ pending: null, error: null });
    }
  }

  signIn(provider: LoginProvider): void {
    if (this.stateSubject.value.pending) return;
    const url$ = this.urls.get(provider);
    if (!url$) return;

    this.stateSubject.next({ pending: provider, error: null });
    url$.pipe(take(1), timeout(URL_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (url) => {
        // Keep the spinner on while the browser leaves the page.
        window.location.assign(
          CLIENT_STATE_PROVIDERS.has(provider)
            ? withOAuthState(url, 'login')
            : rememberOAuthState(url),
        );
      },
      error: () => this.stateSubject.next({ pending: null, error: 'unreachable' }),
    });
  }
}
