import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../services/auth.service';
import { User } from '../../../models/user.model';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { IconComponent } from '../../shared/icon/icon.component';
import { FinishStepComponent } from './finish-step/finish-step.component';
import {
  isInRange,
  OnboardingRole,
  STEPS,
  THRESHOLD_SPECS,
  ThresholdKey,
  ThresholdValues,
} from './onboarding.model';
import { RoleStepComponent } from './role-step/role-step.component';
import { ThresholdStepComponent } from './threshold-step/threshold-step.component';

/**
 * First-run wizard: role, then the three training thresholds (bike FTP, run threshold pace,
 * swim CSS), then a review with the optional body weight and the terms. Athletes cannot finish
 * without the three thresholds (the API requires them): each step offers an estimate when they do
 * not know the value, and a starting value in one tap for a sport they do not do. Coaches may
 * skip them.
 */
@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [
    TranslatePipe,
    IconComponent,
    RoleStepComponent,
    ThresholdStepComponent,
    FinishStepComponent,
  ],
  templateUrl: './onboarding.component.html',
  styleUrl: './onboarding.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingComponent {
  private readonly translate = inject(TranslateService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly stepTitle = viewChild<ElementRef<HTMLElement>>('stepTitle');

  private readonly user = this.authService.currentUser;

  readonly steps = STEPS;
  readonly stepIndex = signal(0);
  readonly step = computed(() => STEPS[this.stepIndex()]);
  readonly spec = computed(() => {
    const step = this.step();
    return step === 'role' || step === 'finish' ? null : THRESHOLD_SPECS[step];
  });

  readonly role = signal<OnboardingRole>(this.user?.role === 'COACH' ? 'COACH' : 'ATHLETE');
  readonly values = signal<ThresholdValues>({
    ftp: this.user?.ftp || null,
    functionalThresholdPace: this.user?.functionalThresholdPace || null,
    criticalSwimSpeed: this.user?.criticalSwimSpeed || null,
  });
  /** Values that come from an estimate, said again in the summary. */
  readonly estimated = signal<ReadonlySet<ThresholdKey>>(new Set());
  readonly weightKg = signal<number | null>(this.user?.weightKg || null);
  readonly cguAccepted = signal(false);

  /** The user pressed Continue on an incomplete step: show what is missing. */
  readonly attempted = signal(false);
  /** Editing a value from the review step: Continue goes straight back there. */
  private readonly returnToFinish = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');

  readonly isCoach = computed(() => this.role() === 'COACH');
  readonly currentValue = computed(() => {
    const spec = this.spec();
    return spec ? this.values()[spec.key] : null;
  });

  readonly canContinue = computed(() => {
    const step = this.step();
    if (step === 'role') return true;
    if (step === 'finish') return this.cguAccepted() && !this.weightInvalid();
    return this.thresholdOk(step);
  });

  /** Label of the main button: a coach leaving a threshold empty skips it. */
  readonly primaryLabel = computed(() => {
    if (this.step() === 'finish') return 'ONBOARDING.BTN_GET_STARTED';
    if (this.spec() && this.isCoach() && this.currentValue() == null) return 'ONBOARDING.BTN_SKIP';
    if (this.returnToFinish()) return 'ONBOARDING.BTN_BACK_TO_SUMMARY';
    return 'ONBOARDING.BTN_CONTINUE';
  });

  private readonly weightInvalid = computed(() => {
    const w = this.weightKg();
    return w != null && (w < 30 || w > 200);
  });

  setRole(role: OnboardingRole): void {
    this.role.set(role);
  }

  setValue(value: number | null, estimated = false): void {
    const spec = this.spec();
    if (!spec) return;
    this.values.update((v) => ({ ...v, [spec.key]: value }));
    this.estimated.update((keys) => {
      const next = new Set(keys);
      if (estimated) next.add(spec.key);
      else next.delete(spec.key);
      return next;
    });
  }

  /** A sport the athlete does not do: a beginner's value, changed the day they start. */
  useStartingValue(): void {
    const spec = this.spec();
    if (!spec) return;
    this.setValue(spec.presets.BEGINNER, true);
    this.next();
  }

  next(): void {
    if (this.saving()) return;
    if (!this.canContinue()) {
      this.attempted.set(true);
      return;
    }
    if (this.step() === 'finish') {
      this.submit();
      return;
    }
    if (this.returnToFinish()) {
      this.returnToFinish.set(false);
      this.goTo(STEPS.indexOf('finish'));
      return;
    }
    this.goTo(this.stepIndex() + 1);
  }

  back(): void {
    this.returnToFinish.set(false);
    if (this.stepIndex() > 0) this.goTo(this.stepIndex() - 1);
  }

  editThreshold(key: ThresholdKey): void {
    this.returnToFinish.set(true);
    this.goTo(STEPS.indexOf(key));
  }

  private thresholdOk(key: ThresholdKey): boolean {
    const value = this.values()[key];
    if (this.isCoach() && value == null) return true;
    return isInRange(THRESHOLD_SPECS[key], value);
  }

  private goTo(index: number): void {
    this.stepIndex.set(index);
    this.attempted.set(false);
    this.error.set('');
    // Move focus to the new step's title so screen readers announce it and Tab starts there.
    afterNextRender(() => this.stepTitle()?.nativeElement.focus({ preventScroll: false }), {
      injector: this.injector,
    });
  }

  private submit(): void {
    // Safety net: an athlete never leaves with a missing threshold.
    const missing = (Object.keys(THRESHOLD_SPECS) as ThresholdKey[]).find(
      (k) => !this.thresholdOk(k),
    );
    if (missing) {
      this.goTo(STEPS.indexOf(missing));
      this.attempted.set(true);
      return;
    }
    const values = this.values();
    const valid = (key: ThresholdKey) =>
      isInRange(THRESHOLD_SPECS[key], values[key]) ? values[key]! : undefined;

    this.saving.set(true);
    this.error.set('');
    this.authService
      .completeOnboarding({
        role: this.role(),
        ftp: valid('ftp'),
        functionalThresholdPace: valid('functionalThresholdPace'),
        criticalSwimSpeed: valid('criticalSwimSpeed'),
        weightKg: this.weightKg() ?? undefined,
        cguAccepted: this.cguAccepted(),
      })
      .subscribe({
        next: ({ user }) => this.leave(user),
        error: () => {
          this.saving.set(false);
          this.error.set(this.translate.instant('ONBOARDING.ERROR_SAVE_FAILED'));
        },
      });
  }

  /** To what the person came for (an invite, connecting an assistant), else to their home. */
  private leave(user: User): void {
    const pending =
      localStorage.getItem('oauth_return_to') || localStorage.getItem('post_login_redirect');
    if (pending && !['/', '/dashboard', '/onboarding'].includes(pending))
      navigateAfterLogin(this.router, user);
    else this.router.navigate([this.isCoach() ? '/coach' : '/']);
  }
}
