import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router, TitleStrategy } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, beforeEach } from 'vitest';

import { KovalTitleStrategy } from './koval-title-strategy';

@Component({ template: '' })
class BlankComponent {}

describe('KovalTitleStrategy', () => {
  let router: Router;
  let title: Title;
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([
          { path: '', component: BlankComponent },
          { path: 'privacy', component: BlankComponent, title: 'PRIVACY_PAGE.TITLE' },
          { path: 'pmc', component: BlankComponent },
          { path: 'unlabelled', component: BlankComponent },
          {
            path: 'analytics',
            children: [{ path: 'power', component: BlankComponent }],
          },
        ]),
        { provide: TitleStrategy, useExisting: KovalTitleStrategy },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      PRIVACY_PAGE: { TITLE: 'Privacy policy' },
      NAV: { PMC: 'Form', POWER: 'Power' },
    });
    translate.setTranslation('fr', {
      PRIVACY_PAGE: { TITLE: 'Politique de confidentialité' },
      NAV: { PMC: 'Forme', POWER: 'Puissance' },
    });
    translate.use('en');
    router = TestBed.inject(Router);
    title = TestBed.inject(Title);
  });

  it('translates the route title key', async () => {
    await router.navigateByUrl('/privacy');
    expect(title.getTitle()).toBe('Privacy policy — Koval');
  });

  it('falls back to the nav label declared for the route path', async () => {
    await router.navigateByUrl('/pmc');
    expect(title.getTitle()).toBe('Form — Koval');
    await router.navigateByUrl('/analytics/power');
    expect(title.getTitle()).toBe('Power — Koval');
  });

  it('uses the bare app name when there is no label', async () => {
    await router.navigateByUrl('/unlabelled');
    expect(title.getTitle()).toBe('Koval');
    await router.navigateByUrl('/');
    expect(title.getTitle()).toBe('Koval');
  });

  it('re-translates the current title when the language changes', async () => {
    await router.navigateByUrl('/pmc');
    translate.use('fr');
    expect(title.getTitle()).toBe('Forme — Koval');
  });
});
