import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, merge, Observable, of, Subject } from 'rxjs';
import { catchError, debounceTime, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { NotationPreviewComponent } from './notation-preview/notation-preview.component';
import { IconComponent } from '../icon/icon.component';
import { NotationService } from '../../../services/notation.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import {
  BatchImportResponse,
  BatchPreviewResponse,
  NotationImportMode,
  PlanImportResponse,
  PlanPreviewResponse,
} from '../../../models/notation.model';
import { NOTATION_EXAMPLES, NOTATION_PROMPT_URLS } from './notation-examples';

/** The preview of the current text: `pending` while the server reads it, `null` when the text is empty. */
interface PreviewState {
  pending: boolean;
  batch: BatchPreviewResponse | null;
  plan: PlanPreviewResponse | null;
  valid: boolean;
  /** Why the text could not be checked: the server never read it, nothing is wrong with it. */
  error?: unknown;
}

const EMPTY: PreviewState = { pending: false, batch: null, plan: null, valid: false };

/**
 * Import workouts written as text: a batch (one workout per line) or a whole multi-week plan.
 * The text is previewed as you type (nothing is created) and imported all-or-nothing. It can open
 * on a text written elsewhere (an AI-generated plan) with a note shown above the editor.
 */
@Component({
  selector: 'app-notation-import-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    TranslatePipe,
    ModalShellComponent,
    NotationPreviewComponent,
    LoadErrorComponent,
    SaveErrorComponent,
    IconComponent,
  ],
  templateUrl: './notation-import-modal.component.html',
  styleUrl: './notation-import-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotationImportModalComponent implements OnInit {
  private notation = inject(NotationService);
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);

  readonly mode = input.required<NotationImportMode>();
  /** Text the editor opens with. */
  readonly initialText = input('');
  /** The text is a finished plan to look at: show what it contains first, the text on demand. */
  readonly review = input(false);
  /** Shown above the editor, e.g. the AI's explanation of a generated plan. */
  readonly intro = input('');
  /** Plan mode: the goal the created plan is linked to. */
  readonly goalId = input<string | null>(null);
  readonly closed = output<void>();
  readonly textChanged = output<string>();
  readonly batchImported = output<BatchImportResponse>();
  readonly planImported = output<PlanImportResponse>();

  private readonly editor = viewChild.required<ElementRef<HTMLTextAreaElement>>('editor');

  readonly importing = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly recheck$ = new Subject<void>();
  /** Review: the text editor is unfolded. */
  readonly editing = signal(false);
  readonly copied = signal(false);
  private text$ = new BehaviorSubject('');

  readonly kind = computed(() =>
    this.review() ? 'REVIEW' : this.mode() === 'plan' ? 'PLAN' : 'BATCH',
  );

  get text(): string {
    return this.text$.value;
  }

  /** The page keeps a text under review, so closing loses nothing; elsewhere ask first. */
  get unsaved(): boolean {
    const text = this.text.trim();
    return !this.review() && !!text && text !== NOTATION_EXAMPLES[this.mode()].trim();
  }

  /** Debounced server preview of the text (nothing is created). */
  readonly preview$: Observable<PreviewState> = merge(
    this.text$.pipe(debounceTime(400)),
    this.recheck$.pipe(map(() => this.text)),
  ).pipe(
    switchMap((text) =>
      !text.trim()
        ? of(EMPTY)
        : this.requestPreview(text).pipe(startWith({ ...EMPTY, pending: true })),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  ngOnInit(): void {
    if (this.initialText()) this.text$.next(this.initialText());
  }

  private requestPreview(text: string): Observable<PreviewState> {
    const request$: Observable<PreviewState> =
      this.mode() === 'plan'
        ? this.notation
            .previewPlan(text)
            .pipe(map((plan) => ({ pending: false, batch: null, plan, valid: plan.valid })))
        : this.notation
            .previewBatch(text)
            .pipe(map((batch) => ({ pending: false, batch, plan: null, valid: batch.valid })));
    return request$.pipe(catchError((error: unknown) => of({ ...EMPTY, error })));
  }

  onInput(text: string): void {
    this.saveError.set(null);
    this.text$.next(text);
    this.textChanged.emit(text);
  }

  /** Selects line `line` (1-based) of the editor, unfolding it first when it is hidden. */
  showLine(line: number): void {
    if (!this.review() || this.editing()) return this.selectLine(line);
    this.editing.set(true);
    afterNextRender(() => this.selectLine(line), { injector: this.injector });
  }

  /** Scrolls the line into view, a third from the top. */
  private selectLine(line: number): void {
    const textarea = this.editor().nativeElement;
    const lines = textarea.value.split('\n');
    if (line < 1 || line > lines.length) return;
    const start = lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0);
    const end = start + lines[line - 1].length;
    const style = getComputedStyle(textarea);
    const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(start, end);
    const top = textBottom(textarea, start) - lineHeight;
    textarea.scrollTop = Math.max(0, top - textarea.clientHeight / 3);
    textarea.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  insertExample(): void {
    this.text$.next(NOTATION_EXAMPLES[this.mode()]);
    // The button goes away once there is a text.
    this.editor().nativeElement.focus();
  }

  /** Copies the ready-made prompt (syntax rules for any AI assistant) to the clipboard. */
  copyPrompt(): void {
    this.http.get(NOTATION_PROMPT_URLS[this.mode()], { responseType: 'text' }).subscribe({
      next: (prompt) =>
        navigator.clipboard.writeText(prompt).then(
          () => {
            this.copied.set(true);
            setTimeout(() => this.copied.set(false), 2500);
          },
          () => this.toast.show(this.translate.instant('NOTATION_IMPORT.COPY_FAILED')),
        ),
      error: () => undefined, // surfaced by the error interceptor
    });
  }

  submit(): void {
    const text = this.text$.value;
    if (!text.trim() || this.importing()) return;
    this.importing.set(true);
    this.saveError.set(null);
    const done = () => this.importing.set(false);
    const fail = (error: unknown) => {
      done();
      this.saveError.set(error);
    };
    if (this.mode() === 'plan') {
      this.notation.createPlan(text, undefined, this.goalId()).subscribe({
        next: (res) => {
          done();
          this.toast.show(
            this.translate.instant('NOTATION_IMPORT.PLAN_CREATED', { title: res.title }),
            'success',
          );
          this.planImported.emit(res);
        },
        error: fail,
      });
    } else {
      this.notation.importBatch(text).subscribe({
        next: (res) => {
          done();
          this.toast.show(
            this.translate.instant(
              res.trainings.length === 1
                ? 'NOTATION_IMPORT.BATCH_CREATED_ONE'
                : 'NOTATION_IMPORT.BATCH_CREATED',
              { count: res.trainings.length },
            ),
            'success',
          );
          this.batchImported.emit(res);
        },
        error: fail,
      });
    }
  }
}

/** Height of the text up to `end`, long lines wrapped as the textarea wraps them. */
function textBottom(textarea: HTMLTextAreaElement, end: number): number {
  const probe = textarea.cloneNode() as HTMLTextAreaElement;
  probe.removeAttribute('id');
  probe.value = textarea.value.slice(0, end);
  probe.style.cssText = `position:absolute;visibility:hidden;height:0;min-height:0;width:${textarea.offsetWidth}px`;
  textarea.after(probe);
  const height = probe.scrollHeight;
  probe.remove();
  return height;
}
