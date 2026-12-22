import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlanGenerationResponse } from '../../../models/plan-generation.model';
import { AuthService } from '../../../services/auth.service';
import { PlanAiDraftService } from './plan-ai-draft.service';
import { defaultAnswers } from './plan-ai-wizard/plan-ai.model';

const plan = { text: 'PLAN Base', explanation: '', goalId: null } as PlanGenerationResponse;

describe('PlanAiDraftService', () => {
  /** A fresh service, as after a reload, for the given account. */
  function open(id: string): PlanAiDraftService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser: { id } } }],
    });
    const service = TestBed.inject(PlanAiDraftService);
    service.load();
    return service;
  }

  beforeEach(() => sessionStorage.clear());

  it('keeps a generated plan and its edits through a reload, until it is created', () => {
    const draft = open('u1');
    draft.keepQuestionnaire({ answers: defaultAnswers(new Date()), step: 'review' });
    draft.keepGenerated(plan);
    draft.editGenerated('PLAN Base 2');

    const later = open('u1');
    expect(later.generated()?.text).toBe('PLAN Base 2');
    expect(later.questionnaire()).toBeNull();

    later.forgetGenerated();
    expect(open('u1').generated()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('never shows the draft of another account', () => {
    open('u1').keepGenerated(plan);
    expect(open('u2').generated()).toBeNull();
  });

  it('moves a plan start that has gone by to the next Monday', () => {
    const answers = { ...defaultAnswers(new Date(2030, 0, 1)), goal: 'Climb' };
    open('u1').keepQuestionnaire({ answers, step: 'schedule' });
    const saved = open('u1').questionnaire(new Date(2030, 0, 16));
    expect(saved).toMatchObject({ step: 'schedule', answers: { goal: 'Climb' } });
    expect(saved?.answers.startDate).toBe('2030-01-21');
  });
});
