import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of, Subject } from 'rxjs';
import { distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { ACCOUNT_ITEMS, NAV_ITEMS, PALETTE_ITEMS } from '../components/layout/app-nav/nav-config';

export const APP_TITLE = 'Koval';

const NAV_LABEL_BY_ROUTE: ReadonlyMap<string, string> = new Map(
  [...NAV_ITEMS, ...ACCOUNT_ITEMS, ...PALETTE_ITEMS].map((item) => [item.route, item.labelKey]),
);

/** Route config path of the deepest activated route, e.g. `/analytics/power` or `/plans/:id`. */
export function routeConfigPath(root: ActivatedRouteSnapshot): string {
  const segments: string[] = [];
  let node: ActivatedRouteSnapshot | null = root;
  while (node) {
    const path = node.routeConfig?.path;
    if (path) segments.push(path);
    node = node.firstChild;
  }
  return '/' + segments.join('/');
}

/**
 * Document title "<page> — Koval". A route's `title` is an i18n key; without one, the label
 * of the navigation destination declared for the same path in `nav-config.ts` is used.
 * Re-translated when the language changes.
 */
@Injectable({ providedIn: 'root' })
export class KovalTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly translate = inject(TranslateService);
  private readonly titleKey$ = new Subject<string | null>();

  constructor() {
    super();
    this.titleKey$
      .pipe(
        distinctUntilChanged(),
        switchMap((key) => this.titleFor(key)),
        takeUntilDestroyed(),
      )
      .subscribe((title) => this.title.setTitle(title));
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const key = this.buildTitle(snapshot) ?? NAV_LABEL_BY_ROUTE.get(routeConfigPath(snapshot.root));
    this.titleKey$.next(key ?? null);
  }

  private titleFor(key: string | null): Observable<string> {
    if (!key) return of(APP_TITLE);
    // stream() emits again on every language change.
    return this.translate
      .stream(key)
      .pipe(
        map((label: string) => (label && label !== key ? `${label} — ${APP_TITLE}` : APP_TITLE)),
      );
  }
}
