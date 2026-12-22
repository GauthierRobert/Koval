import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ResponsiveService } from '../../../../services/responsive.service';

/** Body of the landing page's "With Claude" section: transcript, connect box, real screenshots, tools. */
@Component({
  selector: 'app-claude-section',
  standalone: true,
  imports: [AsyncPipe, NgTemplateOutlet, TranslatePipe],
  templateUrl: './claude-section.component.html',
  styleUrl: './claude-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClaudeSectionComponent {
  readonly endpoint = 'https://koval.training/mcp/sse';
  readonly copied = signal(false);
  readonly phone$ = inject(ResponsiveService).isMobile$;

  /** Tool calls shown in the example transcript; names are the real MCP tools. */
  readonly transcriptCalls = ['getAthleteSchedule', 'rescheduleWorkout', 'estimateTrainingMetrics'];

  /** Client names are brands and stay literal; `translate` marks the one generic entry. */
  readonly clients = [
    { name: 'Claude Desktop', translate: false },
    { name: 'Claude.ai', translate: false },
    { name: 'Claude Code', translate: false },
    { name: 'SHOWCASE.MCP_CLIENT_ANY', translate: true },
  ];

  readonly setupSteps = [
    {
      title: 'SHOWCASE.SETUP_ONBOARDING_TITLE',
      copy: 'SHOWCASE.SETUP_ONBOARDING_COPY',
      hint: 'SHOWCASE.SETUP_ONBOARDING_HINT',
    },
    {
      title: 'SHOWCASE.SETUP_PROJECT_TITLE',
      copy: 'SHOWCASE.SETUP_PROJECT_COPY',
      hint: 'SHOWCASE.SETUP_PROJECT_HINT',
    },
  ];

  readonly shots = [
    {
      src: 'assets/showcase/claude.ia.1.webp',
      title: 'SHOWCASE.SHOT_HISTORY_TITLE',
      copy: 'SHOWCASE.SHOT_HISTORY_COPY',
      tools: 'searchRecentSessions · loadPlaybook',
    },
    {
      src: 'assets/showcase/claude.ia.2.webp',
      title: 'SHOWCASE.SHOT_ADAPT_TITLE',
      copy: 'SHOWCASE.SHOT_ADAPT_COPY',
      tools: 'getAthleteSchedule · rescheduleWorkout',
    },
    {
      src: 'assets/showcase/claude.ia.3.webp',
      title: 'SHOWCASE.SHOT_CREATE_TITLE',
      copy: 'SHOWCASE.SHOT_CREATE_COPY',
      tools: 'createTraining',
    },
  ];

  readonly capabilities = [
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
      tools: ['createClubSession', 'postClubAnnouncement', 'listClubMembers'],
    },
  ];

  readonly prompts = [
    'SHOWCASE.PROMPT_SWEET_SPOT',
    'SHOWCASE.PROMPT_FORM',
    'SHOWCASE.PROMPT_SCHEDULE',
    'SHOWCASE.PROMPT_CLUB_RECAP',
  ];

  copyEndpoint(): void {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(this.endpoint).then(
      () => {
        this.copied.set(true);
        setTimeout(() => this.copied.set(false), 1800);
      },
      () => this.copied.set(false),
    );
  }
}
