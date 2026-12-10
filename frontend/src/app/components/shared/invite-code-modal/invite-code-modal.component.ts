import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, map, Observable } from 'rxjs';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { Group, GroupService } from '../../../services/group.service';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';

@Component({
  selector: 'app-invite-code-modal',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe, ModalShellComponent],
  templateUrl: './invite-code-modal.component.html',
  styleUrl: './invite-code-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteCodeModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() availableTags: Group[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() codeGenerated = new EventEmitter<InviteCode>();

  private coachService = inject(CoachService);
  private groupService = inject(GroupService);
  private destroyRef = inject(DestroyRef);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);

  readonly selectedTagId = signal<string | null>(null);
  maxUses = 0;
  readonly generating = signal(false);
  readonly generatedCode = signal<string | null>(null);
  readonly copied = signal<'code' | 'link' | null>(null);
  readonly newTagInput = signal('');
  showInactive = false;
  readonly unassignedTags = signal<Group[]>([]);

  private inviteCodesSubject = new BehaviorSubject<InviteCode[]>([]);
  inviteCodes$ = this.inviteCodesSubject.asObservable();

  private showInactiveSubject = new BehaviorSubject<boolean>(false);

  hasInactiveCodes$: Observable<boolean> = this.inviteCodes$.pipe(
    map((codes) => codes.some((c) => !c.active)),
  );

  displayedCodes$: Observable<InviteCode[]> = combineLatest([
    this.inviteCodes$,
    this.showInactiveSubject,
  ]).pipe(map(([codes, show]) => (show ? codes : codes.filter((c) => c.active))));

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.generatedCode.set(null);
      this.copied.set(null);
      this.selectedTagId.set(null);
      this.maxUses = 0;
      this.newTagInput.set('');
      this.loadCodes();
    }
  }

  loadCodes(): void {
    this.coachService
      .getInviteCodes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (codes) => {
          this.inviteCodesSubject.next(codes);
          this.computeUnassignedTags(codes);
        },
      });
  }

  private computeUnassignedTags(codes: InviteCode[]): void {
    const usedGroupIds = new Set<string>();
    for (const code of codes) {
      if (code.active) {
        code.groupIds.forEach((g) => usedGroupIds.add(g));
      }
    }
    this.unassignedTags.set(this.availableTags.filter((t) => !usedGroupIds.has(t.id)));
  }

  toggleShowInactive(): void {
    this.showInactive = !this.showInactive;
    this.showInactiveSubject.next(this.showInactive);
  }

  selectTag(group: Group): void {
    this.selectedTagId.update((id) => (id === group.id ? null : group.id));
  }

  addNewTag(): void {
    const name = this.newTagInput().trim();
    if (!name) return;
    this.groupService
      .createGroup(name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tag) => {
          if (!this.availableTags.find((t) => t.id === tag.id)) {
            this.availableTags = [...this.availableTags, tag];
          }
          this.newTagInput.set('');
          // Auto-generate an invite code for the new group. The server picks a unique code: a
          // code derived from the group name could collide with another coach's group.
          this.selectedTagId.set(tag.id);
          this.generating.set(true);
          this.coachService
            .generateInviteCode([tag.id], this.maxUses)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (inviteCode) => {
                this.generatedCode.set(inviteCode.code);
                this.generating.set(false);
                this.codeGenerated.emit(inviteCode);
                this.loadCodes();
              },
              error: () => this.generating.set(false),
            });
        },
      });
  }

  resolveTagName(groupId: string): string {
    const group = this.availableTags.find((g) => g.id === groupId);
    return group ? group.name : groupId;
  }

  generate(): void {
    const tagId = this.selectedTagId();
    if (!tagId) return;
    this.generating.set(true);
    this.coachService
      .generateInviteCode([tagId], this.maxUses)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (code) => {
          this.generatedCode.set(code.code);
          this.generating.set(false);
          this.codeGenerated.emit(code);
          this.loadCodes();
        },
        error: () => this.generating.set(false),
      });
  }

  copyCode(): void {
    const code = this.generatedCode();
    if (code) this.copyToClipboard(code, 'code');
  }

  /** A link the athlete can open directly: it signs them in if needed, then asks to join. */
  copyLink(): void {
    const code = this.generatedCode();
    if (code) {
      this.copyToClipboard(`${window.location.origin}/join/${encodeURIComponent(code)}`, 'link');
    }
  }

  private copyToClipboard(text: string, what: 'code' | 'link'): void {
    navigator.clipboard?.writeText(text);
    this.copied.set(what);
    setTimeout(() => this.copied.set(null), 2000);
  }

  async deactivate(code: InviteCode): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('INVITE_CODE.CONFIRM_DEACTIVATE', { code: code.code }),
      confirmLabel: this.translate.instant('INVITE_CODE.BTN_DEACTIVATE_TITLE'),
      danger: true,
    });
    if (!confirmed) return;
    this.coachService
      .deactivateInviteCode(code.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadCodes(),
      });
  }

  close(): void {
    this.closed.emit();
  }
}
