import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-showcase',
  standalone: true,
  imports: [RouterLink, TranslateModule],
  templateUrl: './showcase.component.html',
  styleUrl: './showcase.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShowcaseComponent {
  private readonly router = inject(Router);

  /** Current year for the footer copyright. */
  readonly year = new Date().getFullYear();

  // All copy below is i18n keys under SHOWCASE.* (en.json / fr.json). Tool names, step numbers and
  // image paths are literal.
  readonly tickerItems = [
    'SHOWCASE.TICKER_WORKOUT_DESIGN',
    'SHOWCASE.TICKER_PLANS',
    'SHOWCASE.TICKER_OBJECTIVES',
    'SHOWCASE.TICKER_ANALYTICS',
    'SHOWCASE.TICKER_CLUB_SESSIONS',
    'SHOWCASE.TICKER_MCP',
    'SHOWCASE.TICKER_COACH',
    'SHOWCASE.TICKER_CALENDAR',
    'SHOWCASE.TICKER_RACE_BRIEFINGS',
    'SHOWCASE.TICKER_PMC',
  ];

  readonly mcpCapabilities = [
    {
      label: 'SHOWCASE.CAP_PLAN_LABEL',
      copy: 'SHOWCASE.CAP_PLAN_COPY',
      tools: ['createPlan', 'addDayToPlan', 'scheduleTraining', 'rescheduleWorkout'],
    },
    {
      label: 'SHOWCASE.CAP_DESIGN_LABEL',
      copy: 'SHOWCASE.CAP_DESIGN_COPY',
      tools: ['createTraining', 'cloneTraining', 'estimateTrainingMetrics', 'searchTrainings'],
    },
    {
      label: 'SHOWCASE.CAP_REVIEW_LABEL',
      copy: 'SHOWCASE.CAP_REVIEW_COPY',
      tools: ['getAthletePmc', 'getAthletePowerCurve', 'renderPmcReport', 'renderFriReport'],
    },
    {
      label: 'SHOWCASE.CAP_RACE_LABEL',
      copy: 'SHOWCASE.CAP_RACE_COPY',
      tools: ['searchRaces', 'createRace', 'createGoal', 'linkRaceToGoal'],
    },
    {
      label: 'SHOWCASE.CAP_COACH_LABEL',
      copy: 'SHOWCASE.CAP_COACH_COPY',
      tools: ['listAthletes', 'assignTraining', 'appendCoachNote', 'getAthleteSchedule'],
    },
    {
      label: 'SHOWCASE.CAP_CLUB_LABEL',
      copy: 'SHOWCASE.CAP_CLUB_COPY',
      tools: ['createClubSession', 'postClubAnnouncement', 'publishGazetteWithPdf'],
    },
  ];

  readonly mcpPrompts = [
    'SHOWCASE.PROMPT_SWEET_SPOT',
    'SHOWCASE.PROMPT_FORM',
    'SHOWCASE.PROMPT_SCHEDULE',
    'SHOWCASE.PROMPT_GAZETTE',
  ];

  /** Client names are brands and stay literal; `translate` marks the one generic entry. */
  readonly mcpClients = [
    { name: 'Claude Desktop', translate: false },
    { name: 'Claude.ai', translate: false },
    { name: 'Claude Code', translate: false },
    { name: 'SHOWCASE.MCP_CLIENT_ANY', translate: true },
  ];

  readonly mcpSetupSteps = [
    {
      step: '01',
      title: 'SHOWCASE.SETUP_ONBOARDING_TITLE',
      copy: 'SHOWCASE.SETUP_ONBOARDING_COPY',
      hint: 'SHOWCASE.SETUP_ONBOARDING_HINT',
    },
    {
      step: '02',
      title: 'SHOWCASE.SETUP_PROJECT_TITLE',
      copy: 'SHOWCASE.SETUP_PROJECT_COPY',
      hint: 'SHOWCASE.SETUP_PROJECT_HINT',
    },
  ];

  readonly mcpShots = [
    {
      shot: 'assets/showcase/claude.ia.1.png',
      step: '01',
      title: 'SHOWCASE.SHOT_HISTORY_TITLE',
      copy: 'SHOWCASE.SHOT_HISTORY_COPY',
      tag: 'searchRecentSessions · loadPlaybook',
    },
    {
      shot: 'assets/showcase/claude.ia.2.png',
      step: '02',
      title: 'SHOWCASE.SHOT_ADAPT_TITLE',
      copy: 'SHOWCASE.SHOT_ADAPT_COPY',
      tag: 'getAthleteSchedule · rescheduleWorkout',
    },
    {
      shot: 'assets/showcase/claude.ia.3.png',
      step: '03',
      title: 'SHOWCASE.SHOT_CREATE_TITLE',
      copy: 'SHOWCASE.SHOT_CREATE_COPY',
      tag: 'CreateTraining',
    },
  ];

  readonly modules = [
    {
      label: 'SHOWCASE.MODULE_CALENDAR_LABEL',
      title: 'SHOWCASE.MODULE_CALENDAR_TITLE',
      copy: 'SHOWCASE.MODULE_CALENDAR_COPY',
      shot: 'assets/showcase/calendar.png',
      alt: 'SHOWCASE.MODULE_CALENDAR_ALT',
    },
    {
      label: 'SHOWCASE.MODULE_PMC_LABEL',
      title: 'SHOWCASE.MODULE_PMC_TITLE',
      copy: 'SHOWCASE.MODULE_PMC_COPY',
      shot: 'assets/showcase/pmc.png',
      alt: 'SHOWCASE.MODULE_PMC_ALT',
    },
    {
      label: 'SHOWCASE.MODULE_LIBRARY_LABEL',
      title: 'SHOWCASE.MODULE_LIBRARY_TITLE',
      copy: 'SHOWCASE.MODULE_LIBRARY_COPY',
      shot: 'assets/showcase/trainings.png',
      alt: 'SHOWCASE.MODULE_LIBRARY_ALT',
    },
    {
      label: 'SHOWCASE.MODULE_OBJECTIVES_LABEL',
      title: 'SHOWCASE.MODULE_OBJECTIVES_TITLE',
      copy: 'SHOWCASE.MODULE_OBJECTIVES_COPY',
      shot: 'assets/showcase/objectives.png',
      alt: 'SHOWCASE.MODULE_OBJECTIVES_ALT',
    },
    {
      label: 'SHOWCASE.MODULE_SESSIONS_LABEL',
      title: 'SHOWCASE.MODULE_SESSIONS_TITLE',
      copy: 'SHOWCASE.MODULE_SESSIONS_COPY',
      shot: 'assets/showcase/sessions.png',
      alt: 'SHOWCASE.MODULE_SESSIONS_ALT',
    },
  ];

  goToLogin(): void {
    this.router.navigate(['/login']);
  }
}
