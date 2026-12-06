import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import { CoachNote } from '../../../../models/coach-note.model';
import { COACH_NOTE_MAX_LENGTH, CoachNoteService } from '../../../../services/coach-note.service';
import { AuthService } from '../../../../services/auth.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';

interface NotesState {
  loading: boolean;
  notes: CoachNote[];
}

/** Coach notes about the selected athlete: list, write, edit and delete one's own notes. */
@Component({
  selector: 'app-coach-notes-tab',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslatePipe],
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

  private readonly athleteId$ = new BehaviorSubject<string>('');
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  @Input({ required: true }) set athleteId(value: string) {
    this.athleteId$.next(value);
    this.draft.set('');
    this.editingId.set(null);
  }

  readonly maxLength = COACH_NOTE_MAX_LENGTH;
  readonly draft = signal('');
  readonly editingId = signal<string | null>(null);
  readonly editDraft = signal('');
  readonly busy = signal(false);

  readonly state$: Observable<NotesState> = combineLatest([this.athleteId$, this.reload$]).pipe(
    switchMap(([id]) =>
      !id
        ? of<NotesState>({ loading: false, notes: [] })
        : this.noteService.listForAthlete$(id, { limit: 50 }).pipe(
            map((notes): NotesState => ({ loading: false, notes })),
            // HTTP errors are surfaced by the error interceptor; render the empty list.
            catchError(() => of<NotesState>({ loading: false, notes: [] })),
            startWith<NotesState>({ loading: true, notes: [] }),
          ),
    ),
  );

  isMine(note: CoachNote): boolean {
    return note.coachId === this.authService.currentUser?.id;
  }

  setDraft(value: string): void {
    this.draft.set(value.slice(0, COACH_NOTE_MAX_LENGTH));
  }

  setEditDraft(value: string): void {
    this.editDraft.set(value.slice(0, COACH_NOTE_MAX_LENGTH));
  }

  add(): void {
    const body = this.draft().trim();
    const athleteId = this.athleteId$.value;
    if (!body || !athleteId || this.busy()) return;
    this.busy.set(true);
    this.noteService
      .create$(athleteId, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.draft.set('');
          this.reload$.next();
        },
        error: () => this.busy.set(false),
      });
  }

  startEdit(note: CoachNote): void {
    this.editingId.set(note.id);
    this.editDraft.set(note.body);
  }

  cancelEdit(): void {
    this.editingId.set(null);
  }

  saveEdit(note: CoachNote): void {
    const body = this.editDraft().trim();
    if (!body || this.busy()) return;
    this.busy.set(true);
    this.noteService
      .update$(note.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.editingId.set(null);
          this.reload$.next();
        },
        error: () => this.busy.set(false),
      });
  }

  async remove(note: CoachNote): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('COACH_NOTES.CONFIRM_DELETE'),
      danger: true,
    });
    if (!confirmed) return;
    this.noteService
      .delete$(note.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.reload$.next() });
  }
}
