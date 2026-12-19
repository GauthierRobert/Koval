import { HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs/operators';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // The Router is looked up only on a 401: requests can start while it is still being built
  // (the title strategy loads translations from its constructor), and injecting it here then
  // is a circular dependency (NG0200) that fails the request.
  const injector = inject(Injector);
  const token = localStorage.getItem('token');

  if (token) {
    req = req.clone({
      setHeaders: { Authorization: `Bearer ${token}` },
    });
  }

  return next(req).pipe(
    tap({
      error: (err) => {
        if (err.status === 401) {
          localStorage.removeItem('token');
          injector.get(Router).navigate(['/login']);
        }
      },
    }),
  );
};
