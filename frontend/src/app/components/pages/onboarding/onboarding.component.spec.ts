import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../services/auth.service';
import { OnboardingComponent } from './onboarding.component';
import { THRESHOLD_SPECS } from './onboarding.model';

describe('OnboardingComponent', () => {
  const router = { navigate: vi.fn(), navigateByUrl: vi.fn() };
  const completeOnboarding = vi.fn();

  function create(): OnboardingComponent {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: AuthService, useValue: { currentUser: null, completeOnboarding } },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
      ],
    });
    return TestBed.runInInjectionContext(() => new OnboardingComponent());
  }

  /** An athlete who does none of the three sports yet, up to the end. */
  function finish(component: OnboardingComponent): void {
    component.next();
    for (let i = 0; i < 3; i++) component.useStartingValue();
    component.cguAccepted.set(true);
    component.next();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    completeOnboarding.mockReturnValue(of({ token: 't', user: { needsOnboarding: false } }));
  });

  afterEach(() => localStorage.clear());

  it('gives a sport the athlete does not do a starting value, marked as estimated', () => {
    const component = create();
    component.next();
    component.useStartingValue();

    expect(component.values().ftp).toBe(THRESHOLD_SPECS.ftp.presets.BEGINNER);
    expect(component.estimated().has('ftp')).toBe(true);
    expect(component.step()).toBe('functionalThresholdPace');
  });

  it('drops the estimated mark once the athlete types a value', () => {
    const component = create();
    component.next();
    component.setValue(200, true);
    component.setValue(250);

    expect(component.values().ftp).toBe(250);
    expect(component.estimated().size).toBe(0);
  });

  it('goes home when nothing was pending', () => {
    finish(create());

    expect(completeOnboarding).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('goes back to the invite the person signed up for', () => {
    localStorage.setItem('post_login_redirect', '/join/ABC');
    finish(create());

    expect(router.navigateByUrl).toHaveBeenCalledWith('/join/ABC');
  });
});
