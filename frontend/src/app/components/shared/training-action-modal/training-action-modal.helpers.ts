import { afterNextRender, Injector } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ClubGroup, ClubMember, GroupLinkedTraining } from '../../../services/club.service';
import { User } from '../../../services/auth.service';
import { uiLocale } from '../../../utils/locale.util';
import { TrainingActionMode } from './training-action-mode.type';

export function getModalTitle(mode: TrainingActionMode, translate: TranslateService): string {
  switch (mode) {
    case 'session':
      return translate.instant('TRAINING_ACTION.MODAL_TITLE_LINK_TRAINING');
    case 'self-schedule':
      return translate.instant('TRAINING_ACTION.MODAL_TITLE_SCHEDULE_WORKOUT');
    case 'coach-assign':
    case 'group-assign':
      return translate.instant('TRAINING_ACTION.MODAL_TITLE_ASSIGN_WORKOUT');
  }
}

/** One-line context for the session being linked: "Cycling · Tue 18:00 · Group A". */
export function getSessionSubtitle(
  info: { scheduledAt?: string; sport?: string; clubGroupName?: string } | null,
  translate: TranslateService,
): string {
  if (!info) return '';
  const sport = info.sport ? translate.instant('SPORT.' + info.sport) : '';
  return [sport, info.scheduledAt, info.clubGroupName].filter(Boolean).join(' · ');
}

/** "Ann, Bob, Cleo +4". */
export function athleteNames(athletes: User[]): string {
  const names = athletes.slice(0, 3).map((a) => a.displayName);
  const more = athletes.length - names.length;
  return names.join(', ') + (more ? ` +${more}` : '');
}

/** What the button will do: "Schedule for Thu 24 Dec", "Assign to 3 athletes". */
export function getSubmitLabel(
  mode: TrainingActionMode,
  tab: 'ai' | 'select',
  selection: { dateKey: string; athleteCount: number },
  translate: TranslateService,
): string {
  const t = (key: string, params?: object): string =>
    translate.instant('TRAINING_ACTION.' + key, params);
  if (tab === 'ai') return t(mode === 'session' ? 'SUBMIT_GENERATE_LINK' : 'SUBMIT_GENERATE');
  const date = shortDay(selection.dateKey);
  switch (mode) {
    case 'session':
      return t('SUBMIT_LINK_TRAINING');
    case 'self-schedule':
      return date ? t('SUBMIT_SCHEDULE_FOR', { date }) : t('SUBMIT_SCHEDULE');
    case 'coach-assign':
    case 'group-assign':
      if (selection.athleteCount > 1) {
        return t('SUBMIT_ASSIGN_TO_N_ATHLETES', { count: selection.athleteCount });
      }
      return date ? t('SUBMIT_ASSIGN_FOR', { date }) : t('SUBMIT_ASSIGN');
  }
}

