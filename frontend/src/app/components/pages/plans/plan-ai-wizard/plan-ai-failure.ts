import { ErrorResponse } from '../../../../models/error-response.model';
import { isServerDown } from '../../../../utils/failure-message.util';
import { PlanAiStep } from './plan-ai.model';

/** Why no plan was written, and the step whose answers can change that (null: just try again). */
export interface PlanAiFailure {
  /** `PLAN_AI.FAILED.<key>_TITLE` / `_HINT`. */
  key: 'LIMIT' | 'REFUSED' | 'TIMEOUT' | 'TOO_LONG' | 'UNUSABLE' | 'RACE' | 'ANSWERS' | 'DOWN';
  step: PlanAiStep | null;
  canRetry: boolean;
}

/** The AI failures share one code (502 EXTERNAL_SERVICE_ERROR): only the message tells them apart. */
const AI_REASONS: [words: string, failure: PlanAiFailure][] = [
  ['declined', { key: 'REFUSED', step: 'athlete', canRetry: false }],
  ['too long', { key: 'TOO_LONG', step: 'schedule', canRetry: false }],
  ['did not answer', { key: 'TIMEOUT', step: null, canRetry: true }],
  ['contained no plan', { key: 'UNUSABLE', step: null, canRetry: true }],
];

export function planAiFailure(error: unknown): PlanAiFailure {
  const { status, error: body } = (error ?? {}) as {
    status?: number;
    error?: ErrorResponse | null;
  };
  if (status === 429) return { key: 'LIMIT', step: null, canRetry: false };
  if (body?.code?.startsWith('RACE_')) return { key: 'RACE', step: 'schedule', canRetry: false };
  const reason = AI_REASONS.find(([words]) => body?.message?.includes(words));
  if (reason) return reason[1];
  if (isServerDown(error)) return { key: 'DOWN', step: null, canRetry: true };
  return { key: 'ANSWERS', step: 'goal', canRetry: false };
}
