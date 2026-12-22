import { Observable } from 'rxjs';
import { inject, NgZone } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  ActionContext,
  ActionResult,
  AIActionService,
  readableAnswer,
} from '../../../services/ai-action.service';
import { ClubSessionService } from '../../../services/club-session.service';
import { CalendarService } from '../../../services/calendar.service';
import { CoachService } from '../../../services/coach.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { SportFilter } from '../../../models/training.model';
import { shortDay } from './training-action-modal.helpers';
import { TrainingActionMode } from './training-action-mode.type';

export interface SubmitDeps {
  aiActionService: AIActionService;
  clubSessionService: ClubSessionService;
  calendarService: CalendarService;
  coachService: CoachService;
  translate: TranslateService;
  ngZone: NgZone;
  toast: ErrorToastService;
}

/** Collects the submit dependencies; call from an injection context (field initializer). */
export function injectSubmitDeps(): SubmitDeps {
  return {
    aiActionService: inject(AIActionService),
    clubSessionService: inject(ClubSessionService),
    calendarService: inject(CalendarService),
    coachService: inject(CoachService),
    translate: inject(TranslateService),
    ngZone: inject(NgZone),
    toast: inject(ErrorToastService),
  };
}

/** What the modal emits when it is done; self-schedule adds the new scheduled workout's id. */
export interface TrainingActionResult {
  success: boolean;
  content?: string;
  scheduledWorkoutId?: string;
}

export interface SubmitCallbacks {
  setLoading: (loading: boolean) => void;
  /** Why it did not work: the request's error, or the reason in words. Null clears it. */
  setError: (error: unknown) => void;
  setSuccess: (msg: string) => void;
  emitCompleted: (payload: TrainingActionResult) => void;
  close: () => void;
  /** The workout was generated: the dialog goes on with it on the library tab. */
  onAiCreated?: () => void;
}

export interface AiSubmitInput {
  prompt: string;
  mode: TrainingActionMode;
  clubId?: string;
  sessionId?: string;
  groupId?: string;
  selectedGroupId: string;
  selectedSport: SportFilter;
  selectedZoneSystemId: string;
}

export function submitAi(deps: SubmitDeps, cb: SubmitCallbacks, input: AiSubmitInput): void {
  cb.setLoading(true);
  cb.setError(null);
  cb.setSuccess('');

  const trimmed = input.prompt.trim();
  if (input.mode === 'session') {
    const ctx: ActionContext = {
      clubId: input.clubId,
      sessionId: input.sessionId,
      clubGroupId: input.selectedGroupId || undefined,
      sport: input.selectedSport || undefined,
      zoneSystemId: input.selectedZoneSystemId || undefined,
    };
    deps.aiActionService.executeAction(trimmed, 'TRAINING_WITH_SESSION', ctx).subscribe({
      next: (result) =>
        deps.ngZone.run(() => {
          cb.setLoading(false);
          if (result.success) {
            cb.setSuccess(result.content);
            cb.emitCompleted({ success: true, content: result.content });
          } else {
            cb.setError(refusalText(result, deps.translate));
          }
        }),
      error: (err) =>
        deps.ngZone.run(() => {
          cb.setLoading(false);
          cb.setError(err);
        }),
    });
    return;
  }

  const ctx: ActionContext = {
    sport: input.selectedSport || undefined,
    zoneSystemId: input.selectedZoneSystemId || undefined,
    clubId: input.clubId,
    clubGroupId: input.selectedGroupId || undefined,
    coachGroupId: input.groupId,
  };
  deps.aiActionService.executeAction(trimmed, 'TRAINING_CREATION', ctx).subscribe({
    next: (result) =>
      deps.ngZone.run(() => {
        cb.setLoading(false);
        if (result.success) cb.onAiCreated?.();
        else cb.setError(refusalText(result, deps.translate));
      }),
    error: (err) =>
      deps.ngZone.run(() => {
        cb.setLoading(false);
        cb.setError(err);
      }),
  });
}

/** Nothing was created: why, in the assistant's words when it gave any. */
function refusalText(result: ActionResult, translate: TranslateService): string {
  const answer = readableAnswer(result);
  const key = answer ? 'CREATE_WITH_AI.NOTHING_CREATED' : 'CREATE_WITH_AI.NO_ANSWER';
  return `${translate.instant(key)} ${answer}`.trim();
}

function runSubmit<T>(
  deps: SubmitDeps,
  cb: SubmitCallbacks,
  source$: Observable<T>,
  onSuccess: (value: T) => void,
): void {
  source$.subscribe({
    next: (value) =>
      deps.ngZone.run(() => {
        cb.setLoading(false);
        onSuccess(value);
      }),
    error: (err) =>
      deps.ngZone.run(() => {
        cb.setLoading(false);
        cb.setError(err);
      }),
  });
}

export interface SelectSubmitInput {
  mode: TrainingActionMode;
  clubId?: string;
  groupId?: string;
  sessionId?: string;
  selectedTrainingId: string;
  selectedGroupId: string;
  selectedDate: string;
  notes: string;
  preselectedAthleteIds: string[];
  selectedAthleteIds: string[];
}

export function submitSelect(
  deps: SubmitDeps,
  cb: SubmitCallbacks,
  input: SelectSubmitInput,
): void {
  if (input.mode === 'session' && (!input.clubId || !input.sessionId)) return;
  cb.setLoading(true);
  cb.setError(null);
  cb.setSuccess('');

  const completeAndClose = () => {
    cb.emitCompleted({ success: true });
    cb.close();
  };

  switch (input.mode) {
    case 'session':
      runSubmit(
        deps,
        cb,
        deps.clubSessionService.linkTrainingToSession(
          input.clubId!,
          input.sessionId!,
          input.selectedTrainingId,
          input.selectedGroupId || undefined,
        ),
        () => {
          cb.setSuccess(deps.translate.instant('TRAINING_ACTION.SUCCESS_TRAINING_LINKED'));
          cb.emitCompleted({ success: true, content: 'Training linked.' });
        },
      );
      return;

    case 'self-schedule':
      runSubmit(
        deps,
        cb,
        deps.calendarService.scheduleWorkout(
          input.selectedTrainingId,
          input.selectedDate,
          input.notes || undefined,
        ),
        (scheduled) => {
          const date = shortDay(input.selectedDate);
          deps.toast.show(
            deps.translate.instant('TRAINING_ACTION.SUCCESS_SCHEDULED', { date }),
            'success',
          );
          cb.emitCompleted({ success: true, scheduledWorkoutId: scheduled.id });
          cb.close();
        },
      );
      return;

    case 'coach-assign':
      runSubmit(
        deps,
        cb,
        deps.coachService.assignTraining(
          input.selectedTrainingId,
          input.preselectedAthleteIds,
          input.selectedDate,
          input.notes || undefined,
        ),
        completeAndClose,
      );
      return;

    case 'group-assign':
      runSubmit(
        deps,
        cb,
        deps.coachService.assignTraining(
          input.selectedTrainingId,
          input.selectedAthleteIds,
          input.selectedDate,
          input.notes || undefined,
          input.clubId,
          input.groupId,
        ),
        completeAndClose,
      );
  }
}
