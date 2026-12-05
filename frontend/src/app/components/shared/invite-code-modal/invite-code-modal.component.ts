import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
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
  private cdr = inject(ChangeDetectorRef);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);

  selectedTagId: string | null = null;
  maxUses = 0;
  generating = false;
  generatedCode: string | null = null;
  copied: 'code' | 'link' | null = null;
  newTagInput = '';
  showInactive = false;
  unassignedTags: Group[] = [];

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
      this.generatedCode = null;
      this.copied = null;
      this.selectedTagId = null;
      this.maxUses = 0;
      this.newTagInput = '';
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
    this.unassignedTags = this.availableTags.filter((t) => !usedGroupIds.has(t.id));
  }

  toggleShowInactive(): void {
    this.showInactive = !this.showInactive;
    this.showInactiveSubject.next(this.showInactive);
  }

  selectTag(group: Group): void {
    this.selectedTagId = this.selectedTagId === group.id ? null : group.id;
  }

  addNewTag(): void {
    const name = this.newTagInput.trim();
    if (!name) return;
    this.groupService
      .createGroup(name)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tag) => {
          if (!this.availableTags.find((t) => t.id === tag.id)) {
            this.availableTags = [...this.availableTags, tag];
          }
          this.newTagInput = '';
          // Auto-generate an invite code for the new group. The server picks a unique code: a
          // code derived from the group name could collide with another coach's group.
          this.selectedTagId = tag.id;
          this.generating = true;
          this.coachService
            .generateInviteCode([tag.id], this.maxUses)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: (inviteCode) => {
                this.generatedCode = inviteCode.code;
                this.generating = false;
                this.cdr.markForCheck();
                this.codeGenerated.emit(inviteCode);
                this.loadCodes();
              },
              error: () => {
                this.generating = false;
                this.cdr.markForCheck();
              },
            });
        },
      });
  }

  resolveTagName(groupId: string): string {
    const group = this.availableTags.find((g) => g.id === groupId);
    return group ? group.name : groupId;
  }

  generate(): void {
    if (!this.selectedTagId) return;
    this.generating = true;
    this.coachService
      .generateInviteCode([this.selectedTagId], this.maxUses)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (code) => {
          this.generatedCode = code.code;
          this.generating = false;
          this.cdr.markForCheck();
          this.codeGenerated.emit(code);
          this.loadCodes();
        },
        error: () => {
          this.generating = false;
          this.cdr.markForCheck();
        },
      });
  }

  copyCode(): void {
    if (this.generatedCode) this.copyToClipboard(this.generatedCode, 'code');
  }

  /** A link the athlete can open directly: it signs them in if needed, then asks to join. */
  copyLink(): void {
    if (this.generatedCode) {
      this.copyToClipboard(
        `${window.location.origin}/join/${encodeURIComponent(this.generatedCode)}`,
        'link',
      );
    }
  }

  private copyToClipboard(text: string, what: 'code' | 'link'): void {
    navigator.clipboard?.writeText(text);
    this.copied = what;
    this.cdr.markForCheck();
    setTimeout(() => {
      this.copied = null;
      this.cdr.markForCheck();
    }, 2000);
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
