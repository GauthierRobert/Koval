import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { CoachNote } from '../../../../models/coach-note.model';
import { COACH_NOTE_MAX_LENGTH, CoachNoteService } from '../../../../services/coach-note.service';
import { AuthService } from '../../../../services/auth.service';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { Loadable } from '../../../../utils/loadable.util';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { DayPipe, TimeOfDayPipe } from '../../../shared/format/when.pipes';

/** Coach notes about the selected athlete: list, write, edit and delete one's own notes. */
@Component({
  selector: 'app-coach-notes-tab',
  standalone: true,
  imports: [
    AsyncPipe,
    LoadErrorComponent,
    SaveErrorComponent,
    TranslatePipe,
    DayPipe,
    TimeOfDayPipe,
  ],
  templateUrl: './coach-notes-tab.component.html',
  styleUrl: './coach-notes-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachNotesTabComponent {
  private readonly noteService = inject(CoachNoteService);
  private readonly authService = inject(AuthService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  private id = '';
  protected readonly notes = new Loadable<CoachNote[]>([]);

  @Input({ required: true }) set athleteId(value: string) {
    this.id = value;
    this.draft.set('');
    this.editingId.set(null);
    this.failure.set(null);
    this.load();
  }

  readonly maxLength = COACH_NOTE_MAX_LENGTH;
  readonly draft = signal('');
  readonly editingId = signal<string | null>(null);
  readonly editDraft = signal('');
  readonly busy = signal(false);

  readonly draftMissing = signal(false);
  /** Why the last add, change or delete did not work. */
  readonly failure = signal<unknown>(null);

  load(): void {
    const id = this.id;
    this.notes.load(() => this.noteService.listForAthlete$(id, { limit: 50 }), id);
  }

  isMine(note: CoachNote): boolean {
    return note.coachId === this.authService.currentUser?.id;
  }

  setDraft(value: string): void {
    this.draft.set(value.slice(0, COACH_NOTE_MAX_LENGTH));
    this.draftMissing.set(false);
  }

  setEditDraft(value: string): void {
    this.editDraft.set(value.slice(0, COACH_NOTE_MAX_LENGTH));
  }

  add(): void {
    const body = this.draft().trim();
    this.draftMissing.set(!body);
    if (!body || !this.id) return;
    this.run(this.noteService.create$(this.id, body), () => this.draft.set(''));
  }

  startEdit(note: CoachNote): void {
    this.failure.set(null);
    this.editingId.set(note.id);
    this.editDraft.set(note.body);
  }

  cancelEdit(): void {
    this.failure.set(null);
    this.editingId.set(null);
  }

  saveEdit(note: CoachNote): void {
    const body = this.editDraft().trim();
    if (!body) return;
    this.run(this.noteService.update$(note.id, body), () => this.editingId.set(null));
  }

  async remove(note: CoachNote): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('COACH_NOTES.DELETE_TITLE'),
      message: this.translate.instant('COACH_NOTES.CONFIRM_DELETE'),
      confirmLabel: this.translate.instant('COMMON.DELETE'),
      danger: true,
    });
    if (!confirmed) return;
    this.run(this.noteService.delete$(note.id));
  }

  private run(request: Observable<unknown>, onDone?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        onDone?.();
        this.load();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.failure.set(err);
      },
    });
  }
}
