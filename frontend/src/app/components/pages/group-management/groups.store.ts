import { inject, Injectable } from '@angular/core';
import { combineLatest, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { User } from '../../../services/auth.service';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { Group, GroupService } from '../../../services/group.service';
import { Loadable, LoadPhase } from '../../../utils/loadable.util';
import { GroupView } from './group-card/group-card.component';

/** The coach's groups with their athletes and invite codes. Provided by the groups page. */
@Injectable()
export class GroupsStore {
  private readonly groupService = inject(GroupService);
  private readonly coachService = inject(CoachService);

  private readonly groups = new Loadable<Group[]>([]);
  private readonly athletes = new Loadable<User[]>([]);
  private readonly inviteCodes = new Loadable<InviteCode[]>([]);
  /** Groups made during this visit, last one first: they lead the page. */
  private createdIds: string[] = [];

  readonly athletes$ = this.athletes.value$;
  readonly codesFailed$ = this.inviteCodes.failed$;

  /** A group without its athletes would look empty: the page needs both. */
  readonly phase$: Observable<LoadPhase> = combineLatest([
    this.groups.phase$,
    this.athletes.phase$,
  ]).pipe(
    map((phases) =>
      phases.includes('failed') ? 'failed' : phases.includes('loading') ? 'loading' : 'ready',
    ),
  );

  readonly groups$: Observable<GroupView[]> = combineLatest([
    this.groups.value$,
    this.athletes.value$,
    this.inviteCodes.value$,
  ]).pipe(
    map(([groups, athletes, codes]) =>
      this.newestFirst(groups).map((group) => ({
        ...group,
        groupAthletes: athletes.filter((a) => a.groups?.includes(group.name)),
        inviteCode: codes.find((c) => c.groupIds.includes(group.id) && c.active)?.code,
      })),
    ),
  );

  load(): void {
    this.groups.load((context) => this.groupService.getGroups(context));
    this.athletes.load((context) => this.coachService.getAthletes(context));
    this.loadCodes();
  }

  loadCodes(): void {
    this.inviteCodes.load((context) => this.coachService.getInviteCodes(context));
  }

  /** From the next load on, this group comes first. */
  leadWith(groupId: string): void {
    this.createdIds = [groupId, ...this.createdIds];
  }

  /** Names already used by the other groups, as the server compares them. */
  takenNames(exceptId: string | null): string[] {
    return this.groups.value
      .filter((g) => g.id !== exceptId)
      .map((g) => g.name.trim().toLowerCase());
  }

  /** Athletes the coach only sees because of this group. */
  onlyIn(group: Group): User[] {
    return this.athletes.value.filter(
      (a) => a.groups?.length === 1 && a.groups[0] === group.name && !a.clubs?.length,
    );
  }

  private newestFirst(groups: Group[]): Group[] {
    const rank = (g: Group) => {
      const i = this.createdIds.indexOf(g.id);
      return i < 0 ? this.createdIds.length : i;
    };
    return [...groups].sort((a, b) => rank(a) - rank(b));
  }
}
