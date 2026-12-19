import { Router, Routes } from '@angular/router';
import { inject } from '@angular/core';
import { authGuard } from './guards/auth.guard';
import { coachGuard } from './guards/coach.guard';
import { confirmLeaveGuard } from './guards/confirm-leave.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./components/pages/showcase/showcase.component').then((m) => m.ShowcaseComponent),
    pathMatch: 'full',
    canActivate: [
      () => {
        const router = inject(Router);
        if (typeof localStorage !== 'undefined' && localStorage.getItem('token')) {
          return router.createUrlTree(['/dashboard']);
        }
        return true;
      },
    ],
  },
  {
    // Public privacy policy: the stable URL given to third-party providers.
    path: 'privacy',
    loadComponent: () =>
      import('./components/pages/privacy-policy/privacy-policy.component').then(
        (m) => m.PrivacyPolicyComponent,
      ),
    title: 'PRIVACY_PAGE.TITLE',
  },
  { path: 'privacy-policy', redirectTo: '/privacy', pathMatch: 'full' },
  {
    path: 'discover',
    loadComponent: () =>
      import('./components/pages/showcase/showcase.component').then((m) => m.ShowcaseComponent),
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./components/pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
    canActivate: [authGuard],
  },
  {
    path: 'context',
    loadComponent: () =>
      import('./components/pages/context-page/context-page.component').then(
        (m) => m.ContextPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'trainings',
    loadComponent: () =>
      import('./components/pages/workout-selection/workout-selection.component').then(
        (m) => m.WorkoutSelectionComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'trainings/new',
    title: 'BUILDER.CREATE_TITLE',
    loadComponent: () =>
      import('./components/pages/workout-builder/workout-builder.component').then(
        (m) => m.WorkoutBuilderComponent,
      ),
    canActivate: [authGuard],

    canDeactivate: [confirmLeaveGuard],
  },
  {
    path: 'trainings/:id/edit',
    title: 'BUILDER.EDIT_TITLE',
    loadComponent: () =>
      import('./components/pages/workout-builder/workout-builder.component').then(
        (m) => m.WorkoutBuilderComponent,
      ),
    canActivate: [authGuard],

    canDeactivate: [confirmLeaveGuard],
  },
  {
    path: 'trainings/:id',
    title: 'NAV.WORKOUTS',
    loadComponent: () =>
      import('./components/pages/workout-selection/workout-selection.component').then(
        (m) => m.WorkoutSelectionComponent,
      ),
    canActivate: [authGuard],
  },
  // Legacy redirects — keep for one release so old bookmarks still resolve.
  { path: 'builder', redirectTo: '/trainings/new', pathMatch: 'full' },
  {
    path: 'builder/:id',
    redirectTo: ({ params }) => `/trainings/${params['id']}/edit`,
  },
  {
    path: 'active-session',
    loadComponent: () =>
      import('./components/pages/live-session/live-dashboard.component').then(
        (m) => m.LiveDashboardComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'history',
    loadComponent: () =>
      import('./components/pages/workout-history/workout-history.component').then(
        (m) => m.WorkoutHistoryComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'history/:sessionId',
    title: 'NAV.HISTORY',
    loadComponent: () =>
      import('./components/pages/workout-history/workout-history.component').then(
        (m) => m.WorkoutHistoryComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'calendar',
    loadComponent: () =>
      import('./components/pages/calendar/calendar.component').then((m) => m.CalendarComponent),
    canActivate: [authGuard],
  },
  {
    path: 'coach',
    loadComponent: () =>
      import('./components/pages/coach-dashboard/coach-dashboard.component').then(
        (m) => m.CoachDashboardComponent,
      ),
    canActivate: [authGuard, coachGuard],
  },
  {
    path: 'coach-context',
    loadComponent: () =>
      import('./components/pages/coach-context-page/coach-context-page.component').then(
        (m) => m.CoachContextPageComponent,
      ),
    canActivate: [authGuard, coachGuard],
  },
  {
    path: 'zones',
    loadComponent: () =>
      import('./components/pages/zone-manager/zone-manager.component').then(
        (m) => m.ZoneManagerComponent,
      ),
    canActivate: [authGuard, coachGuard],
  },
  {
    path: 'chat',
    loadComponent: () =>
      import('./components/pages/ai-chat-page/ai-chat-page.component').then(
        (m) => m.AIChatPageComponent,
      ),
    canActivate: [authGuard, coachGuard],
  },
  // Legacy redirect — old `/analysis/:sessionId` URLs go to `/history/:sessionId`.
  {
    path: 'analysis/:sessionId',
    redirectTo: ({ params }) => `/history/${params['sessionId']}`,
  },
  {
    path: 'sessions/compare',
    title: 'SESSION_COMPARE.PAGE_TITLE',
    loadComponent: () =>
      import('./components/pages/session-comparison/session-comparison.page').then(
        (m) => m.SessionComparisonPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'pmc',
    loadComponent: () =>
      import('./components/pages/pmc-page/pmc-page.component').then((m) => m.PmcPageComponent),
    canActivate: [authGuard],
  },
  {
    path: 'analytics',
    redirectTo: 'analytics/power',
    pathMatch: 'full',
  },
  {
    path: 'analytics/power',
    loadComponent: () =>
      import('./components/pages/analytics/power-page/power-page.component').then(
        (m) => m.PowerPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'analytics/running',
    loadComponent: () =>
      import('./components/pages/analytics/running-page/running-page.component').then(
        (m) => m.RunningPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'analytics/explorer',
    loadComponent: () =>
      import('./components/pages/analytics/explorer-page/explorer-page.component').then(
        (m) => m.ExplorerPageComponent,
      ),
    canActivate: [authGuard],
  },
  // Power curve and records were merged into the Power page.
  { path: 'analytics/power-curve', redirectTo: 'analytics/power', pathMatch: 'full' },
  { path: 'analytics/records', redirectTo: 'analytics/power', pathMatch: 'full' },
  {
    path: 'thresholds',
    loadComponent: () =>
      import('./components/pages/thresholds-page/thresholds-page.component').then(
        (m) => m.ThresholdsPageComponent,
      ),
    canActivate: [authGuard],
  },
  // Reference values and physiology were merged into Thresholds & zones.
  { path: 'analytics/reference-values', redirectTo: 'thresholds', pathMatch: 'full' },
  { path: 'physiology', redirectTo: 'thresholds', pathMatch: 'full' },
  // Volume is now a section of the Form page.
  {
    path: 'analytics/volume',
    redirectTo: () => inject(Router).createUrlTree(['/pmc'], { fragment: 'volume' }),
    pathMatch: 'full',
  },
  {
    path: 'groups',
    loadComponent: () =>
      import('./components/pages/group-management/group-management.component').then(
        (m) => m.GroupManagementComponent,
      ),
    canActivate: [authGuard, coachGuard],
  },
  {
    path: 'goals',
    loadComponent: () =>
      import('./components/pages/goals-page/goals-page.component').then(
        (m) => m.GoalsPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'races',
    loadComponent: () =>
      import('./components/pages/races-page/races-page.component').then(
        (m) => m.RacesPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'races/:id/briefing',
    title: 'NAV.RACES',
    loadComponent: () =>
      import('./components/pages/race-briefing/race-briefing.component').then(
        (m) => m.RaceBriefingComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'pacing',
    loadComponent: () =>
      import('./components/pages/pacing/pacing-page.component').then((m) => m.PacingPageComponent),
    canActivate: [authGuard],
  },
  {
    path: 'plans',
    loadComponent: () =>
      import('./components/pages/plans/plan-list-page/plan-list-page.component').then(
        (m) => m.PlanListPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'plans/:id',
    title: 'NAV.PLANS',
    loadComponent: () =>
      import('./components/pages/plans/plan-detail-page/plan-detail-page.component').then(
        (m) => m.PlanDetailPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'onboarding',
    loadComponent: () =>
      import('./components/pages/onboarding/onboarding.component').then(
        (m) => m.OnboardingComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'oauth-clients',
    loadComponent: () =>
      import('./components/pages/oauth-clients/oauth-clients.component').then(
        (m) => m.OAuthClientsComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'clubs',
    loadComponent: () =>
      import('./components/pages/clubs/clubs-list-page/clubs-list-page.component').then(
        (m) => m.ClubsListPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'join/:code',
    loadComponent: () =>
      import('./components/pages/join-page/join-page.component').then((m) => m.JoinPageComponent),
    canActivate: [authGuard],
  },
  {
    path: 'clubs/join/:code',
    loadComponent: () =>
      import('./components/pages/clubs/club-join-page/club-join-page.component').then(
        (m) => m.ClubJoinPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'clubs/:id',
    pathMatch: 'full',
    redirectTo: ({ params }) => `/clubs/${params['id']}/sessions`,
  },
  {
    path: 'clubs/:id/:tab',
    title: 'NAV.CLUBS',
    loadComponent: () =>
      import('./components/pages/clubs/club-detail-page/club-detail-page.component').then(
        (m) => m.ClubDetailPageComponent,
      ),
    canActivate: [authGuard],
  },
  {
    path: 'login',
    loadComponent: () =>
      import('./components/pages/auth/login.component').then((m) => m.LoginComponent),
    canActivate: [
      () => {
        const router = inject(Router);
        if (typeof localStorage !== 'undefined' && localStorage.getItem('token')) {
          return router.createUrlTree(['/dashboard']);
        }
        return true;
      },
    ],
  },
  {
    // MCP OAuth 2.1 consent screen. No guards: the component handles both the logged-in
    // (show consent) and logged-out (route through /login then return here) cases. A
    // logged-in→dashboard guard here would break the connect flow.
    path: 'oauth/authorize',
    loadComponent: () =>
      import('./components/pages/auth/oauth-consent/oauth-consent.component').then(
        (m) => m.OauthConsentComponent,
      ),
  },
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('./components/pages/auth/auth-callback.component').then(
        (m) => m.AuthCallbackComponent,
      ),
  },
  {
    path: 'auth/google/callback',
    loadComponent: () =>
      import('./components/pages/auth/auth-callback.component').then(
        (m) => m.AuthCallbackComponent,
      ),
  },
  // Provider callbacks serve both sign-in (no session yet: no authGuard) and account linking
  // (the opener's session; the backend checks the signed state).
  {
    path: 'auth/polar/callback',
    loadComponent: () =>
      import('./components/pages/auth/polar-callback.component').then(
        (m) => m.PolarCallbackComponent,
      ),
  },
  {
    path: 'auth/nolio/callback',
    loadComponent: () =>
      import('./components/pages/auth/nolio-callback.component').then(
        (m) => m.NolioCallbackComponent,
      ),
  },
  // Garmin, COROS and Wahoo callbacks only link an account to the signed-in user (popup from the
  // connected-apps modal); the backend checks the signed state.
  {
    path: 'auth/garmin/callback',
    loadComponent: () =>
      import('./components/pages/auth/garmin-callback.component').then(
        (m) => m.GarminCallbackComponent,
      ),
  },
  {
    path: 'auth/coros/callback',
    loadComponent: () =>
      import('./components/pages/auth/coros-callback.component').then(
        (m) => m.CorosCallbackComponent,
      ),
  },
  {
    path: 'auth/wahoo/callback',
    loadComponent: () =>
      import('./components/pages/auth/wahoo-callback.component').then(
        (m) => m.WahooCallbackComponent,
      ),
  },
  {
    path: 'auth/suunto/callback',
    loadComponent: () =>
      import('./components/pages/auth/suunto-callback.component').then(
        (m) => m.SuuntoCallbackComponent,
      ),
  },
  { path: '**', redirectTo: '/dashboard' },
];
