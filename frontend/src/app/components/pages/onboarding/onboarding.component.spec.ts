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

  /** A runner who knows their pace, up to the end. */
  function finish(component: OnboardingComponent): void {
    component.toggleSport('functionalThresholdPace');
    component.next();
    component.setValue(300);
    component.next();
    component.cguAccepted.set(true);
    component.next();
  }

  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    completeOnboarding.mockReturnValue(of({ token: 't', user: { needsOnboarding: false } }));
  });

  afterEach(() => localStorage.clear());

  it('asks only about the sports the athlete trains', () => {
    const component = create();
    component.toggleSport('functionalThresholdPace');

    expect(component.steps()).toEqual(['role', 'functionalThresholdPace', 'finish']);
  });

  it('gives the other sports a starting value, since the API needs the three', () => {
    finish(create());

    expect(completeOnboarding).toHaveBeenCalledWith(
      expect.objectContaining({
        functionalThresholdPace: 300,
        ftp: THRESHOLD_SPECS.ftp.presets.BEGINNER,
        criticalSwimSpeed: THRESHOLD_SPECS.criticalSwimSpeed.presets.BEGINNER,
      }),
    );
  });

  it('needs a sport from an athlete, not from a coach', () => {
    const component = create();
    component.next();
    expect(component.step()).toBe('role');
    expect(component.attempted()).toBe(true);

    component.setRole('COACH');
    component.next();
    expect(component.step()).toBe('finish');

    component.cguAccepted.set(true);
    component.next();
    expect(completeOnboarding).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'COACH', ftp: undefined }),
    );
  });

  it('drops the estimated mark once the athlete types a value', () => {
    const component = create();
    component.toggleSport('ftp');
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
