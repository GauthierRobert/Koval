import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { WorkoutProfileComponent } from './workout-profile/workout-profile.component';
import { ClaudeSectionComponent } from './claude-section/claude-section.component';
import { PlatformIndexComponent } from './platform-index/platform-index.component';

import { AuthService } from '../../../services/auth.service';
import { cguUrl, privacyUrl } from '../../../utils/locale.util';
import { IconComponent } from '../../shared/icon/icon.component';

/** Public landing page (`/` when signed out, and `/discover`). All copy lives under SHOWCASE.* */
@Component({
  selector: 'app-showcase',
  standalone: true,
  imports: [
    IconComponent,
    RouterLink,
    TranslatePipe,
    WorkoutProfileComponent,
    ClaudeSectionComponent,
    PlatformIndexComponent,
  ],
  templateUrl: './showcase.component.html',
  styleUrl: './showcase.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShowcaseComponent {
  /** `/discover` is also open to someone already signed in: they go back to the app. */
  readonly signedIn = inject(AuthService).isAuthenticated();
  readonly start = this.signedIn
    ? { link: '/dashboard', label: 'SHOWCASE.CTA_OPEN_APP' }
    : { link: '/login', label: 'SHOWCASE.CTA_GET_STARTED' };

  /** Current year for the footer copyright. */
  readonly year = new Date().getFullYear();

  readonly termsUrl = cguUrl();
  readonly privacyUrl = privacyUrl();

  readonly navLinks = [
    { href: '#platform', label: 'SHOWCASE.NAV_PLATFORM' },
    { href: '#claude', label: 'SHOWCASE.NAV_CLAUDE' },
    { href: '#workflow', label: 'SHOWCASE.NAV_WORKFLOW' },
    { href: '#fit', label: 'SHOWCASE.NAV_FIT' },
  ];

  /** Spec-sheet rows beside the hero lead. `literal` values are brand names and stay untranslated. */
  readonly spec = [
    { label: 'SHOWCASE.SPEC_SPORTS', value: 'SHOWCASE.SPORTS_LIST', literal: false },
    { label: 'SHOWCASE.SPEC_SIGNIN', value: 'Strava · Google · Polar · Garmin', literal: true },
    { label: 'SHOWCASE.SPEC_CLAUDE', value: 'SHOWCASE.SPEC_CLAUDE_VALUE', literal: false },
    { label: 'SHOWCASE.SPEC_APP', value: 'SHOWCASE.SPEC_APP_VALUE', literal: false },
  ];

  readonly steps = [
    {
      label: 'SHOWCASE.STEP_PLAN_LABEL',
      title: 'SHOWCASE.STEP_PLAN_TITLE',
      copy: 'SHOWCASE.STEP_PLAN_COPY',
    },
    {
      label: 'SHOWCASE.STEP_REVIEW_LABEL',
      title: 'SHOWCASE.STEP_REVIEW_TITLE',
      copy: 'SHOWCASE.STEP_REVIEW_COPY',
    },
    {
      label: 'SHOWCASE.STEP_RACE_LABEL',
      title: 'SHOWCASE.STEP_RACE_TITLE',
      copy: 'SHOWCASE.STEP_RACE_COPY',
    },
  ];

  readonly audiences = [
    { title: 'SHOWCASE.AUDIENCE_ATHLETES_TITLE', copy: 'SHOWCASE.AUDIENCE_ATHLETES_COPY' },
    { title: 'SHOWCASE.AUDIENCE_COACHES_TITLE', copy: 'SHOWCASE.AUDIENCE_COACHES_COPY' },
    { title: 'SHOWCASE.AUDIENCE_CLUBS_TITLE', copy: 'SHOWCASE.AUDIENCE_CLUBS_COPY' },
  ];
}
