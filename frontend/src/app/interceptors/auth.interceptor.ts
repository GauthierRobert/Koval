import { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { tap } from 'rxjs/operators';
import { ErrorToastService } from '../services/error-toast.service';
import { failureMessage } from '../utils/failure-message.util';

/** Steps of a sign-in, which nobody comes back to (the consent page keeps its own way back). */
const NOT_A_PAGE = /^\/(login|auth|oauth)([/?#]|$)/;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const toasts = inject(ErrorToastService);
  const injector = inject(Injector);
  const token = localStorage.getItem('token');

  if (token) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(req).pipe(
    tap({
      error: (err) => {
        if (err.status !== 401) return;
        // Once: the other requests of the page fail the same way.
        if (localStorage.getItem('token')) {
          localStorage.removeItem('token');
          // Signing in again comes back here, as after opening a link while signed out.
          const page = router.currentNavigation()?.extractedUrl.toString() ?? router.url;
          if (page !== '/' && !NOT_A_PAGE.test(page)) {
            localStorage.setItem('post_login_redirect', page);
          }
          // Asked for lazily: loading the translations goes through this interceptor.
          toasts.show(failureMessage(err, injector.get(TranslateService)), 'info', 8000);
        }
        void router.navigate(['/login']);
      },
    }),
  );
};
