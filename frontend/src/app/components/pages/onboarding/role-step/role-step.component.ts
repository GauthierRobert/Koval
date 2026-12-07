import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { OnboardingRole } from '../onboarding.model';

interface RoleOption {
  role: OnboardingRole;
  icon: UiIconName;
  key: string;
}

/** Athlete or coach, as two large radio cards. */
@Component({
  selector: 'app-role-step',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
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
  `,
  styleUrl: './role-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleStepComponent {
  readonly role = input.required<OnboardingRole>();
  readonly roleChange = output<OnboardingRole>();

  readonly options: RoleOption[] = [
    { role: 'ATHLETE', icon: 'user', key: 'ONBOARDING.ROLE_ATHLETE' },
    { role: 'COACH', icon: 'users', key: 'ONBOARDING.ROLE_COACH' },
  ];
}
