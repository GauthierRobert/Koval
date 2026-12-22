import { computed, signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { SportFilter, Training } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { toDateKey } from '../../../utils/date.utils';
import { TrainingActionMode } from './training-action-mode.type';
import {
  findMissingInput,
  MissingInput,
  toggleTagSelection,
} from './training-action-modal.helpers';
import { AiSubmitInput, SelectSubmitInput } from './training-action-modal.submit';

export type TrainingActionTab = 'ai' | 'select';

/** What the dialog was opened for; the athlete does not change it. */
export interface TrainingActionTarget {
  mode: TrainingActionMode;
  clubId?: string;
  groupId?: string;
  sessionId?: string;
  sessionGroupId?: string;
  date?: string;
  trainingId?: string;
  athletes: User[];
}

/** Everything typed or picked in the schedule / assign / link dialog. */
export class TrainingActionForm {
  readonly prompt = signal('');
  readonly groupId = signal('');
  readonly trainingId = signal<string | null>(null);
  readonly search = signal('');
  readonly date = signal('');
  readonly notes = signal('');
  readonly athleteIds = signal<string[]>([]);
  activeTags = new Set<string>();

  readonly sport$ = new BehaviorSubject<SportFilter>('CYCLING');
  /** Zone system explicitly picked by the user; null falls back to the sport's default. */
  readonly zoneOverride$ = new BehaviorSubject<string | null>(null);

  readonly unsaved = computed(() => !!this.prompt().trim() || !!this.notes().trim());

  reset(target: TrainingActionTarget): void {
    // Scheduling always needs a date: start from today, one chip away from tomorrow.
    const today = target.mode === 'session' ? '' : toDateKey(new Date());
    this.prompt.set('');
    this.sport$.next('CYCLING');
    this.zoneOverride$.next(null);
    this.groupId.set(target.sessionGroupId ?? '');
    this.trainingId.set(target.trainingId ?? null);
    this.search.set('');
    this.date.set(target.date || today);
    this.notes.set('');
    this.athleteIds.set(target.athletes.map((a) => a.id));
    this.activeTags = new Set();
  }

  setSport(sport: SportFilter): void {
    this.zoneOverride$.next(null);
    this.sport$.next(sport);
  }

  toggleTraining(t: Training): void {
    this.trainingId.update((id) => (id === t.id ? null : t.id));
  }

  toggleAthlete(id: string): void {
    this.athleteIds.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  toggleTag(tag: string, athletes: User[]): void {
    this.athleteIds.update((ids) => toggleTagSelection(tag, this.activeTags, athletes, ids));
  }

  missing(mode: TrainingActionMode, tab: TrainingActionTab): MissingInput | null {
    return findMissingInput(mode, tab, {
      prompt: this.prompt(),
      dateKey: this.date(),
      trainingId: this.trainingId(),
      athleteCount: this.athleteIds().length,
    });
  }

  aiInput(target: TrainingActionTarget, zoneSystemId: string): AiSubmitInput {
    return {
      prompt: this.prompt(),
      mode: target.mode,
      clubId: target.clubId,
      sessionId: target.sessionId,
      groupId: target.groupId,
      selectedGroupId: this.groupId(),
      selectedSport: this.sport$.value,
      selectedZoneSystemId: zoneSystemId,
    };
  }

  selectInput(target: TrainingActionTarget, trainingId: string): SelectSubmitInput {
    return {
      mode: target.mode,
      clubId: target.clubId,
      groupId: target.groupId,
      sessionId: target.sessionId,
      selectedTrainingId: trainingId,
      selectedGroupId: this.groupId(),
      selectedDate: this.date(),
      notes: this.notes().trim(),
      preselectedAthleteIds: target.athletes.map((a) => a.id),
      selectedAthleteIds: this.athleteIds(),
    };
  }
}