/** "Thu, Dec 24", or empty without a day. */
export function shortDay(dateKey: string): string {
  if (!dateKey) return '';
  return new Date(dateKey + 'T00:00:00').toLocaleDateString(uiLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** What still has to be chosen or typed before the dialog can do its job. */
export type MissingInput = 'prompt' | 'date' | 'workout' | 'athlete';

export function findMissingInput(
  mode: TrainingActionMode,
  tab: 'ai' | 'select',
  input: { prompt: string; dateKey: string; trainingId: string | null; athleteCount: number },
): MissingInput | null {
  if (tab === 'ai') return input.prompt.trim() ? null : 'prompt';
  if (mode !== 'session' && !input.dateKey) return 'date';
  if (!input.trainingId) return 'workout';
  const needsAthlete = mode === 'coach-assign' || mode === 'group-assign';
  return needsAthlete && !input.athleteCount ? 'athlete' : null;
}

/** Brings what is missing on screen, with the cursor in the field it is about. */
export function showMissingInput(injector: Injector): void {
  afterNextRender(
    () => {
      const body = document.querySelector('.modal-shell-panel .ta-body');
      body?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      body?.querySelector('.modal-error')?.scrollIntoView({ block: 'nearest' });
    },
    { injector },
  );
}

export function getLoadingLabel(
  mode: TrainingActionMode,
  tab: 'ai' | 'select',
  translate: TranslateService,
): string {
  if (tab === 'ai') return translate.instant('TRAINING_ACTION.LOADING_GENERATING');
  switch (mode) {
    case 'session':
      return translate.instant('TRAINING_ACTION.LOADING_LINKING');
    case 'self-schedule':
      return translate.instant('TRAINING_ACTION.LOADING_SCHEDULING');
    case 'coach-assign':
    case 'group-assign':
      return translate.instant('TRAINING_ACTION.LOADING_ASSIGNING');
  }
}

/** Groups still available for linking (excludes already-linked groups). */
export function sessionAvailableGroups(
  mode: TrainingActionMode,
  availableGroups: ClubGroup[],
  existingLinkedTrainings: GroupLinkedTraining[],
  sessionGroupId?: string,
): ClubGroup[] {
  if (mode !== 'session') return availableGroups;
  if (sessionGroupId) return [];
  if (existingLinkedTrainings.some((glt) => !glt.clubGroupId)) return [];
  const linkedGroupIds = new Set(
    existingLinkedTrainings.filter((g) => g.clubGroupId).map((g) => g.clubGroupId),
  );
  return availableGroups.filter((g) => !linkedGroupIds.has(g.id));
}

export function sessionShowNoGroupOption(
  mode: TrainingActionMode,
  existingLinkedTrainings: GroupLinkedTraining[],
): boolean {
  if (mode !== 'session') return true;
  return !existingLinkedTrainings.some((glt) => !!glt.clubGroupId);
}

/** False when all link slots are taken. */
export function canLinkTraining(
  mode: TrainingActionMode,
  availableGroups: ClubGroup[],
  existingLinkedTrainings: GroupLinkedTraining[],
  sessionGroupId?: string,
): boolean {
  if (mode !== 'session') return true;
  if (existingLinkedTrainings.some((glt) => !glt.clubGroupId)) return false;
  if (availableGroups.length === 0) return existingLinkedTrainings.length === 0;
  return (
    sessionAvailableGroups(mode, availableGroups, existingLinkedTrainings, sessionGroupId).length >
      0 || sessionShowNoGroupOption(mode, existingLinkedTrainings)
  );
}

/** Toggles a tag in the active set; also adjusts the selected athletes accordingly. */
export function toggleTagSelection(
  tag: string,
  activeTags: Set<string>,
  availableAthletes: User[],
  selectedAthleteIds: string[],
): string[] {
  const taggedIds = availableAthletes.filter((a) => a.groups?.includes(tag)).map((a) => a.id);
  if (activeTags.has(tag)) {
    activeTags.delete(tag);
    return selectedAthleteIds.filter((id) => !taggedIds.includes(id));
  }
  activeTags.add(tag);
  const next = [...selectedAthleteIds];
  for (const id of taggedIds) {
    if (!next.includes(id)) next.push(id);
  }
  return next;
}

export function enrichAthletesWithGroups(athletes: User[], groups: ClubGroup[]): void {
  if (!groups.length || !athletes.length) return;
  for (const athlete of athletes) {
    athlete.groups = groups.filter((g) => g.memberIds.includes(athlete.id)).map((g) => g.name);
  }
}

/** Maps club members to athlete entries (sorted by name) tagged with their club group names. */
export function membersToAthletes(members: ClubMember[], groups: ClubGroup[]): User[] {
  const athletes = members
    .map(
      (m) =>
        ({
          id: m.userId,
          displayName: m.displayName || m.userId,
          profilePicture: m.profilePicture,
          groups: [] as string[],
        }) as unknown as User,
    )
    .sort((a, b) =>
      (a.displayName || '').localeCompare(b.displayName || '', undefined, { sensitivity: 'base' }),
    );
  enrichAthletesWithGroups(athletes, groups);
  return athletes;
}
