import { ChangeDetectionStrategy, Component, inject, Input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { ContextService } from '../../../../services/context.service';
import {
  ATHLETE_CONTEXT_SECTIONS,
  COACH_ATHLETE_CONTEXT_SECTIONS,
  COACH_ATHLETE_CONTEXT_SECTION_GUIDANCE,
  CoachAthleteContext,
  ContextSections,
} from '../../../../models/context.model';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { Loadable } from '../../../../utils/loadable.util';
import { ContextEditorComponent } from '../../../shared/context-editor/context-editor.component';

/**
 * Coach view of an athlete's context: the athlete's self-context (read-only) plus the coach's
 * own private context about the athlete (editable). The coach's notes are never shown to the
 * athlete — the backend only ever returns the calling coach's own entry here.
 */
@Component({
  selector: 'app-coach-context-tab',
  standalone: true,
  imports: [
    CommonModule,
    TranslatePipe,
    ContextEditorComponent,
    LoadErrorComponent,
    SaveErrorComponent,
  ],
  templateUrl: './coach-context-tab.component.html',
  styleUrl: './coach-context-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachContextTabComponent {
  readonly athleteSections = ATHLETE_CONTEXT_SECTIONS;
  readonly coachAthleteSections = COACH_ATHLETE_CONTEXT_SECTIONS;
  readonly coachAthleteGuidance = COACH_ATHLETE_CONTEXT_SECTION_GUIDANCE;

  private athleteIdValue = '';
  @Input() set athleteId(value: string) {
    this.athleteIdValue = value;
    this.load();
  }
  get athleteId(): string {
    return this.athleteIdValue;
  }

  protected readonly context = new Loadable<CoachAthleteContext | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);

  private readonly contextService = inject(ContextService);

  hasContent(sections: ContextSections | null | undefined): boolean {
    return Object.values(sections ?? {}).some((text) => !!text?.trim());
  }

  load(): void {
    const id = this.athleteIdValue;
    if (!id) return;
    this.saveError.set(null);
    this.context.load(() => this.contextService.getAthleteContext(id), id);
  }

  onSaveCoachContext(sections: ContextSections): void {
    const id = this.athleteIdValue;
    if (!id || this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    this.contextService.saveAthleteContext(id, sections).subscribe({
      next: (entry) => {
        this.saving.set(false);
        if (id !== this.athleteIdValue) return;
        const athleteSelf = this.context.value?.athleteSelf ?? null;
        this.context.set({ athleteSelf, coachContext: entry });
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(err);
      },
    });
  }
}
