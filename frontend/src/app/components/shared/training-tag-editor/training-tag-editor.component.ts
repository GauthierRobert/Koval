import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Injector,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { TrainingFilterService } from '../../../services/training-filter.service';

import { KeepFocusDirective } from '../keep-focus/keep-focus.directive';
import { IconComponent } from '../icon/icon.component';

/**
 * Inline chip-style editor for user-defined training tags.
 *
 * - Display mode: shows tag chips, plus a "+ Add" affordance.
 * - Edit mode: text input with autocomplete pulled from the user's existing
 *   tag vocabulary so they don't accidentally create "intervals", "Intervals",
 *   and "INTERVALS" as three distinct tags.
 * - Pressing Enter (or comma) or tapping the confirm icon commits the current
 *   input. Pressing Backspace on an empty input removes the last chip.
 *
 * The component is presentational: the host receives a `(tagsChange)` event
 * with the new tag list and is responsible for persisting it.
 */
@Component({
  selector: 'app-training-tag-editor',
  standalone: true,
  imports: [IconComponent, KeepFocusDirective, CommonModule, FormsModule, TranslatePipe],
  templateUrl: './training-tag-editor.component.html',
  styleUrl: './training-tag-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingTagEditorComponent {
  @Input() set tags(value: string[] | undefined | null) {
    this._tags = value ? [...value] : [];
    this.syncSuggestions();
  }
  get tags(): string[] {
    return this._tags;
  }
  @Input() readonly = false;
  @Output() tagsChange = new EventEmitter<string[]>();

  @ViewChild('input') input?: ElementRef<HTMLInputElement>;

  private filterService = inject(TrainingFilterService);
  private cdr = inject(ChangeDetectorRef);
  private injector = inject(Injector);

  readonly maxTags = 16;
  _tags: string[] = [];
  editing = false;
  draft = '';

  /** Current draft query and owned tags, pushed whenever either changes. */
  private readonly suggestionInput$ = new BehaviorSubject<{ query: string; owned: string[] }>({
    query: '',
    owned: [],
  });

  /** Up to 6 tags from the user's vocabulary not yet on this training, matching the draft. */
  readonly suggestions$: Observable<string[]> = combineLatest([
    this.filterService.availableUserTags$.pipe(map((entries) => entries.map((e) => e.tag))),
    this.suggestionInput$,
  ]).pipe(
    map(([vocabulary, { query, owned }]) => {
      const ownedSet = new Set(owned);
      const pool = vocabulary.filter((t) => !ownedSet.has(t));
      return (query ? pool.filter((t) => t.includes(query)) : pool).slice(0, 6);
    }),
  );

  startEditing(): void {
    if (this.readonly) return;
    this.editing = true;
    this.draft = '';
    this.syncSuggestions();
    afterNextRender(() => this.input?.nativeElement.focus(), { injector: this.injector });
  }

  stopEditing(): void {
    if (this.draft.trim()) this.commit(this.draft);
    this.editing = false;
    this.draft = '';
  }

  /** Leaving the editor closes it; going on to its own buttons does not. */
  onFocusOut(event: FocusEvent): void {
    const editor = event.currentTarget as HTMLElement;
    // "Add tag" loses the focus when the field takes its place.
    const opening = (event.target as HTMLElement).classList.contains('add-chip');
    if (!this.editing || opening) return;
    if (!editor.contains(event.relatedTarget as Node | null)) this.stopEditing();
  }

  confirmDraft(): void {
    if (!this.draft.trim()) return;
    this.input?.nativeElement.focus();
    this.commit(this.draft);
  }

  onInput(): void {
    this.syncSuggestions();
  }

  onKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.commit(this.draft);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.editing = false;
      this.draft = '';
    } else if (event.key === 'Backspace' && this.draft === '' && this._tags.length) {
      event.preventDefault();
      this.removeAt(this._tags.length - 1);
    }
  }

  pickSuggestion(tag: string): void {
    // Before the suggestion goes away with the focus.
    this.input?.nativeElement.focus();
    this.commit(tag);
  }

  removeAt(index: number): void {
    if (this.readonly) return;
    const next = [...this._tags];
    next.splice(index, 1);
    this._tags = next;
    this.syncSuggestions();
    this.tagsChange.emit(next);
  }

  private commit(raw: string): void {
    const normalized = raw.trim().toLowerCase();
    if (!normalized || normalized.length > 32) {
      this.draft = '';
      return;
    }
    if (this._tags.includes(normalized)) {
      this.draft = '';
      this.syncSuggestions();
      return;
    }
    if (this._tags.length >= this.maxTags) {
      this.draft = '';
      return;
    }
    const next = [...this._tags, normalized];
    this._tags = next;
    this.draft = '';
    this.syncSuggestions();
    if (next.length >= this.maxTags) this.editing = false;
    this.tagsChange.emit(next);
    this.cdr.markForCheck();
  }

  private syncSuggestions(): void {
    this.suggestionInput$.next({ query: this.draft.trim().toLowerCase(), owned: this._tags });
  }
}
