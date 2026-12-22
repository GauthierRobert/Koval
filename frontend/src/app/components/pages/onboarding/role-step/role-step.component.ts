import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { OnboardingRole, THRESHOLD_KEYS, THRESHOLD_SPECS, ThresholdKey } from '../onboarding.model';

interface RoleOption {
  role: OnboardingRole;
  icon: UiIconName;
  key: string;
}

/** Athlete or coach, as two large radio cards, then the sports they train. */
@Component({
  selector: 'app-role-step',
  standalone: true,
  imports: [TranslatePipe, IconComponent, SportIconComponent],
  template: `
    <div class="roles" role="radiogroup" [attr.aria-label]="'ONBOARDING.ROLE_LABEL' | translate">
      @for (opt of options; track opt.role) {
        <button
          type="button"
          role="radio"
          class="role-card"
          [class.active]="role() === opt.role"
          [attr.aria-checked]="role() === opt.role"
          (click)="roleChange.emit(opt.role)"
        >
          <span class="role-icon" aria-hidden="true">
            <svg [appIcon]="opt.icon" width="22" height="22" stroke-width="2"></svg>
          </span>
          <span class="role-text">
            <span class="role-name">{{ opt.key + '_TITLE' | translate }}</span>
            <span class="role-desc">{{ opt.key + '_DESC' | translate }}</span>
          </span>
          <span class="role-radio" aria-hidden="true"></span>
        </button>
      }
    </div>

    <fieldset class="sports" aria-describedby="onboarding-sports-hint">
      <legend class="sports__title">
        {{
          (role() === 'COACH' ? 'ONBOARDING.SPORTS_TITLE_COACH' : 'ONBOARDING.SPORTS_TITLE')
            | translate
        }}
      </legend>
      <div class="sports__row">
        @for (s of sportOptions; track s.key) {
          <button
            type="button"
            class="sport"
            [attr.aria-pressed]="sports().has(s.key)"
            (click)="toggleSport.emit(s.key)"
          >
            <app-sport-icon [sport]="s.sport" [size]="22" />
            {{ 'SPORT.' + s.sport | translate }}
          </button>
        }
      </div>
      @if (showErrors() && role() === 'ATHLETE' && sports().size === 0) {
        <p id="onboarding-sports-hint" class="sports__hint is-error" role="alert">
          {{ 'ONBOARDING.SPORTS_REQUIRED' | translate }}
        </p>
      } @else {
        <p id="onboarding-sports-hint" class="sports__hint">
          {{
            (role() === 'COACH' ? 'ONBOARDING.SPORTS_HINT_COACH' : 'ONBOARDING.SPORTS_HINT')
              | translate
          }}
        </p>
      }
    </fieldset>
  `,
  styleUrl: './role-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleStepComponent {
  readonly role = input.required<OnboardingRole>();
  readonly sports = input<ReadonlySet<ThresholdKey>>(new Set());
  /** Set once the person tried to continue: an athlete must choose a sport. */
  readonly showErrors = input(false);
  readonly roleChange = output<OnboardingRole>();
  readonly toggleSport = output<ThresholdKey>();

  readonly sportOptions = THRESHOLD_KEYS.map((key) => THRESHOLD_SPECS[key]);

  readonly options: RoleOption[] = [
    { role: 'ATHLETE', icon: 'user', key: 'ONBOARDING.ROLE_ATHLETE' },
    { role: 'COACH', icon: 'users', key: 'ONBOARDING.ROLE_COACH' },
  ];
}
