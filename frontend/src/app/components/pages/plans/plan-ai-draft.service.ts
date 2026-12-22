import { inject, Injectable, signal } from '@angular/core';
import { PlanGenerationResponse } from '../../../models/plan-generation.model';
import { AuthService } from '../../../services/auth.service';
import { toDateKey } from '../../../utils/date.utils';
import { nextMonday, PlanAiAnswers, PlanAiStep } from './plan-ai-wizard/plan-ai.model';

export interface PlanAiQuestionnaire {
  answers: PlanAiAnswers;
  step: PlanAiStep;
}

interface PlanAiDraft {
  questionnaire: PlanAiQuestionnaire | null;
  generated: PlanGenerationResponse | null;
}

const EMPTY: PlanAiDraft = { questionnaire: null, generated: null };
const KEY = 'koval.planAi.draft';

/**
 * What the athlete has started with the plan AI and not finished: the questionnaire, and a plan the
 * AI wrote that is not created yet (it took a minute and one of the day's generations). Closing a
 * dialog keeps it, and a reload too: it lives in the tab's session storage, per account.
 */
@Injectable({ providedIn: 'root' })
export class PlanAiDraftService {
  private readonly auth = inject(AuthService);
  private userId: string | null = null;
  private draft = EMPTY;

  private readonly generatedSignal = signal<PlanGenerationResponse | null>(null);
  readonly generated = this.generatedSignal.asReadonly();

  /** Reads the draft of the signed-in account. Call when a page that uses it opens. */
  load(): void {
    const id = this.auth.currentUser?.id ?? null;
    if (id === this.userId) return;
    this.userId = id;
    this.draft = id ? read(`${KEY}.${id}`) : EMPTY;
    this.generatedSignal.set(this.draft.generated);
  }

  /** Answers left in the questionnaire. A plan start that has gone by moves to the next Monday. */
  questionnaire(now = new Date()): PlanAiQuestionnaire | null {
    this.load();
    const saved = this.draft.questionnaire;
    if (!saved || saved.answers.startDate >= toDateKey(now)) return saved;
    return { ...saved, answers: { ...saved.answers, startDate: nextMonday(now) } };
  }

  keepQuestionnaire(questionnaire: PlanAiQuestionnaire): void {
    this.save({ ...this.draft, questionnaire });
  }

  forgetQuestionnaire(): void {
    this.save({ ...this.draft, questionnaire: null });
  }

  /** The plan is written: its questionnaire is done with. */
  keepGenerated(generated: PlanGenerationResponse): void {
    this.save({ questionnaire: null, generated });
  }

  /** Changes made to the plan's text while reviewing it. */
  editGenerated(text: string): void {
    if (this.draft.generated) {
      this.save({ ...this.draft, generated: { ...this.draft.generated, text } });
    }
  }

  forgetGenerated(): void {
    this.save({ ...this.draft, generated: null });
  }

  private save(draft: PlanAiDraft): void {
    this.draft = draft;
    this.generatedSignal.set(draft.generated);
    if (!this.userId) return;
    const key = `${KEY}.${this.userId}`;
    try {
      if (draft.questionnaire || draft.generated) {
        sessionStorage.setItem(key, JSON.stringify(draft));
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Storage full or blocked: the draft still lives as long as the app is open.
    }
  }
}

function read(key: string): PlanAiDraft {
  try {
    return { ...EMPTY, ...(JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? {}) };
  } catch {
    return EMPTY;
  }
}
