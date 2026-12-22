import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, concat, Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { User } from '../../../services/auth.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { failureMessage } from '../../../utils/failure-message.util';
import { Loadable, LoadPhase } from '../../../utils/loadable.util';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { IconComponent } from '../../shared/icon/icon.component';
import { GroupCardComponent, GroupView } from './group-card/group-card.component';
import { GroupAthletesModalComponent } from './group-athletes-modal/group-athletes-modal.component';
import {
  GroupFormModalComponent,
  GroupFormValue,
} from './group-form-modal/group-form-modal.component';

/** The coach's training groups: who is in them, invite links and group assignment. */
@Component({
  selector: 'app-group-management',
  standalone: true,
  imports: [
    AsyncPipe,
    EmptyStateComponent,
    LoadErrorComponent,
    GroupAthletesModalComponent,
    GroupCardComponent,
    GroupFormModalComponent,
    IconComponent,
    KeepFocusDirective,
    TrainingActionModalComponent,
    TranslatePipe,
  ],
  templateUrl: './group-management.component.html',
  styleUrl: './group-management.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupManagementComponent implements OnInit {
  private readonly groupService = inject(GroupService);
  private readonly coachService = inject(CoachService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toasts = inject(ErrorToastService);
  private readonly announcer = inject(LiveAnnouncer);

  private readonly groups = new Loadable<Group[]>([]);
  private readonly athletes = new Loadable<User[]>([]);
  private readonly inviteCodes = new Loadable<InviteCode[]>([]);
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

  readonly groupData$: Observable<GroupView[]> = combineLatest([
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

  /** Groups made during this visit, last one first: they lead the page. */
  private createdIds: string[] = [];

  /** The group athletes are being added to, or null. */
  readonly addingTo = signal<string | null>(null);
  readonly addTarget$ = combineLatest([
    this.groupData$,
    this.athletes$,
    toObservable(this.addingTo),
  ]).pipe(
    map(([groups, athletes, id]) => {
      const group = groups.find((g) => g.id === id);
      if (!group) return null;
      const members = new Set(group.groupAthletes.map((a) => a.id));
      const candidates = athletes.filter((a) => !members.has(a.id));
      const placesLeft = group.maxAthletes > 0 ? group.maxAthletes - members.size : null;
      return candidates.length > 0 ? { group, candidates, placesLeft } : null;
    }),
  );

  /** The form dialog: creating, renaming that group, or closed. */
  readonly formGroup = signal<Group | 'new' | null>(null);
  readonly saving = signal(false);
  /** Why the open dialog could not save. */
  readonly saveError = signal<unknown>(null);

  isScheduleModalOpen = false;
  assigningGroupId: string | null = null;
  assigningAthletes: User[] = [];

  ngOnInit(): void {
    this.loadGroups();
  }

  loadGroups(): void {
    this.groups.load((context) => this.groupService.getGroups(context));
    this.athletes.load((context) => this.coachService.getAthletes(context));
    this.loadCodes();
  }

  loadCodes(): void {
    this.inviteCodes.load((context) => this.coachService.getInviteCodes(context));
  }

  openForm(target: Group | 'new'): void {
    this.saveError.set(null);
    this.formGroup.set(target);
  }

  openAthletes(groupId: string): void {
    this.saveError.set(null);
    this.addingTo.set(groupId);
  }

  /** Names already used by the other groups, as the server compares them. */
  takenNames(target: Group | 'new'): string[] {
    return this.groups.value
      .filter((g) => target === 'new' || g.id !== target.id)
      .map((g) => g.name.trim().toLowerCase());
  }

  createGroup({ name, maxAthletes }: GroupFormValue): void {
    this.startSaving();
    this.groupService
      .createGroup(name, maxAthletes)
      .pipe(
        // Every group gets an invite code, so its link can be shared right away.
        switchMap((created) =>
          this.coachService.generateInviteCode([created.id], maxAthletes).pipe(
            map(() => ({ created, codeError: null })),
            // The group exists by now: say what is missing rather than that it all failed.
            catchError((codeError: unknown) => of({ created, codeError })),
          ),
        ),
      )
      .subscribe({
        next: ({ created, codeError }) => {
          this.createdIds = [created.id, ...this.createdIds];
          if (codeError) this.sayCodeFailed(created, codeError);
          this.closeForm();
          // An empty group is no use yet: go straight to who is in it.
          this.openAthletes(created.id);
        },
        error: (err: unknown) => this.stopSaving(err),
      });
  }

  renameGroup(group: Group, name: string): void {
    if (name === group.name) {
      this.formGroup.set(null);
      return;
    }
    this.startSaving();
    this.groupService.renameGroup(group.id, name).subscribe({
      next: () => this.closeForm(),
      error: (err: unknown) => this.stopSaving(err),
    });
  }

  private sayCodeFailed(group: Group, error: unknown): void {
    this.toasts.dismissMessage(failureMessage(error, this.translate));
    this.toasts.show(
      this.translate.instant('GROUP_MANAGEMENT.CREATED_WITHOUT_CODE', { name: group.name }),
    );
  }

  private startSaving(): void {
    this.saving.set(true);
    this.saveError.set(null);
  }

  private stopSaving(error: unknown = null): void {
    this.saving.set(false);
    this.saveError.set(error);
  }

  private closeForm(): void {
    this.stopSaving();
    this.formGroup.set(null);
    this.loadGroups();
  }

  addAthletes(athletes: User[], group: Group): void {
    this.startSaving();
    let added = 0;
    // One at a time: they all change the same group.
    concat(...athletes.map((a) => this.coachService.addAthleteGroup(a.id, group.name))).subscribe({
      next: () => added++,
      complete: () => {
        this.stopSaving();
        this.addingTo.set(null);
        this.loadGroups();
        const key = added === 1 ? 'ADDED_SAID_ONE' : 'ADDED_SAID';
        void this.announcer.announce(
          this.translate.instant(`GROUP_MANAGEMENT.${key}`, { count: added, name: group.name }),
        );
      },
      // The dialog stays, with the athletes who did not get in; the others show in the group.
      error: (err: unknown) => {
        this.stopSaving(err);
        if (added > 0) this.loadGroups();
      },
    });
  }

  removeAthlete(athlete: User, group: Group): void {
    this.coachService.removeAthleteGroup(athlete.id, group.name).subscribe({
      next: () => {
        this.loadGroups();
        this.toasts.showWithAction(
          this.translate.instant('GROUP_MANAGEMENT.REMOVED_TOAST', {
            name: athlete.displayName || athlete.alias,
            group: group.name,
          }),
          {
            label: this.translate.instant('CALENDAR.UNDO'),
            undo: true,
            onClick: () => this.addAthletes([athlete], group),
          },
        );
      },
      error: () => undefined,
    });
  }

  private newestFirst(groups: Group[]): Group[] {
    const rank = (g: Group) => {
      const i = this.createdIds.indexOf(g.id);
      return i < 0 ? this.createdIds.length : i;
    };
    return [...groups].sort((a, b) => rank(a) - rank(b));
  }

  /** Says who drops off the roster: a coach only sees the athletes of their groups and clubs. */
  async deleteGroup(group: Group): Promise<void> {
    const leaving = this.athletes.value.filter(
      (a) => a.groups?.length === 1 && a.groups[0] === group.name && !a.clubs?.length,
    );
    const suffix = leaving.length === 0 ? '' : leaving.length === 1 ? '_LEAVES_ONE' : '_LEAVES';
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM_TITLE', {
        name: group.name,
      }),
      message: this.translate.instant(`GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM${suffix}`, {
        count: leaving.length,
        name: leaving[0]?.displayName || leaving[0]?.alias,
      }),
      confirmLabel: this.translate.instant('GROUP_MANAGEMENT.DELETE_GROUP_BTN'),
      danger: true,
    });
    if (!confirmed) return;
    this.groupService.deleteGroup(group.id).subscribe({
      next: () => {
        this.loadGroups();
        this.toasts.show(
          this.translate.instant('GROUP_MANAGEMENT.DELETED_TOAST', { name: group.name }),
          'success',
          3000,
        );
      },
      // Still there; the error interceptor says why.
      error: () => undefined,
    });
  }

  /** The link opens the join page with the code filled in, so athletes type nothing. */
  async copyInvite(group: GroupView): Promise<void> {
    if (!group.inviteCode) return;
    const code = group.inviteCode;
    const link = `${window.location.origin}/join/${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      this.toasts.show(this.translate.instant('GROUP_MANAGEMENT.INVITE_NOT_COPIED', { code }));
      return;
    }
    this.toasts.show(
      this.translate.instant('GROUP_MANAGEMENT.INVITE_COPIED_TOAST', { code }),
      'success',
      5000,
    );
  }

  assignToGroup(group: GroupView): void {
    this.assigningGroupId = group.id;
    this.assigningAthletes = group.groupAthletes;
    this.isScheduleModalOpen = true;
  }

  /** Nothing on this page shows a planned workout, so say it. */
  onScheduled(): void {
    const count = this.assigningAthletes.length;
    const key = count === 1 ? 'ASSIGN_GROUP_DONE_ONE' : 'ASSIGN_GROUP_DONE';
    this.toasts.show(this.translate.instant(`COACH_BULK.${key}`, { count }), 'success');
    this.isScheduleModalOpen = false;
    this.assigningGroupId = null;
    this.assigningAthletes = [];
  }
}
