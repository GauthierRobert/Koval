import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  ATHLETE_CONTEXT_SECTION_GUIDANCE,
  COACH_ATHLETE_CONTEXT_SECTION_GUIDANCE,
  COACH_PHILOSOPHY_SECTION_GUIDANCE,
  ContextSections,
  SectionGuidance,
} from '../../../models/context.model';
import { uiLocale } from '../../../utils/locale.util';
import { IconComponent } from '../icon/icon.component';

/** One section as shown: its stored title stays the key, its texts are translated. */
interface SectionView {
  title: string;
  id: string;
  label: string;
  hint: string;
  example: string;
}

/** `Body, recovery & constraints` → `BODY_RECOVERY_CONSTRAINTS`. */
function sectionKey(title: string): string {
  return title
    .toUpperCase()
    .replace(/[^A-Z]+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Translation group of each guidance set: two sets may share a title, not its explanation. */
const GUIDANCE_GROUPS = new Map<Record<string, SectionGuidance>, string>([
  [ATHLETE_CONTEXT_SECTION_GUIDANCE, 'ATHLETE'],
  [COACH_PHILOSOPHY_SECTION_GUIDANCE, 'COACH'],
  [COACH_ATHLETE_CONTEXT_SECTION_GUIDANCE, 'COACH_ATHLETE'],
]);

/**
 * Presentational editor for section-based context (title → text): one fold per section showing
 * whether it is filled in, and a save bar that says whether changes are saved. Emits the
 * non-empty sections on save. Reused for athlete self-context, coach philosophy, and a coach's
 * private per-athlete context; `readonly` shows the written sections as plain text.
 */
@Component({
  selector: 'app-context-editor',
  standalone: true,
  imports: [DatePipe, FormsModule, TranslatePipe, IconComponent],
  templateUrl: './context-editor.component.html',
  styleUrl: './context-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'warnUnsaved($event)' },
})
export class ContextEditorComponent implements OnChanges {
  private readonly translate = inject(TranslateService);

  /** Current stored values (title → content). */
  @Input() sections: ContextSections | null = null;
  /** Recommended section headings to always show, in order. */
  @Input() sectionTitles: readonly string[] = [];
  /** Optional per-section hint + example placeholder. Keyed by section title. */
  @Input() sectionGuidance: Record<string, SectionGuidance> = {};
  @Input() readonly = false;
  @Input() saving = false;
  @Input() updatedAt: string | null = null;

  @Output() save = new EventEmitter<ContextSections>();

  readonly locale = uiLocale();
  model: Record<string, string> = {};
  view: SectionView[] = [];
  readonly openTitles = new Set<string>();

  ngOnChanges(changes: SimpleChanges): void {
    // Not on `saving`: rebuilding then would drop what a failed save must keep.
    if (!changes['sections'] && !changes['sectionTitles']) return;
    const stored = this.sections ?? {};
    const titles = [...new Set([...this.sectionTitles, ...Object.keys(stored)])];
    this.view = titles.map((title) => this.describe(title));
    this.model = Object.fromEntries(titles.map((title) => [title, stored[title] ?? '']));
    if (changes['sections']?.firstChange ?? true) this.openFirstEmpty();
  }

  onToggle(title: string, event: Event): void {
    if ((event.target as HTMLDetailsElement).open) this.openTitles.add(title);
    else this.openTitles.delete(title);
  }

  onSave(): void {
    if (!this.saving) this.save.emit(this.written());
  }

  get filledCount(): number {
    return Object.keys(this.written()).length;
  }

  get dirty(): boolean {
    const written = this.written();
    const stored = this.sections ?? {};
    return this.view.some(({ title }) => (written[title] ?? '') !== (stored[title] ?? '').trim());
  }

  warnUnsaved(event: BeforeUnloadEvent): void {
    if (!this.readonly && this.dirty) event.preventDefault();
  }

  /** The non-empty sections, trimmed. */
  private written(): ContextSections {
    return Object.fromEntries(
      this.view
        .map(({ title }) => [title, (this.model[title] ?? '').trim()])
        .filter(([, text]) => text),
    );
  }

  private openFirstEmpty(): void {
    this.openTitles.clear();
    const next = this.view.find(({ title }) => !this.model[title].trim());
    if (next) this.openTitles.add(next.title);
  }

  private describe(title: string): SectionView {
    const key = sectionKey(title);
    const group = GUIDANCE_GROUPS.get(this.sectionGuidance);
    const guidance = this.sectionGuidance[title];
    const text = (path: string, fallback: string): string => {
      const translated: string = this.translate.instant(path);
      return translated === path ? fallback : translated;
    };
    return {
      title,
      id: 'ctx-' + key.toLowerCase(),
      label: text(`CONTEXT.TITLES.${key}`, title),
      hint: group ? text(`CONTEXT.${group}.${key}_HINT`, guidance?.hint ?? '') : '',
      example: group ? text(`CONTEXT.${group}.${key}_EXAMPLE`, guidance?.placeholder ?? '') : '',
    };
  }
}
