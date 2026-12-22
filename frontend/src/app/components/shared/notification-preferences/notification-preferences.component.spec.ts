import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { AuthService } from '../../../services/auth.service';
import { NotificationPreferencesComponent } from './notification-preferences.component';

describe('NotificationPreferencesComponent', () => {
  const isCoach$ = new BehaviorSubject(false);
  const saved = { workoutReminder: true, planActivated: false };
  const url = (r: { url: string }) => r.url.endsWith('/api/notifications/preferences');
  let http: HttpTestingController;
  let component: NotificationPreferencesComponent;

  beforeEach(() => {
    isCoach$.next(false);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: AuthService, useValue: { isCoach$ } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    component = TestBed.runInInjectionContext(() => new NotificationPreferencesComponent());
    component.load();
  });

  it('shows no made-up values when the preferences cannot be loaded', () => {
    http.expectOne(url).flush(null, { status: 500, statusText: 'Error' });
    expect(component.prefs()).toBeNull();
    expect(component.failed()).toBe(true);
  });

  it('puts back only the switch whose save failed', () => {
    http.expectOne(url).flush(saved);
    component.toggle('workoutReminder', false);
    component.toggle('planActivated', true);
    const [first, second] = http.match(url);
    first.flush(null, { status: 500, statusText: 'Error' });
    second.flush({});
    expect(component.prefs()).toEqual({ workoutReminder: true, planActivated: true });
  });

  it('offers the coaching group to coaches only', () => {
    const titles = () => component.groups().map((g) => g.titleKey);
    expect(titles()).not.toContain('NOTIFICATIONS.GROUP_COACHING');
    isCoach$.next(true);
    expect(titles()).toContain('NOTIFICATIONS.GROUP_COACHING');
  });
});
