import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, concat, forkJoin, Observable } from 'rxjs';
import { finalize, map, switchMap, tap } from 'rxjs/operators';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { User } from '../../../services/auth.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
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
    GroupAthletesModalComponent,
    GroupCardComponent,
    GroupFormModalComponent,
    IconComponent,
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
  private readonly destroyRef = inject(DestroyRef);

  /** Null until the groups have loaded (the page shows a skeleton meanwhile). */
  private readonly groupsSubject = new BehaviorSubject<Group[] | null>(null);
  private readonly athletesSubject = new BehaviorSubject<User[]>([]);
  private readonly inviteCodesSubject = new BehaviorSubject<InviteCode[]>([]);
  readonly athletes$ = this.athletesSubject.asObservable();

  readonly groupData$: Observable<GroupView[] | null> = combineLatest([
    this.groupsSubject,
    this.athletesSubject,
    this.inviteCodesSubject,
  ]).pipe(
    map(
      ([groups, athletes, codes]) =>
        this.newestFirst(groups)?.map((group) => ({
          ...group,
          groupAthletes: athletes.filter((a) => a.groups?.includes(group.name)),
          inviteCode: codes.find((c) => c.groupIds.includes(group.id) && c.active)?.code,
        })) ?? null,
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
      const group = groups?.find((g) => g.id === id);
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

  isScheduleModalOpen = false;
  assigningGroupId: string | null = null;
  assigningAthletes: User[] = [];

  ngOnInit(): void {
    this.loadGroups();
  }

  private loadGroups(): void {
    this.groupService
      .getGroups()
      .pipe(
        switchMap((groups) =>
          forkJoin({
            athletes: this.coachService.getAthletes(),
            codes: this.coachService.getInviteCodes(),
          }).pipe(map((rest) => ({ groups, ...rest }))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ groups, athletes, codes }) => {
          this.athletesSubject.next(athletes);
          this.inviteCodesSubject.next(codes);
          this.groupsSubject.next(groups);
        },
        error: () => this.groupsSubject.next(this.groupsSubject.value ?? []),
      });
  }

  createGroup({ name, maxAthletes }: GroupFormValue): void {
    this.saving.set(true);
    this.groupService
      .createGroup(name, maxAthletes)
      .pipe(
        // Every group gets an invite code, so its link can be shared right away.
        tap((created) => (this.createdIds = [created.id, ...this.createdIds])),
        switchMap((created) =>
          this.coachService
            .generateInviteCode([created.id], maxAthletes)
            .pipe(map(() => created.id)),
        ),
      )
      .subscribe({
        next: (id) => {
          this.closeForm();
          // An empty group is no use yet: go straight to who is in it.
          this.addingTo.set(id);
        },
        error: () => this.closeForm(),
      });
  }

  renameGroup(group: Group, name: string): void {
    if (name === group.name) {
      this.formGroup.set(null);
      return;
    }
    this.saving.set(true);
    this.groupService.renameGroup(group.id, name).subscribe(() => this.closeForm());
  }

  private closeForm(): void {
    this.saving.set(false);
    this.formGroup.set(null);
    this.loadGroups();
  }

  addAthletes(athletes: User[], group: Group): void {
    this.saving.set(true);
    // One at a time: they all change the same group.
    concat(...athletes.map((a) => this.coachService.addAthleteGroup(a.id, group.name)))
      .pipe(
        // Even when one of them fails, show who did get in.
        finalize(() => {
          this.saving.set(false);
          this.addingTo.set(null);
          this.loadGroups();
        }),
      )
      .subscribe({ error: () => undefined });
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
            onClick: () => this.addAthletes([athlete], group),
          },
        );
      },
      error: () => undefined,
    });
  }

  private newestFirst(groups: Group[] | null): Group[] | null {
    if (!groups) return null;
    const rank = (g: Group) => {
      const i = this.createdIds.indexOf(g.id);
      return i < 0 ? this.createdIds.length : i;
    };
    return [...groups].sort((a, b) => rank(a) - rank(b));
  }

  async deleteGroup(group: Group): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM_TITLE', {
        name: group.name,
      }),
      message: this.translate.instant('GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM'),
      confirmLabel: this.translate.instant('COMMON.DELETE'),
      danger: true,
    });
    if (!confirmed) return;
    this.groupService
      .deleteGroup(group.id)
      .subscribe({ next: () => this.loadGroups(), error: () => undefined });
  }

  /** The link opens the join page with the code filled in, so athletes type nothing. */
  async copyInvite(group: GroupView): Promise<void> {
    if (!group.inviteCode) return;
    const code = group.inviteCode;
    await navigator.clipboard.writeText(
      `${window.location.origin}/join/${encodeURIComponent(code)}`,
    );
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

  onScheduled(): void {
    this.isScheduleModalOpen = false;
    this.assigningGroupId = null;
    this.assigningAthletes = [];
  }
}
