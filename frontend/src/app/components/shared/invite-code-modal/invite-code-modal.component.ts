import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize, map, Observable, of, switchMap, tap } from 'rxjs';
import { CoachService, InviteCode } from '../../../services/coach.service';
import { Group, GroupService } from '../../../services/group.service';
import { Loadable } from '../../../utils/loadable.util';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';

/** What was last copied: `<code>:link` or `<code>:code`; `failed` when the browser refused. */
type CopyState = `${string}:${'link' | 'code'}` | 'failed' | null;

/**
 * Invite athletes: share the link of an existing code, or make a code for one group (an existing
 * one, or a new one named here). Every code adds the athlete to its group.
 */
@Component({
  selector: 'app-invite-code-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    LoadErrorComponent,
    SaveErrorComponent,
  ],
  templateUrl: './invite-code-modal.component.html',
  styleUrl: './invite-code-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InviteCodeModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() availableTags: Group[] = [];
  @Output() closed = new EventEmitter<void>();
  @Output() codeGenerated = new EventEmitter<InviteCode>();

  private readonly coachService = inject(CoachService);
  private readonly groupService = inject(GroupService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);
  private readonly groupNameInput = viewChild<ElementRef<HTMLInputElement>>('groupName');

  private readonly groups = signal<Group[]>([]);
  readonly selectedGroupId = signal<string | null>(null);
  readonly newGroupName = signal('');
  readonly maxUses = signal<number | null>(null);
  readonly groupMissing = signal(false);
  readonly generating = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly generated = signal<InviteCode | null>(null);
  readonly copied = signal<CopyState>(null);
  readonly showInactive = signal(false);

  private readonly codes = new Loadable<InviteCode[]>([]);
  readonly codesPhase$ = this.codes.phase$;
  readonly codesView$ = this.codes.value$.pipe(
    map((codes) => ({
      active: codes.filter((c) => c.active),
      inactive: codes.filter((c) => !c.active),
      groupIds: new Set(codes.filter((c) => c.active).flatMap((c) => c.groupIds)),
    })),
  );

  /** Something typed that closing the dialog would lose. */
  readonly unsaved = computed(() => !!this.newGroupName().trim());

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['availableTags']) this.groups.set(this.availableTags);
    if (changes['isOpen'] && this.isOpen) {
      this.showInactive.set(false);
      this.startNew();
      this.loadCodes();
    }
  }

  loadCodes(): void {
    this.codes.load((context) => this.coachService.getInviteCodes(context));
  }

  startNew(): void {
    this.generated.set(null);
    this.copied.set(null);
    this.selectedGroupId.set(null);
    this.newGroupName.set('');
    this.maxUses.set(null);
    this.groupMissing.set(false);
    this.saveError.set(null);
  }

  /** Groups no active code leads to yet; the others are in the list of codes. */
  groupsWithoutCode(used: ReadonlySet<string>): Group[] {
    return this.groups().filter((g) => !used.has(g.id) || g.id === this.selectedGroupId());
  }

  selectGroup(group: Group): void {
    this.selectedGroupId.update((id) => (id === group.id ? null : group.id));
    this.newGroupName.set('');
    this.groupMissing.set(false);
  }

  nameNewGroup(name: string): void {
    this.newGroupName.set(name);
    this.groupMissing.set(false);
    if (name.trim()) this.selectedGroupId.set(null);
  }

  groupName(groupId: string): string {
    return this.groups().find((g) => g.id === groupId)?.name ?? groupId;
  }

  generate(): void {
    if (this.generating()) return;
    const groupId$ = this.chosenGroup();
    this.groupMissing.set(!groupId$);
    if (!groupId$) {
      this.groupNameInput()?.nativeElement.focus();
      return;
    }
    this.saveError.set(null);
    this.generating.set(true);
    groupId$
      .pipe(
        // The server picks a unique code: one derived from the group name could collide with
        // another coach's group.
        switchMap((id) =>
          this.coachService.generateInviteCode([id], Math.max(0, this.maxUses() ?? 0)),
        ),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.generating.set(false)),
      )
      .subscribe({
        next: (code) => {
          this.startNew();
          this.generated.set(code);
          this.codeGenerated.emit(code);
          this.loadCodes();
        },
        error: (error: unknown) => this.saveError.set(error),
      });
  }

  /** The picked group, or the new one once it exists (then picked, so a retry does not redo it). */
  private chosenGroup(): Observable<string> | null {
    const name = this.newGroupName().trim();
    if (!name) {
      const id = this.selectedGroupId();
      return id ? of(id) : null;
    }
    return this.groupService.createGroup(name).pipe(
      tap((group) => {
        if (!this.groups().some((g) => g.id === group.id)) {
          this.groups.update((groups) => [...groups, group]);
        }
        this.selectedGroupId.set(group.id);
        this.newGroupName.set('');
      }),
      map((group) => group.id),
    );
  }

  copyCode(code: string): void {
    void this.copy(code, `${code}:code`);
  }

  /** A link the athlete can open directly: it signs them in if needed, then asks to join. */
  copyLink(code: string): void {
    void this.copy(`${window.location.origin}/join/${encodeURIComponent(code)}`, `${code}:link`);
  }

  private async copy(text: string, what: CopyState): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(what);
      setTimeout(() => this.copied.update((now) => (now === what ? null : now)), 2000);
    } catch {
      this.copied.set('failed');
    }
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
        next: () => {
          if (this.generated()?.id === code.id) this.startNew();
          this.loadCodes();
        },
        error: () => undefined, // reported by the error interceptor
      });
  }
}
