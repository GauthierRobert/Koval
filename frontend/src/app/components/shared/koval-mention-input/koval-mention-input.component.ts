import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  Output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { debounceTime, switchMap } from 'rxjs/operators';
import { ClubFeedService } from '../../../services/club-feed.service';
import { MentionSuggestion } from '../../../models/club.model';

@Component({
  selector: 'app-koval-mention-input',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="mention-input-wrap"
      [class.mention-input-wrap--bare]="variant === 'bare'"
      (click)="$event.stopPropagation()"
    >
      @if (multiline) {
        <textarea
          #inputEl
          class="mention-input"
          [attr.data-testid]="testId || null"
          [rows]="rows"
          [placeholder]="placeholder"
          [(ngModel)]="text"
          (ngModelChange)="onTextChange()"
          (keydown)="onKeyDown($event)"
        ></textarea>
      } @else {
        <input
          #inputEl
          type="text"
          class="mention-input"
          [attr.data-testid]="testId || null"
          [placeholder]="placeholder"
          [(ngModel)]="text"
          (ngModelChange)="onTextChange()"
          (keydown)="onKeyDown($event)"
        />
      }

      @if (suggestionsOpen() && suggestions().length > 0) {
        <div class="mention-dropdown">
          @for (s of suggestions(); track s.userId; let i = $index) {
            <button
              type="button"
              class="mention-suggestion"
              [class.active]="i === activeIndex()"
              (click)="pickSuggestion(s)"
            >
              <span class="avatar">
                @if (s.profilePicture) {
                  <img [src]="s.profilePicture" [alt]="s.displayName" />
                } @else {
                  {{ initial(s.displayName) }}
                }
              </span>
              <span class="name">{{ s.displayName }}</span>
              <span class="role">{{ s.role }}</span>
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .mention-input-wrap {
      position: relative;
      flex: 1;
      min-width: 0;
    }
    .mention-input {
      width: 100%;
      min-height: 38px;
      background: var(--surface-elevated);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-md);
      padding: var(--space-sm) var(--space-md);
      font-size: var(--text-base);
      line-height: var(--leading-normal);
      color: var(--text-color);
      outline: none;
      box-sizing: border-box;
      font-family: inherit;
      transition: border-color var(--transition-fast);
    }
    .mention-input::placeholder {
      color: var(--text-dim);
    }
    .mention-input:hover {
      border-color: var(--overlay-15);
    }
    .mention-input:focus {
      border-color: var(--overlay-30);
    }
    textarea.mention-input {
      resize: none;
      min-height: 38px;
    }
    .mention-input-wrap--bare .mention-input {
      background: none;
      border: none;
      border-radius: 0;
      padding: 8px 0;
      box-shadow: none;
    }
    .mention-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      margin-top: 4px;
      background: var(--surface-color);
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-md);
      z-index: 100;
      max-height: 220px;
      overflow-y: auto;
    }
    .mention-suggestion {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: var(--space-sm) var(--space-md);
      background: none;
      border: none;
      cursor: pointer;
      color: var(--text-color);
      font-size: var(--text-base);
      text-align: left;
    }
    .mention-suggestion:hover,
    .mention-suggestion.active {
      background: var(--surface-hover);
    }
    .mention-suggestion .avatar {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--surface-elevated);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-muted);
      overflow: hidden;
      flex-shrink: 0;
    }
    .mention-suggestion .avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .mention-suggestion .name {
      flex: 1;
      font-weight: 500;
    }
    .mention-suggestion .role {
      font-size: var(--text-xs);
      color: var(--text-dim);
    }
  `,
})
export class KovalMentionInputComponent {
  @Input({ required: true }) clubId!: string;
  @Input() placeholder = '';
  @Input() multiline = false;
  @Input() rows = 3;
  @Input() testId = '';
  /** `bare` drops the field chrome so a parent (e.g. the feed composer) can frame it. */
  @Input() variant: 'field' | 'bare' = 'field';
  @Input() set value(v: string) {
    if (v !== this.text) {
      this.text = v ?? '';
    }
  }
  get value(): string {
    return this.text;
  }

  /** Resets the input to empty (e.g. after submit). */
  @Input() set resetSignal(_: number) {
    this.text = '';
    this.confirmedMentions.clear();
    this.suggestionsOpen.set(false);
    this.emitMentions();
  }

  @Output() textChange = new EventEmitter<string>();
  @Output() mentionsChange = new EventEmitter<string[]>();
  @Output() submitted = new EventEmitter<void>();

  @ViewChild('inputEl') inputEl?: ElementRef<HTMLInputElement | HTMLTextAreaElement>;

  private feedService = inject(ClubFeedService);
  private destroyRef = inject(DestroyRef);

  text = '';
  readonly suggestions = signal<MentionSuggestion[]>([]);
  readonly suggestionsOpen = signal(false);
  readonly activeIndex = signal(0);

  private confirmedMentions = new Map<string, string>(); // userId -> displayName
  private query$ = new Subject<string>();
  private mentionStart = -1;

  constructor() {
    this.query$
      .pipe(
        debounceTime(150),
        switchMap((q) => this.feedService.suggestMentions(this.clubId, q)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((list) => {
        this.suggestions.set(list);
        this.activeIndex.set(0);
        this.suggestionsOpen.set(list.length > 0 && this.mentionStart >= 0);
      });
  }

  onTextChange(): void {
    this.textChange.emit(this.text);
    this.emitMentions();
    this.detectMentionTrigger();
  }

  onKeyDown(ev: KeyboardEvent): void {
    const suggestions = this.suggestions();
    if (this.suggestionsOpen() && suggestions.length > 0) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        this.activeIndex.update((i) => (i + 1) % suggestions.length);
        return;
      }
      if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        this.activeIndex.update((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (ev.key === 'Enter' || ev.key === 'Tab') {
        ev.preventDefault();
        this.pickSuggestion(suggestions[this.activeIndex()]);
        return;
      }
      if (ev.key === 'Escape') {
        this.suggestionsOpen.set(false);
        return;
      }
    }
    if (ev.key === 'Enter' && !this.multiline && !ev.shiftKey) {
      ev.preventDefault();
      this.submitted.emit();
    }
  }

  initial(name: string): string {
    return (name ?? '').charAt(0).toUpperCase();
  }

  pickSuggestion(s: MentionSuggestion): void {
    if (this.mentionStart < 0 || !s.displayName) return;
    const before = this.text.slice(0, this.mentionStart);
    const after = this.text.slice(this.cursorPos());
    this.text = `${before}@${s.displayName} ${after}`;
    this.confirmedMentions.set(s.userId, s.displayName);
    this.suggestionsOpen.set(false);
    this.mentionStart = -1;
    this.textChange.emit(this.text);
    this.emitMentions();

    // Move cursor to right after the inserted mention (+ space)
    setTimeout(() => {
      const el = this.inputEl?.nativeElement;
      if (!el) return;
      const pos = before.length + s.displayName.length + 2; // @ + name + space
      el.focus();
      try {
        el.setSelectionRange(pos, pos);
      } catch {
        // ignore on textarea fallback
      }
    });
  }

  private cursorPos(): number {
    return this.inputEl?.nativeElement.selectionStart ?? this.text.length;
  }

  private detectMentionTrigger(): void {
    const pos = this.cursorPos();
    const slice = this.text.slice(0, pos);
    // Find the last '@' that's at the start of the text or preceded by whitespace,
    // and not followed by whitespace before the cursor.
    const m = /(?:^|\s)@([^\s@]{0,40})$/.exec(slice);
    if (m) {
      this.mentionStart = pos - m[1].length - 1; // position of the '@'
      this.query$.next(m[1]);
    } else {
      this.mentionStart = -1;
      this.suggestionsOpen.set(false);
    }
  }

  private emitMentions(): void {
    // Only keep mentions whose display name still appears in the text.
    const remaining: string[] = [];
    for (const [userId, displayName] of this.confirmedMentions) {
      if (this.text.includes('@' + displayName)) {
        remaining.push(userId);
      }
    }
    // Drop any pruned ones from the map for next render.
    for (const userId of Array.from(this.confirmedMentions.keys())) {
      if (!remaining.includes(userId)) this.confirmedMentions.delete(userId);
    }
    this.mentionsChange.emit(remaining);
  }
}
