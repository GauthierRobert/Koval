import { inject } from '@angular/core';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';
import { ClubGroup, ClubService } from '../../../services/club.service';
import { ZoneService } from '../../../services/zone.service';
import { ZoneSystem } from '../../../services/zone';
import { TrainingService } from '../../../services/training.service';
import { Training, SportFilter } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { LoadPhase } from '../../../utils/loadable.util';
import { TrainingActionMode } from './training-action-mode.type';
import { membersToAthletes } from './training-action-modal.helpers';

/** Async data feeding the modal template, re-derived each time the modal opens. */
export interface TrainingActionVm {
  trainings: Training[];
  /** Where loading the library stands: an empty list only counts once it is `ready`. */
  library: LoadPhase;
  groups: ClubGroup[];
  /** A session links per club group: which are left needs the club's groups. */
  groupsPhase: LoadPhase;
  athletes: User[];
  tags: string[];
  zoneSystems: ZoneSystem[];
  selectedZoneSystemId: string;
}

export interface OpenContext {
  clubId?: string;
  mode: TrainingActionMode;
}

/**
 * Builds the modal view model. Must run in an injection context (a field initializer).
 * @param openContext$ the club context while open, null while closed
 * @param sport$ sport picked in the AI form
 * @param zoneOverride$ zone system explicitly picked; null falls back to the sport's default
 */
export function createTrainingActionVm(
  openContext$: Observable<OpenContext | null>,
  sport$: Observable<SportFilter>,
  zoneOverride$: Observable<string | null>,
): Observable<TrainingActionVm> {
  const clubService = inject(ClubService);
  const zoneService = inject(ZoneService);
  const trainingService = inject(TrainingService);

  const groups$: Observable<ClubGroup[]> = openContext$.pipe(
    switchMap((ctx) => (ctx?.clubId ? clubService.groups$ : of([] as ClubGroup[]))),
  );

  const groupsPhase$: Observable<LoadPhase> = openContext$.pipe(
    switchMap((ctx) =>
      ctx?.clubId && ctx.mode === 'session' ? clubService.groupsPhase$ : of<LoadPhase>('ready'),
    ),
  );

  const athletes$: Observable<User[]> = openContext$.pipe(
    switchMap((ctx) =>
      ctx?.clubId && ctx.mode === 'group-assign'
        ? combineLatest([clubService.allMembers$, clubService.groups$]).pipe(
            map(([members, groups]) => membersToAthletes(members, groups)),
          )
        : of([] as User[]),
    ),
  );

  const tags$: Observable<string[]> = openContext$.pipe(
    switchMap((ctx) =>
      ctx?.clubId && ctx.mode === 'group-assign'
        ? clubService.groups$.pipe(map((groups) => groups.map((g) => g.name)))
        : of([] as string[]),
    ),
  );

  const zoneState$ = combineLatest([
    openContext$.pipe(
      switchMap((ctx) =>
        ctx
          ? zoneService.getMyZoneSystems().pipe(
              // HTTP errors are surfaced by the error interceptor; fall back to no zone systems.
              catchError(() => of([] as ZoneSystem[])),
              startWith([] as ZoneSystem[]),
            )
          : of([] as ZoneSystem[]),
      ),
    ),
    sport$,
    zoneOverride$,
  ]).pipe(
    map(([systems, sport, override]) => {
      const zoneSystems = systems.filter((z) => z.sportType === sport);
      const fallback = zoneSystems.find((z) => z.defaultForSport)?.id ?? '';
      return { zoneSystems, selectedZoneSystemId: override ?? fallback };
    }),
  );

  return combineLatest({
    trainings: trainingService.trainings$,
    library: trainingService.trainingsPhase$,
    groups: groups$,
    groupsPhase: groupsPhase$,
    athletes: athletes$,
    tags: tags$,
    zone: zoneState$,
  }).pipe(map(({ zone, ...rest }) => ({ ...rest, ...zone })));
}
