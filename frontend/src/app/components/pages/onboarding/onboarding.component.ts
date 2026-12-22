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
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage, isServerDown } from '../../../utils/failure-message.util';
import { User } from '../../../models/user.model';
import { navigateAfterLogin } from '../../../utils/post-login-navigation';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { IconComponent } from '../../shared/icon/icon.component';
import { FinishStepComponent } from './finish-step/finish-step.component';
import {
  isInRange,
  OnboardingRole,
  stepsFor,
  THRESHOLD_KEYS,
  THRESHOLD_SPECS,
  ThresholdKey,
  ThresholdValues,
} from './onboarding.model';
import { RoleStepComponent } from './role-step/role-step.component';
import { ThresholdStepComponent } from './threshold-step/threshold-step.component';

/**
 * First-run wizard: role and sports, then the threshold of each chosen sport (bike FTP, run
 * threshold pace, swim CSS), then a review with the optional body weight and the terms. Each
 * threshold step offers an estimate for those who do not know the value. The API requires the
 * three thresholds of an athlete: the sports they did not choose get a beginner's value, and the
 * review says so. Coaches choose sports only if they train themselves, and may skip a threshold.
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
    KeepFocusDirective,
  ],
  templateUrl: './onboarding.component.html',
  styleUrl: './onboarding.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingComponent {
  private readonly translate = inject(TranslateService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ErrorToastService);
  private readonly injector = inject(Injector);
  private readonly form = viewChild<ElementRef<HTMLElement>>('form');
  private readonly stepTitle = viewChild<ElementRef<HTMLElement>>('stepTitle');

  private readonly user = this.authService.currentUser;

  /** The sports the person trains; those of an existing account are the ones it has values for. */
  readonly sports = signal<ReadonlySet<ThresholdKey>>(
    new Set(THRESHOLD_KEYS.filter((k) => !!this.user?.[k])),
  );
  readonly steps = computed(() => stepsFor(this.sports()));
  readonly stepIndex = signal(0);
  readonly step = computed(() => this.steps()[this.stepIndex()]);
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
    if (step === 'role') return this.isCoach() || this.sports().size > 0;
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

  toggleSport(key: ThresholdKey): void {
    this.sports.update((sports) => {
      const next = new Set(sports);
      if (!next.delete(key)) next.add(key);
      return next;
    });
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

  next(): void {
    if (this.saving()) return;
    if (!this.canContinue()) {
      this.showProblems();
      return;
    }
    if (this.step() === 'finish') {
      this.submit();
      return;
    }
    if (this.returnToFinish()) {
      this.returnToFinish.set(false);
      this.goTo(this.steps().indexOf('finish'));
      return;
    }
    this.goTo(this.stepIndex() + 1);
  }

  /** Says what is missing and goes to the field, wherever the page is scrolled to. */
  private showProblems(): void {
    this.attempted.set(true);
    afterNextRender(
      () =>
        this.form()
          ?.nativeElement.querySelector<HTMLElement>('.ob-body [aria-invalid="true"]')
          ?.focus(),
      { injector: this.injector },
    );
  }

  back(): void {
    this.returnToFinish.set(false);
    if (this.stepIndex() > 0) this.goTo(this.stepIndex() - 1);
  }

  editThreshold(key: ThresholdKey): void {
    this.returnToFinish.set(true);
    this.goTo(this.steps().indexOf(key));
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
    const missing = THRESHOLD_KEYS.find((k) => this.sports().has(k) && !this.thresholdOk(k));
    if (missing) {
      this.goTo(this.steps().indexOf(missing));
      this.attempted.set(true);
      return;
    }
    const values = this.values();
    const valid = (key: ThresholdKey) => {
      if (isInRange(THRESHOLD_SPECS[key], values[key])) return values[key]!;
      return this.isCoach() ? undefined : THRESHOLD_SPECS[key].presets.BEGINNER;
    };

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
        error: (error: unknown) => {
          this.saving.set(false);
          const reason = failureMessage(error, this.translate);
          this.toasts.dismissMessage(reason);
          this.error.set(
            isServerDown(error) ? this.translate.instant('ONBOARDING.ERROR_SAVE_FAILED') : reason,
          );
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
