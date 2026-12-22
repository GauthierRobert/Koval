import { DOCUMENT, inject, Injectable, Injector } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter, map, pairwise, startWith, Subject, switchMap, of } from 'rxjs';
import { focusPageIfLost } from '../utils/return-focus.util';

const APP_NAME = 'Koval';

/**
 * The title of the browser tab, from the `title` of the route (a translation key): "Goals – Koval".
 * Without it every tab, history entry and bookmark has the same name.
 *
 * It also makes a page change noticeable without seeing it, as a real page load would: the new
 * title is announced, and the focus goes to the page when the link that had it is gone.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleService extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly injector = inject(Injector);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly document = inject(DOCUMENT);

  private readonly titleKey$ = new Subject<string | undefined>();
  /** Name of the current page without the app name. */
  private pageName = '';

  constructor() {
    super();
    // The translator is asked for at the first page: this service is created by the router, which
    // the interceptors of the request for the translations need themselves.
    this.titleKey$
      .pipe(switchMap((key) => (key ? this.injector.get(TranslateService).stream(key) : of(''))))
      .subscribe((name: string) => {
        this.pageName = name;
        this.title.setTitle(name ? `${name} – ${APP_NAME}` : APP_NAME);
      });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.titleKey$.next(this.buildTitle(snapshot));
  }

  /** Called once by the app; not in the constructor, which the router itself waits for. */
  followNavigation(router: Router): void {
    let announced = '';
    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
        startWith(''),
        pairwise(),
      )
      .subscribe(([from, to]) => {
        const first = from === '';
        if (from === to) return;
        // Once the new page is there and the old one gone, focus included.
        setTimeout(() => {
          const name = this.pageName;
          if (!first) {
            focusPageIfLost(this.document);
            // A tab of the same page (/clubs/1/feed, /clubs/1/members) is not a new page.
            if (name && name !== announced) void this.announcer.announce(name);
          }
          announced = name;
        });
      });
  }
}
