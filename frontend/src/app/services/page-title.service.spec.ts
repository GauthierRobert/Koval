import { Component } from '@angular/core';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { PageTitleService } from './page-title.service';

@Component({ template: '', standalone: true })
class PageComponent {}

describe('PageTitleService', () => {
  const announce = vi.fn();
  let router: Router;
  let main: HTMLElement;

  const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
  const goTo = async (url: string) => {
    await router.navigateByUrl(url);
    await settled();
  };

  beforeEach(() => {
    announce.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'goals', title: 'NAV.GOALS', component: PageComponent },
          { path: 'clubs/:tab', title: 'NAV.CLUBS', component: PageComponent },
          { path: 'bare', component: PageComponent },
        ]),
        provideTranslateService(),
        { provide: TitleStrategy, useExisting: PageTitleService },
        { provide: LiveAnnouncer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { NAV: { GOALS: 'Goals', CLUBS: 'Clubs' } });
    translate.setTranslation('fr', { NAV: { GOALS: 'Objectifs', CLUBS: 'Clubs' } });
    translate.use('en');
    main = document.createElement('main');
    main.id = 'main-content';
    main.tabIndex = -1;
    document.body.append(main);
    router = TestBed.inject(Router);
    TestBed.inject(PageTitleService).followNavigation(router);
  });

  afterEach(() => main.remove());

  it('names the browser tab after the page, in the language of the app', async () => {
    const title = TestBed.inject(Title);
    await goTo('/goals');
    expect(title.getTitle()).toBe('Goals – Koval');
    TestBed.inject(TranslateService).use('fr');
    expect(title.getTitle()).toBe('Objectifs – Koval');
    await goTo('/bare');
    expect(title.getTitle()).toBe('Koval');
  });

  it('announces a new page and gives it a focus nobody has any more', async () => {
    await goTo('/goals');
    expect(announce).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(main);

    await goTo('/clubs/feed');
    expect(announce).toHaveBeenCalledExactlyOnceWith('Clubs');
    expect(document.activeElement).toBe(main);

    await goTo('/clubs/members');
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('leaves the focus on a control that is still there', async () => {
    const link = document.createElement('a');
    link.href = '#';
    main.before(link);
    await goTo('/goals');
    link.focus();
    await goTo('/clubs/feed');
    expect(document.activeElement).toBe(link);
    link.remove();
  });
});
