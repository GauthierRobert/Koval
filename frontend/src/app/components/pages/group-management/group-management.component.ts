import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, forkJoin } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { User } from '../../../services/auth.service';
import { Router } from '@angular/router';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';

@Component({
  selector: 'app-group-management',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, TrainingActionModalComponent],
  templateUrl: './group-management.component.html',
  styleUrl: './group-management.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupManagementComponent implements OnInit {
  /** Null until the groups have loaded (the page shows a skeleton meanwhile). */
  private groupsSubject = new BehaviorSubject<Group[] | null>(null);
  private athletesSubject = new BehaviorSubject<User[]>([]);
  private inviteCodesSubject = new BehaviorSubject<InviteCode[]>([]);

  groupData$ = combineLatest([
    this.groupsSubject,
    this.athletesSubject,
    this.inviteCodesSubject,
  ]).pipe(
    map(
      ([groups, athletes, codes]) =>
        groups?.map((group) => {
          const matchingCode = codes.find((c) => c.groupIds.includes(group.id) && c.active);
          return {
            ...group,
            groupAthletes: athletes.filter((a) => a.groups?.includes(group.name)),
            inviteCode: matchingCode?.code,
          };
        }) ?? null,
    ),
  );

  readonly editingGroupId = signal<string | null>(null);
  editingName = '';
  readonly newGroupName = signal('');
  /** Empty means unlimited (sent as 0); the placeholder explains it. */
  readonly newGroupMaxAthletes = signal<number | null>(null);

  readonly copiedCodeId = signal<string | null>(null);

  isScheduleModalOpen = false;
  assigningGroupId: string | null = null;
  assigningGroupName: string | null = null;
  assigningGroupAthletes: User[] = [];

  private translate = inject(TranslateService);
  private confirmDialog = inject(ConfirmDialogService);
  private destroyRef = inject(DestroyRef);

  constructor(
    private groupService: GroupService,
    private coachService: CoachService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.loadGroups();
  }

  private loadGroups(): void {
    this.groupService
      .getGroups()
      .pipe(
        switchMap((groups) => {
          this.groupsSubject.next(groups);
          return forkJoin({
            athletes: this.coachService.getAthletes(),
            codes: this.coachService.getInviteCodes(),
          });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ athletes, codes }) => {
          this.athletesSubject.next(athletes);
          this.inviteCodesSubject.next(codes);
        },
        error: () => this.groupsSubject.next([]),
      });
  }

  startEdit(group: Group): void {
    this.editingGroupId.set(group.id);
    this.editingName = group.name;
  }

  saveEdit(group: Group): void {
    // Enter then blur, or blur after Escape, must not rename twice or save a cancelled edit.
    if (this.editingGroupId() !== group.id) return;
    const name = this.editingName.trim();
    this.editingGroupId.set(null);
    this.editingName = '';
    if (!name || name === group.name) return;
    // On failure the interceptor shows the error toast; reloading shows the name actually stored.
    this.groupService.renameGroup(group.id, name).subscribe({
      next: () => this.loadGroups(),
      error: () => this.loadGroups(),
    });
  }

  cancelEdit(): void {
    this.editingGroupId.set(null);
    this.editingName = '';
  }

  removeAthleteFromTag(athlete: User, group: Group): void {
    this.coachService.removeAthleteGroup(athlete.id, group.name).subscribe({
      next: () => this.loadGroups(),
      error: () => {},
    });
  }

  createGroup(): void {
    const name = this.newGroupName().trim();
    if (!name) return;
    const maxAthletes = this.newGroupMaxAthletes() ?? 0;
    this.groupService.createGroup(name, maxAthletes).subscribe({
      next: (created) => {
        this.newGroupName.set('');
        this.newGroupMaxAthletes.set(null);
        // Auto-generate random invite code for the new group
        this.coachService.generateInviteCode([created.id], maxAthletes || 0).subscribe({
          next: () => this.loadGroups(),
          error: () => this.loadGroups(),
        });
      },
      error: () => {},
    });
  }

  async deleteGroup(group: Group): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM', {
        name: group.name,
      }),
      confirmLabel: this.translate.instant('COMMON.DELETE'),
      danger: true,
    });
    if (!confirmed) return;
    this.groupService.deleteGroup(group.id).subscribe({
      next: () => this.loadGroups(),
      error: () => {},
    });
  }

  copyCode(tag: { id: string; inviteCode?: string }): void {
    if (tag.inviteCode) {
      navigator.clipboard.writeText(tag.inviteCode);
      this.copiedCodeId.set(tag.id);
      setTimeout(() => this.copiedCodeId.set(null), 2000);
    }
  }

  assignToGroup(tag: { id: string; name: string; groupAthletes: User[] }): void {
    this.assigningGroupId = tag.id;
    this.assigningGroupName = tag.name;
    this.assigningGroupAthletes = tag.groupAthletes;
    this.isScheduleModalOpen = true;
  }

  onScheduled(): void {
    this.isScheduleModalOpen = false;
    this.assigningGroupId = null;
    this.assigningGroupName = null;
    this.assigningGroupAthletes = [];
  }

  navigateToCoach(athleteId: string): void {
    this.router.navigate(['/coach'], { queryParams: { athleteId } });
  }
}
