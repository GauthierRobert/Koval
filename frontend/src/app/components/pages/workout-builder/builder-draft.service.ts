import { inject, Injectable } from '@angular/core';
import { WorkoutBlock } from '../../../models/training.model';
import { AuthService } from '../../../services/auth.service';
import { BuilderMeta } from './builder-state.service';

/** Work in the builder that is not saved yet. */
export interface BuilderDraft {
  meta: BuilderMeta;
  blocks: WorkoutBlock[];
  /** Text typed but not turned into blocks (a mistake in it, or no connection). */
  text: string | null;
  /** When it was last changed (epoch ms). */
  at: number;
}

const KEY = 'koval.workoutBuilder.draft';
const MAX_AGE_MS = 30 * 86_400_000;

/**
 * Keeps unsaved builder work on the device, per account and per workout, so a reload, a closed tab
 * or a phone that drops the page loses nothing.
 */
@Injectable({ providedIn: 'root' })
export class BuilderDraftService {
  private readonly auth = inject(AuthService);

  /** `trainingId` null: the workout being created. */
  read(trainingId: string | null, now = Date.now()): BuilderDraft | null {
    try {
      const draft = JSON.parse(
        localStorage.getItem(this.key(trainingId)) ?? 'null',
      ) as BuilderDraft | null;
      if (!draft?.meta || !Array.isArray(draft.blocks) || now - draft.at > MAX_AGE_MS) return null;
      return draft;
    } catch {
      return null;
    }
  }

  /** False when the browser refused to store it. */
  keep(trainingId: string | null, draft: Omit<BuilderDraft, 'at'>, now = Date.now()): boolean {
    try {
      localStorage.setItem(this.key(trainingId), JSON.stringify({ ...draft, at: now }));
      return true;
    } catch {
      return false;
    }
  }

  forget(trainingId: string | null): void {
    try {
      localStorage.removeItem(this.key(trainingId));
    } catch {
      // Storage blocked: nothing was kept either.
    }
  }

  private key(trainingId: string | null): string {
    return `${KEY}.${this.auth.currentUser?.id ?? 'anonymous'}.${trainingId ?? 'new'}`;
  }
}
